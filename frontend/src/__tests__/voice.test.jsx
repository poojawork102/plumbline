import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import VoiceAgent from "../components/VoiceAgent.jsx";
import FloorPlan from "../components/FloorPlan.jsx";
import OptionPicker from "../components/OptionPicker.jsx";
import { VastuChecks } from "../components/DesignSummary.jsx";
import { speakableExplanation, speakableSummary } from "../lib/speech.js";
import { buildPlacement } from "../lib/geometry.js";
import { FIXTURES, ROOM } from "./fixtures.js";

const vastuReport = {
  score: 83, door_facing: "east",
  rules: [
    { id: "toilet_zone", label: "Toilet in the west, north-west, south or south-west", passed: true, detail: "toilet is in the west" },
    { id: "toilet_axis", label: "Seated on the toilet you face north or south", passed: false, detail: "you face east" },
  ],
};
const design = {
  status: "ok", currency: "INR",
  metrics: { total_cost: 592000, budget_used_pct: 98.7, water: { saved_gal: 22447 } },
  options: [{ id: "Option A", name: "Wet corner", summary: "s", vastu: vastuReport }, { id: "Option B", name: "Split" }],
  rationale: { why_this_works: "The shower anchors the far wall.", tradeoff: "Uses most of the budget." },
};

describe("speech text", () => {
  it("summarises cost, water, Vastu and how to compare", () => {
    const s = speakableSummary(design, design.options[0]);
    expect(s).toContain("Option A, Wet corner.");
    expect(s).toContain("rupees 5.9 lakh");
    expect(s).toContain("22,447 gallons");
    expect(s).toContain("Vastu score 83 out of 100");
    expect(s).toContain('show option B');
  });

  it("explains the design including missed Vastu rules", () => {
    const s = speakableExplanation(design, design.options[0]);
    expect(s).toContain("The shower anchors the far wall.");
    expect(s).toContain("seated on the toilet you face north or south");
    expect(s).toContain("Uses most of the budget.");
  });

  it("on option B, explains option B (not A's rationale) and drops the compare hint", () => {
    const b = { id: "Option B", name: "Split", summary: "Places the shower on the left wall. Vastu 75/100: 4 of 6 guidelines met." };
    const exp = speakableExplanation(design, b);
    expect(exp).toBe("Places the shower on the left wall.");
    expect(speakableSummary(design, b)).not.toContain("show option B");
  });

  it("handles infeasible and empty designs", () => {
    expect(speakableSummary({ status: "infeasible", message: "Room too small." })).toContain("Room too small.");
    expect(speakableExplanation(null)).toMatch(/no design/);
  });
});

describe("VoiceAgent", () => {
  let instances;
  beforeEach(() => {
    instances = [];
    window.speechSynthesis = { speak: vi.fn(), cancel: vi.fn() };
    window.SpeechSynthesisUtterance = function U(text) { this.text = text; };
    window.webkitSpeechRecognition = function Rec() {
      this.start = vi.fn();
      this.stop = vi.fn(() => this.onend?.());
      this.abort = vi.fn();
      instances.push(this);
    };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.webkitSpeechRecognition;
    delete window.speechSynthesis;
  });

  function mockApi(reply) {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ status: "success", ...reply }) });
    vi.stubGlobal("fetch", f);
    return f;
  }

  it("typed command -> server action -> onAction -> spoken follow-up", async () => {
    const fetchMock = mockApi({ action: "select_option", args: { index: 1 }, say: "Showing option B." });
    const onAction = vi.fn().mockResolvedValue("Option B, Split.");
    render(<VoiceAgent context={{ has_design: true }} onAction={onAction} />);
    fireEvent.change(screen.getByLabelText("Type a command"), { target: { value: "show option b" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Option B, Split.");
    expect(onAction).toHaveBeenCalledWith("select_option", { index: 1 });
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ text: "show option b", context: { has_design: true } });
    expect(screen.getByText("show option b")).toBeInTheDocument();
    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(2);   // the ack and the follow-up
  });

  it("listens with the microphone and acts on the final transcript", async () => {
    mockApi({ action: "view", args: { mode: "3d" }, say: "Switching to the 3D view." });
    const onAction = vi.fn().mockResolvedValue(null);
    render(<VoiceAgent context={{ has_design: true }} onAction={onAction} />);
    fireEvent.click(screen.getByTestId("mic"));
    const rec = instances[0];
    expect(rec.lang).toBe("en-IN");
    expect(rec.start).toHaveBeenCalled();
    act(() => rec.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: "switch to 3d" }], { isFinal: true })] }));
    expect(screen.getByRole("status")).toHaveTextContent("switch to 3d");
    act(() => rec.onend());
    await waitFor(() => expect(onAction).toHaveBeenCalledWith("view", { mode: "3d" }));
    expect(await screen.findByText("Switching to the 3D view.")).toBeInTheDocument();
  });

  it("explains a blocked microphone", () => {
    render(<VoiceAgent context={{}} onAction={vi.fn()} />);
    fireEvent.click(screen.getByTestId("mic"));
    act(() => instances[0].onerror({ error: "not-allowed" }));
    expect(screen.getByText(/Microphone access is blocked/)).toBeInTheDocument();
  });

  it("falls back to typing when the browser has no speech recognition", () => {
    delete window.webkitSpeechRecognition;
    render(<VoiceAgent context={{}} onAction={vi.fn()} />);
    expect(screen.getByTestId("mic")).toBeDisabled();
    expect(screen.getByText(/type instead/)).toBeInTheDocument();
    expect(screen.getByLabelText("Type a command")).toBeEnabled();
  });

  it("muting stops speech", async () => {
    mockApi({ action: "help", args: {}, say: "Try: show option B" });
    render(<VoiceAgent context={{}} onAction={vi.fn().mockResolvedValue(null)} />);
    fireEvent.click(screen.getByLabelText("Speak"));
    fireEvent.change(screen.getByLabelText("Type a command"), { target: { value: "help" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Try: show option B");
    expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  it("shows server errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429, json: () => Promise.resolve({ message: "Too many requests" }) }));
    render(<VoiceAgent context={{}} onAction={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Type a command"), { target: { value: "hi" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Too many requests")).toBeInTheDocument();
  });
});

describe("Vastu UI", () => {
  it("north arrow points at the wall that faces north", () => {
    const placements = [buildPlacement(FIXTURES[0], "top", 60, ROOM.width, ROOM.length)];
    const { rerender } = render(<FloorPlan room={ROOM} placements={placements} fixtures={FIXTURES}
      compass={{ top: "west", right: "north", bottom: "east", left: "south" }} />);
    expect(screen.getByTestId("compass").querySelector("g").getAttribute("transform")).toBe("rotate(90)");
    expect(screen.getByTestId("compass")).toHaveTextContent("N →");
    rerender(<FloorPlan room={ROOM} placements={placements} fixtures={FIXTURES} compass={null} />);
    expect(screen.queryByTestId("compass")).toBeNull();
  });

  it("option cards show the Vastu score and the checklist shows each rule", () => {
    const opt = { id: "Option A", name: "N", source: "deterministic", features: { open_floor_pct: 80, wet_zone_grouped: true, toilet_screened: true }, vastu: vastuReport };
    render(<><OptionPicker options={[opt]} selected={0} onSelect={() => {}} /><VastuChecks report={vastuReport} /></>);
    expect(screen.getByText("Vastu 83/100")).toHaveClass("good");
    expect(screen.getByText(/Vastu · 83\/100 · door faces east/)).toBeInTheDocument();
    expect(screen.getByText("Seated on the toilet you face north or south").closest("li")).toHaveClass("miss");
  });
});
