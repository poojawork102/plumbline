"""Pre-deploy hardening: rate limits, honeypot, headers, JSON errors."""
import pytest

import app as app_module

DESIGN = {"params": {"length_ft": 10, "width_ft": 8, "budget": 600000,
                     "theme": "Japanese Zen", "household": 4}}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT", "on")
    return app_module.create_app(database_url="sqlite://", secret_key="t").test_client()


def _register(c, email, **extra):
    return c.post("/api/auth/register", json={"email": email, "password": "password123", **extra})


def test_login_is_throttled_with_retry_after(client):
    codes = [client.post("/api/auth/login", json={"email": "a@b.co", "password": "wrongpass"}).status_code
             for _ in range(11)]
    assert codes[:10] == [401] * 10 and codes[10] == 429
    r = client.post("/api/auth/login", json={"email": "a@b.co", "password": "x"})
    assert r.status_code == 429 and int(r.headers["Retry-After"]) > 0


def test_registration_is_throttled(client):
    codes = [_register(client, f"u{i}@b.co").status_code for i in range(6)]
    assert codes[:5] == [201] * 5 and codes[5] == 429


def test_design_endpoint_is_throttled(client):
    codes = [client.post("/api/design", json=DESIGN).status_code for _ in range(21)]
    assert codes[:20] == [200] * 20 and codes[20] == 429


def test_honeypot_blocks_bots(client):
    assert _register(client, "bot@b.co", website="http://spam.example").status_code == 400
    assert _register(client, "bot@b.co").status_code == 201  # no account was created


@pytest.mark.parametrize("pw", ["short", "x" * 129])
def test_password_length_bounds(client, pw):
    assert client.post("/api/auth/register", json={"email": "p@b.co", "password": pw}).status_code == 400


def test_overlong_login_password_is_rejected(client):
    r = client.post("/api/auth/login", json={"email": "a@b.co", "password": "x" * 100_000})
    assert r.status_code == 401


def test_security_headers(client):
    for path in ("/api/health", "/"):
        h = client.get(path).headers
        assert h["X-Content-Type-Options"] == "nosniff" and h["X-Frame-Options"] == "DENY"


def test_hsts_only_over_https(client):
    assert "Strict-Transport-Security" not in client.get("/api/health").headers
    h = client.get("/api/health", base_url="https://localhost").headers
    assert "max-age=" in h["Strict-Transport-Security"]


def test_unknown_api_path_is_json_404(client):
    r = client.get("/api/does-not-exist")
    assert r.status_code == 404 and r.get_json()["status"] == "error"


def test_wrong_method_is_json_405(client):
    r = client.get("/api/design")
    assert r.status_code == 405 and r.is_json


def test_unhandled_errors_do_not_leak_internals(monkeypatch):
    def boom(**_):
        raise RuntimeError("secret detail")
    monkeypatch.setattr(app_module, "solve_bathroom_bundle", boom)
    r = app_module.create_app(database_url="sqlite://").test_client().post("/api/design", json=DESIGN)
    assert r.status_code == 500 and b"secret detail" not in r.data


def test_microphone_allowed_for_own_origin_only(client):
    """The voice assistant needs the mic on our own pages; nothing else gets it."""
    policy = client.get("/api/health").headers["Permissions-Policy"]
    assert "microphone=(self)" in policy and "camera=()" in policy


def test_vercel_headers_match_flask():
    import json
    import os
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    with open(os.path.join(root, "vercel.json")) as f:
        cfg = json.load(f)
    values = [h["value"] for rule in cfg.get("headers", []) for h in rule["headers"]
              if h["key"] == "Permissions-Policy"]
    assert values and all("microphone=(self)" in v for v in values)
