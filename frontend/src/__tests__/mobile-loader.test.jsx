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
    document.documentElement.classList.remove("no-splash");
    sessionStorage.clear();
  });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ""; });

  it("lets the animation finish, fades out, removes itself and remembers it played", async () => {
    const p = dismissSplash({ minMs: 1900, now: () => 400 });
    const el = document.getElementById("splash");
    vi.advanceTimersByTime(1400);              // 400 + 1400 < 1900: still playing
    expect(el).not.toHaveClass("done");
    vi.advanceTimersByTime(150);
    expect(el).toHaveClass("done");            // fading
    vi.advanceTimersByTime(500);
    await expect(p).resolves.toBe(true);
    expect(document.getElementById("splash")).toBeNull();
    expect(sessionStorage.getItem("plumbline_splash_seen")).toBe("1");
  });

  it("goes immediately when it already played this session", async () => {
    document.documentElement.classList.add("no-splash");
    const p = dismissSplash({ minMs: 1900, now: () => 0 });
    vi.advanceTimersByTime(1);                 // no 1.9 s wait: everything fires at once
    await expect(p).resolves.toBe(true);
    expect(document.getElementById("splash")).toBeNull();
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
