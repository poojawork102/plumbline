import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import FloorPlan from "../components/FloorPlan.jsx";
import OptionPicker from "../components/OptionPicker.jsx";
import ReasoningPanel from "../components/ReasoningPanel.jsx";
import { BillOfMaterials, Checks, Metrics } from "../components/DesignSummary.jsx";
import Slider from "../components/Slider.jsx";
import ReportPicker from "../components/ReportPicker.jsx";
import VoiceAgent from "../components/VoiceAgent.jsx";
import LoadingStages from "../components/LoadingStages.jsx";
import { VastuChecks } from "../components/DesignSummary.jsx";
import { defaultReportType, REPORT_TYPES } from "../lib/personas.js";
import { speakableDraft, speakableExplanation, speakableSummary } from "../lib/speech.js";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { arrangementOf, quickProblems } from "../lib/geometry.js";
import { money } from "../lib/format.js";
import { compactMoney } from "../lib/money.js";

export const LAST_DESIGN_KEY = "plumbline_last_design";

/** Remember the planner for this browser session, so leaving the page (to
 *  Sustainability, say) and coming back keeps the design until a new one is
 *  made. Sustainability reads the same record to report on it. */
function rememberDesign(value) {
  try {
    sessionStorage.setItem(LAST_DESIGN_KEY, JSON.stringify(value));
  } catch { /* storage full or blocked: the planner just starts fresh */ }
}

