// ─── Deterministic vehicle data ──────────────────────────────────────
// 8 vehicles, mix of Maruti, Hyundai, Tata, Mahindra.
// Keyed by normalized registration number (no spaces, uppercase).
const VEHICLES = [
  {
    reg: "DL01AB1234", owner: "Rohan Mehra",
    make: "Maruti", model: "Swift", variant: "VXi",
    year: 2021, fuel: "Petrol", color: "Pearl White",
    rto: "DL01 — Mall Road, Delhi", regDate: "2021-03-14",
    chassisNo: "MA3EWDE1S00123456", engineNo: "K12N1234567",
    fitnessUpto: "2036-03-13", taxUpto: "2026-03-13",
  },
  {
    reg: "KA05CD5678", owner: "Priya Iyer",
    make: "Hyundai", model: "Creta", variant: "SX (O) Diesel",
    year: 2020, fuel: "Diesel", color: "Phantom Black",
    rto: "KA05 — Jayanagar, Bangalore", regDate: "2020-08-21",
    chassisNo: "MALC181CLLM345678", engineNo: "D4FDL456789",
    fitnessUpto: "2035-08-20", taxUpto: "2025-08-20",
  },
  {
    reg: "MH12EF9012", owner: "Amit Deshmukh",
    make: "Tata", model: "Nexon", variant: "XZ+ Petrol",
    year: 2022, fuel: "Petrol", color: "Calgary White",
    rto: "MH12 — Pune City, Pune", regDate: "2022-05-09",
    chassisNo: "MAT625001NH123456", engineNo: "TPS5678901",
    fitnessUpto: "2037-05-08", taxUpto: "2027-05-08",
  },
  {
    reg: "TS09GH3456", owner: "Sneha Reddy",
    make: "Mahindra", model: "XUV300", variant: "W8 (O)",
    year: 2021, fuel: "Diesel", color: "Galaxy Grey",
    rto: "TS09 — Khairatabad, Hyderabad", regDate: "2021-11-02",
    chassisNo: "MA1TA2XZ0M1567890", engineNo: "MHWXUV3456",
    fitnessUpto: "2036-11-01", taxUpto: "2026-11-01",
  },
  {
    reg: "GJ01IJ7890", owner: "Ravi Patel",
    make: "Maruti", model: "Baleno", variant: "Zeta",
    year: 2023, fuel: "Petrol", color: "Nexa Blue",
    rto: "GJ01 — Ahmedabad West, Ahmedabad", regDate: "2023-01-18",
    chassisNo: "MA3FRDE1N00234567", engineNo: "K12N7890123",
    fitnessUpto: "2038-01-17", taxUpto: "2028-01-17",
  },
  {
    reg: "TN10KL2345", owner: "Karthik Subramaniam",
    make: "Hyundai", model: "i20", variant: "Asta",
    year: 2022, fuel: "Petrol", color: "Polar White",
    rto: "TN10 — Egmore, Chennai", regDate: "2022-09-30",
    chassisNo: "MALBB51BLNM456789", engineNo: "G4LL2345678",
    fitnessUpto: "2037-09-29", taxUpto: "2027-09-29",
  },
  {
    reg: "UP32MN6789", owner: "Anjali Singh",
    make: "Tata", model: "Punch", variant: "Accomplished",
    year: 2023, fuel: "Petrol", color: "Tropical Mist",
    rto: "UP32 — Gomti Nagar, Lucknow", regDate: "2023-06-12",
    chassisNo: "MAT612001PH345678", engineNo: "TPP6789012",
    fitnessUpto: "2038-06-11", taxUpto: "2028-06-11",
  },
  {
    reg: "RJ14OP4567", owner: "Vikas Sharma",
    make: "Mahindra", model: "Thar", variant: "LX 4WD",
    year: 2022, fuel: "Diesel", color: "Red Rage",
    rto: "RJ14 — Jaipur South, Jaipur", regDate: "2022-12-05",
    chassisNo: "MA1TM2XR0N1678901", engineNo: "MHTHR4567",
    fitnessUpto: "2037-12-04", taxUpto: "2027-12-04",
  },
];

