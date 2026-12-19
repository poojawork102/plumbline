// The design the person is working on, kept in memory only.
//
// It survives moving between pages inside the app (Planner -> Sustainability
// -> back), but a refresh starts fresh, and so does going back to the Home
// page (Home calls clearDesign()).
let current = null;

// Earlier versions kept the design in sessionStorage, which made it survive a
// refresh. Drop that leftover so an old design doesn't linger in the browser.
try { sessionStorage.removeItem("plumbline_last_design"); } catch { /* storage blocked */ }

export function rememberDesign(value) {
  current = value && typeof value === "object" ? value : null;
}

export function loadPlannerSession() {
  return current;
}

export function clearDesign() {
  current = null;
}
