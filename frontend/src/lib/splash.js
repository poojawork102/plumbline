// Fade out the loader in index.html once the app has rendered, but not before
// its animation has played (so it never just flickers), and only once per
// browser session.
export const SPLASH_MS = 1900;
const SEEN = "plumbline_splash_seen";

export function dismissSplash({ minMs = SPLASH_MS, doc = document, now = () => performance.now() } = {}) {
  const el = doc.getElementById("splash");
  if (!el) return Promise.resolve(false);
  const skipped = doc.documentElement.classList.contains("no-splash");
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const wait = skipped ? 0 : Math.max(0, (reduced ? 500 : minMs) - now());
  return new Promise((resolve) => {
    setTimeout(() => {
      el.classList.add("done");
      try { sessionStorage.setItem(SEEN, "1"); } catch { /* storage blocked */ }
      setTimeout(() => { el.remove(); resolve(true); }, skipped ? 0 : 500);
    }, wait);
  });
}
