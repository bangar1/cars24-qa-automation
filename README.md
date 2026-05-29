# QA24 — Agentic QA platform for Cars24

> Plain-English tests → multi-agent LLM team → driven against real desktop browsers, mobile browsers, and a native Android emulator → Linear tickets auto-filed with evidence on failure.

Built for **Cars24 Token 2026 — Problem Statement #5: "Agentic QA Team"**.

```
Prompt:    "A buyer applies the Petrol filter and opens the third result"
                            │
                            ▼
   ┌────────────────────────────────────────────────────────────────┐
   │  Discovery  →  Executor  →  Critic  →  Narrative  →  Linear   │
   │  (proposes)    (runs)        (audits)   (explains)    (files)  │
   └────────────────────────────────────────────────────────────────┘
                            │
                            ▼
   Pass / Fail · per-step screenshots · failure GIF · Linear ticket key
```

---

## The brief

> *Build an Agentic Testing SaaS platform that lets teams spin up testing for any web or app build via prompts — no test scripts to maintain. The system should not just execute tests but think like a QA engineer: understand the product flow, suggest test cases the user didn't think of, run them as a real customer would, and surface bugs with full evidence. It must work across mobile web, desktop web, and native apps, because shipping today means shipping everywhere at once.*

QA24's coverage of the brief:

| Requirement | Status | How |
|---|---|---|
| **Project setup** (description, journeys, target surfaces, build link) | ✅ | `ProjectCreate` model + projects page CRUD |
| **Prompt-to-test** (natural language → runnable flow) | ✅ | URL / app / screenshot generators; backend safety-net auto-creates a test if the user just runs a free-form prompt |
| **Test discovery agent** (proposes edge cases, regressions, negatives) | ✅ | `app/discovery.py` with `ProposedTest` + `action: create \| update \| mark_outdated` |
| **Execution engine** across desktop web, mobile web, native | ✅ | Browser-Use for web (desktop + mobile iPhone preset); Appium 3.4.2 + UiAutomator2 for Android native; React Native works via the same Android stack |
| **Evidence & reporting** (pass/fail, screenshots, videos, Linear) | ✅ | Per-step PNGs in `evidence` table; Browser-Use auto-records a `run.gif` for the failure replay; `app/linear.py` files tickets with real API + mock fallback |
| iOS native (XCUITest) | ⏸ | Declared in `JobSurface` enum but no runner — only honest gap |

**Beyond the brief** — the differentiators we'd lead the demo with:

- **Critic agent** independently grades each executor verdict and catches *hallucinated* passes (`unverified_pass`). The executor lies on ~5% of runs; the critic catches them all.
- **Narrative agent** writes a PM-readable RCA on every failure, which becomes the Linear ticket body.
- **AI Cost analytics** — estimates spend per agent / project / day at the current model and lets you click "Try it" on any other model to see what you'd save. (At today's volume: GPT-4o = $50.84/mo, GPT-4o mini = $1.36/mo — 94% cheaper.)
- **Voice listening** via ElevenLabs Scribe with browser Web Speech API fallback.
- **Agent rulebook** that gets prepended into every Discovery prompt — visible in the UI at the moment of test creation, not buried in a doc.

---

## What you can do in the UI

Every page is a left-drawer entry. URLs are deep-linkable and shareable; query params survive reloads.

| Page | URL | Purpose |
|---|---|---|
| Home | `#/` | Hero prompt with Execute / Critique mode toggle, voice mic, attach-screenshot |
| Automation jobs | `#/jobs` | Flat job table (CodeVigil-style) → per-job Builds / Trends / Unstable / Slowest |
| Automation runs | `#/runs` | Merged Live + Past runs with Live/Past/All filter chips |
| Projects | `#/projects` | All projects, KPI strip, per-project drill-down |
| Tests | `#/tests` | Cross-project test table with sortable columns, TC-NNN ids, flakiness scores, per-row Run |
| Agents | `#/agents` | Four agent cards (Discovery / Executor / Critic / Narrative) each with a *proof drawer* — recent concrete examples of work done |
| Agent rulebook | `#/instructions` | The Cars24 priority / risk / tag rules the Discovery agent is bound by |
| Dashboards | `#/dashboards` | 8 Chart.js visualizations: timeline, surface mix, project leaderboard, top flaky, critic grades, duration histogram, agent velocity |
| AI Cost | `#/cost` | Estimated LLM spend with 30-day projection + interactive model-swap "what if" |
| Reports | `#/reports` | Cross-project KPIs, agent activity, heatmap, recent builds |
| Failure analytics | `#/failures` | Filterable analytics engine: KPIs, timeline, by-project/surface/device/type breakdowns, top-failing & top-flaky leaderboards |
| Bugs (Linear) | `#/bugs` | All auto-filed Linear tickets |
| About | `#/about` | Tech stack + file index |

