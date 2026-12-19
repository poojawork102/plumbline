import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "../App.jsx";
import LoadingStages from "../components/LoadingStages.jsx";
import { AuthProvider } from "../lib/auth.jsx";
import { dismissSplash } from "../lib/splash.js";

describe("water-drop loader", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="splash"></div>';
  });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ""; });

  it("falls back to the clock when the browser can't report animations", async () => {
    const p = dismissSplash({ minMs: 1900, now: () => 400 });
    const el = document.getElementById("splash");
    await vi.advanceTimersByTimeAsync(1400);   // 400 + 1400 < 1900: still playing
    expect(el).not.toHaveClass("done");
    await vi.advanceTimersByTimeAsync(150);
    expect(el).toHaveClass("done");            // fading
    await vi.advanceTimersByTimeAsync(500);
    await expect(p).resolves.toBe(true);
    expect(document.getElementById("splash")).toBeNull();
  });

  it("waits for the animation itself, however late the page started showing it (slow phones)", async () => {
    const el = document.getElementById("splash");
    let finish;
    const anim = { finished: new Promise((r) => { finish = r; }) };
    el.getAnimations = () => [anim];
    // The page has been loading for 5 s already: the old clock rule would hide it at once.
    const p = dismissSplash({ now: () => 5000, maxMs: 4000 });
    await vi.advanceTimersByTimeAsync(1500);
    expect(el).not.toHaveClass("done");        // still playing
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(el).toHaveClass("done");
    await vi.advanceTimersByTimeAsync(500);
    await expect(p).resolves.toBe(true);
  });

  it("never holds the app back if an animation never ends", async () => {
    const el = document.getElementById("splash");
    el.getAnimations = () => [{ finished: new Promise(() => {}) }];
    dismissSplash({ maxMs: 4000 });
    await vi.advanceTimersByTimeAsync(3900);
    expect(el).not.toHaveClass("done");
    await vi.advanceTimersByTimeAsync(200);
    expect(el).toHaveClass("done");
  });

  it("plays again on a refresh, even after it played earlier in this tab", async () => {
    sessionStorage.setItem("plumbline_splash_seen", "1");   // left behind by the old once-per-session rule
    const p = dismissSplash({ minMs: 1900, now: () => 0 });
    const el = document.getElementById("splash");
    await vi.advanceTimersByTimeAsync(1800);
    expect(el).not.toHaveClass("done");        // full animation, not skipped
    await vi.advanceTimersByTimeAsync(600);
    await expect(p).resolves.toBe(true);
  });

  it("does nothing without the splash element", async () => {
    document.body.innerHTML = "";
    await expect(dismissSplash()).resolves.toBe(false);
  });
});

describe("LoadingStages", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("moves through stages with elapsed time and explains a slow AI", () => {
    render(<LoadingStages stepMs={2000} />);
    expect(screen.getByText("Reading your brief…")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(4300); });
    expect(screen.getByText("Arranging fixtures against the walls…")).toBeInTheDocument();
    expect(screen.getByText("4s")).toBeInTheDocument();
    expect(screen.queryByText(/taking a while/)).toBeNull();
    act(() => { vi.advanceTimersByTime(12000); });
    expect(screen.getByText(/built-in solver will finish/)).toBeInTheDocument();
    expect(screen.getByText("Writing the explanation…")).toBeInTheDocument();   // stays on the last stage
  });
});

describe("phone menu", () => {
  beforeEach(() => vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({}) })));
  afterEach(() => vi.unstubAllGlobals());

  it("opens, and closes when you pick a page", () => {
    render(<MemoryRouter initialEntries={["/"]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
    const btn = screen.getByTestId("nav-menu");
    expect(btn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(btn);
    expect(btn).toHaveAttribute("aria-expanded", "true");
    expect(btn.closest("nav")).toHaveClass("open");
    fireEvent.click(screen.getByRole("link", { name: "Sustainability" }));
    expect(screen.getByTestId("nav-menu")).toHaveAttribute("aria-expanded", "false");
  });
});
