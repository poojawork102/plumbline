// Browser speech: recognition (Chrome / Edge / Safari) and synthesis (all
// modern browsers). Everything degrades to typing when unavailable.
import { compactMoney } from "./money.js";

export function recognitionSupported() {
  return typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function createRecognition(lang = "en-IN") {
  const R = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!R) return null;
  const rec = new R();
  rec.lang = lang;                // Indian English understands "lakh", "crore"
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  return rec;
}

export function speak(text, { lang = "en-IN", enabled = true } = {}) {
  if (!enabled || !text || typeof window === "undefined" || !window.speechSynthesis) return;
  try {
    window.speechSynthesis.cancel();
    const u = new window.SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 1.02;
    window.speechSynthesis.speak(u);
  } catch {
    /* speech is a nicety; never break the planner over it */
  }
}

export function stopSpeaking() {
  try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
}

/** A sentence or two a person would want read aloud about a design. */
export function speakableSummary(design, option) {
  if (!design) return "";
  if (design.status !== "ok") return `I couldn't find a valid design. ${design.message || ""}`.trim();
  const m = design.metrics;
  const parts = [
    `${option ? `${option.id}, ${option.name}.` : ""} Total ${compactMoney(m.total_cost, design.currency)
      .replace("₹", "rupees ").replace(" L", " lakh").replace(" Cr", " crore")},`,
    `${m.budget_used_pct} percent of your budget.`,
    `It saves about ${m.water.saved_gal.toLocaleString("en-IN")} gallons of water a year.`,
  ];
  if (option?.vastu) parts.push(`Vastu score ${option.vastu.score} out of 100.`);
  const first = !option || option.id === design.options?.[0]?.id;
  if (first && design.options?.length > 1) parts.push(`There are ${design.options.length} options; say "show option B" to compare.`);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export function speakableExplanation(design, option) {
  if (!design || design.status !== "ok") return "There is no design to explain yet.";
  const bits = [];
  // The written rationale describes Option A; other options explain themselves.
  const first = !option || option.id === design.options?.[0]?.id;
  if (first && design.rationale?.why_this_works) bits.push(design.rationale.why_this_works);
  else if (option?.summary) bits.push(option.summary.split(" Vastu ")[0]);
  if (option?.vastu) {
    const missed = option.vastu.rules.filter((r) => !r.passed).map((r) => r.label.toLowerCase());
    bits.push(missed.length ? `For Vastu, it misses: ${missed.join("; ")}.` : "It meets every Vastu guideline we check.");
  }
  if (first && design.rationale?.tradeoff) bits.push(design.rationale.tradeoff);
  return bits.join(" ");
}
