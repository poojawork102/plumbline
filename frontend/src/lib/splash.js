// Fade out the loader in index.html once the app has rendered, but not before
// its animation has played to the end. It plays on every page load, refresh
// included, on every device.
//
// The wait follows the CSS animations themselves rather than the clock since
// navigation: on a slow phone the loader only appears once the stylesheets
// have arrived, so "1.9 s after the page started loading" cut the animation
// short (or skipped it entirely).
export const SPLASH_MS = 1900;      // fallback when the browser can't report animations
export const MAX_WAIT_MS = 4000;    // never hold the app back longer than this
const REDUCED_MS = 900;             // still frame for people who turn motion off

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function dismissSplash({ minMs = SPLASH_MS, maxMs = MAX_WAIT_MS, doc = document, now = () => performance.now() } = {}) {
  const el = doc.getElementById("splash");
  if (!el) return Promise.resolve(false);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const anims = (!reduced && el.getAnimations?.({ subtree: true })) || [];

  let played;
  if (reduced) played = sleep(REDUCED_MS);
  else if (anims.length) played = Promise.all(anims.map((a) => a.finished.catch(() => {})));
  else played = sleep(Math.max(0, minMs - now()));

  return Promise.race([played, sleep(maxMs)]).then(() => {
    el.classList.add("done");
    return sleep(500).then(() => { el.remove(); return true; });
  });
}
