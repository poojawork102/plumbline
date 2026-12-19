import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import Sustainability, { chosenLayout } from "../pages/Sustainability.jsx";
import { buildPlacement } from "../lib/geometry.js";
import { FIXTURES } from "./fixtures.js";
import { AuthProvider } from "../lib/auth.jsx";

const WATER = { saved_gal: 27886, saved_pct: 45.6, annual_gal: 33288, legacy_annual_gal: 61174,
  breakdown: { toilet: 9344, shower: 20440, faucet: 3504 }, legacy_breakdown: { toilet: 25550, shower: 29200, faucet: 6424 } };
const WS = { certified_count: 2, total: 3, items: [
  { category: "toilet", name: "Veil Toilet", rated: 1.0, limit: 1.28, unit: "gpf", certified: true },
  { category: "shower", name: "Moxie Shower", rated: 2.5, limit: 2.0, unit: "gpm", certified: false },
  { category: "faucet", name: "Purist Faucet", rated: 1.2, limit: 1.5, unit: "gpm", certified: true },
] };

afterEach(() => { sessionStorage.clear(); vi.unstubAllGlobals(); });
const page = () => render(<MemoryRouter><AuthProvider><Sustainability /></AuthProvider></MemoryRouter>);

describe("Sustainability page", () => {
  it("shows the current design's numbers, chart, equivalents and WaterSense table", () => {
    sessionStorage.setItem("plumbline_last_design", JSON.stringify({ selected_option: "Option A", edits: {},
      design: { status: "ok", inputs: { theme: "Japanese Zen", length_ft: 10, width_ft: 8, household: 4 },
        metrics: { water: WATER }, watersense: WS } }));
    page();
    expect(screen.getByText(/Your Japanese Zen design · 10×8 ft · household of 4/)).toBeInTheDocument();
    expect(screen.getByText("27,886 gal")).toBeInTheDocument();
    expect(screen.getByText("1,05,549 litres")).toBeInTheDocument();     // 27,886 × 3.785
    expect(screen.getByText("289 L")).toBeInTheDocument();                // per day
    expect(screen.getByText("−16,206 gal")).toBeInTheDocument();          // toilet saving
    // bars are scaled to the largest single fixture (legacy shower 29,200)
    expect(screen.getByText("29,200 gal").style.width).toBe("100%");
    const row = screen.getByText("Moxie Shower").closest("tr");
    expect(within(row).getByText("✗ Above limit")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open in Planner/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download PDF report" })).toBeInTheDocument();
  });

  it("falls back to a sample bundle with a household slider", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200,
      json: () => Promise.resolve({ household: 4, water: WATER, watersense: WS, rupees_saved: 1 }) }));
    page();
    expect(await screen.findByText("27,886 gal")).toBeInTheDocument();
    expect(screen.getByLabelText("Household size")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Download PDF report" })).toBeNull();
  });
});


describe("layout preview on the Sustainability page", () => {
  const A = [buildPlacement(FIXTURES[0], "top", 60, 96, 120), buildPlacement(FIXTURES[1], "top", 6, 96, 120)]
    .map((p) => ({ ...p, name: p.category }));
  const B = [buildPlacement(FIXTURES[0], "right", 0, 96, 120), buildPlacement(FIXTURES[1], "left", 30, 96, 120)]
    .map((p) => ({ ...p, name: p.category }));
  const EDITED = [buildPlacement(FIXTURES[0], "bottom", 60, 96, 120)].map((p) => ({ ...p, name: p.category }));
  const session = (extra) => ({ selected_option: "Option B", edits: {}, ...extra,
    design: { status: "ok", inputs: { theme: "Japanese Zen", length_ft: 10, width_ft: 8, household: 4 },
      metrics: { water: WATER }, watersense: WS, vastu: { enabled: true, walls: { top: "north", right: "east", bottom: "south", left: "west" } },
      layout: { room_in: { width: 96, length: 120 }, placements: A, fixtures: FIXTURES },
      options: [{ id: "Option A", name: "Wet corner", placements: A }, { id: "Option B", name: "Split zones", placements: B }] } });

  it("shows the option the person picked, read-only, with the Vastu north arrow", () => {
    sessionStorage.setItem("plumbline_last_design", JSON.stringify(session()));
    page();
    const plan = screen.getByTestId("sus-plan");
    expect(within(plan).getByText(/Your layout · Option B/)).toBeInTheDocument();
    expect(within(plan).getByText("Split zones")).toBeInTheDocument();
    expect(within(plan).getByTestId("fixture-shower")).toHaveAttribute("aria-label", "shower on right wall");
    expect(within(plan).getByTestId("fixture-shower")).toHaveAttribute("tabindex", "-1");     // not draggable here
    expect(within(plan).getByTestId("compass")).toBeInTheDocument();
  });

  it("shows the person's drag edits for that option", () => {
    const s = session({ edits: { "Option B": { placements: EDITED } } });
    expect(chosenLayout(s)).toMatchObject({ edited: true, placements: EDITED });
    sessionStorage.setItem("plumbline_last_design", JSON.stringify(s));
    page();
    expect(screen.getByText(/Option B \(edited\)/)).toBeInTheDocument();
    expect(screen.getByTestId("fixture-shower")).toHaveAttribute("aria-label", "shower on bottom wall");
  });

  it("no layout panel without a design", () => {
    expect(chosenLayout(null)).toBeNull();
  });
});

describe("How it's calculated", () => {
  it("is a small button that opens and closes a note instead of a panel", async () => {
    const { fireEvent } = await import("@testing-library/react");
    sessionStorage.setItem("plumbline_last_design", JSON.stringify({ selected_option: "Option A", edits: {},
      design: { status: "ok", inputs: { theme: "Japanese Zen", length_ft: 10, width_ft: 8, household: 4 },
        metrics: { water: WATER }, watersense: WS } }));
    page();
    const btn = screen.getByRole("button", { name: /How it's calculated/ });
    expect(screen.queryByRole("note")).toBeNull();
    fireEvent.click(btn);
    expect(screen.getByRole("note")).toHaveTextContent("5 flushes, an 8-minute shower");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("note")).toBeNull();
    fireEvent.click(btn);
    fireEvent.mouseDown(document.body);                   // click elsewhere
    expect(screen.queryByRole("note")).toBeNull();
    fireEvent.click(btn);
    fireEvent.click(btn);                                 // second click toggles it shut
    expect(btn).toHaveAttribute("aria-expanded", "false");
  });
});
