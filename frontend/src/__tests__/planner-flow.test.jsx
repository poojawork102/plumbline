import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import Planner from "../pages/Planner.jsx";
import { AuthProvider } from "../lib/auth.jsx";
import { clearDesign, rememberDesign } from "../lib/designStore.js";
import Home from "../pages/Home.jsx";
import { speakableDraft } from "../lib/speech.js";
import { buildPlacement } from "../lib/geometry.js";
import { FIXTURES } from "./fixtures.js";

const placements = [
  { ...buildPlacement(FIXTURES[0], "top", 60, 96, 120), id: "S", name: "Shower" },
  { ...buildPlacement(FIXTURES[1], "top", 6, 96, 120), id: "T", name: "Toilet" },
  { ...buildPlacement(FIXTURES[2], "right", 60, 96, 120), id: "V", name: "Vanity" },
];
const DESIGN = {
  status: "ok", currency: "INR", inputs: { length_ft: 10, width_ft: 8, theme: "Japanese Zen" },
  bundle: [], layout: { room_in: { width: 96, length: 120 }, placements, fixtures: FIXTURES },
  options: [{ id: "Option A", name: "Wet corner", source: "deterministic", summary: "Places the shower…", placements,
    features: { open_floor_pct: 80, wet_zone_grouped: true, toilet_screened: true, walls: {} } }],
  metrics: { total_cost: 592000, budget_used_pct: 98.7, space_utilization_pct: 15, water: { saved_gal: 22447, saved_pct: 48 } },
  checks: [{ name: "Budget", passed: true, detail: "₹5,92,000 of ₹6,00,000 (99%)" }, { name: "Door swing", passed: false, detail: "x" }],
  watersense: { items: [{ category: "toilet", rated: 1, limit: 1.28, unit: "gpf", certified: true }] },
  reasoning: [{ stage: "understand", title: "Understand the brief", actor: "regex", short: "10×8 ft", summary: "" }],
  rationale: { headline: "Calm and compact" }, vastu: { enabled: false },
};
const PARSED = { length_ft: 12, width_ft: 9, budget: 650000, theme: "Classic Luxury", household: 3,
  prioritize_smart: false, vastu: true, door_facing: "north", assumed: [], reading: "A marble Vastu bath." };

let calls;
function route(url, init) {
  const body = init?.body ? JSON.parse(init.body) : null;
  calls.push({ url, body });
  const ok = (json) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(json) });
  if (url.endsWith("/api/config")) return ok({ themes: ["Minimalist Modern", "Japanese Zen", "Classic Luxury"], currency: "INR" });
  if (url.endsWith("/api/design/preview")) return ok({ status: "success", parsed: PARSED, problem: null });
  if (url.endsWith("/api/design")) return ok({ status: "success", parsed: { ...PARSED, ...body.params }, data: DESIGN, elapsed_ms: 5 });
  if (url.endsWith("/api/voice/command")) {
    const t = body.text.toLowerCase();
    if (t === "yes") return ok({ action: "confirm", args: {}, say: "Building it now." });
    if (t.includes("budget")) return ok({ action: "refine", args: { changes: { budget: 900000 } }, say: null });
    return ok({ action: "design", args: { prompt: body.text }, say: null });
  }
  return ok({});
}

function renderPlanner() {
  return render(<MemoryRouter><AuthProvider><Planner /></AuthProvider></MemoryRouter>);
}

