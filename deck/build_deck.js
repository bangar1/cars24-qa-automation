// Cars24 QA Automation — Hackathon Deck
// Cars24 Token 2026, Problem Statement #5 — "Agentic QA Team"
//
// Run:  node build_deck.js
// Output: ./Cars24-Agentic-QA.pptx

const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const {
  FaClock, FaUnlink, FaBug, FaPenNib, FaRobot, FaCheckCircle,
  FaSearch, FaEye, FaChartLine, FaMicrophone, FaCompass, FaBalanceScale,
  FaDollarSign, FaBolt, FaCircle,
} = require("react-icons/fa");

// ─── Design tokens ─────────────────────────────────────────────────────
const C = {
  bgDark:   "0F172A",  // slate-900
  bgLight:  "F8FAFC",  // slate-50
  surface:  "FFFFFF",
  ink:      "0F172A",
  inkSoft:  "334155",  // slate-700
  muted:    "64748B",  // slate-500
  rule:     "E2E8F0",  // slate-200
  teal:     "14B8A6",  // teal-500
  tealDeep: "0F766E",  // teal-700
  tealSoft: "CCFBF1",  // teal-100
  orange:   "F97316",  // orange-500
  orangeSoft: "FED7AA", // orange-200
  paleNavy: "1E293B",  // slate-800 (used on dark slides for cards)
  chipNavy: "334155",
  white:    "FFFFFF",
};

const H = "Calibri";   // header
const B = "Calibri";   // body

// ─── Icon → base64 PNG helper ──────────────────────────────────────────
async function iconPng(Icon, color, size = 256) {
  const svg = ReactDOMServer.renderToStaticMarkup(
    React.createElement(Icon, { color: "#" + color, size: String(size) })
  );
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}

// ─── Drawing helpers ───────────────────────────────────────────────────
function header(slide, text, sub) {
  // Eyebrow chip + title + optional sub. NOTE: no accent line under title.
  slide.addText("CARS24 TOKEN 2026 · PS #5 · AGENTIC QA TEAM", {
    x: 0.5, y: 0.32, w: 9, h: 0.28,
    fontFace: H, fontSize: 10, bold: true,
    color: C.teal, charSpacing: 4, margin: 0,
  });
  slide.addText(text, {
    x: 0.5, y: 0.60, w: 9, h: 0.7,
    fontFace: H, fontSize: 30, bold: true,
    color: C.ink, align: "left", margin: 0,
  });
  if (sub) {
    slide.addText(sub, {
      x: 0.5, y: 1.28, w: 9, h: 0.35,
      fontFace: B, fontSize: 14,
      color: C.muted, align: "left", margin: 0,
    });
  }
}

function footer(slide, pageNum, totalPages) {
  // Subtle slide number + brand. Right-aligned.
  slide.addText(
    [
      { text: "Cars24 · Agentic QA", options: { color: C.muted } },
      { text: "   ", options: {} },
      { text: `${pageNum} / ${totalPages}`, options: { color: C.muted } },
    ],
    {
      x: 5, y: 5.3, w: 4.5, h: 0.25,
      fontFace: B, fontSize: 9, align: "right", margin: 0,
    },
  );
}

// Capability / feature card (used on multiple slides).
function featureCard(slide, x, y, w, h, opts) {
  // Card background
  slide.addShape("rect", {
    x, y, w, h,
    fill: { color: C.surface },
    line: { color: C.rule, width: 0.75 },
  });
  // Icon circle
  const circleSize = 0.55;
  slide.addShape("ellipse", {
    x: x + 0.3, y: y + 0.3, w: circleSize, h: circleSize,
    fill: { color: opts.circleFill || C.tealSoft },
    line: { color: opts.circleFill || C.tealSoft, width: 0 },
  });
  if (opts.iconData) {
    slide.addImage({
      data: opts.iconData,
      x: x + 0.3 + 0.13, y: y + 0.3 + 0.13,
      w: circleSize - 0.26, h: circleSize - 0.26,
    });
  }
  // Title (right of icon)
  slide.addText(opts.title, {
    x: x + 1.0, y: y + 0.26, w: w - 1.2, h: 0.38,
    fontFace: H, fontSize: 13, bold: true, color: C.ink, margin: 0,
  });
  // Body (below)
  slide.addText(opts.body, {
    x: x + 0.3, y: y + 0.92, w: w - 0.6, h: h - 1.0,
    fontFace: B, fontSize: 10.5, color: C.inkSoft,
    valign: "top", margin: 0, paraSpaceAfter: 2,
  });
}

