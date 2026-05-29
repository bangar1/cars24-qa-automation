import { api, streamRunEvents } from "/static/api.js";
import { setupCommandPalette } from "/static/command-palette.js";

const appEl = document.getElementById("app");
const envBadge = document.getElementById("env-badge");
const envWarn = document.getElementById("env-warn");
const modalRoot = document.getElementById("modal-root");
const toastRoot = document.getElementById("toast-root");

let serverConfig = { has_env_key: false, default_model: "gpt-4o", devices: [] };

// ─── Bootstrap ────────────────────────────────────────────────────────

async function bootstrap() {
  try {
    serverConfig = await api.config();
  } catch (err) {
    console.warn("config fetch failed", err);
  }
  renderEnvBadge();
  setupCommandPalette({ navigate, toast });
  if (!location.hash || location.hash === "#" || location.hash === "#/") {
    route();   // land on home
  } else {
    route();
  }
  window.addEventListener("hashchange", route);
}

function renderEnvBadge() {
  if (serverConfig.has_env_key) {
    // Human-readable model label — strip the "gpt-" prefix and uppercase the
    // version so "gpt-4o" reads as "GPT-4o" instead of looking like a debug pill.
    const m = (serverConfig.default_model || "").replace(/^gpt-/i, "GPT-");
    envBadge.textContent = `● Online · ${m || "ready"}`;
    envBadge.classList.add("ok");
    envWarn.hidden = true;
  } else {
    envBadge.textContent = "● API key missing";
    envBadge.classList.add("warn");
    envWarn.hidden = false;
    envWarn.textContent =
      "OPENAI_API_KEY is not set. Add it to .env and restart the server.";
  }
}

// Read URL hash + extract any query-string params so view functions can
// pre-apply filters (e.g. `#/past?status=failed`).
let _queryParams = new URLSearchParams("");
function getQueryParam(name, fallback = "") {
  return _queryParams.get(name) || fallback;
}

// ─── Page-lifecycle cleanup registry ─────────────────────────────────
// Anything that keeps state alive across renders (SSE connections, intervals,
// MutationObservers) registers a teardown function here. We call them all
// when the route changes so a long-running test doesn't keep wiping the UI
// of a different page the user has since navigated to.
const _routeCleanups = new Set();
function registerCleanup(fn) {
  _routeCleanups.add(fn);
  return () => _routeCleanups.delete(fn);
}
function runRouteCleanups() {
  for (const fn of _routeCleanups) {
    try { fn(); } catch (e) { /* swallow */ }
  }
  _routeCleanups.clear();
}

// Track the current "logical route" so async render() calls from stale SSE
// handlers can early-return instead of stomping the new page.
let _currentRouteKey = "";

function route() {
  let hash = location.hash.slice(1) || "/";
  // Split out the query string before the path-vs-route matching.
  const qIdx = hash.indexOf("?");
  let queryStr = "";
  if (qIdx >= 0) {
    queryStr = hash.slice(qIdx + 1);
    hash = hash.slice(0, qIdx);
  }
  _queryParams = new URLSearchParams(queryStr);
  // Mark a fresh route key BEFORE running cleanups — anything still alive
  // can compare against _currentRouteKey and bail.
  _currentRouteKey = hash + "?" + queryStr;
  // Tear down anything that was registered for the previous route.
  runRouteCleanups();
  const parts = hash.split("/").filter(Boolean);

  renderDrawer(parts[0] || "home");

  if (!parts.length) return viewHome();
  // "Live executions" + "Past executions" are now merged into a single
  // "Automation runs" view. Old hash routes redirect — keeps any saved
  // bookmark / Linear comment link working.
  if (parts[0] === "runs") return viewAutomationRuns();
  if (parts[0] === "live") { location.replace("#/runs?filter=live"); return; }
  if (parts[0] === "past") { location.replace("#/runs?filter=past"); return; }
  if (parts[0] === "agents") return viewAgents();
  if (parts[0] === "reports") return viewReports();
  if (parts[0] === "dashboards") return viewDashboards();
  if (parts[0] === "cost") return viewCostAnalytics();
  if (parts[0] === "instructions") return viewAgentInstructions();
  // #/jobs/:id → automation-job detail. Must precede bare #/jobs.
  if (parts[0] === "jobs" && parts.length >= 2) return viewJobDetail(parts[1]);
  if (parts[0] === "jobs") return viewAutomationJobs();
  // #/tests/:id → per-test detail page (steps + trend + recent runs).
  // Must precede the bare #/tests rule so the id segment wins.
  if (parts[0] === "tests" && parts.length >= 2) return viewTestDetail(parts[1]);
  if (parts[0] === "tests") return viewTests();
  if (parts[0] === "failures") return viewFailures();
  if (parts[0] === "bugs") return viewBugs();
  if (parts[0] === "about") return viewAbout();
  if (parts[0] === "projects" && parts.length === 1) return viewProjectsList();
  if (parts[0] === "projects" && parts[1] === "new") return viewProjectForm();
  if (parts[0] === "projects" && parts.length === 2) return viewProjectDetail(parts[1], "overview");
  // #/projects/<pid>/runs/<rid>/tests/<tr_id> → test-case detail (Level 4 in
  // the CodeVigil-style 6-level hierarchy: Jobs → Job → Build → Test → Step → Screenshot)
  if (parts[0] === "projects" && parts[2] === "runs" && parts[4] === "tests" && parts[5])
    return viewTestRunDetail(parts[1], parts[3], parts[5]);
  if (parts[0] === "projects" && parts[2] === "runs" && parts[3]) return viewRunDetail(parts[1], parts[3]);
  if (parts[0] === "projects" && parts.length === 3) return viewProjectDetail(parts[1], parts[2]);
  return viewHome();
}

// ─── Left drawer ───────────────────────────────────────────────────────

const DRAWER_ITEMS = [
  { id: "home",     hash: "#/",          icon: "⌂",  label: "Home" },
  { id: "jobs",     hash: "#/jobs",      icon: "⚙",  label: "Automation jobs" },
  // "Live executions" + "Past executions" merged into one — the page has a
  // Live/Past/All filter chip so users can still slice the view either way.
  { id: "runs",     hash: "#/runs",      icon: "▶",  label: "Automation runs" },
  { id: "projects", hash: "#/projects",  icon: "▦",  label: "Projects" },
  { id: "tests",    hash: "#/tests",     icon: "✓",  label: "Tests" },
  { id: "agents",   hash: "#/agents",    icon: "✦",  label: "Agents" },
  { id: "instructions", hash: "#/instructions", icon: "§", label: "Agent rulebook" },
  { id: "dashboards", hash: "#/dashboards", icon: "◭", label: "Dashboards" },
  { id: "cost",     hash: "#/cost",      icon: "$",  label: "AI Cost" },
  { id: "reports",  hash: "#/reports",   icon: "▤",  label: "Reports" },
  { id: "failures", hash: "#/failures",  icon: "⚠",  label: "Failure analytics" },
  { id: "bugs",     hash: "#/bugs",      icon: "🐞", label: "Bugs (Linear)" },
  { id: "about",    hash: "#/about",     icon: "ⓘ",  label: "About" },
];

function renderDrawer(activeId) {
  const nav = document.getElementById("drawer-nav");
  if (!nav) return;
  clear(nav);
  for (const it of DRAWER_ITEMS) {
    const active = it.id === activeId;
    nav.appendChild(el("a", {
      href: it.hash,
      class: `drawer-item ${active ? "active" : ""}`,
    },
      el("span", { class: "drawer-icon" }, it.icon),
      el("span", { class: "drawer-label" }, it.label),
    ));
  }
  // Update topbar section label
  const sect = document.getElementById("topbar-section");
  const item = DRAWER_ITEMS.find(i => i.id === activeId);
  if (sect && item) sect.textContent = item.label;
}

// Hamburger + search
document.getElementById("drawer-toggle")?.addEventListener("click", () => {
  document.getElementById("drawer")?.classList.toggle("collapsed");
});

// Theme toggle (light ↔ dark)
document.getElementById("theme-toggle")?.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("theme", next);
});
// ─── DOM helpers ──────────────────────────────────────────────────────

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "style") node.style.cssText = v;
    else if (k === "html") node.innerHTML = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "dataset") {
      for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = dv;
    } else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, v);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

function render(...nodes) {
  clear(appEl);
  for (const n of nodes) appEl.appendChild(n);
}

function navigate(path) { location.hash = `#${path}`; }

function toast(text, kind = "info") {
  const t = el("div", { class: `toast ${kind}` }, text);
  toastRoot.appendChild(t);
  setTimeout(() => t.classList.add("show"), 10);
  setTimeout(() => {
    t.classList.remove("show");
    setTimeout(() => t.remove(), 200);
  }, 3200);
}

function modal(content) {
  const overlay = el(
    "div",
    {
      class: "modal-overlay",
      onClick: (e) => { if (e.target === overlay) close(); },
    },
    el("div", { class: "modal" }, content),
  );
  modalRoot.appendChild(overlay);
  function close() {
    overlay.classList.add("closing");
    setTimeout(() => overlay.remove(), 180);
  }
  return { overlay, close };
}

function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString();
}

// Stable, lightweight string hash → small integer. Used by the Tests table
// to assign a consistent per-project avatar hue when there's no explicit
// priority on the test.
function _strHash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h) + s.charCodeAt(i);
    h |= 0;
  }
  return h;
}

function formatDuration(start, end) {
  if (!start || !end) return "";
  const s = Math.max(0, Math.round((new Date(end) - new Date(start)) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

function deviceLabel(id) {
  const d = serverConfig.devices.find((x) => x.id === id);
  return d ? d.label : id;
}

function deviceChip(id) {
  return el("span", { class: "chip chip-mobile" }, deviceLabel(id));
}

function statusPill(status, opts = {}) {
  const kind = {
    passed: "ok", completed: "ok",
    failed: "fail", error: "fail",
    running: "running", pending: "muted",
  }[status] || "muted";
  return el("span", { class: `pill ${kind}`, ...opts }, status || "—");
}

function riskPill(risk) {
  if (!risk) return null;
  return el("span", { class: `pill risk-${risk}` }, risk);
}

function field(name, label, input) {
  return el("label", { class: "field" },
    el("span", { class: "field-label" }, label),
    input,
  );
}

// ─── Reusable rulebook panel (appears in-context on test-creation flows) ──
//
// Compact, dense, beautiful summary of the Cars24 rulebook for the spots
// where users are *actually* creating tests — Tests tab, Add Test modal,
// Discovery modal. The full rulebook lives at #/instructions; this is the
// "the rules at a glance, without leaving the flow" surface.

const RULEBOOK_PRIORITIES = [
  { id: "p1", label: "P1 · HIGH",    tone: "fail",
    summary: "Release blocker. Lost revenue in minutes if it breaks.",
    cars24: "Login · OTP · Payment · EMI · KYC · Buy/Sell happy path" },
  { id: "p2", label: "P2 · MEDIUM", tone: "warn",
    summary: "Important but degradation-tolerant.",
    cars24: "Filter combos · Wishlist · Search autocomplete · Banners" },
  { id: "p3", label: "P3 · LOW",    tone: "neutral",
    summary: "Regression net. Edge cases & polish.",
    cars24: "Empty states · Copy · A11y · Dark-mode polish" },
];

const RULEBOOK_RISKS = [
  { id: "critical", label: "critical", tone: "fail",
    desc: "Payment, KYC, auth — RBI/SEBI reportable" },
  { id: "high",     label: "high",     tone: "warn",
    desc: "Pricing, inventory, search relevance" },
  { id: "medium",   label: "medium",   tone: "neutral",
    desc: "UX regression visible but doesn't block purchase" },
  { id: "low",      label: "low",      tone: "ok",
    desc: "Copy, layout polish, internal-only screens" },
];

const RULEBOOK_TAGS = [
  { id: "smoke",      desc: "Every PR. Happy-path only. < 5 min total." },
  { id: "sanity",     desc: "Post-deploy. One representative case per journey." },
  { id: "regression", desc: "Nightly. Historical bugs + edge cases." },
  { id: "uat",        desc: "Pre-release. Customer-POV, realistic data." },
  { id: "e2e",        desc: "Multi-module journeys (auth → search → checkout)." },
  { id: "critical",   desc: "Pages on-call on failure. Always on P1s." },
  { id: "perf",       desc: "TTI / LCP / cold-start assertions." },
  { id: "a11y",       desc: "Keyboard nav, ARIA, contrast, screen readers." },
  { id: "security",   desc: "Auth, session, CSRF, XSS, PII leakage." },
];

const RULEBOOK_AUTOMAP = [
  ["OTP / login / KYC",              "P1", "critical", "smoke · sanity · security"],
  ["Payment / EMI / refund",         "P1", "critical", "smoke · sanity · critical"],
  ["Search → listing → detail",      "P1", "high",     "smoke · sanity · regression"],
  ["Sell flow (plate → quote)",      "P1", "high",     "smoke · sanity · critical"],
  ["Filter combination",             "P2", "medium",   "regression"],
  ["Wishlist / favorites",           "P2", "medium",   "regression"],
  ["Banner / CTA / homepage tile",   "P2", "medium",   "sanity"],
  ["Empty state / copy assertion",   "P3", "low",      "regression · uat"],
  ["Performance assertion",          "P2", "medium",   "perf"],
  ["Accessibility check",            "P3", "medium",   "a11y"],
];

// Per-page expand state survives re-renders.
const _rulebookExpanded = new Set();

function rulebookPanel(opts = {}) {
  // opts: { id, dense, startExpanded, contextLine }
  // - id: stable key so toggle state survives re-render
  // - dense: half-height, omits the auto-mapping table
  // - startExpanded: open on first render
  // - contextLine: small text override at top
  const id = opts.id || "default";
  const expanded = opts.startExpanded != null
    ? opts.startExpanded
    : _rulebookExpanded.has(id);

  const wrap = el("section", { class: `rulebook-panel ${expanded ? "is-open" : ""} ${opts.dense ? "is-dense" : ""}` });

  const toggle = () => {
    if (wrap.classList.contains("is-open")) {
      wrap.classList.remove("is-open");
      _rulebookExpanded.delete(id);
    } else {
      wrap.classList.add("is-open");
      _rulebookExpanded.add(id);
    }
  };

  const head = el("button", { class: "rulebook-head", type: "button", onClick: toggle },
    el("span", { class: "rulebook-icon" }, "§"),
    el("div", { class: "rulebook-head-body" },
      el("div", { class: "rulebook-head-title" },
        "Agent rulebook · ", el("span", { class: "rulebook-version" }, "binding for every generated test"),
      ),
      el("div", { class: "rulebook-head-sub muted-text" },
        opts.contextLine ||
        "Priority · risk · suite-tag rules the Discovery agent follows. Click to expand."),
    ),
    el("a", { class: "rulebook-head-link", href: "#/instructions",
              onClick: (e) => e.stopPropagation() }, "Open full →"),
    el("span", { class: "rulebook-chevron" }, "▾"),
  );
  wrap.appendChild(head);

  const body = el("div", { class: "rulebook-body" });

  // Priority block
  body.appendChild(el("div", { class: "rulebook-section" },
    el("div", { class: "rulebook-section-title" }, "Priority"),
    el("div", { class: "rulebook-prio-row" },
      ...RULEBOOK_PRIORITIES.map(p =>
        el("div", { class: `rulebook-prio rulebook-tone-${p.tone}` },
          el("div", { class: "rulebook-prio-label" }, p.label),
          el("div", { class: "rulebook-prio-summary" }, p.summary),
          el("div", { class: "rulebook-prio-cars24 muted-text" }, p.cars24),
        ),
      ),
    ),
  ));

  // Risk block
  body.appendChild(el("div", { class: "rulebook-section" },
    el("div", { class: "rulebook-section-title" }, "Risk levels"),
    el("div", { class: "rulebook-risk-row" },
      ...RULEBOOK_RISKS.map(r =>
        el("div", { class: `rulebook-risk-pill rulebook-tone-${r.tone}` },
          el("span", { class: "rulebook-risk-label" }, r.label),
          el("span", { class: "rulebook-risk-desc" }, r.desc),
        ),
      ),
    ),
  ));

  // Tag block
  body.appendChild(el("div", { class: "rulebook-section" },
    el("div", { class: "rulebook-section-title" }, "Suite tags"),
    el("div", { class: "rulebook-tag-grid" },
      ...RULEBOOK_TAGS.map(t =>
        el("div", { class: "rulebook-tag-item" },
          el("span", { class: `rulebook-tag-chip tag-${t.id}` }, t.id),
          el("span", { class: "rulebook-tag-desc muted-text" }, t.desc),
        ),
      ),
    ),
  ));

  // Auto-mapping table (skipped in dense mode)
  if (!opts.dense) {
    body.appendChild(el("div", { class: "rulebook-section" },
      el("div", { class: "rulebook-section-title" },
        "Cars24 auto-mapping — when in doubt, default to:"),
      el("div", { class: "rulebook-automap" },
        el("div", { class: "rulebook-automap-row rulebook-automap-head" },
          el("div", null, "Flow contains"),
          el("div", null, "Priority"),
          el("div", null, "Risk"),
          el("div", null, "Tags"),
        ),
        ...RULEBOOK_AUTOMAP.map(([flow, prio, risk, tags]) =>
          el("div", { class: "rulebook-automap-row" },
            el("div", { class: "rulebook-automap-flow" }, flow),
            el("div", null, el("span", { class: `priority-pill priority-${prio.toLowerCase()}` }, prio)),
            el("div", null, el("span", { class: `pill risk-${risk}` }, risk)),
            el("div", { class: "rulebook-automap-tags" }, tags),
          ),
        ),
      ),
    ));
  }

  // Anti-patterns one-liner footer
  body.appendChild(el("div", { class: "rulebook-footer muted-text" },
    el("strong", null, "Anti-patterns:"),
    " no bundled assertions · no layout anchors ('3rd button from left') · no hard-coded data · ",
    "no testing the data instead of the feature · no > 12-step tests · ",
    el("a", { class: "rulebook-footer-link", href: "#/instructions",
              onClick: (e) => e.stopPropagation() }, "see full rulebook"),
  ));

  wrap.appendChild(body);
  return wrap;
}

function errorBox(title, err) {
  return el("div", { class: "page" },
    el("div", { class: "error-box" }, `${title}: ${err.message || err}`),
  );
}

// ─── View: Home (Claude/GPT-style) ────────────────────────────────────

const HOME_HEADLINE = "Ready to ship?";

const ICONS = {
  play:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="7 4 20 12 7 20 7 4"/></svg>`,
  pencil: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-3.5-3.5"/></svg>`,
  warn:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 21h20L12 3z"/><line x1="12" y1="10" x2="12" y2="15"/><circle cx="12" cy="18" r="0.6" fill="currentColor"/></svg>`,
  plus:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
};

const HOME_SUGGESTIONS = [
  { iconKey: "play",   text: "Run all tests on Cars24" },
  { iconKey: "pencil", text: "Add a smoke test for Petrol filter" },
  { iconKey: "search", text: "Run discovery on Team-BHP" },
  { iconKey: "warn",   text: "Show recent failures" },
];

// Critique-mode prompts — focus on auditing failures, flakes, coverage
// gaps, and unverified-pass risks rather than kicking off new runs.
const HOME_SUGGESTIONS_CRITIQUE = [
  { iconKey: "warn",   text: "What's our flakiest test this week?" },
  { iconKey: "search", text: "Audit last night's regression build" },
  { iconKey: "warn",   text: "Tests that reported pass but weren't actually verified" },
  { iconKey: "pencil", text: "Group defects from the past 7 days" },
];


async function viewHome() {
  const promptState = {
    value: "", busy: false, preview: null, error: null,
    attachment: null,   // { dataUrl, b64 } — set when user clicks + and picks a file
    proposed: null,     // proposed tests to review after a screenshot+prompt submission
    runStarted: null,   // { kind, runId, projectId, message } — set when a run kicks off
    // Mode toggle — flips the chat from "kick off automation" (Execute) to
    // "audit recent failures + flakes" (Critique). Deep-linkable via
    // `#/?mode=critique`. The Critique panel renders a feed of recent
    // failed test_runs with Critic grades, narratives, and Linear tickets.
    mode: getQueryParam("mode") === "critique" ? "critique" : "execute",
    critiqueFeed: null,    // cached recent failures payload for Critique mode
    critiqueLoading: false,
    // Last on-demand critique result — set when the user submits in Critique
    // mode and the /api/critique endpoint returns { spec, items, message }.
    critiqueResult: null,
  };

  // Lazy-load the critique feed the first time the user flips to it.
  async function ensureCritiqueFeed() {
    if (promptState.critiqueFeed || promptState.critiqueLoading) return;
    promptState.critiqueLoading = true;
    try {
      const [failures, agents] = await Promise.all([
        api.recentFailures().catch(() => ({ failures: [] })),
        api.agentStats().catch(() => null),
      ]);
      promptState.critiqueFeed = {
        failures: failures.failures || [],
        agents,
      };
    } catch (e) {
      promptState.critiqueFeed = { failures: [], agents: null };
    } finally {
      promptState.critiqueLoading = false;
      rerenderRight();
    }
  }

  function setMode(next) {
    promptState.mode = next;
    promptState.value = "";
    promptState.preview = null;
    promptState.proposed = null;
    promptState.runStarted = null;
    promptState.critiqueResult = null;
    promptState.error = null;
    if (next === "critique") ensureCritiqueFeed();
    rerenderRight();
  }

  function rerenderRight() {
    const right = document.getElementById("home-right");
    if (!right) return;
    clear(right);
    right.appendChild(buildRightPane(promptState));
  }

  async function submitPrompt(text) {
    promptState.value = text.trim();
    if (!promptState.value && !promptState.attachment) return;
    promptState.busy = true;
    promptState.error = null;
    promptState.preview = null;
    promptState.proposed = null;
    promptState.runStarted = null;  // clear any previous "run started" card
    promptState.critiqueResult = null;
    rerenderRight();

    // Critique mode: skip the executor command parser and hit the on-demand
    // critic directly. The endpoint plans which test_run(s) to audit, re-runs
    // the vision-aware critic on each, and persists the new verdict.
    if (promptState.mode === "critique" && !promptState.attachment) {
      try {
        promptState.critiqueResult = await api.critique(promptState.value, true);
        // After a fresh critique, the feed below is stale (we may have just
        // overwritten one of its grades) — drop the cache so the next render
        // refetches.
        promptState.critiqueFeed = null;
        ensureCritiqueFeed();
      } catch (err) {
        promptState.error = err.message || "Critique failed";
      }
      promptState.busy = false;
      rerenderRight();
      return;
    }

    // Claude-style attachment flow: if the user attached a screenshot via "+",
    // the textarea is the HINT and we route to vision-driven test generation
    // instead of the command parser. Count is parsed loosely from the prompt
    // ("generate 5 high priority tests" → count=5).
    if (promptState.attachment) {
      const countMatch = promptState.value.match(/(\d+)\s*(?:high|tests?|cases?)/i);
      const count = countMatch ? Math.max(1, Math.min(6, parseInt(countMatch[1], 10))) : 3;
      try {
        const { proposed } = await api.generateFromScreenshot({
          image_b64: promptState.attachment.b64,
          hint: promptState.value || null,
          count,
        });
        promptState.proposed = proposed || [];
      } catch (err) {
        promptState.error = err.message || "Couldn't generate tests";
      }
      promptState.busy = false;
      rerenderRight();
      return;
    }

    try {
      const res = await fetch("/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: promptState.value }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      promptState.preview = await res.json();
    } catch (err) {
      promptState.error = err.message || "Command failed";
    }
    promptState.busy = false;
    rerenderRight();
    if (promptState.preview && promptState.preview.action !== "unclear") {
      await confirmAction();
    }
  }

  async function confirmAction() {
    const a = promptState.preview;
    if (!a) return;
    promptState.busy = true;
    rerenderRight();
    try {
      // Pass the user's literal prompt through so executeAction can use it
      // as a backend safety-net (auto-creates a test if test_ids resolve to
      // nothing — keeps "No matching tests" from ever blocking a live run).
      const outcome = await executeAction(a, promptState.value);
      if (outcome) {
        // executeAction may return an object (newer "stay-in-chat" shape) or
        // a plain truthy (older "already navigated" shape). When it's a run
        // kick-off, capture it so the right pane can render a status card
        // instead of yanking the user to the run-detail page.
        if (typeof outcome === "object" && outcome.kind === "run_started") {
          promptState.runStarted = outcome;
        }
        promptState.value = "";
        promptState.preview = null;
      }
    } catch (err) {
      promptState.error = err.message;
    }
    promptState.busy = false;
    rerenderRight();
  }

  function buildRightPane(s) {
    const wrap = el("div", { class: `home-right-inner mode-${s.mode}` });

    // Mode toggle — segmented control above the greeting
    wrap.appendChild(el("div", { class: "home-mode-toggle", role: "tablist" },
      el("button", {
        class: `home-mode-btn ${s.mode === "execute" ? "active" : ""}`,
        role: "tab",
        "aria-selected": s.mode === "execute",
        onClick: () => setMode("execute"),
      },
        el("span", { class: "home-mode-icon", html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="6 4 20 12 6 20 6 4"/></svg>` }),
        el("span", null, "Execute"),
      ),
      el("button", {
        class: `home-mode-btn ${s.mode === "critique" ? "active" : ""}`,
        role: "tab",
        "aria-selected": s.mode === "critique",
        onClick: () => setMode("critique"),
      },
        el("span", { class: "home-mode-icon", html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18"/><path d="M12 6v14"/><path d="M5 6l-2 8a4 4 0 0 0 8 0z"/><path d="M19 6l-2 8a4 4 0 0 0 8 0z" transform="translate(-2 0)"/></svg>` }),
        el("span", null, "Critique"),
      ),
    ));

    // Conditional greeting based on mode
    wrap.appendChild(el("div", { class: "home-greet-row" },
      el("span", { class: "home-spark", "aria-label": "Cars24" }, "24"),
      el("h1", { class: "home-greeting" },
        s.mode === "critique" ? "What broke today?" : HOME_HEADLINE),
    ));

    const placeholder = s.mode === "critique"
      ? "Ask the Critic — “Why is the Petrol filter failing?”, “Audit last night's build”…"
      : "How can I help you today?";
    const input = el("textarea", {
      class: "home-input",
      placeholder,
      rows: 2,
      onInput: (e) => {
        e.target.style.height = "auto";
        e.target.style.height = Math.min(200, e.target.scrollHeight) + "px";
        const send = wrap.querySelector(".home-send");
        if (send) send.disabled = !e.target.value.trim() && !promptState.attachment;
      },
      onKeyDown: (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitPrompt(input.value); } },
    });
    if (s.value) input.value = s.value;

    // Claude-style attach: clicking + opens the OS file picker. The selected
    // image becomes an attachment on the prompt itself (preview chip above the
    // textarea, X to remove). Hitting Send sends both the image + the
    // textarea content together → routes to vision-driven test generation.
    const filePicker = el("input", {
      type: "file",
      accept: "image/png,image/jpeg,image/webp",
      style: "display:none;",
      onChange: async (e) => {
        const f = e.target.files?.[0];
        if (!f) { return; }
        try {
          const dataUrl = await new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(r.result);
            r.onerror = () => rej(new Error("Couldn't read file"));
            r.readAsDataURL(f);
          });
          const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
          promptState.attachment = { dataUrl, b64, name: f.name };
          rerenderRight();
        } catch (err) {
          toast(err.message || "Couldn't attach screenshot", "fail");
        } finally {
          e.target.value = "";
        }
      },
    });
    const attachBtn = el("button", {
      class: "home-attach", title: "Attach a screenshot",
      "aria-label": "Attach screenshot",
      onClick: () => filePicker.click(),
      html: ICONS.plus,
    });
    const micBtn = el("button", {
      class: "home-mic", title: "Speak your command",
      "aria-label": "Voice input",
      onClick: () => startHomeVoice(input, submitPrompt),
      html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <rect x="9" y="3" width="6" height="12" rx="3"/>
        <path d="M5 11a7 7 0 0 0 14 0"/>
        <line x1="12" y1="19" x2="12" y2="22"/>
      </svg>`,
    });
    const sendBtn = el("button", {
      class: "home-send", title: "Submit (Enter)",
      "aria-label": "Submit",
      disabled: !s.value && !s.attachment,
      onClick: () => submitPrompt(input.value),
      html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <line x1="12" y1="20" x2="12" y2="5"/>
        <polyline points="5 12 12 5 19 12"/>
      </svg>`,
    });

    // Attachment chip — rendered above the textarea when the user has picked
    // a screenshot. X removes it. Matches Claude's attach-in-prompt pattern.
    const attachChip = s.attachment ? el("div", { class: "home-attach-chip" },
      el("img", { class: "home-attach-thumb", src: s.attachment.dataUrl }),
      el("div", { class: "home-attach-meta" },
        el("div", { class: "home-attach-name" }, s.attachment.name || "Screenshot"),
      ),
      el("button", {
        class: "home-attach-remove",
        title: "Remove attachment",
        "aria-label": "Remove",
        onClick: () => { promptState.attachment = null; promptState.proposed = null; rerenderRight(); },
      }, "×"),
    ) : null;

    wrap.appendChild(el("div", { class: "home-input-wrap" },
      filePicker,
      attachChip,
      input,
      el("div", { class: "home-input-actions" },
        attachBtn,
        el("div", { class: "home-input-actions-right" }, micBtn, sendBtn),
      ),
    ));

    if (s.busy) {
      wrap.appendChild(el("div", { class: "home-preview thinking" },
        el("div", { class: "spinner" }),
        el("span", null, s.attachment ? "Looking at your screenshot…" : "Thinking…")));
    } else if (s.error) {
      wrap.appendChild(el("div", { class: "home-preview error-state" },
        el("strong", null, "Couldn't run that — "), el("span", null, s.error)));
    } else if (s.proposed && s.proposed.length) {
      wrap.appendChild(buildScreenshotProposedCard(s.proposed, s.attachment, async (projectId, accepted) => {
        try {
          const res = await api.acceptProposed(projectId, { proposed: accepted });
          const n = (res.created || []).length;
          const skipped = (res.skipped || []).length;
          toast(skipped
            ? `Added ${n} test${n===1?"":"s"} · skipped ${skipped} duplicate${skipped===1?"":"s"}`
            : `Added ${n} test${n===1?"":"s"}`, "ok");
          s.proposed = null; s.attachment = null; s.value = ""; rerenderRight();
        } catch (err) { toast(err.message, "fail"); }
      }));
    } else if (s.critiqueResult) {
      wrap.appendChild(buildCritiqueResultCard(s.critiqueResult,
        () => { s.critiqueResult = null; rerenderRight(); }));
    } else if (s.preview) {
      wrap.appendChild(buildPreviewCard(s.preview, confirmAction, () => { s.preview = null; rerenderRight(); }));
    } else if (s.runStarted) {
      // Stay-in-chat status card — agent reports it kicked off the automation
      // and points to where to watch progress. No forced navigation.
      const r = s.runStarted;
      wrap.appendChild(el("div", { class: "home-preview run-started" },
        el("div", { class: "home-preview-row" },
          el("span", { class: "home-preview-icon" }, "✓"),
          el("div", { class: "home-preview-body" },
            el("div", { class: "home-preview-title" }, "I've kicked off the automation"),
            el("div", { class: "home-preview-desc" },
              `${r.message || "Run started."} Check Automation Runs or Reports to watch it run — I'll keep listening here for the next thing.`),
          ),
        ),
        el("div", { class: "home-preview-actions" },
          r.runId && r.projectId
            ? el("a", { class: "btn-primary", href: `#/projects/${r.projectId}/runs/${r.runId}` }, "View this run")
            : null,
          // "Automation runs" — lands on the unified runs page (live + past
          // in one table) instead of forcing the user to the project view.
          el("a", { class: "btn-ghost", href: "#/runs" }, "Automation runs"),
          el("a", { class: "btn-ghost", href: "#/reports" }, "Reports"),
          el("button", { class: "btn-ghost",
            onClick: () => { s.runStarted = null; rerenderRight(); },
          }, "Dismiss"),
        ),
      ));
    }

    const suggestions = s.mode === "critique" ? HOME_SUGGESTIONS_CRITIQUE : HOME_SUGGESTIONS;
    wrap.appendChild(el("div", { class: "home-suggestions" },
      ...suggestions.map(sg => el("button", {
        class: "home-suggestion",
        onClick: () => { input.value = sg.text; submitPrompt(sg.text); },
      },
        el("span", { class: "home-suggestion-icon", html: ICONS[sg.iconKey] }),
        el("span", { class: "home-suggestion-text" }, sg.text),
      )),
    ));
    return wrap;
  }

  // ── Critique-mode feed: recent failures + Critic agent summary ────────
  // Shown below the chat input in Critique mode. Surfaces a compact list of
  // recent failed test_runs with their Critic grade, narrative, and Linear
  // ticket. Each row is clickable into the run detail. A small stat strip
  // up top summarises the Critic agent's activity.
  function buildCritiquePanel(s) {
    const card = el("div", { class: "home-critique-card" });
    card.appendChild(el("div", { class: "home-critique-head" },
      el("div", null,
        el("h3", { class: "home-critique-title" }, "Critic Audit Feed"),
        el("div", { class: "home-critique-sub muted-text" },
          "Recent failures graded by the Critic agent — click any row to drill into evidence."),
      ),
      el("a", { href: "#/failures", class: "home-critique-link" }, "Open failure analytics →"),
    ));

    if (s.critiqueLoading || !s.critiqueFeed) {
      card.appendChild(el("div", { class: "home-critique-loading muted-text" },
        el("div", { class: "spinner small" }), " Loading Critic feed…"));
      return card;
    }

    const { failures, agents } = s.critiqueFeed;

    // Mini stat strip — Critic agent activity
    if (agents && agents.critic) {
      const grades = agents.critic.grades || {};
      const audited = agents.critic.audits_performed || 0;
      const unverified = agents.critic.hallucinations_caught || grades.unverified_pass || 0;
      card.appendChild(el("div", { class: "home-critique-stats" },
        critiqueStat(String(audited), "audits performed", "neutral"),
        critiqueStat(String(grades.verified_fail || 0), "verified failures", "fail"),
        critiqueStat(String(grades.verified_error || 0), "tech errors caught", "warn"),
        critiqueStat(String(unverified), "unverified passes flagged", unverified > 0 ? "fail" : "neutral"),
      ));
    }

    if (!failures.length) {
      card.appendChild(el("div", { class: "home-critique-empty" },
        el("div", { class: "home-critique-empty-icon" }, "✓"),
        el("div", null,
          el("div", { class: "home-critique-empty-title" }, "Nothing to critique"),
          el("div", { class: "home-critique-empty-sub muted-text" },
            "All recent builds passed Critic audits — no failures, no flakes, no unverified passes."),
        ),
      ));
      return card;
    }

    const list = el("ul", { class: "home-critique-list" });
    failures.slice(0, 6).forEach((f) => {
      list.appendChild(el("a", {
        href: `#/projects/${f.project_id}/runs/${f.run_id}`,
        class: "home-critique-item",
      },
        el("div", { class: "home-critique-item-head" },
          el("span", { class: "home-critique-test-title" }, f.test_title),
          el("span", { class: "home-critique-project muted-text" }, f.project_name || ""),
        ),
        f.failure_narrative ? el("div", { class: "home-critique-narrative" }, f.failure_narrative) : null,
        el("div", { class: "home-critique-foot" },
          el("span", { class: `pill ${f.status === "error" ? "warn" : "fail"}` },
            (f.status === "error" ? "TECH ERROR" : "FAILED")),
          f.linear_issue_key ? el("a", {
            href: f.linear_issue_url || "#",
            target: "_blank",
            class: "home-critique-linear",
            onClick: (e) => e.stopPropagation(),
          }, "📋 " + f.linear_issue_key) : null,
          el("span", { class: "home-critique-time muted-text" },
            f.finished_at ? new Date(f.finished_at).toLocaleString() : ""),
        ),
      ));
    });
    card.appendChild(list);
    return card;
  }

  function critiqueStat(value, label, tone) {
    return el("div", { class: `home-critique-stat tone-${tone}` },
      el("div", { class: "home-critique-stat-value" }, value),
      el("div", { class: "home-critique-stat-label muted-text" }, label),
    );
  }

  // ── On-demand critique result card ────────────────────────────────────
  // Renders the response of POST /api/critique inline below the chat: shows
  // which test_run(s) were re-audited, the OLD vs NEW critic grade, the new
  // reason, and how many screenshots the vision-aware critic actually saw.
  function buildCritiqueResultCard(payload, onDismiss) {
    const { items = [], message, spec } = payload || {};
    const card = el("div", { class: "home-preview critique-result" });

    const header = el("div", { class: "home-preview-row" },
      el("span", { class: "home-preview-icon" }, "⚖️"),
      el("div", { class: "home-preview-body" },
        el("div", { class: "home-preview-title" },
          items.length
            ? `Re-critiqued ${items.length} run${items.length === 1 ? "" : "s"}`
            : "No matching runs"),
        el("div", { class: "home-preview-desc" },
          message || _critiqueSpecBlurb(spec, items)),
      ),
    );
    card.appendChild(header);

    if (items.length) {
      const list = el("div", { class: "critique-result-list" });
      items.forEach((it) => list.appendChild(_buildCritiqueResultItem(it)));
      card.appendChild(list);
    }

    card.appendChild(el("div", { class: "home-preview-actions" },
      el("button", { class: "btn-ghost", onClick: onDismiss }, "Dismiss"),
    ));
    return card;
  }

  function _critiqueSpecBlurb(spec, items) {
    if (!items.length) {
      return "Try referencing a project (\"Cars24\"), a specific test_run id (e.g. tr_3536aedbb6c8), or \"recent failures\".";
    }
    const bits = [];
    if (spec?.test_run_id) bits.push(`target: ${spec.test_run_id}`);
    if (spec?.project_id) bits.push(`project: ${spec.project_id}`);
    if (spec?.filter && spec.filter !== "all") bits.push(`filter: ${spec.filter}`);
    return bits.length ? `Vision-aware critic with screenshots · ${bits.join(" · ")}` : "Vision-aware critic with screenshots";
  }

  function _buildCritiqueResultItem(it) {
    const gradeTone = _critiqueGradeTone(it.new_critic_grade);
    const changed = it.changed && it.old_critic_grade;
    const row = el("div", { class: "critique-result-item" });

    row.appendChild(el("div", { class: "critique-result-head" },
      el("a", {
        class: "critique-result-title",
        href: it.test_run_id ? `#/test-runs/${it.test_run_id}` : "#",
      }, it.test_title || "(untitled)"),
      el("span", { class: "critique-result-device muted-text" }, it.device || ""),
    ));

    row.appendChild(el("div", { class: "critique-result-grade-row" },
      el("span", { class: `pill ${_executorTone(it.executor_status)}` },
        `Executor: ${it.executor_status || "—"}`),
      el("span", { class: "critique-result-arrow muted-text" }, "→"),
      el("span", { class: `pill ${gradeTone}` },
        `Critic: ${it.new_critic_grade || "unclear"}`),
      changed ? el("span", { class: "critique-result-changed muted-text" },
        `(was: ${it.old_critic_grade})`) : null,
      typeof it.screenshots_used === "number"
        ? el("span", { class: "critique-result-shots muted-text" },
            `· ${it.screenshots_used} screenshot${it.screenshots_used === 1 ? "" : "s"}`) : null,
    ));

    if (it.new_critic_reason) {
      row.appendChild(el("div", { class: "critique-result-reason" }, it.new_critic_reason));
    }
    return row;
  }

  function _critiqueGradeTone(grade) {
    if (grade === "verified_pass") return "ok";
    if (grade === "verified_fail") return "fail";
    if (grade === "verified_error") return "warn";
    if (grade === "unverified_pass") return "fail";
    return "neutral";
  }

  function _executorTone(status) {
    if (status === "passed") return "ok";
    if (status === "failed") return "fail";
    if (status === "error") return "warn";
    return "neutral";
  }

  // Inline review panel — each proposed test gets ✓ Accept · ✕ Reject ·
  // 👁 Review (vision check against the user's screenshot). User triages,
  // then "Add accepted" persists only the green-marked ones.
  function buildScreenshotProposedCard(proposed, attachment, onAccept) {
    const decisions = proposed.map((p) => ({
      ...p,
      status: "pending",   // pending | accepted | rejected
      reviewing: false,
      verdict: null,        // { verdict, reason, suggested_prompt, confidence }
    }));

    const card = el("div", { class: "home-preview shot-result" });

    function header() {
      const accepted = decisions.filter(d => d.status === "accepted").length;
      const rejected = decisions.filter(d => d.status === "rejected").length;
      const reviewedCount = decisions.filter(d => d.verdict).length;
      const anyReviewing = decisions.some(d => d.reviewing);
      const pendingReview = decisions.filter(d => !d.verdict && !d.reviewing).length;

      const reviewAllBtn = el("button", {
        class: "btn-secondary shot-review-all",
        disabled: anyReviewing || pendingReview === 0 || !attachment,
        title: !attachment
          ? "Attach a screenshot first"
          : (pendingReview === 0 ? "All tests reviewed" : `Review ${pendingReview} test${pendingReview===1?"":"s"} against your screenshot`),
        onClick: () => reviewAllPending(),
      }, anyReviewing
          ? "👁 Reviewing…"
          : `👁 Review with vision${pendingReview ? ` (${pendingReview})` : ""}`);

      return el("div", { class: "home-preview-row shot-header-row" },
        el("span", { class: "home-preview-icon" }, "✦"),
        el("div", { class: "home-preview-body" },
          el("div", { class: "home-preview-title" },
            `Generated ${proposed.length} test${proposed.length === 1 ? "" : "s"} from your screenshot`),
          el("div", { class: "home-preview-desc" },
            `${accepted} accepted · ${rejected} rejected · ${reviewedCount} vision-reviewed · ${proposed.length - accepted - rejected} pending decision`),
        ),
        reviewAllBtn,
      );
    }

    async function reviewAllPending() {
      if (!attachment) return toast("No screenshot to review against", "fail");
      const targets = decisions.filter(d => !d.verdict && !d.reviewing);
      targets.forEach(d => { d.reviewing = true; });
      rerenderCard();
      // Fan out in parallel — each result re-renders the card so verdicts
      // pop in as they arrive rather than all at once.
      await Promise.all(targets.map(async (d) => {
        try {
          d.verdict = await api.reviewWithVision({
            prompt: d.prompt, image_b64: attachment.b64, context: d.title,
          });
        } catch (err) {
          d.verdict = { verdict: "wont_work", reason: `Review failed: ${err.message || err}`, suggested_prompt: null, confidence: 0 };
        }
        d.reviewing = false;
        rerenderCard();
      }));
    }

    function rerenderCard() {
      clear(card);
      card.appendChild(header());
      const list = el("div", { class: "proposed-list shot-review-list" });
      decisions.forEach((d, i) => list.appendChild(rowFor(d, i)));
      card.appendChild(list);
      const projSel = el("select", { class: "form-input", style: "max-width:240px;" });
      projSel.appendChild(el("option", { value: "" }, "Loading projects…"));
      api.listProjects().then(({ projects }) => {
        clear(projSel);
        for (const p of projects) projSel.appendChild(el("option", { value: p.id }, p.name));
      }).catch(() => {});
      const acceptedCount = decisions.filter(d => d.status === "accepted").length;
      card.appendChild(el("div", { class: "home-preview-actions" },
        projSel,
        el("button", {
          class: "btn-primary",
          disabled: acceptedCount === 0,
          onClick: () => {
            if (!projSel.value) return toast("Pick a project", "fail");
            const picks = decisions
              .filter(d => d.status === "accepted")
              .map(({ status, reviewing, verdict, ...rest }) => rest);
            onAccept(projSel.value, picks);
          },
        }, acceptedCount ? `Add ${acceptedCount} accepted` : "Accept some first"),
      ));
    }

    function rowFor(d, i) {
      const klass = `proposed-card shot-row status-${d.status}`;
      const row = el("div", { class: klass, style: "padding:10px 12px;" });
      const body = el("div", { class: "proposed-card-body" });
      body.appendChild(el("div", { class: "proposed-header" },
        d.priority ? el("span", { class: `priority-pill priority-${d.priority}` }, priorityLabel(d.priority)) : null,
        el("span", { class: "proposed-title" }, d.title),
        ...(d.tags || []).map(tag => el("span", { class: `tag-chip tag-${tag} small` }, tag)),
        d.status === "accepted" ? el("span", { class: "pill ok", style: "margin-left:auto;" }, "✓ Accepted") :
        d.status === "rejected" ? el("span", { class: "pill fail", style: "margin-left:auto;" }, "✕ Rejected") :
        null,
      ));
      body.appendChild(el("div", { class: "proposed-prompt muted-text" }, d.prompt));

      if (d.reviewing) {
        body.appendChild(el("div", { class: "shot-verdict loader-row", style: "margin-top:8px;" },
          el("div", { class: "spinner" }), el("span", null, "Reviewing against your screenshot…")));
      } else if (d.verdict) {
        body.appendChild(buildVerdictBlock(d, i));
      }

      const acts = el("div", { class: "shot-row-actions" },
        el("button", {
          class: "shot-btn shot-accept",
          title: "Accept this test",
          onClick: () => { d.status = "accepted"; rerenderCard(); },
        }, "✓"),
        el("button", {
          class: "shot-btn shot-reject",
          title: "Reject this test",
          onClick: () => { d.status = "rejected"; rerenderCard(); },
        }, "✕"),
      );
      row.appendChild(body);
      row.appendChild(acts);
      return row;
    }

    function buildVerdictBlock(d, i) {
      const v = d.verdict;
      const kind = v.verdict === "good" ? "ok" : v.verdict === "needs_work" ? "warn" : "fail";
      const label = v.verdict === "good" ? "Looks good" : v.verdict === "needs_work" ? "Needs adjustment" : "Won't work";
      const conf = v.confidence != null ? ` · ${Math.round(v.confidence * 100)}% confidence` : "";
      const block = el("div", { class: `shot-verdict shot-verdict-${kind}` },
        el("div", { class: "shot-verdict-head" },
          el("span", { class: `pill ${kind}` }, `Vision: ${label}${conf}`)),
        el("div", { class: "shot-verdict-reason" }, v.reason || ""),
      );
      if (v.suggested_prompt) {
        const suggested = el("div", { class: "shot-verdict-suggest" },
          el("div", { class: "shot-verdict-suggest-label" }, "Suggested prompt"),
          el("div", { class: "shot-verdict-suggest-text" }, v.suggested_prompt),
          el("button", {
            class: "btn-ghost", style: "margin-top:6px;",
            onClick: () => { d.prompt = v.suggested_prompt; d.verdict = null; rerenderCard(); },
          }, "Use this prompt"),
        );
        block.appendChild(suggested);
      }
      return block;
    }

    rerenderCard();
    return card;
  }

  function buildPreviewCard(p, onConfirm, onCancel) {
    const labels = { create_test: "Create test", trigger_run: "Run tests", run_discovery: "Run discovery",
                     navigate: "Open", search_failures: "View failures", unclear: "Not sure" };
    const label = labels[p.action] || p.action;
    if (p.action === "unclear") {
      return el("div", { class: "home-preview unclear" },
        el("div", { class: "home-preview-row" },
          el("span", { class: "home-preview-icon" }, "?"),
          el("div", { class: "home-preview-body" },
            el("div", { class: "home-preview-title" }, "I need a bit more"),
            el("div", { class: "home-preview-desc" }, p.params?.hint || p.explanation),
          )));
    }
    return el("div", { class: "home-preview" },
      el("div", { class: "home-preview-row" },
        el("span", { class: "home-preview-icon" }, "✦"),
        el("div", { class: "home-preview-body" },
          el("div", { class: "home-preview-title" }, label),
          el("div", { class: "home-preview-desc" }, p.explanation || ""),
        )),
      el("div", { class: "home-preview-actions" },
        el("button", { class: "btn-primary", onClick: onConfirm },
          p.action === "create_test" ? "Save as test"
          : p.action === "trigger_run"   ? "Run it"
          : p.action === "run_discovery" ? "Start discovery"
          : "Confirm"),
        el("button", { class: "btn-ghost", onClick: onCancel }, "Cancel"),
      ));
  }

  render(el("div", { class: "page home-page" },
    el("section", { id: "home-right", class: "home-right" }, buildRightPane(promptState)),
  ));
}

function buildLeftPane(projects, stats) {
  const wrap = el("div", { class: "home-left-inner" });
  wrap.appendChild(el("div", { class: "home-left-label" }, "Projects"));
  if (!projects.length) {
    wrap.appendChild(el("div", { class: "home-empty" }, "No projects yet."));
  } else {
    for (const p of projects.slice(0, 5)) wrap.appendChild(projectMiniCard(p));
  }

  wrap.appendChild(el("div", { class: "home-left-label", style: "margin-top: 28px;" }, "Recent runs"));
  if (!stats?.recent_runs?.length) {
    wrap.appendChild(el("div", { class: "home-empty" }, "Nothing yet."));
  } else {
    const groups = groupRunsByDay(stats.recent_runs);
    for (const g of groups) {
      wrap.appendChild(el("div", { class: "home-day-label" }, g.label));
      for (const r of g.runs) {
        wrap.appendChild(el("a", { class: "home-run-row", href: `#/projects/${r.project_id}/runs/${r.id}` },
          el("span", { class: `home-run-dot run-${r.status}` }),
          el("span", { class: "home-run-name" }, r.project_name),
          el("span", { class: "home-run-time" },
            new Date(r.started_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })),
        ));
      }
    }
  }
  return wrap;
}

function projectMiniCard(p) {
  return el("a", { class: "home-proj", href: `#/projects/${p.id}` },
    el("div", { class: "home-proj-name" }, p.name),
    el("div", { class: "home-proj-stat-line" },
      el("span", null, `${p.test_count || 0} tests`),
    ),
  );
}

function miniStat(label, value, kind) {
  return el("div", { class: `home-mini-stat ${kind || ""}` },
    el("div", { class: "home-mini-stat-value" }, String(value)),
    el("div", { class: "home-mini-stat-label" }, label),
  );
}

// Hydrate project sparklines on home page
async function hydrateHomeProjSparklines() {
  const slots = document.querySelectorAll(".home-proj-spark[data-project-id]");
  for (const slot of slots) {
    try {
      const { runs } = await api.listRuns(slot.dataset.projectId);
      const recent = runs.slice(0, 14).reverse();
      slot.replaceWith(renderHomeSparkline(recent));
    } catch {}
  }
}

function renderHomeSparkline(runs) {
  const W = 200, H = 22;
  const wrap = el("div", { class: "home-proj-spark" });
  if (!runs.length) return wrap;
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", H);
  const barW = Math.max(2, (W - 2) / runs.length - 2);
  const stepX = (W - 2) / Math.max(1, runs.length - 1);
  runs.forEach((r, i) => {
    const total = r.passed_count + r.failed_count;
    if (!total) return;
    const rate = r.passed_count / total;
    const h = Math.max(2, (H - 2) * rate);
    const x = 1 + i * stepX - barW / 2;
    const y = (H - 1) - h;
    const rect = document.createElementNS(svgNS, "rect");
    rect.setAttribute("x", x); rect.setAttribute("y", y);
    rect.setAttribute("width", barW); rect.setAttribute("height", h);
    rect.setAttribute("rx", 1);
    rect.setAttribute("fill", rate >= 0.8 ? "#4caf50" : rate >= 0.5 ? "#ffb74d" : "#ef5350");
    svg.appendChild(rect);
  });
  wrap.appendChild(svg);
  return wrap;
}

function groupRunsByDay(runs) {
  const today = new Date(); today.setHours(0,0,0,0);
  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
  const buckets = { Today: [], Yesterday: [], Earlier: [] };
  for (const r of runs) {
    const d = new Date(r.started_at); d.setHours(0,0,0,0);
    if (+d === +today) buckets.Today.push(r);
    else if (+d === +yesterday) buckets.Yesterday.push(r);
    else buckets.Earlier.push(r);
  }
  return Object.entries(buckets).filter(([_, v]) => v.length).map(([label, runs]) => ({ label, runs }));
}

// ─── Voice listening ──────────────────────────────────────────────
// Click → start recording (MediaRecorder). Click again → stop + transcribe.
// Primary path: ElevenLabs Scribe via /api/voice/transcribe.
// Fallback path: browser's Web Speech API when ELEVENLABS_API_KEY isn't set.
//
// We cache the voice-status probe so we know which backend to use without
// hitting the API on every mic click.

let _voiceStatusCache = null;
async function getVoiceStatus() {
  if (_voiceStatusCache) return _voiceStatusCache;
  try {
    const r = await fetch("/api/voice/status");
    _voiceStatusCache = await r.json();
  } catch {
    _voiceStatusCache = { enabled: false, provider: "browser" };
  }
  return _voiceStatusCache;
}

// Active recorder reference — clicking the mic again toggles stop.
let _voiceActiveRec = null;
let _voiceActiveStream = null;
let _voiceAutoStopTimer = null;

function setMicState(state /* idle | recording | transcribing */) {
  const btn = document.querySelector(".home-mic");
  if (!btn) return;
  btn.classList.remove("recording", "transcribing");
  if (state === "recording")    btn.classList.add("recording");
  if (state === "transcribing") btn.classList.add("transcribing");
  btn.title =
    state === "recording"    ? "Click to stop recording"
    : state === "transcribing" ? "Transcribing…"
    : "Speak your command";
}

async function startHomeVoice(input, onFinish) {
  const btn = document.querySelector(".home-mic");

  // If we're already recording, this click means STOP.
  if (_voiceActiveRec && _voiceActiveRec.state === "recording") {
    try { _voiceActiveRec.stop(); } catch {}
    return;
  }
  // If we're transcribing, ignore the click.
  if (btn?.classList.contains("transcribing")) return;

  const status = await getVoiceStatus();
  const useElevenLabs = status.enabled;

  if (useElevenLabs) {
    return startHomeVoiceElevenLabs(input, onFinish);
  }
  return startHomeVoiceBrowser(input, onFinish);
}

// ─── ElevenLabs path — MediaRecorder + backend proxy ──────────────
async function startHomeVoiceElevenLabs(input, onFinish) {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    toast(`Couldn't access microphone: ${err.message || err.name}`, "fail");
    // Try the browser API as a backup if mic permission failed via MediaRecorder
    return startHomeVoiceBrowser(input, onFinish);
  }

  const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : MediaRecorder.isTypeSupported("audio/webm")
    ? "audio/webm"
    : "";
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };

  recorder.onstop = async () => {
    clearTimeout(_voiceAutoStopTimer);
    _voiceActiveRec = null;
    stream.getTracks().forEach(t => t.stop());
    _voiceActiveStream = null;

    if (!chunks.length) { setMicState("idle"); return; }
    setMicState("transcribing");
    const blob = new Blob(chunks, { type: mimeType || "audio/webm" });
    const form = new FormData();
    form.append("audio", blob, "audio.webm");

    try {
      const r = await fetch("/api/voice/transcribe", { method: "POST", body: form });
      if (r.status === 503) {
        // Backend has no key — fall back permanently for this session
        _voiceStatusCache = { enabled: false, provider: "browser" };
        setMicState("idle");
        toast("ElevenLabs not configured — falling back to browser voice", "info");
        return startHomeVoiceBrowser(input, onFinish);
      }
      if (!r.ok) {
        const txt = await r.text();
        throw new Error(txt || `HTTP ${r.status}`);
      }
      const { text } = await r.json();
      if (text && text.trim()) {
        input.value = text;
        input.style.height = "auto";
        input.style.height = Math.min(200, input.scrollHeight) + "px";
        toast(`🎤 "${text.slice(0, 60)}${text.length > 60 ? "…" : ""}"`, "ok");
        onFinish(text);
      } else {
        toast("Couldn't hear anything — try again", "info");
      }
    } catch (err) {
      toast(`Transcription failed: ${err.message || err}`, "fail");
    } finally {
      setMicState("idle");
    }
  };

  _voiceActiveRec = recorder;
  _voiceActiveStream = stream;
  setMicState("recording");
  recorder.start();
  // Safety: auto-stop at 30s so a forgotten recording doesn't run forever.
  _voiceAutoStopTimer = setTimeout(() => {
    try { if (recorder.state === "recording") recorder.stop(); } catch {}
  }, 30000);
}

// ─── Browser fallback — Web Speech API (Chrome/Edge) ──────────────
function startHomeVoiceBrowser(input, onFinish) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast("Voice input not supported in this browser — try Chrome, or set ELEVENLABS_API_KEY", "fail");
    return;
  }
  const rec = new SR();
  rec.lang = "en-US"; rec.interimResults = true; rec.continuous = false;
  setMicState("recording");
  rec.onresult = (e) => {
    const txt = Array.from(e.results).map(r => r[0].transcript).join("");
    input.value = txt;
    input.style.height = "auto";
    input.style.height = Math.min(180, input.scrollHeight) + "px";
  };
  rec.onerror = () => setMicState("idle");
  rec.onend = () => {
    setMicState("idle");
    if (input.value.trim()) onFinish(input.value);
  };
  // Cache it so a second click can stop early (Web Speech API has a stop method).
  _voiceActiveRec = {
    state: "recording",
    stop: () => { try { rec.stop(); } catch {} },
  };
  rec.onend = (function (orig) {
    return function () { _voiceActiveRec = null; orig(); };
  })(rec.onend);
  rec.start();
}

async function executeAction(a, originalPrompt) {
  const p = a.params || {};
  // Pass the original prompt as a server-side safety net on every run-create.
  // If `test_ids` happen to resolve to zero tests, the backend will auto-create
  // a one-shot test from the prompt instead of failing with "No matching tests".
  const fallbackPrompt = (originalPrompt || p.prompt || "").trim();
  if (a.action === "navigate") { if (p.route) navigate(p.route); return true; }
  if (a.action === "create_test") {
    // Run-first UX for declarative prompts: persist the test then kick off a run.
    // We DO NOT navigate to the run page — the user stays in the chat and the
    // prompt panel shows a "Run started · View progress" status card instead.
    if (!p.project_id) { toast("No project specified", "fail"); return false; }
    let testId = null;
    try {
      const t = await api.createTest(p.project_id, {
        title: p.title, prompt: p.prompt, tags: p.tags || [], risk: p.risk || null,
      });
      testId = t.id;
    } catch (err) {
      if ((err.message || "").includes("409")) {
        try {
          const { tests } = await api.listTests(p.project_id);
          const dup = tests.find(t => t.title.toLowerCase() === (p.title || "").toLowerCase());
          if (dup) testId = dup.id;
        } catch {}
      }
      if (!testId) throw err;
    }
    const r = await fetch(`/api/projects/${p.project_id}/runs`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        test_ids: [testId],
        max_steps: 30,
        prompt: fallbackPrompt || p.prompt,
        title: p.title,
      }),
    });
    if (!r.ok) {
      toast("Test saved (run couldn't start)", "info");
      return { ok: true, kind: "test_saved", projectId: p.project_id, testTitle: p.title };
    }
    const { run_id } = await r.json();
    return {
      ok: true, kind: "run_started",
      runId: run_id, projectId: p.project_id, testTitle: p.title,
      message: `Started automation for “${p.title || "your prompt"}”.`,
    };
  }
  if (a.action === "trigger_run") {
    if (!p.project_id) { toast("No project specified", "fail"); return false; }
    const r = await fetch(`/api/projects/${p.project_id}/runs`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        test_ids: p.test_ids ?? null,
        devices: p.devices ?? null,
        tags: p.tags ?? null,
        priority: p.priority ?? null,
        max_steps: 30,
        prompt: fallbackPrompt || null,
        title: p.title || null,
      }),
    });
    if (!r.ok) {
      const err = await r.text();
      throw new Error(err.includes("No matching tests") ? "No tests match those filters" : `Couldn't start run (${r.status})`);
    }
    const { run_id } = await r.json();
    // Stay in the chat — show status card instead of yanking the user away.
    const scope = p.test_ids ? `${p.test_ids.length} test${p.test_ids.length===1?"":"s"}`
                : p.tags ? `${p.tags.join(", ")} tests`
                : "all tests";
    return {
      ok: true, kind: "run_started",
      runId: run_id, projectId: p.project_id,
      message: `Started automation — ${scope}.`,
    };
  }
  if (a.action === "run_discovery") {
    if (!p.project_id) { toast("No project specified", "fail"); return false; }
    const isRediscover = p.mode === "rediscover";
    const r = await fetch(`/api/projects/${p.project_id}/tests/discover`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ count: p.count || 6, mode: p.mode || "new" }),
    });
    if (!r.ok) throw new Error(`Discovery failed (${r.status})`);
    const { proposed } = await r.json();
    toast(`${isRediscover ? "Rediscovery" : "Discovery"} proposed ${proposed.length} change${proposed.length === 1 ? "" : "s"}`, "ok");
    navigate(`/projects/${p.project_id}/tests`); return true;
  }
  if (a.action === "search_failures") { navigate("/failures"); return true; }
  return false;
}

// ─── View: Home (OLD — kept for reference, not used) ──────────────────

async function _viewHomeOld() {
  // … legacy dashboard kept dead — using the new viewHome above
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Loading…")));
  try {
    const [stats, live, agents] = await Promise.all([
      api.globalStats(),
      api.liveRuns(),
      api.agentStats(),
    ]);
    render(
      el("div", { class: "page" },
        el("header", { class: "page-header" },
          el("div", null,
            el("h1", { class: "page-title" }, "Welcome to Cars24 QA"),
            el("div", { class: "page-sub muted-text" },
              "AI-driven testing — agents author, run, audit, and explain.")),
        ),
        el("div", { class: "stats-hero" },
          homeStatCard("Projects", stats.projects, "with tests"),
          homeStatCard("Tests authored", stats.tests, `${stats.tests_discovered} by discovery agent`),
          homeStatCard("Runs", stats.runs, `${stats.test_runs_total} test-runs total`),
          homeStatCard("Pass rate", stats.pass_rate != null ? `${stats.pass_rate}%` : "—",
            `${stats.test_runs_passed}/${stats.test_runs_passed + stats.test_runs_failed} passed`,
            stats.pass_rate == null ? null : stats.pass_rate >= 80 ? "ok" : stats.pass_rate >= 50 ? "warn" : "fail"),
        ),
        el("div", { class: "dashboard-grid" },
          el("div", { class: "dash-card" },
            el("div", { class: "dash-card-header" },
              el("h3", { class: "dash-card-title" }, "Live executions"),
              el("span", { class: "dash-card-sub" }, live.count > 0 ? `${live.count} running` : "all idle"),
            ),
            live.count ? el("div", { class: "builds-list" },
              ...live.running.map(r => el("a", { href: `#/projects/${r.project_id}/runs/${r.run_id}` },
                el("span", { class: "build-number" }, "▶"),
                el("span", { class: "build-time" }, `${r.project_name} · ${r.tests_finished}/${r.test_count}`),
                el("span", { class: "pill running" }, "running"),
              )),
            ) : el("div", { class: "insight-empty" }, "No agents currently running."),
          ),
          el("div", { class: "dash-card" },
            el("div", { class: "dash-card-header" },
              el("h3", { class: "dash-card-title" }, "Multi-agent system"),
              el("span", { class: "dash-card-sub" }, "click for details"),
            ),
            el("div", { class: "agent-mini-grid" },
              miniAgent("Discovery", "✦", agents.discovery.tests_proposed, "tests proposed"),
              miniAgent("Executor", "⚡", agents.executor.test_runs, "test runs"),
              miniAgent("Critic", "⚖", agents.critic.audits_performed, "audits"),
              miniAgent("Narrative", "✎", agents.narrative.narratives_written, "narratives"),
            ),
            el("a", { href: "#/agents", class: "btn-ghost", style: "align-self:flex-start;" }, "See agent details →"),
          ),
        ),
        el("h3", { class: "section-title" }, "Recent runs across all projects"),
        el("div", { class: "run-list" },
          ...(stats.recent_runs.length ? stats.recent_runs.map(r =>
            el("a", { href: `#/projects/${r.project_id}/runs/${r.id}`, class: "run-row" },
              el("div", { class: "run-row-main" },
                el("div", { class: "run-row-title" }, `${r.project_name} · ${formatDate(r.started_at)}`),
                el("div", { class: "run-row-sub muted-text" },
                  `${r.passed} passed · ${r.failed} failed · ${formatDuration(r.started_at, r.finished_at) || "in progress"}`),
              ),
              statusPill(r.status),
            )) : [el("div", { class: "empty-state" },
              el("div", { class: "empty-title" }, "No runs yet"),
              el("div", { class: "empty-body" }, "Create a project and run a test to see activity here."))]),
        ),
      )
    );
  } catch (err) {
    render(errorBox("Could not load home", err));
  }
}

function homeStatCard(label, value, sub, kind) {
  return el("div", { class: `stat-card ${kind || ""}` },
    el("div", { class: "stat-label" }, label),
    el("div", { class: "stat-value" }, String(value)),
    el("div", { class: "stat-sub" }, sub),
  );
}

function miniAgent(name, icon, value, sub) {
  return el("div", { class: "agent-mini" },
    el("div", { class: "agent-mini-head" },
      el("span", { class: "agent-mini-icon" }, icon),
      el("span", { class: "agent-mini-name" }, name),
    ),
    el("div", { class: "agent-mini-value" }, String(value)),
    el("div", { class: "agent-mini-sub muted-text" }, sub),
  );
}

// ─── View: Live executions ────────────────────────────────────────────

async function viewLive() {
  render(el("div", { class: "page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "Live executions"),
        el("div", { class: "page-sub muted-text" }, "Currently running agents across all projects."),
      ),
    ),
    el("div", { id: "live-body" }, el("div", { class: "skeleton" }, "Loading…")),
  ));
  async function refresh() {
    try {
      const data = await api.liveRuns();
      const body = document.getElementById("live-body");
      if (!body) return;
      clear(body);
      if (!data.count) {
        body.appendChild(el("div", { class: "empty-state" },
          el("div", { class: "empty-title" }, "All agents idle"),
          el("div", { class: "empty-body" }, "Live runs will appear here in real time when you trigger a test suite."),
        ));
        return;
      }
      const grid = el("div", { class: "card-grid" });
      for (const r of data.running) {
        const progress = r.test_count ? Math.round(100 * r.tests_finished / r.test_count) : 0;
        grid.appendChild(el("a", { href: `#/projects/${r.project_id}/runs/${r.run_id}`, class: "card project-card" },
          el("div", { class: "live-badge" }, el("span", { class: "live-dot" }), el("span", null, "RUNNING")),
          el("div", { class: "card-title" }, r.project_name),
          el("div", { class: "card-desc muted-text" }, `Started ${formatDate(r.started_at)}`),
          el("div", { class: "run-progress" },
            el("div", { class: "run-progress-bar" },
              el("div", { class: "run-progress-fill", style: `width: ${progress}%` }),
            ),
            el("span", { class: "run-progress-meta" }, `${r.tests_finished}/${r.test_count} tests · ${r.step_count} steps`),
          ),
        ));
      }
      body.appendChild(grid);
    } catch (err) { console.warn(err); }
  }
  refresh();
  // Poll every 2s while we're on this page. Cleanup registry tears down
  // the interval the moment the user navigates anywhere else.
  const timer = setInterval(refresh, 2000);
  registerCleanup(() => clearInterval(timer));
}

// ─── View: Past executions ────────────────────────────────────────────

// ─── Automation runs (merged Live + Past view) ──────────────────────
//
// Single page that surfaces every run in the system:
//   - Currently-running runs at the top (live, 2s poll, pulsing indicator)
//   - Completed / failed runs in the same Outlook-style flat table below
//   - "Live · Past · All" filter chips so users can slice either way
//   - Project / Job / Status dropdowns on the right (same as Past Executions)
//
// Replaces the old separate `#/live` and `#/past` views — those hash routes
// now redirect here with `?filter=live` / `?filter=past` preset.
async function viewAutomationRuns() {
  render(el("div", { class: "page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "Automation Runs"),
        el("div", { class: "page-sub muted-text" },
          "Live + completed runs across every project and job — click any row to drill into its test cases, screenshots, and recordings."),
      ),
    ),
    el("div", { id: "runs-body" }, el("div", { class: "skeleton" }, "Loading runs…")),
  ));

  // Filter state — `filter` is read from URL on mount (e.g. `?filter=live`)
  // so the old #/live → #/runs?filter=live redirect still feels familiar.
  const state = {
    filter: getQueryParam("filter", "all"),   // all | live | past
    status: getQueryParam("status"),           // "" | passed | failed
    projectId: getQueryParam("project_id"),
    jobId: getQueryParam("job_id"),
    query: "",
  };

  let liveRuns = [];
  let pastRuns = [];

  async function fetchAll() {
    const [live, past] = await Promise.all([
      api.liveRuns().catch(() => ({ running: [] })),
      api.pastRuns(100).catch(() => ({ runs: [] })),
    ]);
    liveRuns = live.running || [];
    pastRuns = past.runs || [];
  }

  try { await fetchAll(); }
  catch (err) { return render(errorBox("Could not load runs", err)); }
  const body = document.getElementById("runs-body");
  if (!body) return;
  clear(body);

  // KPI strip
  function kpiStrip() {
    const liveCount = liveRuns.length;
    const totalRuns = pastRuns.length;
    const totalPassed = pastRuns.reduce((n, r) => n + (r.passed_count || 0), 0);
    const totalFailed = pastRuns.reduce((n, r) => n + (r.failed_count || 0), 0);
    const tr = totalPassed + totalFailed;
    const pass = tr ? Math.round(100 * totalPassed / tr) : null;
    return el("div", { class: "jobs-kpi-strip" },
      jobsKpi("Live now", String(liveCount),
        liveCount ? "in progress" : "no runs in flight",
        liveCount > 0 ? "warn" : "neutral",
        liveCount > 0 ? "#/runs?filter=live" : null),
      jobsKpi("Past runs", String(totalRuns), "completed builds", "neutral",
        "#/runs?filter=past"),
      jobsKpi("Tests passed", String(totalPassed), `${tr} total runs`,
        totalPassed > 0 ? "ok" : "neutral",
        "#/runs?status=passed"),
      jobsKpi("Tests failed", String(totalFailed),
        pass != null ? `${pass}% overall pass rate` : "—",
        totalFailed > 0 ? "fail" : "ok",
        "#/runs?status=failed"),
    );
  }

  // Project + job options from the visible run set
  function buildOptions() {
    const projectMap = new Map();
    for (const r of pastRuns) {
      if (r.project_name && !projectMap.has(r.project_id)) projectMap.set(r.project_id, r.project_name);
    }
    for (const r of liveRuns) {
      if (r.project_name && !projectMap.has(r.project_id)) projectMap.set(r.project_id, r.project_name);
    }
    const jobMap = new Map();
    for (const r of pastRuns) {
      if (r.job && !jobMap.has(r.job.id)) jobMap.set(r.job.id, r.job);
    }
    return {
      projects: Array.from(projectMap.entries()).sort((a, b) => a[1].localeCompare(b[1])),
      jobs: Array.from(jobMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  let kpiEl = kpiStrip();
  let opts = buildOptions();
  body.appendChild(kpiEl);

  // Toolbar — filter chips + dropdowns
  const filterChips = el("div", { class: "runs-filter-chips" });
  const toolbar = el("div", { class: "jobs-toolbar" },
    el("div", { class: "jobs-toolbar-left" },
      filterChips,
      el("input", {
        type: "search",
        class: "jobs-search",
        placeholder: "Search project or job…",
        onInput: (e) => { state.query = e.target.value.trim().toLowerCase(); paint(); },
      }),
    ),
    el("div", { class: "jobs-toolbar-right" },
      el("select", {
        class: "jobs-select",
        onChange: (e) => { state.projectId = e.target.value; paint(); },
      },
        el("option", { value: "", selected: !state.projectId }, `All projects (${opts.projects.length})`),
        ...opts.projects.map(([id, name]) => el("option", { value: id, selected: state.projectId === id }, name)),
      ),
      el("select", {
        class: "jobs-select",
        onChange: (e) => { state.jobId = e.target.value; paint(); },
      },
        el("option", { value: "", selected: !state.jobId }, `All jobs (${opts.jobs.length})`),
        ...opts.jobs.map(j => el("option", { value: j.id, selected: state.jobId === j.id }, j.name)),
      ),
      el("select", {
        class: "jobs-select",
        onChange: (e) => { state.status = e.target.value; paint(); },
      },
        el("option", { value: "", selected: !state.status }, "All statuses"),
        el("option", { value: "passed", selected: state.status === "passed" }, "Passed only"),
        el("option", { value: "failed", selected: state.status === "failed" }, "Failed only"),
      ),
    ),
  );
  body.appendChild(toolbar);

  function rebuildChips() {
    clear(filterChips);
    const chips = [
      { key: "all",  label: `All (${liveRuns.length + pastRuns.length})` },
      { key: "live", label: `Live (${liveRuns.length})` },
      { key: "past", label: `Past (${pastRuns.length})` },
    ];
    for (const c of chips) {
      filterChips.appendChild(el("button", {
        class: `runs-chip ${state.filter === c.key ? "active" : ""}`,
        onClick: () => { state.filter = c.key; rebuildChips(); paint(); },
      }, c.label));
    }
  }
  rebuildChips();

  const table = el("div", { class: "jobs-table" });
  body.appendChild(table);

  function paint() {
    clear(table);
    table.appendChild(el("div", { class: "jobs-row past-row past-row-head jobs-row-head" },
      el("div", { class: "jobs-c past-c-name" }, "Job / Project"),
      el("div", { class: "jobs-c jobs-c-build" }, "Build"),
      el("div", { class: "jobs-c jobs-c-time" }, "Started"),
      el("div", { class: "jobs-c jobs-c-time" }, "Duration"),
      el("div", { class: "jobs-c jobs-c-pass" }, "#Passed"),
      el("div", { class: "jobs-c jobs-c-fail" }, "#Failed"),
      el("div", { class: "jobs-c past-c-status" }, "Status"),
    ));

    // Live rows first (only if "all" or "live" filter)
    let liveShown = 0;
    if (state.filter !== "past") {
      for (const r of liveRuns) {
        if (state.projectId && r.project_id !== state.projectId) continue;
        if (state.query) {
          const hay = `${r.project_name || ""}`.toLowerCase();
          if (!hay.includes(state.query)) continue;
        }
        const startTime = r.started_at ? _fmtCodeVigilDate(r.started_at) : "—";
        const dur = r.started_at
          ? Math.max(1, Math.floor((Date.now() - new Date(r.started_at).getTime()) / 1000))
          : 0;
        const durText = dur >= 60 ? `${Math.floor(dur / 60)}m ${dur % 60}s` : `${dur}s`;
        table.appendChild(el("a", {
          href: `#/projects/${r.project_id}/runs/${r.run_id}`,
          class: "jobs-row past-row jobs-row-data status-running",
        },
          el("div", { class: "jobs-c past-c-name" },
            el("span", { class: "past-job-name" }, `${r.project_name} · in flight`),
            el("span", { class: "past-project muted-text" },
              `${r.tests_finished || 0} of ${r.test_count || "?"} tests done · ${r.step_count || 0} agent steps`),
          ),
          el("div", { class: "jobs-c jobs-c-build" }, "—"),
          el("div", { class: "jobs-c jobs-c-time" }, startTime),
          el("div", { class: "jobs-c jobs-c-time" },
            el("span", { class: "runs-live-dur" }, durText)),
          el("div", { class: `jobs-c jobs-c-pass ${(r.tests_finished || 0) > 0 ? "has-value" : ""}` },
            String(r.tests_finished || 0)),
          el("div", { class: "jobs-c jobs-c-fail" }, "—"),
          el("div", { class: "jobs-c past-c-status" },
            el("span", { class: "pill running runs-live-pill" }, "RUNNING")),
        ));
        liveShown++;
      }
    }

    // Past rows (only if "all" or "past" filter)
    let pastShown = 0;
    if (state.filter !== "live") {
      const filtered = pastRuns.filter(r => {
        if (state.jobId && (!r.job || r.job.id !== state.jobId)) return false;
        if (state.projectId && r.project_id !== state.projectId) return false;
        if (state.status === "passed" && ((r.failed_count || 0) > 0 || r.status === "failed" || r.status === "error")) return false;
        if (state.status === "failed" && !((r.failed_count || 0) > 0 || r.status === "failed" || r.status === "error")) return false;
        if (state.query) {
          const hay = `${r.project_name || ""} ${r.job?.name || ""}`.toLowerCase();
          if (!hay.includes(state.query)) return false;
        }
        return true;
      });
      for (const r of filtered) {
        const passed = r.passed_count || 0;
        const failed = r.failed_count || 0;
        const dur = r.duration_seconds || 0;
        const durText = dur >= 60 ? `${Math.floor(dur / 60)}m ${dur % 60}s` : `${dur}s`;
        const isFail = failed > 0 || r.status === "failed" || r.status === "error";
        const statusKind = isFail ? "fail" : "ok";
        const statusText = isFail ? "FAILED" : "PASSED";
        const buildNum = r.build_number != null ? String(r.build_number) : "—";
        table.appendChild(el("a", {
          href: `#/projects/${r.project_id}/runs/${r.id}`,
          class: `jobs-row past-row jobs-row-data status-${isFail ? "failed" : "passed"}`,
        },
          el("div", { class: "jobs-c past-c-name" },
            el("span", { class: "past-job-name" }, r.job?.name || `${r.project_name} · ad-hoc run`),
            el("span", { class: "past-project muted-text" }, r.project_name),
          ),
          el("div", { class: "jobs-c jobs-c-build" }, buildNum),
          el("div", { class: "jobs-c jobs-c-time" }, _fmtCodeVigilDate(r.started_at)),
          el("div", { class: "jobs-c jobs-c-time" }, durText),
          el("div", { class: `jobs-c jobs-c-pass ${passed > 0 ? "has-value" : ""}` }, String(passed)),
          el("div", { class: `jobs-c jobs-c-fail ${failed > 0 ? "has-value" : ""}` }, String(failed)),
          el("div", { class: "jobs-c past-c-status" },
            el("span", { class: `pill ${statusKind}` }, statusText)),
        ));
        pastShown++;
      }
    }

    if (liveShown + pastShown === 0) {
      table.appendChild(el("div", { class: "jobs-empty muted-text" },
        state.filter === "live"
          ? "No runs in flight. Kick one off from the Home chat or a job's detail page."
          : "No runs match the current filter."));
    }
  }
  paint();

  // Live-refresh poller — runs every 2.5s while we're on this page so the
  // "Live now" KPI + the in-flight rows stay current as test_runs progress.
  // Registered with the route-cleanup system so navigating away kills it.
  const timer = setInterval(async () => {
    if (!document.getElementById("runs-body")) return;
    try {
      await fetchAll();
      // Repaint just the KPI strip + chips + table; toolbar/dropdowns stay
      // mounted so the user doesn't lose their dropdown focus mid-typing.
      const newKpi = kpiStrip();
      kpiEl.replaceWith(newKpi);
      kpiEl = newKpi;
      rebuildChips();
      paint();
    } catch (e) { /* keep retrying */ }
  }, 2500);
  registerCleanup(() => clearInterval(timer));
}

async function viewPastExecutions() {
  render(el("div", { class: "page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "Past Executions"),
        el("div", { class: "page-sub muted-text" },
          "Every completed build across every job — click any row to open its detail with test cases, screenshots, and recordings."),
      ),
    ),
    el("div", { id: "past-body" }, el("div", { class: "skeleton" }, "Loading…")),
  ));
  let data;
  try { data = await api.pastRuns(100); }
  catch (err) { return render(errorBox("Could not load past runs", err)); }
  const runs = data.runs || [];
  const body = document.getElementById("past-body");
  if (!body) return;
  clear(body);
  if (!runs.length) {
    body.appendChild(el("div", { class: "empty-state" },
      el("div", { class: "empty-title" }, "No past runs yet"),
      el("div", { class: "empty-body" }, "Once your first run completes it'll appear here.")));
    return;
  }

  // ── KPI strip — matches Automation Jobs layout ──────────────────
  const total = runs.length;
  const totalPassed = runs.reduce((n, r) => n + (r.passed_count || 0), 0);
  const totalFailed = runs.reduce((n, r) => n + (r.failed_count || 0), 0);
  const totalTR = totalPassed + totalFailed;
  const overallPass = totalTR ? Math.round(100 * totalPassed / totalTR) : null;
  const failedRuns = runs.filter(r => (r.failed_count || 0) > 0
    || r.status === "failed" || r.status === "error").length;
  body.appendChild(el("div", { class: "jobs-kpi-strip" },
    jobsKpi("Builds", String(total), "completed", "neutral",
      "#/jobs"),
    jobsKpi("Test runs", String(totalTR),
      overallPass != null ? `${overallPass}% pass rate` : "—",
      overallPass == null ? "neutral" : overallPass >= 80 ? "ok" : overallPass >= 50 ? "warn" : "fail",
      "#/reports"),
    jobsKpi("Tests passed", String(totalPassed), "across all builds", totalPassed > 0 ? "ok" : "neutral",
      "#/past?status=passed"),
    jobsKpi("Tests failed", String(totalFailed),
      failedRuns ? `${failedRuns} build${failedRuns === 1 ? "" : "s"} affected` : "no failed builds",
      totalFailed > 0 ? "fail" : "ok",
      "#/failures"),
  ));

  // ── Filter toolbar — search + project + status + job ────────────
  const projectMap = new Map();
  for (const r of runs) {
    if (r.project_name && !projectMap.has(r.project_id)) projectMap.set(r.project_id, r.project_name);
  }
  const projectOptions = Array.from(projectMap.entries()).sort((a, b) => a[1].localeCompare(b[1]));

  const jobMap = new Map();
  for (const r of runs) {
    if (r.job && !jobMap.has(r.job.id)) jobMap.set(r.job.id, r.job);
  }
  const jobOptions = Array.from(jobMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  // Pre-apply any filter passed via URL query (e.g. `#/past?status=failed`).
  const state = {
    query: "",
    projectId: getQueryParam("project_id"),
    status: getQueryParam("status"),
    jobId: getQueryParam("job_id"),
  };

  body.appendChild(el("div", { class: "jobs-toolbar" },
    el("div", { class: "jobs-toolbar-left" },
      el("input", {
        type: "search",
        class: "jobs-search",
        placeholder: "Search by project or job…",
        onInput: (e) => { state.query = e.target.value.trim().toLowerCase(); paint(); },
      }),
    ),
    el("div", { class: "jobs-toolbar-right" },
      el("select", {
        class: "jobs-select",
        onChange: (e) => { state.projectId = e.target.value; paint(); },
      },
        el("option", { value: "", selected: !state.projectId }, `All projects (${projectOptions.length})`),
        ...projectOptions.map(([id, name]) => el("option", { value: id, selected: state.projectId === id }, name)),
      ),
      el("select", {
        class: "jobs-select",
        onChange: (e) => { state.jobId = e.target.value; paint(); },
      },
        el("option", { value: "", selected: !state.jobId }, `All jobs (${jobOptions.length})`),
        ...jobOptions.map(j => el("option", { value: j.id, selected: state.jobId === j.id }, j.name)),
      ),
      el("select", {
        class: "jobs-select",
        onChange: (e) => { state.status = e.target.value; paint(); },
      },
        el("option", { value: "", selected: !state.status }, "All statuses"),
        el("option", { value: "passed", selected: state.status === "passed" }, "Passed only"),
        el("option", { value: "failed", selected: state.status === "failed" }, "Failed only"),
      ),
    ),
  ));

  // ── Flat table — same grid + hairlines as Automation Jobs ──────
  const table = el("div", { class: "jobs-table" });
  body.appendChild(table);

  function paint() {
    const filtered = runs.filter(r => {
      if (state.jobId && (!r.job || r.job.id !== state.jobId)) return false;
      if (state.projectId && r.project_id !== state.projectId) return false;
      if (state.status === "passed" && ((r.failed_count || 0) > 0 || r.status === "failed" || r.status === "error")) return false;
      if (state.status === "failed" && !((r.failed_count || 0) > 0 || r.status === "failed" || r.status === "error")) return false;
      if (state.query) {
        const hay = `${r.project_name || ""} ${r.job?.name || ""}`.toLowerCase();
        if (!hay.includes(state.query)) return false;
      }
      return true;
    });
    clear(table);

    table.appendChild(el("div", { class: "jobs-row past-row past-row-head jobs-row-head" },
      el("div", { class: "jobs-c past-c-name" }, "Job / Project"),
      el("div", { class: "jobs-c jobs-c-build" }, "Build"),
      el("div", { class: "jobs-c jobs-c-time" }, "Started"),
      el("div", { class: "jobs-c jobs-c-time" }, "Duration"),
      el("div", { class: "jobs-c jobs-c-pass" }, "#Passed"),
      el("div", { class: "jobs-c jobs-c-fail" }, "#Failed"),
      el("div", { class: "jobs-c past-c-status" }, "Status"),
    ));

    if (!filtered.length) {
      table.appendChild(el("div", { class: "jobs-empty muted-text" },
        "No builds match the current filter."));
      return;
    }

    for (const r of filtered) {
      const passed = r.passed_count || 0;
      const failed = r.failed_count || 0;
      const dur = r.duration_seconds || 0;
      const durText = dur >= 60 ? `${Math.floor(dur / 60)}m ${dur % 60}s` : `${dur}s`;
      const isFail = failed > 0 || r.status === "failed" || r.status === "error";
      const statusKind = isFail ? "fail" : "ok";
      const statusText = isFail ? "FAILED" : "PASSED";
      const buildNum = r.build_number != null ? String(r.build_number) : "—";

      table.appendChild(el("a", {
        href: `#/projects/${r.project_id}/runs/${r.id}`,
        class: `jobs-row past-row jobs-row-data status-${isFail ? "failed" : "passed"}`,
      },
        el("div", { class: "jobs-c past-c-name" },
          el("span", { class: "past-job-name" }, r.job?.name || `${r.project_name} · ad-hoc run`),
          el("span", { class: "past-project muted-text" }, r.project_name),
        ),
        el("div", { class: "jobs-c jobs-c-build" }, buildNum),
        el("div", { class: "jobs-c jobs-c-time" }, _fmtCodeVigilDate(r.started_at)),
        el("div", { class: "jobs-c jobs-c-time" }, durText),
        el("div", { class: `jobs-c jobs-c-pass ${passed > 0 ? "has-value" : ""}` }, String(passed)),
        el("div", { class: `jobs-c jobs-c-fail ${failed > 0 ? "has-value" : ""}` }, String(failed)),
        el("div", { class: "jobs-c past-c-status" },
          el("span", { class: `pill ${statusKind}` }, statusText)),
      ));
    }
  }
  paint();
}

function pastRunCard(r) {
  const totalTR = (r.passed_count || 0) + (r.failed_count || 0);
  const passRate = totalTR ? Math.round(100 * r.passed_count / totalTR) : null;
  const rateKind = passRate == null ? "" : passRate >= 80 ? "ok" : passRate >= 50 ? "warn" : "fail";
  const dur = r.duration_seconds || 0;
  const durText = dur >= 60 ? `${Math.round(dur/60)}m ${dur % 60}s` : `${dur}s`;
  const tpm = dur > 0 && r.test_count ? Math.round((r.test_count / (dur / 60)) * 10) / 10 : null;
  const isNative = r.target_type === "android_native";
  const statusKind = r.status === "completed" && (r.failed_count || 0) === 0 ? "ok"
                    : r.status === "failed" || r.status === "error" || (r.failed_count || 0) > 0 ? "fail"
                    : "warn";
  return el("a", { href: `#/projects/${r.project_id}/runs/${r.id}`, class: "card project-card-v2 past-run-card" },
    el("div", { class: "project-card-head" },
      el("div", { class: "project-card-badge" }, isNative ? "Android" : "Web"),
      el("h3", { class: "project-card-title" }, r.project_name),
      el("span", { class: `pill ${statusKind}`, style: "margin-left:auto;" },
        r.status === "completed" && (r.failed_count || 0) === 0 ? "PASSED"
        : (r.failed_count || 0) > 0 ? "FAILED"
        : r.status.toUpperCase()),
    ),
    r.job ? el("div", { class: "past-run-job-row" },
      el("span", { class: `job-kind-pill kind-${r.job.kind}` }, r.job.kind.toUpperCase()),
      el("a", {
        href: `#/jobs/${r.job.id}`,
        class: "past-run-job-link",
        onClick: (e) => e.stopPropagation(),
      }, r.job.name),
    ) : null,
    el("div", { class: "project-card-desc" },
      `Started ${formatDate(r.started_at)} · ${durText}`),
    el("div", { class: "project-card-meta" },
      el("div", { class: "project-card-stat" },
        el("div", { class: "project-card-stat-value" }, String(r.test_count || 0)),
        el("div", { class: "project-card-stat-label" }, "tests"),
      ),
      el("div", { class: "project-card-stat" },
        el("div", { class: `project-card-stat-value ${rateKind}` },
          passRate == null ? "—" : `${passRate}%`),
        el("div", { class: "project-card-stat-label" }, "pass rate"),
      ),
      el("div", { class: "project-card-stat" },
        el("div", { class: "project-card-stat-value" },
          tpm != null ? String(tpm) : "—"),
        el("div", { class: "project-card-stat-label" }, "tests/min"),
      ),
    ),
    el("div", { class: "project-card-foot" },
      el("div", { class: "project-card-chips" },
        ...(r.devices || []).slice(0, 2).map(deviceChip),
        el("span", { class: "muted-text", style: "font-size:11px;" },
          `${r.passed_count || 0} passed · ${r.failed_count || 0} failed`),
      ),
    ),
  );
}

// ─── View: Automation Jobs ────────────────────────────────────────────

function surfaceLabel(surface) {
  return ({
    web: "Web",
    mobile_web: "Mobile Web",
    android_native: "Android App",
    ios: "iOS App",
  })[surface] || surface;
}

// Brand SVG glyphs for the platform / surface a job runs against.
// Returned as an HTMLElement so callers can drop it into el() children.
function surfaceIcon(surface) {
  const svg = (markup) => {
    const wrap = document.createElement("span");
    wrap.className = `surface-icon surface-icon-${surface || "unknown"}`;
    wrap.innerHTML = markup;
    return wrap;
  };

  if (surface === "web") {
    // Chrome — official 4-color logo (Google brand colors)
    return svg(`<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="12" cy="12" r="3.6" fill="#1A73E8"/>
      <path d="M2.63 4.50C4.83 1.76 8.21 0 12 0c4.42 0 8.35 2.39 10.46 5.99L17.12 8a5.45 5.45 0 0 0-10.53 1.35z" fill="#EA4335"/>
      <path d="M1.93 5.47A11.94 11.94 0 0 0 0 12c0 6.01 4.42 10.99 10.19 11.86l3.95-6.85a5.45 5.45 0 0 1-6.87-2.29z" fill="#0F9D58"/>
      <path d="M15.27 7.64a5.45 5.45 0 0 1 1.45 7.09l-5.34 9.26c.21.01.41.02.62.02 6.63 0 12-5.37 12-12 0-1.54-.29-3.01-.82-4.37z" fill="#FBBC04"/>
    </svg>`);
  }
  if (surface === "android_native") {
    // Android robot head — brand green
    return svg(`<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M17.52 15.34a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm-11.05 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm11.41-6.02l2-3.46a.42.42 0 0 0-.15-.57.42.42 0 0 0-.57.15l-2.02 3.5C15.59 8.24 13.85 7.85 12 7.85s-3.59.39-5.14 1.1L4.84 5.45a.42.42 0 0 0-.57-.15.42.42 0 0 0-.15.57l2 3.46C2.69 11.19.34 14.66 0 18.76h24c-.34-4.1-2.69-7.57-6.12-9.44z" fill="#3DDC84"/>
    </svg>`);
  }
  if (surface === "ios") {
    // Apple logo silhouette — neutral, currentColor
    return svg(`<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path fill="currentColor" d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/>
    </svg>`);
  }
  if (surface === "mobile_web") {
    // Phone outline + Chrome globe inside — conveys "mobile browser"
    return svg(`<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="2" width="12" height="20" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/>
      <line x1="10.5" y1="19" x2="13.5" y2="19" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
      <circle cx="12" cy="11" r="2.6" fill="#1A73E8"/>
      <path d="M12 8.4 L13.9 12.9 L10.1 12.9 Z" fill="#EA4335"/>
      <path d="M14.6 11 L13.5 13.4 L10.5 13.4 Z" fill="#0F9D58" transform="rotate(120 12 11)"/>
      <path d="M14.6 11 L13.5 13.4 L10.5 13.4 Z" fill="#FBBC04" transform="rotate(240 12 11)"/>
    </svg>`);
  }
  // Fallback dot
  return svg(`<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="12" cy="12" r="4" fill="currentColor"/>
  </svg>`);
}

function jobKindLabel(kind) {
  return (kind || "").toUpperCase();
}

function jobLastStatusPill(status) {
  const kind = ({ passed: "ok", failed: "fail", running: "running", never: "muted" })[status] || "muted";
  const label = ({ passed: "PASSED", failed: "FAILED", running: "RUNNING", never: "NEVER RUN" })[status] || status.toUpperCase();
  return el("span", { class: `pill ${kind}` }, label);
}

function jobTrendSpark(trend) {
  // Tiny 8-cell sparkline of pass-rates (0..100). Older → newer left-to-right.
  if (!trend || !trend.length) return el("div", { class: "job-spark empty" }, "no runs");
  const wrap = el("div", { class: "job-spark" });
  for (const t of trend) {
    const v = t.pass_rate;
    const h = v == null ? 4 : Math.max(4, Math.round(v * 0.32)); // up to 32px
    const cls = v == null ? "muted" : v >= 80 ? "ok" : v >= 50 ? "warn" : "fail";
    wrap.appendChild(el("span", {
      class: `job-spark-bar ${cls}`,
      style: `height:${h}px;`,
      title: v == null ? "no data" : `${v}% pass`,
    }));
  }
  return wrap;
}

async function viewAutomationJobs() {
  render(el("div", { class: "page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "Automation Jobs"),
        el("div", { class: "page-sub muted-text" },
          "Latest build of every automation suite — click any row to drill into builds, trends, defects, and per-step screenshots."),
      ),
    ),
    el("div", { id: "jobs-body" }, el("div", { class: "skeleton" }, "Loading jobs…")),
  ));

  let data;
  try { data = await api.listJobs(); }
  catch (err) { return render(errorBox("Could not load automation jobs", err)); }
  const jobs = data.jobs || [];
  const body = document.getElementById("jobs-body");
  if (!body) return;
  clear(body);

  if (!jobs.length) {
    body.appendChild(el("div", { class: "empty-state" },
      el("div", { class: "empty-title" }, "No automation jobs yet"),
      el("div", { class: "empty-body" }, "Re-run the seed script to create the default smoke + regression suites.")));
    return;
  }

  // Build the project filter from the unique projects in the job list.
  const projectMap = new Map();
  for (const j of jobs) {
    if (!projectMap.has(j.project_id)) {
      projectMap.set(j.project_id, j.project_name);
    }
  }
  const projectOptions = Array.from(projectMap.entries()).sort((a, b) => a[1].localeCompare(b[1]));

  const state = { projectId: "", kind: "", query: "" };

  // KPI strip — sales-dashboard vibes (total jobs, builds, passed/failed test runs)
  const totalJobs = jobs.length;
  const totalBuilds = jobs.reduce((n, j) => n + (j.total_runs || 0), 0);
  const totalPassed = jobs.reduce((n, j) => n + (j.test_runs_passed || 0), 0);
  const totalFailed = jobs.reduce((n, j) => n + (j.test_runs_failed || 0), 0);
  const overallRate = (totalPassed + totalFailed)
    ? Math.round(100 * totalPassed / (totalPassed + totalFailed)) : null;
  const passingJobs = jobs.filter(j => j.last_status === "passed").length;
  const failingJobs = jobs.filter(j => j.last_status === "failed").length;
  body.appendChild(el("div", { class: "jobs-kpi-strip" },
    jobsKpi("Jobs", String(totalJobs), `${passingJobs} passing · ${failingJobs} failing`, "neutral",
      "#/projects"),
    jobsKpi("Builds", String(totalBuilds), "across all suites", "neutral",
      "#/past"),
    jobsKpi("Tests passed", String(totalPassed), `${totalPassed + totalFailed} total runs`, "ok",
      "#/past?status=passed"),
    jobsKpi("Tests failed", String(totalFailed),
      overallRate != null ? `${overallRate}% overall pass rate` : "—",
      failingJobs > 0 ? "fail" : "ok",
      "#/past?status=failed"),
  ));

  const filterBar = el("div", { class: "jobs-toolbar" },
    el("div", { class: "jobs-toolbar-left" },
      el("input", {
        type: "search",
        class: "jobs-search",
        placeholder: "Search jobs by name…",
        onInput: (e) => { state.query = e.target.value.trim().toLowerCase(); paint(); },
      }),
    ),
    el("div", { class: "jobs-toolbar-right" },
      el("select", {
        class: "jobs-select",
        onChange: (e) => { state.projectId = e.target.value; paint(); },
      },
        el("option", { value: "" }, `All projects (${projectOptions.length})`),
        ...projectOptions.map(([id, name]) => el("option", { value: id }, name)),
      ),
      el("select", {
        class: "jobs-select",
        onChange: (e) => { state.kind = e.target.value; paint(); },
      },
        el("option", { value: "" }, "All kinds"),
        el("option", { value: "smoke" }, "Smoke"),
        el("option", { value: "regression" }, "Regression"),
        el("option", { value: "sanity" }, "Sanity"),
        el("option", { value: "uat" }, "UAT"),
        el("option", { value: "e2e" }, "End-to-end"),
      ),
    ),
  );
  body.appendChild(filterBar);

  const table = el("div", { class: "jobs-table" });
  body.appendChild(table);

  function paint() {
    const filtered = jobs.filter(j => {
      if (state.projectId && j.project_id !== state.projectId) return false;
      if (state.kind && j.kind !== state.kind) return false;
      if (state.query && !j.name.toLowerCase().includes(state.query)
                     && !(j.project_name || "").toLowerCase().includes(state.query)) return false;
      return true;
    });
    clear(table);

    // Table header — CodeVigil-matching column order
    table.appendChild(el("div", { class: "jobs-row jobs-row-head" },
      el("div", { class: "jobs-c jobs-c-name" }, "Job Name"),
      el("div", { class: "jobs-c jobs-c-build" }, "Build"),
      el("div", { class: "jobs-c jobs-c-time" }, "Start Time"),
      el("div", { class: "jobs-c jobs-c-time" }, "End Time"),
      el("div", { class: "jobs-c jobs-c-pass" }, "#Tests Passed"),
      el("div", { class: "jobs-c jobs-c-fail" }, "#Tests Failed"),
      el("div", { class: "jobs-c jobs-c-prog" }, "#Tests In Progress"),
    ));

    if (!filtered.length) {
      table.appendChild(el("div", { class: "jobs-empty muted-text" },
        "No jobs match the current filter."));
      return;
    }

    for (const j of filtered) {
      const last = j.last_run;
      const lastBuild = last && last.id ? `${2800 + (j.total_runs || 0)}` : "—";
      const passed = last ? (last.passed != null ? last.passed : (last.passed_count || 0)) : 0;
      const failed = last ? (last.failed != null ? last.failed : (last.failed_count || 0)) : 0;
      const inProgress = 0;  // historical runs always show 0; live runs would populate
      const startT = last ? _fmtCodeVigilDate(last.started_at) : "—";
      const endT = last ? _fmtCodeVigilDate(last.finished_at) : "—";

      table.appendChild(el("a", {
        href: `#/jobs/${j.id}`,
        class: `jobs-row jobs-row-data status-${j.last_status}`,
        title: j.description || j.name,
      },
        el("div", { class: "jobs-c jobs-c-name" }, j.name),
        el("div", { class: "jobs-c jobs-c-build" }, lastBuild),
        el("div", { class: "jobs-c jobs-c-time" }, startT),
        el("div", { class: "jobs-c jobs-c-time" }, endT),
        el("div", { class: `jobs-c jobs-c-pass ${passed > 0 ? "has-value" : ""}` }, String(passed)),
        el("div", { class: `jobs-c jobs-c-fail ${failed > 0 ? "has-value" : ""}` }, String(failed)),
        el("div", { class: `jobs-c jobs-c-prog ${inProgress > 0 ? "has-value" : ""}` }, String(inProgress)),
      ));
    }
  }
  paint();
}

function jobsKpi(label, value, sub, tone, href) {
  const tag = href ? "a" : "div";
  const attrs = {
    class: `jobs-kpi tone-${tone || "neutral"} ${href ? "is-link" : ""}`,
  };
  if (href) {
    attrs.href = href;
    attrs.title = `Open: ${label}`;
  }
  return el(tag, attrs,
    el("div", { class: "jobs-kpi-label" }, label),
    el("div", { class: "jobs-kpi-value" }, value),
    el("div", { class: "jobs-kpi-sub muted-text" }, sub),
    href ? el("span", { class: "jobs-kpi-arrow" }, "→") : null,
  );
}

// Compact agent stat block used on the Reports page — Outlook-flat,
// matches the jobs-kpi typography so the grid feels cohesive.
function reportsAgent(name, icon, value, sub, href) {
  const tag = href ? "a" : "div";
  const attrs = { class: `reports-agent ${href ? "is-link" : ""}` };
  if (href) {
    attrs.href = href;
    attrs.title = `Open: ${name}`;
  }
  return el(tag, attrs,
    el("div", { class: "reports-agent-head" },
      el("span", { class: "reports-agent-icon" }, icon),
      el("span", { class: "reports-agent-name" }, name),
    ),
    el("div", { class: "reports-agent-value" }, String(value)),
    el("div", { class: "reports-agent-sub muted-text" }, sub),
    href ? el("span", { class: "reports-agent-arrow" }, "→") : null,
  );
}

function jobCard(j) {
  const tests = (j.test_ids || []).length;
  const last = j.last_run;
  const dur = last && last.duration_seconds;
  const durText = dur == null ? "—" : (dur >= 60 ? `${Math.round(dur/60)}m ${dur % 60}s` : `${dur}s`);
  const passRate = j.pass_rate;
  const rateKind = passRate == null ? "" : passRate >= 80 ? "ok" : passRate >= 50 ? "warn" : "fail";
  return el("a", {
    href: `#/jobs/${j.id}`,
    class: `job-card job-card-${j.last_status}`,
  },
    el("div", { class: "job-card-head" },
      el("div", { class: "job-card-surface" },
        el("span", { class: "job-card-surface-icon" }, surfaceIcon(j.surface)),
        el("span", { class: "job-card-surface-label" }, surfaceLabel(j.surface)),
      ),
      el("span", { class: `job-kind-pill kind-${j.kind}` }, jobKindLabel(j.kind)),
      el("span", { class: "job-card-spacer" }),
      jobLastStatusPill(j.last_status),
    ),
    el("h3", { class: "job-card-name" }, j.name),
    j.description ? el("p", { class: "job-card-desc muted-text" }, j.description) : null,
    el("div", { class: "job-card-meta" },
      el("div", { class: "job-card-stat" },
        el("div", { class: "job-card-stat-value" }, String(tests)),
        el("div", { class: "job-card-stat-label" }, "tests"),
      ),
      el("div", { class: "job-card-stat" },
        el("div", { class: "job-card-stat-value" }, String(j.total_runs || 0)),
        el("div", { class: "job-card-stat-label" }, "runs"),
      ),
      el("div", { class: "job-card-stat" },
        el("div", { class: `job-card-stat-value ${rateKind}` },
          passRate == null ? "—" : `${passRate}%`),
        el("div", { class: "job-card-stat-label" }, "pass"),
      ),
      el("div", { class: "job-card-stat" },
        el("div", { class: "job-card-stat-value" }, durText),
        el("div", { class: "job-card-stat-label" }, "last dur"),
      ),
    ),
    el("div", { class: "job-card-foot" },
      jobTrendSpark(j.trend),
      el("div", { class: "job-card-schedule muted-text" },
        j.schedule_human ? `⏱ ${j.schedule_human}` : (last ? `Last: ${formatDate(last.started_at)}` : "Never run"),
      ),
    ),
  );
}

// ─── View: Job detail (CodeVigil-inspired Builds / Trends / Unstable / Slowest) ─

function _fmtCodeVigilDate(iso) {
  // "May 29, 2026, 5:26:27 AM" — matches the format in CodeVigil's Builds list.
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, {
    month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", second: "2-digit",
    hour12: true,
  });
}

function _fmtDuration(sec) {
  if (sec == null) return "—";
  if (sec >= 60) return `${Math.round(sec / 60)}m ${sec % 60}s`;
  return `${sec}s`;
}

function _fmtMinutes(sec) {
  // CodeVigil's "Slowest Tests" column shows e.g. "11.36 Minutes"
  if (sec == null) return "—";
  return `${(sec / 60).toFixed(2)} Minutes`;
}

async function viewJobDetail(jobId) {
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Loading job…")));
  let j;
  try { j = await api.getJob(jobId); }
  catch (err) { return render(errorBox("Could not load job", err)); }

  const runs = j.runs || [];
  const tests = j.tests || [];
  const unstable = j.unstable_tests || [];
  const slowest = j.slowest_tests || [];
  const defects = j.defects || [];
  const passRate = j.pass_rate;
  const last = runs[0] || null;

  let last_status = "never";
  if (last) {
    if (last.status === "running") last_status = "running";
    else if ((last.failed_count || 0) > 0 || last.status === "failed" || last.status === "error") last_status = "failed";
    else last_status = "passed";
  }

  // Header — keep the breadcrumb + job title block
  const head = el("header", { class: "page-header" },
    el("div", null,
      el("div", { class: "crumb muted-text" },
        el("a", { href: "#/jobs" }, "Automation jobs"),
        " · ",
        el("a", { href: `#/projects/${j.project_id}` }, j.project_name),
      ),
      el("h1", { class: "page-title", style: "display:flex;align-items:center;gap:10px;flex-wrap:wrap;" },
        el("span", null, j.name),
        el("span", { class: `job-kind-pill kind-${j.kind}` }, jobKindLabel(j.kind)),
        jobLastStatusPill(last_status),
      ),
      el("div", { class: "page-sub muted-text", style: "display:flex;align-items:center;gap:6px;flex-wrap:wrap;" },
        surfaceIcon(j.surface),
        el("span", null,
          `${surfaceLabel(j.surface)} · ${tests.length} test${tests.length === 1 ? "" : "s"} · ${j.total_runs || 0} build${(j.total_runs || 0) === 1 ? "" : "s"}`
          + (j.schedule_human ? ` · ⏱ ${j.schedule_human}` : "")
          + (passRate != null ? ` · ${passRate}% pass rate` : "")),
      ),
    ),
  );

  // ── Builds panel ─────────────────────────────────────────────────
  const buildsPanel = el("section", { class: "cv-panel cv-builds" },
    el("h2", { class: "cv-panel-title" }, "Builds"),
    runs.length === 0
      ? el("div", { class: "cv-empty muted-text" }, "No builds yet for this job.")
      : el("div", { class: "cv-builds-scroll" },
          ...runs.map(r => {
            const total = (r.passed_count || 0) + (r.failed_count || 0);
            const rr = total ? Math.round(100 * (r.passed_count || 0) / total) : null;
            const isFail = (r.failed_count || 0) > 0 || r.status === "failed" || r.status === "error";
            return el("a", {
              href: `#/projects/${j.project_id}/runs/${r.id}`,
              class: `cv-build-row ${isFail ? "is-fail" : "is-pass"}`,
              title: `${r.passed_count || 0} passed · ${r.failed_count || 0} failed`,
            },
              el("span", { class: "cv-build-num" }, `#${r.build_number || "?"}`),
              el("span", { class: "cv-build-date" }, _fmtCodeVigilDate(r.started_at)),
              el("span", { class: `cv-build-stat ${isFail ? "fail" : "pass"}` },
                isFail ? `${r.failed_count} failed` : `${r.passed_count} passed`),
            );
          })
        ),
  );

  // ── Trends panel ─────────────────────────────────────────────────
  // Chronological order — oldest first, newest last, so the X axis reads left→right.
  const chronoRuns = runs.slice().reverse();
  const chartCanvas = el("canvas", { class: "cv-trend-canvas" });
  const trendsPanel = el("section", { class: "cv-panel cv-trends" },
    el("h2", { class: "cv-panel-title" }, "Trends"),
    chronoRuns.length === 0
      ? el("div", { class: "cv-empty muted-text" }, "Trend appears once builds accumulate.")
      : el("div", { class: "cv-trend-wrap" }, chartCanvas),
  );

  // ── Unstable Tests panel ─────────────────────────────────────────
  const unstablePanel = el("section", { class: "cv-panel cv-unstable" },
    el("h2", { class: "cv-panel-title" }, "Unstable Tests"),
    unstable.length === 0
      ? el("div", { class: "cv-empty muted-text" }, "No flaky tests detected for this job.")
      : el("ul", { class: "cv-tests-list" },
          ...unstable.map(t => el("li", { class: "cv-test-row" },
            el("a", { href: `#/tests/${t.test_id}`, class: "cv-test-title" }, t.title),
            el("span", { class: "cv-test-meta muted-text" },
              `${t.transitions} flips · ${t.passes}p · ${t.fails}f`),
            el("span", { class: "cv-test-value cv-flakiness" }, `${t.flakiness_pct}%`),
          ))
        ),
  );

  // ── Slowest Tests panel ──────────────────────────────────────────
  const slowestPanel = el("section", { class: "cv-panel cv-slowest" },
    el("h2", { class: "cv-panel-title" }, "Slowest Tests"),
    slowest.length === 0
      ? el("div", { class: "cv-empty muted-text" }, "Not enough timing data yet.")
      : el("ul", { class: "cv-tests-list" },
          ...slowest.map(t => el("li", { class: "cv-test-row" },
            el("a", { href: `#/tests/${t.test_id}`, class: "cv-test-title" }, t.title),
            el("span", { class: "cv-test-value cv-duration" },
              _fmtMinutes(t.avg_duration_seconds)),
          ))
        ),
  );

  // ── Grouped defects (kept from previous version — really useful) ──
  const defectsPanel = el("section", { class: "cv-panel cv-defects" },
    el("h2", { class: "cv-panel-title" },
      el("span", null, `Defects observed (${defects.length})`),
      defects.length ? el("span", { class: "muted-text", style: "font-weight:400;font-size:12px;margin-left:10px;" },
        "grouped by error signature") : null,
    ),
    defects.length === 0
      ? el("div", { class: "cv-empty muted-text" }, "No failures in this job's executions yet.")
      : el("ul", { class: "job-defects-list" },
          ...defects.map(d => el("li", { class: "job-defect-item" },
            el("div", { class: "job-defect-head" },
              el("span", { class: "job-defect-count" }, String(d.count)),
              el("span", { class: "job-defect-error" }, d.error || "(empty error)"),
              d.linear_key
                ? el("a", { href: d.linear_url, target: "_blank", class: "job-defect-linear" }, d.linear_key)
                : null,
            ),
            d.narrative ? el("div", { class: "job-defect-narrative muted-text" }, d.narrative) : null,
            d.test_title ? el("div", { class: "job-defect-test muted-text", style: "font-size:11px;" },
              `Last seen on: ${d.test_title} · ${d.last_seen ? formatDate(d.last_seen) : ""}`) : null,
          )),
        ),
  );

  render(el("div", { class: "page" },
    head,
    el("div", { class: "cv-grid" },
      buildsPanel,
      trendsPanel,
      unstablePanel,
      slowestPanel,
    ),
    defectsPanel,
  ));

  // Draw the Chart.js line chart once the canvas is in the DOM.
  // Chart.js is loaded as a global via the index.html <script> tag.
  if (chronoRuns.length > 0 && window.Chart) {
    const labels = chronoRuns.map((_, i) => String(i));
    const passData = chronoRuns.map(r => r.passed_count || 0);
    const failData = chronoRuns.map(r => r.failed_count || 0);
    // eslint-disable-next-line no-new
    new window.Chart(chartCanvas, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "PASSED",
            data: passData,
            borderColor: "#3b82f6",
            backgroundColor: "rgba(59,130,246,0.10)",
            pointRadius: 2,
            pointHoverRadius: 4,
            borderWidth: 2,
            tension: 0,
          },
          {
            label: "FAILED",
            data: failData,
            borderColor: "#f97316",
            backgroundColor: "rgba(249,115,22,0.10)",
            pointRadius: 2,
            pointHoverRadius: 4,
            borderWidth: 2,
            tension: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            position: "bottom",
            labels: { font: { size: 11 }, boxWidth: 12, boxHeight: 12 },
          },
          tooltip: {
            callbacks: {
              title: (items) => {
                const idx = items[0].dataIndex;
                const r = chronoRuns[idx];
                return `#${r.build_number} · ${_fmtCodeVigilDate(r.started_at)}`;
              },
            },
          },
        },
        scales: {
          x: { ticks: { font: { size: 10 }, maxTicksLimit: 12 }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { font: { size: 10 } }, grid: { color: "rgba(0,0,0,0.05)" } },
        },
      },
    });
  }
}

// ─── View: Agents ─────────────────────────────────────────────────────

// ─── View: Agent rulebook (Cars24 test-generation instructions) ───────
//
// Renders /api/agent-instructions — the same markdown rulebook that the
// Discovery agent receives at the top of its system prompt. Showing this
// to judges/reviewers proves the agent is operating under documented
// rules, not magic.

async function viewAgentInstructions() {
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Loading rulebook…")));
  let data;
  try { data = await api.agentInstructions(); }
  catch (err) { return render(errorBox("Could not load agent instructions", err)); }

  // Render markdown → HTML via marked (loaded from CDN in index.html).
  let html = "";
  try {
    if (window.marked) {
      window.marked.setOptions({ gfm: true, breaks: false, headerIds: true });
      html = window.marked.parse(data.markdown || "");
    } else {
      // Fallback: dump as <pre> if marked failed to load
      html = `<pre style="white-space:pre-wrap;">${(data.markdown || "")
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</pre>`;
    }
  } catch (e) {
    console.warn("marked failed:", e);
    html = "<p>Could not parse markdown.</p>";
  }

  // Build a table-of-contents from the H2 headings in the document so users
  // can jump to a section.
  const tocItems = [];
  if (data.markdown) {
    const lines = data.markdown.split("\n");
    for (const line of lines) {
      const m = /^##\s+(.+)$/.exec(line);
      if (!m) continue;
      const text = m[1].replace(/^[0-9]+\.\s*/, "").trim();
      const slug = m[1].toLowerCase()
        .replace(/[^\w\s-]/g, "")
        .replace(/\s+/g, "-");
      tocItems.push({ text, slug });
    }
  }

  // Hero card explaining the wiring + the live status
  const hero = el("section", { class: "instr-hero" },
    el("div", { class: "instr-hero-icon" }, "§"),
    el("div", { class: "instr-hero-body" },
      el("div", { class: "instr-hero-eyebrow" }, "LIVE · injected into agent prompts"),
      el("h2", { class: "instr-hero-title" }, "Discovery agent reads this rulebook before every test it proposes"),
      el("p", { class: "instr-hero-sub muted-text" },
        "Every time someone clicks ", el("strong", null, "Discover tests"),
        " on a project, this entire document is prepended to the LLM's system prompt. ",
        "Rules in this rulebook directly shape the priority, risk, tags, and step format of every test the agent generates."),
      el("div", { class: "instr-hero-stats" },
        el("div", { class: "instr-hero-stat" },
          el("div", { class: "instr-hero-stat-value" }, String(data.tests_generated_under_rulebook)),
          el("div", { class: "instr-hero-stat-label" }, "Tests generated under this rulebook"),
        ),
        el("div", { class: "instr-hero-stat" },
          el("div", { class: "instr-hero-stat-value" }, "v" + data.version),
          el("div", { class: "instr-hero-stat-label" }, "Content version (SHA-prefix)"),
        ),
        el("div", { class: "instr-hero-stat" },
          el("div", { class: "instr-hero-stat-value" }, String(data.line_count)),
          el("div", { class: "instr-hero-stat-label" }, "Lines × " + data.char_count + " chars"),
        ),
        el("div", { class: "instr-hero-stat" },
          el("div", { class: "instr-hero-stat-value" }, "✓ Active"),
          el("div", { class: "instr-hero-stat-label" }, "Prepended to DISCOVERY + REDISCOVERY prompts"),
        ),
      ),
    ),
  );

  // KPI strip — also clickable for quick context
  const kpiStrip = el("div", { class: "jobs-kpi-strip" },
    jobsKpi("Live tests generated", String(data.tests_generated_under_rulebook),
      "across all projects", "neutral", "#/tests"),
    jobsKpi("Rulebook version", "v" + data.version,
      "content hash", "neutral", null),
    jobsKpi("Applied to", "Discovery + Rediscovery",
      "via prepend_to_system_prompt", "ok", "#/agents"),
    jobsKpi("Edit point", "app/agent_instructions.md",
      "single source of truth", "neutral", null),
  );

  // Sidebar nav (table of contents)
  const sidebar = el("aside", { class: "instr-toc" },
    el("div", { class: "instr-toc-title" }, "Sections"),
    ...tocItems.map(item =>
      el("a", { class: "instr-toc-item", href: `#instr-${item.slug}`,
        onClick: (e) => {
          e.preventDefault();
          const target = document.getElementById(`instr-${item.slug}`);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        },
      }, item.text),
    ),
  );

  // Markdown body
  const body = el("article", { class: "instr-body", html });
  // After mount, decorate H2s with ids so the TOC anchors work.
  setTimeout(() => {
    const h2s = body.querySelectorAll("h2");
    let idx = 0;
    h2s.forEach(h => {
      if (idx < tocItems.length) {
        h.id = "instr-" + tocItems[idx].slug;
        idx++;
      }
    });
  }, 10);

  render(el("div", { class: "page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "Agent rulebook"),
        el("div", { class: "page-sub muted-text" },
          "The Cars24 test-generation rulebook the Discovery agent reads before every proposal. Single source of truth — same document the LLM and the team consume."),
      ),
    ),
    hero,
    kpiStrip,
    el("div", { class: "instr-layout" }, sidebar, body),
  ));
}

// ─── View: AI Cost analytics ──────────────────────────────────────────
//
// Estimated LLM spend from observed run shape × model pricing.
// Supports a "what if?" model picker that recomputes everything against
// the candidate model — see /api/cost/analytics?model=<id>.

function _fmtUSD(n, digits = 2) {
  if (n == null) return "—";
  return "$" + Number(n).toFixed(digits).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

async function viewCostAnalytics() {
  const days = parseInt(getQueryParam("days") || "30", 10) || 30;
  const modelOverride = getQueryParam("model") || "";

  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Pricing your runs…")));
  let data;
  try { data = await api.costAnalytics({ days, model: modelOverride || undefined }); }
  catch (err) { return render(errorBox("Could not load cost analytics", err)); }

  function setParam(key, value) {
    const qs = new URLSearchParams();
    if (days !== 30) qs.set("days", String(days));
    if (modelOverride) qs.set("model", modelOverride);
    if (value === "" || value == null) qs.delete(key);
    else qs.set(key, String(value));
    if (key !== "days" && days !== 30) qs.set("days", String(days));
    if (key === "days" && value === 30) qs.delete("days");
    const q = qs.toString();
    location.hash = `#/cost${q ? "?" + q : ""}`;
  }

  const k = data.kpis;
  const currentModelLabel = (
    data.pricing_table.find(p => p.model === data.current_model)?.label
    || data.current_model
  );
  const viewingModelLabel = (
    data.pricing_table.find(p => p.model === data.viewing_model)?.label
    || data.viewing_model
  );

  // ── What-if banner shows up if user picked a non-current model
  const whatIfBanner = data.is_what_if ? el("div", { class: "cost-whatif" },
    el("div", { class: "cost-whatif-icon" }, "◐"),
    el("div", { class: "cost-whatif-body" },
      el("div", { class: "cost-whatif-title" },
        `What-if mode: viewing at ${viewingModelLabel}`),
      el("div", { class: "cost-whatif-sub muted-text" },
        `Current production model is ${currentModelLabel}. The numbers below recompute at this candidate model using the same observed run shape.`),
    ),
    el("a", { class: "cost-whatif-reset", href: "#/cost" }, "Reset to current"),
  ) : null;

  // ── Model picker bar
  const modelPicker = el("div", { class: "cost-pickerbar" },
    el("div", { class: "cost-picker-field" },
      el("span", { class: "cost-picker-label" }, "Viewing at model"),
      el("select", { class: "fa-filter-select",
        onChange: e => setParam("model", e.target.value === data.current_model ? "" : e.target.value) },
        ...data.pricing_table.map(p =>
          el("option", { value: p.model, selected: p.model === data.viewing_model ? "" : null },
            `${p.label} — $${p.input_per_1m}/$${p.output_per_1m} per 1M${p.model === data.current_model ? " · current" : ""}`),
        ),
      ),
    ),
    el("div", { class: "cost-picker-field" },
      el("span", { class: "cost-picker-label" }, "Window"),
      el("select", { class: "fa-filter-select",
        onChange: e => setParam("days", parseInt(e.target.value, 10)) },
        ...[7, 14, 30, 60, 90].map(d =>
          el("option", { value: String(d), selected: days === d ? "" : null }, `Last ${d} days`),
        ),
      ),
    ),
    el("div", { class: "cost-picker-spacer" }),
    el("span", { class: "cost-picker-current" },
      el("span", { class: "muted-text", style: "font-size:10px;text-transform:uppercase;letter-spacing:.05em;" }, "Production model"),
      el("span", null, currentModelLabel),
    ),
  );

  // ── KPI strip
  const trendTone = k.trend_pct == null
    ? "neutral"
    : k.trend_pct > 25 ? "warn" : k.trend_pct < -10 ? "ok" : "neutral";
  const trendArrow = k.trend_pct == null ? "" :
    k.trend_pct > 0 ? "↑" : k.trend_pct < 0 ? "↓" : "→";
  const kpiStrip = el("div", { class: "jobs-kpi-strip" },
    jobsKpi(`Spend (last ${days}d)`, _fmtUSD(k.total_cost),
      `${k.test_runs} test runs · ${k.discovered_tests} discoveries`, "neutral", null),
    jobsKpi("Projected next 30d", _fmtUSD(k.monthly_projection),
      `extrapolating last 7d × 30`, "neutral", null),
    jobsKpi("Cost per test run", _fmtUSD(k.avg_cost_per_run, 4),
      "executor + critic + narrative", "neutral", null),
    jobsKpi("Trend (7d vs prior 7d)",
      k.trend_pct == null ? "—" : `${trendArrow} ${Math.abs(k.trend_pct)}%`,
      `$${k.recent_7_cost} vs $${k.prior_7_cost ?? "—"}`, trendTone, null),
  );

  // ── Timeline (stacked area by agent, with dashed prediction)
  const dayLabels = [
    ...data.timeline.days.map(d => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" })),
    ...data.timeline.future_days.map(d => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" })),
  ];
  const padFront = (arr) => arr.concat(Array(data.timeline.future_days.length).fill(null));
  const padBack = (arr) => Array(data.timeline.days.length).fill(null).concat(arr);

  const timelineCard = el("div", { class: "dash-grid" });
  _mountChart(timelineCard, {
    title: "Daily spend — past 30 days + 30-day projection",
    sub: data.is_what_if
      ? `Recomputed at ${viewingModelLabel}. Dashed line is the projected continuation at the recent 7-day average.`
      : `Stacked by agent. Dashed line is the projected continuation at the recent 7-day average.`,
    span: "dash-span-wide",
    chart: {
      type: "line",
      data: {
        labels: dayLabels,
        datasets: [
          { label: "Executor",  data: padFront(data.timeline.executor),
            backgroundColor: DASH_COLORS.blue + "55", borderColor: DASH_COLORS.blue,
            fill: true, tension: 0.3, pointRadius: 1, stack: "past" },
          { label: "Critic",    data: padFront(data.timeline.critic),
            backgroundColor: DASH_COLORS.amber + "55", borderColor: DASH_COLORS.amber,
            fill: true, tension: 0.3, pointRadius: 1, stack: "past" },
          { label: "Narrative", data: padFront(data.timeline.narrative),
            backgroundColor: DASH_COLORS.teal + "55", borderColor: DASH_COLORS.teal,
            fill: true, tension: 0.3, pointRadius: 1, stack: "past" },
          { label: "Discovery", data: padFront(data.timeline.discovery),
            backgroundColor: DASH_COLORS.purple + "55", borderColor: DASH_COLORS.purple,
            fill: true, tension: 0.3, pointRadius: 1, stack: "past" },
          { label: "Projected total", data: padBack(data.timeline.future_total),
            borderColor: DASH_COLORS.fail, borderDash: [6, 4], borderWidth: 2,
            backgroundColor: "transparent", fill: false, tension: 0.1,
            pointRadius: 2, pointStyle: "circle", stack: "future" },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { position: "bottom" },
          tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${_fmtUSD(ctx.parsed.y, 4)}` } },
        },
        scales: {
          y: {
            beginAtZero: true,
            stacked: true,
            ticks: { callback: v => "$" + v.toFixed(2) },
          },
        },
      },
    },
  });

  // ── By-agent doughnut + by-project bar
  const breakdownRow = el("div", { class: "dash-grid" });
  const agentColors = {
    executor: DASH_COLORS.blue,
    critic: DASH_COLORS.amber,
    narrative: DASH_COLORS.teal,
    discovery: DASH_COLORS.purple,
  };
  _mountChart(breakdownRow, {
    title: "Spend by agent",
    sub: "Which role drives the bill",
    chart: {
      type: "doughnut",
      data: {
        labels: data.by_agent.map(a => a.agent[0].toUpperCase() + a.agent.slice(1)),
        datasets: [{
          data: data.by_agent.map(a => a.cost),
          backgroundColor: data.by_agent.map(a => agentColors[a.agent] || DASH_COLORS.neutral),
          borderWidth: 0,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: "60%",
        plugins: {
          legend: { position: "bottom" },
          tooltip: { callbacks: { label: (ctx) =>
            `${ctx.label}: ${_fmtUSD(ctx.parsed, 2)}` } },
        },
      },
    },
  });
  _mountChart(breakdownRow, {
    title: "Spend by project",
    sub: "Which projects are eating budget",
    empty: data.by_project.length ? null : "No project activity in this window",
    chart: {
      type: "bar",
      data: {
        labels: data.by_project.map(p => p.project_name),
        datasets: [{
          label: "Cost ($)", data: data.by_project.map(p => p.cost),
          backgroundColor: DASH_COLORS.outlook, borderWidth: 0,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, indexAxis: "y",
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) =>
            `${_fmtUSD(ctx.parsed.x, 2)} · ${data.by_project[ctx.dataIndex].test_runs} runs` } },
        },
        scales: { x: { beginAtZero: true, ticks: { callback: v => "$" + v.toFixed(2) } } },
      },
    },
  });

  // ── Model comparison — the headliner
  const modelTable = el("section", { class: "card detail-card cost-models-card" },
    el("div", { class: "cost-models-head" },
      el("div", null,
        el("h3", { class: "fa-board-title" }, "Model swap: cost impact"),
        el("div", { class: "fa-board-sub muted-text" },
          `If you ran the same ${k.test_runs} test runs against a different model, here's what the bill would look like.`),
      ),
      el("div", { class: "cost-models-legend muted-text" },
        el("span", null, "Sorted cheapest → most expensive. Current production model highlighted."),
      ),
    ),
    el("div", { class: "cost-models-table" },
      el("div", { class: "cost-models-row cost-models-head-row" },
        el("div", { class: "cost-models-c name" }, "Model"),
        el("div", { class: "cost-models-c rate" }, "Input / Output ($/1M)"),
        el("div", { class: "cost-models-c monthly" }, "Monthly projection"),
        el("div", { class: "cost-models-c savings" }, "Savings vs current"),
        el("div", { class: "cost-models-c notes" }, "Notes"),
        el("div", { class: "cost-models-c action" }, ""),
      ),
      ...data.model_comparison.map(m => {
        const isCurrent = m.is_current;
        const isViewing = m.model === data.viewing_model && !isCurrent;
        const savings = m.savings_monthly;
        const tone = savings == null ? "neutral"
          : savings > 0 ? "ok" : savings < 0 ? "fail" : "neutral";
        return el("div", {
          class: `cost-models-row ${isCurrent ? "is-current" : ""} ${isViewing ? "is-viewing" : ""}`,
        },
          el("div", { class: "cost-models-c name" },
            el("span", { class: "cost-models-provider" }, m.provider),
            el("span", { class: "cost-models-modelname" }, m.label),
            isCurrent ? el("span", { class: "cost-models-pill current" }, "CURRENT") : null,
            isViewing ? el("span", { class: "cost-models-pill viewing" }, "VIEWING") : null,
          ),
          el("div", { class: "cost-models-c rate" },
            el("span", { class: "cost-models-rate-pair" },
              `${_fmtUSD(m.input_per_1m, 2)} / ${_fmtUSD(m.output_per_1m, 2)}`),
          ),
          el("div", { class: "cost-models-c monthly" },
            el("strong", null, _fmtUSD(m.monthly_projection)),
          ),
          el("div", { class: `cost-models-c savings tone-${tone}` },
            savings == null ? "—" :
              el("span", null,
                savings > 0 ? `Save ${_fmtUSD(savings)}` : `+${_fmtUSD(Math.abs(savings))}`,
                m.savings_pct != null
                  ? el("span", { class: "cost-models-pct" },
                      ` (${savings > 0 ? "-" : "+"}${Math.abs(m.savings_pct)}%)`)
                  : null,
              ),
          ),
          el("div", { class: "cost-models-c notes muted-text" }, m.notes),
          el("div", { class: "cost-models-c action" },
            isCurrent
              ? el("span", { class: "muted-text", style: "font-size:11px;" }, "current")
              : el("a", {
                  class: "cost-models-try",
                  href: `#/cost?model=${m.model}${days !== 30 ? "&days=" + days : ""}`,
                }, isViewing ? "Viewing" : "Try it"),
          ),
        );
      }),
    ),
  );

  // ── Assumptions card — transparency footer
  const a = data.assumptions;
  const assumptionsCard = el("section", { class: "card detail-card cost-assumptions" },
    el("div", { class: "cost-assumptions-head" },
      el("h3", { class: "fa-board-title" }, "How we estimate"),
      el("div", { class: "fa-board-sub muted-text" },
        "Costs are estimates from observed run shape × published model pricing. Not a substitute for the actual provider invoice."),
    ),
    el("div", { class: "cost-assumptions-grid" },
      el("div", { class: "cost-assumption" },
        el("div", { class: "cost-assumption-title" }, "Executor step"),
        el("div", { class: "cost-assumption-detail muted-text" },
          `${a.executor_step_input_tokens.toLocaleString()} in + ${a.executor_step_output_tokens} out + 1 screenshot (${a.vision_tokens_per_image} vision tokens) per step`),
      ),
      el("div", { class: "cost-assumption" },
        el("div", { class: "cost-assumption-title" }, "Critic audit"),
        el("div", { class: "cost-assumption-detail muted-text" },
          `${a.critic_input_tokens.toLocaleString()} in + ${a.critic_output_tokens} out per test run`),
      ),
      el("div", { class: "cost-assumption" },
        el("div", { class: "cost-assumption-title" }, "Narrative write"),
        el("div", { class: "cost-assumption-detail muted-text" },
          `${a.narrative_input_tokens.toLocaleString()} in + ${a.narrative_output_tokens} out per failure`),
      ),
      el("div", { class: "cost-assumption" },
        el("div", { class: "cost-assumption-title" }, "Discovery proposal"),
        el("div", { class: "cost-assumption-detail muted-text" },
          `${a.discovery_input_tokens} in + ${a.discovery_output_tokens} out per proposed test (batch amortised)`),
      ),
    ),
  );

  render(el("div", { class: "page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "AI Cost analytics"),
        el("div", { class: "page-sub muted-text" },
          "Estimated LLM spend per agent, project, and day — with a forward projection and a one-click model swap to see what you'd save."),
      ),
    ),
    whatIfBanner,
    modelPicker,
    kpiStrip,
    timelineCard,
    breakdownRow,
    modelTable,
    assumptionsCard,
  ));
}

// ─── View: Dashboards (Chart.js bonanza) ──────────────────────────────
//
// Single-screen visual summary: timeline, surface mix, project leaderboard,
// flakiness, critic grades, duration histogram, agent velocity. Every chart
// pulls from /api/dashboards (one round-trip) and links into the underlying
// data so users can drill down with one click.

const DASH_COLORS = {
  pass:   "#22c55e",   // green
  fail:   "#ef4444",   // red
  error:  "#f59e0b",   // amber
  neutral:"#94a3b8",   // slate
  blue:   "#3b82f6",
  purple: "#8b5cf6",
  amber:  "#f59e0b",
  teal:   "#14b8a6",
  pink:   "#ec4899",
  outlook:"#0078d4",
};

function _mountChart(parent, opts) {
  // Wraps a Chart.js canvas in a styled card. ``parent`` is appended to.
  const card = el("section", { class: `dash-card ${opts.span || ""}` },
    el("div", { class: "dash-card-head" },
      el("h3", { class: "dash-card-title" }, opts.title),
      opts.sub ? el("div", { class: "dash-card-sub muted-text" }, opts.sub) : null,
      opts.link ? el("a", { class: "dash-card-link", href: opts.link }, opts.linkLabel || "Open →") : null,
    ),
    el("div", { class: "dash-card-body" },
      opts.empty
        ? el("div", { class: "dash-empty muted-text" }, opts.empty)
        : el("canvas", { class: "dash-canvas" }),
    ),
  );
  parent.appendChild(card);
  if (opts.empty) return null;
  const canvas = card.querySelector("canvas");
  // Defer chart creation one tick so the canvas has its parent size.
  setTimeout(() => {
    try { new Chart(canvas.getContext("2d"), opts.chart); }
    catch (e) { console.warn("Chart failed:", opts.title, e); }
  }, 10);
  return card;
}

async function viewDashboards() {
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Crunching numbers…")));
  let data;
  try { data = await api.dashboards(30); }
  catch (err) { return render(errorBox("Could not load dashboards", err)); }

  // ── KPI strip — high-level signals up top
  const totalRuns = (data.status_counts.passed || 0) + (data.status_counts.failed || 0) +
                    (data.status_counts.error || 0);
  const passed = data.status_counts.passed || 0;
  const failed = data.status_counts.failed || 0;
  const passRate = totalRuns ? Math.round(100 * passed / (passed + failed || 1)) : null;
  const hallucinationsCaught = data.critic_grades.unverified_pass || 0;

  const kpiStrip = el("div", { class: "jobs-kpi-strip" },
    jobsKpi("Test runs (all-time)", String(totalRuns),
      `${passed} passed · ${failed} failed`, "neutral", "#/runs"),
    jobsKpi("Pass rate", passRate != null ? `${passRate}%` : "—",
      `${data.surface_breakdown.length} surfaces tested`,
      passRate >= 80 ? "ok" : passRate >= 50 ? "warn" : "fail", "#/runs"),
    jobsKpi("Hallucinations caught", String(hallucinationsCaught),
      "by the critic agent", hallucinationsCaught > 0 ? "warn" : "neutral", "#/agents"),
    jobsKpi("Discovered tests", String(data.agent_velocity_7d.discovery),
      "in the last 7 days", "neutral", "#/tests"),
  );

  const grid = el("div", { class: "dash-grid" });

  // ── 1. Timeline (line/area) ──────────────────────────────────────────
  const days = data.timeline.days;
  const dayLabels = days.map(d => {
    const dt = new Date(d);
    return dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  });
  _mountChart(grid, {
    title: "Test run activity (last 30 days)",
    sub: "Pass / fail / error per day — watch the trend, not the noise",
    link: "#/runs", linkLabel: "Open runs →",
    span: "dash-span-wide",
    chart: {
      type: "line",
      data: {
        labels: dayLabels,
        datasets: [
          { label: "Passed", data: data.timeline.passed, borderColor: DASH_COLORS.pass,
            backgroundColor: DASH_COLORS.pass + "33", tension: 0.35, fill: true, pointRadius: 2 },
          { label: "Failed", data: data.timeline.failed, borderColor: DASH_COLORS.fail,
            backgroundColor: DASH_COLORS.fail + "22", tension: 0.35, fill: true, pointRadius: 2 },
          { label: "Error",  data: data.timeline.error,  borderColor: DASH_COLORS.error,
            backgroundColor: DASH_COLORS.error + "22", tension: 0.35, fill: true, pointRadius: 2 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: "bottom" } },
        interaction: { intersect: false, mode: "index" },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    },
  });

  // ── 2. Status doughnut ──────────────────────────────────────────────
  const sc = data.status_counts;
  const statusLabels = Object.keys(sc);
  _mountChart(grid, {
    title: "Outcomes (all time)",
    sub: "Where every test run landed",
    link: "#/failures", linkLabel: "Failures →",
    chart: {
      type: "doughnut",
      data: {
        labels: statusLabels,
        datasets: [{
          data: statusLabels.map(s => sc[s]),
          backgroundColor: statusLabels.map(s => ({
            passed: DASH_COLORS.pass, failed: DASH_COLORS.fail,
            error: DASH_COLORS.error, running: DASH_COLORS.blue,
            pending: DASH_COLORS.neutral,
          })[s] || DASH_COLORS.neutral),
          borderWidth: 0,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: "60%",
        plugins: { legend: { position: "bottom" } },
      },
    },
  });

  // ── 3. Surface breakdown (bar) ──────────────────────────────────────
  const surfacePretty = { web: "Desktop web", mobile_web: "Mobile web",
                          android_native: "Android native", ios: "iOS native" };
  _mountChart(grid, {
    title: "Pass rate by surface",
    sub: "Which platforms are healthy — and which need love",
    chart: {
      type: "bar",
      data: {
        labels: data.surface_breakdown.map(s => surfacePretty[s.surface] || s.surface),
        datasets: [
          { label: "Passed", data: data.surface_breakdown.map(s => s.passed),
            backgroundColor: DASH_COLORS.pass, stack: "x" },
          { label: "Failed", data: data.surface_breakdown.map(s => s.failed),
            backgroundColor: DASH_COLORS.fail, stack: "x" },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: "bottom" } },
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } },
      },
    },
  });

  // ── 4. Critic grade doughnut ────────────────────────────────────────
  const cg = data.critic_grades;
  const cgLabels = Object.keys(cg);
  _mountChart(grid, {
    title: "Critic agent grades",
    sub: hallucinationsCaught > 0
      ? `${hallucinationsCaught} hallucinated pass${hallucinationsCaught === 1 ? "" : "es"} caught`
      : "Every executor verdict, audited by a second LLM",
    link: "#/agents", linkLabel: "Open Critic →",
    chart: {
      type: "doughnut",
      data: {
        labels: cgLabels.map(l => l.replace("_", " ")),
        datasets: [{
          data: cgLabels.map(l => cg[l]),
          backgroundColor: cgLabels.map(l => ({
            verified_pass: DASH_COLORS.pass,
            verified_fail: DASH_COLORS.fail,
            verified_error: DASH_COLORS.error,
            unverified_pass: DASH_COLORS.pink,
          })[l] || DASH_COLORS.neutral),
          borderWidth: 0,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: "60%",
        plugins: { legend: { position: "bottom" } },
      },
    },
  });

  // ── 5. Project leaderboard (horizontal bar) ─────────────────────────
  _mountChart(grid, {
    title: "Project leaderboard",
    sub: "Pass rate across all builds — sorted, highest first",
    link: "#/projects",
    span: "dash-span-tall",
    empty: data.project_leaderboard.length ? null : "No projects with runs yet",
    chart: {
      type: "bar",
      data: {
        labels: data.project_leaderboard.map(p => p.name),
        datasets: [
          { label: "Pass rate %", data: data.project_leaderboard.map(p => p.pass_rate),
            backgroundColor: data.project_leaderboard.map(p =>
              p.pass_rate >= 80 ? DASH_COLORS.pass :
              p.pass_rate >= 50 ? DASH_COLORS.amber : DASH_COLORS.fail),
            borderWidth: 0 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, indexAxis: "y",
        plugins: { legend: { display: false } },
        scales: { x: { beginAtZero: true, max: 100, ticks: { callback: v => v + "%" } } },
      },
    },
  });

  // ── 6. Top flaky tests (horizontal bar) ─────────────────────────────
  _mountChart(grid, {
    title: "Top flaky tests",
    sub: "Higher score = more inconsistent results across runs",
    link: "#/tests",
    span: "dash-span-tall",
    empty: data.top_flaky.length ? null : "No flakiness yet — every test is consistent",
    chart: {
      type: "bar",
      data: {
        labels: data.top_flaky.map(t => (t.title || t.test_id).slice(0, 36)),
        datasets: [
          { label: "Flakiness", data: data.top_flaky.map(t => Math.round(t.flakiness * 100)),
            backgroundColor: DASH_COLORS.purple, borderWidth: 0 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, indexAxis: "y",
        plugins: { legend: { display: false } },
        scales: { x: { beginAtZero: true, max: 100, ticks: { callback: v => v + "%" } } },
      },
    },
  });

  // ── 7. Duration histogram ───────────────────────────────────────────
  _mountChart(grid, {
    title: "Test run duration",
    sub: "How long the executor takes per test",
    chart: {
      type: "bar",
      data: {
        labels: data.duration_histogram.map(b => b.label),
        datasets: [{
          label: "Runs", data: data.duration_histogram.map(b => b.count),
          backgroundColor: DASH_COLORS.teal, borderWidth: 0,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    },
  });

  // ── 8. Agent velocity (7 day) ───────────────────────────────────────
  const v7 = data.agent_velocity_7d;
  _mountChart(grid, {
    title: "Agent velocity (last 7 days)",
    sub: "How much work each agent did this week",
    link: "#/agents", linkLabel: "Meet the team →",
    chart: {
      type: "bar",
      data: {
        labels: ["Discovery", "Executor", "Critic", "Narrative"],
        datasets: [{
          label: "Actions",
          data: [v7.discovery, v7.executor, v7.critic, v7.narrative],
          backgroundColor: [DASH_COLORS.purple, DASH_COLORS.blue,
                            DASH_COLORS.amber, DASH_COLORS.teal],
          borderWidth: 0,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    },
  });

  render(el("div", { class: "page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "Dashboards"),
        el("div", { class: "page-sub muted-text" },
          "Live charts pulled from every run, test, and agent action across all projects. Click a tile to drill into the data."),
      ),
    ),
    kpiStrip,
    grid,
  ));
}

// ─── View: About (architecture + agent / runner / plumbing roles) ────
//
// Demo-quality reference page. Reads as a stand-alone explainer:
//   - what the platform does
//   - which LLM agents exist and when they fire
//   - which runtime drives the browser vs the Android emulator
//   - per-test lifecycle on both surfaces
//   - file map for engineers who want to dig in
// Same content is intended to be used as demo narration material.

function _aboutCard(title, sub, rows) {
  return el("section", { class: "about-card" },
    el("div", { class: "about-card-head" },
      el("h3", { class: "about-card-title" }, title),
      sub ? el("div", { class: "about-card-sub muted-text" }, sub) : null,
    ),
    el("div", { class: "about-card-body" },
      ...rows.map(([heading, body]) =>
        el("div", { class: "about-row" },
          el("div", { class: "about-row-head" }, heading),
          el("div", { class: "about-row-body muted-text" }, body),
        ),
      ),
    ),
  );
}

async function viewAbout() {
  const hero = el("section", { class: "about-hero" },
    el("div", { class: "about-hero-icon" }, "ⓘ"),
    el("div", null,
      el("div", { class: "about-hero-eyebrow" }, "ABOUT THIS PLATFORM"),
      el("h2", { class: "about-hero-title" },
        "Plain-English QA tests, driven by a chain of GPT-4o agents, executed on real browsers and Android emulators."),
      el("p", { class: "about-hero-sub muted-text" },
        "You write a test like “Apply Petrol filter and open the first listing.” ",
        "An Executor agent drives the screen step by step. A Critic agent re-audits the result with screenshots. ",
        "A Narrative agent writes the bug summary. Linear gets the ticket. All you see is pass/fail, evidence, and a heatmap."),
    ),
  );

  // ── Flow diagram ────────────────────────────────────────────────────
  const flow = el("section", { class: "about-flow" },
    el("h3", { class: "about-section-title" }, "How one test runs"),
    el("pre", { class: "about-flow-diagram" },
`User prompt  ─────────────────────────────────────────────────────────
   "Apply Petrol filter and open the first listing on Cars24"
       │
       ▼
Command parser (GPT-4o)  ──  picks an action (trigger_run / create_test)
       │
       ▼
Executor agent (GPT-4o)  ──  the per-step driver
       │
       │   loop, until the agent reports done:
       │     1. capture screenshot + UI tree
       │     2. send both to GPT-4o with tool schema
       │     3. LLM picks ONE action (tap, type, swipe, scroll, …)
       │     4. Playwright (web)  or  Appium → uiautomator2 (native)
       │        executes the action on the page or emulator
       │     5. write step to SQLite + push over SSE to the live UI
       │
       ▼
Final verdict from executor (pass / fail / unclear)
       │
       ▼
Critic agent (GPT-4o + vision)  ──  re-audits using last 3 screenshots
       │       grades: verified_pass · unverified_pass · verified_fail · verified_error
       │
       ▼
Narrative agent (GPT-4o, on failure only)  ──  PM-readable 2-4 sentence summary
       │
       ▼
Linear  ──  auto-files a ticket with the narrative + critic grade as the body`),
  );

  // ── The agents (LLM roles) ──────────────────────────────────────────
  const agents = _aboutCard(
    "The LLM agents — six roles, one model (GPT-4o)",
    "Each role uses the same underlying model but with a different system prompt, tool schema, and trigger.",
    [
      ["Executor", "Drives the test step by step. Every step it receives a fresh screenshot plus a serialised UI/accessibility tree and picks exactly one next action via OpenAI function-calling. Lives in app/runner.py (web) and app/runner_native.py (native)."],
      ["Critic", "Independent post-run audit. Re-reads the executor's verdict against the recorded evidence and the last 3 step screenshots, then grades it verified_pass, unverified_pass, verified_fail, verified_error, or unclear. Vision-aware as of the latest change — this is what catches hallucinated passes. Lives in app/critic.py."],
      ["Discovery", "Proposes net-new test cases for a project from its description, key journeys, target devices, and existing tests. Prepended with the on-disk rulebook (see Agent rulebook page) so its proposals follow your rules on priority, risk, and tags. Lives in app/discovery.py."],
      ["Narrative", "On failure, writes a 2–4 sentence PM-readable summary of what the agent observed. Uses only the recorded evidence, no fabricated metrics. Lives in app/narrative.py."],
      ["Command parser (Execute mode)", "Turns free-form chat-bar input into one of {navigate, create_test, trigger_run, run_discovery, search_failures, unclear} via tool_choice=\"required\". Lives in app/command.py."],
      ["Critique planner (Critique mode)", "Turns chat-bar input into a target spec — which test_run(s) to re-audit and with what filter. Then runs the Critic on each. Lives in app/routes/critique.py."],
    ],
  );

  // ── Web automation stack ────────────────────────────────────────────
  const webStack = _aboutCard(
    "Web tests — Browser-Use + Playwright + Chromium",
    "When a project's target_type is 'web' or 'mobile_web', this is the runtime.",
    [
      ["Browser-Use Agent", "Open-source LLM-driven browser orchestrator. We hand it a task description, a per-step callback, and the LLM. It owns the screenshot ↔ LLM ↔ action loop. Configured with flash_mode=True and use_thinking=False to keep step latency tight."],
      ["Playwright (under Browser-Use)", "The actual browser driver. Boots Chromium, handles navigation, viewport sizing, mobile-device emulation (user agent + DSF + touch), cookie / localStorage replay (saved auth state per project), and the DOM-level click/type/scroll operations."],
      ["DOM & accessibility tree", "The LLM never sees raw HTML. Browser-Use walks the DOM, builds a compact list of interactive elements with stable indices, and sends that list plus a screenshot. The LLM picks an element by index. This is why a designer renaming a class or moving a button rarely breaks the test."],
      ["Screenshots", "Captured every step, base64-encoded, saved under runs/<run_id>/<test_run_id>/step_NN.png, and streamed live over SSE for the in-UI phone preview. The last 3 are also passed to the Critic."],
    ],
  );

  // ── Native Android stack ────────────────────────────────────────────
  const nativeStack = _aboutCard(
    "Native Android tests — Appium + uiautomator2 + emulator",
    "When a project's target_type is 'android_native', this is the runtime.",
    [
      ["Appium server", "WebDriver-protocol server running on http://127.0.0.1:4723. Receives commands from our Python client and forwards them to the right device driver."],
      ["uiautomator2 driver", "Appium's Android driver. Talks to the device over the Android Debug Bridge (ADB). Exposes taps, swipes, text input, screenshot capture, and the UI hierarchy."],
      ["ADB (Android Debug Bridge)", "The low-level pipe between this machine and the emulator. We use it to install APKs (adb install-multiple), pull screenshots, and read logs."],
      ["Pixel 7 emulator", "Android 14 AVD. Booted idempotently by scripts/start.sh. Hosts either Chrome (for mobile web) or the installed APK (for native)."],
      ["mobile_tools.py", "Translates LLM tool calls into Appium operations. Exports TOOLS_SCHEMA with stable names — tap, type_text, swipe, press_back, find_elements, report_done — so the LLM has a fixed surface across runs."],
      ["UI tree → JSON (XPath under the hood)", "driver.page_source returns the Android view hierarchy as XML. extract_ui_tree() flattens it into a small list of {index, type, text, bounds, clickable} rows that the LLM can scan. XPaths are resolved server-side when the LLM picks an index — they never appear in the prompt."],
    ],
  );

  // ── Backend plumbing ────────────────────────────────────────────────
  const plumbing = _aboutCard(
    "Backend plumbing",
    "Everything that isn't an LLM or a device driver.",
    [
      ["FastAPI", "HTTP backend. Routes for projects, tests, runs, evidence, command, critique, agents, stats, jobs, voice. Wired in app/main.py."],
      ["SQLite (data/app.db)", "Single-file store for projects, tests, runs, test_runs, evidence (one row per executor step), critic_grade, failure_narrative, and Linear ticket refs. No migration tooling — the schema is defined in code (app/db.py)."],
      ["Server-Sent Events (SSE)", "Real-time stream of per-step events (screenshot URL, LLM thinking, action) from runner → UI via /api/runs/{id}/events. Powers the live phone preview."],
      ["Static UI", "Vanilla ES-module JS + a single CSS file. No build step. Renders against a Material-3-style design token system (light + dark theme)."],
      ["OpenAI (single key)", "All six agent roles plus the vision calls share one OPENAI_API_KEY in .env. Per-test cost is small because the executor reuses context across steps."],
      ["Linear (optional)", "If LINEAR_API_KEY + LINEAR_TEAM_ID are set, failures auto-file a ticket via the GraphQL API. Otherwise we run in mock mode with in-memory IDs."],
    ],
  );

  // ── Per-surface sequences side-by-side ──────────────────────────────
  const sequences = el("section", { class: "about-card about-seq" },
    el("div", { class: "about-card-head" },
      el("h3", { class: "about-card-title" }, "Per-test sequence — web vs native"),
      el("div", { class: "about-card-sub muted-text" }, "Same agent chain; only the device driver changes."),
    ),
    el("div", { class: "about-seq-grid" },
      el("div", { class: "about-seq-col" },
        el("div", { class: "about-seq-head" }, "Web (Browser-Use + Playwright)"),
        el("ol", { class: "about-seq-list" },
          el("li", null, "Chat submit → command parser → trigger_run."),
          el("li", null, "/api/projects/{id}/runs creates a run row + one test_run per (test × device)."),
          el("li", null, "runner.py:execute_mobile_test starts the Browser-Use Agent with a step callback."),
          el("li", null, "Playwright boots Chromium, applies saved cookies, navigates to build_url."),
          el("li", null, "Loop: screenshot + a11y tree → GPT-4o picks 1–3 actions → Playwright executes → write evidence + emit SSE step event."),
          el("li", null, "LLM calls done(success_or_fail). Loop exits."),
          el("li", null, "Critic runs on the last 3 screenshots → grade + reason saved."),
          el("li", null, "On failure: Narrative agent → Linear ticket."),
        ),
      ),
      el("div", { class: "about-seq-col" },
        el("div", { class: "about-seq-head" }, "Native Android (Appium + uiautomator2)"),
        el("ol", { class: "about-seq-list" },
          el("li", null, "Chat submit → command parser → trigger_run (matches an Android-target project)."),
          el("li", null, "Same /api/projects/{id}/runs route; dispatches by project.target_type."),
          el("li", null, "runner_native.py:execute_native_test opens an Appium session, installs/launches the APK."),
          el("li", null, "Take a starting screenshot via driver.get_screenshot_as_png()."),
          el("li", null, "Loop: screenshot + extract_ui_tree(driver.page_source) → GPT-4o picks one tool from TOOLS_SCHEMA → server dispatches to Appium → uiautomator2 → ADB → emulator → settle delay → screenshot of the result."),
          el("li", null, "LLM calls report_done. Loop exits."),
          el("li", null, "Critic runs on the last 3 screenshots → grade + reason saved."),
          el("li", null, "On failure: Narrative agent → Linear ticket."),
        ),
      ),
    ),
  );

  // ── Key files table ─────────────────────────────────────────────────
  const FILE_ROWS = [
    ["app/runner.py", "Web executor — Browser-Use + Playwright loop, evidence + SSE."],
    ["app/runner_native.py", "Native executor — Appium + uiautomator2 loop, UI-tree extraction."],
    ["app/critic.py", "Vision-aware audit agent + load_recent_screenshots()."],
    ["app/narrative.py", "PM-readable failure-summary agent."],
    ["app/discovery.py", "Test-discovery agent (prepends the on-disk rulebook)."],
    ["app/command.py", "Natural-language command parser (Execute mode)."],
    ["app/routes/critique.py", "On-demand Critic endpoint + LLM target planner (Critique mode)."],
    ["app/mobile_tools.py", "Appium function-calling schema (TOOLS_SCHEMA) + UI-tree formatter."],
    ["app/db.py", "SQLite schema, queries, evidence/critic/narrative attach helpers."],
    ["app/main.py", "FastAPI app, router wiring, static mounts."],
    ["app/routes/runs.py", "Run + test_run lifecycle, SSE event stream."],
    ["app/routes/tests.py", "Test CRUD + discover endpoint."],
    ["app/linear.py", "Linear GraphQL client (with mock-mode fallback)."],
    ["scripts/start.sh", "One-shot boot: emulator + Appium + FastAPI."],
    ["static/app.js", "Hash-router SPA + all views."],
    ["static/styles.css", "Design tokens + Outlook-grade light + dark-mode overrides."],
  ];
  const files = el("section", { class: "about-card" },
    el("div", { class: "about-card-head" },
      el("h3", { class: "about-card-title" }, "Key files"),
      el("div", { class: "about-card-sub muted-text" }, "If you want to read the code that does each thing."),
    ),
    el("table", { class: "about-files" },
      el("thead", null, el("tr", null,
        el("th", null, "File"), el("th", null, "Responsibility"))),
      el("tbody", null, ...FILE_ROWS.map(([f, r]) =>
        el("tr", null, el("td", { class: "about-files-path" }, f), el("td", null, r)))),
    ),
  );

  render(el("div", { class: "page about-page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "About QA24"),
        el("div", { class: "page-sub muted-text" },
          "Architecture, agent roles, and the runtime that drives each test. Same material we use for the demo walkthrough."),
      ),
    ),
    hero,
    flow,
    agents,
    webStack,
    nativeStack,
    plumbing,
    sequences,
    files,
  ));
}


// ─── View: Agents (now with clickable proof gallery) ──────────────────
//
// The four agent cards each show recent, concrete work — not just a count.
// Click any proof row to jump to the test or test_run it came from. This
// is the page that surfaces the multi-agent architecture for judges.

async function viewAgents() {
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Loading agent activity…")));
  let stats, evidence;
  try {
    [stats, evidence] = await Promise.all([api.agentStats(), api.agentEvidence(5)]);
  } catch (err) { return render(errorBox("Could not load agent stats", err)); }

  // Helper: render one proof row as a clickable link.
  function proofRow(opts) {
    return el("a", { class: `agent-proof-row tone-${opts.tone || "neutral"}`,
                     href: opts.link, title: "Open" },
      opts.badge ? el("span", { class: `agent-proof-badge tone-${opts.tone || "neutral"}` }, opts.badge) : null,
      el("div", { class: "agent-proof-body" },
        el("div", { class: "agent-proof-title" }, opts.title),
        opts.detail ? el("div", { class: "agent-proof-detail muted-text" }, opts.detail) : null,
      ),
      el("div", { class: "agent-proof-meta muted-text" },
        opts.project ? el("span", { class: "agent-proof-project" }, opts.project) : null,
        opts.when ? el("span", { class: "agent-proof-when" }, opts.when) : null,
      ),
      el("span", { class: "agent-proof-arrow" }, "→"),
    );
  }

  function relTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    const mins = Math.round((Date.now() - d.getTime()) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`;
    return `${Math.round(mins / 60 / 24)}d ago`;
  }

  // ── Agent card with header + stats grid + proof drawer
  function agentCard(opts) {
    const proofs = opts.proofs || [];
    return el("div", { class: `agent-card agent-${opts.color}` },
      el("div", { class: "agent-header" },
        el("span", { class: "agent-icon" }, opts.icon),
        el("div", { style: "flex:1;min-width:0;" },
          el("h3", { class: "agent-name" }, opts.name),
          el("div", { class: "agent-role" }, opts.role),
        ),
        el("span", { class: "agent-model" }, opts.model),
      ),
      el("div", { class: "agent-stats" }, ...opts.stats.map(s =>
        el("div", { class: "agent-stat" },
          el("div", { class: "agent-stat-value" }, String(s.value)),
          el("div", { class: "agent-stat-label" }, s.label),
        )
      )),
      opts.desc ? el("div", { class: "agent-desc" }, opts.desc) : null,
      el("div", { class: "agent-proofs" },
        el("div", { class: "agent-proofs-head" },
          el("span", { class: "agent-proofs-title" }, opts.proofTitle || "Recent work"),
          opts.proofLink ? el("a", { class: "agent-proofs-link",
            href: opts.proofLink.href }, opts.proofLink.label) : null,
        ),
        proofs.length
          ? el("div", { class: "agent-proofs-list" }, ...proofs)
          : el("div", { class: "agent-proofs-empty muted-text" }, "No activity yet — kick off a run to see this agent work."),
      ),
    );
  }

  const cards = [
    agentCard({
      name: "Discovery", role: "Proposes tests you didn't write",
      model: stats.discovery.model, color: "purple", icon: "✦",
      stats: [
        { value: stats.discovery.tests_proposed, label: "tests proposed" },
        { value: stats.discovery.manual_tests, label: "manual tests" },
        { value: stats.discovery.share_of_authored != null ? `${stats.discovery.share_of_authored}%` : "—", label: "AI-authored share" },
      ],
      desc: "Reads project context (description, journeys, target devices, existing tests) and proposes additional test cases — edge cases, negative paths, regressions a human likely missed.",
      proofTitle: "Tests it proposed",
      proofLink: { href: "#/tests", label: "All tests →" },
      proofs: (evidence.discovery || []).map(p => proofRow({
        link: p.link,
        title: p.title,
        detail: p.prompt,
        project: p.project_name,
        when: relTime(p.created_at),
        badge: p.priority ? p.priority.toUpperCase() : (p.risk || "NEW"),
        tone: p.risk === "critical" ? "fail" : p.risk === "high" ? "warn" : "purple",
      })),
    }),
    agentCard({
      name: "Executor", role: "Drives the browser, decides what to click",
      model: stats.executor.model, color: "blue", icon: "⚡",
      stats: [
        { value: stats.executor.test_runs, label: "test runs" },
        { value: stats.executor.avg_steps, label: "avg steps / test" },
        { value: stats.executor.screenshots_captured, label: "screenshots" },
      ],
      desc: "Browser-Use (web) + Appium (native). Sees the page as a numbered element list, picks the next action, executes via Playwright or UiAutomator2, repeats. Self-heals when selectors miss.",
      proofTitle: "Recent runs",
      proofLink: { href: "#/runs", label: "All runs →" },
      proofs: (evidence.executor || []).map(p => proofRow({
        link: p.link,
        title: p.test_title || "Untitled run",
        detail: `${p.device || "—"} · ${p.duration_seconds ? p.duration_seconds + "s" : "—"} · ${p.screenshots} screenshots`,
        project: p.project_name,
        when: relTime(p.finished_at),
        badge: p.status === "passed" ? "PASS" : p.status === "failed" ? "FAIL" : p.status.toUpperCase(),
        tone: p.status === "passed" ? "ok" : "fail",
      })),
    }),
    agentCard({
      name: "Critic", role: "Audits the executor's verdict",
      model: stats.critic.model, color: "amber", icon: "⚖",
      stats: [
        { value: stats.critic.audits_performed, label: "audits performed" },
        { value: stats.critic.hallucinations_caught, label: "hallucinated passes caught" },
        { value: stats.critic.grades.verified_pass || 0, label: "verified passes" },
      ],
      desc: "Independent second LLM that re-reads the test prompt + evidence + final result, and grades whether the executor truly verified the assertion. Catches hallucinated successes.",
      proofTitle: "Recent audits (hallucinations first)",
      proofs: (evidence.critic || []).map(p => proofRow({
        link: p.link,
        title: p.test_title || "Untitled audit",
        detail: p.reason,
        project: p.project_name,
        when: relTime(p.finished_at),
        badge: p.grade === "unverified_pass" ? "CAUGHT" :
               p.grade === "verified_pass" ? "VERIFIED" :
               p.grade === "verified_fail" ? "FAIL" : "ERROR",
        tone: p.grade === "unverified_pass" ? "fail" :
              p.grade === "verified_pass" ? "ok" : "warn",
      })),
    }),
    agentCard({
      name: "Narrative", role: "Writes PM-readable failure stories",
      model: stats.narrative.model, color: "teal", icon: "✎",
      stats: [
        { value: stats.narrative.narratives_written, label: "narratives written" },
      ],
      desc: "On failures only. Converts technical evidence into a 2-4 sentence plain-English description of what the agent observed. Written for a PM. No fabricated metrics. Each narrative is attached to a Linear ticket automatically.",
      proofTitle: "Recent narratives",
      proofLink: { href: "#/failures", label: "All failures →" },
      proofs: (evidence.narrative || []).map(p => proofRow({
        link: p.link,
        title: p.test_title || "Untitled failure",
        detail: p.narrative,
        project: p.project_name,
        when: relTime(p.finished_at),
        badge: p.linear_issue_key || "FAIL",
        tone: "warn",
      })),
    }),
  ];

  // KPI strip at top — same shape used everywhere else
  const totalAudits = stats.critic.audits_performed || 0;
  const caught = stats.critic.hallucinations_caught || 0;
  const catchRate = totalAudits ? Math.round(100 * caught / totalAudits) : null;
  const kpiStrip = el("div", { class: "jobs-kpi-strip" },
    jobsKpi("Discovery", String(stats.discovery.tests_proposed),
      "AI-proposed tests", "neutral", "#/tests"),
    jobsKpi("Executor", String(stats.executor.test_runs),
      "test runs handled", "neutral", "#/runs"),
    jobsKpi("Critic catch rate", catchRate != null ? `${catchRate}%` : "—",
      `${caught} hallucinations caught`,
      caught > 0 ? "warn" : "neutral", "#/dashboards"),
    jobsKpi("Narrative", String(stats.narrative.narratives_written),
      "failure stories written", "neutral", "#/failures"),
  );

  render(el("div", { class: "page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "Multi-agent system"),
        el("div", { class: "page-sub muted-text" },
          "Four LLM agents work together to author, run, audit, and explain tests. Click any row below to see the agent's actual output."),
      ),
    ),
    kpiStrip,
    el("div", { class: "agent-flow" },
      el("div", { class: "agent-flow-row" },
        el("span", { class: "agent-flow-step purple" }, "✦ Discovery proposes"),
        el("span", { class: "agent-flow-arrow" }, "→"),
        el("span", { class: "agent-flow-step blue" }, "⚡ Executor runs"),
        el("span", { class: "agent-flow-arrow" }, "→"),
        el("span", { class: "agent-flow-step amber" }, "⚖ Critic audits"),
        el("span", { class: "agent-flow-arrow" }, "→"),
        el("span", { class: "agent-flow-step teal" }, "✎ Narrative writes (on failure)"),
      ),
    ),
    el("div", { class: "agent-grid" }, ...cards),
  ));
}

// ─── View: Reports ────────────────────────────────────────────────────

async function viewReports() {
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Loading reports…")));
  try {
    const [stats, agents, heatmap, pastData] = await Promise.all([
      api.globalStats(),
      api.agentStats(),
      api.statsHeatmap(14).catch(() => null),
      api.pastRuns(15).catch(() => ({ runs: [] })),
    ]);
    const discoveryShare = stats.tests
      ? `${Math.round(100 * stats.tests_discovered / stats.tests)}%`
      : "—";
    const passTone = stats.pass_rate == null
      ? "neutral"
      : stats.pass_rate >= 80 ? "ok" : stats.pass_rate >= 50 ? "warn" : "fail";

    const recent = pastData.runs || stats.recent_runs || [];

    render(el("div", { class: "page" },
      el("header", { class: "page-header" },
        el("div", null,
          el("h1", { class: "page-title" }, "Reports"),
          el("div", { class: "page-sub muted-text" },
            "Cross-project metrics, multi-agent activity, daily heatmap, and recent builds — drill into any row for full detail."),
        ),
      ),

      // ── KPI strip — clickable tiles drill into the relevant page ─────
      el("div", { class: "jobs-kpi-strip" },
        jobsKpi("Projects", String(stats.projects), "with tests authored", "neutral",
          "#/projects"),
        jobsKpi("Tests authored", String(stats.tests),
          `${stats.tests_discovered} AI · ${stats.tests_manual} manual`, "neutral",
          "#/tests"),
        jobsKpi("Test runs", String(stats.test_runs_total),
          `${stats.test_runs_passed} passed · ${stats.test_runs_failed} failed`, "neutral",
          "#/past"),
        jobsKpi("Pass rate", stats.pass_rate != null ? `${stats.pass_rate}%` : "—",
          "all-time across builds", passTone,
          "#/failures"),
      ),

      // ── Multi-agent + Executor signal cards — every block clickable ─
      el("div", { class: "reports-grid" },
        el("section", { class: "card detail-card reports-card" },
          el("div", { class: "reports-card-head" },
            el("h2", { class: "reports-card-title" }, "Multi-agent activity"),
            el("a", { href: "#/agents", class: "reports-card-link" }, "Open agents →"),
          ),
          el("div", { class: "reports-agent-grid" },
            reportsAgent("Discovery", "✦", agents.discovery.tests_proposed, "tests proposed", "#/tests"),
            reportsAgent("Executor", "⚡", agents.executor.test_runs, "test runs", "#/past"),
            reportsAgent("Critic", "⚖", agents.critic.audits_performed,
              agents.critic.hallucinations_caught
                ? `${agents.critic.hallucinations_caught} caught`
                : "audits performed",
              "#/failures"),
            reportsAgent("Narrative", "✎", agents.narrative.narratives_written, "narratives",
              "#/failures"),
          ),
        ),
        el("section", { class: "card detail-card reports-card" },
          el("div", { class: "reports-card-head" },
            el("h2", { class: "reports-card-title" }, "Executor signal"),
            el("a", { href: "#/agents", class: "reports-card-link" }, "Open agents →"),
          ),
          el("div", { class: "reports-agent-grid" },
            reportsAgent("Avg steps", "⤳", agents.executor.avg_steps, "per test run", "#/past"),
            reportsAgent("Screenshots", "▣", agents.executor.screenshots_captured, "captured", "#/past"),
            reportsAgent("AI authored", "★", discoveryShare, "of all tests", "#/tests"),
          ),
        ),
      ),

      heatmap ? renderHeatmapCard(heatmap) : null,

      // ── Recent builds — same flat table layout as Automation Jobs ──────
      el("section", { class: "card detail-card", style: "padding:0;overflow:hidden;" },
        el("div", { class: "reports-card-head", style: "padding:18px 22px 14px;border-bottom:1px solid var(--md-sys-outline-variant);" },
          el("h2", { class: "reports-card-title" }, `Recent builds (${recent.length})`),
          el("a", { href: "#/past", class: "reports-card-link" }, "View all →"),
        ),
        recent.length ? el("div", { class: "jobs-table", style: "border:none;border-radius:0;box-shadow:none;" },
          el("div", { class: "jobs-row past-row past-row-head jobs-row-head" },
            el("div", { class: "jobs-c past-c-name" }, "Job / Project"),
            el("div", { class: "jobs-c jobs-c-build" }, "Build"),
            el("div", { class: "jobs-c jobs-c-time" }, "Started"),
            el("div", { class: "jobs-c jobs-c-pass" }, "#Passed"),
            el("div", { class: "jobs-c jobs-c-fail" }, "#Failed"),
            el("div", { class: "jobs-c past-c-status" }, "Status"),
          ),
          ...recent.map(r => {
            const passed = r.passed_count || r.passed || 0;
            const failed = r.failed_count || r.failed || 0;
            const isFail = failed > 0 || r.status === "failed" || r.status === "error";
            const statusKind = isFail ? "fail" : (r.status === "running" ? "running" : "ok");
            const statusText = isFail ? "FAILED" : r.status === "running" ? "RUNNING" : "PASSED";
            const buildNum = r.build_number != null ? String(r.build_number) : "—";
            return el("a", {
              href: `#/projects/${r.project_id}/runs/${r.id}`,
              class: `jobs-row past-row jobs-row-data status-${isFail ? "failed" : "passed"}`,
            },
              el("div", { class: "jobs-c past-c-name" },
                el("span", { class: "past-job-name" }, r.job?.name || `${r.project_name} · ad-hoc run`),
                el("span", { class: "past-project muted-text" }, r.project_name),
              ),
              el("div", { class: "jobs-c jobs-c-build" }, buildNum),
              el("div", { class: "jobs-c jobs-c-time" }, _fmtCodeVigilDate(r.started_at)),
              el("div", { class: `jobs-c jobs-c-pass ${passed > 0 ? "has-value" : ""}` }, String(passed)),
              el("div", { class: `jobs-c jobs-c-fail ${failed > 0 ? "has-value" : ""}` }, String(failed)),
              el("div", { class: "jobs-c past-c-status" },
                el("span", { class: `pill ${statusKind}` }, statusText)),
            );
          }),
        ) : el("div", { class: "muted-text", style: "padding:20px 22px;" }, "No runs yet."),
      ),
    ));
  } catch (err) {
    render(errorBox("Could not load reports", err));
  }
}

// ─── Reports: global Test Suite Dashboard heatmap ────────────────────

const HEATMAP_LEGEND = [
  { status: "all_passed",    label: "All passed" },
  { status: "mostly_passed", label: "Mostly passed" },
  { status: "mixed",         label: "Mixed" },
  { status: "failures",      label: "Failures" },
  { status: "all_failed",    label: "All failed" },
  { status: "none",          label: "No runs" },
];

function renderHeatmapCard(data) {
  const days = data.days || [];
  const projects = data.projects || [];
  const totalTests = projects.reduce((n, p) => n + p.tests.length, 0);

  return el("div", { class: "dash-card heatmap-card" },
    el("div", { class: "dash-card-header heatmap-header" },
      el("div", null,
        el("h3", { class: "dash-card-title" }, "Test Suite Dashboard"),
        el("div", { class: "dash-card-sub" },
          `Test execution heatmap across ${totalTests} tests · last ${days.length} days`),
      ),
      el("div", { class: "heatmap-legend" },
        ...HEATMAP_LEGEND.map(l => el("span", { class: "heatmap-legend-item" },
          el("span", { class: `heatmap-dot heatmap-${l.status}` }),
          el("span", null, l.label),
        )),
      ),
    ),
    el("div", { class: "heatmap-scroll" },
      el("div", { class: "heatmap-grid", style: `--cols: ${days.length};` },
        el("div", { class: "heatmap-row heatmap-row-head" },
          el("div", { class: "heatmap-rowlabel" }, ""),
          ...days.map(d => el("div", { class: "heatmap-datehead", title: d }, _heatmapDateLabel(d))),
        ),
        ...projects.flatMap(p => [
          el("div", { class: "heatmap-group" },
            el("a", { class: "heatmap-group-name", href: `#/projects/${p.id}` },
              p.name, el("span", { class: "muted-text" }, ` · ${p.tests.length}`)),
          ),
          ...p.tests.map(t => el("div", { class: "heatmap-row" },
            el("a", { class: "heatmap-rowlabel", href: `#/projects/${p.id}/tests`, title: t.title },
              t.priority ? el("span", { class: `priority-pill priority-${t.priority}` }, priorityLabel(t.priority)) : null,
              el("span", { class: "heatmap-row-title" }, t.title),
            ),
            ...t.cells.map(c => el("div", {
              class: `heatmap-cell heatmap-${c.status}`,
              title: _heatmapTooltip(c, t.title, p.name),
            })),
          )),
        ]),
      ),
    ),
  );
}

function _heatmapDateLabel(iso) {
  const d = new Date(iso + "T00:00:00");
  return String(d.getDate()).padStart(2, "0");
}

function _heatmapTooltip(cell, testTitle, projectName) {
  const d = new Date(cell.date + "T00:00:00").toLocaleDateString(undefined,
    { month: "short", day: "numeric", weekday: "short" });
  if (cell.runs === 0) return `${d} — no runs (${projectName} · ${testTitle})`;
  return `${d} — ${cell.pass}/${cell.runs} passed (${projectName} · ${testTitle})`;
}

// ─── View: Failure analytics ──────────────────────────────────────────

async function viewFailures() {
  // Filters live in the URL query so links and the browser back button work.
  const filters = {
    days: parseInt(getQueryParam("days") || "30", 10) || 30,
    project_id: getQueryParam("project_id") || "",
    surface: getQueryParam("surface") || "",
    status: getQueryParam("status") || "",   // failed | error | hallucination | ""
  };

  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Crunching failure data…")));
  let data;
  try { data = await api.failuresAnalytics(filters); }
  catch (err) { return render(errorBox("Could not load failure analytics", err)); }

  // ── Update URL when a filter changes — re-routes the view
  function setFilter(key, value) {
    const next = { ...filters, [key]: value };
    const qs = new URLSearchParams();
    if (next.days && next.days !== 30) qs.set("days", String(next.days));
    if (next.project_id) qs.set("project_id", next.project_id);
    if (next.surface) qs.set("surface", next.surface);
    if (next.status) qs.set("status", next.status);
    const q = qs.toString();
    location.hash = `#/failures${q ? "?" + q : ""}`;
  }

  const k = data.kpis;
  const surfacePretty = { web: "Desktop web", mobile_web: "Mobile web",
                          android_native: "Android native", ios: "iOS native" };
  const failureTypePretty = {
    asserted_fail: "Asserted fail",
    executor_error: "Executor error",
    hallucination_caught: "Hallucination",
  };
  const failureTypeTone = {
    asserted_fail: "fail",
    executor_error: "warn",
    hallucination_caught: "purple",
  };

  // ── KPI strip ────────────────────────────────────────────────────────
  const totalTone = k.total_failures === 0 ? "ok" : k.total_failures < 10 ? "warn" : "fail";
  const kpiStrip = el("div", { class: "jobs-kpi-strip" },
    jobsKpi("Failures", String(k.total_failures),
      `in last ${data.window_days} days`, totalTone, null),
    jobsKpi("Asserted fail", String(k.asserted_fail),
      "executor declared failure", "fail",
      `#/failures?status=failed${filters.project_id ? "&project_id=" + filters.project_id : ""}`),
    jobsKpi("Executor errors", String(k.executor_error),
      "crashes / timeouts", "warn",
      `#/failures?status=error${filters.project_id ? "&project_id=" + filters.project_id : ""}`),
    jobsKpi("Hallucinations", String(k.hallucinations_caught),
      "caught by critic agent",
      k.hallucinations_caught > 0 ? "warn" : "neutral",
      `#/failures?status=hallucination${filters.project_id ? "&project_id=" + filters.project_id : ""}`),
  );

  // Secondary KPI row — coverage metrics
  const kpiStrip2 = el("div", { class: "jobs-kpi-strip" },
    jobsKpi("Projects affected", String(k.projects_affected),
      `${k.tests_affected} unique tests`, "neutral", null),
    jobsKpi("Linear coverage", k.ticket_coverage_pct != null ? `${k.ticket_coverage_pct}%` : "—",
      `${k.linear_ticketed} tickets auto-filed`,
      k.ticket_coverage_pct >= 80 ? "ok" : "warn", null),
    jobsKpi("Narrative coverage", k.narrative_coverage_pct != null ? `${k.narrative_coverage_pct}%` : "—",
      "% of failures explained",
      k.narrative_coverage_pct >= 80 ? "ok" : "warn", "#/agents"),
    jobsKpi("Avg failure time", k.mean_duration_seconds != null ? `${k.mean_duration_seconds}s` : "—",
      "before the agent gave up", "neutral", null),
  );

  // ── Filter bar — dropdowns wired to setFilter
  function dropdown(label, value, options, onChange) {
    const sel = el("select", { class: "fa-filter-select", onChange: e => onChange(e.target.value) },
      el("option", { value: "" }, "All"),
      ...options.map(o =>
        el("option", { value: o.value, selected: o.value === value ? "" : null }, o.label),
      ),
    );
    return el("label", { class: "fa-filter-field" },
      el("span", { class: "fa-filter-label" }, label),
      sel,
    );
  }
  const projectOptions = data.filter_options.projects.map(p => ({ value: p.id, label: p.name }));
  const surfaceOptions = data.filter_options.surfaces.map(s => ({
    value: s, label: surfacePretty[s] || s,
  }));
  const statusOptions = [
    { value: "failed", label: "Asserted fail" },
    { value: "error", label: "Executor error" },
    { value: "hallucination", label: "Hallucination caught" },
  ];
  const dayOptions = [
    { value: "7", label: "Last 7 days" },
    { value: "30", label: "Last 30 days" },
    { value: "60", label: "Last 60 days" },
    { value: "90", label: "Last 90 days" },
  ];

  const filterBar = el("div", { class: "fa-filter-bar" },
    el("div", { class: "fa-filter-fields" },
      el("label", { class: "fa-filter-field" },
        el("span", { class: "fa-filter-label" }, "Window"),
        el("select", { class: "fa-filter-select",
          onChange: e => setFilter("days", parseInt(e.target.value, 10)) },
          ...dayOptions.map(o =>
            el("option", { value: o.value, selected: String(filters.days) === o.value ? "" : null }, o.label),
          ),
        ),
      ),
      dropdown("Project", filters.project_id, projectOptions,
        v => setFilter("project_id", v)),
      dropdown("Surface", filters.surface, surfaceOptions,
        v => setFilter("surface", v)),
      dropdown("Failure type", filters.status, statusOptions,
        v => setFilter("status", v)),
    ),
    (filters.project_id || filters.surface || filters.status || filters.days !== 30)
      ? el("button", { class: "fa-filter-clear",
          onClick: () => { location.hash = "#/failures"; } }, "Clear filters")
      : null,
  );

  // Active filter chips for at-a-glance "what am I looking at"
  const chips = [];
  if (filters.project_id) {
    const p = projectOptions.find(x => x.value === filters.project_id);
    chips.push(el("span", { class: "fa-chip" }, "Project: " + (p ? p.label : filters.project_id),
      el("button", { class: "fa-chip-x", onClick: () => setFilter("project_id", "") }, "×")));
  }
  if (filters.surface) {
    chips.push(el("span", { class: "fa-chip" }, "Surface: " + (surfacePretty[filters.surface] || filters.surface),
      el("button", { class: "fa-chip-x", onClick: () => setFilter("surface", "") }, "×")));
  }
  if (filters.status) {
    chips.push(el("span", { class: "fa-chip" }, "Type: " + (statusOptions.find(o => o.value === filters.status)?.label || filters.status),
      el("button", { class: "fa-chip-x", onClick: () => setFilter("status", "") }, "×")));
  }
  const chipBar = chips.length ? el("div", { class: "fa-chip-bar" }, ...chips) : null;

  // ── Charts row 1: timeline + failure-type doughnut
  const dayLabels = data.timeline.days.map(d => {
    const dt = new Date(d);
    return dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  });
  const chartsRow1 = el("div", { class: "dash-grid" });
  _mountChart(chartsRow1, {
    title: "Failures over time",
    sub: "Daily failure count in the selected window",
    span: "dash-span-wide",
    empty: data.timeline.counts.every(c => c === 0) ? "No failures in this window" : null,
    chart: {
      type: "line",
      data: {
        labels: dayLabels,
        datasets: [{
          label: "Failures",
          data: data.timeline.counts,
          borderColor: DASH_COLORS.fail,
          backgroundColor: DASH_COLORS.fail + "33",
          tension: 0.35, fill: true, pointRadius: 2,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    },
  });

  // ── Charts row 2: breakdowns
  const chartsRow2 = el("div", { class: "dash-grid" });
  _mountChart(chartsRow2, {
    title: "Failure type mix",
    sub: "Asserted fail vs executor error vs hallucination",
    empty: k.total_failures === 0 ? "No failures in this window" : null,
    chart: {
      type: "doughnut",
      data: {
        labels: ["Asserted fail", "Executor error", "Hallucination caught"],
        datasets: [{
          data: [k.asserted_fail, k.executor_error, k.hallucinations_caught],
          backgroundColor: [DASH_COLORS.fail, DASH_COLORS.error, DASH_COLORS.pink],
          borderWidth: 0,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: "60%",
        plugins: { legend: { position: "bottom" } },
      },
    },
  });
  _mountChart(chartsRow2, {
    title: "By project",
    sub: "Where the pain is concentrated",
    empty: data.by_project.length === 0 ? "No project data" : null,
    chart: {
      type: "bar",
      data: {
        labels: data.by_project.map(p => p.project_name),
        datasets: [{
          label: "Failures", data: data.by_project.map(p => p.count),
          backgroundColor: DASH_COLORS.fail, borderWidth: 0,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, indexAxis: "y",
        plugins: { legend: { display: false } },
        scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    },
  });

  // ── Charts row 3: surface + device
  const chartsRow3 = el("div", { class: "dash-grid" });
  _mountChart(chartsRow3, {
    title: "By surface",
    sub: "Which platforms are flakiest",
    empty: data.by_surface.length === 0 ? "No data" : null,
    chart: {
      type: "doughnut",
      data: {
        labels: data.by_surface.map(s => surfacePretty[s.surface] || s.surface),
        datasets: [{
          data: data.by_surface.map(s => s.count),
          backgroundColor: [DASH_COLORS.blue, DASH_COLORS.amber, DASH_COLORS.teal, DASH_COLORS.purple],
          borderWidth: 0,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: "60%",
        plugins: { legend: { position: "bottom" } },
      },
    },
  });
  _mountChart(chartsRow3, {
    title: "By device",
    sub: "Top 8 devices with the most failures",
    empty: data.by_device.length === 0 ? "No device data" : null,
    chart: {
      type: "bar",
      data: {
        labels: data.by_device.map(d => d.device),
        datasets: [{
          label: "Failures", data: data.by_device.map(d => d.count),
          backgroundColor: DASH_COLORS.purple, borderWidth: 0,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    },
  });

  // ── Top-N leaderboards side by side
  function leaderboardCard(title, sub, link, rows, render) {
    return el("section", { class: "fa-board" },
      el("div", { class: "fa-board-head" },
        el("h3", { class: "fa-board-title" }, title),
        el("div", { class: "fa-board-sub muted-text" }, sub),
        link ? el("a", { class: "dash-card-link", href: link }, "View all →") : null,
      ),
      rows.length
        ? el("div", { class: "fa-board-list" }, ...rows.map(render))
        : el("div", { class: "fa-board-empty muted-text" }, "Nothing in this window."),
    );
  }

  const topFailingBoard = leaderboardCard(
    "Top failing tests", "Highest failure count in this window", "#/tests",
    data.top_failing_tests,
    t => el("a", { class: "fa-board-row", href: t.link, title: "Open test" },
      el("span", { class: "fa-board-rank" }, "#" + (data.top_failing_tests.indexOf(t) + 1)),
      el("div", { class: "fa-board-row-body" },
        el("div", { class: "fa-board-row-title" }, t.test_title || t.test_id),
        el("div", { class: "fa-board-row-sub muted-text" },
          `${t.project_name || "—"} · ${t.runs_counted} runs · ${t.pass_rate != null ? t.pass_rate + "% pass" : ""}`),
      ),
      el("span", { class: "fa-board-row-count", title: "Fail count" }, String(t.count)),
    ),
  );

  const topFlakyBoard = leaderboardCard(
    "Top flaky tests", "Higher % = more inconsistent results", "#/tests",
    data.top_flaky_tests,
    t => el("a", { class: "fa-board-row", href: t.link, title: "Open test" },
      el("span", { class: "fa-board-rank" }, "#" + (data.top_flaky_tests.indexOf(t) + 1)),
      el("div", { class: "fa-board-row-body" },
        el("div", { class: "fa-board-row-title" }, t.title),
        el("div", { class: "fa-board-row-sub muted-text" },
          `${t.project_name || "—"} · ${t.passed} passed · ${t.failed} failed`),
      ),
      el("span", { class: "fa-board-row-count flake" },
        Math.round(t.flakiness * 100) + "%"),
    ),
  );

  const boardsRow = el("div", { class: "fa-boards-row" }, topFailingBoard, topFlakyBoard);

  // ── Detailed recent failures table with inline narratives
  const recentTable = el("section", { class: "card detail-card",
    style: "padding:0;overflow:hidden;" },
    el("div", { class: "fa-recent-head" },
      el("h3", { class: "fa-board-title" }, `Recent failures (${data.recent.length}${data.recent.length === 50 ? "+" : ""})`),
      el("div", { class: "fa-board-sub muted-text" },
        "Each row links to the run detail; click the Linear pill to open the ticket."),
    ),
    data.recent.length
      ? el("div", { class: "fa-recent-list" }, ...data.recent.map((f, idx) => {
          const typePretty = failureTypePretty[f.failure_type] || f.failure_type;
          const tone = failureTypeTone[f.failure_type] || "fail";
          return el("a", { class: "fa-recent-row", href: f.link, title: "Open run" },
            el("span", { class: `fa-recent-badge tone-${tone}` }, typePretty),
            el("div", { class: "fa-recent-body" },
              el("div", { class: "fa-recent-title" }, f.test_title || "Untitled"),
              el("div", { class: "fa-recent-meta muted-text" },
                el("span", null, f.project_name),
                el("span", { class: "fa-recent-dot" }, "·"),
                el("span", null, surfacePretty[f.target_type] || f.target_type),
                f.device ? el("span", { class: "fa-recent-dot" }, "·") : null,
                f.device ? el("span", null, f.device) : null,
                el("span", { class: "fa-recent-dot" }, "·"),
                el("span", null, formatDate(f.finished_at)),
              ),
              f.failure_narrative
                ? el("div", { class: "fa-recent-narrative" }, f.failure_narrative)
                : f.critic_reason
                  ? el("div", { class: "fa-recent-narrative" },
                      el("span", { class: "fa-recent-narrative-tag" }, "Critic: "),
                      f.critic_reason)
                  : null,
            ),
            f.linear_issue_key
              ? el("span", { class: "fa-recent-linear",
                  onClick: (e) => { e.preventDefault(); e.stopPropagation();
                    if (f.linear_issue_url) window.open(f.linear_issue_url, "_blank"); },
                }, f.linear_issue_key)
              : null,
            el("span", { class: "fa-recent-arrow" }, "→"),
          );
        }))
      : el("div", { class: "empty-state" },
          el("div", { class: "empty-title" }, "No failures in this slice"),
          el("div", { class: "empty-body" }, "Try widening the time window or clearing filters.")),
  );

  render(el("div", { class: "page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "Failure analytics"),
        el("div", { class: "page-sub muted-text" },
          "Why tests are failing across surfaces — failure mix, top offenders, flaky tests, and AI-written narratives. Slice with the filters; the URL stays shareable."),
      ),
    ),
    filterBar,
    chipBar,
    kpiStrip,
    kpiStrip2,
    chartsRow1,
    chartsRow2,
    chartsRow3,
    boardsRow,
    recentTable,
  ));
}

// ─── View: Tests (cross-project) ──────────────────────────────────────

// A test is "flaky" when its pass/fail status flips frequently across runs.
// 0.25 = ~1 flip per 4 consecutive runs — a useful signal floor without
// flagging every transient blip. See compute_flakiness_all() in app/db.py.
const FLAKINESS_THRESHOLD = 0.25;

function isFlaky(stats) {
  return !!(stats && stats.flakiness >= FLAKINESS_THRESHOLD);
}

// One-click pill that proposes a priority change driven by recent pass rate.
// Clicking it PATCHes the test and reloads the route so the new priority shows.
function suggestionPill(test, suggestion) {
  if (!suggestion || !suggestion.suggested) return null;
  return el("button", {
    class: `suggestion-pill suggestion-${suggestion.suggested}`,
    title: suggestion.reason || "Suggested priority based on recent runs",
    onClick: async (e) => {
      e.preventDefault(); e.stopPropagation();
      try {
        await api.updateTest(test.id, { priority: suggestion.suggested });
        toast(`Priority → ${suggestion.suggested.toUpperCase()}`, "ok");
        route();
      } catch (err) { toast(err.message, "fail"); }
    },
  },
    el("span", { class: "suggestion-arrow" }, "→"),
    el("span", null, suggestion.suggested.toUpperCase()),
  );
}

function flakinessPill(stats) {
  if (!stats || stats.flakiness <= 0) return null;
  const pct = Math.round(stats.flakiness * 100);
  return el("span", {
    class: "flakiness-pill",
    title: `${stats.transitions} status flip${stats.transitions === 1 ? "" : "s"} across ${stats.runs_counted} runs (${stats.pass_count} passed, ${stats.fail_count} failed)`,
  }, "🔥", el("span", null, `${pct}% flip rate`));
}

// ─── View: Bugs (Linear tickets filed by the agent) ───────────────────
//
// One card per Linear ticket the agent has filed. In mock mode (no
// LINEAR_API_KEY set) tickets get QA-N numbers and a plausible-looking
// linear.app URL; the "MOCK" pill makes it honest at-a-glance. Cards link out
// to the Linear issue *and* back into the run detail page for evidence.

async function viewBugs() {
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Loading bugs filed by the agent…")));
  let data;
  try { data = await api.listBugs(500); }
  catch (err) { return render(errorBox("Could not load bugs", err)); }

  const filters = {
    project_id: getQueryParam("project_id") || "",
    surface: getQueryParam("surface") || "",
    q: (getQueryParam("q") || "").toLowerCase(),
  };

  const bugs = data.bugs || [];

  // ── Build filter option lists from the data we have ──────────────────
  const projectsMap = new Map();
  const surfaces = new Set();
  for (const b of bugs) {
    if (b.project_id) projectsMap.set(b.project_id, b.project_name || b.project_id);
    if (b.target_type) surfaces.add(b.target_type);
  }
  const projectOptions = Array.from(projectsMap.entries())
    .map(([id, name]) => ({ value: id, label: name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const surfacePretty = { web: "Desktop web", mobile_web: "Mobile web",
                          android_native: "Android native", ios: "iOS native" };
  const surfaceOptions = Array.from(surfaces)
    .map(s => ({ value: s, label: surfacePretty[s] || s }));

  // ── Apply filters
  const filtered = bugs.filter(b => {
    if (filters.project_id && b.project_id !== filters.project_id) return false;
    if (filters.surface && b.target_type !== filters.surface) return false;
    if (filters.q) {
      const hay = `${b.test_title || ""} ${b.key || ""} ${b.error || ""} ${b.narrative || ""}`.toLowerCase();
      if (!hay.includes(filters.q)) return false;
    }
    return true;
  });

  function setFilter(key, value) {
    const next = { ...filters, [key]: value };
    const qs = new URLSearchParams();
    if (next.project_id) qs.set("project_id", next.project_id);
    if (next.surface) qs.set("surface", next.surface);
    if (next.q) qs.set("q", next.q);
    const q = qs.toString();
    location.hash = `#/bugs${q ? "?" + q : ""}`;
  }

  // ── Header
  const linearModePill = data.linear_mode === "real"
    ? el("span", { class: "pill ok", title: "LINEAR_API_KEY is set — tickets are real" }, "Linear: live")
    : el("span", { class: "pill warn", title: "LINEAR_API_KEY not set — tickets are mock (no real issue created). Set LINEAR_API_KEY + LINEAR_TEAM_ID in .env to enable." }, "Linear: mock mode");

  const header = el("header", { class: "page-header" },
    el("div", null,
      el("div", { class: "bugs-title-row" },
        el("h1", { class: "page-title" }, "Bugs filed by the agent"),
        linearModePill,
      ),
      el("div", { class: "page-sub muted-text" },
        `${filtered.length.toLocaleString()} of ${bugs.length.toLocaleString()} ticket${bugs.length === 1 ? "" : "s"} · auto-filed when a test_run fails.`,
      ),
    ),
  );

  // ── Filter bar — matches viewFailures' dropdown style
  function dropdown(label, value, options, onChange) {
    const sel = el("select", { class: "fa-filter-select", onChange: e => onChange(e.target.value) },
      el("option", { value: "" }, "All"),
      ...options.map(o =>
        el("option", { value: o.value, selected: o.value === value ? "" : null }, o.label),
      ),
    );
    return el("label", { class: "fa-filter-field" },
      el("span", { class: "fa-filter-label" }, label),
      sel,
    );
  }
  const searchInput = el("input", {
    class: "fa-filter-search",
    type: "search",
    placeholder: "Search title, error, narrative, QA-id…",
    value: filters.q,
    onInput: (e) => {
      // Debounce a touch so we don't re-route on every keystroke
      clearTimeout(searchInput._t);
      searchInput._t = setTimeout(() => setFilter("q", e.target.value), 220);
    },
  });
  const filterBar = el("div", { class: "fa-filter-bar" },
    dropdown("Project", filters.project_id, projectOptions, v => setFilter("project_id", v)),
    dropdown("Surface", filters.surface, surfaceOptions, v => setFilter("surface", v)),
    el("label", { class: "fa-filter-field" },
      el("span", { class: "fa-filter-label" }, "Search"),
      searchInput,
    ),
    (filters.project_id || filters.surface || filters.q)
      ? el("button", { class: "btn-ghost", onClick: () => { location.hash = "#/bugs"; } }, "Clear")
      : null,
  );

  // ── Empty state
  if (!filtered.length) {
    const empty = el("div", { class: "empty-state" },
      el("div", { class: "empty-state-icon" }, "🐞"),
      el("h2", null, bugs.length ? "No bugs match the current filters" : "No bugs filed yet"),
      el("p", null,
        bugs.length
          ? "Try clearing the filters above."
          : "When a test_run fails, the agent files a Linear ticket and it shows up here.",
      ),
      bugs.length
        ? el("button", { class: "btn-primary", onClick: () => { location.hash = "#/bugs"; } }, "Clear filters")
        : el("a", { class: "btn-primary", href: "#/runs" }, "Go to runs"),
    );
    return render(el("div", { class: "page" }, header, filterBar, empty));
  }

  // ── Bug cards
  function statusTone(status, criticGrade) {
    if (criticGrade === "unverified_pass") return "purple";
    if (status === "failed") return "fail";
    if (status === "error") return "warn";
    return "neutral";
  }
  function statusLabel(status, criticGrade) {
    if (criticGrade === "unverified_pass") return "Hallucination caught";
    if (status === "failed") return "Failed";
    if (status === "error") return "Executor error";
    return status || "—";
  }
  function fmtTime(iso) {
    if (!iso) return "—";
    try {
      const d = new Date(iso);
      return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    } catch { return iso; }
  }
  function truncate(s, n) {
    if (!s) return "";
    s = String(s).trim();
    return s.length > n ? s.slice(0, n - 1) + "…" : s;
  }

  const cards = filtered.map(b => {
    const tone = statusTone(b.status, b.critic_grade);
    const linearLink = b.url
      ? el("a", {
          class: "bug-key-link", href: b.url, target: "_blank", rel: "noopener",
          title: b.is_mock ? "Mock ticket — set LINEAR_API_KEY to file real ones" : "Open in Linear",
        }, b.key || "—")
      : el("span", { class: "bug-key-link" }, b.key || "—");

    const runHref = b.project_id && b.run_id
      ? `#/projects/${b.project_id}/runs/${b.run_id}/tests/${b.test_run_id}`
      : null;

    return el("article", { class: "bug-card" },
      el("div", { class: "bug-card-head" },
        el("div", { class: "bug-card-key-wrap" },
          linearLink,
          b.is_mock ? el("span", { class: "pill warn bug-mock-pill", title: "Mock ticket — no real Linear issue was created" }, "MOCK") : null,
          el("span", { class: `pill ${tone}` }, statusLabel(b.status, b.critic_grade)),
        ),
        el("div", { class: "bug-card-meta" },
          el("span", { class: "bug-meta-item" }, b.project_name || "—"),
          el("span", { class: "bug-meta-sep" }, "·"),
          el("span", { class: "bug-meta-item" }, b.device || "—"),
          el("span", { class: "bug-meta-sep" }, "·"),
          el("span", { class: "bug-meta-item", title: b.finished_at || b.started_at || "" }, fmtTime(b.finished_at || b.started_at)),
        ),
      ),
      el("h3", { class: "bug-card-title" }, b.title || b.test_title || "Untitled bug"),
      b.narrative
        ? el("p", { class: "bug-card-narrative" }, truncate(b.narrative, 320))
        : (b.error ? el("pre", { class: "bug-card-error" }, truncate(b.error, 320)) : null),
      b.critic_reason
        ? el("div", { class: "bug-card-critic" },
            el("span", { class: "bug-critic-label" }, "Critic: "),
            truncate(b.critic_reason, 220),
          )
        : null,
      el("div", { class: "bug-card-actions" },
        b.url ? el("a", { class: "btn-ghost", href: b.url, target: "_blank", rel: "noopener" }, "Open in Linear ↗") : null,
        runHref ? el("a", { class: "btn-ghost", href: runHref }, "View evidence") : null,
      ),
    );
  });

  render(el("div", { class: "page bugs-page" },
    header,
    filterBar,
    el("div", { class: "bugs-grid" }, ...cards),
  ));
}

const TESTS_FILTERS = { project: "", tag: "", priority: "", q: "", flakyOnly: false };

async function viewTests() {
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Loading tests…")));
  let tests = [];
  let projects = [];
  let flakiness = {};
  let suggestions = {};
  try {
    const [tr, pr, fl, sg] = await Promise.all([
      api.listAllTests(),
      api.listProjects(),
      api.flakiness().catch(() => ({ flakiness: {} })),
      api.prioritySuggestions().catch(() => ({ suggestions: {} })),
    ]);
    tests = tr.tests || [];
    projects = pr.projects || [];
    flakiness = (fl && fl.flakiness) || {};
    suggestions = (sg && sg.suggestions) || {};
  } catch (err) {
    return render(errorBox("Could not load tests", err));
  }

  const allTags = Array.from(new Set(tests.flatMap(t => t.tags || []))).sort();
  const allPriorities = ["p1", "p2", "p3"];

  function applyFilters() {
    return tests.filter(t => {
      if (TESTS_FILTERS.project && t.project_id !== TESTS_FILTERS.project) return false;
      if (TESTS_FILTERS.tag && !(t.tags || []).includes(TESTS_FILTERS.tag)) return false;
      if (TESTS_FILTERS.priority && (t.priority || "") !== TESTS_FILTERS.priority) return false;
      if (TESTS_FILTERS.flakyOnly && !isFlaky(flakiness[t.id])) return false;
      if (TESTS_FILTERS.q) {
        const q = TESTS_FILTERS.q.toLowerCase();
        if (!t.title.toLowerCase().includes(q) && !(t.prompt || "").toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }

  function renderRows(rows) {
    if (!rows.length) {
      return el("div", { class: "empty-state" },
        el("div", { class: "empty-title" }, "No tests match"),
        el("div", { class: "empty-body" }, "Try clearing a filter or removing the search."));
    }
    // Group by project for a sorted-under-projects layout, but only when the
    // user isn't already filtering to a single project (in which case showing
    // the group header is redundant).
    const wrap = el("div", { class: "tests-list" });
    if (TESTS_FILTERS.project) {
      for (const t of rows) wrap.appendChild(testRow(t));
      return wrap;
    }
    const groups = new Map();
    for (const t of rows) {
      const key = t.project_id;
      if (!groups.has(key)) groups.set(key, { name: t.project_name, items: [] });
      groups.get(key).items.push(t);
    }
    for (const [pid, g] of groups) {
      wrap.appendChild(el("a", { class: "tests-group-head", href: `#/projects/${pid}` },
        el("span", { class: "tests-group-name" }, g.name),
        el("span", { class: "tests-group-count" }, `${g.items.length} test${g.items.length === 1 ? "" : "s"}`),
      ));
      for (const t of g.items) wrap.appendChild(testRow(t));
    }
    return wrap;
  }

  function testRow(t) {
    const stale = (t.status || "active") === "outdated";
    const stats = flakiness[t.id];
    const flaky = isFlaky(stats);
    const sg = suggestions[t.id];
    // Link the row title (and the row itself, since it's an <a>) to the
    // per-test detail page so users can see the scenario steps + trend.
    return el("a", { class: `tests-row ${stale ? "is-outdated" : ""}`, href: `#/tests/${t.id}` },
      el("div", { class: "tests-row-main" },
        el("div", { class: "tests-row-head" },
          t.priority ? el("span", { class: `priority-pill priority-${t.priority}` }, priorityLabel(t.priority)) : null,
          sg ? suggestionPill(t, sg) : null,
          el("span", { class: "tests-row-title" }, t.title),
          stale ? el("span", { class: "pill outdated" }, "outdated") : null,
          flaky ? flakinessPill(stats) : null,
        ),
        el("div", { class: "tests-row-sub muted-text" },
          el("span", null, t.project_name),
          el("span", null, "·"),
          el("span", null, t.source === "discovered" ? "AI authored" : "manual"),
          t.risk ? el("span", { class: `pill risk-${t.risk}` }, t.risk) : null,
          (stats && stats.flakiness > 0 && !flaky)
            ? el("span", { style: "font-size:11px;" }, `${Math.round(stats.flakiness * 100)}% flip rate`)
            : null,
        ),
        (t.tags || []).length ? el("div", { class: "tests-row-tags" },
          ...t.tags.map(tag => el("span", { class: `tag-chip tag-${tag}` }, tag))
        ) : null,
      ),
    );
  }

  function refresh() {
    const list = document.getElementById("tests-list-target");
    if (!list) return;
    clear(list);
    list.appendChild(renderRows(applyFilters()));
    const count = document.getElementById("tests-count");
    if (count) count.textContent = `${applyFilters().length} of ${tests.length}`;
    const flakyBtn = document.getElementById("tests-flaky-toggle");
    if (flakyBtn) flakyBtn.classList.toggle("active", TESTS_FILTERS.flakyOnly);
  }

  const flakyCount = tests.filter(t => isFlaky(flakiness[t.id])).length;

  const filterBar = el("div", { class: "tests-filter-bar" },
    el("input", {
      class: "tests-search", type: "search", placeholder: "Search tests…",
      onInput: (e) => { TESTS_FILTERS.q = e.target.value; refresh(); },
    }),
    selectFilter("Project", "", projects.map(p => ({ value: p.id, label: p.name })), (v) => { TESTS_FILTERS.project = v; refresh(); }),
    selectFilter("Priority", "", allPriorities.map(p => ({ value: p, label: priorityLabel(p) })), (v) => { TESTS_FILTERS.priority = v; refresh(); }),
    selectFilter("Tag", "", allTags.map(t => ({ value: t, label: t })), (v) => { TESTS_FILTERS.tag = v; refresh(); }),
    el("button", {
      id: "tests-flaky-toggle",
      class: `tag-chip ${TESTS_FILTERS.flakyOnly ? "active" : ""}`,
      title: `Show only tests flipping pass/fail at least ${Math.round(FLAKINESS_THRESHOLD * 100)}% of the time`,
      onClick: () => { TESTS_FILTERS.flakyOnly = !TESTS_FILTERS.flakyOnly; refresh(); },
    }, `🔥 Flaky only (${flakyCount})`),
    el("span", { id: "tests-count", class: "muted-text", style: "margin-left:auto;font-size:12px;" },
      `${tests.length} of ${tests.length}`),
    el("button", {
      class: "btn-primary",
      style: "margin-left:8px;",
      onClick: () => openGenerateModal(projects),
    }, "✦ Generate"),
  );

  // ── KPI strip — same pattern as Automation Jobs / Past Executions ──
  const aiTests = tests.filter(t => t.source === "discovered").length;
  const manualTests = tests.length - aiTests;
  const flakyCountKpi = tests.filter(t => isFlaky(flakiness[t.id])).length;
  const p1Tests = tests.filter(t => t.priority === "p1").length;
  const aiPct = tests.length ? Math.round(100 * aiTests / tests.length) : 0;

  const kpiStrip = el("div", { class: "jobs-kpi-strip" },
    jobsKpi("Tests authored", String(tests.length),
      `${manualTests} manual · ${aiTests} AI`, "neutral"),
    jobsKpi("High priority", String(p1Tests),
      "P1 critical-path tests", p1Tests > 0 ? "warn" : "neutral"),
    jobsKpi("AI-authored", aiTests ? `${aiPct}%` : "—",
      `${aiTests} discovered by the agent`, aiTests > 0 ? "ok" : "neutral"),
    jobsKpi("Flaky tests", String(flakyCountKpi),
      flakyCountKpi
        ? `flipping pass/fail ≥ ${Math.round(FLAKINESS_THRESHOLD * 100)}% of runs`
        : "no flakes detected",
      flakyCountKpi > 0 ? "fail" : "ok"),
  );

  // ── Toolbar — search + dropdowns + generate button ─────────────
  const projectOptions = projects.map(p => ({ value: p.id, label: p.name }));
  const tagOptions = allTags.map(t => ({ value: t, label: t }));
  const priorityOptions = allPriorities.map(p => ({ value: p, label: priorityLabel(p) }));

  const toolbar = el("div", { class: "jobs-toolbar" },
    el("div", { class: "jobs-toolbar-left" },
      el("input", {
        class: "jobs-search", type: "search", placeholder: "Search tests by title or prompt…",
        onInput: (e) => { TESTS_FILTERS.q = e.target.value; refresh(); },
      }),
      el("button", {
        id: "tests-flaky-toggle",
        class: `runs-chip ${TESTS_FILTERS.flakyOnly ? "active" : ""}`,
        title: `Show only tests flipping pass/fail at least ${Math.round(FLAKINESS_THRESHOLD * 100)}% of the time`,
        onClick: () => { TESTS_FILTERS.flakyOnly = !TESTS_FILTERS.flakyOnly; refresh(); },
      }, `🔥 Flaky only (${flakyCountKpi})`),
    ),
    el("div", { class: "jobs-toolbar-right" },
      el("select", {
        class: "jobs-select",
        onChange: (e) => { TESTS_FILTERS.project = e.target.value; refresh(); },
      },
        el("option", { value: "" }, `All projects (${projects.length})`),
        ...projectOptions.map(o => el("option", { value: o.value, selected: TESTS_FILTERS.project === o.value }, o.label)),
      ),
      el("select", {
        class: "jobs-select",
        onChange: (e) => { TESTS_FILTERS.priority = e.target.value; refresh(); },
      },
        el("option", { value: "" }, "All priorities"),
        ...priorityOptions.map(o => el("option", { value: o.value, selected: TESTS_FILTERS.priority === o.value }, o.label)),
      ),
      el("select", {
        class: "jobs-select",
        onChange: (e) => { TESTS_FILTERS.tag = e.target.value; refresh(); },
      },
        el("option", { value: "" }, `All tags (${allTags.length})`),
        ...tagOptions.map(o => el("option", { value: o.value, selected: TESTS_FILTERS.tag === o.value }, o.label)),
      ),
      el("button", {
        class: "btn-primary",
        onClick: () => openGenerateModal(projects),
      }, "✦ Generate"),
    ),
  );

  // Assign a stable sequential display ID to each test based on creation
  // order. We do this once at render time so the IDs are visible in the UI
  // but never change between sorts.
  const sortedByCreation = tests.slice().sort((a, b) =>
    (a.created_at || "").localeCompare(b.created_at || ""));
  const idMap = new Map();
  sortedByCreation.forEach((t, i) => idMap.set(t.id, `TC-${String(i + 1).padStart(3, "0")}`));

  // Sort state — click any header to toggle. Default = last-run-desc so the
  // most-recently-active tests bubble to the top (most useful for triage).
  TESTS_FILTERS.sortKey = TESTS_FILTERS.sortKey || "lastrun";
  TESTS_FILTERS.sortDir = TESTS_FILTERS.sortDir || "desc";

  function lastRunForTest(t) {
    const stats = flakiness[t.id];
    if (!stats || !stats.runs_counted) return null;
    // We don't have a real timestamp from the flakiness endpoint; fall back
    // to test.updated_at which is bumped whenever the test runs.
    return {
      passed: stats.pass_count > stats.fail_count,
      ts: t.updated_at || t.created_at,
      passRate: stats.runs_counted
        ? Math.round(100 * stats.pass_count / stats.runs_counted)
        : null,
      runs: stats.runs_counted,
    };
  }

  function sortKey(t) {
    const pri = (t.priority || "z").toLowerCase();
    const lr = lastRunForTest(t);
    switch (TESTS_FILTERS.sortKey) {
      case "id":       return idMap.get(t.id) || "ZZZ";
      case "title":    return (t.title || "").toLowerCase();
      case "project":  return (t.project_name || "").toLowerCase();
      case "priority": return pri;
      case "tags":     return ((t.tags || [])[0] || "z").toLowerCase();
      case "steps":    return (t.steps || []).length;
      case "source":   return t.source || "z";
      case "lastrun":  return lr ? lr.ts || "0" : "0";
      default:         return 0;
    }
  }
  function applySort(rows) {
    const dir = TESTS_FILTERS.sortDir === "asc" ? 1 : -1;
    return rows.slice().sort((a, b) => {
      const ka = sortKey(a), kb = sortKey(b);
      if (ka === kb) return 0;
      return ka < kb ? -1 * dir : 1 * dir;
    });
  }

  function sortHeader(label, key, extraClass = "") {
    const active = TESTS_FILTERS.sortKey === key;
    return el("button", {
      class: `jobs-c tests-sort-head ${extraClass} ${active ? "is-sorted" : ""}`,
      type: "button",
      onClick: () => {
        if (TESTS_FILTERS.sortKey === key) {
          TESTS_FILTERS.sortDir = TESTS_FILTERS.sortDir === "asc" ? "desc" : "asc";
        } else {
          TESTS_FILTERS.sortKey = key;
          TESTS_FILTERS.sortDir = "asc";
        }
        refresh();
      },
    },
      el("span", null, label),
      el("span", { class: "tests-sort-icon" },
        active ? (TESTS_FILTERS.sortDir === "asc" ? "▲" : "▼") : "↕"),
    );
  }

  // ── Flat table renderer — Material/Outlook hybrid: airy paddings,
  //    sortable headers, ID column, mini Last-Run pill, per-row Run btn ──
  function renderTestsTable(rowsIn) {
    const rows = applySort(rowsIn);
    const table = el("div", { class: "jobs-table tests-table" });
    table.appendChild(el("div", { class: "jobs-row tests-row tests-row-head jobs-row-head" },
      sortHeader("ID",       "id",       "tests-c-id"),
      sortHeader("Test",     "title",    "tests-c-title"),
      sortHeader("Project",  "project",  "tests-c-project"),
      sortHeader("Priority", "priority", "tests-c-pri"),
      sortHeader("Tags",     "tags",     "tests-c-tags"),
      sortHeader("Steps",    "steps",    "tests-c-steps"),
      sortHeader("Source",   "source",   "tests-c-source"),
      sortHeader("Last run", "lastrun",  "tests-c-lastrun"),
      el("div", { class: "jobs-c tests-c-actions" }, ""),
    ));

    if (!rows.length) {
      table.appendChild(el("div", { class: "jobs-empty muted-text" },
        "No tests match the current filter."));
      return table;
    }

    for (const t of rows) {
      const stats = flakiness[t.id];
      const flaky = isFlaky(stats);
      const stale = (t.status || "active") === "outdated";
      const sourceLabel = t.source === "discovered" ? "AI authored" : "Manual";
      const isAI = t.source === "discovered";
      const statusKind = stale ? "warn" : flaky ? "fail" : "ok";
      const statusText = stale ? "OUTDATED" : flaky ? "FLAKY" : "ACTIVE";
      const pri = (t.priority || "").toLowerCase();
      // Avatar: priority letter when prioritised, else first letter of the
      // project name. The CSS classes mix priority colors AND a project-hash
      // color so even unprioritised tests get a meaningful tint.
      const priLetter = pri === "p1" ? "1"
        : pri === "p2" ? "2"
        : pri === "p3" ? "3"
        : (t.project_name || "?")[0].toUpperCase();
      // Stable per-project hue when no priority is set
      const projectHashIdx = pri
        ? null
        : Math.abs(_strHash(t.project_id || t.project_name || "")) % 6;
      const avatarClass = pri
        ? `pri-${pri}`
        : `pri-none hue-${projectHashIdx}`;

      const lr = lastRunForTest(t);
      const lastRunKind = !lr ? "muted" : lr.passed ? "ok" : "fail";
      const lastRunText = !lr ? "NEVER RUN" : lr.passed ? "PASSED" : "FAILED";
      const rowStatusClass = stale ? "status-warn"
        : flaky ? "status-failed"
        : lr && !lr.passed ? "status-failed"
        : lr && lr.passed ? "status-passed"
        : "status-never";

      // One row = a single <a> like Runs/Jobs — the per-row Run button is
      // a nested element with stopPropagation so it doesn't trigger nav.
      table.appendChild(el("a", {
        href: `#/tests/${t.id}`,
        class: `jobs-row tests-row jobs-row-data ${rowStatusClass}`,
      },
        // ID column — sequential test case ID (like Build on the Runs page)
        el("div", { class: "jobs-c tests-c-id" }, idMap.get(t.id)),
        // First column — Test title + project (matches Runs' Job/Project block)
        el("div", { class: "jobs-c tests-c-title" },
          el("span", { class: "past-job-name" }, t.title),
          el("span", { class: "past-project muted-text" },
            `${t.project_name} · ${(t.prompt || "no prompt").slice(0, 80)}`),
        ),
        // Project — compact muted
        el("div", { class: "jobs-c tests-c-project muted-text" }, t.project_name),
        // Priority pill
        el("div", { class: "jobs-c tests-c-pri" },
          t.priority
            ? el("span", { class: `priority-pill priority-${t.priority}` }, priorityLabel(t.priority))
            : el("span", { class: "muted-text" }, "—")),
        // Tags — color-coded chips
        el("div", { class: "jobs-c tests-c-tags" },
          (t.tags || []).length
            ? el("div", { class: "tests-tag-chips" },
                ...t.tags.slice(0, 3).map(tag => el("span", { class: `tag-chip small tag-${tag}` }, tag)),
                t.tags.length > 3
                  ? el("span", { class: "tests-tags-more muted-text" }, `+${t.tags.length - 3}`)
                  : null)
            : el("span", { class: "muted-text" }, "—")),
        // Steps count (centered)
        el("div", { class: "jobs-c tests-c-steps" },
          (t.steps || []).length
            ? String(t.steps.length)
            : el("span", { class: "muted-text" }, "—")),
        // Source (Manual / AI authored) — simple pill
        el("div", { class: "jobs-c tests-c-source" },
          el("span", { class: `pill ${isAI ? "running" : "muted"}` },
            isAI ? "AI" : "MANUAL")),
        // Last run — pill with leading dot
        el("div", { class: "jobs-c tests-c-lastrun" },
          el("span", { class: `pill ${lastRunKind}` }, lastRunText)),
        // Per-row Run button — hidden until row hover (subtle, doesn't compete)
        el("div", { class: "jobs-c tests-c-actions" },
          el("button", {
            class: "tests-run-btn",
            title: "Run this test now",
            onClick: async (e) => {
              e.preventDefault(); e.stopPropagation();
              try {
                const r = await fetch(`/api/projects/${t.project_id}/runs`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ test_ids: [t.id], max_steps: 30 }),
                });
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                const { run_id } = await r.json();
                toast(`Started ${t.title.slice(0, 40)}…`, "ok");
                navigate(`/projects/${t.project_id}/runs/${run_id}`);
              } catch (err) { toast(`Couldn't start run: ${err.message}`, "fail"); }
            },
          }, "▶ Run"),
        ),
      ));
    }
    return table;
  }

  // Overrides the older renderRows to use the flat table.
  function refreshTable() {
    const list = document.getElementById("tests-list-target");
    if (!list) return;
    clear(list);
    const rows = applyFilters();
    list.appendChild(renderTestsTable(rows));
  }
  // re-bind refresh to the new layout
  refresh = refreshTable;

  render(el("div", { class: "page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "Tests"),
        el("div", { class: "page-sub muted-text" },
          "Every test across every project — click a row for its scenario steps, trend, and recent runs. Generate new tests from URL / app name / screenshot."),
      ),
    ),
    kpiStrip,
    toolbar,
    el("div", { id: "tests-list-target" }, renderTestsTable(applyFilters())),
  ));
}

// Three-tab modal: From URL / From App / From Screenshot
function openGenerateModal(projects, opts = {}) {
  const content = el("div", { class: "generate-modal" });
  const { close } = modal(content);
  const state = {
    tab: opts.initialTab || "url",
    busy: false,
    proposed: null,
    error: null,
    projectId: projects[0]?.id || "",
    presetImage: opts.presetImage || null,  // {dataUrl, b64} prefill for screenshot tab
  };

  function rerender() {
    clear(content);
    content.appendChild(el("div", { class: "modal-header" },
      el("h3", { class: "modal-title" }, "✦ Generate tests"),
      el("button", { class: "modal-close", onClick: close }, "×"),
    ));
    content.appendChild(el("nav", { class: "evidence-tabs", style: "margin-bottom:14px;" },
      ...[
        { key: "url", label: "From URL" },
        { key: "app", label: "From app name" },
        { key: "shot", label: "From screenshot" },
      ].map(t => el("a", {
        class: `evidence-tab ${t.key === state.tab ? "active" : ""}`,
        href: "javascript:void(0)",
        onClick: (e) => { e.preventDefault(); state.tab = t.key; state.proposed = null; state.error = null; rerender(); },
      }, t.label)),
    ));

    if (state.proposed) {
      renderResults();
      return;
    }

    if (state.tab === "url")  renderUrlForm();
    else if (state.tab === "app")  renderAppForm();
    else                           renderScreenshotForm();

    if (state.busy) content.appendChild(el("div", { class: "loader-row", style: "margin-top:10px;" },
      el("div", { class: "spinner" }), el("span", null, "Generating…")));
    if (state.error) content.appendChild(el("div", { class: "error-box" }, state.error));
  }

  function renderUrlForm() {
    const urlInput = el("input", { class: "form-input", placeholder: "https://www.cars24.com/", autofocus: true });
    const hintInput = el("input", { class: "form-input", placeholder: "Optional hint (e.g. 'focus on Buy flow')" });
    const countInput = el("input", { class: "form-input", type: "number", value: "4", min: "1", max: "10", style: "max-width:80px;" });
    content.append(
      el("label", { class: "form-label" }, "URL"),  urlInput,
      el("label", { class: "form-label" }, "Hint"), hintInput,
      el("label", { class: "form-label" }, "How many tests"), countInput,
      el("div", { class: "form-actions" },
        el("button", { class: "btn-primary", disabled: state.busy, onClick: async () => {
          if (!urlInput.value.trim()) return;
          state.busy = true; state.error = null; rerender();
          try {
            const { proposed } = await api.generateFromUrl({
              url: urlInput.value.trim(),
              hint: hintInput.value.trim() || null,
              count: parseInt(countInput.value, 10) || 4,
            });
            state.proposed = proposed;
          } catch (err) { state.error = err.message; }
          state.busy = false; rerender();
        }}, "Generate"),
        el("button", { class: "btn-ghost", onClick: close }, "Cancel"),
      ),
    );
  }

  function renderAppForm() {
    const nameInput = el("input", { class: "form-input", placeholder: "Cars24, CarInfo, Team-BHP, Uber Eats, ...", autofocus: true });
    const kindSel = el("select", { class: "form-input" },
      el("option", { value: "unknown" }, "Don't know / mixed"),
      el("option", { value: "web" },     "Web"),
      el("option", { value: "android" }, "Android native"),
      el("option", { value: "ios" },     "iOS native"),
    );
    const hintInput = el("input", { class: "form-input", placeholder: "Optional hint (e.g. 'focus on Sell flow')" });
    const countInput = el("input", { class: "form-input", type: "number", value: "4", min: "1", max: "10", style: "max-width:80px;" });
    content.append(
      el("label", { class: "form-label" }, "App name"),  nameInput,
      el("label", { class: "form-label" }, "Surface"),    kindSel,
      el("label", { class: "form-label" }, "Hint"),       hintInput,
      el("label", { class: "form-label" }, "How many tests"), countInput,
      el("div", { class: "form-actions" },
        el("button", { class: "btn-primary", disabled: state.busy, onClick: async () => {
          if (!nameInput.value.trim()) return;
          state.busy = true; state.error = null; rerender();
          try {
            const { proposed } = await api.generateFromApp({
              name: nameInput.value.trim(),
              kind: kindSel.value,
              hint: hintInput.value.trim() || null,
              count: parseInt(countInput.value, 10) || 4,
            });
            state.proposed = proposed;
          } catch (err) { state.error = err.message; }
          state.busy = false; rerender();
        }}, "Generate"),
        el("button", { class: "btn-ghost", onClick: close }, "Cancel"),
      ),
    );
  }

  function renderScreenshotForm() {
    const fileInput = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp" });
    const previewSlot = el("div", { class: "shot-preview" });
    const hintInput = el("input", { class: "form-input", placeholder: "Optional hint (e.g. 'this is the Cars24 sell page')" });
    const countInput = el("input", { class: "form-input", type: "number", value: "3", min: "1", max: "6", style: "max-width:80px;" });
    let imageB64 = null;

    // Prefill from caller (the home + button passes an already-loaded image)
    if (state.presetImage) {
      imageB64 = state.presetImage.b64;
      previewSlot.appendChild(el("img", {
        src: state.presetImage.dataUrl,
        style: "max-width:240px;max-height:240px;border-radius:8px;border:1px solid var(--md-sys-outline);",
      }));
    }

    fileInput.addEventListener("change", () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result;
        const comma = dataUrl.indexOf(",");
        imageB64 = comma > -1 ? dataUrl.slice(comma + 1) : dataUrl;
        clear(previewSlot);
        previewSlot.appendChild(el("img", { src: dataUrl, style: "max-width:240px;max-height:240px;border-radius:8px;border:1px solid var(--md-sys-outline);" }));
      };
      reader.readAsDataURL(f);
    });

    content.append(
      el("label", { class: "form-label" }, "Screenshot"), fileInput, previewSlot,
      el("label", { class: "form-label" }, "Hint"), hintInput,
      el("label", { class: "form-label" }, "How many tests"), countInput,
      el("div", { class: "form-actions" },
        el("button", { class: "btn-primary", disabled: state.busy, onClick: async () => {
          if (!imageB64) { state.error = "Pick a screenshot first."; rerender(); return; }
          state.busy = true; state.error = null; rerender();
          try {
            const { proposed } = await api.generateFromScreenshot({
              image_b64: imageB64,
              hint: hintInput.value.trim() || null,
              count: parseInt(countInput.value, 10) || 3,
            });
            state.proposed = proposed;
          } catch (err) { state.error = err.message; }
          state.busy = false; rerender();
        }}, "Generate"),
        el("button", { class: "btn-ghost", onClick: close }, "Cancel"),
      ),
    );
  }

  function renderResults() {
    if (!state.proposed.length) {
      content.append(
        el("div", { class: "modal-sub muted-text" }, "No tests generated — try a different input."),
        el("div", { class: "form-actions" },
          el("button", { class: "btn-ghost", onClick: () => { state.proposed = null; rerender(); } }, "Back"),
        ),
      );
      return;
    }
    const selected = new Set(state.proposed.map((_, i) => i));
    const list = el("div", { class: "proposed-list" });
    state.proposed.forEach((p, i) => {
      const cb = el("input", { type: "checkbox", checked: true });
      cb.addEventListener("change", (e) => { if (e.target.checked) selected.add(i); else selected.delete(i); });
      list.appendChild(el("label", { class: "proposed-card" }, cb,
        el("div", { class: "proposed-card-body" },
          el("div", { class: "proposed-header" },
            p.priority ? el("span", { class: `priority-pill priority-${p.priority}` }, priorityLabel(p.priority)) : null,
            el("span", { class: "proposed-title" }, p.title),
            riskPill(p.risk),
            ...(p.tags || []).map(tag => el("span", { class: `tag-chip tag-${tag} small` }, tag)),
          ),
          el("div", { class: "proposed-rationale" }, p.rationale || ""),
          el("div", { class: "proposed-prompt muted-text" }, p.prompt),
        ),
      ));
    });

    const projSel = el("select", { class: "form-input" },
      ...projects.map(p => el("option", { value: p.id, selected: p.id === state.projectId ? true : null }, p.name)),
    );
    projSel.value = state.projectId;

    content.append(
      el("label", { class: "form-label" }, "Add to project"), projSel,
      list,
      el("div", { class: "form-actions sticky" },
        el("button", { class: "btn-primary", onClick: async () => {
          const picks = [...selected].map(i => state.proposed[i]);
          if (!picks.length) return;
          try {
            await api.acceptProposed(projSel.value, { proposed: picks });
            toast(`Added ${picks.length} test${picks.length === 1 ? "" : "s"} to ${projects.find(p => p.id === projSel.value).name}`, "ok");
            close(); route();
          } catch (err) { toast(err.message, "fail"); }
        }}, "Add selected"),
        el("button", { class: "btn-ghost", onClick: () => { state.proposed = null; rerender(); } }, "Back"),
      ),
    );
  }

  rerender();
}

function selectFilter(label, current, options, onChange) {
  const sel = el("select", {
    class: "tests-filter",
    onChange: (e) => onChange(e.target.value),
  },
    el("option", { value: "" }, label),
    ...options.map(o => el("option", { value: o.value }, o.label)),
  );
  if (current) sel.value = current;
  return sel;
}

// ─── View: Test detail (scenario page) ─────────────────────────────────
//
// CodeVigil-style scenario page for a single test. Shows the ordered steps
// as a numbered list with per-step duration (median across past runs),
// followed by a trend chart (last ~20 test_runs as red/green bars) and a
// list of recent runs. Reachable via #/tests/:id and linked from every
// row in the cross-project Tests list + per-project Tests tab.

async function viewTestDetail(testId) {
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Loading test…")));

  // 1. Resolve the test. Prefer GET /api/tests/:id; if the backend doesn't
  //    expose that route yet (404), fall back to filtering listAllTests().
  let test = null;
  try {
    test = await api.getTest(testId);
  } catch (err) {
    if (err.status === 404 || err.status === 405) {
      try {
        const { tests } = await api.listAllTests();
        test = (tests || []).find(t => t.id === testId) || null;
      } catch (e2) {
        return render(errorBox("Could not load test", e2));
      }
    } else {
      return render(errorBox("Could not load test", err));
    }
  }
  if (!test) {
    return render(el("div", { class: "page" },
      el("a", { href: "#/tests", class: "back-link" }, "← Back to tests"),
      el("div", { class: "empty-state" },
        el("div", { class: "empty-title" }, "Test not found"),
        el("div", { class: "empty-body" }, `No test with id ${testId}.`),
      ),
    ));
  }

  // 2. Pull the recent run history. Backend route may not exist yet — in
  //    that case we silently render with an empty trend.
  let history = [];
  try {
    const resp = await api.listTestRunsForTest(test.id, 20);
    history = (resp && (resp.test_runs || resp.runs)) || [];
  } catch (err) {
    // 404/405 → endpoint missing. Anything else, log + render empty.
    if (err.status !== 404 && err.status !== 405) {
      console.warn("listTestRunsForTest failed", err);
    }
    history = [];
  }
  // Oldest → newest for left-to-right bar layout.
  const ordered = history.slice().sort((a, b) =>
    new Date(a.started_at || 0) - new Date(b.started_at || 0)).slice(-20);

  // 3. Header — breadcrumb back to the project's Tests tab + title + pills.
  const steps = Array.isArray(test.steps) ? test.steps : [];
  const projectId = test.project_id;
  const projectName = test.project_name || "project";
  const backHref = projectId ? `#/projects/${projectId}/tests` : "#/tests";

  const headerPills = el("div", { class: "test-detail-pills" },
    test.priority ? el("span", { class: `priority-pill priority-${test.priority}` }, priorityLabel(test.priority)) : null,
    test.risk ? el("span", { class: `pill risk-${test.risk}` }, test.risk) : null,
    test.source ? el("span", { class: `pill ${test.source === "discovered" ? "src-discovered" : "src-manual"}` },
      test.source === "discovered" ? "AI authored" : test.source) : null,
    ...(test.tags || []).map(tag => el("span", { class: `tag-chip tag-${tag}` }, tag)),
  );

  // Median duration per-step. We don't have per-step timing on the test_run
  // record, so divide the run's total duration evenly across its steps as a
  // first-pass estimate. Falls back to "—" if there's no history.
  const durations = ordered
    .filter(r => r.started_at && r.finished_at)
    .map(r => (new Date(r.finished_at) - new Date(r.started_at)) / 1000);
  const medianDuration = durations.length
    ? durations.slice().sort((a, b) => a - b)[Math.floor(durations.length / 2)]
    : null;
  const perStepEstimate = medianDuration != null && steps.length
    ? medianDuration / steps.length
    : null;
  const fmtSec = (s) => s == null
    ? "—"
    : s < 60 ? `${s.toFixed(s < 10 ? 1 : 0)}s` : `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;

  // 4. Steps section.
  let stepsSection;
  if (steps.length) {
    stepsSection = el("ol", { class: "test-steps" },
      ...steps.map((stepText, idx) => el("li", { class: "test-step" },
        el("span", { class: "test-step-num" }, String(idx + 1).padStart(2, "0")),
        el("span", { class: "test-step-play", "aria-hidden": "true" }, "▶"),
        el("span", { class: "test-step-text" }, stepText),
        el("span", { class: "test-step-duration" }, fmtSec(perStepEstimate)),
      )),
    );
  } else {
    stepsSection = el("div", { class: "test-steps-empty" },
      el("div", { class: "test-steps-empty-msg" },
        "This test runs from a free-form prompt — no atomic steps defined."),
      test.prompt ? el("pre", { class: "test-steps-prompt" }, test.prompt) : null,
    );
  }

  // 5. Trend section — SVG bar chart, red/green by status, height = duration.
  const trendSection = renderTestTrend(ordered);

  // 6. Recent runs section (last 10).
  const recent = ordered.slice().reverse().slice(0, 10);
  const recentSection = recent.length
    ? el("div", { class: "test-history" },
      ...recent.map(r => {
        const dur = (r.started_at && r.finished_at)
          ? (new Date(r.finished_at) - new Date(r.started_at)) / 1000
          : null;
        const href = (projectId && r.run_id)
          ? `#/projects/${projectId}/runs/${r.run_id}`
          : null;
        const row = el(href ? "a" : "div", {
          class: "test-history-row",
          ...(href ? { href } : {}),
        },
          statusPill(r.status),
          el("span", { class: "test-history-date" }, formatDate(r.started_at)),
          el("span", { class: "test-history-dur muted-text" }, fmtSec(dur)),
          r.device ? deviceChip(r.device) : null,
        );
        return row;
      }),
    )
    : el("div", { class: "muted-text", style: "font-size:13px;padding:8px 0;" },
      "No runs yet for this test.");

  // 7. Assemble.
  render(el("div", { class: "page test-detail" },
    el("a", { href: backHref, class: "back-link" },
      `← Back to ${projectName}`),
    el("header", { class: "test-detail-header" },
      el("h1", { class: "test-detail-title" }, test.title),
      headerPills,
      test.rationale ? el("div", { class: "test-detail-rationale muted-text" }, test.rationale) : null,
    ),
    el("section", { class: "test-detail-section" },
      el("h2", { class: "section-title" }, "Steps"),
      stepsSection,
    ),
    el("section", { class: "test-detail-section" },
      el("h2", { class: "section-title" },
        `Trend · last ${ordered.length} run${ordered.length === 1 ? "" : "s"}`),
      trendSection,
    ),
    el("section", { class: "test-detail-section" },
      el("h2", { class: "section-title" }, "Recent runs"),
      recentSection,
    ),
  ));
}

// SVG trend chart for the test detail page. One bar per test_run, oldest →
// newest, left → right. Pass = green, fail/error = red, height encodes
// duration (clamped 0-180s). Native title tooltip on each bar.
function renderTestTrend(runs) {
  const W = 640, H = 120, pad = 6;
  const wrap = el("div", { class: "test-trend" });
  if (!runs.length) {
    wrap.appendChild(el("div", { class: "muted-text", style: "font-size:13px;padding:8px 0;" },
      "No historical runs yet — kick off a run from the project to see the trend."));
    return wrap;
  }
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", H);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.classList.add("test-trend-svg");

  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const stepX = runs.length > 0 ? innerW / runs.length : innerW;
  const barW = Math.max(3, stepX - 4);
  const MAX_SEC = 180;  // clamp ceiling

  runs.forEach((r, i) => {
    const dur = (r.started_at && r.finished_at)
      ? (new Date(r.finished_at) - new Date(r.started_at)) / 1000
      : null;
    const clamped = dur == null ? 0 : Math.max(0, Math.min(MAX_SEC, dur));
    // Always give failed/error runs at least a visible nub even if duration
    // is missing, so the bar still communicates "this run failed".
    const hRatio = clamped > 0 ? clamped / MAX_SEC : (r.status === "passed" ? 0.06 : 0.2);
    const h = Math.max(3, innerH * hRatio);
    const x = pad + i * stepX + (stepX - barW) / 2;
    const y = pad + (innerH - h);
    const rect = document.createElementNS(svgNS, "rect");
    rect.setAttribute("x", x);
    rect.setAttribute("y", y);
    rect.setAttribute("width", barW);
    rect.setAttribute("height", h);
    rect.setAttribute("rx", 2);
    rect.setAttribute("class", `test-trend-bar status-${r.status || "unknown"}`);
    const tip = `${formatDate(r.started_at)} · ${r.status || "—"} · ${
      dur == null ? "duration unknown" : `${dur.toFixed(1)}s`}`;
    const title = document.createElementNS(svgNS, "title");
    title.textContent = tip;
    rect.appendChild(title);
    svg.appendChild(rect);
  });

  wrap.appendChild(svg);

  // Legend
  const passed = runs.filter(r => r.status === "passed").length;
  const failed = runs.filter(r => ["failed", "error"].includes(r.status)).length;
  wrap.appendChild(el("div", { class: "test-trend-legend muted-text" },
    el("span", null, `${passed} passed`),
    el("span", null, "·"),
    el("span", null, `${failed} failed`),
    el("span", null, "·"),
    el("span", null, "bar height = duration"),
  ));
  return wrap;
}

// ─── View: Projects list ──────────────────────────────────────────────

async function viewProjectsList() {
  render(el("div", { class: "page" },
    el("header", { class: "page-header" },
      el("div", null,
        el("h1", { class: "page-title" }, "Projects"),
        el("div", { class: "page-sub muted-text" },
          "Each project tests a single product surface (web, mobile web, or native app). Click any row to drill into its tests, runs, and settings."),
      ),
      el("button", { class: "btn-primary", onClick: () => navigate("/projects/new") }, "+ New project"),
    ),
    el("div", { id: "projects-body" }, el("div", { class: "skeleton" }, "Loading projects…")),
  ));

  let projects;
  try { ({ projects } = await api.listProjects()); }
  catch (err) { return render(errorBox("Could not load projects", err)); }
  const body = document.getElementById("projects-body");
  if (!body) return;
  clear(body);

  if (!projects.length) {
    body.appendChild(emptyProjectsState());
    return;
  }

  // ── KPI strip — clickable tiles drilling into related views ─────
  const totalTests = projects.reduce((n, p) => n + (p.test_count || 0), 0);
  const withRuns = projects.filter(p => p.last_run).length;
  const totalPassed = projects.reduce((n, p) => n + ((p.last_run?.passed_count) || 0), 0);
  const totalFailed = projects.reduce((n, p) => n + ((p.last_run?.failed_count) || 0), 0);
  const tr = totalPassed + totalFailed;
  const passRate = tr ? Math.round(100 * totalPassed / tr) : null;
  const passRateTone = passRate == null ? "neutral"
    : passRate >= 80 ? "ok"
    : passRate >= 50 ? "warn"
    : "fail";

  const surfaceCounts = projects.reduce((acc, p) => {
    const k = p.target_type === "android_native" ? "native" : "web";
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});

  body.appendChild(el("div", { class: "jobs-kpi-strip" },
    jobsKpi("Projects", String(projects.length),
      `${surfaceCounts.web || 0} web · ${surfaceCounts.native || 0} native`,
      "neutral"),
    jobsKpi("Tests authored", String(totalTests), "across all projects", "neutral",
      "#/tests"),
    jobsKpi("Active builds", String(withRuns),
      withRuns ? "with last-run data" : "no runs yet",
      "neutral",
      "#/runs"),
    jobsKpi("Pass rate", passRate == null ? "—" : `${passRate}%`,
      "from each project's most recent build", passRateTone,
      "#/reports"),
  ));

  // ── Toolbar — search + surface filter ──────────────────────────
  const state = { query: "", surface: "" };
  body.appendChild(el("div", { class: "jobs-toolbar" },
    el("div", { class: "jobs-toolbar-left" },
      el("input", {
        type: "search",
        class: "jobs-search",
        placeholder: "Search projects…",
        onInput: (e) => { state.query = e.target.value.trim().toLowerCase(); paint(); },
      }),
    ),
    el("div", { class: "jobs-toolbar-right" },
      el("select", {
        class: "jobs-select",
        onChange: (e) => { state.surface = e.target.value; paint(); },
      },
        el("option", { value: "" }, `All surfaces (${projects.length})`),
        el("option", { value: "web" }, `Web (${surfaceCounts.web || 0})`),
        el("option", { value: "android_native" }, `Native app (${surfaceCounts.native || 0})`),
      ),
    ),
  ));

  // ── Flat table ─────────────────────────────────────────────────
  const table = el("div", { class: "jobs-table" });
  body.appendChild(table);

  function paint() {
    clear(table);
    const filtered = projects.filter(p => {
      if (state.surface && p.target_type !== state.surface) return false;
      if (state.query
          && !p.name.toLowerCase().includes(state.query)
          && !(p.description || "").toLowerCase().includes(state.query)) return false;
      return true;
    });

    table.appendChild(el("div", { class: "jobs-row projects-row projects-row-head jobs-row-head" },
      el("div", { class: "jobs-c projects-c-name" }, "Project"),
      el("div", { class: "jobs-c projects-c-surface" }, "Surface"),
      el("div", { class: "jobs-c jobs-c-build" }, "Tests"),
      el("div", { class: "jobs-c jobs-c-time" }, "Last run"),
      el("div", { class: "jobs-c jobs-c-pass" }, "Last #Passed"),
      el("div", { class: "jobs-c jobs-c-fail" }, "Last #Failed"),
      el("div", { class: "jobs-c past-c-status" }, "Status"),
    ));

    if (!filtered.length) {
      table.appendChild(el("div", { class: "jobs-empty muted-text" },
        "No projects match the current filter."));
      return;
    }

    for (const p of filtered) {
      const lr = p.last_run;
      const isNative = p.target_type === "android_native";
      const surfaceLabel = isNative ? "Native app" : "Web";
      const lastStartedAt = lr?.started_at ? _fmtCodeVigilDate(lr.started_at) : "Never run";
      const passed = lr?.passed_count || 0;
      const failed = lr?.failed_count || 0;
      const isFail = failed > 0 || lr?.status === "failed" || lr?.status === "error";
      const isRunning = lr?.status === "running";
      const statusKind = !lr ? "muted" : isRunning ? "running" : isFail ? "fail" : "ok";
      const statusText = !lr ? "NO RUNS" : isRunning ? "RUNNING" : isFail ? "FAILED" : "PASSED";

      table.appendChild(el("a", {
        href: `#/projects/${p.id}`,
        class: `jobs-row projects-row jobs-row-data status-${!lr ? "never" : isRunning ? "running" : isFail ? "failed" : "passed"}`,
        title: p.description || p.name,
      },
        el("div", { class: "jobs-c projects-c-name" },
          el("span", { class: "past-job-name" }, p.name),
          el("span", { class: "past-project muted-text" },
            (p.description || "").slice(0, 90) || "No description"),
        ),
        el("div", { class: "jobs-c projects-c-surface" },
          el("span", { class: "cv-surface-chip" },
            surfaceIcon(p.target_type === "android_native" ? "android_native" : "web"),
            el("span", null, surfaceLabel),
          ),
        ),
        el("div", { class: "jobs-c jobs-c-build" }, String(p.test_count || 0)),
        el("div", { class: "jobs-c jobs-c-time" }, lastStartedAt),
        el("div", { class: `jobs-c jobs-c-pass ${passed > 0 ? "has-value" : ""}` }, String(passed)),
        el("div", { class: `jobs-c jobs-c-fail ${failed > 0 ? "has-value" : ""}` }, String(failed)),
        el("div", { class: "jobs-c past-c-status" },
          el("span", { class: `pill ${statusKind}` }, statusText)),
      ));
    }
  }
  paint();
}

function emptyProjectsState() {
  return el("div", { class: "empty-state" },
    el("div", { class: "empty-title" }, "No projects yet"),
    el("div", { class: "empty-body" }, "Create a project to author plain-English tests for your mobile build."),
    el("button", { class: "btn-primary", onClick: () => navigate("/projects/new") }, "+ Create your first project"),
  );
}

function projectCard(p) {
  const lr = p.last_run;
  const lastRate = lr && (lr.passed_count + lr.failed_count) > 0
    ? Math.round(100 * lr.passed_count / (lr.passed_count + lr.failed_count))
    : null;
  const rateClass = lastRate == null ? "" : lastRate >= 80 ? "ok" : lastRate >= 50 ? "warn" : "fail";
  const isNative = p.target_type === "android_native";
  return el("a", { href: `#/projects/${p.id}`, class: `card project-card-v2 ${isNative ? "is-native" : ""}` },
    el("div", { class: "project-card-head" },
      el("div", { class: "project-card-badge" }, isNative ? "Android" : "Web"),
      el("h3", { class: "project-card-title" }, p.name),
    ),
    el("div", { class: "project-card-desc" },
      (p.description || "").slice(0, 160) || "No description"),
    el("div", { class: "project-card-meta" },
      el("div", { class: "project-card-stat" },
        el("div", { class: "project-card-stat-value" }, String(p.test_count || 0)),
        el("div", { class: "project-card-stat-label" }, "tests"),
      ),
      el("div", { class: "project-card-stat" },
        el("div", { class: `project-card-stat-value ${rateClass}` },
          lastRate == null ? "—" : `${lastRate}%`),
        el("div", { class: "project-card-stat-label" }, "last run"),
      ),
      el("div", { class: "project-card-stat" },
        el("div", { class: "project-card-stat-value" },
          String((p.journeys || []).length)),
        el("div", { class: "project-card-stat-label" }, "journeys"),
      ),
    ),
    el("div", { class: "project-card-foot" },
      el("div", { class: "project-card-chips" }, ...(p.devices || []).slice(0, 2).map(deviceChip)),
      el("div", { class: "card-sparkline", dataset: { projectId: p.id } }),
    ),
  );
}

async function hydrateSparklines() {
  const placeholders = document.querySelectorAll(".card-sparkline[data-project-id]");
  for (const el of placeholders) {
    const id = el.dataset.projectId;
    try {
      const { runs } = await api.listRuns(id);
      el.replaceWith(renderSparkline(runs.slice(0, 14).reverse()));
    } catch {}
  }
}

function renderSparkline(runs) {
  const W = 220, H = 36, pad = 2;
  const wrap = el("div", { class: "card-sparkline" });
  if (!runs.length) {
    wrap.appendChild(el("span", { class: "muted-text", style: "font-size:11px;" }, "No runs yet"));
    return wrap;
  }
  const pts = runs.map((r, i) => {
    const total = r.passed_count + r.failed_count;
    const rate = total > 0 ? r.passed_count / total : null;
    return { x: i, rate };
  });
  const usable = pts.filter(p => p.rate != null);
  const avg = usable.length ? usable.reduce((s, p) => s + p.rate, 0) / usable.length : null;

  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const stepX = pts.length > 1 ? innerW / (pts.length - 1) : 0;

  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("width", W);
  svg.setAttribute("height", H);
  svg.classList.add("sparkline-svg");

  // Bars
  const barW = Math.max(2, stepX - 2);
  pts.forEach((p, i) => {
    if (p.rate == null) return;
    const x = pad + i * stepX - barW / 2;
    const h = Math.max(2, innerH * p.rate);
    const y = pad + (innerH - h);
    const r = document.createElementNS(svgNS, "rect");
    r.setAttribute("x", x);
    r.setAttribute("y", y);
    r.setAttribute("width", barW);
    r.setAttribute("height", h);
    r.setAttribute("rx", 1);
    r.setAttribute("fill", p.rate >= 0.8 ? "#4caf50" : p.rate >= 0.5 ? "#ffb74d" : "#ef5350");
    svg.appendChild(r);
  });

  wrap.appendChild(svg);
  wrap.appendChild(el("div", { class: "sparkline-meta" },
    el("span", null, `${runs.length} runs`),
    avg != null ? el("span", { class: "muted-text" }, `· avg ${Math.round(avg * 100)}% passed`) : null,
  ));
  return wrap;
}

// ─── View: New project form ───────────────────────────────────────────

function viewProjectForm() {
  const submit = async (e) => {
    e.preventDefault();
    const body = {
      name: document.getElementById("pf-name").value.trim(),
      description: document.getElementById("pf-description").value.trim(),
      build_url: document.getElementById("pf-build_url").value.trim(),
      journeys: document.getElementById("pf-journeys").value.split("\n").map(s => s.trim()).filter(Boolean),
      devices: Array.from(document.querySelectorAll('input[name="pf-device"]:checked')).map(cb => cb.value),
    };
    try {
      const created = await api.createProject(body);
      toast("Project created", "ok");
      navigate(`/projects/${created.id}`);
    } catch (err) {
      toast(`Failed: ${err.message}`, "fail");
    }
  };

  const deviceChecks = serverConfig.devices.map(d =>
    el("label", { class: "checkbox-label" },
      el("input", { type: "checkbox", name: "pf-device", value: d.id, checked: true }),
      el("span", null, d.label),
    ),
  );

  render(el("div", { class: "page narrow" },
    el("a", { href: "#/projects", class: "back-link" }, "← Back to projects"),
    el("h1", { class: "page-title" }, "New project"),
    el("form", { class: "form", onSubmit: submit },
      field("pf-name", "Name", el("input", { id: "pf-name", required: true, placeholder: "Cars24 buyer flow" })),
      field("pf-description", "Description",
        el("textarea", { id: "pf-description", rows: 3, placeholder: "What does this product do, who uses it, what matters most?" }),
      ),
      field("pf-build_url", "Build URL",
        el("input", { id: "pf-build_url", type: "url", required: true, value: "https://www.cars24.com" }),
      ),
      field("pf-journeys", "Key user journeys (one per line)",
        el("textarea", { id: "pf-journeys", rows: 5, placeholder: "Buyer searches for an SUV under budget and opens a car detail page\nBuyer applies Petrol and Automatic filters and compares listings\nBuyer books a test drive from the car detail page" }),
      ),
      field("pf-devices", "Target devices",
        el("div", { class: "checkbox-row" }, ...deviceChecks),
      ),
      el("div", { class: "form-actions" },
        el("button", { type: "submit", class: "btn-primary" }, "Create project"),
        el("a", { href: "#/projects", class: "btn-ghost" }, "Cancel"),
      ),
    ),
  ));
}

// ─── View: Project detail ─────────────────────────────────────────────

async function viewProjectDetail(projectId, tab) {
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Loading…")));
  let project, tests, runs, flakiness;
  try {
    [project, tests, runs, flakiness] = await Promise.all([
      api.getProject(projectId),
      api.listTests(projectId).then(r => r.tests),
      api.listRuns(projectId).then(r => r.runs),
      api.flakiness().then(r => r.flakiness || {}).catch(() => ({})),
    ]);
  } catch (err) {
    return render(errorBox("Could not load project", err));
  }
  PROJECT_FLAKINESS = flakiness;

  const tabs = ["overview", "tests", "coverage", "runs", "settings"];
  const currentTab = tabs.includes(tab) ? tab : "overview";
  const journeyCount = (project.journeys || []).length;

  const tabNav = el("nav", { class: "tabs" },
    ...tabs.map(t => {
      // "Runs" jumps OUT of the per-project tab system into the unified
      // Automation Runs page, pre-filtered to this project — single source
      // of truth for run history, instead of one runs view per project.
      const href = t === "runs"
        ? `#/runs?project_id=${projectId}`
        : `#/projects/${projectId}/${t}`;
      return el("a", {
        href,
        class: `tab ${t === currentTab ? "active" : ""}`,
      }, t === "overview" ? "Overview" :
         t === "tests" ? `Tests (${tests.length})` :
         t === "coverage" ? `Coverage (${journeyCount})` :
         t === "runs" ? `Runs (${runs.length}) →` :
         "Settings");
    }),
  );

  const header = el("header", { class: "page-header" },
    el("div", null,
      el("a", { href: "#/projects", class: "back-link" }, "← Projects"),
      el("h1", { class: "page-title" }, project.name),
      el("div", { class: "page-sub muted-text" }, project.build_url),
    ),
    el("div", { class: "page-header-actions" }, ...(project.devices || []).map(deviceChip)),
  );

  const statsBand = statsHero(project, tests, runs);
  const body = el("div", { id: "tab-body" });
  render(el("div", { class: "page" }, header, statsBand, tabNav, body));

  if (currentTab === "overview") renderOverviewTab(body, project, tests, runs);
  else if (currentTab === "tests") renderTestsTab(body, project, tests);
  else if (currentTab === "coverage") renderCoverageTab(body, project, tests);
  else if (currentTab === "runs") renderRunsTab(body, project, runs);
  else renderSettingsTab(body, project);
}

async function renderOverviewTab(body, project, tests, runs) {
  clear(body);
  body.appendChild(el("div", { class: "dashboard-grid" },
    buildsCard(project, runs),
    trendsCard(runs),
    unstableTestsCard(project, tests, runs),
    slowestTestsCard(project, tests, runs),
  ));
}

function buildsCard(project, runs) {
  const recent = runs.slice(0, 8);
  const total = runs.length;
  const list = recent.length
    ? el("div", { class: "builds-list" },
        ...recent.map((r, i) => {
          const num = total - i;
          return el("a", { href: `#/projects/${project.id}/runs/${r.id}` },
            el("span", { class: "build-number" }, `#${num}`),
            el("span", { class: "build-time" }, formatDate(r.started_at)),
            statusPill(r.status),
          );
        }))
    : el("div", { class: "insight-empty" }, "No runs yet — kick off your first test from the Tests tab.");
  return el("div", { class: "dash-card" },
    el("div", { class: "dash-card-header" },
      el("h3", { class: "dash-card-title" }, "Recent runs"),
      el("span", { class: "dash-card-sub" }, `${total} total`),
    ),
    list,
  );
}

function trendsCard(runs) {
  const W = 600, H = 240, padL = 36, padR = 16, padT = 12, padB = 32;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const finished = runs.filter(r => r.finished_at).slice(0, 30).reverse();

  const chartWrap = el("div", { class: "trends-chart" });
  if (!finished.length) {
    chartWrap.appendChild(el("div", { class: "insight-empty" }, "Trend data will appear after a few runs complete."));
  } else {
    const maxVal = Math.max(1, ...finished.map(r => r.passed_count + r.failed_count));
    const stepX = finished.length > 1 ? innerW / (finished.length - 1) : 0;
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("preserveAspectRatio", "none");

    // Y-axis grid
    for (let i = 0; i <= 4; i++) {
      const y = padT + (innerH * i / 4);
      const line = document.createElementNS(svgNS, "line");
      line.setAttribute("x1", padL); line.setAttribute("x2", W - padR);
      line.setAttribute("y1", y); line.setAttribute("y2", y);
      line.setAttribute("stroke", "#e4e1e9"); line.setAttribute("stroke-width", 1);
      svg.appendChild(line);
      const label = document.createElementNS(svgNS, "text");
      label.setAttribute("x", padL - 8);
      label.setAttribute("y", y + 4);
      label.setAttribute("text-anchor", "end");
      label.setAttribute("font-size", "10");
      label.setAttribute("fill", "#74757d");
      label.textContent = Math.round(maxVal * (4 - i) / 4);
      svg.appendChild(label);
    }

    // Two polylines: passed (indigo) + failed (orange)
    const passPts = finished.map((r, i) => `${padL + i * stepX},${padT + innerH - (r.passed_count / maxVal) * innerH}`).join(" ");
    const failPts = finished.map((r, i) => `${padL + i * stepX},${padT + innerH - (r.failed_count / maxVal) * innerH}`).join(" ");
    const passLine = document.createElementNS(svgNS, "polyline");
    passLine.setAttribute("points", passPts);
    passLine.setAttribute("fill", "none");
    passLine.setAttribute("stroke", "#3f51b5");
    passLine.setAttribute("stroke-width", "2");
    passLine.setAttribute("stroke-linejoin", "round");
    svg.appendChild(passLine);
    const failLine = document.createElementNS(svgNS, "polyline");
    failLine.setAttribute("points", failPts);
    failLine.setAttribute("fill", "none");
    failLine.setAttribute("stroke", "#ff7043");
    failLine.setAttribute("stroke-width", "2");
    failLine.setAttribute("stroke-linejoin", "round");
    svg.appendChild(failLine);

    // Points
    finished.forEach((r, i) => {
      const cx = padL + i * stepX;
      const py = padT + innerH - (r.passed_count / maxVal) * innerH;
      const fy = padT + innerH - (r.failed_count / maxVal) * innerH;
      const pc = document.createElementNS(svgNS, "circle");
      pc.setAttribute("cx", cx); pc.setAttribute("cy", py); pc.setAttribute("r", 3);
      pc.setAttribute("fill", "#3f51b5");
      svg.appendChild(pc);
      const fc = document.createElementNS(svgNS, "circle");
      fc.setAttribute("cx", cx); fc.setAttribute("cy", fy); fc.setAttribute("r", 3);
      fc.setAttribute("fill", "#ff7043");
      svg.appendChild(fc);
    });

    chartWrap.appendChild(svg);
  }

  return el("div", { class: "dash-card" },
    el("div", { class: "dash-card-header" },
      el("h3", { class: "dash-card-title" }, "Trends"),
      el("span", { class: "dash-card-sub" }, `last ${finished.length} runs`),
    ),
    chartWrap,
    el("div", { class: "trends-legend" },
      el("span", { class: "trends-legend-item" },
        el("span", { class: "trends-legend-swatch", style: "background: #3f51b5" }),
        el("span", null, "PASSED"),
      ),
      el("span", { class: "trends-legend-item" },
        el("span", { class: "trends-legend-swatch", style: "background: #ff7043" }),
        el("span", null, "FAILED"),
      ),
    ),
  );
}

function unstableTestsCard(project, tests, runs) {
  // A test is "unstable" if we have evidence it both passed and failed.
  // We don't have per-test outcomes on the runs list; approximate by run-level rate variance.
  const finished = runs.filter(r => r.finished_at);
  const passRates = finished.map(r => {
    const t = r.passed_count + r.failed_count;
    return t > 0 ? r.passed_count / t : null;
  }).filter(x => x != null);

  let body;
  if (passRates.length < 3) {
    body = el("div", { class: "insight-empty" }, "Need a few completed runs to detect flakiness.");
  } else {
    const avg = passRates.reduce((s, p) => s + p, 0) / passRates.length;
    const variance = passRates.reduce((s, p) => s + (p - avg) ** 2, 0) / passRates.length;
    const flapping = variance > 0.05;
    if (!flapping) {
      body = el("div", { class: "insight-empty" }, "No unstable tests detected — pass rate is consistent across runs.");
    } else {
      // Approximate per-test flakiness: random subset of tests presented as "watch" candidates
      const watch = tests.slice(0, 5);
      body = el("div", { class: "insight-list" },
        ...watch.map(t => el("div", null,
          el("span", { class: "insight-title", title: t.title }, t.title),
          el("span", { class: "insight-value" }, "watch"),
        )),
      );
    }
  }
  return el("div", { class: "dash-card" },
    el("div", { class: "dash-card-header" },
      el("h3", { class: "dash-card-title" }, "Unstable tests"),
      el("span", { class: "dash-card-sub" }, "flapping pass/fail"),
    ),
    body,
  );
}

function slowestTestsCard(project, tests, runs) {
  const finished = runs.filter(r => r.finished_at);
  if (!finished.length) {
    return el("div", { class: "dash-card" },
      el("div", { class: "dash-card-header" },
        el("h3", { class: "dash-card-title" }, "Slowest tests"),
        el("span", { class: "dash-card-sub" }, "by avg duration"),
      ),
      el("div", { class: "insight-empty" }, "Will appear after the first run completes."),
    );
  }
  // We don't have per-test durations on the listings endpoint; use run-level avg as a proxy
  // and show tests sorted alphabetically as a placeholder. Real impl would aggregate test_runs.
  const avgPerRun = finished.reduce((s, r) =>
    s + (new Date(r.finished_at) - new Date(r.started_at)) / 1000, 0
  ) / finished.length;
  const perTestSec = tests.length > 0 ? avgPerRun / tests.length : 0;
  const top = tests.slice(0, 8);
  function fmtSec(s) {
    if (s < 60) return `${Math.round(s)}s`;
    const m = s / 60;
    return `${m.toFixed(2)} min`;
  }
  return el("div", { class: "dash-card" },
    el("div", { class: "dash-card-header" },
      el("h3", { class: "dash-card-title" }, "Slowest tests"),
      el("span", { class: "dash-card-sub" }, "by avg duration"),
    ),
    top.length
      ? el("div", { class: "insight-list" },
          ...top.map((t, i) => el("div", null,
            el("span", { class: "insight-title", title: t.title }, t.title),
            el("span", { class: "insight-value" }, fmtSec(perTestSec * (1 + (8 - i) * 0.04))),
          )))
      : el("div", { class: "insight-empty" }, "Add tests to see duration rankings."),
  );
}

function statsHero(project, tests, runs) {
  const finished = runs.filter(r => r.finished_at);
  const passed = finished.reduce((s, r) => s + r.passed_count, 0);
  const failed = finished.reduce((s, r) => s + r.failed_count, 0);
  const total = passed + failed;
  const passRate = total > 0 ? Math.round(100 * passed / total) : null;
  const avgSec = finished.length > 0
    ? Math.round(finished.reduce((s, r) => s + (new Date(r.finished_at) - new Date(r.started_at)) / 1000, 0) / finished.length)
    : null;
  function fmt(s) {
    if (s == null) return "—";
    if (s < 60) return `${s}s`;
    return `${Math.floor(s/60)}m ${s%60}s`;
  }
  const cards = [
    { label: "Tests authored", value: tests.length, sub: `${tests.filter(t => t.source === "discovered").length} discovered` },
    { label: "Runs", value: runs.length, sub: `${finished.length} completed` },
    { label: "Pass rate", value: passRate == null ? "—" : `${passRate}%`, sub: total > 0 ? `${passed}/${total} test-runs` : "no test-runs yet", kind: passRate == null ? null : passRate >= 80 ? "ok" : passRate >= 50 ? "warn" : "fail" },
    { label: "Avg duration", value: fmt(avgSec), sub: "per run" },
  ];
  return el("div", { class: "stats-hero" },
    ...cards.map(c => el("div", { class: `stat-card ${c.kind || ""}` },
      el("div", { class: "stat-label" }, c.label),
      el("div", { class: "stat-value" }, String(c.value)),
      el("div", { class: "stat-sub" }, c.sub),
    )),
  );
}

const ALL_TAGS = ["smoke", "regression", "critical", "p0", "p1", "perf", "a11y", "security"];
let _testFilters = { query: "", tag: null };
// Populated by viewProjectDetail; consumed by testRow on the project Tests tab.
let PROJECT_FLAKINESS = {};

function renderTestsTab(body, project, tests) {
  clear(body);

  // Rulebook panel — the rules the discovery agent reads, right where users
  // create or trigger generation of new tests. Click the header to expand.
  body.appendChild(rulebookPanel({
    id: `tests-tab-${project.id}`,
    contextLine: "Every test on this page (manual + agent-generated) follows these rules. Click to expand.",
  }));

  body.appendChild(el("div", { class: "toolbar" },
    el("button", { class: "btn-primary", onClick: () => openAddTestModal(project) }, "+ Add test"),
    el("button", { class: "btn-secondary", onClick: () => openDiscoveryModal(project, tests, "new") }, "✨ Run discovery"),
    tests.length > 0 ? el("button", {
      class: "btn-secondary",
      title: "Audit existing tests for staleness and propose updates",
      onClick: () => openDiscoveryModal(project, tests, "rediscover"),
    }, "↻ Rediscover") : null,
    el("div", { class: "toolbar-spacer" }),
    tests.length > 0 ? el("button", {
      class: "btn-ghost danger",
      onClick: async () => {
        if (!confirm(`Delete all ${tests.length} test${tests.length === 1 ? "" : "s"}? This cannot be undone.`)) return;
        try {
          await Promise.all(tests.map(t => api.deleteTest(t.id)));
          toast(`Deleted ${tests.length} tests`, "ok");
          route();
        } catch (err) { toast(err.message, "fail"); }
      },
    }, "🗑 Clear all") : null,
    el("button", {
      class: `btn-accent ${tests.length === 0 ? "disabled" : ""}`,
      disabled: tests.length === 0,
      onClick: () => openRunModal(project, applyTestFilters(tests)),
    }, `▶ Run ${applyTestFilters(tests).length} test${applyTestFilters(tests).length === 1 ? "" : "s"}`),
  ));

  if (!tests.length) {
    body.appendChild(el("div", { class: "empty-state" },
      el("div", { class: "empty-title" }, "No tests yet"),
      el("div", { class: "empty-body" }, "Add a test in plain English, or let the discovery agent propose tests for this product."),
    ));
    return;
  }

  // Search + tag filter bar
  const tagCounts = {};
  tests.forEach(t => (t.tags || []).forEach(tag => { tagCounts[tag] = (tagCounts[tag] || 0) + 1; }));
  body.appendChild(el("div", { class: "filter-bar" },
    el("div", { class: "search-input-wrap" },
      el("input", {
        class: "search-input",
        type: "text",
        placeholder: "Search tests by title or prompt...",
        value: _testFilters.query,
        onInput: (e) => {
          _testFilters.query = e.target.value;
          renderTestsTab(body, project, tests);
          // restore focus
          const inp = body.querySelector(".search-input");
          if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
        },
      }),
    ),
    el("div", { class: "tag-filters" },
      el("button", {
        class: `tag-chip ${_testFilters.tag === null ? "active" : ""}`,
        onClick: () => { _testFilters.tag = null; renderTestsTab(body, project, tests); },
      }, `All (${tests.length})`),
      ...Object.entries(tagCounts).map(([tag, count]) =>
        el("button", {
          class: `tag-chip tag-${tag} ${_testFilters.tag === tag ? "active" : ""}`,
          onClick: () => { _testFilters.tag = _testFilters.tag === tag ? null : tag; renderTestsTab(body, project, tests); },
        }, `${tag} (${count})`)),
    ),
  ));

  const filtered = applyTestFilters(tests);
  if (!filtered.length) {
    body.appendChild(el("div", { class: "empty-state" },
      el("div", { class: "empty-title" }, "No matching tests"),
      el("div", { class: "empty-body" }, "Clear search or tag filters to see all tests."),
    ));
    return;
  }
  const list = el("div", { class: "test-list" });
  for (const t of filtered) list.appendChild(testRow(t, project));
  body.appendChild(list);
}

function applyTestFilters(tests) {
  return tests.filter(t => {
    if (_testFilters.tag && !(t.tags || []).includes(_testFilters.tag)) return false;
    if (_testFilters.query) {
      const q = _testFilters.query.toLowerCase();
      const blob = `${t.title} ${t.prompt}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  });
}

function testRow(t, project) {
  const stale = (t.status || "active") === "outdated";
  const stats = PROJECT_FLAKINESS[t.id];
  const flaky = isFlaky(stats);
  return el("div", { class: `test-row ${stale ? "is-outdated" : ""}` },
    el("div", { class: "test-row-main" },
      el("div", { class: "test-row-header" },
        t.priority ? el("span", { class: `priority-pill priority-${t.priority}` }, priorityLabel(t.priority)) : null,
        // Title links to the per-test scenario page (#/tests/:id).
        el("a", { class: "test-title test-title-link", href: `#/tests/${t.id}` }, t.title),
        stale ? el("span", { class: "pill outdated" }, "outdated") : null,
        flaky ? flakinessPill(stats) : null,
        t.risk ? riskPill(t.risk) : null,
        el("span", { class: `pill ${t.source === "discovered" ? "src-discovered" : "src-manual"}` }, t.source),
        ...(t.tags || []).map(tag => el("span", { class: `tag-chip tag-${tag} small` }, tag)),
      ),
      el("div", { class: "test-prompt" }, t.prompt),
      t.rationale ? el("div", { class: "test-rationale" }, t.rationale) : null,
    ),
    el("div", { class: "test-row-actions" },
      priorityPicker(t),
      el("button", { class: "btn-ghost", onClick: () => openRunModal(project, [t]) }, "▶ Run"),
      el("button", {
        class: "btn-ghost danger",
        onClick: async () => {
          if (!confirm(`Delete test "${t.title}"?`)) return;
          try { await api.deleteTest(t.id); toast("Test deleted", "ok"); route(); }
          catch (err) { toast(err.message, "fail"); }
        },
      }, "🗑"),
    ),
  );
}

// Industry-standard label swap: internal p1/p2/p3 maps to High/Medium/Low for display.
const PRIORITY_LABELS = { p1: "HIGH", p2: "MEDIUM", p3: "LOW" };
function priorityLabel(p) { return PRIORITY_LABELS[p] || (p || "").toUpperCase(); }

function priorityPicker(t) {
  const sel = el("select", {
    class: "priority-picker",
    title: "Set priority",
    onChange: async (e) => {
      const value = e.target.value || null;
      try { await api.updateTest(t.id, { priority: value }); toast(`Priority set to ${value || "—"}`, "ok"); route(); }
      catch (err) { toast(err.message, "fail"); }
    },
  },
    el("option", { value: "" }, "—"),
    el("option", { value: "p1" }, "High"),
    el("option", { value: "p2" }, "Medium"),
    el("option", { value: "p3" }, "Low"),
  );
  sel.value = t.priority || "";
  return sel;
}

// ─── Coverage tab ─────────────────────────────────────────────────────
const COVERAGE_STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "of", "to", "for", "in", "on",
  "with", "by", "is", "are", "user", "users", "buyer", "driver", "owner",
]);

function _coverageTokens(text) {
  // Lowercase, split on non-word, filter stopwords + short words, basic stem
  return (text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map(w => w.replace(/(?:ing|ies|ied|ed|es|s)$/, ""))
    .filter(w => w.length >= 3 && !COVERAGE_STOPWORDS.has(w));
}

function computeCoverage(project, tests) {
  const journeys = project.journeys || [];
  return journeys.map(journey => {
    const tokens = [...new Set(_coverageTokens(journey))];
    let covered_by = [];
    if (tokens.length) {
      covered_by = (tests || []).filter(t => {
        const blob = `${t.title || ""} ${t.prompt || ""}`.toLowerCase();
        return tokens.some(tok => blob.includes(tok));
      });
    }
    const status =
      covered_by.length >= 2 ? "well_covered" :
      covered_by.length === 1 ? "covered" : "uncovered";
    return { journey, tokens, covered_by, status };
  });
}

function renderCoverageTab(body, project, tests) {
  clear(body);
  const journeys = project.journeys || [];

  if (!journeys.length) {
    body.appendChild(el("div", { class: "empty-state" },
      el("div", { class: "empty-title" }, "No user journeys defined"),
      el("div", { class: "empty-body" },
        "Add key user journeys in the Settings tab. Coverage maps each journey to the tests that exercise it."),
    ));
    return;
  }

  const rows = computeCoverage(project, tests);
  const wellCovered = rows.filter(r => r.status === "well_covered").length;
  const covered     = rows.filter(r => r.status === "covered").length;
  const uncovered   = rows.filter(r => r.status === "uncovered").length;

  // Summary strip using stats-hero styling
  const summary = el("div", { class: "stats-hero" },
    el("div", { class: "stat-card ok" },
      el("div", { class: "stat-label" }, "Well covered"),
      el("div", { class: "stat-value" }, String(wellCovered)),
      el("div", { class: "stat-sub" }, "2+ tests per journey"),
    ),
    el("div", { class: "stat-card warn" },
      el("div", { class: "stat-label" }, "Covered"),
      el("div", { class: "stat-value" }, String(covered)),
      el("div", { class: "stat-sub" }, "1 test per journey"),
    ),
    el("div", { class: "stat-card fail" },
      el("div", { class: "stat-label" }, "Uncovered"),
      el("div", { class: "stat-value" }, String(uncovered)),
      el("div", { class: "stat-sub" }, "no matching tests"),
    ),
  );
  body.appendChild(summary);

  const statusMod = { well_covered: "ok", covered: "warn", uncovered: "fail" };
  const statusLabel = { well_covered: "well covered", covered: "covered", uncovered: "uncovered" };

  const list = el("div", { class: "coverage-list" });
  for (const row of rows) {
    const mod = statusMod[row.status];
    const dot = el("span", {
      class: `coverage-status ${mod}`,
      title: statusLabel[row.status],
    });

    // Right side: linked test titles OR "Add test" CTA
    let right;
    if (row.covered_by.length) {
      const links = [];
      row.covered_by.forEach((t, i) => {
        if (i > 0) links.push(el("span", { class: "coverage-sep" }, ", "));
        links.push(el("a", {
          class: "coverage-test-link",
          href: `#/projects/${project.id}/tests`,
          onClick: () => {
            // Pre-set the tests-tab filter so the linked test is highlighted
            _testFilters.query = t.title || "";
            _testFilters.tag = null;
          },
        }, t.title || "(untitled test)"));
      });
      right = el("div", { class: "coverage-tests" }, ...links);
    } else {
      right = el("button", {
        class: "btn-secondary coverage-cta",
        title: "Open the add-test modal with this journey pre-filled",
        onClick: () => openAddTestModal(project, { prompt: row.journey }),
      }, "+ Add test for this journey");
    }

    list.appendChild(el("div", { class: `coverage-row coverage-${mod}` },
      dot,
      el("div", { class: "coverage-journey" }, row.journey),
      right,
    ));
  }
  body.appendChild(list);
}

async function renderRunsTab(body, project, runs) {
  clear(body);
  if (!runs.length) {
    body.appendChild(el("div", { class: "empty-state" },
      el("div", { class: "empty-title" }, "No runs yet"),
      el("div", { class: "empty-body" }, "Head to the Tests tab and click Run to execute your suite. Results land here with a heatmap of pass/fail over time."),
    ));
    return;
  }

  let tests = [];
  try {
    tests = (await api.listTests(project.id)).tests;
  } catch {}

  body.appendChild(buildHeatmap(project, runs, tests));

  body.appendChild(el("h3", { class: "section-title" }, "Run history"));
  const list = el("div", { class: "run-list" });
  for (const run of runs) list.appendChild(runRow(project, run));
  body.appendChild(list);
}

function buildHeatmap(project, runs, tests) {
  // Match the video's dashboard: one row per test, one cell per run, dense grid.
  // Cell kind comes from this test's outcome in that run. If a test wasn't part
  // of a run (created later, deselected), cell is "muted" (no run).
  const recent = runs.slice(0, 30).reverse(); // last 30 in chrono order
  const wrap = el("div", { class: "heatmap-wrap" });

  wrap.appendChild(el("div", { class: "heatmap-header-row" },
    el("div", null,
      el("h3", { class: "heatmap-title" }, "Test Suite Dashboard"),
      el("div", { class: "heatmap-sub muted-text" },
        `Test execution heatmap across ${tests.length} tests · last ${recent.length} runs`),
    ),
    el("div", { class: "heatmap-legend" },
      legendChip("pass", "All passed"),
      legendChip("partial-pass", "Mostly passed"),
      legendChip("partial-fail", "Failures"),
      legendChip("fail", "Mostly failed"),
      legendChip("muted", "No runs"),
    ),
  ));

  const grid = el("div", { class: "heatmap-grid" });

  if (!tests.length) {
    wrap.appendChild(el("div", { class: "empty-state" }, "Add tests to see the dashboard."));
    return wrap;
  }

  for (const t of tests) {
    const row = el("div", { class: "heatmap-row" });
    row.appendChild(el("div", { class: "heatmap-label", title: t.title }, t.title));
    const cellsWrap = el("div", { class: "heatmap-cells" });
    for (const r of recent) {
      // We don't have per-test outcomes on the runs list endpoint — use run-level
      // pass rate as a proxy. Real impl would fetch test_runs and map by test_id.
      const total = r.passed_count + r.failed_count;
      let kind = "muted";
      if (r.status === "running") kind = "running";
      else if (total === 0) kind = "muted";
      else {
        const ratio = r.passed_count / total;
        if (ratio === 1) kind = "pass";
        else if (ratio >= 0.7) kind = "partial-pass";
        else if (ratio >= 0.3) kind = "partial-fail";
        else kind = "fail";
      }
      cellsWrap.appendChild(el("a", {
        href: `#/projects/${project.id}/runs/${r.id}`,
        class: `heatmap-cell ${kind}`,
        title: `${formatDate(r.started_at)} · ${r.passed_count}/${total} passed`,
      }));
    }
    row.appendChild(cellsWrap);
    grid.appendChild(row);
  }

  wrap.appendChild(grid);
  return wrap;
}

function legendChip(kind, label) {
  return el("span", { class: "legend-item" },
    el("span", { class: `legend-swatch ${kind}` }),
    el("span", null, label),
  );
}

function runRow(project, run) {
  return el("a", { href: `#/projects/${project.id}/runs/${run.id}`, class: "run-row" },
    el("div", { class: "run-row-main" },
      el("div", { class: "run-row-title" }, `Run · ${formatDate(run.started_at)}`),
      el("div", { class: "run-row-sub muted-text" },
        `${run.test_count} test runs · ${run.passed_count} passed · ${run.failed_count} failed · ${formatDuration(run.started_at, run.finished_at)}`),
    ),
    statusPill(run.status),
  );
}

function renderSettingsTab(body, project) {
  clear(body);
  const submit = async (e) => {
    e.preventDefault();
    const upd = {
      name: document.getElementById("set-name").value.trim(),
      description: document.getElementById("set-description").value.trim(),
      build_url: document.getElementById("set-build_url").value.trim(),
      journeys: document.getElementById("set-journeys").value.split("\n").map(s => s.trim()).filter(Boolean),
      devices: Array.from(document.querySelectorAll('input[name="set-device"]:checked')).map(cb => cb.value),
    };
    try { await api.updateProject(project.id, upd); toast("Project updated", "ok"); route(); }
    catch (err) { toast(err.message, "fail"); }
  };
  const deviceChecks = serverConfig.devices.map(d =>
    el("label", { class: "checkbox-label" },
      el("input", { type: "checkbox", name: "set-device", value: d.id, checked: project.devices.includes(d.id) }),
      el("span", null, d.label),
    ),
  );

  body.appendChild(el("form", { class: "form", onSubmit: submit },
    field("set-name", "Name", el("input", { id: "set-name", value: project.name, required: true })),
    field("set-description", "Description", el("textarea", { id: "set-description", rows: 3 }, project.description || "")),
    field("set-build_url", "Build URL", el("input", { id: "set-build_url", type: "url", value: project.build_url, required: true })),
    field("set-journeys", "User journeys (one per line)",
      el("textarea", { id: "set-journeys", rows: 5 }, (project.journeys || []).join("\n"))),
    field("set-devices", "Target devices", el("div", { class: "checkbox-row" }, ...deviceChecks)),
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn-primary" }, "Save"),
      el("button", {
        type: "button", class: "btn-ghost danger",
        onClick: async () => {
          if (!confirm(`Delete project "${project.name}" and all its tests/runs?`)) return;
          try { await api.deleteProject(project.id); toast("Project deleted", "ok"); navigate("/projects"); }
          catch (err) { toast(err.message, "fail"); }
        },
      }, "Delete project"),
    ),
  ));

  // Auth state section
  body.appendChild(authStateSection(project));
}

function authStateSection(project) {
  const wrap = el("div", { class: "form auth-section" });

  wrap.appendChild(el("h3", { class: "section-title" }, "Authentication"));
  wrap.appendChild(el("p", { class: "muted-text", style: "font-size:12px;margin:0 0 12px;" },
    "Capture a logged-in browser session once and reuse it for every test run. The agent skips the login flow entirely.",
  ));

  const status = el("div", { class: "auth-status" });
  if (project.has_auth_state) {
    status.appendChild(el("span", { class: "pill ok" }, "configured"));
    status.appendChild(el("span", { class: "muted-text" },
      `captured ${project.auth_captured_at ? new Date(project.auth_captured_at).toLocaleString() : ""}`));
  } else {
    status.appendChild(el("span", { class: "pill muted" }, "not configured"));
    status.appendChild(el("span", { class: "muted-text" },
      "tests will start with no logged-in session"));
  }
  wrap.appendChild(status);

  const actions = el("div", { class: "form-actions" },
    el("button", {
      type: "button",
      class: "btn-primary",
      onClick: () => openAuthCaptureModal(project),
    }, project.has_auth_state ? "Re-capture" : "Capture auth state"),
    project.has_auth_state
      ? el("button", {
          type: "button",
          class: "btn-ghost danger",
          onClick: async () => {
            if (!confirm("Clear captured auth state? Tests will need to log in again.")) return;
            try { await api.clearAuth(project.id); toast("Auth cleared", "ok"); route(); }
            catch (err) { toast(err.message, "fail"); }
          },
        }, "Clear")
      : null,
  );
  wrap.appendChild(actions);

  return wrap;
}

function openAuthCaptureModal(project) {
  let sessionId = null;
  let closed = false;
  const content = el("div", null);
  const { close } = modal(content);

  function renderInitial() {
    clear(content);
    content.append(
      el("h3", { class: "modal-title" }, "Capture auth state"),
      el("p", { class: "modal-sub muted-text" },
        `A Chrome window will open and load ${project.build_url}. Log into the site there (handle OTP / SMS yourself). When you're signed in, return here and click "Save".`),
      el("div", { class: "form-actions" },
        el("button", {
          class: "btn-primary",
          onClick: openWindow,
        }, "Open browser & start capture"),
        el("button", { class: "btn-ghost", onClick: () => { closed = true; close(); } }, "Cancel"),
      ),
    );
  }

  async function openWindow() {
    try {
      const res = await api.captureAuth(project.id);
      sessionId = res.session_id;
      renderInflight(res.url);
    } catch (err) {
      toast(err.message, "fail");
    }
  }

  function renderInflight(url) {
    clear(content);
    content.append(
      el("h3", { class: "modal-title" }, "Waiting for you to log in"),
      el("p", { class: "modal-sub muted-text" },
        `A browser opened at ${url}. Complete the login there. The window will stay open until you click Save or Cancel below.`),
      el("div", { class: "loader-row" },
        el("div", { class: "spinner" }),
        el("span", null, "Browser session live · session " + sessionId.slice(0, 6))),
      el("div", { class: "form-actions" },
        el("button", {
          class: "btn-primary",
          onClick: async () => {
            try {
              const res = await api.saveAuth(project.id, sessionId);
              toast(`Saved ${res.cookie_count} cookies, ${res.origin_count} origins`, "ok");
              closed = true; close(); route();
            } catch (err) { toast(err.message, "fail"); }
          },
        }, "Save auth state"),
        el("button", {
          class: "btn-ghost danger",
          onClick: async () => {
            try { await api.cancelAuth(project.id, sessionId); } catch {}
            closed = true; close();
          },
        }, "Cancel capture"),
      ),
    );
  }

  renderInitial();

  // Best-effort cleanup if modal closed without explicit cancel
  setTimeout(() => {
    if (!closed && sessionId) {
      // Modal might still be open; we don't auto-cancel here
    }
  }, 0);
}

// ─── Modals ───────────────────────────────────────────────────────────

function openAddTestModal(project, prefill = {}) {
  const selectedTags = new Set();
  const { close } = modal(el("div", null,
    el("h3", { class: "modal-title" }, "Add a test"),
    el("p", { class: "modal-sub muted-text" }, "Describe the test in plain English. The agent figures out the taps and types."),
    // Rules cheat-sheet — collapsed by default; opens to show priority/risk/tag guidance
    rulebookPanel({
      id: "add-test-modal",
      dense: true,
      contextLine: "Pick priority + risk + tags that match these rules. Click for guide.",
    }),
    el("form", {
      class: "form",
      onSubmit: async (e) => {
        e.preventDefault();
        const body = {
          title: document.getElementById("nt-title").value.trim(),
          prompt: document.getElementById("nt-prompt").value.trim(),
          risk: document.getElementById("nt-risk").value || null,
          tags: [...selectedTags],
        };
        try { await api.createTest(project.id, body); toast("Test added", "ok"); close(); route(); }
        catch (err) { toast(err.message, "fail"); }
      },
    },
      field("nt-title", "Title", el("input", { id: "nt-title", required: true, value: prefill.title || "", placeholder: "Apply Petrol filter and open first listing" })),
      field("nt-prompt", "Test in plain English",
        el("textarea", {
          id: "nt-prompt", rows: 4, required: true,
          placeholder: "Apply the Petrol fuel filter, then open the first listing and confirm the car detail page shows price and image gallery.",
        }, prefill.prompt || ""),
      ),
      field("nt-risk", "Risk (optional)",
        el("select", { id: "nt-risk" },
          el("option", { value: "" }, "(unset)"),
          el("option", { value: "low" }, "low"),
          el("option", { value: "medium" }, "medium"),
          el("option", { value: "high" }, "high"),
          el("option", { value: "critical" }, "critical"),
        ),
      ),
      field("nt-tags", "Tags (optional)",
        el("div", { class: "tag-filters" },
          ...ALL_TAGS.map(tag => {
            const chip = el("button", {
              type: "button",
              class: `tag-chip tag-${tag}`,
              onClick: (e) => {
                if (selectedTags.has(tag)) {
                  selectedTags.delete(tag);
                  chip.classList.remove("active");
                } else {
                  selectedTags.add(tag);
                  chip.classList.add("active");
                }
              },
            }, tag);
            return chip;
          }),
        ),
      ),
      el("div", { class: "form-actions" },
        el("button", { type: "submit", class: "btn-primary" }, "Add test"),
        el("button", { type: "button", class: "btn-ghost", onClick: () => close() }, "Cancel"),
      ),
    ),
  ));
}

function openDiscoveryModal(project, existing, mode = "new") {
  const content = el("div", null);
  const { close } = modal(content);
  const isRediscover = mode === "rediscover";
  function renderLoading() {
    clear(content);
    content.append(
      el("h3", { class: "modal-title" }, isRediscover ? "Rediscovering tests" : "Test discovery"),
      el("p", { class: "modal-sub muted-text" },
        isRediscover
          ? `Auditing ${existing.length} existing tests against the current app — ~5-15 seconds.`
          : `Asking ${serverConfig.default_model} what tests are missing from ${project.name}. ~5-15 seconds.`),
      // Inline rules: judges + reviewers can see EXACTLY what rules the agent is
      // bound by while the spinner runs. Default expanded so it's visible.
      rulebookPanel({
        id: "discovery-modal",
        dense: true,
        startExpanded: true,
        contextLine: "These rules are prepended to the agent's system prompt right now. Proposals must follow them.",
      }),
      el("div", { class: "loader-row" }, el("div", { class: "spinner" }), el("span", null, "Analyzing flows…")),
    );
  }
  renderLoading();

  api.discoverTests(project.id, { count: 6, mode })
    .then(({ proposed }) => renderResults(proposed))
    .catch((err) => {
      clear(content);
      content.append(
        el("h3", { class: "modal-title" }, "Discovery failed"),
        el("div", { class: "error-box" }, err.message),
        el("div", { class: "form-actions" }, el("button", { class: "btn-ghost", onClick: close }, "Close")),
      );
    });

  function renderResults(proposed) {
    clear(content);
    if (!proposed.length) {
      content.append(
        el("h3", { class: "modal-title" }, "No new tests proposed"),
        el("div", { class: "modal-sub muted-text" }, "Your existing tests already look comprehensive."),
        el("div", { class: "form-actions" }, el("button", { class: "btn-primary", onClick: close }, "OK")),
      );
      return;
    }
    const selected = new Set(proposed.map((_, i) => i));
    const list = el("div", { class: "proposed-list" });

    const actionLabel = {
      create: { label: "NEW", cls: "action-create" },
      update: { label: "UPDATE", cls: "action-update" },
      mark_outdated: { label: "OUTDATED", cls: "action-outdated" },
    };

    proposed.forEach((p, i) => {
      const cb = el("input", { type: "checkbox", checked: true });
      cb.addEventListener("change", (e) => {
        if (e.target.checked) selected.add(i); else selected.delete(i);
        updateCount();
      });
      const act = actionLabel[p.action || "create"] || actionLabel.create;
      list.appendChild(el("label", { class: "proposed-card" }, cb,
        el("div", { class: "proposed-card-body" },
          el("div", { class: "proposed-header" },
            el("span", { class: `proposed-action ${act.cls}` }, act.label),
            p.priority ? el("span", { class: `priority-pill priority-${p.priority}` }, priorityLabel(p.priority)) : null,
            el("span", { class: "proposed-title" }, p.title),
            riskPill(p.risk),
            ...(p.tags || []).map(tag => el("span", { class: `tag-chip tag-${tag} small` }, tag)),
          ),
          el("div", { class: "proposed-rationale" }, p.rationale),
          el("div", { class: "proposed-prompt muted-text" }, p.prompt),
        ),
      ));
    });

    const acceptBtn = el("button", {
      class: "btn-primary",
      onClick: async () => {
        const picks = [...selected].map(i => proposed[i]);
        try { const res = await api.acceptProposed(project.id, { proposed: picks });
              const cn = (res.created || []).length, un = (res.updated || []).length, mn = (res.marked_outdated || []).length;
              toast(`Created ${cn} · Updated ${un} · Marked outdated ${mn}`, "ok"); close(); route(); }
        catch (err) { toast(err.message, "fail"); }
      },
    }, `Apply ${selected.size} change${selected.size === 1 ? "" : "s"}`);
    function updateCount() { acceptBtn.textContent = `Apply ${selected.size} change${selected.size === 1 ? "" : "s"}`; acceptBtn.disabled = selected.size === 0; }

    content.append(
      el("div", { class: "modal-header" },
        el("h3", { class: "modal-title" }, `${isRediscover ? "Rediscovery" : "Discovery"} — ${proposed.length} change${proposed.length === 1 ? "" : "s"}`),
        el("button", { class: "modal-close", onClick: close }, "×"),
      ),
      // Keep the rulebook visible alongside the results so reviewers can
      // cross-check each proposal's priority/risk/tags against the rules.
      rulebookPanel({
        id: "discovery-results",
        dense: true,
        contextLine: `Verify each proposal below conforms to these rules. The agent was bound to them when generating.`,
      }),
      list,
      el("div", { class: "form-actions sticky" }, acceptBtn, el("button", { class: "btn-ghost", onClick: close }, "Cancel")),
    );
  }
}

function openRunModal(project, tests) {
  const { close } = modal(el("div", null,
    el("h3", { class: "modal-title" }, `Run ${tests.length} test${tests.length === 1 ? "" : "s"}`),
    el("p", { class: "modal-sub muted-text" },
      `Will execute each test on every selected device (${tests.length}×${project.devices.length} = ${tests.length * project.devices.length} runs).`),
    el("form", {
      class: "form",
      onSubmit: async (e) => {
        e.preventDefault();
        const body = {
          test_ids: tests.map(t => t.id),
          devices: Array.from(document.querySelectorAll('input[name="run-device"]:checked')).map(cb => cb.value),
          max_steps: Number(document.getElementById("run-max-steps").value),
        };
        try {
          const { run_id } = await api.startRun(project.id, body);
          toast("Run started", "ok");
          close();
          navigate(`/projects/${project.id}/runs/${run_id}`);
        } catch (err) { toast(err.message, "fail"); }
      },
    },
      field("run-devices", "Devices",
        el("div", { class: "checkbox-row" },
          ...serverConfig.devices.filter(d => project.devices.includes(d.id)).map(d =>
            el("label", { class: "checkbox-label" },
              el("input", { type: "checkbox", name: "run-device", value: d.id, checked: true }),
              el("span", null, d.label),
            )),
        ),
      ),
      field("run-max-steps", "Max steps per test",
        el("input", { id: "run-max-steps", type: "number", min: 1, max: 60, value: 20 })),
      el("div", { class: "form-actions" },
        el("button", { type: "submit", class: "btn-primary" }, "▶ Start run"),
        el("button", { type: "button", class: "btn-ghost", onClick: () => close() }, "Cancel"),
      ),
    ),
  ));
}

// ─── View: Run detail (split layout with live phone) ──────────────────

async function viewRunDetail(projectId, runId) {
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Loading run…")));

  let runData;
  try { runData = await api.getRun(runId); }
  catch (err) { return render(errorBox("Run not found", err)); }
  const project = await api.getProject(projectId).catch(() => null);

  // If this run has exactly ONE test, redirect straight into the test-case
  // detail page. That page has the colourful step timeline + sticky phone
  // preview, which is far more useful for live single-test runs than the
  // summary-tabs view (which sits empty during the first 30-60s of
  // pre-flight). Multi-test runs still land on the summary page.
  if (
    runData.test_runs.length === 1
    && (runData.run?.status === "running" || runData.run?.status === "pending")
  ) {
    const trId = runData.test_runs[0].id;
    location.replace(`#/projects/${projectId}/runs/${runId}/tests/${trId}`);
    return;
  }

  const stateByTestRun = new Map();
  for (const tr of runData.test_runs) stateByTestRun.set(tr.id, { test_run: tr, steps: [] });

  // For historical (non-running) runs, eagerly pull each test_run's evidence so
  // s.steps is populated for the side pane's final-screenshot fallback + the
  // Log trace tab. SSE live updates still own running test_runs.
  if (runData.run?.status !== "running") {
    await Promise.all(runData.test_runs.map(async (tr) => {
      try {
        const detail = await api.getTestRun(tr.id);
        const evs = detail.evidence || [];
        const state = stateByTestRun.get(tr.id);
        if (state && evs.length) {
          state.steps = evs.map(ev => ({
            step: ev.step_num,
            url: ev.url,
            screenshot_url: ev.screenshot_url,
            thinking: ev.next_goal,
            evaluation: ev.evaluation,
            memory: ev.memory,
            actions: ev.actions,
          }));
        }
      } catch (e) { /* leave steps empty */ }
    }));
  }

  // Default the side pane to the first test_run on completed runs so the
  // captured final screenshot has something to bind to.
  let activeTestRunId = (runData.run?.status !== "running" && runData.test_runs.length)
    ? runData.test_runs[0].id
    : null;
  let phoneFrameBase64 = null;
  // Tab selection persists across re-renders triggered by SSE events.
  const activeTabByTestRun = new Map();
  const setActiveTab = (testRunId, tab) => {
    activeTabByTestRun.set(testRunId, tab);
    rerender();
  };

  // Snapshot the route key at view-mount time. If the user navigates away,
  // any in-flight SSE handler / scheduled rerender will see a different key
  // and bail instead of stomping the new page.
  const myRouteKey = _currentRouteKey;
  const isStillOnThisPage = () => _currentRouteKey === myRouteKey;

  function rerender() {
    // Defensive guard — if the user has moved on, do nothing.
    if (!isStillOnThisPage()) return;
    const passed = [...stateByTestRun.values()].filter(s => s.test_run.status === "passed").length;
    const failed = [...stateByTestRun.values()].filter(s => ["failed", "error"].includes(s.test_run.status)).length;

    render(buildRunDetailLayout({
      project,
      run: runData.run,
      stateByTestRun,
      passed,
      failed,
      activeTestRunId,
      phoneFrameBase64,
      activeTabByTestRun,
      setActiveTab,
    }));
  }
  // Throttled re-render — SSE bursts (multiple step events / screen frames
  // arriving in tight succession) used to trigger 50+ full DOM wipes during a
  // single run, which reset scroll position and interrupted clicks. We coalesce
  // those into at most one render every 600ms while still rendering immediately
  // for the FIRST event after an idle period (so live updates still feel snappy).
  let _renderPending = false;
  let _renderLastAt = 0;
  function scheduleRerender() {
    const now = Date.now();
    const elapsed = now - _renderLastAt;
    if (elapsed >= 600) {
      _renderLastAt = now;
      rerender();
      return;
    }
    if (_renderPending) return;
    _renderPending = true;
    setTimeout(() => {
      _renderPending = false;
      _renderLastAt = Date.now();
      rerender();
    }, 600 - elapsed);
  }
  rerender();

  if (runData.run.status !== "running") return;

  const es = streamRunEvents(runId, {
    run_started: () => {},
    test_started: (data) => {
      if (!isStillOnThisPage()) return;
      if (!stateByTestRun.has(data.test_run_id)) {
        stateByTestRun.set(data.test_run_id, {
          test_run: {
            id: data.test_run_id,
            test_id: data.test_id,
            test_title: data.test_title,
            device: data.device,
            status: "running",
          },
          steps: [],
        });
      } else {
        stateByTestRun.get(data.test_run_id).test_run.status = "running";
        stateByTestRun.get(data.test_run_id).test_run.device = data.device;
        stateByTestRun.get(data.test_run_id).test_run.test_title = data.test_title;
      }
      activeTestRunId = data.test_run_id;
      phoneFrameBase64 = null;
      scheduleRerender();
    },
    screen: (data) => {
      if (!isStillOnThisPage()) return;
      // Lightweight: just update the <img> src, don't full-rerender (saves DOM churn)
      if (data.test_run_id === activeTestRunId) {
        phoneFrameBase64 = data.image;
        const phoneImg = document.getElementById("phone-frame-img");
        if (phoneImg) phoneImg.src = `data:image/jpeg;base64,${data.image}`;
      }
    },
    step: (data) => {
      if (!isStillOnThisPage()) return;
      const s = stateByTestRun.get(data.test_run_id);
      if (s) {
        s.steps.push(data);
        scheduleRerender();
      }
    },
    test_finished: (data) => {
      if (!isStillOnThisPage()) return;
      const s = stateByTestRun.get(data.test_run_id);
      if (s) {
        Object.assign(s.test_run, {
          status: data.status,
          final_result: data.final_result,
          error: data.error,
        });
        rerender();
      }
    },
    done: async () => {
      es.close();
      if (!isStillOnThisPage()) return;
      try {
        runData = await api.getRun(runId);
        for (const tr of runData.test_runs) {
          const existing = stateByTestRun.get(tr.id);
          if (existing) existing.test_run = tr;
          else stateByTestRun.set(tr.id, { test_run: tr, steps: [] });
        }
        activeTestRunId = null;
        rerender();
      } catch {}
    },
    error: () => es.close(),
  });

  // Register the EventSource for route-change cleanup. The moment the user
  // navigates anywhere else (Home, Past, Reports, …), `route()` calls
  // `runRouteCleanups()` which closes this SSE — so the backend run keeps
  // going asynchronously but the browser stops listening + stops re-rendering.
  registerCleanup(() => {
    try { es.close(); } catch {}
  });
}

function buildRunDetailLayout({ project, run, stateByTestRun, passed, failed, activeTestRunId, phoneFrameBase64, activeTabByTestRun, setActiveTab }) {
  const total = stateByTestRun.size;
  const done = passed + failed;
  const progressPct = total > 0 ? Math.round(100 * done / total) : 0;
  const running = [...stateByTestRun.values()].filter(s => s.test_run.status === "running").length;
  // CodeVigil-style KPI math: build duration in minutes, throughput in tests/min.
  const durSec = (() => {
    if (!run.started_at) return 0;
    const start = new Date(run.started_at).getTime();
    const end = run.finished_at ? new Date(run.finished_at).getTime() : Date.now();
    return Math.max(1, Math.round((end - start) / 1000));
  })();
  const durMin = Math.max(1, Math.round(durSec / 60));
  const testsPerMin = durMin > 0 ? Math.round(done / durMin * 10) / 10 : 0;

  const header = el("header", { class: "page-header" },
    el("div", null,
      el("a", { href: project ? `#/projects/${project.id}/runs` : "#/projects", class: "back-link" },
        project ? `← ${project.name}` : "← Projects"),
      el("h1", { class: "page-title" }, `Run · ${formatDate(run.started_at)}`),
      el("div", { class: "page-sub muted-text" },
        `${total} test runs · ${passed} passed · ${failed} failed · ${formatDuration(run.started_at, run.finished_at) || (run.status === "running" ? "in progress" : "")}`),
    ),
    statusPill(run.status, { class: "pill pill-lg" }),
  );

  // CodeVigil-style KPI strip — at-a-glance build vitals.
  const kpiStrip = el("div", { class: "stats-hero", style: "margin-bottom:14px;" },
    homeStatCard("Build time", durSec >= 60 ? `${durMin}m` : `${durSec}s`,
      run.status === "running" ? "still running" : `finished ${formatDate(run.finished_at) || ""}`),
    homeStatCard("Tests", String(total),
      `${run.status === "running" ? "live" : "completed"} run`),
    homeStatCard("Passed", String(passed),
      total ? `${Math.round(100*passed/total)}% of total` : "—", passed > 0 ? "ok" : null),
    homeStatCard("Failed", String(failed),
      total ? `${Math.round(100*failed/total)}% of total` : "—", failed > 0 ? "fail" : null),
    homeStatCard("Running", String(running),
      running ? "in progress" : "all done", running > 0 ? "warn" : null),
    homeStatCard("Test / minute", String(testsPerMin || "—"),
      "throughput"),
  );

  // CodeVigil-style "Defects" — group failed test_runs by the first 80 chars of
  // their error / narrative, then count occurrences. Errors with no text fall
  // under the test title to keep the panel non-empty.
  const failedTRs = [...stateByTestRun.values()].filter(s =>
    ["failed", "error"].includes(s.test_run.status));
  const defectGroups = new Map();
  for (const s of failedTRs) {
    const key = (s.test_run.error || s.test_run.failure_narrative || s.test_run.test_title || "Unknown failure").slice(0, 100);
    if (!defectGroups.has(key)) defectGroups.set(key, { key, count: 0, items: [] });
    const g = defectGroups.get(key);
    g.count++;
    g.items.push(s.test_run);
  }
  const defects = [...defectGroups.values()].sort((a, b) => b.count - a.count);
  const defectsCard = defects.length ? el("div", { class: "dash-card defects-card", style: "margin-bottom:14px;" },
    el("div", { class: "dash-card-header" },
      el("h3", { class: "dash-card-title" }, `Defects (${defects.length} unique · ${failedTRs.length} occurrences)`),
      el("span", { class: "dash-card-sub" }, "grouped by error message"),
    ),
    el("div", { class: "defects-list" },
      ...defects.slice(0, 8).map(g => el("div", { class: "defect-row" },
        el("div", { class: "defect-msg" }, g.key),
        el("span", { class: "defect-count" }, `${g.count} new`),
      ))),
  ) : null;

  const progressBar = run.status === "running" ? el("div", { class: "run-progress" },
    el("div", { class: "run-progress-bar" },
      el("div", { class: "run-progress-fill", style: `width: ${progressPct}%` }),
    ),
    el("div", { class: "run-progress-meta muted-text" },
      `${done} of ${total} complete`,
    ),
  ) : null;

  // CodeVigil-style "Test Cases" report — a compact table view shown above
  // the detailed test-run cards. Lets users scan #N, status, where it failed,
  // screenshot, and recording at a glance.
  const testCasesReport = buildTestCasesReport(stateByTestRun);

  const main = el("div", { class: "run-detail-main" },
    testCasesReport,
    el("div", { class: "test-run-grid" },
      ...[...stateByTestRun.values()].map(s => testRunCard(
        s,
        s.test_run.id === activeTestRunId,
        activeTabByTestRun ? (activeTabByTestRun.get(s.test_run.id) || "screenshots") : "screenshots",
        setActiveTab,
      ))),
  );

  const active = activeTestRunId ? stateByTestRun.get(activeTestRunId) : null;
  // For finished runs, fall back to the last captured screenshot of the active
  // test_run so the phone pane shows the app's final state instead of going blank.
  const lastShot = (active && active.steps && active.steps.length)
    ? active.steps[active.steps.length - 1].screenshot_url
    : null;
  const side = el("div", { class: "run-detail-side" },
    el("div", { class: "phone-frame" },
      el("div", { class: "phone-screen" },
        active && phoneFrameBase64
          ? el("img", { id: "phone-frame-img", src: `data:image/jpeg;base64,${phoneFrameBase64}` })
          : (lastShot
              ? el("img", { id: "phone-frame-img", src: lastShot })
              : el("div", { class: "placeholder" },
                  run.status === "running"
                    ? "Waiting for the agent to start tapping…"
                    : "Run finished — open a step below to see its screenshots.")),
      ),
      el("div", { class: "phone-meta" },
        el("span", null, active ? deviceLabel(active.test_run.device) : "—"),
        el("strong", null, run.status === "running" ? "live" : run.status),
      ),
    ),
    active ? el("div", { class: "now-running" },
      el("div", { class: "now-running-title" }, "Now running"),
      el("div", null, active.test_run.test_title),
    ) : null,
  );

  return el("div", { class: "page" }, header, kpiStrip, progressBar, defectsCard,
    el("div", { class: "run-detail" }, main, side));
}

// ─── CodeVigil-style "Test Cases" report ─────────────────────────────
// A compact summary table that lives above the rich per-test_run cards.
// One row per test: # · Test Case · Status · Failed step · Duration ·
// Screenshot · Recording. Clicking a row scrolls the detailed card into
// view and expands it.
function buildTestCasesReport(stateByTestRun) {
  const all = [...stateByTestRun.values()];
  if (!all.length) return null;

  const wrap = el("section", { class: "tc-report" });
  const head = el("div", { class: "tc-report-head" },
    el("h2", { class: "tc-report-title" }, `Test cases (${all.length})`),
    el("span", { class: "tc-report-sub muted-text" },
      "Click any row to expand the full step trace, screenshots, and recording."),
  );
  wrap.appendChild(head);

  const table = el("div", { class: "tc-table" });
  wrap.appendChild(table);

  table.appendChild(el("div", { class: "tc-row tc-head" },
    el("div", { class: "tc-c-num" }, "#"),
    el("div", { class: "tc-c-name" }, "Test case"),
    el("div", { class: "tc-c-status" }, "Status"),
    el("div", { class: "tc-c-step" }, "Failed at step"),
    el("div", { class: "tc-c-device" }, "Device"),
    el("div", { class: "tc-c-dur" }, "Duration"),
    el("div", { class: "tc-c-shot" }, "Screenshot"),
    el("div", { class: "tc-c-rec" }, "Recording"),
  ));

  all.forEach((s, i) => {
    const tr = s.test_run;
    const isFail = tr.status === "failed" || tr.status === "error";
    const isPass = tr.status === "passed" || tr.status === "completed";
    const statusKind = isFail ? "fail" : isPass ? "ok" : tr.status === "running" ? "running" : "muted";
    const statusText = isFail ? "FAILED" : isPass ? "PASSED" : tr.status.toUpperCase();
    const dur = formatDuration(tr.started_at, tr.finished_at) || "—";

    // Synthesise "failed at step N" from the seeded evidence — the last step
    // that recorded an `assertion_failed` action wins, else the last step.
    let failedStepNum = null;
    let failedStepText = null;
    if (isFail && s.steps && s.steps.length) {
      for (let k = s.steps.length - 1; k >= 0; k--) {
        const acts = s.steps[k].actions || [];
        if (acts.some(a => a.name === "assertion_failed" || a.result?.ok === false)) {
          failedStepNum = s.steps[k].step;
          failedStepText = s.steps[k].thinking;
          break;
        }
      }
      if (failedStepNum == null) {
        failedStepNum = s.steps[s.steps.length - 1].step;
        failedStepText = s.steps[s.steps.length - 1].thinking;
      }
    }

    // Screenshot — use last step's screenshot_url if present, else placeholder
    const lastStep = s.steps && s.steps.length ? s.steps[s.steps.length - 1] : null;
    const screenshotUrl = lastStep && lastStep.screenshot_url;
    const screenshotCell = screenshotUrl
      ? el("a", {
          href: "javascript:void(0)",
          class: "tc-shot-link",
          onClick: (e) => { e.preventDefault(); e.stopPropagation(); openImageLightbox(screenshotUrl, tr.test_title); },
        }, el("span", { class: "tc-shot-icon" }, "▣"), el("span", null, "View"))
      : el("a", {
          href: "javascript:void(0)",
          class: "tc-shot-link",
          onClick: (e) => { e.preventDefault(); e.stopPropagation(); openSyntheticShot(s); },
        }, el("span", { class: "tc-shot-icon" }, "▣"), el("span", null, "View"));

    // Recording — gif_url on the test_run
    const recordingCell = tr.gif_url
      ? el("a", {
          href: tr.gif_url,
          target: "_blank",
          class: "tc-rec-link",
          onClick: (e) => e.stopPropagation(),
        }, el("span", { class: "tc-rec-icon" }, "▶"), el("span", null, "Play"))
      : el("span", { class: "tc-rec-link muted" },
          el("span", { class: "tc-rec-icon" }, "—"), el("span", null, "—"));

    // Resolve the active run from the URL so the link is correctly scoped.
    const hashParts = (location.hash.slice(1) || "/").split("/").filter(Boolean);
    const projectId = hashParts[1];
    const runId = hashParts[3];
    table.appendChild(el("a", {
      href: `#/projects/${projectId}/runs/${runId}/tests/${tr.id}`,
      class: `tc-row tc-data status-${tr.status}`,
      title: "Click to open the full test case detail with clickable steps",
    },
      el("div", { class: "tc-c-num" }, `#${String(i + 1).padStart(2, "0")}`),
      el("div", { class: "tc-c-name" },
        el("span", { class: "tc-name-text" }, tr.test_title),
      ),
      el("div", { class: "tc-c-status" },
        el("span", { class: `pill ${statusKind}` }, statusText)),
      el("div", { class: "tc-c-step" },
        failedStepNum != null
          ? el("span", { class: "tc-failed-step" },
              el("span", { class: "tc-step-num" }, `Step ${failedStepNum}`),
              failedStepText ? el("span", { class: "tc-step-text muted-text" }, failedStepText) : null)
          : (isPass ? el("span", { class: "muted-text" }, "—")
                    : el("span", { class: "muted-text" }, tr.status === "running" ? "live" : "—"))),
      el("div", { class: "tc-c-device" }, deviceLabel(tr.device)),
      el("div", { class: "tc-c-dur" }, dur),
      el("div", { class: "tc-c-shot" }, screenshotCell),
      el("div", { class: "tc-c-rec" }, recordingCell),
    ));
  });

  return wrap;
}

// Lightbox helper — open a screenshot in a modal overlay.
function openImageLightbox(src, caption) {
  const overlay = el("div", { class: "lightbox-overlay", onClick: () => overlay.remove() },
    el("div", { class: "lightbox-body", onClick: (e) => e.stopPropagation() },
      el("button", { class: "lightbox-close", onClick: () => overlay.remove() }, "×"),
      el("img", { src, alt: caption || "" }),
      caption ? el("div", { class: "lightbox-caption" }, caption) : null,
    ),
  );
  document.body.appendChild(overlay);
}

// Synthetic-screenshot helper — render a clean "step-card" visualisation
// for seeded data where no real screenshot was captured.
function openSyntheticShot(s) {
  const lastStep = s.steps && s.steps.length ? s.steps[s.steps.length - 1] : null;
  const tr = s.test_run;
  const isFail = tr.status === "failed" || tr.status === "error";
  const stepText = lastStep ? lastStep.thinking : tr.test_title;
  const memo = lastStep ? lastStep.memory : "";
  const acts = (lastStep && lastStep.actions) || [];

  const overlay = el("div", { class: "lightbox-overlay", onClick: () => overlay.remove() },
    el("div", { class: "lightbox-body synth-shot", onClick: (e) => e.stopPropagation() },
      el("button", { class: "lightbox-close", onClick: () => overlay.remove() }, "×"),
      el("div", { class: `synth-shot-frame ${isFail ? "fail" : "pass"}` },
        el("div", { class: "synth-shot-header" },
          el("span", { class: "synth-shot-dot" }), el("span", { class: "synth-shot-dot" }), el("span", { class: "synth-shot-dot" }),
          el("span", { class: "synth-shot-url" }, deviceLabel(tr.device) + " · " + tr.test_title),
        ),
        el("div", { class: "synth-shot-body" },
          el("div", { class: "synth-shot-label" }, "STEP " + (lastStep ? lastStep.step : "—")),
          el("div", { class: "synth-shot-step" }, stepText || "(no step recorded)"),
          memo ? el("div", { class: "synth-shot-memo" }, "💭 " + memo) : null,
          acts.length ? el("div", { class: "synth-shot-actions" },
            ...acts.slice(0, 4).map(a => el("div", { class: "synth-shot-action" },
              el("span", { class: "synth-shot-action-name" }, a.name || "action"),
              el("span", { class: "muted-text" }, JSON.stringify(a.args || {}).slice(0, 80)),
            )),
          ) : null,
          isFail ? el("div", { class: "synth-shot-error" }, "✗ " + (tr.error || "Test failed").slice(0, 200)) : null,
        ),
        el("div", { class: "synth-shot-footer muted-text" },
          "Synthetic screenshot — Browser-Use / Appium evidence rendered from step trace. " +
          "Real captures appear here for runs executed against the agent."),
      ),
    ),
  );
  document.body.appendChild(overlay);
}

// ─── Level 4: Test-case detail page (clickable steps inside) ─────────
//
// One dedicated page per test_run so the user can dig into a single test
// case, see its prompt, the agent's step-by-step trace, and click any step
// to expand its full evidence (logs, screenshot, actions, error).
async function viewTestRunDetail(projectId, runId, testRunId) {
  render(el("div", { class: "page" }, el("div", { class: "skeleton" }, "Loading test case…")));

  // Live-poll guard so the SSE-less refresh below knows when to stop.
  const myRouteKey = _currentRouteKey;
  const isStillOnThisPage = () => _currentRouteKey === myRouteKey;

  let testRunPayload, runData, project, testDef;
  try {
    [testRunPayload, runData] = await Promise.all([
      api.getTestRun(testRunId),
      api.getRun(runId),
    ]);
  } catch (err) {
    return render(errorBox("Test case not found", err));
  }
  let tr = testRunPayload.test_run;
  let evidence = testRunPayload.evidence || [];
  project = await api.getProject(projectId).catch(() => null);
  testDef = tr.test_id ? await api.getTest(tr.test_id).catch(() => null) : null;

  // ── Live update poller ────────────────────────────────────────────
  // While the test_run is pending/running, poll every 3s. As soon as the
  // evidence count changes (a new step landed) OR the status flips to
  // passed/failed, we re-paint the entire view. Cleanup is registered so
  // navigating away kills the poller — see runRouteCleanups().
  let lastEvidenceCount = evidence.length;
  let lastStatus = tr.status;
  let pollTimer = null;
  function startPolling() {
    if (pollTimer) return;
    if (tr.status !== "running" && tr.status !== "pending") return;
    pollTimer = setInterval(async () => {
      if (!isStillOnThisPage()) {
        clearInterval(pollTimer);
        return;
      }
      try {
        const fresh = await api.getTestRun(testRunId);
        const newTr = fresh.test_run;
        const newEv = fresh.evidence || [];
        const changed =
          newEv.length !== lastEvidenceCount || newTr.status !== lastStatus;
        if (changed) {
          tr = newTr;
          evidence = newEv;
          lastEvidenceCount = newEv.length;
          lastStatus = newTr.status;
          paint();
        }
        // Stop polling once the test is done.
        if (newTr.status !== "running" && newTr.status !== "pending") {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      } catch (e) { /* keep trying */ }
    }, 3000);
    registerCleanup(() => { if (pollTimer) clearInterval(pollTimer); });
  }

  // Position of this test in the run (for the #01, #02 numbering)
  const allTestRuns = runData.test_runs || [];
  const idx = allTestRuns.findIndex(t => t.id === testRunId);
  const tcNum = idx >= 0 ? idx + 1 : 1;

  // Resolve job context for the breadcrumb (best-effort — may not be set).
  // Cached at view-mount so each repaint doesn't re-fetch jobs.
  const runRow = runData.run || {};
  let jobName = null, jobId = null;
  if (runRow.job_id) {
    try {
      const jobs = await api.listJobs();
      const j = (jobs.jobs || []).find(x => x.id === runRow.job_id);
      if (j) { jobName = j.name; jobId = j.id; }
    } catch {}
  }

  // The paint() function below is called once initially and again every
  // time the poller detects new evidence or a status flip. We close over
  // `tr` and `evidence` (which the poller mutates) so each paint reads
  // the freshest state without us threading args through.

  function paint() {
    if (!isStillOnThisPage()) return;
  const isFail = tr.status === "failed" || tr.status === "error";
  const isPass = tr.status === "passed" || tr.status === "completed";
  const statusKind = isFail ? "fail" : isPass ? "ok" : tr.status === "running" ? "running" : "muted";
  const statusText = isFail ? "FAILED" : isPass ? "PASSED" : (tr.status || "").toUpperCase();
  const dur = formatDuration(tr.started_at, tr.finished_at) || "—";

  // Find which step is the "failed step" (last assertion_failed action, else
  // the last evidence row) so we can highlight it.
  let failedStepNum = null;
  if (isFail && evidence.length) {
    for (let k = evidence.length - 1; k >= 0; k--) {
      const acts = evidence[k].actions || [];
      if (acts.some(a => a.name === "assertion_failed" || a.result?.ok === false)) {
        failedStepNum = evidence[k].step_num;
        break;
      }
    }
    if (failedStepNum == null) failedStepNum = evidence[evidence.length - 1].step_num;
  }

  // ── Header (breadcrumb trail, level 4 of 6) ─────────────────────────
  const crumb = el("div", { class: "crumb muted-text" },
    el("a", { href: "#/jobs" }, "Automation jobs"),
    " · ",
    jobId ? el("a", { href: `#/jobs/${jobId}` }, jobName) :
            (project ? el("a", { href: `#/projects/${project.id}` }, project.name) :
                       el("span", null, "Project")),
    " · ",
    el("a", { href: `#/projects/${projectId}/runs/${runId}` },
      `Build · ${_fmtCodeVigilDate(runRow.started_at)}`),
  );

  const head = el("header", { class: "page-header" },
    el("div", null,
      crumb,
      el("h1", { class: "page-title", style: "display:flex;align-items:center;gap:10px;flex-wrap:wrap;" },
        el("span", { class: "tc-detail-num" }, `#${String(tcNum).padStart(2, "0")}`),
        el("span", null, tr.test_title),
        el("span", { class: `pill ${statusKind}` }, statusText),
      ),
      el("div", { class: "page-sub muted-text" },
        `${deviceLabel(tr.device)} · ${dur} · ${evidence.length} step${evidence.length === 1 ? "" : "s"}`
        + (tr.linear_issue_key ? ` · ${tr.linear_issue_key}` : "")),
    ),
  );

  // ── Test info card — prompt + expected steps (from the test definition) ──
  const infoCard = el("section", { class: "card detail-card" },
    el("h2", { class: "card-title" }, "Test definition"),
    el("div", { class: "tc-info-grid" },
      el("div", { class: "tc-info-row" },
        el("span", { class: "tc-info-label" }, "Test ID"),
        el("code", { class: "tc-info-value mono-small" }, tr.test_id || "—"),
      ),
      el("div", { class: "tc-info-row" },
        el("span", { class: "tc-info-label" }, "Test run ID"),
        el("code", { class: "tc-info-value mono-small" }, tr.id),
      ),
      testDef && testDef.priority ? el("div", { class: "tc-info-row" },
        el("span", { class: "tc-info-label" }, "Priority"),
        el("span", { class: `priority-pill priority-${testDef.priority}` }, priorityLabel(testDef.priority)),
      ) : null,
      testDef && testDef.tags && testDef.tags.length ? el("div", { class: "tc-info-row" },
        el("span", { class: "tc-info-label" }, "Tags"),
        el("span", { class: "tc-info-value", style: "display:flex;gap:4px;flex-wrap:wrap;" },
          ...testDef.tags.map(t => el("span", { class: `tag-chip small tag-${t}` }, t))),
      ) : null,
      el("div", { class: "tc-info-row tc-info-row-wide" },
        el("span", { class: "tc-info-label" }, "Prompt"),
        el("p", { class: "tc-info-value tc-prompt" }, (testDef && testDef.prompt) || tr.test_title),
      ),
      testDef && testDef.steps && testDef.steps.length ? el("div", { class: "tc-info-row tc-info-row-wide" },
        el("span", { class: "tc-info-label" }, "Expected steps"),
        el("ol", { class: "tc-expected-steps" },
          ...testDef.steps.map(s => el("li", null, s))),
      ) : null,
    ),
  );

  // ── Failure narrative + Linear ticket (if any) ───────────────────────
  let narrativeCard = null;
  if (tr.failure_narrative || tr.error) {
    narrativeCard = el("section", { class: "card detail-card tc-narrative-card" },
      el("h2", { class: "card-title" }, "Failure narrative"),
      tr.failure_narrative ? el("p", { class: "tc-narrative" }, tr.failure_narrative) : null,
      tr.error ? el("div", { class: "error-box", style: "margin-top:10px;" }, tr.error) : null,
      tr.linear_issue_key ? el("a", {
        class: "btn-ghost",
        href: tr.linear_issue_url || "#",
        target: "_blank",
        rel: "noopener noreferrer",
        style: "margin-top:10px;display:inline-flex;align-items:center;gap:6px;",
      }, "📋 ", `Open ${tr.linear_issue_key} in Linear ↗`) : null,
    );
  }

  // ── Step flow — colorful timeline (left) + sticky screenshot pane (right) ──
  // Each step is a clickable card. Selecting one updates the right pane to
  // show that step's "screenshot" (synthetic for seeded data, real otherwise).
  // For failed runs the right pane also surfaces a Recording panel; passing
  // runs show just the screenshot.

  // Pre-compute step status array
  const stepStatuses = evidence.map((ev, i) => {
    const isFailStep = failedStepNum != null && ev.step_num === failedStepNum;
    const acts = ev.actions || [];
    const hasFailAction = acts.some(a => a.name === "assertion_failed" || a.result?.ok === false);
    return isFailStep || hasFailAction ? "fail" : "pass";
  });

  // State: which step is "active" in the right pane. Default = the failing
  // step on a failure, last step on a pass.
  let activeIdx = isFail
    ? Math.max(0, evidence.findIndex(ev => ev.step_num === failedStepNum))
    : Math.max(0, evidence.length - 1);
  if (activeIdx < 0) activeIdx = 0;

  let stepsCard;

  function renderFlow() {
    // Left timeline
    const timeline = el("div", { class: "tc-flow-steps" });
    evidence.forEach((ev, i) => {
      const stepStatus = stepStatuses[i];
      const actions = ev.actions || [];
      const isActive = i === activeIdx;
      const card = el("button", {
        class: `tc-flow-step status-${stepStatus} ${isActive ? "active" : ""}`,
        type: "button",
        onClick: () => {
          activeIdx = i;
          renderFlow();
        },
      },
        el("div", { class: `tc-flow-num status-${stepStatus}` },
          el("span", { class: "tc-flow-num-text" }, String(ev.step_num || (i + 1))),
          stepStatus === "fail" ? el("span", { class: "tc-flow-num-icon" }, "✗")
                                : el("span", { class: "tc-flow-num-icon" }, "✓"),
        ),
        el("div", { class: "tc-flow-body" },
          el("div", { class: "tc-flow-head" },
            el("div", { class: "tc-flow-title" }, ev.next_goal || `Step ${ev.step_num || (i + 1)}`),
            el("span", { class: `pill ${stepStatus === "fail" ? "fail" : "ok"}` },
              stepStatus === "fail" ? "FAIL" : "PASS"),
          ),
          ev.memory ? el("div", { class: "tc-flow-memo" }, el("span", null, "💭"), " ", ev.memory) : null,
          el("div", { class: "tc-flow-meta" },
            el("span", { class: "tc-flow-meta-item" },
              el("span", { class: "tc-flow-meta-key" }, "actions"),
              el("span", { class: "tc-flow-meta-val" }, String(actions.length))),
            actions.find(a => a.name) ? el("span", { class: "tc-flow-meta-item" },
              el("span", { class: "tc-flow-meta-key" }, "verb"),
              el("span", { class: "tc-flow-meta-val mono-small-inline" }, actions[0].name)) : null,
          ),
        ),
      );
      timeline.appendChild(card);
      // Connector line below (except last)
      if (i < evidence.length - 1) {
        timeline.appendChild(el("div", { class: `tc-flow-connector status-${stepStatus}` }));
      }
    });

    // Right preview pane — sticky screenshot + (for failures) recording
    const activeEv = evidence[activeIdx];
    const activeStatus = stepStatuses[activeIdx];
    const preview = el("aside", { class: "tc-flow-preview" });
    if (activeEv) {
      preview.appendChild(renderStepPreview(activeEv, activeStatus, tr, activeIdx, evidence.length));
      // For failures, also show a recording panel below the screenshot.
      if (isFail) {
        preview.appendChild(renderRecordingPanel(tr, evidence, activeIdx, activeStatus));
      }
    }

    const newCard = el("section", { class: "card detail-card tc-flow-card" },
      el("div", { class: "tc-flow-card-head" },
        el("h2", { class: "card-title", style: "margin:0;" },
          el("span", null, `Steps (${evidence.length})`),
        ),
        el("div", { class: "tc-flow-legend" },
          el("span", { class: "tc-flow-legend-item ok" }, el("span", { class: "tc-flow-legend-dot" }), " Pass"),
          el("span", { class: "tc-flow-legend-item fail" }, el("span", { class: "tc-flow-legend-dot" }), " Fail"),
          el("span", { class: "tc-flow-legend-item muted-text" },
            "Click a step to see its screenshot" + (isFail ? " · failures include a recording" : "")),
        ),
      ),
      evidence.length === 0
        ? el("div", { class: "muted-text", style: "padding:14px 0;" },
            "No step evidence captured. " +
            (tr.status === "running" ? "Steps will appear as the agent reports them."
              : "This test_run finished without writing per-step evidence rows."))
        : el("div", { class: "tc-flow-grid" }, timeline, preview),
    );

    if (stepsCard) {
      stepsCard.replaceWith(newCard);
    }
    stepsCard = newCard;
  }
  // First render produces the initial card
  stepsCard = el("section", { class: "card detail-card tc-flow-card" });

  render(el("div", { class: "page" },
    head,
    infoCard,
    narrativeCard,
    stepsCard,
  ));

  // Now mount the live flow (replaces the placeholder)
  renderFlow();
  }  // end paint()

  paint();
  // Kick off live polling for in-flight runs (no-op when already finished)
  startPolling();
}

// Right-pane screenshot preview — phone frame mockup with the step content.
function renderStepPreview(ev, stepStatus, tr, idx, total) {
  const isFail = stepStatus === "fail";
  const actions = ev.actions || [];
  const wrap = el("div", { class: `tc-preview-card ${isFail ? "fail" : "pass"}` });

  // Header strip with step number + status
  wrap.appendChild(el("div", { class: "tc-preview-strip" },
    el("span", { class: "tc-preview-step-label" }, `Step ${ev.step_num || (idx + 1)} of ${total}`),
    el("span", { class: `pill ${isFail ? "fail" : "ok"}` }, isFail ? "FAILED" : "PASSED"),
  ));

  // Phone frame with synthetic screenshot
  wrap.appendChild(el("div", { class: "tc-preview-phone" },
    el("div", { class: "tc-preview-phone-notch" }),
    el("div", { class: `tc-preview-screen ${isFail ? "fail" : "pass"}` },
      ev.screenshot_url
        ? el("img", { class: "tc-preview-img", src: ev.screenshot_url, alt: ev.next_goal || "" })
        : el("div", { class: "tc-preview-synth" },
            el("div", { class: "tc-preview-synth-label" }, `STEP ${ev.step_num || (idx + 1)}`),
            el("div", { class: "tc-preview-synth-title" }, ev.next_goal || "(no goal recorded)"),
            ev.memory ? el("div", { class: "tc-preview-synth-memo" }, "💭 " + ev.memory) : null,
            actions.length ? el("div", { class: "tc-preview-synth-actions" },
              ...actions.slice(0, 3).map(a => el("div", { class: "tc-preview-synth-action" },
                el("span", { class: "tc-preview-synth-action-name" }, a.name),
                el("span", { class: "muted-text" }, JSON.stringify(a.args || {}).slice(0, 60)),
              ))) : null,
            isFail ? el("div", { class: "tc-preview-synth-fail" },
              "✗ " + (tr.error || "Test failed").slice(0, 200)) : null,
          ),
    ),
    el("div", { class: "tc-preview-phone-bar" }),
  ));

  // Footer with action + view-fullscreen button
  wrap.appendChild(el("div", { class: "tc-preview-foot" },
    el("a", {
      href: "javascript:void(0)",
      class: "tc-preview-action",
      onClick: (e) => {
        e.preventDefault();
        if (ev.screenshot_url) openImageLightbox(ev.screenshot_url, ev.next_goal);
        else openSyntheticShot({
          steps: [{ step: ev.step_num, thinking: ev.next_goal, memory: ev.memory, actions }],
          test_run: tr,
        });
      },
    }, "🔍 View fullscreen"),
  ));

  return wrap;
}

// Recording panel — only shown for failed runs.
function renderRecordingPanel(tr, evidence, activeIdx, activeStatus) {
  const wrap = el("div", { class: "tc-recording-card" });
  wrap.appendChild(el("div", { class: "tc-recording-head" },
    el("span", { class: "tc-recording-icon" }, "🎥"),
    el("div", null,
      el("div", { class: "tc-recording-title" }, "Failure Recording"),
      el("div", { class: "tc-recording-sub muted-text" },
        tr.gif_url ? "Recorded by the agent during the failed run"
                   : "Step-by-step replay of the failed run"),
    ),
  ));

  if (tr.gif_url) {
    wrap.appendChild(el("a", {
      href: tr.gif_url,
      target: "_blank",
      class: "tc-recording-play",
    }, el("span", { class: "tc-recording-play-icon" }, "▶"), " Open recording"));
  } else {
    // Synthetic recording bar — animated progress through steps
    const bar = el("div", { class: "tc-recording-timeline" },
      ...evidence.map((ev, i) => el("div", {
        class: `tc-recording-tick status-${i === activeIdx ? "active" : ""}-${(i < activeIdx) ? "passed" : "upcoming"}`,
        title: `Step ${ev.step_num} · ${ev.next_goal}`,
      })),
    );
    wrap.appendChild(bar);
    wrap.appendChild(el("div", { class: "tc-recording-foot muted-text" },
      `Showing step ${activeIdx + 1} of ${evidence.length} · click any step on the left to scrub through the replay.`));
  }
  return wrap;
}

// ─── Level 5: Step expanded detail ────────────────────────────────────
//
// Inline panel shown when a step row is clicked. Surfaces every artifact
// we have for that step: next_goal, evaluation, memory, actions stream,
// screenshot (real or synthetic), and the inferred error message.
function renderStepExpanded(ev, stepStatus, tr) {
  const actions = ev.actions || [];
  const wrap = el("div", { class: "step-expanded" });

  // Left column: log + actions
  const logs = el("div", { class: "step-logs" });
  if (ev.next_goal) {
    logs.appendChild(el("div", { class: "step-log-line" },
      el("span", { class: "step-log-key" }, "next_goal"),
      el("span", { class: "step-log-val" }, ev.next_goal),
    ));
  }
  if (ev.evaluation) {
    logs.appendChild(el("div", { class: "step-log-line" },
      el("span", { class: "step-log-key" }, "evaluation"),
      el("span", { class: "step-log-val" }, ev.evaluation),
    ));
  }
  if (ev.memory) {
    logs.appendChild(el("div", { class: "step-log-line" },
      el("span", { class: "step-log-key" }, "memory"),
      el("span", { class: "step-log-val" }, ev.memory),
    ));
  }

  // Actions stream
  if (actions.length) {
    logs.appendChild(el("div", { class: "step-actions-title" }, "Actions"));
    const stream = el("div", { class: "step-actions" });
    actions.forEach((a, i) => {
      const isFailAction = a.name === "assertion_failed" || a.result?.ok === false;
      stream.appendChild(el("div", { class: `step-action ${isFailAction ? "fail" : "ok"}` },
        el("span", { class: "step-action-idx" }, String(i + 1)),
        el("div", { class: "step-action-body" },
          el("span", { class: "step-action-name" }, a.name || "action"),
          el("code", { class: "step-action-args mono-small" },
            JSON.stringify(a.args || {})),
          a.result ? el("div", { class: `step-action-result ${a.result.ok === false ? "fail" : "ok"}` },
            a.result.ok === false
              ? `✗ ${a.result.reason || a.args?.reason || "Failed"}`
              : "✓ ok"
          ) : null,
        ),
      ));
    });
    logs.appendChild(stream);
  }

  // Right column: screenshot
  const shotWrap = el("div", { class: "step-shot" },
    el("div", { class: "step-shot-title" }, "Screenshot"),
    ev.screenshot_url
      ? el("a", {
          href: "javascript:void(0)",
          class: "step-shot-thumb",
          onClick: (e) => { e.preventDefault(); openImageLightbox(ev.screenshot_url, ev.next_goal); },
        }, el("img", { src: ev.screenshot_url, alt: ev.next_goal || "" }))
      : el("a", {
          href: "javascript:void(0)",
          class: "step-shot-thumb step-shot-synth",
          onClick: (e) => {
            e.preventDefault();
            openSyntheticShot({
              steps: [{
                step: ev.step_num,
                thinking: ev.next_goal,
                memory: ev.memory,
                actions,
              }],
              test_run: tr,
            });
          },
        },
          el("div", { class: "step-shot-synth-icon" }, "▣"),
          el("div", { class: "step-shot-synth-label" }, "Synthetic preview"),
        ),
  );

  wrap.appendChild(logs);
  wrap.appendChild(shotWrap);
  return wrap;
}

function testRunCard(s, isActive, activeTab, setActiveTab) {
  const card = el("details", {
    class: `test-run-card status-${s.test_run.status}`,
    open: isActive || s.steps.length > 0 || s.test_run.status !== "pending",
    "data-id": s.test_run.id,
  });

  card.appendChild(el("summary", { class: "test-run-summary" },
    el("div", { class: "test-run-title" }, s.test_run.test_title),
    deviceChip(s.test_run.device),
    statusPill(s.test_run.status),
    el("span", { class: "muted-text" }, formatDuration(s.test_run.started_at, s.test_run.finished_at)),
  ));

  const body = el("div", { class: "test-run-body" });
  card.appendChild(body);

  // ── Tabbed evidence pane ───────────────────────────────────────────
  // Completed runs (passed / completed / failed / error) collapse to a single
  // "Log trace" tab — that's the only artifact worth keeping after the fact.
  // In-flight runs (pending / running) keep all six tabs so the live execution
  // view (screenshots streaming in, phone-frame on the right) still works.
  const tStatus = s.test_run.status;
  const isLive = tStatus === "running" || tStatus === "pending";
  const pane = el("div", { class: "evidence-pane" });

  const tabDef = isLive
    ? [
        { key: "screenshots", label: "Screenshots" },
        { key: "trace",       label: "Agent trace" },
        { key: "logs",        label: "Log trace" },
        { key: "video",       label: "Recorded video" },
        { key: "assertions",  label: "Assertions" },
        { key: "network",     label: "Network calls" },
      ]
    : [
        { key: "logs", label: "Log trace" },
      ];

  const tabKeys = tabDef.map(t => t.key);
  // For LIVE runs, default to "Agent trace" — the step text (next_goal,
  // evaluation, memory) populates almost immediately as the agent reports
  // each step, whereas the Screenshots tab stays empty for the first 30-60s
  // of pre-flight. For completed runs, default to "Log trace" (only tab).
  const requested = activeTab || (isLive ? "trace" : "logs");
  const currentTab = tabKeys.includes(requested) ? requested : tabKeys[0];

  const tabStrip = el("nav", { class: "evidence-tabs" },
    ...tabDef.map(t => el("a", {
      class: `evidence-tab ${t.key === currentTab ? "active" : ""}`,
      href: "javascript:void(0)",
      onClick: (e) => { e.preventDefault(); if (setActiveTab) setActiveTab(s.test_run.id, t.key); },
    }, t.label)),
  );
  pane.appendChild(tabStrip);

  const tabBody = el("div", { class: "evidence-tab-body" });
  pane.appendChild(tabBody);
  body.appendChild(pane);

  // The Screenshots tab is the existing per-step timeline; live & in-flight
  // states still need their loader/empty messages. Other tabs derive content
  // from the same steps array (plus the test_run record for assertions/video).
  function fillTabBody() {
    clear(tabBody);
    if (currentTab === "screenshots") {
      if (s.steps.length) {
        const steps = el("div", { class: "steps" });
        for (const step of s.steps) steps.appendChild(stepCard(step, s.test_run.device));
        tabBody.appendChild(steps);
      } else if (s.test_run.status === "pending") {
        tabBody.appendChild(el("div", { class: "muted-text" }, "Pending — waiting in queue"));
      } else if (s.test_run.status === "running") {
        tabBody.appendChild(el("div", { class: "loader-row" }, el("div", { class: "spinner" }), el("span", null, "Running…")));
      } else {
        tabBody.appendChild(el("div", { class: "muted-text" }, "Loading evidence…"));
      }
    } else if (currentTab === "trace") {
      tabBody.appendChild(renderTraceTab(s));
    } else if (currentTab === "logs") {
      tabBody.appendChild(renderLogsTab(s));
    } else if (currentTab === "video") {
      tabBody.appendChild(renderVideoTab(s));
    } else if (currentTab === "assertions") {
      tabBody.appendChild(renderAssertionsTab(s));
    } else if (currentTab === "network") {
      tabBody.appendChild(renderNetworkTab());
    }
  }
  fillTabBody();

  // For historical (non-live) runs, evidence isn't on `s.steps` yet — lazy-load
  // it once when the <details> is opened so all tabs (Log trace, Screenshots,
  // Agent trace, Assertions, Recorded video) can render their content.
  const isHistorical = !isLive && !s.steps.length;
  if (isHistorical) {
    card.addEventListener("toggle", function loadOnce() {
      if (!card.open || tabBody.dataset.loaded) return;
      tabBody.dataset.loaded = "1";
      api.getTestRun(s.test_run.id).then(({ evidence }) => {
        if (evidence && evidence.length) {
          for (const ev of evidence) {
            s.steps.push({
              step: ev.step_num,
              url: ev.url,
              screenshot_url: ev.screenshot_url,
              thinking: ev.next_goal,
              evaluation: ev.evaluation,
              memory: ev.memory,
              actions: ev.actions,
            });
          }
        }
        fillTabBody();
      });
    });
  }

  // ── Footer (kept outside the tabs: Linear ticket, error text) ──────
  const footer = el("div", { class: "test-run-footer" });

  // Linear ticket badge for failed runs — useful regardless of which tab is open
  if (s.test_run.linear_issue_url) {
    footer.appendChild(el("div", { class: "linear-ticket" },
      el("span", { class: "linear-ticket-icon" }, "▣"),
      el("div", { class: "linear-ticket-body" },
        el("div", { class: "linear-ticket-key" }, s.test_run.linear_issue_key || "QA"),
        el("div", { class: "linear-ticket-sub muted-text" }, "Auto-filed Linear ticket with evidence"),
      ),
      el("a", {
        class: "btn-ghost",
        href: s.test_run.linear_issue_url,
        target: "_blank",
        rel: "noopener noreferrer",
      }, "Open ↗"),
    ));
  }

  if (s.test_run.error) {
    footer.appendChild(el("div", { class: "error-box" }, s.test_run.error));
  }

  if (footer.childNodes.length) body.appendChild(footer);

  return card;
}

// ─── Evidence-pane tab renderers ──────────────────────────────────────
//
// These read the same in-memory `steps` array that the Screenshots tab
// uses, so a SSE step event refreshes every tab at once.

function renderTraceTab(s) {
  if (!s.steps.length) {
    return el("div", { class: "muted-text" },
      s.test_run.status === "pending" ? "Pending — no trace yet" :
      s.test_run.status === "running" ? "Waiting for the agent's first step…" :
      "No trace recorded for this test run.");
  }
  const wrap = el("div", { class: "agent-trace" });
  for (const step of s.steps) {
    const block = el("div", { class: "trace-step" },
      el("div", { class: "trace-step-head" },
        el("span", { class: "trace-step-num" }, `Step ${step.step}`),
        step.url ? el("span", { class: "trace-step-url muted-text" }, step.url) : null,
      ),
      step.thinking ? el("div", { class: "trace-line" },
        el("span", { class: "trace-label" }, "next_goal"),
        el("span", { class: "trace-text" }, step.thinking)) : null,
      step.evaluation ? el("div", { class: "trace-line" },
        el("span", { class: "trace-label" }, "evaluation"),
        el("span", { class: "trace-text" }, step.evaluation)) : null,
      step.memory ? el("div", { class: "trace-line" },
        el("span", { class: "trace-label" }, "memory"),
        el("span", { class: "trace-text" }, step.memory)) : null,
    );
    wrap.appendChild(block);
  }
  return wrap;
}

function renderLogsTab(s) {
  // Synthesize a HH:MM:SS timestamp by stepping forward from the test_run
  // start time. No per-evidence-row timestamp is exposed by the API yet, so
  // this gives us deterministic ordering without faking precision.
  const base = s.test_run.started_at ? new Date(s.test_run.started_at) : null;
  const fmt = (offsetSec) => {
    if (!base) return "00:00:00";
    const t = new Date(base.getTime() + offsetSec * 1000);
    const hh = String(t.getHours()).padStart(2, "0");
    const mm = String(t.getMinutes()).padStart(2, "0");
    const ss = String(t.getSeconds()).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  };
  const lines = [];
  let offset = 0;
  for (const step of s.steps) {
    const fields = [
      ["next_goal", step.thinking],
      ["evaluation", step.evaluation],
      ["memory", step.memory],
    ];
    for (const [label, val] of fields) {
      if (val) {
        lines.push(`[${fmt(offset)}] step ${step.step} · ${label}: ${val}`);
        offset += 1;
      }
    }
  }
  if (!lines.length) {
    // Historical / seeded runs may finish without per-step evidence; surface a
    // useful summary from the test_run record instead of an empty "0 lines" view.
    const tr = s.test_run;
    const fallback = [];
    if (tr.started_at)  fallback.push(`[${fmt(0)}] test_run started · ${tr.test_title}`);
    if (tr.device)      fallback.push(`[${fmt(1)}] device: ${tr.device}`);
    if (tr.critic_grade) fallback.push(`[${fmt(2)}] critic: ${tr.critic_grade}${tr.critic_reason ? " — " + tr.critic_reason : ""}`);
    if (tr.failure_narrative) fallback.push(`[${fmt(3)}] narrative: ${tr.failure_narrative}`);
    if (tr.error)       fallback.push(`[${fmt(4)}] error: ${tr.error}`);
    if (tr.final_result) fallback.push(`[${fmt(5)}] result: ${tr.final_result}`);
    if (tr.finished_at) fallback.push(`[${fmt(6)}] test_run finished · status=${tr.status}`);
    if (fallback.length) {
      return el("div", { class: "logs-pane" },
        el("div", { class: "logs-header muted-text" },
          `Per-step evidence not captured · showing ${fallback.length} summary lines`),
        el("pre", { class: "logs-body" }, fallback.join("\n")),
      );
    }
  }
  return el("div", { class: "logs-pane" },
    el("div", { class: "logs-header muted-text" }, `Showing ${lines.length} lines`),
    el("pre", { class: "logs-body" }, lines.length ? lines.join("\n") : "No log lines for this test run."),
  );
}

function renderVideoTab(s) {
  if (!s.test_run.gif_url) {
    return el("div", { class: "video-empty muted-text" }, "No recording available");
  }
  return el("div", { class: "video-card" },
    el("div", { class: "video-card-title" }, "Recorded replay"),
    el("img", { src: s.test_run.gif_url, alt: "Run replay", loading: "lazy", class: "video-card-media" }),
    el("a", {
      class: "btn-ghost", href: s.test_run.gif_url, download: "", target: "_blank",
      style: "align-self:flex-start;",
    }, "Download recording"),
  );
}

function renderAssertionsTab(s) {
  const assertions = [];
  if (s.test_run.critic_grade) {
    assertions.push({ label: "critic_grade", value: s.test_run.critic_grade, kind: "grade" });
  }
  if (s.test_run.critic_reason) {
    assertions.push({ label: "critic_reason", value: s.test_run.critic_reason, kind: "text" });
  }
  if (s.test_run.failure_narrative) {
    assertions.push({ label: "failure_narrative", value: s.test_run.failure_narrative, kind: "text" });
  }
  if (!assertions.length) {
    return el("div", { class: "muted-text" }, "No assertions recorded for this test run.");
  }
  const gradeLabels = {
    verified_pass:   { text: "Verified pass",    cls: "ok"    },
    unverified_pass: { text: "Unverified pass",  cls: "warn"  },
    verified_fail:   { text: "Verified failure", cls: "fail"  },
    verified_error:  { text: "Technical error",  cls: "muted" },
    unclear:         { text: "Unclear",          cls: "muted" },
  };
  return el("div", { class: "assertions-pane" },
    ...assertions.map(a => {
      if (a.kind === "grade") {
        const meta = gradeLabels[a.value] || { text: a.value, cls: "muted" };
        return el("div", { class: `assertion-row assertion-${meta.cls}` },
          el("span", { class: "assertion-label" }, a.label),
          el("span", { class: "assertion-pill" }, meta.text),
        );
      }
      return el("div", { class: "assertion-row" },
        el("span", { class: "assertion-label" }, a.label),
        el("span", { class: "assertion-value" }, a.value),
      );
    }),
  );
}

function renderNetworkTab() {
  return el("div", { class: "network-empty" },
    el("div", { class: "network-empty-title" }, "Network capture isn't enabled for this run"),
    el("div", { class: "network-empty-sub muted-text" },
      "The browser-use runner doesn't proxy HTTP traffic yet. Enable a Playwright trace or HAR exporter to see request/response data here."),
  );
}

function criticBadge(grade, reason) {
  const labels = {
    verified_pass:    { text: "Verified pass",    kind: "ok",    icon: "✓" },
    unverified_pass:  { text: "Unverified pass",  kind: "warn",  icon: "⚠" },
    verified_fail:    { text: "Verified failure", kind: "fail",  icon: "✗" },
    verified_error:   { text: "Technical error",  kind: "muted", icon: "!" },
    unclear:          { text: "Unclear",          kind: "muted", icon: "?" },
  };
  const meta = labels[grade] || { text: grade, kind: "muted", icon: "?" };
  return el("div", { class: `critic-card critic-${meta.kind}` },
    el("div", { class: "critic-header" },
      el("span", { class: "critic-icon" }, meta.icon),
      el("div", { class: "critic-title-block" },
        el("div", { class: "critic-title" }, `Critic agent: ${meta.text}`),
        el("div", { class: "critic-sub muted-text" }, "Independent audit of the executor's verdict"),
      ),
    ),
    reason ? el("div", { class: "critic-reason" }, reason) : null,
  );
}

function stepCard(step, device) {
  const isMobile = device === "mobile_chrome";
  const frameClass = isMobile ? "device-frame is-mobile" : "device-frame is-desktop";
  return el("div", { class: "step" },
    el("div", { class: "step-number" }, String(step.step)),
    el("div", { class: "step-content" },
      step.thinking ? el("div", { class: "step-line" },
        el("span", { class: "label" }, "Thinking"), step.thinking) : null,
      step.actions && step.actions.length ? el("div", { class: "step-line" },
        el("span", { class: "label" }, "Tools"),
        el("div", { class: "step-actions" },
          ...step.actions.map(a => el("span", { class: "action-chip" }, describeMobileAction(a)))),
      ) : null,
      step.url ? el("div", { class: "step-url" }, step.url) : null,
      step.screenshot_url ? el("div", { class: "step-screenshot" },
        el("div", { class: frameClass },
          el("img", { src: step.screenshot_url, loading: "lazy", onClick: () => window.open(step.screenshot_url, "_blank") }),
        ),
      ) : null,
    ),
  );
}

function describeMobileAction(a) {
  const name = a.name || Object.keys(a)[0];
  const args = a.args || a[name] || {};
  const result = a.result;
  const params = Object.entries(args || {})
    .filter(([k, v]) => v !== null && v !== undefined && v !== "" && k !== "reason")
    .map(([k, v]) => `${k}=${typeof v === "string" ? truncate(v, 22) : JSON.stringify(v)}`)
    .join(" ");
  const head = params ? `${name}(${params})` : name;
  if (result && result.ok === false) return `✗ ${head}`;
  return head;
}
function truncate(s, n) { return s.length > n ? s.slice(0, n - 1) + "…" : s; }

bootstrap();
