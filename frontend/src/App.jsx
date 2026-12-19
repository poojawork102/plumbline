import { lazy, Suspense, useEffect, useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./lib/auth.jsx";
import { usePageMeta } from "./lib/meta.js";
import { ROLE_LABELS } from "./lib/personas.js";
import { useTheme } from "./lib/theme.js";
import Home from "./pages/Home.jsx";
import { Privacy, Terms } from "./pages/Legal.jsx";
import Login from "./pages/Login.jsx";
import NotFound from "./pages/NotFound.jsx";
import Planner from "./pages/Planner.jsx";
import Projects from "./pages/Projects.jsx";
import Sustainability from "./pages/Sustainability.jsx";

const Admin = lazy(() => import("./pages/Admin.jsx"));

export function RequireAuth({ children, admin = false }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <p className="muted center pad">Loading…</p>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (admin && user.role !== "admin") return <p className="banner error">Admin access required.</p>;
  return children;
}

function Nav() {
  const { user, isAdmin, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);      // close the phone menu on navigation

  return (
    <nav className={`nav ${open ? "open" : ""}`} aria-label="Main">
      <NavLink to="/" className="brand">PLUMBLINE</NavLink>
      <button type="button" className="theme-toggle nav-theme" onClick={toggle} data-testid="theme-toggle"
        aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} title={`${theme === "dark" ? "Light" : "Dark"} mode`}>
        {theme === "dark" ? "☀" : "☾"}
      </button>
      <button type="button" className="nav-menu-btn" aria-expanded={open} aria-controls="nav-menu"
        aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((o) => !o)} data-testid="nav-menu">
        <span aria-hidden="true">{open ? "✕" : "☰"}</span>
      </button>
      <div className="nav-menu" id="nav-menu">
        <div className="nav-links">
          <NavLink to="/planner">Planner</NavLink>
          <NavLink to="/sustainability">Sustainability</NavLink>
          {user && <NavLink to="/projects">My projects</NavLink>}
          {isAdmin && <NavLink to="/admin">Admin</NavLink>}
        </div>
        <div className="nav-user">
          {user ? (
            <>
              <span className="muted small">{user.email} · <span className="role-badge">{ROLE_LABELS[user.role] || user.role}</span></span>
              <button type="button" className="btn small" onClick={logout}>Sign out</button>
            </>
          ) : (
            <NavLink to="/login" className="btn small">Sign in</NavLink>
          )}
        </div>
      </div>
    </nav>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <span>Plumbline is an independent student prototype, not affiliated with or endorsed by any manufacturer.</span>
      <nav aria-label="Legal">
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
      </nav>
    </footer>
  );
}

export default function App() {
  const { pathname } = useLocation();
  usePageMeta(pathname);
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <Nav />
      <main className="main" id="main">
        <Suspense fallback={<p className="muted center pad">Loading…</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/planner" element={<Planner />} />
            <Route path="/sustainability" element={<Sustainability />} />
            <Route path="/login" element={<Login />} />
            <Route path="/projects" element={<RequireAuth><Projects /></RequireAuth>} />
            <Route path="/admin" element={<RequireAuth admin><Admin /></RequireAuth>} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
