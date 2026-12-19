// Fade out the loader in index.html once the app has rendered, but not before
// its animation has played (so it never just flickers). It plays on every
// page load, refresh included, on every device.
export const SPLASH_MS = 1900;

export function dismissSplash({ minMs = SPLASH_MS, doc = document, now = () => performance.now() } = {}) {
  const el = doc.getElementById("splash");
  if (!el) return Promise.resolve(false);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const wait = Math.max(0, (reduced ? 500 : minMs) - now());
  return new Promise((resolve) => {
    setTimeout(() => {
      el.classList.add("done");
      setTimeout(() => { el.remove(); resolve(true); }, 500);
    }, wait);
  });
}
