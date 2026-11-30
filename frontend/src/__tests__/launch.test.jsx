// Pre-deploy checklist: 404 page, legal pages, footer, per-route meta, honeypot.
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App.jsx";
import { AuthProvider } from "../lib/auth.jsx";
import { PAGE_META } from "../lib/meta.js";

afterEach(() => vi.unstubAllGlobals());

function renderAt(path) {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))));
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider><App /></AuthProvider>
    </MemoryRouter>,
  );
}

describe("launch checklist", () => {
  it("unknown routes show a 404 page instead of silently redirecting", async () => {
    renderAt("/no-such-page");
    expect(await screen.findByText("Nothing here is plumb.")).toBeInTheDocument();
    expect(document.title).toMatch(/not found/i);
    expect(document.querySelector('meta[name="robots"]').content).toContain("noindex");
  });

  it("privacy and terms render and are linked from the footer", async () => {
    renderAt("/privacy");
    expect(await screen.findByRole("heading", { name: "Privacy policy" })).toBeInTheDocument();
    const footer = screen.getByRole("contentinfo");
    expect(footer.querySelector('a[href="/privacy"]')).not.toBeNull();
    expect(footer.querySelector('a[href="/terms"]')).not.toBeNull();
  });

  it("sets a unique title and description on every public route", () => {
    const titles = new Set();
    for (const path of ["/", "/planner", "/sustainability", "/privacy", "/terms"]) {
      const { unmount } = renderAt(path);
      expect(document.title).toBe(PAGE_META[path].title);
      expect(document.querySelector('meta[name="description"]').content).toBe(PAGE_META[path].description);
      titles.add(document.title);
      unmount();
    }
    expect(titles.size).toBe(5);
  });

  it("private pages are noindex", () => {
    renderAt("/login");
    expect(document.querySelector('meta[name="robots"]').content).toContain("noindex");
  });

  it("sign-up has a honeypot hidden from people and keyboard users", async () => {
    renderAt("/login");
    (await screen.findByRole("tab", { name: "Create account" })).click();
    await screen.findByRole("button", { name: "Create account" });
    const hp = document.querySelector(".hp-field input");
    expect(hp.tabIndex).toBe(-1);
    expect(hp.closest(".hp-field").getAttribute("aria-hidden")).toBe("true");
  });

  it("has a skip-to-content link", () => {
    renderAt("/");
    expect(screen.getByText("Skip to content").getAttribute("href")).toBe("#main");
  });
});