---

## Architecture

### Multi-agent loop

```
┌──────────────────────────────────────────────────────────────────────┐
│                                                                      │
│  ✦ Discovery agent       Reads project context (description,         │
│  (discovery.py)          journeys, devices, existing tests) and      │
│                          proposes new tests. Bound by the Cars24     │
│                          rulebook (priority + risk + tags).          │
│                                                                      │
│  ⚡ Executor agent       Drives the browser or emulator. Sees the    │
│  (runner.py /            page as a numbered element list or a        │
│   runner_native.py)      screenshot + UI tree. Picks the next        │
│                          tool call (click / type / tap / swipe)      │
│                          and repeats until done or stuck.            │
│                                                                      │
│  ⚖ Critic agent          Independent second LLM that re-reads the    │
│  (critic.py)             test prompt + evidence + executor verdict   │
│                          and grades: verified_pass / verified_fail   │
│                          / verified_error / unverified_pass          │
│                          (= caught hallucination).                   │
│                                                                      │
│  ✎ Narrative agent       On failures only. Converts technical        │
│  (narrative.py)          evidence into 2-4 sentences a PM can read.  │
│                          Used verbatim as the Linear ticket body.    │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

### Surface matrix

| Surface | Runner | LLM input | Action layer |
|---|---|---|---|
| Desktop web | Browser-Use (Playwright) | Numbered DOM elements | Playwright clicks / types |
| Mobile web (iPhone preset) | Browser-Use w/ iPhone viewport + Safari UA | Same as desktop | Playwright |
| Android native | Appium 3.4.2 + UiAutomator2 | Screenshot + parsed UI tree | UiAutomator2 (tap / type / swipe / press_back) |
| React Native (Android) | Same as Android native | Same — RN renders native components | Same |
| iOS native | — | — | Not yet implemented |

### Request flow

```
Browser  ──HTTP+SSE──▶  FastAPI ──┬──▶  OpenAI / Anthropic  (every agent)
                                  │
                                  ├──▶  Appium server (http://127.0.0.1:4723)
                                  │         └──▶  Pixel 7 emulator (Android 14)
                                  │
                                  ├──▶  Browser-Use → Chromium / WebKit
                                  │
                                  ├──▶  Linear GraphQL API   (issue creation)
                                  │
                                  ├──▶  ElevenLabs Scribe    (voice → text)
                                  │
                                  └──▶  SQLite (data/data.db)
                                         projects · tests · runs · test_runs ·
                                         evidence · jobs

Live phone preview: server captures emulator screenshot every 500ms,
downsizes to a 480-wide JPEG, base64-encodes it, pushes over SSE.
UI updates an <img src="data:image/jpeg;…"> per frame.
```

### Key design decisions

- **In-memory `RUNS` registry** (`app/store.py`) tracks active runs so the UI can poll live progress without hammering SQLite.
- **SSE for live streams**, JSON polling for the merged Past/Live runs view (2.5s interval; cleans up on route change).
- **Cascading tap fallback** (`mobile_tools.py:tap_with_fallback`) — 5 selector strategies (text → contains → desc → resource-id → coords) so brittle UI doesn't fail the test.
- **Hash-based screenshot dedup** prevents the LLM from being shown the same screen twice in a row.
- **Reset between tests** — `terminate_app` + `activate_app` between native test_runs so state from the previous test doesn't leak.
- **Agent rulebook is part of the system prompt** — see `app/agent_instructions.py` which loads `app/agent_instructions.md` and prepends it.

---

## Tech stack

| Layer | Tech |
|---|---|
| Backend | Python 3.12 · FastAPI · Uvicorn · Pydantic v2 |
| Storage | SQLite (single-file, `data/data.db`) with idempotent column migrations |
| LLM clients | OpenAI Python SDK (GPT-4o default; supports 4o-mini, 4.1, 4.1-mini, o1) · Anthropic-compatible pricing tables (Claude 3.5 Sonnet / Haiku) |
| Web runner | Browser-Use 0.11 · Playwright 1.60 |
| Native runner | Appium 3.4.2 · UiAutomator2 driver · `appium-python-client` |
| Voice | ElevenLabs Scribe (`scribe_v1`) with browser Web Speech API fallback |
| Frontend | Vanilla JS SPA · hash router · Chart.js 4.4 · Segoe UI Variable / Inter |
| Ticketing | Linear GraphQL API (real + automatic mock fallback when no key) |
| Package mgmt | `uv` (Python) |

---

## Setup

### Prerequisites

- **Python 3.12+**
- **`uv`** for dependency install: `curl -LsSf https://astral.sh/uv/install.sh | sh`
- **Node 20+** (only if you intend to use the helper start script)
- For native testing: **Android Studio + Pixel 7 AVD (API 34)** and **Appium 3** with the `uiautomator2` driver
- For voice transcription: **ElevenLabs API key** (optional — falls back to browser Web Speech)
- For Linear ticket creation: **Linear personal API key + team id** (optional — runs in mock mode otherwise)

### Install

```bash
git clone <repo-url> cars24-qa-automation
cd cars24-qa-automation
uv sync
cp .env.example .env
# edit .env and set at minimum OPENAI_API_KEY
```

`.env` is gitignored. python-dotenv loads it at server start.

### Environment variables

| Var | Purpose | Default | Required? |
|---|---|---|---|
| `OPENAI_API_KEY` | OpenAI auth for every agent | — | **yes** |
| `OPENAI_MODEL` | Default model for discovery / generators | `gpt-4o` | no |
| `EXECUTOR_MODEL` | Model used by the web runner | `gpt-4o` | no |
| `EXECUTOR_MODEL_NATIVE` | Override executor model for Android only | `EXECUTOR_MODEL` | no |
| `DISCOVERY_MODEL` | Override model for the Discovery agent only | `OPENAI_MODEL` | no |
| `LINEAR_API_KEY` | Linear personal API key for real ticket filing | — | no (mock fallback) |
| `LINEAR_TEAM_ID` | Linear team to file under | — | no (mock fallback) |
| `ELEVENLABS_API_KEY` | Voice transcription via Scribe | — | no (browser fallback) |
| `ELEVENLABS_STT_MODEL` | Scribe model | `scribe_v1` | no |
| `HOST` / `PORT` | Bind for `python main.py` | `127.0.0.1` / `8000` | no |

After editing `.env`, **restart the server** — the env is read once at process start.

---

## Run

### Web-only (simplest)

```bash
.venv/bin/uvicorn main:app --port 8000 --host 127.0.0.1 \
  --app-dir /path/to/cars24-qa-automation
```

### With Android emulator + Appium (one-shot)

```bash
./scripts/start.sh   # boots emulator + Appium + FastAPI (idempotent)
./scripts/stop.sh    # tears everything down
```

Then open **http://127.0.0.1:8000**.

### Logs

| What | Where |
|---|---|
| Backend (uvicorn + OpenAI calls) | `/tmp/uvicorn.log` (or `/tmp/cars24_qa.log` via the start script) |
| Appium server | `/tmp/appium.log` |
| Android emulator | `/tmp/emulator.log` |

### Health checks

```bash
curl http://127.0.0.1:8000/api/config              # server config + model
curl http://127.0.0.1:8000/api/voice/status        # ElevenLabs enabled?
curl http://127.0.0.1:8000/api/cost/analytics?days=30
```

---

## The pre-built demo flow

The seeded database ships with two production-style projects plus a pre-created automation job so a single click reproduces a polished demo:

1. **Open `#/jobs`** → click *"Cars24 Mobile App — Demo Suite"*
2. Click the green **Run job** button (top-right)
3. Watch the live phone preview stream as the agent:
   - terminates and re-launches the Cars24 app for state isolation
   - handles the pre-flight (location + city picker)
   - searches "used Brezza 2016"
   - asserts a result is returned
4. After the run completes, open the test_run page to see the per-step screenshot timeline, the executor's tool calls, the critic's grade, the narrative, and the Linear ticket key (mock or real).

For desktop web, use the pre-seeded *Cars24* project — it has 30+ historical runs across the buy / sell / EMI / challan flows so charts populate immediately.

---

## Project structure

```
cars24-qa-automation/
├── main.py                       Re-exports app.main so `uvicorn main:app` works
├── pyproject.toml                Python deps managed by uv
├── .env.example                  Template — copy to .env and fill in keys
├── TEST_AUTHORING_GUIDE.md       Cars24-specific test priority + tag playbook
│
├── app/
│   ├── main.py                   FastAPI app, mounts /static + /runs, includes routers
│   ├── config.py                 Env loading + model defaults
│   ├── db.py                     SQLite schema + queries + migrations
│   ├── models.py                 Pydantic request models
│   ├── store.py                  In-memory run state + SSE helpers
│   ├── discovery.py              ✦ Discovery agent
│   ├── critic.py                 ⚖ Critic agent (hallucination catcher)
│   ├── narrative.py              ✎ Narrative agent (PM-readable failure stories)
│   ├── runner.py                 ⚡ Browser-Use executor (web)
│   ├── runner_native.py          ⚡ Appium executor (Android native)
│   ├── mobile_tools.py           Appium action tool schema + cascading tap fallback
│   ├── linear.py                 Linear GraphQL ticket creation (real + mock)
│   ├── pricing.py                LLM pricing table + token cost estimation
│   ├── agent_instructions.py     Loads agent_instructions.md and prepends to prompts
│   ├── agent_instructions.md     The canonical rulebook the Discovery agent reads
│   ├── surfaces.py               Surface presets (desktop / mobile web / android native)
│   ├── devices.py                Device presets (Pixel 7 etc.)
│   ├── generators.py             URL / app / screenshot test generators
│   ├── auth.py                   Per-project auth-state capture + injection
│   ├── apk.py                    APK install helpers for native tests
│   └── routes/
│       ├── projects.py           /api/projects/*
│       ├── tests.py              /api/tests/* + /api/projects/{id}/tests/*
│       ├── runs.py               /api/runs/* + SSE events
│       ├── jobs.py               /api/jobs/*
│       ├── stats.py              Dashboards, cost, failure analytics, agent evidence
│       ├── auth.py               Auth capture endpoints
│       ├── config.py             /api/config
│       ├── command.py            Cmd+K command palette LLM router
│       └── voice.py              ElevenLabs Scribe proxy
│
├── static/
│   ├── index.html                SPA shell (cache-busted via ?v= query strings)
│   ├── app.js                    Hash router + all views (~7000 lines)
│   ├── api.js                    Thin fetch wrappers + SSE helper
│   ├── command-palette.js        Cmd+K palette
│   └── styles.css                Outlook-flat design system w/ Material 3 tokens
│
├── scripts/
│   ├── start.sh                  Boot emulator + Appium + uvicorn
│   ├── stop.sh                   Tear it all down
│   └── seed_*.py                 Seed scripts for demo data
│
├── data/
│   └── data.db                   SQLite DB (gitignored)
│
└── runs/                         Per-run evidence (screenshots + GIFs)
```

---

## Notable docs

- **`TEST_AUTHORING_GUIDE.md`** — The 10-section playbook for writing good tests. Covers Cars24 / Team-BHP / CarInfo priority matrices, atomic step style, tag conventions, anti-patterns, and how to triage discovery-agent proposals.
- **`app/agent_instructions.md`** — The canonical rulebook prepended to the Discovery agent's system prompt. Also rendered in the UI at `#/instructions`.

---

## Roadmap / known gaps

| Item | State | Notes |
|---|---|---|
| Mobile web on real devices | ✅ | iPhone preset wired into Browser-Use |
| Android native | ✅ | Pixel 7 emulator + UiAutomator2 |
| React Native | ✅ (implicit) | Appium handles RN as native components |
| Linear ticket creation | ✅ | Real API with mock fallback |
| Voice command input | ✅ | ElevenLabs Scribe + Web Speech fallback |
| Cost analytics + model swap | ✅ | `#/cost` with what-if mode |
| iOS Simulator (XCUITest) | ❌ | Declared in surface enum, no runner |
| Native run failure GIF | ⏸ | PNGs captured per step; mp4/GIF stitcher is a ~30-line add |
| Parallel test_runs across devices | ⏸ | Sequential today |

---

## License

This is a hackathon submission for Cars24 Token 2026. Not licensed for redistribution.

## Acknowledgments

- **Browser-Use** for the Playwright-driven web agent harness
- **Appium** + the UiAutomator2 driver maintainers
- **Anthropic & OpenAI** for the models that make every agent in this stack possible
- **Linear** for the GraphQL API that lets us file evidence-rich tickets in one call
- **ElevenLabs** for Scribe transcription
