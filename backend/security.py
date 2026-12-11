"""Production hardening: rate limits, security headers, JSON errors, proxy IPs.

Kept out of app.py so the design pipeline stays readable. Dependency-free and
per-process (each gunicorn worker keeps its own counters -- fine for abuse
throttling; use Redis if exact global limits are ever needed).
"""
import os
import threading
import time
from collections import defaultdict, deque
from functools import wraps

from flask import current_app, jsonify, request
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix

# (max requests, window seconds) per client IP.
DEFAULT_LIMITS = {
    "login":    (10, 60),      # brute-force guard
    "register": (5, 3600),     # sign-up spam guard
    "design":   (20, 60),      # each call can spend Gemini quota
    "report":   (20, 60),      # PDF generation is CPU-heavy
    "voice":    (60, 60),      # voice commands (may call Gemini)
    "write":    (60, 60),      # project create/update/delete
}

# Report-Only: browsers log violations to the console but block nothing.
# Once the deployed console is clean, rename to Content-Security-Policy.
CSP = ("default-src 'self'; script-src 'self'; "
       "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
       "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; "
       "connect-src 'self' https:; frame-ancestors 'none'; base-uri 'self'; "
       "form-action 'self'; object-src 'none'")


class RateLimiter:
    def __init__(self, limits, enabled=True):
        self.limits = limits
        self.enabled = enabled
        self._hits = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, name, key):
        """Seconds to wait if over the limit, else None (and record the hit)."""
        if not self.enabled:
            return None
        max_hits, window = self.limits[name]
        now = time.monotonic()
        with self._lock:
            q = self._hits[(name, key)]
            while q and now - q[0] >= window:
                q.popleft()
            if len(q) >= max_hits:
                return max(1, int(window - (now - q[0])) + 1)
            q.append(now)
            if len(self._hits) > 50_000:  # bound memory under a flood of IPs
                for k in [k for k, v in self._hits.items() if not v][:10_000]:
                    del self._hits[k]
        return None


def limit(name):
    """Route decorator: throttle by client IP."""
    def deco(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            wait = current_app.extensions["plumbline_limiter"].check(
                name, request.remote_addr or "unknown")
            if wait is not None:
                resp = jsonify({"status": "error",
                                "message": f"Too many requests. Try again in {wait}s."})
                resp.status_code = 429
                resp.headers["Retry-After"] = str(wait)
                return resp
            return fn(*args, **kwargs)
        return wrapper
    return deco


def init_security(app):
    # Vercel/Render sit behind one proxy: trust exactly one hop for client IP
    # and scheme, so limits apply per real client and HSTS sees HTTPS.
    if os.environ.get("VERCEL") or os.environ.get("RENDER") or os.environ.get("TRUST_PROXY") == "1":
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)

    enabled = os.environ.get("RATE_LIMIT", "on").lower() not in ("off", "0", "false")
    app.extensions["plumbline_limiter"] = RateLimiter(dict(DEFAULT_LIMITS), enabled)

    @app.after_request
    def security_headers(resp):
        h = resp.headers
        h.setdefault("X-Content-Type-Options", "nosniff")
        h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        h.setdefault("X-Frame-Options", "DENY")
        h.setdefault("Permissions-Policy", "camera=(), microphone=(self), geolocation=()")
        if request.is_secure:
            h.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        if resp.mimetype == "text/html":
            h.setdefault("Content-Security-Policy-Report-Only", CSP)
        return resp

    @app.errorhandler(HTTPException)
    def http_error(exc):
        # API clients always get JSON, never an HTML error page.
        if request.path.startswith("/api/"):
            resp = jsonify({"status": "error", "message": exc.description or exc.name})
            resp.status_code = exc.code
            return resp
        return exc

    @app.errorhandler(Exception)
    def unhandled(exc):
        if isinstance(exc, HTTPException):
            return http_error(exc)
        app.logger.exception("Unhandled error on %s", request.path)
        # Never leak stack traces or internals to clients.
        return jsonify({"status": "error", "message": "Something went wrong on our side."}), 500