// Numbered step block.
function stepBlock(slide, x, y, w, h, n, title, body) {
  // Number badge
  slide.addShape("ellipse", {
    x, y, w: 0.55, h: 0.55,
    fill: { color: C.ink }, line: { color: C.ink, width: 0 },
  });
  slide.addText(String(n), {
    x, y, w: 0.55, h: 0.55,
    fontFace: H, fontSize: 18, bold: true, color: C.white,
    align: "center", valign: "middle", margin: 0,
  });
  // Title
  slide.addText(title, {
    x: x + 0.7, y, w: w - 0.7, h: 0.45,
    fontFace: H, fontSize: 14, bold: true, color: C.ink, margin: 0,
    valign: "top",
  });
  // Body
  slide.addText(body, {
    x: x + 0.7, y: y + 0.45, w: w - 0.7, h: h - 0.45,
    fontFace: B, fontSize: 11.5, color: C.inkSoft,
    margin: 0, valign: "top",
  });
}

// Big-number stat callout.
function statCallout(slide, x, y, w, h, number, label, sub, accent) {
  slide.addShape("rect", {
    x, y, w, h,
    fill: { color: C.surface },
    line: { color: C.rule, width: 0.75 },
  });
  slide.addText(number, {
    x: x + 0.15, y: y + 0.18, w: w - 0.3, h: 0.85,
    fontFace: H, fontSize: 36, bold: true,
    color: accent || C.teal, align: "left", margin: 0,
  });
  slide.addText(label, {
    x: x + 0.15, y: y + 1.05, w: w - 0.3, h: 0.32,
    fontFace: H, fontSize: 12, bold: true, color: C.ink, margin: 0,
  });
  if (sub) {
    slide.addText(sub, {
      x: x + 0.15, y: y + 1.35, w: w - 0.3, h: 0.5,
      fontFace: B, fontSize: 10, color: C.muted, margin: 0,
      valign: "top",
    });
  }
}