// ─── Challan data ─────────────────────────────────────────────────────
// 4–6 per vehicle, varied amounts ₹500–₹5000.
const CHALLANS = {
  "DL01AB1234": [
    { id: "DL2025-A-1029", date: "2025-04-12", reason: "Over-speeding (Ring Road)",       amount: 1500, status: "Pending" },
    { id: "DL2025-A-2841", date: "2025-02-28", reason: "Red light jump (CP)",              amount: 5000, status: "Pending" },
    { id: "DL2024-A-9182", date: "2024-12-05", reason: "Wrong parking (Khan Market)",      amount: 500,  status: "Paid" },
    { id: "DL2024-A-7203", date: "2024-09-19", reason: "Signal violation (Saket)",         amount: 1000, status: "Paid" },
    { id: "DL2024-A-5611", date: "2024-07-08", reason: "Over-speeding (Outer Ring)",       amount: 2000, status: "Pending" },
  ],
  "KA05CD5678": [
    { id: "KA2025-J-3344", date: "2025-05-01", reason: "No helmet for pillion",            amount: 1000, status: "Pending" },
    { id: "KA2025-J-2210", date: "2025-03-14", reason: "Stop line violation",              amount: 500,  status: "Paid" },
    { id: "KA2024-J-8821", date: "2024-11-22", reason: "Over-speeding (Hosur Rd)",         amount: 1500, status: "Pending" },
    { id: "KA2024-J-6109", date: "2024-09-04", reason: "Lane discipline (Outer Ring)",     amount: 1000, status: "Paid" },
  ],
  "MH12EF9012": [
    { id: "MH2025-P-1192", date: "2025-04-25", reason: "Signal jump (FC Road)",            amount: 2000, status: "Pending" },
    { id: "MH2025-P-0931", date: "2025-02-08", reason: "Over-speeding (Mumbai-Pune)",      amount: 3000, status: "Pending" },
    { id: "MH2024-P-8472", date: "2024-12-19", reason: "Improper lane change",             amount: 1000, status: "Paid" },
    { id: "MH2024-P-7029", date: "2024-10-02", reason: "Wrong-side driving (JM Road)",     amount: 2500, status: "Pending" },
    { id: "MH2024-P-5538", date: "2024-08-11", reason: "Mobile phone use while driving",   amount: 5000, status: "Pending" },
    { id: "MH2024-P-3294", date: "2024-06-21", reason: "Parking violation",                amount: 500,  status: "Paid" },
  ],
  "TS09GH3456": [
    { id: "TS2025-K-2293", date: "2025-04-30", reason: "Over-speeding (ORR)",              amount: 2000, status: "Pending" },
    { id: "TS2025-K-1188", date: "2025-03-09", reason: "Signal jump (Banjara Hills)",      amount: 1500, status: "Paid" },
    { id: "TS2024-K-7641", date: "2024-11-12", reason: "Improper parking (Jubilee Hills)", amount: 500,  status: "Pending" },
    { id: "TS2024-K-5519", date: "2024-08-28", reason: "Lane indiscipline",                amount: 1000, status: "Paid" },
  ],
  "GJ01IJ7890": [
    { id: "GJ2025-A-4421", date: "2025-05-05", reason: "Over-speeding (SG Highway)",       amount: 1500, status: "Pending" },
    { id: "GJ2025-A-3097", date: "2025-03-22", reason: "No seatbelt",                      amount: 1000, status: "Pending" },
    { id: "GJ2024-A-8810", date: "2024-12-30", reason: "Signal violation (CG Road)",       amount: 2000, status: "Paid" },
    { id: "GJ2024-A-6628", date: "2024-10-17", reason: "Wrong-side driving",               amount: 2500, status: "Paid" },
    { id: "GJ2024-A-4115", date: "2024-07-04", reason: "Over-speeding (Sarkhej-Gandhinagar)", amount: 1500, status: "Pending" },
  ],
  "TN10KL2345": [
    { id: "TN2025-C-9912", date: "2025-04-18", reason: "Over-speeding (OMR)",              amount: 1500, status: "Pending" },
    { id: "TN2025-C-7203", date: "2025-02-11", reason: "Improper parking (T Nagar)",       amount: 500,  status: "Paid" },
    { id: "TN2024-C-5044", date: "2024-12-08", reason: "Signal jump (Anna Salai)",         amount: 2000, status: "Pending" },
    { id: "TN2024-C-3318", date: "2024-09-25", reason: "Mobile phone use",                 amount: 5000, status: "Pending" },
  ],
  "UP32MN6789": [
    { id: "UP2025-L-6602", date: "2025-04-08", reason: "Over-speeding (Hazratganj)",       amount: 1500, status: "Pending" },
    { id: "UP2025-L-5119", date: "2025-02-20", reason: "Triple riding violation",          amount: 1000, status: "Paid" },
    { id: "UP2024-L-3927", date: "2024-11-15", reason: "Wrong parking",                    amount: 500,  status: "Pending" },
    { id: "UP2024-L-2243", date: "2024-08-30", reason: "No-entry violation",               amount: 1500, status: "Paid" },
    { id: "UP2024-L-1140", date: "2024-06-12", reason: "Over-speeding (Shaheed Path)",     amount: 2000, status: "Pending" },
    { id: "UP2024-L-0518", date: "2024-04-03", reason: "Signal jump",                      amount: 2000, status: "Paid" },
  ],
  "RJ14OP4567": [
    { id: "RJ2025-J-7728", date: "2025-05-10", reason: "Over-speeding (NH-48)",            amount: 3000, status: "Pending" },
    { id: "RJ2025-J-6113", date: "2025-03-04", reason: "Mobile phone use",                 amount: 5000, status: "Pending" },
    { id: "RJ2024-J-4422", date: "2024-12-22", reason: "Signal jump (MI Road)",            amount: 2000, status: "Paid" },
    { id: "RJ2024-J-3045", date: "2024-10-08", reason: "Lane indiscipline",                amount: 1000, status: "Pending" },
  ],
};