async function command(text) {
  fireEvent.change(screen.getByLabelText("Type a command"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

describe("voice brief -> review -> confirm", () => {
  beforeEach(() => {
    calls = [];
    vi.stubGlobal("fetch", vi.fn(route));
    window.speechSynthesis = { speak: vi.fn(), cancel: vi.fn() };
    window.SpeechSynthesisUtterance = function U(t) { this.text = t; };
  });
  afterEach(() => { vi.unstubAllGlobals(); delete window.speechSynthesis; });

  it("fills the controls and waits; nothing is built until yes", async () => {
    renderPlanner();
    await command("12 by 9 marble vastu bath, door facing north, 3 people, 6.5 lakh");
    const card = await screen.findByTestId("draft");
    expect(within(card).getByText("12 × 9 ft")).toBeInTheDocument();
    expect(within(card).getByText("Vastu · door north")).toBeInTheDocument();
    expect(screen.getByText(/I understood: a 12 by 9 foot bathroom, Classic Luxury/)).toBeInTheDocument();
    // controls now show the brief and can be edited before building
    expect(screen.getByLabelText("Follow Vastu Shastra")).toBeChecked();
    expect(screen.getByLabelText("Door wall faces")).toHaveValue("north");
    expect(calls.some((c) => c.url.endsWith("/api/design"))).toBe(false);

    // a spoken change updates the draft, still without building
    await command("make the budget 9 lakh");
    await screen.findByText(/Updated the budget\. Now: .*budget 9 lakh/);
    expect(calls.some((c) => c.url.endsWith("/api/design"))).toBe(false);

    await command("yes");
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/api/design"))).toBe(true));
    const build = calls.find((c) => c.url.endsWith("/api/design"));
    expect(build.body.params).toMatchObject({ length_ft: 12, width_ft: 9, budget: 900000, vastu: true, door_facing: "north" });
    await waitFor(() => expect(screen.queryByTestId("draft")).toBeNull());
  });

  it("the Build design button and Discard work without voice", async () => {
    renderPlanner();
    await command("a bathroom please");
    await screen.findByTestId("draft");
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByTestId("draft")).toBeNull();

    await command("a bathroom please");
    fireEvent.click(within(await screen.findByTestId("draft")).getByRole("button", { name: "Build design" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/api/design"))).toBe(true));
  });

  it("reasoning and checks live in their own tab with an issue badge", async () => {
    renderPlanner();
    fireEvent.click(screen.getByRole("button", { name: "Generate options" }));
    expect(await screen.findByTestId("checks-badge")).toHaveTextContent("1 issue");
    expect(screen.queryByText("Understand the brief")).toBeNull();          // not on the design tab
    fireEvent.click(screen.getByRole("tab", { name: /Reasoning & checks/ }));
    const insights = screen.getByTestId("insights");
    expect(within(insights).getByText("Understand the brief")).toBeInTheDocument();
    expect(within(insights).getByText("Door swing")).toBeInTheDocument();
    expect(screen.queryByTestId("floorplan")).toBeNull();
    // the voice assistant (and its conversation) stays available on this tab
    expect(screen.getByLabelText("Type a command")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Design" }));
    expect(screen.getByTestId("floorplan")).toBeInTheDocument();
  });
});

describe("speakableDraft", () => {
  const p = { length_ft: 10, width_ft: 8, theme: "Japanese Zen", household: 4, budget: 600000,
    prioritize_smart: true, vastu: true, door_facing: "east" };
  it("reads back the brief and asks for a yes", () => {
    const s = speakableDraft(p, { assumed: ["theme", "door direction (east)"] });
    expect(s).toBe("I understood: a 10 by 8 foot bathroom, Japanese Zen, for 4 people, budget 6 lakh, " +
      "with smart fixtures, following Vastu with the door facing east. I assumed the theme and the door direction. " +
      "Say yes to build it, or tell me what to change.");
  });
  it("says what changed, and blocks on a problem", () => {
    expect(speakableDraft(p, { changed: ["length_ft", "width_ft"] })).toMatch(/^Updated the size\. Now:/);
    expect(speakableDraft(p, { problem: "length ft must be between 4 and 30" }))
      .toMatch(/But length ft must be between 4 and 30\. Please change that first\.$/);
  });
});

describe("planner remembers the design for the session", () => {
  beforeEach(() => {
    calls = [];
    clearDesign();
    vi.stubGlobal("fetch", vi.fn(route));
  });
  afterEach(() => { vi.unstubAllGlobals(); clearDesign(); });

  it("keeps the design, option and controls after leaving the page and coming back", async () => {
    const first = renderPlanner();
    fireEvent.click(screen.getByRole("button", { name: "Generate options" }));
    await screen.findByTestId("floorplan");
    fireEvent.change(screen.getByLabelText("Household"), { target: { value: "7" } });
    first.unmount();                                   // e.g. went to Sustainability

    const designCalls = calls.filter((c) => c.url.endsWith("/api/design")).length;
    renderPlanner();
    expect(screen.getByTestId("floorplan")).toBeInTheDocument();          // no rebuild needed
    expect(screen.getByRole("radio", { name: /Option A/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("7 people")).toBeInTheDocument();
    expect(calls.filter((c) => c.url.endsWith("/api/design")).length).toBe(designCalls);
  });

  it("starts over after visiting the Home page", async () => {
    const first = renderPlanner();
    fireEvent.click(screen.getByRole("button", { name: "Generate options" }));
    await screen.findByTestId("floorplan");
    first.unmount();
    const home = render(<MemoryRouter><Home /></MemoryRouter>);
    home.unmount();
    renderPlanner();
    expect(screen.queryByTestId("floorplan")).toBeNull();
  });

  it("does not keep the design in browser storage, so a refresh starts over", async () => {
    renderPlanner();
    fireEvent.click(screen.getByRole("button", { name: "Generate options" }));
    await screen.findByTestId("floorplan");
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.getItem("plumbline_last_design")).toBeNull();
  });

  it("a saved-project link wins over the session", async () => {
    rememberDesign({ design: DESIGN, params: {}, edits: {} });
    render(<MemoryRouter initialEntries={["/planner?project=5"]}><AuthProvider><Planner /></AuthProvider></MemoryRouter>);
    expect(screen.queryByTestId("floorplan")).toBeNull();
  });
});
