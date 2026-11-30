import { useEffect } from "react";

export const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || "pooja.work102@gmail.com";
const DEFAULT_DESC =
  "Describe a bathroom in one sentence and get costed, clearance-verified, WaterSense-checked layout options with the AI's reasoning shown.";

// Per-route <title> and description. Private pages are marked noindex.
export const PAGE_META = {
  "/": { title: "Plumbline — AI bathroom design with verified geometry", description: DEFAULT_DESC },
  "/planner": { title: "Planner · Plumbline",
    description: "Generate three verified bathroom layouts from a plain-English brief, compare them in 2D and 3D, and drag fixtures with live checks." },
  "/sustainability": { title: "Water impact · Plumbline",
    description: "Annual water and cost savings of WaterSense-certified fixtures versus a legacy baseline, modelled from published flow ratings." },
  "/privacy": { title: "Privacy policy · Plumbline", description: "What Plumbline collects, why, who processes it, and how to have it deleted." },
  "/terms": { title: "Terms of use · Plumbline", description: "Terms for using the Plumbline student prototype." },
  "/login": { title: "Sign in · Plumbline", description: DEFAULT_DESC, noindex: true },
  "/projects": { title: "My projects · Plumbline", description: DEFAULT_DESC, noindex: true },
  "/admin": { title: "Admin · Plumbline", description: DEFAULT_DESC, noindex: true },
};
export const NOT_FOUND_META = { title: "Page not found · Plumbline", description: DEFAULT_DESC, noindex: true };

function setMeta(name, content) {
  let el = document.head.querySelector(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute("name", name);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

export function usePageMeta(pathname) {
  useEffect(() => {
    const meta = PAGE_META[pathname] || NOT_FOUND_META;
    document.title = meta.title;
    setMeta("description", meta.description);
    setMeta("robots", meta.noindex ? "noindex, nofollow" : "index, follow");
  }, [pathname]);
}
