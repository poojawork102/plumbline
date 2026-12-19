import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import FloorPlan from "../components/FloorPlan.jsx";
import Slider from "../components/Slider.jsx";
import { api } from "../lib/api.js";
import ReportPicker from "../components/ReportPicker.jsx";
import { loadPlannerSession } from "./Planner.jsx";

const LITRES_PER_GALLON = 3.785;
const DRINKING_L_PER_PERSON_DAY = 3;      // for the "what it means" comparison only

function lastDesign() {
  const v = loadPlannerSession();
  return v?.design?.status === "ok" ? v : null;
}

const fmt = (n) => Math.round(n).toLocaleString("en-IN");

/** The layout the person last chose in the Planner, with their drag edits. */
export function chosenLayout(saved) {
  const d = saved?.design;
  if (!d?.layout?.room_in) return null;
  const opts = d.options || [];
  const option = opts.find((o) => o.id === saved.selected_option) || opts[0] || null;
  const edit = option ? saved.edits?.[option.id] : null;
  const placements = edit?.placements || option?.placements || d.layout.placements;
  if (!placements?.length) return null;
  return { option, edited: Boolean(edit), placements, room: d.layout.room_in, fixtures: d.layout.fixtures,
           compass: d.vastu?.enabled ? d.vastu.walls : null };
}

export default function Sustainability() {
  const saved = useMemo(lastDesign, []);
  const [household, setHousehold] = useState(saved?.design.inputs.household || 4);
  const [sample, setSample] = useState(null);
  const [error, setError] = useState(null);

  // Your own design when you have one; a sample bundle otherwise.
  useEffect(() => {
    if (saved) return;
    api.sustainability(household).then(setSample).catch((e) => setError(e.message));
  }, [household, saved]);

  const w = saved ? saved.design.metrics.water : sample?.water;
  const ws = saved ? saved.design.watersense : sample?.watersense;
  const people = saved ? saved.design.inputs.household : household;
  const rupees = w ? Math.round(w.saved_gal * 3.78 * 0.05) : 0;
  // scale to the largest single bar so the chart uses the full width
  const max = w ? Math.max(1, ...Object.values(w.legacy_breakdown), ...Object.values(w.breakdown)) : 1;
  const litresYear = w ? w.saved_gal * LITRES_PER_GALLON : 0;
  const drinkingDays = litresYear / (DRINKING_L_PER_PERSON_DAY * people);
  const layout = useMemo(() => chosenLayout(saved), [saved]);

  return (
    <div className="sus">
      <header className="page-head">
        <div>
          <span className="eyebrow">EPA WaterSense</span>
          <h1>Water impact</h1>
          <p className="sus-sub">
            {saved
              ? <>Your {saved.design.inputs.theme} design · {saved.design.inputs.length_ft}×{saved.design.inputs.width_ft} ft · household of {people}</>
              : <>Sample bundle for a household of {people}. <Link to="/planner">Generate a design</Link> to see your own numbers.</>}
          </p>
        </div>
        {saved && <Link to="/planner" className="btn">← Open in Planner</Link>}
      </header>
      {error && <div className="banner error">{error}</div>}

      {w && (
        <div className="sus-grid">
          <div className="sus-main">
            <section className="panel">
              {!saved && (
                <div className="slider-wrap">
                  <Slider name="household" label="Household size" value={household} min={1} max={12}
                    format={(v) => `${v} ${v === 1 ? "person" : "people"}`} onChange={setHousehold} />
                </div>
              )}
              <div className="sus-hero">
                <div><span>Water saved per year</span><strong>{fmt(w.saved_gal)} gal</strong><em>{fmt(litresYear)} litres</em></div>
                <div><span>Less than a legacy bathroom</span><strong>{w.saved_pct}%</strong><em>{fmt(w.annual_gal)} vs {fmt(w.legacy_annual_gal)} gal</em></div>
                <div><span>Approx. bill saving</span><strong>₹{fmt(rupees)}</strong><em>per year</em></div>
                <div><span>WaterSense</span><strong>{ws.certified_count}/{ws.total}</strong><em>fixtures certified</em></div>
              </div>

              <h3 className="panel-title sus-h">Yearly use by fixture</h3>
              <p className="legend small"><span className="key legacy" /> Legacy bathroom <span className="key ours" /> This design</p>
              {["toilet", "shower", "faucet"].map((k) => (
                <div key={k} className="bar-row">
                  <span className="cat">{k}</span>
                  <div className="bars">
                    <div className="bar legacy" style={{ width: `${(100 * w.legacy_breakdown[k]) / max}%` }}>{fmt(w.legacy_breakdown[k])} gal</div>
                    <div className="bar ours" style={{ width: `${(100 * w.breakdown[k]) / max}%` }}>{fmt(w.breakdown[k])} gal</div>
                  </div>
                  <span className="saved">−{fmt(w.legacy_breakdown[k] - w.breakdown[k])} gal</span>
                </div>
              ))}

              <h3 className="panel-title sus-h">What that means</h3>
              <ul className="sus-means">
                <li><strong>{fmt(litresYear / 365)} L</strong> saved every day</li>
                <li><strong>{fmt(litresYear / 10)}</strong> ten-litre buckets a year</li>
                <li><strong>{fmt(drinkingDays / 365)} years</strong> of drinking water for {people} {people === 1 ? "person" : "people"}</li>
              </ul>
            </section>

            <section className="panel">
              <h3 className="panel-title">Fixtures vs EPA WaterSense limits</h3>
              <table className="bom sus-table">
                <thead><tr><th>Fixture</th><th>Product</th><th className="num">Rated</th><th className="num">Limit</th><th className="num">Status</th></tr></thead>
                <tbody>
                  {ws.items.map((it) => (
                    <tr key={it.category}>
                      <td className="cat">{it.category}</td>
                      <td>{it.name}</td>
                      <td className="num">{it.rated} {it.unit}</td>
                      <td className="num">≤ {it.limit} {it.unit}</td>
                      <td className={`num ${it.certified ? "ok-text" : "bad-text"}`}>{it.certified ? "✓ Certified" : "✗ Above limit"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>

          <aside className="sus-side">
            {layout && (
              <section className="panel sus-plan" data-testid="sus-plan">
                <div className="panel-title row">
                  <span>Your layout{layout.option ? ` · ${layout.option.id}` : ""}{layout.edited ? " (edited)" : ""}</span>
                  <Link to="/planner" className="small">Edit →</Link>
                </div>
                {layout.option?.name && <p className="sus-plan-name">{layout.option.name}</p>}
                <FloorPlan room={layout.room} placements={layout.placements} fixtures={layout.fixtures}
                  editable={false} compass={layout.compass} />
              </section>
            )}
            {saved && (
              <section className="panel">
                <h3 className="panel-title">Download report</h3>
                <ReportPicker onDownload={(type) => api.downloadReport(saved.design, saved.selected_option, saved.edits, type)} />
              </section>
            )}
            <section className="panel">
              <h3 className="panel-title">How it's calculated</h3>
              <ul className="sus-notes small">
                <li>Per person per day: 5 flushes, an 8-minute shower and 2 minutes at the basin.</li>
                <li>Legacy baseline: 3.5 gpf toilet, 2.5 gpm shower, 2.2 gpm faucet.</li>
                <li>Uses each product's published flow rating; modelled, not metered.</li>
                <li>Bill estimate: ₹0.05 per litre.</li>
              </ul>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
