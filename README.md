# Plumbline

**Conversational bathroom design with verified spatial compliance**
AI Lab Case Study — Track 1: AI Bathroom Designer & Planner | MIT-WPU

**Live app:** https://plumbline-azure.vercel.app

---

## What it does

Plumbline turns a plain-English request — *"8×10 spa bathroom, family of 4, ₹6 lakh, touchless"* — into a costed, clearance-verified, WaterSense-certified floor plan in under 2 seconds.

The product is named after its verifier, not its generator. A plumb line designs nothing — it only tells you whether what was built is true. The language model proposes; deterministic geometry disposes.

---

## Workflow

### What you do

1. **Describe the bathroom.** Speak to the voice assistant or type a brief, for example *"10 by 8 Vastu bathroom, door facing east, family of 4, 6 lakh"*. You can also set the sliders directly.
2. **Review before building.** A spoken brief fills the controls and is read back to you. Adjust anything, then say **"yes"** or press **Build design**.
3. **Compare three options.** Each is a verified layout for the same products, shown in a 2D plan or a 3D view, with a Vastu score when Vastu is on.
4. **Fine-tune.** Drag any fixture to another wall; every drop is re-checked by the server. The **Reasoning & checks** tab shows why the design came out this way and every compliance check.
5. **Save, submit and report.** Save to the cloud, submit for admin approval, and download a PDF report for a homeowner, architect or manufacturer team.

### What happens behind the scenes

The core problem: language models are good at reading intent and making aesthetic judgements, and unreliable at metric geometry. Ask one for fixture coordinates and it will happily overlap a toilet with a shower. Plumbline lets the model propose and makes code verify.

```mermaid
flowchart TD
    A[Brief<br/>voice or text] --> B[Understand<br/>Gemini · regex fallback]
    B --> C{Review<br/>and confirm}
    C --> D["Select products<br/>256 bundles · budget · 40% floor"]
    D --> E[Arrange<br/>Gemini proposes wall + offset]
    E --> F{Verify<br/>clearances · door · overlaps}
    F -- violations --> G[Repair<br/>critique back to Gemini · max 2]
    G --> F
    F -- still failing --> H[Fallback<br/>constraint search]
    F -- passes --> I[Three options<br/>separate clear floor · Vastu ranking]
    H --> I
    I --> J[Narrate<br/>from verified numbers only]
    J --> K[Edit · save · approve · PDF]
```

| Stage | Owner | What happens |
|---|---|---|
| 1. Understand | Gemini | Free text → structured brief (size, budget, theme, household, smart, Vastu, door direction). A regex parser is the offline fallback. |
| 2. Review | You | A voice brief is read back and shown in the controls; nothing is built until you confirm. |
| 3. Select | Python | Scores all 256 catalogue bundles and drops any over budget or over 40% of the floor. It cannot return an over-budget bundle. |
| 4. Arrange | Gemini | Proposes a wall and offset per fixture, never raw coordinates; code derives the geometry. Vastu rules are added to the prompt when requested. |
| 5. Verify | Python | `verify_layout()` independently re-checks clearances, door swing and overlaps. |
| 6. Repair | Gemini | Violations go back as a critique; the model retries without repeating a rejected layout. Two repairs at most. |
| 7. Fall back | Python | A constraint search ships a guaranteed-valid layout, so you never see a broken plan. |
| 8. Options | Gemini + Python | Two more verified alternatives on different walls. Layouts that give every fixture its own clear floor come first, then the best Vastu score when Vastu is on. |
| 9. Narrate | Gemini | The rationale uses only the verified numbers, so it cannot invent a saving figure. Offline, a factual summary is written instead. |

Every step is recorded and shown in the **Reasoning & checks** tab, so you can watch the model fail, receive the machine's critique, and fix itself. The PDF report recomputes prices, water use, WaterSense and the layout check on the server instead of trusting the browser.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, React Router 6, Vite 5 |
| 3D | Three.js (lazy-loaded with the 3D view) |
| Voice | Browser Web Speech API: speech recognition (Indian English) and speech synthesis |
| Backend | Python 3.12+, Flask 3, Flask-CORS |
| AI | Google Gemini through the `google-genai` SDK, model set by `GEMINI_MODEL` |
| Geometry, solver, Vastu | Pure Python modules: `layout.py`, `solver.py`, `vastu.py` |
| Database | Neon Postgres in production via SQLAlchemy 2 and psycopg 3; SQLite locally and in tests |
| Auth | Signed bearer tokens (itsdangerous), Werkzeug password hashing; roles: homeowner, architect, manufacturer team, admin |
| PDF reports | fpdf2 |
| Hosting | Vercel Services: the React build and the Flask API as one project and one URL |
| Testing | pytest; Vitest with Testing Library and jsdom |
| CI | GitHub Actions: backend tests, frontend tests and a production build on every PR |

