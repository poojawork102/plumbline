import { Link } from "react-router-dom";

// The plumb-bob mark, swinging off true: the one visual on this page.
function OffPlumb() {
  return (
    <svg className="off-plumb" viewBox="0 0 120 160" aria-hidden="true">
      <line className="true-line" x1="60" y1="8" x2="60" y2="152" />
      <g className="bob">
        <line x1="60" y1="8" x2="60" y2="96" />
        <path d="M60 150 L45 118 A15 15 0 0 1 75 118 Z" />
      </g>
    </svg>
  );
}

export default function NotFound() {
  return (
    <section className="not-found">
      <OffPlumb />
      <h1>Nothing here is plumb.</h1>
      <p className="lead">This address doesn't match a page. The link may be old or mistyped.</p>
      <div className="hero-actions">
        <Link to="/planner" className="btn primary">Open the planner</Link>
        <Link to="/" className="btn">Go home</Link>
      </div>
    </section>
  );
}