export function loadPlannerSession() {
  try {
    const v = JSON.parse(sessionStorage.getItem(LAST_DESIGN_KEY) || "null");
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

export { compactMoney };

// three.js is ~600 KB: only load it when the 3D tab is opened.
const Room3D = lazy(() => import("../components/Room3D.jsx"));

const EXAMPLES = [
  "8x10 spa bathroom, family of 4, ₹6 lakh, touchless",
  "Compact 6x8 minimalist bath for a couple, 4 lakh budget",
  "12x10 classic luxury marble ensuite, ₹15L, smart toilet",
];

const DEFAULT_PARAMS = {
  length_ft: 10, width_ft: 8, budget: 600000, theme: "Japanese Zen", household: 4,
  prioritize_smart: false, vastu: false, door_facing: "east",
};
const DIRECTIONS = ["north", "east", "south", "west"];
const clampBudget = (b) => Math.min(5000000, Math.max(50000, Math.round(b / 10000) * 10000));

/** "toilet overlaps shower" -> "toilet" */
export function invalidCategories(problems) {
  return new Set((problems || []).map((p) => p.split(" ")[0]));
}

export default function Planner() {
  const { user } = useAuth();
  const [search, setSearch] = useSearchParams();
  // Restore the last session unless a saved project is being opened.
  const [restored] = useState(() => (search.get("project") ? null : loadPlannerSession()));
  const [config, setConfig] = useState(null);
  const [prompt, setPrompt] = useState(restored?.prompt ?? EXAMPLES[0]);
  const [params, setParams] = useState(() => ({ ...DEFAULT_PARAMS, ...(restored?.params || {}) }));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [design, setDesign] = useState(restored?.design || null);
  const [elapsed, setElapsed] = useState(null);
  const [selected, setSelected] = useState(() => {
    const i = (restored?.design?.options || []).findIndex((o) => o.id === restored?.selected_option);
    return i > 0 ? i : 0;
  });
  const [edits, setEdits] = useState(restored?.edits || {});
  const [preview, setPreview] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [view, setView] = useState(restored?.view === "3d" ? "3d" : "2d");
  const [page, setPage] = useState("design");          // "design" | "insights"
  // A brief read by the voice assistant, waiting for the person's "yes".
  const [draft, setDraft] = useState(null);

  const [project, setProject] = useState(null);
  const [projectName, setProjectName] = useState("");
  const [saveMsg, setSaveMsg] = useState(null);

  useEffect(() => {
    api.config().then(setConfig).catch(() => setConfig(null));
  }, []);

  // Re-open a saved cloud project: /planner?project=12
  const projectId = search.get("project");
  useEffect(() => {
    if (!projectId || !user) return;
    api.getProject(projectId)
      .then(({ project: p }) => {
        setProject(p);
        setProjectName(p.name);
        setDesign(p.data.design);
        const idx = Math.max(0, (p.data.design.options || []).findIndex((o) => o.id === p.data.selected_option));
        setSelected(idx);
        setEdits(p.data.edits || {});
        setPreview(null);
      })
      .catch((e) => setError(e.message));
  }, [projectId, user]);

  const option = design?.options?.[selected];
  const edit = option ? edits[option.id] : null;
  const basePlacements = edit?.placements || option?.placements || design?.alternative?.layout?.placements || [];
  const placements = preview || basePlacements;
  const problems = preview ? quickProblems(preview, design.layout.room_in.width, design.layout.room_in.length) : edit?.problems || [];
  const invalid = useMemo(() => invalidCategories(problems), [problems]);
  useEffect(() => {
    rememberDesign({ design, selected_option: option?.id, edits, params, prompt, view });
  }, [design, option?.id, edits, params, prompt, view]);

  const room = design?.layout?.room_in
    || (design && { width: design.inputs.width_ft * 12, length: design.inputs.length_ft * 12 });

  async function generate(payload) {
    setLoading(true);
    setError(null);
    setSaveMsg(null);
    try {
      const r = await api.design(payload);
      setDesign(r.data);
      setDraft(null);
      setElapsed(r.elapsed_ms);
      setSelected(0);
      setEdits({});
      setPreview(null);
      setProject(null);
      if (projectId) setSearch({});
      if (r.parsed) {
        setParams({
          length_ft: r.parsed.length_ft, width_ft: r.parsed.width_ft,
          budget: clampBudget(r.parsed.budget),
          theme: r.parsed.theme, household: r.parsed.household, prioritize_smart: r.parsed.prioritize_smart,
          vastu: Boolean(r.parsed.vastu), door_facing: r.parsed.door_facing || "east",
        });
      }
      return r.data;
    } catch (e) {
      setError(e.message);
      throw e;
    } finally {
      setLoading(false);
    }
  }

  /** Fill the controls from a brief without building anything. */
  async function draftFromBrief(text) {
    const r = await api.previewBrief(text);
    const p = r.parsed;
    const next = {
      length_ft: p.length_ft, width_ft: p.width_ft, budget: clampBudget(p.budget),
      theme: p.theme, household: p.household, prioritize_smart: p.prioritize_smart,
      vastu: Boolean(p.vastu), door_facing: p.door_facing || "east",
    };
    setPrompt(text);
    setParams(next);
    setDraft({ prompt: text, reading: p.reading, assumed: p.assumed || [], problem: r.problem });
    setPage("design");
    return speakableDraft(next, { assumed: p.assumed || [], problem: r.problem });
  }

  async function buildDraft() {
    try {
      return await generate({ params, prompt: draft?.prompt || "" });
    } catch {
      return null;                       // the error banner already says why
    }
  }

  /** Perform a voice-agent action with the same code paths as the buttons.
   *  Nothing is built until the person confirms what was read back. */
  async function onVoiceAction(action, args) {
    switch (action) {
      case "design":
        return draftFromBrief(args.prompt);
      case "refine": {
        const next = { ...params, ...args.changes };
        if (args.changes.budget) next.budget = clampBudget(args.changes.budget);
        if (!DIRECTIONS.includes(next.door_facing)) next.door_facing = "east";
        setParams(next);
        setDraft((d) => d || { prompt: "", reading: null, assumed: [], problem: null });
        return speakableDraft(next, { changed: Object.keys(args.changes) });
      }
      case "confirm": {
        if (!draft) return "There's nothing waiting to be built. Describe a bathroom first.";
        const data = await buildDraft();
        return data ? speakableSummary(data, data.options?.[0]) : "That didn't work — see the message on screen.";
      }
      case "cancel":
        setDraft(null);
        return null;
      case "select_option": {
        const n = design?.options?.length || 0;
        if (!n) return "There are no options yet. Describe a bathroom first.";
        const i = "index" in args ? args.index : (selected + args.relative + n) % n;
        if (i >= n) return `There are only ${n} options.`;
        setSelected(i);
        setPreview(null);
        setPage("design");
        return speakableSummary(design, design.options[i]);
      }
      case "view":
        setView(args.mode);
        setPage("design");
        return null;
      case "report": {
        const type = args.type || defaultReportType(user?.role);
        await api.downloadReport(design, option?.id, edits, type);
        const label = REPORT_TYPES.find((t) => t.id === type)?.label || "the";
        return `Downloaded the ${label} report.`;
      }
      case "save":
        if (!user) return "Please sign in first, then ask me to save again.";
        await save();
        return "Saved to your projects.";
      case "explain":
        return speakableExplanation(design, option);
      case "summary":
        return speakableSummary(design, option);
      default:
        return null;
    }
  }

  function handlePreview(category, placement) {
    const base = basePlacements.filter((p) => p.category !== category && !(category === "vanity" && p.category === "faucet"));
    const prev = basePlacements.find((p) => p.category === category);
    setPreview([...base, { ...prev, ...placement }]);
  }

  async function handleCommit({ category, wall, offset }) {
    const arrangement = { ...arrangementOf(basePlacements), [category]: { wall, offset } };
    setVerifying(true);
    try {
      const r = await api.verifyLayout({
        room: { width_in: room.width, length_in: room.length },
        bundle_ids: design.bundle.map((p) => p.id),
        arrangement,
      });
      setEdits((e) => ({ ...e, [option.id]: { placements: r.placements, problems: r.problems, summary: r.summary } }));
      setSaveMsg(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setPreview(null);
      setVerifying(false);
    }
  }

  function resetEdits() {
    setEdits((e) => {
      const next = { ...e };
      delete next[option.id];
      return next;
    });
  }

  async function save() {
    if (!user) return;
    const data = { design, selected_option: option?.id, edits };
    const name = projectName.trim() || `${design.inputs.theme} ${design.inputs.length_ft}×${design.inputs.width_ft}`;
    try {
      const r = project && project.owner_id === user.id
        ? await api.updateProject(project.id, { name, data })
        : await api.createProject(name, data);
      setProject(r.project);
      setProjectName(r.project.name);
      setSaveMsg(`Saved to cloud · ${new Date(r.project.updated_at).toLocaleTimeString()}`);
    } catch (e) {
      setSaveMsg(`Save failed: ${e.message}`);
    }
  }

  const themes = config?.themes || ["Minimalist Modern", "Japanese Zen", "Classic Luxury"];
  const set = (k) => (v) => setParams({ ...params, [k]: v });
  const cur = config?.currency || "INR";

  const failed = design?.status === "ok"
    ? design.checks.filter((c) => !c.passed).length
      + design.watersense.items.filter((w) => !w.certified).length
      + (edit || preview ? problems.length : 0)
    : 0;
  const checkTotal = design?.status === "ok" ? design.checks.length + design.watersense.items.length : 0;

  return (
    <div className="planner">
      <header className="page-head">
        <div>
          <span className="eyebrow">Design studio</span>
          <h1>Planner</h1>
        </div>
        <div className="seg page-tabs" role="tablist" aria-label="Planner sections">
          <button type="button" role="tab" aria-selected={page === "design"} className={page === "design" ? "on" : ""}
            onClick={() => setPage("design")}>Design</button>
          <button type="button" role="tab" aria-selected={page === "insights"} className={page === "insights" ? "on" : ""}
            onClick={() => setPage("insights")}>
            Reasoning &amp; checks
            {checkTotal > 0 && (
              <span className={`tab-badge ${failed ? "bad" : "ok"}`} data-testid="checks-badge">
                {failed ? `${failed} issue${failed > 1 ? "s" : ""}` : `✓ ${checkTotal}`}
              </span>
            )}
          </button>
        </div>
        {elapsed !== null && <span className="badge">Solved in {elapsed} ms</span>}
      </header>

      {/* Stays mounted across both tabs, so the conversation is never lost. */}
      <VoiceAgent onAction={onVoiceAction}
        context={{ has_design: design?.status === "ok", has_draft: Boolean(draft),
          option_count: design?.options?.length || 0, selected }} />

      {page === "design" ? (
        <>
          <div className={`design-grid ${design && !draft ? "has-design" : ""}`}>
            <aside className="panel side-panel">
              {draft && (
                <div className="draft-card" role="region" aria-label="Review before building" data-testid="draft">
                  <strong>Review before building</strong>
                  {draft.reading && <p className="quote">“{draft.reading}”</p>}
                  <ul className="draft-values">
                    <li>{params.length_ft} × {params.width_ft} ft</li>
                    <li>{params.theme}</li>
                    <li>{params.household} {params.household === 1 ? "person" : "people"}</li>
                    <li>{compactMoney(params.budget, cur)}</li>
                    {params.prioritize_smart && <li>Smart fixtures</li>}
                    {params.vastu && <li>Vastu · door {params.door_facing}</li>}
                  </ul>
                  {draft.assumed?.length > 0 && <p className="muted small">Assumed: {draft.assumed.join(", ")}</p>}
                  {draft.problem && <p className="bad-text small" role="alert">{draft.problem}</p>}
                  <div className="row gap">
                    <button type="button" className="btn primary" onClick={buildDraft} disabled={loading}>
                      {loading ? "Building…" : "Build design"}
                    </button>
                    <button type="button" className="btn" onClick={() => setDraft(null)}>Discard</button>
                  </div>
                  <p className="muted tiny">Adjust the controls below first if anything is off — or just tell me.</p>
                </div>
              )}

              <details className="brief-box" open={!design && !draft}>
                <summary className="panel-title">01 · Type a brief</summary>
                <form onSubmit={(ev) => { ev.preventDefault(); generate({ prompt }).catch(() => {}); }}>
                  <textarea className="brief" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3}
                    aria-label="Describe your bathroom" maxLength={2000} />
                  <div className="chips">
                    {EXAMPLES.map((ex) => (
                      <button type="button" key={ex} className="chip" onClick={() => setPrompt(ex)}>{ex}</button>
                    ))}
                  </div>
                  <button className="btn primary block" disabled={loading}>{loading ? "Designing…" : "Generate options"}</button>
                </form>
              </details>

              <h3 className="panel-title">02 · Controls</h3>
              <form className={`controls ${draft ? "reviewing" : ""}`}
                onSubmit={(ev) => { ev.preventDefault(); (draft ? buildDraft() : generate({ params, prompt: "" }).catch(() => {})); }}>
                <Slider name="length" label="Length" value={params.length_ft} min={4} max={30} step={0.5}
                  format={(v) => `${v} ft`} onChange={set("length_ft")} />
                <Slider name="width" label="Width" value={params.width_ft} min={4} max={30} step={0.5}
                  format={(v) => `${v} ft`} onChange={set("width_ft")} />
                <Slider name="budget" label="Budget" value={params.budget} min={50000} max={5000000} step={10000}
                  format={(v) => compactMoney(v, cur)} onChange={set("budget")} />
                <Slider name="household" label="Household" value={params.household} min={1} max={12}
                  format={(v) => `${v} ${v === 1 ? "person" : "people"}`} onChange={set("household")} />
                <label className="wide field">Theme
                  <select value={params.theme} onChange={(e) => set("theme")(e.target.value)}>{themes.map((t) => <option key={t}>{t}</option>)}</select>
                </label>
                <label className="check wide"><input type="checkbox" checked={params.prioritize_smart} onChange={(e) => set("prioritize_smart")(e.target.checked)} /> Prioritise smart fixtures</label>
                <label className="check wide"><input type="checkbox" checked={params.vastu} onChange={(e) => set("vastu")(e.target.checked)} /> Follow Vastu Shastra</label>
                {params.vastu && (
                  <label className="wide field">Door wall faces
                    <select value={params.door_facing} onChange={(e) => set("door_facing")(e.target.value)}>
                      {DIRECTIONS.map((d) => <option key={d} value={d}>{d[0].toUpperCase() + d.slice(1)}</option>)}
                    </select>
                  </label>
                )}
                <button className={`btn block ${draft ? "primary" : ""}`} disabled={loading}>
                  {draft ? "Build design" : "Apply controls"}
                </button>
              </form>
            </aside>

            <section className="panel canvas-panel">
              <div className="panel-title row">
                <span>Layout {option ? `· ${option.id}` : ""}</span>
                <div className="seg" role="tablist" aria-label="View">
                  <button type="button" role="tab" aria-selected={view === "2d"} className={view === "2d" ? "on" : ""} onClick={() => setView("2d")}>2D plan</button>
                  <button type="button" role="tab" aria-selected={view === "3d"} className={view === "3d" ? "on" : ""} onClick={() => setView("3d")}>3D view</button>
                </div>
              </div>

              {error && <div className="banner error" role="alert">{error}</div>}
              {!design && !loading && (
                <p className="muted center pad">
                  {draft ? "Check the brief on the left, then press Build design or say “yes”." : "Tap the mic and describe your bathroom, or type a brief."}
                </p>
              )}
              {loading && <LoadingStages />}

              {design && design.status !== "ok" && (
                <div className="banner warn" role="alert">
                  <strong>No valid design.</strong> {design.message}
                  {design.alternative && (
                    <> Closest option costs {money(design.alternative.total_cost, design.currency)} (
                      {money(design.alternative.over_budget_by, design.currency)} over budget) — shown below.</>
                  )}
                </div>
              )}

              {design?.options && (
                <OptionPicker options={design.options} selected={selected} edited={edits}
                  onSelect={(i) => { setSelected(i); setPreview(null); }} />
              )}

              {design && room && placements.length > 0 && (
                <>
                  {view === "2d" ? (
                    <FloorPlan room={room} placements={placements} fixtures={design.layout?.fixtures}
                      compass={design.vastu?.enabled ? design.vastu.walls : null}
                      invalid={invalid} editable={design.status === "ok" && !verifying}
                      onPreview={handlePreview} onCommit={handleCommit} />
                  ) : (
                    <Suspense fallback={<p className="muted center pad">Loading 3D…</p>}>
                      <Room3D room={room} placements={placements} bundle={design.bundle || design.alternative?.bundle} invalid={invalid} />
                    </Suspense>
                  )}
                  {design.status === "ok" && (
                    <div className="edit-bar">
                      <span className="muted">
                        {view === "2d" ? "Drag a fixture to any wall — every drop is re-verified by the server." : "Switch to 2D to edit."}
                      </span>
                      {verifying && <span className="badge">Verifying…</span>}
                      {edit && <button type="button" className="btn small" onClick={resetEdits}>Reset to {option.id}</button>}
                    </div>
                  )}
                  {option && <p className="option-summary">{edit?.summary || option.summary}</p>}
                </>
              )}

              {design?.status === "ok" && (
                <div className="action-bar">
                  <div className="action-group">
                    {user ? (
                      <>
                        <input aria-label="Project name" placeholder="Project name" value={projectName} onChange={(e) => setProjectName(e.target.value)} />
                        <button type="button" className="btn small primary" onClick={save}>
                          {project && project.owner_id === user.id ? "Update" : "Save"}
                        </button>
                        {project && <span className={`status ${project.status}`}>{project.status}</span>}
                      </>
                    ) : (
                      <span className="muted small"><Link to="/login?next=/planner">Sign in</Link> to save</span>
                    )}
                    {saveMsg && <span className="small" role="status">{saveMsg}</span>}
                  </div>
                  <div className="action-group">
                    <span className="muted small">Report</span>
                    <ReportPicker compact onDownload={(type) => api.downloadReport(design, option?.id, edits, type)} />
                  </div>
                  <button type="button" className="btn small" onClick={() => setPage("insights")}>
                    Reasoning &amp; checks →
                  </button>
                </div>
              )}
            </section>
          </div>

          {design && (design.bundle?.length || design.alternative) && (
            <section className="panel">
              <h3 className="panel-title">Bill of materials</h3>
              <BillOfMaterials bundle={design.bundle?.length ? design.bundle : design.alternative.bundle}
                total={design.metrics?.total_cost ?? design.alternative.total_cost} currency={design.currency} />
            </section>
          )}
        </>
      ) : (
        <div className="insights-grid" data-testid="insights">
          {design?.status === "ok" ? (
            <>
              <section className="panel">
                <h3 className="panel-title">AI reasoning</h3>
                {design.rationale?.headline && <h4 className="headline">{design.rationale.headline}</h4>}
                <ReasoningPanel steps={design.reasoning} />
              </section>
              <section className="panel">
                <h3 className="panel-title">Checks · {option?.id}{edit ? " (edited)" : ""}</h3>
                <Metrics design={design} />
                <Checks checks={design.checks} watersense={design.watersense} liveProblems={edit || preview ? problems : null} />
                {option?.vastu && !edit && <VastuChecks report={option.vastu} />}
              </section>
            </>
          ) : (
            <section className="panel">
              <p className="muted center pad">
                Build a design first — then the model's reading of your brief, every proposal it made,
                what the verifier rejected and every compliance check appear here.
              </p>
              <p className="center"><button type="button" className="btn" onClick={() => setPage("design")}>← Back to design</button></p>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