// ─── FASTag data ──────────────────────────────────────────────────────
const FASTAG = {
  "DL01AB1234": { balance: 1245, bank: "ICICI Bank", linkedOn: "2021-04-02", lastTxn: "2025-05-21 · Sarai Kale Khan Toll · ₹65" },
  "KA05CD5678": { balance: 480,  bank: "Paytm Payments Bank", linkedOn: "2020-09-15", lastTxn: "2025-05-19 · Electronic City Toll · ₹120" },
  "MH12EF9012": { balance: 2390, bank: "HDFC Bank", linkedOn: "2022-05-30", lastTxn: "2025-05-25 · Khalapur Toll · ₹320" },
  "TS09GH3456": { balance: 150,  bank: "SBI", linkedOn: "2021-11-18", lastTxn: "2025-05-22 · ORR Toll · ₹85" },
  "GJ01IJ7890": { balance: 3120, bank: "Axis Bank", linkedOn: "2023-02-04", lastTxn: "2025-05-23 · Sanand Toll · ₹55" },
  "TN10KL2345": { balance: 855,  bank: "Equitas Small Finance Bank", linkedOn: "2022-10-12", lastTxn: "2025-05-20 · Vandalur Toll · ₹95" },
  "UP32MN6789": { balance: 620,  bank: "ICICI Bank", linkedOn: "2023-06-25", lastTxn: "2025-05-18 · Lucknow-Agra Toll · ₹140" },
  "RJ14OP4567": { balance: 2880, bank: "IDFC FIRST Bank", linkedOn: "2022-12-19", lastTxn: "2025-05-24 · Manoharpur Toll · ₹110" },
};

// ─── PUC data ─────────────────────────────────────────────────────────
const PUC = {
  "DL01AB1234": { certNo: "DL-PUC-9912034", issuedOn: "2025-09-14", validUpto: "2026-03-13", center: "Bharat Petroleum, Lajpat Nagar" },
  "KA05CD5678": { certNo: "KA-PUC-7728120", issuedOn: "2024-11-21", validUpto: "2025-05-20", center: "HP Auto Care, Jayanagar 4th Block" },
  "MH12EF9012": { certNo: "MH-PUC-5532018", issuedOn: "2025-10-08", validUpto: "2026-04-07", center: "Shell, Aundh Road" },
  "TS09GH3456": { certNo: "TS-PUC-2294067", issuedOn: "2025-12-02", validUpto: "2026-06-01", center: "IOC, Banjara Hills" },
  "GJ01IJ7890": { certNo: "GJ-PUC-8821005", issuedOn: "2025-11-19", validUpto: "2026-05-18", center: "BPCL, Sarkhej" },
  "TN10KL2345": { certNo: "TN-PUC-4419027", issuedOn: "2025-09-30", validUpto: "2026-03-29", center: "Reliance Petroleum, OMR" },
  "UP32MN6789": { certNo: "UP-PUC-6612033", issuedOn: "2024-12-08", validUpto: "2025-06-07", center: "HP, Gomti Nagar" },
  "RJ14OP4567": { certNo: "RJ-PUC-3318094", issuedOn: "2025-10-25", validUpto: "2026-04-24", center: "IOC, Tonk Road" },
};

// ─── Insurance policies (active) ──────────────────────────────────────
const INSURANCE = {
  "DL01AB1234": { insurer: "HDFC ERGO",     policyNo: "HDFC-PCV-892310",  type: "Comprehensive", expiry: "2026-08-12", premium: 18450, idv: 540000, ncb: "20%" },
  "KA05CD5678": { insurer: "ICICI Lombard", policyNo: "ICICI-PCV-447029", type: "Comprehensive", expiry: "2025-09-08", premium: 22300, idv: 720000, ncb: "25%" },
  "MH12EF9012": { insurer: "Bajaj Allianz", policyNo: "BAJAJ-PCV-118245", type: "Comprehensive", expiry: "2026-06-04", premium: 19800, idv: 685000, ncb: "20%" },
  "TS09GH3456": { insurer: "TATA AIG",      policyNo: "TATA-PCV-553211",  type: "Comprehensive", expiry: "2026-11-12", premium: 21500, idv: 795000, ncb: "15%" },
  "GJ01IJ7890": { insurer: "HDFC ERGO",     policyNo: "HDFC-PCV-993127",  type: "Comprehensive", expiry: "2027-01-09", premium: 17200, idv: 615000, ncb: "10%" },
  "TN10KL2345": { insurer: "ICICI Lombard", policyNo: "ICICI-PCV-561803", type: "Third Party",   expiry: "2026-09-21", premium: 8400,  idv: 505000, ncb: "5%"  },
  "UP32MN6789": { insurer: "Bajaj Allianz", policyNo: "BAJAJ-PCV-227104", type: "Comprehensive", expiry: "2027-06-02", premium: 14900, idv: 480000, ncb: "5%"  },
  "RJ14OP4567": { insurer: "TATA AIG",      policyNo: "TATA-PCV-771629",  type: "Comprehensive", expiry: "2026-12-15", premium: 26800, idv: 980000, ncb: "10%" },
};