---

## What's new — Kohler Lab feedback

| Feedback | What shipped |
|---|---|
| Multiple layout options | Every generation returns **3 verified options** for the chosen products. Option A is the original propose → verify → repair → fallback loop; B and C come from one extra Gemini call (each proposal verified independently, rejects shown in the trace) with any empty slots filled by a deterministic enumerator that guarantees genuinely different wall assignments. |
| Visible AI reasoning | A step-by-step **reasoning panel** (understand → select → arrange/verify/repair → independent verification → alternatives → Vastu ranking when on → narrate) built from what the pipeline actually did: the model's reading of the brief, how many of 256 bundles each gate removed, every proposal, the verifier's reasons and the exact critique sent back to the model. |
| 3D rendering | Three.js view (lazy-loaded) with orbit/zoom/pan, real fixture heights from the catalogue, clearance zones, door swing and an automatic wall cut-away so fixtures stay visible from any angle. |
| Separate clear floor | Layouts give every fixture its own clearance zone whenever the room allows it (the solver, the option search and Gemini's repair loop all prefer this). Only rooms too tight for that, such as 5-ft-wide baths, fall back to shared clear floor, and the option says so. |
| Drag-and-drop editing | Drag any fixture in the 2D plan (or focus it and use arrow keys / `R`); it snaps to the nearest wall. Every drop goes to `POST /api/layout/verify`, which rebuilds geometry from catalogue specs and runs the **same verifier the AI is held to**. Violations highlight in 2D and 3D. |
| Admin / authority role | Email + password login with homeowner, architect, manufacturer team and admin roles. Users submit designs for approval; admins review (approve/reject with a note), manage roles and see stats. The server re-verifies a layout before it can be submitted, so an authority never reviews a broken plan. |
| Cloud save | Projects persist to **Neon Postgres** (SQLite locally). Re-open, rename, delete; editing an approved design sends it back to draft. |
| Role-based PDF reports | **Download PDF report** on the Planner, Sustainability and My projects pages. The server builds it and recomputes every number from the catalogue. Pick the report type when downloading: **Homeowner** (cost, water, products, plan), **Architect / designer** (+ dimensions, clearances, placement schedule, compliance) or **Manufacturer team** (+ SKUs, bundle-selection maths, AI trace, features; needs a manufacturer-team or admin sign-in). People pick Homeowner or Architect at sign-up; an admin grants manufacturer team or admin. |
| Usability | Slider controls (no fiddly number boxes), one-line reasoning and checks that expand on tap, a short explanation even with the AI offline, and a dark-mode toggle that follows your OS until you choose. A water-drop loader plays on every load and refresh, on every device. Your design stays with you between the Planner and Sustainability pages, and resets on a refresh or a visit to Home. On phones, the nav collapses into a menu, the plan comes first and the options swipe sideways. |
| Speed | All Gemini calls for one design share a 25-second budget, and each call has a 10-second limit enforced on the request itself. When time runs out, the built-in solver finishes the design instead of waiting, and the alternative layouts are requested at the same time as the main one. While a design is generating, the Planner shows which step it is on and how long it has taken. |
| Vastu-guided design | Say "vastu" in the brief (or tick **Follow Vastu Shastra** and pick the door wall's direction). Options are re-ranked by six common bathroom guidelines: toilet in the west / north-west / south / south-west and never the north-east, seated facing north or south, shower in the north / east / north-east, basin and mirror on the north or east wall, and the door wall facing north or east. Gemini is told the compass and the rules, and a constraint search steered toward the preferred zones adds candidates. Vastu **only ranks**: every option still passes the clearance, door-swing and overlap checks first. Each option shows its score, the Checks tab lists every rule, the plan gets a north arrow, and the PDF report includes a Vastu section recomputed on the server. |
| Voice assistant | Tap the mic on the Planner and speak, or type the same commands: "design a 10 by 8 Vastu bathroom, door facing east, 6 lakh", "show option B", "switch to 3D", "increase the budget to 9 lakh", "without Vastu", "why this layout", "what does it cost", "download the architect report", "save this design". The browser does speech-to-text (Chrome, Edge, Safari; in Chrome, Google's speech service processes the audio) and reads replies aloud. `POST /api/voice/command` maps the words to one action from a fixed list using a deterministic grammar, asking Gemini only when unsure and validating its answer against the same list. The action then runs through the same code as the buttons. **Nothing is built until you confirm:** a spoken brief (or a spoken change such as "make it 12 by 9") fills the controls and is read back, so you can adjust any slider and then say "yes" or press **Build design**. "No" discards it. Remarks that aren't commands get a short, relevant reply rather than the help text. For example, "I don't like this" suggests the next option or a change, "I'll think about it" offers to save, and thanks or a greeting get a brief answer. |
| Planner layout | Two tabs. **Design** gives the plan the full width, with the controls on the left and save and report in a slim bar under the plan. **Reasoning & checks** holds the AI reasoning, the cost and water figures and every check, and its badge shows "✓ 13" or "1 issue" at a glance. The voice bar stays above both tabs, so the conversation is never lost. |

EPA WaterSense checks and the verify–repair–fallback loop are unchanged and still gate every layout.

---

## Repository layout

```
backend/            Flask JSON API  → Vercel Python function
  app.py            routes: design, layout verify, auth, projects, admin
  ai_engine.py      Gemini loop: intent, arrange + repair, alternatives, narrate
  solver.py         deterministic bundle selection (budget, 40% floor rule)
  layout.py         geometry, verifier, option enumeration
  reasoning.py      step-by-step reasoning shown in the UI
  db.py / auth.py   Postgres (Neon) persistence, bearer-token auth + roles
  vastu.py          Vastu compass zones, scoring and Vastu-steered layout search
  voice.py          voice command grammar (+ validated Gemini fallback)
  report.py         role-based PDF report (fpdf2)
  security.py       rate limits, security headers, JSON errors
  tests/            pytest
frontend/           React + Vite + Three.js → Vercel
  src/components/   FloorPlan (drag/drop), Room3D, ReasoningPanel, OptionPicker
  src/pages/        Planner, Projects, Admin, Login, Sustainability, Legal, NotFound
  src/__tests__/    Vitest + Testing Library
vercel.json         Vercel Services: frontend + backend in one project
run.py              one-command local runner (build + serve on :5000)
```

Frontend and API share one origin everywhere: on Vercel, `/api/*` routes to the Flask service and everything else to the React build; locally `run.py` does the same on one port. Auth uses signed bearer tokens in the `Authorization` header (no cookies).

---

## Run locally — one command

Needs **Python 3.10+** and **Node.js 18+**.

```bash
git clone https://github.com/poojawork102/plumbline.git
cd plumbline
python run.py                  # → http://localhost:5000 opens in your browser
```

`run.py` does every setup step that is still needed, then starts **one server** that serves both the app and the API:

1. installs missing Python packages (`backend/requirements.txt`)
2. creates `backend/.env` on first run — add `GEMINI_API_KEY` there for live AI
3. installs frontend packages (`npm ci`) when needed
4. rebuilds the React app only when its source has changed
5. starts Flask on `:5000`, serving the built app and `/api/*` from the same origin (no CORS, no second terminal)

Ctrl+C stops everything.

| Command | Use it for |
|---|---|
| `python run.py` | Demo / normal use — one port, production build |
| `python run.py --dev` | Frontend work — Vite hot reload on `:5173`, API proxied to `:5000`, still one terminal |
| `python run.py --port 8000` | Port 5000 is taken |
| `python run.py --rebuild` | Force a fresh frontend build |
| `python run.py --no-browser` | Don't open a browser tab |

Use a virtual environment if you prefer (`python -m venv venv`, activate it, then `python run.py`).

**The app runs with no API key and no database setup.** AI stages degrade to deterministic code, and storage falls back to a local SQLite file. Check what is live:

```
GET /api/health
→ {"status":"ok","gemini":"live","model":"gemini-3.6-flash","catalog":16,"database":"postgresql"}
```

Set `ADMIN_EMAIL` / `ADMIN_PASSWORD` to create the first admin account at startup. People sign up as Homeowner or Architect; admins grant the manufacturer team or admin roles from the Admin console.

---

## Deploy — one Vercel project

`vercel.json` uses **Vercel Services** (Beta) to ship the React frontend and the Flask API together: one project, one URL, atomic deploys and rollbacks.

| Path | Service |
|---|---|
| `/api/*` | `backend/` — Flask as a Python function (`app:app`) |
| everything else | `frontend/` — Vite build with SPA fallback |

1. **Import** the repo in Vercel. Leave Root Directory at the repo root; `vercel.json` defines both services.
2. **Database** — add **Neon** from the Vercel Marketplace and connect it to the project. It sets `DATABASE_URL`; tables are created on first request.
3. **Environment variables** (Project → Settings → Environment Variables):

| Variable | Required | What it does |
|---|---|---|
| `SECRET_KEY` | yes | Signs auth tokens. Any long random string. |
| `DATABASE_URL` | yes | Set by the Neon integration. Without it, data lives in throwaway `/tmp` SQLite. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | for admin | Seeds the first admin account. |
| `GEMINI_API_KEY` | optional | Live AI. Without it the deterministic engine runs every stage. |
| `GEMINI_MODEL` | optional | Defaults to `gemini-3.6-flash`. |

The production domain is read from Vercel's `VERCEL_PROJECT_PRODUCTION_URL` at build time for social-preview tags and `sitemap.xml`.

---

## Tests

```bash
make test            # backend: pytest (in-memory SQLite, LLM stubbed offline)
make frontend-test   # frontend: vitest
```

The backend tests stub the model to prove the loop: a deliberately bad first proposal is caught, critiqued and repaired; bad alternatives are dropped; drag-edits get the same verifier; roles and project ownership are enforced. CI (`.github/workflows/ci.yml`) runs both suites plus a production build on every PR.

---

## Sustainability

Every design is checked against EPA WaterSense limits — the same thresholds independently tested per product:

- Toilet ≤ 1.28 gpf
- Shower ≤ 2.0 gpm
- Lavatory faucet ≤ 1.5 gpm

Annual water saving is modelled per fixture class against a legacy 3.5 gpf / 2.5 gpm baseline, scaled by household size. A typical family-of-four design saves **~27,886 gallons per year**.

Water savings are modelled from published flow ratings and assumed usage patterns, not metered data. Assumptions are stated in `solver.py` and changeable in one place.

---

## Scalability

Each extension below is a loader or config change — the solver and verifier don't move:

| Extension | Where it plugs in | Why it's not a rewrite |
|---|---|---|
| Live product catalogue | `load_catalog()` → PIM/API | Solver is catalogue-agnostic |
| Regional plumbing codes | Constants in `layout.py` → code profile | Clearances are data, not logic (IS 1172 / IBC / ADA) |
| Multi-room / whole-home | `solve_bathroom_bundle()` per room | Solver is pure and stateless — parallelises trivially |
| Dealer quote export | `/api/design` JSON payload | SKUs, prices and verified plan already in the response |

---

## Known limitations

- Catalogue is a 16-product representative sample, not a live product feed
- Rectangular rooms only; one fixed door position (bottom-left, 30-inch swing)
- Water savings modelled from published ratings, not metered usage data
- Auth is email + password with signed tokens; no password reset or SSO yet
- The 3D view uses simplified fixture massing, not manufacturer CAD models

---

## Business alignment

| Commitment | What a design tool must do | How Plumbline delivers it |
|---|---|---|
| Design excellence | Theme fit and spatial quality as first-class objectives | Theme-weighted ranking; per-theme arrangement guidance in the LLM prompt |
| Water conservation | Efficiency as a hard constraint, not a badge | Per-product WaterSense check; modelled annual savings vs legacy baseline |
| Operational efficiency | Fewer rework cycles, quote-ready output | Non-compliant layouts caught at specification time — every rejected attempt in the trace is a rework cycle that never reached an installer |
| Manufacturer channel | Output specifiable through showroom/dealer | `/api/design` returns SKUs, prices, flow ratings and a verified plan in one payload |

---

## Notice

This repository is an independent student case-study prototype. It is not affiliated with or endorsed by any manufacturer. Product data is a representative sample compiled from public specifications for demonstration purposes only.

See `NOTICE.md` for the full notice.