// ────────────────────────────────────────────────────────────────────────
// Main build
// ────────────────────────────────────────────────────────────────────────
async function build() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_16x9";  // 10" x 5.625"
  pres.author = "Cars24 QA Automation Team";
  pres.title  = "Agentic QA Team — Cars24 Token 2026";

  // Pre-render icons in parallel for speed.
  const [
    icoClock, icoUnlink, icoBug, icoPen, icoRobot, icoCheck,
    icoSearch, icoEye, icoChart, icoMic, icoCompass, icoBalance, icoDollar,
  ] = await Promise.all([
    iconPng(FaClock,        C.tealDeep),
    iconPng(FaUnlink,       C.tealDeep),
    iconPng(FaBug,          C.tealDeep),
    iconPng(FaPenNib,       C.tealDeep),
    iconPng(FaRobot,        C.tealDeep),
    iconPng(FaCheckCircle,  C.tealDeep),
    iconPng(FaSearch,       C.tealDeep),
    iconPng(FaEye,          C.tealDeep),
    iconPng(FaChartLine,    C.tealDeep),
    iconPng(FaMicrophone,   C.tealDeep),
    iconPng(FaCompass,      C.orange),
    iconPng(FaBalanceScale, C.orange),
    iconPng(FaDollarSign,   C.orange),
  ]);

  const TOTAL = 10;

  // ── 1. Title (dark) ──────────────────────────────────────────────────
  {
    const s = pres.addSlide();
    s.background = { color: C.bgDark };
    // Decorative dot grid (subtle motif) — three small teal dots top-right.
    for (let i = 0; i < 3; i++) {
      s.addShape("ellipse", {
        x: 9.0 + i * 0.18, y: 0.45, w: 0.1, h: 0.1,
        fill: { color: C.teal }, line: { color: C.teal, width: 0 },
      });
    }
    // Eyebrow chip
    s.addShape("rect", {
      x: 0.5, y: 0.5, w: 4.7, h: 0.36,
      fill: { color: C.paleNavy }, line: { color: C.teal, width: 1 },
    });
    s.addText("CARS24 TOKEN 2026  ·  PROBLEM STATEMENT #5", {
      x: 0.5, y: 0.5, w: 4.7, h: 0.36,
      fontFace: H, fontSize: 10, bold: true,
      color: C.teal, align: "center", valign: "middle",
      charSpacing: 2, margin: 0,
    });
    // Main title — "Agentic QA Team"
    s.addText("Agentic QA Team", {
      x: 0.5, y: 1.5, w: 9, h: 1.2,
      fontFace: H, fontSize: 60, bold: true,
      color: C.white, align: "left", margin: 0,
    });
    // Underline accent — a short orange bar (signature motif)
    s.addShape("rect", {
      x: 0.5, y: 2.85, w: 0.7, h: 0.08,
      fill: { color: C.orange }, line: { color: C.orange, width: 0 },
    });
    // Sub-headline
    s.addText("Plain-English tests, autonomously executed and audited by GPT-4o agents.", {
      x: 0.5, y: 3.1, w: 9, h: 0.5,
      fontFace: B, fontSize: 18,
      color: "CBD5E1", align: "left", margin: 0,
    });
    // Tag line — what makes this novel
    s.addText("The QA engineer becomes the prompt.", {
      x: 0.5, y: 3.65, w: 9, h: 0.4,
      fontFace: B, fontSize: 14, italic: true,
      color: C.teal, align: "left", margin: 0,
    });
    // Footer band — built-with stack
    s.addText("Built with  ·  FastAPI  ·  GPT-4o  ·  browser-use  ·  Playwright  ·  Linear  ·  SQLite", {
      x: 0.5, y: 5.05, w: 9, h: 0.3,
      fontFace: B, fontSize: 11,
      color: C.muted, align: "left", margin: 0,
    });
  }

  // ── 2. The Problem (light) ───────────────────────────────────────────
  {
    const s = pres.addSlide();
    s.background = { color: C.bgLight };
    header(s, "QA is the bottleneck before every release",
      "Cars24 ships across web, mobile web, native Android, and iOS — manual scripting can't keep pace.");

    const pains = [
      { ico: icoClock,  t: "Writing tests > shipping features",
        b: "Each scenario takes 30–60 min to script in Selenium / Appium — longer than the dev work it covers." },
      { ico: icoUnlink, t: "Selectors break on every UI tweak",
        b: "A renamed CSS class or a moved DOM node turns the whole regression suite red overnight." },
      { ico: icoBug,    t: "Edge cases ship undiscovered",
        b: "Manual QA only tests the journey it knows about. The interesting bugs hide in journeys nobody listed." },
    ];
    const x0 = 0.5, y0 = 2.0, w = 3.0, h = 2.7, gap = 0.15;
    pains.forEach((p, i) => {
      featureCard(s, x0 + i * (w + gap), y0, w, h, {
        title: p.t, body: p.b, iconData: p.ico, circleFill: C.tealSoft,
      });
    });

    s.addText("→ Cars24's QA team needs leverage — not more hands.", {
      x: 0.5, y: 4.95, w: 9, h: 0.3,
      fontFace: B, fontSize: 13, italic: true,
      color: C.orange, align: "left", margin: 0,
    });

    footer(s, 2, TOTAL);
  }

  // ── 3. Approach (light) ──────────────────────────────────────────────
  {
    const s = pres.addSlide();
    s.background = { color: C.bgLight };
    header(s, "Tests in plain English. Execution is the agent's job.",
      "Three steps replace 60 minutes of selector wrangling.");

    const steps = [
      { n: 1, t: "Write the intent",
        b: "“Apply Petrol filter, then open the first listing and verify the EMI calculator updates when tenure changes.”" },
      { n: 2, t: "Agent decides + acts",
        b: "GPT-4o sees the live screen, picks a tool call (tap / type / swipe / press_back), browser-use executes — every step, every screen." },
      { n: 3, t: "Verdict with evidence",
        b: "Per-step screenshots, the agent's reasoning, a failure narrative, and an auto-filed Linear ticket if it failed." },
    ];
    const x0 = 0.5, w = 9, h = 0.9, gap = 0.25;
    steps.forEach((st, i) => {
      stepBlock(s, x0, 1.95 + i * (h + gap), w, h, st.n, st.t, st.b);
    });

    s.addText("From idea to verified evidence — under 2 minutes per test.", {
      x: 0.5, y: 4.95, w: 9, h: 0.3,
      fontFace: B, fontSize: 13, italic: true,
      color: C.orange, align: "left", margin: 0,
    });
    footer(s, 3, TOTAL);
  }

  // ── 4. Architecture (light) ──────────────────────────────────────────
  {
    const s = pres.addSlide();
    s.background = { color: C.bgLight };
    header(s, "Architecture", "FastAPI in the middle. Agents on every side.");

    // Layout: Browser → FastAPI → fanned out to 4 services
    const boxW = 1.65, boxH = 0.7;

    function box(x, y, w, h, label, sub, fill, textColor) {
      s.addShape("rect", {
        x, y, w, h,
        fill: { color: fill || C.surface }, line: { color: C.rule, width: 0.75 },
      });
      s.addText(label, {
        x, y: y + 0.06, w, h: 0.32,
        fontFace: H, fontSize: 12, bold: true, color: textColor || C.ink,
        align: "center", margin: 0,
      });
      if (sub) {
        s.addText(sub, {
          x, y: y + 0.38, w, h: 0.3,
          fontFace: B, fontSize: 9, color: textColor ? "CBD5E1" : C.muted,
          align: "center", margin: 0,
        });
      }
    }

    function arrow(x1, y1, x2, y2) {
      s.addShape("line", {
        x: x1, y: y1, w: x2 - x1, h: y2 - y1,
        line: { color: C.muted, width: 1.25, endArrowType: "triangle" },
      });
    }

    // Browser (left)
    box(0.5, 2.4, boxW, boxH, "Browser", "SPA + SSE", C.ink, C.white);
    // FastAPI core (center)
    box(3.0, 2.4, 2.0, boxH, "FastAPI", "routes · SSE · SQLite I/O", C.teal, C.white);
    // Right column — 4 services
    const rxs = 6.2, rxw = 3.3;
    const services = [
      { y: 0.95, l: "OpenAI",       sub: "executor · discovery · critic" },
      { y: 1.85, l: "browser-use",  sub: "Chromium agent (Playwright)" },
      { y: 2.75, l: "Linear API",   sub: "auto-files bugs on failure" },
      { y: 3.65, l: "SQLite",       sub: "projects · tests · runs · evidence" },
    ];
    services.forEach(svc => {
      box(rxs, svc.y, rxw, boxH, svc.l, svc.sub);
    });

    // Arrows: Browser → FastAPI → each service
    arrow(2.15, 2.75, 3.0, 2.75);
    services.forEach(svc => {
      arrow(5.0, 2.75, rxs, svc.y + boxH / 2);
    });

    // Stack-bar footer
    s.addText("Python 3.12  ·  GPT-4o vision + tools  ·  Playwright/Chromium  ·  Linear GraphQL  ·  Server-Sent Events", {
      x: 0.5, y: 4.85, w: 9, h: 0.3,
      fontFace: B, fontSize: 11, color: C.muted, align: "left", margin: 0,
    });
    footer(s, 4, TOTAL);
  }

  // ── 5. The Agent Loop (light) ────────────────────────────────────────
  {
    const s = pres.addSlide();
    s.background = { color: C.bgLight };
    header(s, "Inside the loop",
      "What happens between your prompt and the verdict.");

    // 5 step circles across the top with arrows
    const labels = [
      { t: "SEE",     b: "Screenshot the live page" },
      { t: "THINK",   b: "GPT-4o picks a tool call" },
      { t: "ACT",     b: "Playwright fires the action" },
      { t: "OBSERVE", b: "Stream the new screen to UI" },
      { t: "VERDICT", b: "PASS / FAIL with evidence" },
    ];
    const startX = 0.5, totalW = 9, n = labels.length;
    const slotW = totalW / n;
    const circleD = 0.85;

    labels.forEach((st, i) => {
      const cx = startX + i * slotW + (slotW - circleD) / 2;
      const cy = 2.1;
      // Circle
      s.addShape("ellipse", {
        x: cx, y: cy, w: circleD, h: circleD,
        fill: { color: C.tealSoft },
        line: { color: C.teal, width: 1.5 },
      });
      // Number
      s.addText(String(i + 1), {
        x: cx, y: cy, w: circleD, h: circleD,
        fontFace: H, fontSize: 22, bold: true,
        color: C.tealDeep, align: "center", valign: "middle", margin: 0,
      });
      // Step label
      s.addText(st.t, {
        x: startX + i * slotW, y: cy + circleD + 0.12, w: slotW, h: 0.3,
        fontFace: H, fontSize: 12, bold: true,
        color: C.ink, align: "center", margin: 0,
      });
      // Sub
      s.addText(st.b, {
        x: startX + i * slotW + 0.05, y: cy + circleD + 0.4, w: slotW - 0.1, h: 0.7,
        fontFace: B, fontSize: 10.5, color: C.inkSoft,
        align: "center", margin: 0, valign: "top",
      });
      // Arrow between (except after last)
      if (i < n - 1) {
        const ax1 = cx + circleD + 0.05;
        const ax2 = startX + (i + 1) * slotW + (slotW - circleD) / 2 - 0.05;
        s.addShape("line", {
          x: ax1, y: cy + circleD / 2, w: ax2 - ax1, h: 0,
          line: { color: C.muted, width: 1.25, endArrowType: "triangle" },
        });
      }
    });

    // Bottom call-out
    s.addShape("rect", {
      x: 0.5, y: 4.45, w: 9, h: 0.7,
      fill: { color: C.tealSoft },
      line: { color: C.teal, width: 0.75 },
    });
    s.addText(
      [
        { text: "Live preview: ", options: { bold: true, color: C.tealDeep } },
        { text: "The browser screen streams into the UI every ~500 ms — judges see exactly what the agent sees, in real time.", options: { color: C.inkSoft } },
      ],
      {
        x: 0.7, y: 4.45, w: 8.6, h: 0.7,
        fontFace: B, fontSize: 12.5, valign: "middle", margin: 0,
      },
    );

    footer(s, 5, TOTAL);
  }

  // ── 6. Key Capabilities (light) — 2×3 grid ──────────────────────────
  {
    const s = pres.addSlide();
    s.background = { color: C.bgLight };
    header(s, "Six capabilities, one platform",
      "Each one ships in this build — not slideware.");

    const caps = [
      { ico: icoPen,    t: "Plain-English tests",
        b: "Write intent in one line. No selectors. The agent finds the right element from the screen, like a human would." },
      { ico: icoSearch, t: "Discovery agent",
        b: "GPT-4o reads your product + journeys and proposes the edge cases your team likely missed — with risk labels." },
      { ico: icoEye,    t: "Critic agent",
        b: "An independent second agent re-grades every PASS against the screenshots. Catches hallucinated successes." },
      { ico: icoBug,    t: "Auto-file Linear bugs",
        b: "Failures become Linear tickets with narrative, screenshots, and run links — real or mock-mode, your choice." },
      { ico: icoChart,  t: "Heatmap + flakiness",
        b: "Per-test trend, project × day heatmap, and a priority suggestor that promotes flaky tests to P1 automatically." },
      { ico: icoMic,    t: "Voice input",
        b: "Hold the mic and talk a test into existence — ElevenLabs Scribe transcribes, GPT-4o turns it into Gherkin steps." },
    ];
    const x0 = 0.5, y0 = 1.85, w = 2.95, h = 1.55, gx = 0.10, gy = 0.15;
    caps.forEach((c, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      featureCard(s,
        x0 + col * (w + gx),
        y0 + row * (h + gy),
        w, h,
        { title: c.t, body: c.b, iconData: c.ico, circleFill: C.tealSoft },
      );
    });

    footer(s, 6, TOTAL);
  }

  // ── 7. By the Numbers (light) ────────────────────────────────────────
  {
    const s = pres.addSlide();
    s.background = { color: C.bgLight };
    header(s, "By the numbers",
      "What this build looks like, factually.");

    const stats = [
      { n: "12",   l: "SPA views",         sub: "Home, Jobs, Runs, Projects, Tests, Agents, Rulebook, Dashboards, Cost, Reports, Failures, Bugs", c: C.teal },
      { n: "127",  l: "Bugs filed",        sub: "Linear tickets auto-created across mock-mode runs", c: C.orange },
      { n: "6",    l: "Agent capabilities", sub: "Executor, Discovery, Critic, Narrative, Pricing, Voice", c: C.teal },
      { n: "<500", l: "ms refresh",       sub: "Live screen-stream cadence into the UI", c: C.orange },
      { n: "1",    l: "command to boot",   sub: "./scripts/start.sh — idempotent, no manual steps", c: C.teal },
    ];

    // Two-row layout: 3 on top, 2 on bottom (centered)
    const w = 2.85, h = 1.55, gap = 0.2;
    const rowY = [1.95, 3.75];
    // Top row (3)
    [0,1,2].forEach((i) => {
      const x = 0.5 + i * (w + gap);
      statCallout(s, x, rowY[0], w, h, stats[i].n, stats[i].l, stats[i].sub, stats[i].c);
    });
    // Bottom row (2, centered)
    const bottomTotal = 2 * w + gap;
    const bottomStart = (10 - bottomTotal) / 2;
    [3,4].forEach((i, idx) => {
      const x = bottomStart + idx * (w + gap);
      statCallout(s, x, rowY[1], w, h, stats[i].n, stats[i].l, stats[i].sub, stats[i].c);
    });

    footer(s, 7, TOTAL);
  }

  // ── 8. Beyond Execution (light) ──────────────────────────────────────
  {
    const s = pres.addSlide();
    s.background = { color: C.bgLight };
    header(s, "Beyond execution — an agentic team, not a script runner",
      "Four extras that make this feel like a QA hire, not a tool.");

    const items = [
      { ico: icoCompass, t: "Discovery", b: "Reads your build_url + key journeys and proposes new tests with rationale + priority labels — auto-deduped against your existing suite." },
      { ico: icoBalance, t: "Critic",    b: "Independent second-pass grader. Re-judges PASS test_runs against the screenshots and flags ‘unverified_pass’ — kills hallucinated greens." },
      { ico: icoBug,     t: "Bugs",      b: "Every failure becomes a Linear issue with the failure narrative, error, screenshots, and a deep link back to the run. Mock-mode for demos." },
      { ico: icoDollar,  t: "Cost",      b: "Per-project / per-model token + USD dashboard. Predict spend before you scale a suite to 50 tests × 4 devices." },
    ];

    const x0 = 0.5, y0 = 1.95, w = 4.45, h = 1.55, gx = 0.1, gy = 0.15;
    items.forEach((it, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      featureCard(s,
        x0 + col * (w + gx),
        y0 + row * (h + gy),
        w, h,
        { title: it.t, body: it.b, iconData: it.ico, circleFill: C.orangeSoft },
      );
    });

    footer(s, 8, TOTAL);
  }

  // ── 9. Roadmap (light) ───────────────────────────────────────────────
  {
    const s = pres.addSlide();
    s.background = { color: C.bgLight };
    header(s, "Roadmap",
      "Shipped now; the rest is one switch each.");

    const rows = [
      { state: "shipped",  label: "Desktop web on Chromium (browser-use + GPT-4o)" },
      { state: "shipped",  label: "Mobile web on Android emulator via Appium" },
      { state: "shipped",  label: "Discovery + Critic + Narrative + Linear auto-file" },
      { state: "shipped",  label: "Live screen-stream, heatmap, flakiness, cost dashboard" },
      { state: "parked",   label: "Native APK testing — blocked on emulator system image" },
      { state: "next",     label: "iOS Simulator support (XCUITest driver)" },
      { state: "next",     label: "Parallel test_runs across devices" },
      { state: "next",     label: "Real Linear ticket creation (drop LINEAR_API_KEY into .env)" },
    ];

    const x = 0.5, y0 = 1.95, w = 9, rowH = 0.34;
    rows.forEach((r, i) => {
      const y = y0 + i * rowH;
      // Status pill
      const pillColor = r.state === "shipped" ? C.teal :
                        r.state === "parked"  ? C.muted : C.orange;
      const pillBg    = r.state === "shipped" ? C.tealSoft :
                        r.state === "parked"  ? C.rule : C.orangeSoft;
      s.addShape("rect", {
        x, y: y + 0.04, w: 1.1, h: 0.26,
        fill: { color: pillBg }, line: { color: pillBg, width: 0 },
      });
      s.addText(r.state.toUpperCase(), {
        x, y: y + 0.04, w: 1.1, h: 0.26,
        fontFace: H, fontSize: 9, bold: true, color: pillColor,
        align: "center", valign: "middle", charSpacing: 2, margin: 0,
      });
      // Label
      s.addText(r.label, {
        x: x + 1.3, y: y + 0.02, w: w - 1.3, h: 0.3,
        fontFace: B, fontSize: 13, color: C.ink, margin: 0, valign: "middle",
      });
    });

    footer(s, 9, TOTAL);
  }

  // ── 10. Close (dark) ─────────────────────────────────────────────────
  {
    const s = pres.addSlide();
    s.background = { color: C.bgDark };
    // Decorative dots (motif echo from slide 1)
    for (let i = 0; i < 3; i++) {
      s.addShape("ellipse", {
        x: 0.5 + i * 0.18, y: 0.5, w: 0.1, h: 0.1,
        fill: { color: C.teal }, line: { color: C.teal, width: 0 },
      });
    }

    s.addText("Let's run a test.", {
      x: 0.5, y: 1.6, w: 9, h: 1.1,
      fontFace: H, fontSize: 56, bold: true,
      color: C.white, align: "left", margin: 0,
    });
    s.addShape("rect", {
      x: 0.5, y: 2.75, w: 0.7, h: 0.08,
      fill: { color: C.orange }, line: { color: C.orange, width: 0 },
    });
    s.addText("Open the platform and we'll write a test in plain English, watch GPT-4o execute it on real Chromium, and file a Linear ticket if it fails — all live.", {
      x: 0.5, y: 3.0, w: 9, h: 1.2,
      fontFace: B, fontSize: 16,
      color: "CBD5E1", align: "left", margin: 0,
    });

    // URL chip
    s.addShape("rect", {
      x: 0.5, y: 4.4, w: 5.0, h: 0.45,
      fill: { color: C.paleNavy }, line: { color: C.teal, width: 1 },
    });
    s.addText("→  http://127.0.0.1:8000   ·   #/bugs   ·   #/runs", {
      x: 0.5, y: 4.4, w: 5.0, h: 0.45,
      fontFace: "Consolas", fontSize: 12, color: C.teal,
      align: "center", valign: "middle", margin: 0,
    });

    s.addText("Cars24 · Token 2026 · Problem Statement #5 — Agentic QA Team", {
      x: 0.5, y: 5.1, w: 9, h: 0.3,
      fontFace: B, fontSize: 10, color: C.muted, align: "left", margin: 0,
    });
  }

  // Write file
  await pres.writeFile({ fileName: "Cars24-Agentic-QA.pptx" });
  console.log("✓ wrote Cars24-Agentic-QA.pptx");
}

build().catch((e) => { console.error(e); process.exit(1); });