// 4 insurers used for the quotes comparison flow
const INSURERS = [
  { name: "HDFC ERGO",     short: "HDFC",  factor: 0.0290, addOns: ["Zero dep", "Roadside assist"], claimSettlement: "98.0%" },
  { name: "ICICI Lombard", short: "ICICI", factor: 0.0275, addOns: ["Engine protect"],              claimSettlement: "97.4%" },
  { name: "Bajaj Allianz", short: "BAJAJ", factor: 0.0315, addOns: ["Zero dep", "Engine protect"],  claimSettlement: "96.1%" },
  { name: "TATA AIG",      short: "TATA",  factor: 0.0305, addOns: ["Zero dep", "NCB protect"],     claimSettlement: "96.8%" },
];

// ─── Planted bugs (parsed once at module load) ────────────────────────
const activeBugs = new Set(
  (new URLSearchParams(location.search).get("bug") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
);

function renderBugIndicator() {
  if (!activeBugs.size) return;
  const right = document.querySelector(".ci-topbar-right");
  if (!right) return;
  const pill = document.createElement("span");
  pill.id = "ci-bug-indicator";
  pill.textContent = `BUGS: ${[...activeBugs].join(", ")}`;
  right.insertBefore(pill, right.firstChild);
}
renderBugIndicator();

// ─── DOM helpers ──────────────────────────────────────────────────────
const appEl = document.getElementById("ci-app");
const modalRoot = document.getElementById("ci-modal-root");
const toastRoot = document.getElementById("ci-toast-root");

function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "html") node.innerHTML = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, v);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
function navigate(p) { location.hash = `#${p}`; }
function formatINR(v) {
  if (v == null || isNaN(v)) return "—";
  return `₹${Number(v).toLocaleString("en-IN")}`;
}
function normalizeReg(s) {
  return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
function toast(msg) {
  const t = el("div", { class: "ci-toast" }, msg);
  toastRoot.appendChild(t);
  setTimeout(() => t.classList.add("show"), 10);
  setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 200); }, 2400);
}

// "Today" reference for PUC / insurance comparisons. Hard-coded so tests are deterministic.
const TODAY = new Date("2026-05-29");
function parseDate(s) { return new Date(s); }
function daysBetween(a, b) { return Math.round((b - a) / (1000 * 60 * 60 * 24)); }
function shiftDateBackByYears(iso, years) {
  const d = parseDate(iso);
  d.setFullYear(d.getFullYear() - years);
  return d.toISOString().slice(0, 10);
}

