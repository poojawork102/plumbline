import { useEffect, useState } from "react";

const STAGES = [
  "Reading your brief…",
  "Choosing products within budget…",
  "Arranging fixtures against the walls…",
  "Checking clearances and the door swing…",
  "Comparing alternative layouts…",
  "Writing the explanation…",
];

/** What the designer is doing while a design is generated, with elapsed time,
 *  so a slower AI response never looks like a frozen page. */
export default function LoadingStages({ stepMs = 2200 }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const id = setInterval(() => setT(Date.now() - started), 250);
    return () => clearInterval(id);
  }, []);
  const i = Math.min(STAGES.length - 1, Math.floor(t / stepMs));
  return (
    <div className="loading-stages" role="status" aria-live="polite" data-testid="loading">
      <span className="loading-dot" aria-hidden="true" />
      <span>{STAGES[i]}</span>
      <span className="muted small">{Math.floor(t / 1000)}s</span>
      {t > 15000 && <p className="muted small">The AI is taking a while — the built-in solver will finish the design if it doesn't answer soon.</p>}
    </div>
  );
}
