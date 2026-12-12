import { money } from "./format.js";

/** ₹6 L / ₹1.5 Cr style amounts for sliders, cards and speech. */
export function compactMoney(v, currency) {
  if (currency !== "INR") return money(v, currency);
  if (v >= 1e7) return `₹${+(v / 1e7).toFixed(2)} Cr`;
  if (v >= 1e5) return `₹${+(v / 1e5).toFixed(1)} L`;
  return money(v, currency);
}