// ─── Top-bar updates ──────────────────────────────────────────────────
function refreshTopbar() {
  document.querySelectorAll(".ci-nav a").forEach((a) => a.classList.remove("active"));
  const hash = location.hash.replace(/^#\//, "");
  const key = hash.split("/")[0] || "home";
  document.querySelector(`[data-nav="${key}"]`)?.classList.add("active");
}

// ─── Plate input helper ──────────────────────────────────────────────
function plateInput(placeholder) {
  return el("input", {
    class: "ci-plate-input",
    type: "text",
    placeholder: placeholder || "DL 01 AB 1234",
    maxlength: 14,
    oninput: (e) => { e.target.value = e.target.value.toUpperCase(); },
  });
}

// ─── Page: home ───────────────────────────────────────────────────────
function pageHome() {
  const tiles = [
    { to: "/rc",        icon: "RC", title: "RC Lookup",           sub: "Verify ownership & vehicle details" },
    { to: "/challan",   icon: "₹",  title: "Challan Check",       sub: "Find pending e-challans" },
    { to: "/fastag",    icon: "FT", title: "FASTag",              sub: "Balance & recharge" },
    { to: "/puc",       icon: "P",  title: "PUC Status",          sub: "Pollution certificate validity" },
    { to: "/insurance", icon: "IN", title: "Insurance Status",    sub: "Active policy details" },
    { to: "/quotes",    icon: "$",  title: "Compare Quotes",      sub: "4 insurers in 30 seconds" },
  ];
  return el("div", { class: "ci-page" },
    el("section", { class: "ci-hero" },
      el("h1", null, "Everything about your car, in one place"),
      el("p", null, "RC details, e-challans, FASTag, PUC, insurance — verified, free, instant."),
    ),
    el("h2", { class: "ci-section-title" }, "Quick actions"),
    el("p", { class: "ci-section-sub" }, "Tap any service to get started."),
    el("div", { class: "ci-quick-grid" },
      ...tiles.map((t) =>
        el("a", { class: "ci-quick", href: `#${t.to}` },
          el("span", { class: "ci-quick-icon" }, t.icon),
          el("span", { class: "ci-quick-title" }, t.title),
          el("span", { class: "ci-quick-sub" }, t.sub),
        )
      )
    ),
    el("div", { class: "ci-card", style: "margin-top: 24px;" },
      el("h3", null, "Try with a sample number"),
      el("p", { style: "margin:0 0 10px;color:var(--ci-text-dim);font-size:13px;" },
        "Tests can use any of: DL01AB1234, KA05CD5678, MH12EF9012, TS09GH3456, GJ01IJ7890, TN10KL2345, UP32MN6789, RJ14OP4567."),
    ),
  );
}

// ─── Page: RC Lookup ─────────────────────────────────────────────────
function pageRc() {
  const page = el("div", { class: "ci-page" });

  page.appendChild(el("section", { class: "ci-hero" },
    el("h1", null, "RC Verification"),
    el("p", null, "Owner name, model, fuel, RTO and more — straight from the registry."),
  ));

  const input = plateInput("e.g. DL01AB1234");
  const result = el("div", { id: "ci-rc-result" });

  function lookup() {
    const key = normalizeReg(input.value);
    clear(result);
    if (!key || key.length < 6) { toast("Enter a valid registration number"); return; }

    // Planted bug: "rc-not-found" makes every valid lookup say no vehicle.
    if (activeBugs.has("rc-not-found")) {
      result.appendChild(el("div", { class: "ci-empty" },
        el("div", { class: "ci-empty-title" }, "Vehicle not found"),
        "We couldn't find any RC record for this registration number."));
      return;
    }

    const v = VEHICLES.find((x) => x.reg === key);
    if (!v) {
      result.appendChild(el("div", { class: "ci-empty" },
        el("div", { class: "ci-empty-title" }, "Vehicle not found"),
        "Try one of the sample numbers listed on the home page."));
      return;
    }
    result.appendChild(el("div", { class: "ci-card" },
      el("div", { class: "ci-rc-head" },
        el("span", { class: "ci-rc-plate" }, formatPlate(v.reg)),
        el("div", null,
          el("div", { class: "ci-rc-model" }, `${v.year} ${v.make} ${v.model}`),
          el("div", { class: "ci-rc-sub" }, `${v.variant} · ${v.fuel} · ${v.color}`),
        ),
      ),
      el("div", { class: "ci-info-grid" },
        infoRow("Owner", v.owner),
        infoRow("RTO", v.rto),
        infoRow("Registered on", v.regDate),
        infoRow("Fuel type", v.fuel),
        infoRow("Chassis no.", v.chassisNo),
        infoRow("Engine no.", v.engineNo),
        infoRow("Fitness valid till", v.fitnessUpto),
        infoRow("Road tax valid till", v.taxUpto),
      ),
      el("button", {
        class: "ci-btn ci-btn-outline ci-btn-block",
        onClick: () => toast("RC details downloaded as PDF (mock)."),
      }, "Download RC details"),
    ));
  }

  page.appendChild(el("div", { class: "ci-card" },
    el("h3", null, "Look up RC details"),
    el("label", { class: "ci-field-label" }, "Registration number"),
    input,
    el("div", { class: "ci-field-hint" }, "No spaces needed. We auto-format your input."),
    el("button", { class: "ci-btn ci-btn-primary ci-btn-block", onClick: lookup }, "Get RC details"),
  ));
  page.appendChild(result);
  return page;
}

function infoRow(label, value) {
  return el("div", { class: "ci-info-row" },
    el("div", { class: "ci-info-label" }, label),
    el("div", { class: "ci-info-value" }, String(value || "—")),
  );
}
function formatPlate(reg) {
  // DL01AB1234 → DL 01 AB 1234
  return reg.replace(/^([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{1,4})$/, "$1 $2 $3 $4");
}

// ─── Page: Challan Check ──────────────────────────────────────────────
function pageChallan() {
  const page = el("div", { class: "ci-page" });

  page.appendChild(el("section", { class: "ci-hero" },
    el("h1", null, "Challan Status"),
    el("p", null, "Pending e-challans across all states. Pay online in seconds."),
  ));

  const input = plateInput("e.g. MH12EF9012");
  const result = el("div", { id: "ci-challan-result" });

  function search() {
    const key = normalizeReg(input.value);
    clear(result);
    if (!key || key.length < 6) { toast("Enter a valid vehicle number"); return; }

    let list = (CHALLANS[key] || []).slice();
    if (!list.length) {
      result.appendChild(el("div", { class: "ci-empty" },
        el("div", { class: "ci-empty-title" }, "No challans found"),
        "You're all clear. No pending or recent challans for this vehicle."));
      return;
    }

    // Planted bug: "challan-stale" shifts every challan date back by 2 years.
    if (activeBugs.has("challan-stale")) {
      list = list.map((c) => ({ ...c, date: shiftDateBackByYears(c.date, 2) }));
    }

    const pending = list.filter(c => c.status === "Pending").reduce((s, c) => s + c.amount, 0);
    const pendingCount = list.filter(c => c.status === "Pending").length;

    result.appendChild(el("div", { class: "ci-challan-summary" },
      el("div", { class: "ci-challan-count" },
        `${list.length} challans · ${pendingCount} pending`),
      pending > 0
        ? el("div", { class: "ci-challan-pending" }, `Total due: ${formatINR(pending)}`)
        : el("span", { class: "ci-badge ok" }, "All cleared"),
    ));

    const listEl = el("div", { class: "ci-challan-list" });
    for (const c of list) {
      listEl.appendChild(el("div", { class: "ci-challan-row" },
        el("div", { class: "ci-challan-row-main" },
          el("div", { class: "ci-challan-row-reason" }, c.reason),
          el("div", { class: "ci-challan-row-meta" }, `#${c.id} · ${c.date}`),
        ),
        el("div", { class: "ci-challan-row-amount" }, formatINR(c.amount)),
        el("span", { class: `ci-badge ${c.status.toLowerCase()}` }, c.status),
      ));
    }
    result.appendChild(listEl);

    if (pending > 0) {
      result.appendChild(el("button", {
        class: "ci-btn ci-btn-primary ci-btn-block",
        style: "margin-top: 14px;",
        onClick: () => toast("Redirecting to payment gateway (mock)."),
      }, `Pay all pending — ${formatINR(pending)}`));
    }
  }

  page.appendChild(el("div", { class: "ci-card" },
    el("h3", null, "Check pending e-challans"),
    el("label", { class: "ci-field-label" }, "Vehicle number"),
    input,
    el("button", { class: "ci-btn ci-btn-primary ci-btn-block", onClick: search }, "Check challans"),
  ));
  page.appendChild(result);
  return page;
}

// ─── Page: FASTag ─────────────────────────────────────────────────────
function pageFastag() {
  const page = el("div", { class: "ci-page" });

  page.appendChild(el("section", { class: "ci-hero" },
    el("h1", null, "FASTag Balance"),
    el("p", null, "Check balance and recharge instantly."),
  ));

  const input = plateInput("e.g. KA05CD5678");
  const result = el("div", { id: "ci-fastag-result" });

  function lookup() {
    const key = normalizeReg(input.value);
    clear(result);
    if (!key || key.length < 6) { toast("Enter a valid vehicle number"); return; }
    const data = FASTAG[key];
    if (!data) {
      result.appendChild(el("div", { class: "ci-empty" },
        el("div", { class: "ci-empty-title" }, "No FASTag linked"),
        "We couldn't find a FASTag for this vehicle."));
      return;
    }

    // Planted bug: "fastag-balance-wrong" forces every balance to ₹0.
    const balance = activeBugs.has("fastag-balance-wrong") ? 0 : data.balance;

    result.appendChild(el("div", { class: "ci-fastag-card" },
      el("div", { class: "ci-fastag-label" }, "Available balance"),
      el("div", { class: "ci-fastag-balance" }, formatINR(balance)),
      el("div", { class: "ci-fastag-vehicle" }, formatPlate(key)),
    ));

    result.appendChild(el("div", { class: "ci-card" },
      el("h3", null, "Tag details"),
      el("div", { class: "ci-info-grid" },
        infoRow("Linked bank", data.bank),
        infoRow("Linked on", data.linkedOn),
        infoRow("Vehicle", formatPlate(key)),
        infoRow("Last transaction", data.lastTxn),
      ),
    ));

    // Recharge form
    const amounts = [200, 500, 1000, 2000];
    let chosen = 500;
    const chips = el("div", { class: "ci-recharge-row" });
    function renderChips() {
      clear(chips);
      for (const a of amounts) {
        chips.appendChild(el("button", {
          class: `ci-recharge-chip ${chosen === a ? "active" : ""}`,
          onClick: () => { chosen = a; renderChips(); },
        }, formatINR(a)));
      }
    }
    renderChips();

    result.appendChild(el("div", { class: "ci-card" },
      el("h3", null, "Recharge"),
      el("label", { class: "ci-field-label" }, "Pick an amount"),
      chips,
      el("button", {
        class: "ci-btn ci-btn-primary ci-btn-block",
        onClick: () => toast(`Recharge of ${formatINR(chosen)} initiated (mock).`),
      }, "Recharge now"),
    ));
  }

  page.appendChild(el("div", { class: "ci-card" },
    el("h3", null, "Look up FASTag"),
    el("label", { class: "ci-field-label" }, "Vehicle number"),
    input,
    el("button", { class: "ci-btn ci-btn-primary ci-btn-block", onClick: lookup }, "Check balance"),
  ));
  page.appendChild(result);
  return page;
}

// ─── Page: PUC Status ─────────────────────────────────────────────────
function pagePuc() {
  const page = el("div", { class: "ci-page" });

  page.appendChild(el("section", { class: "ci-hero" },
    el("h1", null, "PUC Status"),
    el("p", null, "Pollution Under Control certificate validity & renewal."),
  ));

  const input = plateInput("e.g. TS09GH3456");
  const result = el("div", { id: "ci-puc-result" });

  function lookup() {
    const key = normalizeReg(input.value);
    clear(result);
    if (!key || key.length < 6) { toast("Enter a valid vehicle number"); return; }
    const p = PUC[key];
    if (!p) {
      result.appendChild(el("div", { class: "ci-empty" },
        el("div", { class: "ci-empty-title" }, "No PUC record"),
        "No PUC certificate on file for this vehicle."));
      return;
    }
    const validTill = parseDate(p.validUpto);
    const daysLeft = daysBetween(TODAY, validTill);
    let statusClass, headline, sub;
    if (daysLeft < 0) {
      statusClass = "expired";
      headline = "PUC expired";
      sub = `Expired on ${p.validUpto} (${-daysLeft} days ago). Renew today.`;
    } else if (daysLeft <= 30) {
      statusClass = "expiring";
      headline = "PUC expiring soon";
      sub = `Valid till ${p.validUpto} (${daysLeft} days left).`;
    } else {
      statusClass = "valid";
      headline = "PUC valid";
      sub = `Valid till ${p.validUpto} (${daysLeft} days remaining).`;
    }

    result.appendChild(el("div", { class: "ci-card" },
      el("div", { class: `ci-puc-status ${statusClass}` },
        el("div", { class: "ci-puc-icon" },
          statusClass === "valid" ? "✓" : statusClass === "expiring" ? "!" : "×"),
        el("div", null,
          el("div", { class: "ci-puc-headline" }, headline),
          el("div", { class: "ci-puc-sub" }, sub),
        ),
      ),
      el("div", { class: "ci-info-grid" },
        infoRow("Certificate no.", p.certNo),
        infoRow("Issued on", p.issuedOn),
        infoRow("Valid up to", p.validUpto),
        infoRow("Issuing center", p.center),
      ),
      el("button", {
        class: `ci-btn ${statusClass === "valid" ? "ci-btn-outline" : "ci-btn-primary"} ci-btn-block`,
        onClick: () => toast("Renewal flow opened (mock)."),
      }, statusClass === "valid" ? "Download PUC certificate" : "Renew PUC now"),
    ));
  }

  page.appendChild(el("div", { class: "ci-card" },
    el("h3", null, "Check PUC certificate"),
    el("label", { class: "ci-field-label" }, "Vehicle number"),
    input,
    el("button", { class: "ci-btn ci-btn-primary ci-btn-block", onClick: lookup }, "Check PUC status"),
  ));
  page.appendChild(result);
  return page;
}

// ─── Page: Insurance Status ───────────────────────────────────────────
function pageInsurance() {
  const page = el("div", { class: "ci-page" });

  page.appendChild(el("section", { class: "ci-hero" },
    el("h1", null, "Insurance Status"),
    el("p", null, "Active policy details — insurer, expiry, premium and more."),
  ));

  const input = plateInput("e.g. GJ01IJ7890");
  const result = el("div", { id: "ci-insurance-result" });

  function lookup() {
    const key = normalizeReg(input.value);
    clear(result);
    if (!key || key.length < 6) { toast("Enter a valid vehicle number"); return; }
    const p = INSURANCE[key];
    if (!p) {
      result.appendChild(el("div", { class: "ci-empty" },
        el("div", { class: "ci-empty-title" }, "No active policy"),
        "We couldn't find an active insurance policy for this vehicle."));
      return;
    }

    const expiryDate = parseDate(p.expiry);
    const daysLeft = daysBetween(TODAY, expiryDate);
    // Planted bug: "insurance-expired" forces every active policy to show as expired.
    const isExpired = activeBugs.has("insurance-expired") ? true : daysLeft < 0;
    const statusLabel = isExpired ? "Expired" : "Active";
    const statusBadge = isExpired ? "expired" : "active";

    result.appendChild(el("div", { class: "ci-policy-card" },
      el("div", { class: "ci-policy-head" },
        el("div", null,
          el("div", { class: "ci-policy-insurer" }, p.insurer),
          el("div", { class: "ci-policy-policy-no" }, `Policy: ${p.policyNo}`),
        ),
        el("span", { class: `ci-badge ${statusBadge}` }, statusLabel),
      ),
      el("div", { class: "ci-info-grid" },
        infoRow("Policy type", p.type),
        infoRow("Vehicle", formatPlate(key)),
        infoRow("Expiry date", p.expiry),
        infoRow("Premium paid", formatINR(p.premium)),
        infoRow("IDV", formatINR(p.idv)),
        infoRow("NCB", p.ncb),
      ),
    ));

    result.appendChild(el("div", { class: "ci-card" },
      el("h3", null, isExpired ? "Renew your policy" : "Renewal reminder"),
      el("p", { style: "margin:0 0 12px;color:var(--ci-text-dim);font-size:13px;" },
        isExpired
          ? "Your policy has lapsed. Renew now to stay covered and avoid penalties."
          : `Your policy expires in ${daysLeft} days. Renew early to lock in your NCB.`),
      el("button", {
        class: "ci-btn ci-btn-primary",
        onClick: () => navigate("/quotes"),
      }, "Compare renewal quotes"),
    ));
  }

  page.appendChild(el("div", { class: "ci-card" },
    el("h3", null, "Check active insurance"),
    el("label", { class: "ci-field-label" }, "Vehicle number"),
    input,
    el("button", { class: "ci-btn ci-btn-primary ci-btn-block", onClick: lookup }, "Check policy"),
  ));
  page.appendChild(result);
  return page;
}

// ─── Page: Quotes comparison ──────────────────────────────────────────
function pageQuotes() {
  const page = el("div", { class: "ci-page" });

  page.appendChild(el("section", { class: "ci-hero" },
    el("h1", null, "Compare Insurance Quotes"),
    el("p", null, "4 top insurers, side-by-side. Buy in 30 seconds."),
  ));

  const input = plateInput("e.g. RJ14OP4567");
  const result = el("div", { id: "ci-quotes-result" });

  function compute() {
    const key = normalizeReg(input.value);
    clear(result);
    if (!key || key.length < 6) { toast("Enter a valid vehicle number"); return; }
    const v = VEHICLES.find((x) => x.reg === key);
    if (!v) {
      result.appendChild(el("div", { class: "ci-empty" },
        el("div", { class: "ci-empty-title" }, "Vehicle not found"),
        "Try one of the sample numbers listed on the home page."));
      return;
    }
    // Vehicle age drives IDV. Deterministic.
    const age = 2026 - v.year;
    const idv = Math.max(150000, 800000 - age * 75000);
    const hideBug = activeBugs.has("quotes-missing-premium");

    result.appendChild(el("div", { class: "ci-card" },
      el("h3", null, `${v.year} ${v.make} ${v.model}`),
      el("div", { class: "ci-info-grid" },
        infoRow("Registration", formatPlate(v.reg)),
        infoRow("Fuel", v.fuel),
        infoRow("Owner", v.owner),
        infoRow("IDV", formatINR(idv)),
      ),
    ));

    // Lowest insurer gets the "recommended" tag.
    const premiums = INSURERS.map((i) => Math.round(idv * i.factor));
    const minIdx = premiums.indexOf(Math.min(...premiums));

    const grid = el("div", { class: "ci-quote-grid", style: "margin-top: 14px;" });
    INSURERS.forEach((ins, i) => {
      const card = el("div", { class: `ci-quote-card ${i === minIdx ? "recommended" : ""}` },
        i === minIdx ? el("span", { class: "ci-quote-tag" }, "Best value") : null,
        el("div", { class: "ci-quote-logo" }, ins.short[0]),
        el("div", { class: "ci-quote-insurer" }, ins.name),
        el("div", { class: "ci-quote-premium-label" }, "Annual premium"),
        // Planted bug: "quotes-missing-premium" hides the premium amount.
        hideBug
          ? el("div", { class: "ci-quote-premium" }, "—")
          : el("div", { class: "ci-quote-premium" }, formatINR(premiums[i]) + "/yr"),
        el("div", { class: "ci-quote-premium-label" }, `Claim settlement · ${ins.claimSettlement}`),
        el("div", { class: "ci-quote-addons" },
          ...ins.addOns.map((a) => el("span", { class: "ci-quote-addon" }, a))),
        el("button", {
          class: "ci-btn ci-btn-primary",
          style: "margin-top: 6px;",
          onClick: () => toast(`Selected ${ins.name}. Sending quote to your email.`),
        }, "Buy this plan"),
      );
      grid.appendChild(card);
    });
    result.appendChild(grid);
  }

  page.appendChild(el("div", { class: "ci-card" },
    el("h3", null, "Get quotes for your vehicle"),
    el("label", { class: "ci-field-label" }, "Registration number"),
    input,
    el("button", { class: "ci-btn ci-btn-primary ci-btn-block", onClick: compute }, "Compare quotes"),
  ));
  page.appendChild(result);
  return page;
}

// ─── Router ───────────────────────────────────────────────────────────
function route() {
  const hash = location.hash.replace(/^#\//, "");
  const parts = hash.split("/").filter(Boolean);
  refreshTopbar();
  clear(appEl);
  if (parts[0] === "rc")        return appEl.appendChild(pageRc());
  if (parts[0] === "challan")   return appEl.appendChild(pageChallan());
  if (parts[0] === "fastag")    return appEl.appendChild(pageFastag());
  if (parts[0] === "puc")       return appEl.appendChild(pagePuc());
  if (parts[0] === "insurance") return appEl.appendChild(pageInsurance());
  if (parts[0] === "quotes")    return appEl.appendChild(pageQuotes());
  appEl.appendChild(pageHome());
}

window.addEventListener("hashchange", route);
route();
