// ─── Deterministic data ──────────────────────────────────────────────
const REVIEWS = [
  {
    id: "rev-mahindra-thar-2023",
    title: "2023 Mahindra Thar LX 4x4 Diesel AT — 1 year & 18,000 km later",
    member: "OffRoadAddict",
    vehicle: "Mahindra Thar",
    year: 2023,
    posted: "15-Feb-2026",
    replies: 142,
    views: 38420,
    body: `After waiting 9 months for delivery, I finally got my hands on the Thar LX 4x4 Diesel AT in Napoli Black. One year and 18,000 km later — across Spiti, Ladakh and the Western Ghats — here's the long-form review.

Build quality is genuinely SUV-grade. The doors thunk, the bonnet feels like a slab, and the chassis takes punishment without complaint. The mHawk 130 diesel pulls cleanly from 1500 rpm and the 6-speed AT is a great companion on highways.

Negatives? Ride quality on poor city roads is choppy, the rear seat is cramped, and the fuel economy hovers around 11–12 km/l mixed driving. The infotainment lags occasionally.

Verdict: If you want a true 4x4 SUV with character, the Thar is unbeatable in this price bracket. It's not a sedan substitute — but you already knew that.`,
  },
  {
    id: "rev-honda-city-2024",
    title: "2024 Honda City ZX CVT — A petrolhead's grudging respect",
    member: "VTECisLove",
    vehicle: "Honda City",
    year: 2024,
    posted: "02-Mar-2026",
    replies: 88,
    views: 22130,
    body: `I came in skeptical. The CVT, the lack of a manual, the design that hasn't moved much from the previous gen. But 14,000 km in, the City has won me over.

The 1.5L i-VTEC is silky, the CVT no longer rubber-bands like the old one, and the cabin is genuinely spacious for four adults. ARAI claims 18.4 km/l; I'm getting 14 in the city and 18 on highways.

Niggles: the touchscreen feels dated, road noise creeps in above 100 km/h, and the boot lip is high. But the ride quality, light steering, and overall maturity make it a fantastic daily.

If you want a sensible petrol sedan and don't care about flash, the City is still the benchmark.`,
  },
  {
    id: "rev-toyota-innova-hycross-2024",
    title: "2024 Toyota Innova Hycross ZX(O) Hybrid — Family hauler redefined",
    member: "FamilyManFromPune",
    vehicle: "Toyota Innova Hycross",
    year: 2024,
    posted: "20-Jan-2026",
    replies: 217,
    views: 51288,
    body: `Sold my Crysta of 7 years and upgraded to the Hycross hybrid. 22,000 km in, here are my thoughts.

The strong hybrid powertrain is the star. I'm averaging 17.8 km/l in mixed driving — unheard of for a 7-seater MPV. The cabin is plush, the captain seats with ottomans are limousine-grade, and the silence at low speeds (EV mode) is addictive.

Cons: FWD instead of RWD means it's not the Crysta's equal on broken roads, the ZF gearbox sometimes hunts, and the boot is small with all 3 rows up. Toyota service costs are now higher than before too.

For long-distance family travel, this is the most relaxing car I've owned.`,
  },
  {
    id: "rev-tata-harrier-2023",
    title: "2023 Tata Harrier XZ+ Diesel — The big Tata, 30,000 km report",
    member: "DesiSUVGuy",
    vehicle: "Tata Harrier",
    year: 2023,
    posted: "08-Apr-2026",
    replies: 164,
    views: 41097,
    body: `30,000 km on my Tata Harrier XZ+ Diesel in Oberon Black. Honest update on living with the big Tata.

What I love: the design (it still turns heads), the planted highway ride at 120+ km/h, the 350 Nm diesel that pulls 5 adults + luggage effortlessly. The panoramic sunroof is a hit with the family.

What I don't: the gearbox is notchy in city traffic, the Connected app crashes weekly, the rear AC vents are weak, and Tata service is a lottery — my local dealer is great, others I've heard horror stories about.

Would I buy it again? Yes — but I'd wait for the facelift's bug fixes.`,
  },
  {
    id: "rev-mahindra-xuv700-2022",
    title: "2022 Mahindra XUV700 AX7 L Diesel AT — 50,000 km of mostly love",
    member: "BangaloreBhaisaab",
    vehicle: "Mahindra XUV700",
    year: 2022,
    posted: "10-Mar-2026",
    replies: 309,
    views: 78551,
    body: `50,000 km, 3 long trips to Goa, 2 to Coorg and daily Bangalore traffic — here's how the XUV700 has held up.

Pros: Tremendous value. Features like AdrenoX, the dual 10.25" screens, ADAS, the Sony 3D sound system — there's nothing else at this price. The diesel AT is a peach, the AWD is competent in light off-roading.

Cons: Niggles galore. The driver-side window switch failed at 18,000 km. The infotainment has been reset 4 times for OTA failures. Boot lid had paint flake near the latch.

Mahindra's service is much improved, and all issues were fixed under warranty. For the feature-per-rupee equation, nothing comes close.`,
  },
  {
    id: "rev-honda-elevate-2024",
    title: "2024 Honda Elevate VX MT — The petrol SUV nobody talks about",
    member: "MumbaiKaCommuter",
    vehicle: "Honda Elevate",
    year: 2024,
    posted: "25-Apr-2026",
    replies: 56,
    views: 14903,
    body: `Bought the Elevate VX MT after cross-shopping the Creta, Seltos, and Taigun. Honda's quietest entry into the mid-SUV space deserves more attention.

The 1.5L NA petrol with a 6MT is the highlight. It's refined, revs cleanly to 6500 rpm, and the gearbox is one of the best Honda has ever made. ARAI 15.3 km/l; I'm seeing 12 city / 16 highway.

What's missing: a sunroof on lower trims, ventilated seats, and any kind of design flair. The interior feels familiar — too familiar — to existing Honda owners.

But if you want a no-drama, reliable, well-engineered petrol SUV, the Elevate is criminally underrated.`,
  },
  {
    id: "rev-toyota-fortuner-2023",
    title: "2023 Toyota Fortuner Legender 4x4 AT — Two years of ownership",
    member: "FortunerFanatic",
    vehicle: "Toyota Fortuner",
    year: 2023,
    posted: "18-Feb-2026",
    replies: 271,
    views: 62478,
    body: `Two years and 45,000 km on my Fortuner Legender 4x4 Diesel AT. Yes, it's expensive. Yes, it's old-school. And yes, I'd buy it again tomorrow.

The body-on-frame chassis eats every road condition. The 2.8L diesel makes 204 PS and 500 Nm and never feels stressed. The 6-speed AT is unhurried but smooth. Resale values are unreal — Toyota's pricing power is a real moat.

Cons: fuel economy of 9-10 km/l mixed, the cabin feels dated next to a Hycross, and the ride at low speeds is firm and busy. The Legender's blacked-out treatment hides some of the bulk but it's still a big car for cities.

For long-term, no-stress, go-anywhere ownership, the Fortuner remains the king.`,
  },
  {
    id: "rev-tata-nexon-ev-2024",
    title: "2024 Tata Nexon EV Max LR — First six months of electric living",
    member: "ElectronGuy",
    vehicle: "Tata Nexon EV",
    year: 2024,
    posted: "01-May-2026",
    replies: 198,
    views: 47220,
    body: `Switched from a petrol Baleno to the Nexon EV Max LR (40.5 kWh) six months ago. I now run 95% of my driving on home-charged electricity at ~₹2 per km. Game changer.

Real-world range is 280–310 km depending on AC use and driving style. The torque is addictive in city traffic. Home charging takes 8 hours on a 7.2 kW wall box. DC fast charging on highways is still sparse outside the Golden Quadrilateral.

Software is the weakest part. The instrument cluster has frozen twice. The boot release button is unreliable.

Would I recommend? Yes — but only if you have home charging and your daily commute is under 200 km.`,
  },
];

const OWNERSHIP_REPORTS = [
  {
    id: "own-mahindra-bolero-15yr",
    title: "15 years with my Mahindra Bolero — 380,000 km, 4 engines, zero regrets",
    member: "PunjabKaSher",
    vehicle: "Mahindra Bolero",
    yearStart: 2010,
    yearEnd: 2025,
    posted: "12-Apr-2026",
    replies: 488,
    views: 124800,
    body: `Bought my Mahindra Bolero in 2010 for ₹6.4 lakhs on-road. It's now 2026, the odometer reads 380,123 km, and I've replaced the engine 3 times under various extended warranties.

This vehicle has carried 7 farmers from Ludhiana to Amritsar twice a week, hauled 800 kg of mustard seed on dirt tracks, forded knee-deep monsoon water in Bathinda — and started every single morning.

Total cost of ownership over 15 years: roughly ₹14 lakhs including all maintenance, tyres (28 sets), engines, and fuel. That's ₹3.7 per km. Show me a sedan or hatchback that can match that on Indian rural roads.

Will I ever sell it? The kids want me to. But until the body rusts through, this Bolero is family.`,
  },
  {
    id: "own-honda-civic-8years",
    title: "8 years with my Honda Civic VMT (Old-gen) — 165,000 km of bliss",
    member: "PetrolheadFromChennai",
    vehicle: "Honda Civic",
    yearStart: 2017,
    yearEnd: 2025,
    posted: "20-Mar-2026",
    replies: 213,
    views: 56120,
    body: `2017 Honda Civic 1.8 VMT in Modern Steel Metallic. 165,000 km later, here's the long-form ownership report.

Maintenance has been laughably cheap. Outside of consumables (brake pads, tyres, batteries, fluids), the only "repair" was a faulty AC compressor at 1.2 lakh km, replaced for ₹38,000.

Fuel economy has stayed remarkably consistent: 12-13 km/l in Chennai traffic, 16-17 km/l on highway runs to Bangalore. The engine still revs cleanly to 6800 rpm. The 6MT is buttery.

Negatives: Honda dropped this generation in India, so spares for body panels are getting harder. Ground clearance was always a sore point in monsoon. Resale value is decent but not Maruti-level.

Conclusion: 8 years, 165,000 km, total ownership cost (excl. fuel) about ₹2.8 lakhs. Easily the best vehicle I've owned.`,
  },
  {
    id: "own-toyota-etios-12yr",
    title: "12 years, 285,000 km with my Toyota Etios Liva — The taxi that became family",
    member: "MadrasiUncle",
    vehicle: "Toyota Etios",
    yearStart: 2014,
    yearEnd: 2026,
    posted: "08-May-2026",
    replies: 156,
    views: 39870,
    body: `Bought my Etios Liva GD diesel in early 2014 as a "second car" for the wife. 12 years and 285,000 km later, it's the primary car and the SUV stays in the garage.

This thing simply will not break. Toyota's reputation for reliability is earned, not marketed. The 1.4L diesel still pulls cleanly, the gearbox still slots crisply, and the AC still chills the cabin in Chennai's 42°C summers.

Maintenance: I've done timing belt changes, clutch overhauls at 180k, and one suspension refresh. Total spend over 12 years (excluding fuel, tyres, insurance): ₹2.1 lakhs.

The Etios isn't pretty. The interior plastic is rock-hard. Road noise is loud. But for sheer reliability per rupee, it's untouchable.`,
  },
  {
    id: "own-tata-indigo-marina-decade",
    title: "A decade with my Tata Indigo Marina — Loving the underdog",
    member: "TataLoyalist",
    vehicle: "Tata Indigo Marina",
    yearStart: 2014,
    yearEnd: 2024,
    posted: "14-Jan-2026",
    replies: 92,
    views: 21430,
    body: `2014 Tata Indigo Marina (the estate version of the Indigo CS). 10 years and 142,000 km. I bought it for ₹5.8 lakhs OTR when nobody else wanted one. Best decision.

The 1.4L diesel is a joy in city traffic. The estate body means I can fit a bicycle, two suitcases, and a dog crate at the same time. The ride quality is plush — old-Tata-soft-suspension plush.

Niggles? Plenty. The electricals threw tantrums for the first 3 years. The aircon fan motor died at 35,000 km. The driver-side window stopped working twice.

But all of these were fixed for under ₹15,000 each at my friendly local Tata garage. Total ownership cost over 10 years: ~₹3.4 lakhs.

The Marina is a forgotten gem. If you find a clean one, snap it up.`,
  },
  {
    id: "own-mahindra-scorpio-9yr",
    title: "9 years with the OG Mahindra Scorpio S10 — From Spiti to Spain... almost",
    member: "ScorpioRider",
    vehicle: "Mahindra Scorpio",
    yearStart: 2016,
    yearEnd: 2025,
    posted: "27-Feb-2026",
    replies: 274,
    views: 68340,
    body: `Bought my Mahindra Scorpio S10 4x4 diesel in 2016 for an OTR of ₹14.2 lakhs. 9 years, 213,000 km, and trips to Spiti, Ladakh, Bhutan, and almost a Mumbai-to-Lisbon overland (had to abort at Iran due to paperwork).

The Scorpio is a tool. It's not refined, it's not quiet, and it's not fuel-efficient (10-11 km/l). But it has never — not once — stranded me. The mHawk 140 engine has been bulletproof. The body-on-frame chassis has taken corrugated dirt at 80 km/h without complaint.

Maintenance: engine, gearbox, transfer case all original. I've replaced the clutch at 165k, the alternator at 130k, and the rear leaf springs at 180k after a particularly bad rural stretch.

Total ownership cost (excl. fuel): ₹3.9 lakhs. For a vehicle that's been my Land Rover on a Mahindra budget, that's incredible value.`,
  },
];

const CLASSIFIEDS = [
  {
    id: "cls-bmw-3series-2019",
    title: "2019 BMW 3-Series 330i M-Sport — Single Owner, Bangalore",
    price: 3450000,
    location: "Bangalore",
    year: 2019,
    km: 48000,
    fuel: "Petrol",
    transmission: "Automatic",
    color: "Mineral Grey",
    seller: { name: "Karthik R", member: "K_Rao_BLR", phone: "+91-98XXX-XX234", since: "2014" },
    posted: "10-May-2026",
    body: `Selling my well-maintained 2019 BMW 330i M-Sport. Single owner, Bangalore registration, no accidents.

- ServiceHistory complete at BMW Bangalore (Navnit Motors)
- All 4 Michelin PS4 tyres replaced at 42,000 km
- Brake pads + discs replaced at 45,000 km
- BMW Extended Warranty valid till Sep 2026
- Sunroof, M-Sport seats, HK audio, all working perfectly
- Insurance valid till March 2027 (zero-dep)

Reason for sale: upgrading to an X3. Price slightly negotiable for serious buyers. RC transfer assistance provided.`,
  },
  {
    id: "cls-skoda-superb-2018",
    title: "2018 Skoda Superb 2.0 TSI L&K — Pune, Pristine Condition",
    price: 1875000,
    location: "Pune",
    year: 2018,
    km: 62000,
    fuel: "Petrol",
    transmission: "Automatic",
    color: "Magic Black",
    seller: { name: "Aditi Joshi", member: "PuneSuperbOwner", phone: "+91-99XXX-XX781", since: "2016" },
    posted: "02-May-2026",
    body: `Selling my Skoda Superb 2.0 TSI L&K. Garage-kept, never abused, full Skoda dealership service history.

- Original 220 PS TSI engine, DSG7 gearbox
- Sunroof, ventilated front seats, ambient lighting all functional
- Recent service at Skoda Pune (KP Auto) at 60,000 km
- 4 brand new MRF Wanderer tyres
- Insurance valid till August 2026

A clean, well-loved Superb. Located in Kothrud, Pune. Test drives by appointment.`,
  },
  {
    id: "cls-jeep-compass-2020",
    title: "2020 Jeep Compass Limited Plus Diesel 4x4 — Delhi",
    price: 1850000,
    location: "Delhi",
    year: 2020,
    km: 71000,
    fuel: "Diesel",
    transmission: "Manual",
    color: "Hydro Blue",
    seller: { name: "Rohit Sharma", member: "JeepRohit", phone: "+91-97XXX-XX022", since: "2018" },
    posted: "28-Apr-2026",
    body: `2020 Jeep Compass Limited Plus 2.0 Multijet Diesel 4x4 6MT. Single owner, all-original.

- Full service history at Landmark Jeep, Saket
- Panoramic sunroof, beats audio, dual-pane sunroof
- New Yokohama Geolandar AT tyres fitted last month
- 4x4 system tested twice a year (used for occasional trips to Lansdowne)
- Insurance valid till December 2026

Selling because I bought a Wrangler. Reluctant sale; this Compass has been outstanding.`,
  },
  {
    id: "cls-volvo-xc40-2021",
    title: "2021 Volvo XC40 D4 Inscription — Mumbai, FNG Maintained",
    price: 2950000,
    location: "Mumbai",
    year: 2021,
    km: 39000,
    fuel: "Diesel",
    transmission: "Automatic",
    color: "Crystal White Pearl",
    seller: { name: "Nikhil Desai", member: "MumbaiVolvoOwner", phone: "+91-90XXX-XX559", since: "2012" },
    posted: "06-May-2026",
    body: `2021 Volvo XC40 D4 Inscription AWD AT. 39,000 km, second owner (acquired in 2023 with 22k km).

- Bowers & Wilkins audio, four-zone climate, harman/kardon — sorry, I meant the panoramic roof
- Full Volvo service history till 35,000 km, last service at FNG (Spaceman Auto, Andheri)
- New Continental SportContact 5 tyres at 35,000 km
- Insurance valid till January 2027 (own damage + zero-dep)

Selling due to relocation abroad. Genuine buyers only please.`,
  },
  {
    id: "cls-audi-q3-2017",
    title: "2017 Audi Q3 35 TDI Premium Plus — Hyderabad",
    price: 1550000,
    location: "Hyderabad",
    year: 2017,
    km: 84000,
    fuel: "Diesel",
    transmission: "Automatic",
    color: "Glacier White",
    seller: { name: "Sreedhar Reddy", member: "HydAudiGuy", phone: "+91-98XXX-XX449", since: "2010" },
    posted: "25-Apr-2026",
    body: `2017 Audi Q3 35 TDI Quattro Premium Plus. 84,000 km on the clock, well maintained throughout.

- Service history at Audi Hyderabad (Visista Motors) for first 5 years, FNG (Auto Werks) since
- Recent timing belt + water pump replacement at 80,000 km
- New Pirelli Scorpion Verde tyres at 78,000 km
- Insurance valid till October 2026
- All electricals, infotainment, and Quattro system functional

A bit older but priced to move. Looking for someone who'll appreciate the Q3.`,
  },
  {
    id: "cls-maruti-baleno-2022",
    title: "2022 Maruti Baleno Alpha CVT — Chennai, Like New",
    price: 875000,
    location: "Chennai",
    year: 2022,
    km: 22000,
    fuel: "Petrol",
    transmission: "Automatic",
    color: "Nexa Blue",
    seller: { name: "Priya Iyer", member: "ChennaiBaleno", phone: "+91-95XXX-XX114", since: "2020" },
    posted: "12-May-2026",
    body: `2022 Maruti Baleno Alpha CVT. First owner, lady-driven, garage-parked.

- All services at Nexa Chennai (Saboo Nexa)
- HUD, 360° camera, 6-airbags, all working
- Original tyres still have 60%+ life
- Insurance valid till September 2026 (zero-dep + engine protect)

Selling because we're moving to an EV. The Baleno is in showroom-fresh condition — happy to share recent inspection report.`,
  },
];

// ─── Planted bugs (URL ?bug=...,...) ──────────────────────────────────
const activeBugs = new Set(
  (new URLSearchParams(location.search).get("bug") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
);

function renderBugIndicator() {
  if (!activeBugs.size) return;
  const topbarRight = document.querySelector(".tb-topbar-right");
  if (!topbarRight) return;
  const pill = document.createElement("span");
  pill.id = "tb-bug-indicator";
  pill.textContent = `BUGS: ${[...activeBugs].join(", ")}`;
  topbarRight.insertBefore(pill, topbarRight.firstChild);
}
renderBugIndicator();

// ─── Global state ────────────────────────────────────────────────────
const state = {
  user: JSON.parse(localStorage.getItem("tb_user") || "null"),
  searchQuery: "",
};

function persist() {
  localStorage.setItem("tb_user", JSON.stringify(state.user));
}

// ─── DOM helpers ─────────────────────────────────────────────────────
const appEl = document.getElementById("tb-app");
const toastRoot = document.getElementById("tb-toast-root");

function el(tag, attrs = {}, ...children) {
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
function formatINR(p) {
  if (p >= 10000000) return `Rs. ${(p / 10000000).toFixed(2)} Cr`;
  if (p >= 100000) return `Rs. ${(p / 100000).toFixed(2)} L`;
  return `Rs. ${p.toLocaleString("en-IN")}`;
}
function toast(msg) {
  const t = el("div", { class: "tb-toast" }, msg);
  toastRoot.appendChild(t);
  setTimeout(() => t.classList.add("show"), 10);
  setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 250); }, 2400);
}

// ─── Top bar / search wiring ─────────────────────────────────────────
function refreshTopbar() {
  const loginBtn = document.getElementById("tb-login-btn");
  if (loginBtn) {
    loginBtn.textContent = state.user ? `Hi, ${state.user.username}` : "Log In";
  }
  document.querySelectorAll(".tb-nav a[data-nav]").forEach((a) => a.classList.remove("active"));
  const hash = location.hash.replace(/^#\//, "");
  const key = hash.split("/")[0] || "home";
  const navMap = {
    home: "home",
    reviews: "reviews",
    review: "reviews",
    "ownership-reports": "ownership-reports",
    "ownership-report": "ownership-reports",
    classifieds: "classifieds",
    classified: "classifieds",
    signup: "signup",
    search: null,
  };
  const navKey = navMap[key];
  if (navKey) {
    const navEl = document.querySelector(`[data-nav="${navKey}"]`);
    if (navEl) navEl.classList.add("active");
  }

  // Sync search box with current query
  const searchInput = document.getElementById("tb-search-input");
  if (searchInput && document.activeElement !== searchInput) {
    searchInput.value = state.searchQuery;
  }
}

document.getElementById("tb-login-btn").addEventListener("click", () => {
  if (state.user) {
    if (confirm("Log out?")) {
      state.user = null;
      persist();
      refreshTopbar();
      route();
      toast("Logged out");
    }
  } else {
    navigate("/signup");
  }
});

document.getElementById("tb-search-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = document.getElementById("tb-search-input").value.trim();
  state.searchQuery = q;
  navigate(q ? `/search/${encodeURIComponent(q)}` : "/search");
});

// ─── Reviews ─────────────────────────────────────────────────────────
function reviewsTable(list) {
  if (!list.length) {
    return el("div", { class: "tb-empty" }, "No reviews match your filter.");
  }
  const table = el("table", { class: "tb-table" },
    el("thead", null,
      el("tr", null,
        el("th", null, "Review"),
        el("th", { class: "tb-col-mid" }, "Member"),
        el("th", { class: "tb-col-narrow" }, "Vehicle"),
        el("th", { class: "tb-col-narrow" }, "Posted"),
      )
    ),
    el("tbody", null,
      ...list.map((r) =>
        el("tr", null,
          el("td", null,
            el("div", { class: "tb-row-title" },
              el("a", { href: `#/review/${r.id}` }, r.title)
            ),
            el("div", { class: "tb-row-meta" }, `${r.replies} replies · ${r.views.toLocaleString("en-IN")} views`),
          ),
          el("td", null, r.member),
          el("td", null, r.vehicle),
          el("td", null, r.posted),
        )
      )
    )
  );
  return table;
}

function pageReviews() {
  return el("div", { class: "tb-page" },
    el("div", { class: "tb-breadcrumb" },
      el("a", { href: "#/" }, "Home"),
      " > Official Reviews",
    ),
    el("div", { class: "tb-hero" },
      el("h1", null, "Official Team-BHP Reviews"),
      el("p", null, "Long-form ownership reviews from verified Team-BHP members. Every review is exhaustively researched and member-vetted."),
    ),
    el("div", { class: "tb-box" },
      el("div", { class: "tb-box-head" },
        el("h2", null, `${REVIEWS.length} Reviews`),
      ),
      reviewsTable(REVIEWS),
    ),
  );
}

function pageReviewDetail(id) {
  // Planted bug: review-detail-404 — every review detail returns "not found"
  if (activeBugs.has("review-detail-404")) {
    return el("div", { class: "tb-page" },
      el("div", { class: "tb-breadcrumb" },
        el("a", { href: "#/" }, "Home"), " > ",
        el("a", { href: "#/reviews" }, "Reviews"),
        " > Not Found",
      ),
      el("div", { class: "tb-box" },
        el("div", { class: "tb-box-head" }, el("h2", null, "404 — Review Not Found")),
        el("div", { class: "tb-empty" }, "Sorry, the requested review could not be located. It may have been moved or deleted."),
      ),
    );
  }
  const r = REVIEWS.find((x) => x.id === id);
  if (!r) {
    return el("div", { class: "tb-page" },
      el("div", { class: "tb-box" },
        el("div", { class: "tb-box-head" }, el("h2", null, "Review Not Found")),
        el("div", { class: "tb-empty" }, "We couldn't find that review."),
      ),
    );
  }
  return el("div", { class: "tb-page" },
    el("div", { class: "tb-breadcrumb" },
      el("a", { href: "#/" }, "Home"), " > ",
      el("a", { href: "#/reviews" }, "Reviews"),
      ` > ${r.vehicle}`,
    ),
    el("div", { class: "tb-box" },
      el("div", { class: "tb-box-head" },
        el("h2", null, "Official Review"),
      ),
      el("div", { class: "tb-box-body" },
        el("h1", { class: "tb-detail-title" }, r.title),
        el("div", { class: "tb-detail-sub" },
          `by ${r.member} · posted ${r.posted} · ${r.replies} replies · ${r.views.toLocaleString("en-IN")} views`),
        el("div", { class: "tb-detail-meta-grid" },
          el("div", { class: "tb-meta-item" },
            el("span", { class: "tb-meta-label" }, "Vehicle"),
            el("span", { class: "tb-meta-value" }, r.vehicle)),
          el("div", { class: "tb-meta-item" },
            el("span", { class: "tb-meta-label" }, "Model Year"),
            el("span", { class: "tb-meta-value" }, String(r.year))),
          el("div", { class: "tb-meta-item" },
            el("span", { class: "tb-meta-label" }, "Reviewer"),
            el("span", { class: "tb-meta-value" }, r.member)),
          el("div", { class: "tb-meta-item" },
            el("span", { class: "tb-meta-label" }, "Posted"),
            el("span", { class: "tb-meta-value" }, r.posted)),
        ),
        el("div", { class: "tb-detail-body" },
          ...r.body.split(/\n\n+/).map((para) => el("p", null, para)),
        ),
      ),
      el("div", { class: "tb-box-foot" },
        el("a", { href: "#/reviews" }, "← Back to all reviews"),
      ),
    ),
  );
}

// ─── Ownership Reports ───────────────────────────────────────────────
function ownershipTable(list) {
  if (!list.length) {
    return el("div", { class: "tb-empty" }, "No ownership reports found.");
  }
  return el("table", { class: "tb-table" },
    el("thead", null,
      el("tr", null,
        el("th", null, "Report"),
        el("th", { class: "tb-col-mid" }, "Member"),
        el("th", { class: "tb-col-narrow" }, "Vehicle"),
        el("th", { class: "tb-col-narrow" }, "Span"),
      )
    ),
    el("tbody", null,
      ...list.map((r) =>
        el("tr", null,
          el("td", null,
            el("div", { class: "tb-row-title" },
              el("a", { href: `#/ownership-report/${r.id}` }, r.title)
            ),
            el("div", { class: "tb-row-meta" }, `${r.replies} replies · ${r.views.toLocaleString("en-IN")} views · posted ${r.posted}`),
          ),
          el("td", null, r.member),
          el("td", null, r.vehicle),
          el("td", null, `${r.yearStart}–${r.yearEnd}`),
        )
      )
    )
  );
}

function pageOwnershipReports() {
  return el("div", { class: "tb-page" },
    el("div", { class: "tb-breadcrumb" },
      el("a", { href: "#/" }, "Home"),
      " > Ownership Reports",
    ),
    el("div", { class: "tb-hero" },
      el("h1", null, "Long-Term Ownership Reports"),
      el("p", null, "In-depth, multi-year ownership stories from Team-BHP members. Real costs, real niggles, real verdicts."),
    ),
    el("div", { class: "tb-box" },
      el("div", { class: "tb-box-head" },
        el("h2", null, `${OWNERSHIP_REPORTS.length} Reports`),
      ),
      ownershipTable(OWNERSHIP_REPORTS),
    ),
  );
}

function pageOwnershipReportDetail(id) {
  const r = OWNERSHIP_REPORTS.find((x) => x.id === id);
  if (!r) {
    return el("div", { class: "tb-page" },
      el("div", { class: "tb-box" },
        el("div", { class: "tb-box-head" }, el("h2", null, "Report Not Found")),
        el("div", { class: "tb-empty" }, "The ownership report you requested doesn't exist."),
      ),
    );
  }
  return el("div", { class: "tb-page" },
    el("div", { class: "tb-breadcrumb" },
      el("a", { href: "#/" }, "Home"), " > ",
      el("a", { href: "#/ownership-reports" }, "Ownership Reports"),
      ` > ${r.vehicle}`,
    ),
    el("div", { class: "tb-box" },
      el("div", { class: "tb-box-head" },
        el("h2", null, "Long-Term Ownership Report"),
      ),
      el("div", { class: "tb-box-body" },
        el("h1", { class: "tb-detail-title" }, r.title),
        el("div", { class: "tb-detail-sub" },
          `by ${r.member} · posted ${r.posted} · ${r.replies} replies · ${r.views.toLocaleString("en-IN")} views`),
        el("div", { class: "tb-detail-meta-grid" },
          el("div", { class: "tb-meta-item" },
            el("span", { class: "tb-meta-label" }, "Vehicle"),
            el("span", { class: "tb-meta-value" }, r.vehicle)),
          el("div", { class: "tb-meta-item" },
            el("span", { class: "tb-meta-label" }, "Ownership Span"),
            el("span", { class: "tb-meta-value" }, `${r.yearStart}–${r.yearEnd}`)),
          el("div", { class: "tb-meta-item" },
            el("span", { class: "tb-meta-label" }, "Reporter"),
            el("span", { class: "tb-meta-value" }, r.member)),
          el("div", { class: "tb-meta-item" },
            el("span", { class: "tb-meta-label" }, "Posted"),
            el("span", { class: "tb-meta-value" }, r.posted)),
        ),
        el("div", { class: "tb-detail-body" },
          ...r.body.split(/\n\n+/).map((para) => el("p", null, para)),
        ),
      ),
      el("div", { class: "tb-box-foot" },
        el("a", { href: "#/ownership-reports" }, "← Back to ownership reports"),
      ),
    ),
  );
}

// ─── Classifieds ─────────────────────────────────────────────────────
function classifiedsTable(list) {
  if (!list.length) {
    return el("div", { class: "tb-empty" }, "No classifieds match your filter.");
  }
  // Planted bug: classifieds-price-missing — omit price column entirely
  const hidePrice = activeBugs.has("classifieds-price-missing");
  const headers = [
    el("th", null, "Listing"),
    el("th", { class: "tb-col-narrow" }, "Year"),
    el("th", { class: "tb-col-narrow" }, "Location"),
  ];
  if (!hidePrice) headers.push(el("th", { class: "tb-col-narrow" }, "Price"));
  return el("table", { class: "tb-table" },
    el("thead", null, el("tr", null, ...headers)),
    el("tbody", null,
      ...list.map((c) => {
        const cells = [
          el("td", null,
            el("div", { class: "tb-row-title" },
              el("a", { href: `#/classified/${c.id}` }, c.title)
            ),
            el("div", { class: "tb-row-meta" },
              `${c.fuel} · ${c.transmission} · ${c.km.toLocaleString("en-IN")} km · posted ${c.posted}`),
          ),
          el("td", null, String(c.year)),
          el("td", null, c.location),
        ];
        if (!hidePrice) cells.push(el("td", { class: "tb-col-price" }, formatINR(c.price)));
        return el("tr", null, ...cells);
      })
    )
  );
}

function pageClassifieds() {
  return el("div", { class: "tb-page" },
    el("div", { class: "tb-breadcrumb" },
      el("a", { href: "#/" }, "Home"),
      " > Classifieds",
    ),
    el("div", { class: "tb-hero" },
      el("h1", null, "Team-BHP Classifieds"),
      el("p", null, "Used cars for sale by verified Team-BHP members. No dealers, no middlemen, just enthusiasts selling cars they've cared for."),
    ),
    el("div", { class: "tb-box" },
      el("div", { class: "tb-box-head" },
        el("h2", null, `${CLASSIFIEDS.length} Cars for Sale`),
      ),
      classifiedsTable(CLASSIFIEDS),
    ),
  );
}

function pageClassifiedDetail(id) {
  const c = CLASSIFIEDS.find((x) => x.id === id);
  if (!c) {
    return el("div", { class: "tb-page" },
      el("div", { class: "tb-box" },
        el("div", { class: "tb-box-head" }, el("h2", null, "Classified Not Found")),
        el("div", { class: "tb-empty" }, "This listing has expired or been removed."),
      ),
    );
  }
  const hidePrice = activeBugs.has("classifieds-price-missing");
  return el("div", { class: "tb-page" },
    el("div", { class: "tb-breadcrumb" },
      el("a", { href: "#/" }, "Home"), " > ",
      el("a", { href: "#/classifieds" }, "Classifieds"),
      ` > ${c.year} ${c.title.split("—")[0].trim().replace(/^\d{4}\s*/, "")}`,
    ),
    el("div", { class: "tb-two-col" },
      el("div", { class: "tb-box" },
        el("div", { class: "tb-box-head" }, el("h2", null, "Classified Listing")),
        el("div", { class: "tb-box-body" },
          el("h1", { class: "tb-detail-title" }, c.title),
          el("div", { class: "tb-detail-sub" },
            `Posted ${c.posted} · ${c.location}`),
          !hidePrice ? el("div", {
            style: "font: 700 26px Georgia, serif; color: var(--tb-accent); margin-bottom: 14px;",
          }, formatINR(c.price)) : null,
          el("div", { class: "tb-detail-meta-grid" },
            el("div", { class: "tb-meta-item" },
              el("span", { class: "tb-meta-label" }, "Year"),
              el("span", { class: "tb-meta-value" }, String(c.year))),
            el("div", { class: "tb-meta-item" },
              el("span", { class: "tb-meta-label" }, "KM Driven"),
              el("span", { class: "tb-meta-value" }, `${c.km.toLocaleString("en-IN")} km`)),
            el("div", { class: "tb-meta-item" },
              el("span", { class: "tb-meta-label" }, "Fuel"),
              el("span", { class: "tb-meta-value" }, c.fuel)),
            el("div", { class: "tb-meta-item" },
              el("span", { class: "tb-meta-label" }, "Transmission"),
              el("span", { class: "tb-meta-value" }, c.transmission)),
            el("div", { class: "tb-meta-item" },
              el("span", { class: "tb-meta-label" }, "Colour"),
              el("span", { class: "tb-meta-value" }, c.color)),
            el("div", { class: "tb-meta-item" },
              el("span", { class: "tb-meta-label" }, "Location"),
              el("span", { class: "tb-meta-value" }, c.location)),
          ),
          el("div", { class: "tb-detail-body" },
            ...c.body.split(/\n\n+/).map((para) => el("p", null, para)),
          ),
        ),
        el("div", { class: "tb-box-foot" },
          el("a", { href: "#/classifieds" }, "← Back to classifieds"),
        ),
      ),
      el("div", null,
        el("div", { class: "tb-box" },
          el("div", { class: "tb-box-head" }, el("h3", null, "Seller Information")),
          el("div", { class: "tb-box-body" },
            el("div", { class: "tb-seller-card" },
              el("h4", null, c.seller.name),
              el("div", { class: "tb-seller-row" },
                el("span", { class: "tb-seller-label" }, "Member"),
                el("span", { class: "tb-seller-value" }, c.seller.member)),
              el("div", { class: "tb-seller-row" },
                el("span", { class: "tb-seller-label" }, "On Team-BHP since"),
                el("span", { class: "tb-seller-value" }, c.seller.since)),
              el("div", { class: "tb-seller-row" },
                el("span", { class: "tb-seller-label" }, "Phone"),
                el("span", { class: "tb-seller-value" }, c.seller.phone)),
              el("div", { class: "tb-seller-row" },
                el("span", { class: "tb-seller-label" }, "Location"),
                el("span", { class: "tb-seller-value" }, c.location)),
            ),
            el("button", {
              class: "tb-btn tb-btn-primary tb-btn-block",
              style: "margin-top: 14px;",
              onClick: () => toast(`Contact request sent to ${c.seller.member}`),
            }, "Contact Seller"),
          ),
        ),
      ),
    ),
  );
}

// ─── Search ──────────────────────────────────────────────────────────
function pageSearch(q) {
  state.searchQuery = q || "";
  const query = (q || "").toLowerCase().trim();
  // Planted bug: search-empty → always return zero results
  const forceEmpty = activeBugs.has("search-empty");

  let revHits = [];
  let ownHits = [];
  let clsHits = [];
  if (!forceEmpty && query) {
    revHits = REVIEWS.filter((r) => {
      const blob = `${r.title} ${r.vehicle} ${r.member} ${r.body}`.toLowerCase();
      return blob.includes(query);
    });
    ownHits = OWNERSHIP_REPORTS.filter((r) => {
      const blob = `${r.title} ${r.vehicle} ${r.member} ${r.body}`.toLowerCase();
      return blob.includes(query);
    });
    clsHits = CLASSIFIEDS.filter((c) => {
      const blob = `${c.title} ${c.location} ${c.fuel} ${c.color} ${c.body}`.toLowerCase();
      return blob.includes(query);
    });
  }
  const totalHits = revHits.length + ownHits.length + clsHits.length;

  const sections = [];

  sections.push(el("div", { class: "tb-breadcrumb" },
    el("a", { href: "#/" }, "Home"),
    " > Search Results",
  ));
  sections.push(el("div", { class: "tb-hero" },
    el("h1", null, query ? `Search results for: "${q}"` : "Search Team-BHP"),
    el("p", null, query
      ? `${totalHits} result${totalHits === 1 ? "" : "s"} found across Reviews, Ownership Reports and Classifieds.`
      : "Type a query in the search bar above to look through reviews, ownership reports and classifieds."),
  ));

  if (query && totalHits === 0) {
    sections.push(el("div", { class: "tb-box" },
      el("div", { class: "tb-box-head" }, el("h2", null, "0 Results")),
      el("div", { class: "tb-empty" },
        `No matches for "${q}". Try a different keyword like "Honda", "diesel", or "Bangalore".`),
    ));
  }

  if (revHits.length) {
    sections.push(el("div", { class: "tb-box" },
      el("div", { class: "tb-box-head" }, el("h2", null, `${revHits.length} Review${revHits.length === 1 ? "" : "s"}`)),
      reviewsTable(revHits),
    ));
  }
  if (ownHits.length) {
    sections.push(el("div", { class: "tb-box" },
      el("div", { class: "tb-box-head" }, el("h2", null, `${ownHits.length} Ownership Report${ownHits.length === 1 ? "" : "s"}`)),
      ownershipTable(ownHits),
    ));
  }
  if (clsHits.length) {
    sections.push(el("div", { class: "tb-box" },
      el("div", { class: "tb-box-head" }, el("h2", null, `${clsHits.length} Classified${clsHits.length === 1 ? "" : "s"}`)),
      classifiedsTable(clsHits),
    ));
  }

  return el("div", { class: "tb-page" }, ...sections);
}

// ─── Signup ──────────────────────────────────────────────────────────
function pageSignup() {
  const page = el("div", { class: "tb-page" });
  page.appendChild(el("div", { class: "tb-breadcrumb" },
    el("a", { href: "#/" }, "Home"),
    " > Register",
  ));
  page.appendChild(el("div", { class: "tb-hero" },
    el("h1", null, "Register on Team-BHP"),
    el("p", null, "Join India's largest community of car & bike enthusiasts. Membership is free."),
  ));

  const form = el("form", {
    class: "tb-form",
    onSubmit: (e) => { e.preventDefault(); submit(); },
  });

  const usernameEl = el("input", { id: "tb-signup-username", type: "text", placeholder: "e.g. BangaloreBhaisaab", autocomplete: "username" });
  const emailEl    = el("input", { id: "tb-signup-email",    type: "email", placeholder: "you@example.com", autocomplete: "email" });
  const passwordEl = el("input", { id: "tb-signup-password", type: "password", placeholder: "at least 8 characters", autocomplete: "new-password" });
  const locationEl = el("input", { id: "tb-signup-location", type: "text", placeholder: "e.g. Bangalore" });

  const usernameErr = el("div", { class: "tb-field-error", id: "tb-err-username" }, "");
  const emailErr    = el("div", { class: "tb-field-error", id: "tb-err-email" }, "");
  const passwordErr = el("div", { class: "tb-field-error", id: "tb-err-password" }, "");
  const locationErr = el("div", { class: "tb-field-error", id: "tb-err-location" }, "");
  const formErr     = el("div", { class: "tb-form-error", id: "tb-form-error" }, "");

  const resultBox = el("div", { id: "tb-signup-result" });

  function clearErrors() {
    [usernameErr, emailErr, passwordErr, locationErr, formErr].forEach((e) => {
      e.classList.remove("show");
      e.textContent = "";
    });
  }

  function submit() {
    clearErrors();
    const username = usernameEl.value.trim();
    const email    = emailEl.value.trim();
    const password = passwordEl.value;
    const loc      = locationEl.value.trim();

    // Planted bug: signup-validation-off — skip ALL validation
    if (activeBugs.has("signup-validation-off")) {
      showSuccess(username || "Anonymous", loc || "Unknown");
      return;
    }

    let hasError = false;
    if (!username || username.length < 3) {
      usernameErr.textContent = "Username must be at least 3 characters.";
      usernameErr.classList.add("show");
      hasError = true;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      emailErr.textContent = "Enter a valid email address.";
      emailErr.classList.add("show");
      hasError = true;
    }
    if (!password || password.length < 8) {
      passwordErr.textContent = "Password must be at least 8 characters.";
      passwordErr.classList.add("show");
      hasError = true;
    }
    if (!loc) {
      locationErr.textContent = "Please enter your city / location.";
      locationErr.classList.add("show");
      hasError = true;
    }

    if (hasError) {
      formErr.textContent = "Please fix the errors above and try again.";
      formErr.classList.add("show");
      return;
    }

    showSuccess(username, loc);
  }

  function showSuccess(username, loc) {
    state.user = { username, location: loc };
    persist();
    refreshTopbar();
    clear(resultBox);
    resultBox.appendChild(el("div", { class: "tb-form-success", id: "tb-signup-success" },
      el("h3", null, "Registration Successful!"),
      el("p", null, `Welcome to Team-BHP, ${username}. A confirmation email has been sent.`),
      el("p", { style: "margin-top: 10px;" },
        el("a", { href: "#/reviews", class: "tb-btn tb-btn-primary" }, "Start exploring reviews"),
      ),
    ));
    form.style.display = "none";
    toast("Signed up successfully");
  }

  form.appendChild(el("div", { class: "tb-box" },
    el("div", { class: "tb-box-head" }, el("h2", null, "Create Your Team-BHP Account")),
    el("div", { class: "tb-box-body" },
      formErr,
      el("div", { class: "tb-field" },
        el("label", { for: "tb-signup-username" }, "Username ", el("span", { class: "tb-req" }, "*")),
        usernameEl,
        usernameErr,
        el("div", { class: "tb-field-hint" }, "Letters, numbers and underscores only. Min 3 chars."),
      ),
      el("div", { class: "tb-field" },
        el("label", { for: "tb-signup-email" }, "Email ", el("span", { class: "tb-req" }, "*")),
        emailEl,
        emailErr,
      ),
      el("div", { class: "tb-field" },
        el("label", { for: "tb-signup-password" }, "Password ", el("span", { class: "tb-req" }, "*")),
        passwordEl,
        passwordErr,
        el("div", { class: "tb-field-hint" }, "Use 8 or more characters."),
      ),
      el("div", { class: "tb-field" },
        el("label", { for: "tb-signup-location" }, "Location / City ", el("span", { class: "tb-req" }, "*")),
        locationEl,
        locationErr,
      ),
      el("div", { class: "tb-form-actions" },
        el("button", { type: "submit", class: "tb-btn tb-btn-primary", id: "tb-signup-submit" }, "Create Account"),
        el("a", { href: "#/", class: "tb-btn tb-btn-outline" }, "Cancel"),
      ),
    ),
  ));

  page.appendChild(form);
  page.appendChild(resultBox);
  return page;
}

// ─── Home ────────────────────────────────────────────────────────────
function pageHome() {
  return el("div", { class: "tb-page" },
    el("div", { class: "tb-hero" },
      el("h1", null, "Welcome to Team-BHP"),
      el("p", null, "India's most comprehensive car & bike community since 2004. Explore long-form reviews, multi-year ownership reports, and a verified classifieds section run by enthusiasts, for enthusiasts."),
    ),
    el("div", { class: "tb-tile-grid" },
      el("a", { href: "#/reviews", class: "tb-tile" },
        el("h3", null, "Official Reviews"),
        el("p", null, `${REVIEWS.length} member-vetted long-form car ownership reviews.`),
      ),
      el("a", { href: "#/ownership-reports", class: "tb-tile" },
        el("h3", null, "Ownership Reports"),
        el("p", null, `${OWNERSHIP_REPORTS.length} multi-year, deep-dive ownership stories.`),
      ),
      el("a", { href: "#/classifieds", class: "tb-tile" },
        el("h3", null, "Classifieds"),
        el("p", null, `${CLASSIFIEDS.length} used cars currently listed by verified members.`),
      ),
      el("a", { href: "#/signup", class: "tb-tile" },
        el("h3", null, "Register"),
        el("p", null, "Sign up free and join the conversation."),
      ),
    ),
    el("div", { class: "tb-box", style: "margin-top: 18px;" },
      el("div", { class: "tb-box-head" }, el("h2", null, "Latest Reviews")),
      reviewsTable(REVIEWS.slice(0, 4)),
      el("div", { class: "tb-box-foot" },
        el("a", { href: "#/reviews" }, "View all reviews →"),
      ),
    ),
    el("div", { class: "tb-box" },
      el("div", { class: "tb-box-head" }, el("h2", null, "Latest Classifieds")),
      classifiedsTable(CLASSIFIEDS.slice(0, 3)),
      el("div", { class: "tb-box-foot" },
        el("a", { href: "#/classifieds" }, "View all classifieds →"),
      ),
    ),
  );
}

// ─── Router ──────────────────────────────────────────────────────────
function route() {
  const hash = location.hash.replace(/^#\//, "");
  const parts = hash.split("/").filter(Boolean);
  refreshTopbar();
  clear(appEl);
  if (parts[0] === "reviews") return appEl.appendChild(pageReviews());
  if (parts[0] === "review" && parts[1]) return appEl.appendChild(pageReviewDetail(decodeURIComponent(parts[1])));
  if (parts[0] === "ownership-reports") return appEl.appendChild(pageOwnershipReports());
  if (parts[0] === "ownership-report" && parts[1]) return appEl.appendChild(pageOwnershipReportDetail(decodeURIComponent(parts[1])));
  if (parts[0] === "classifieds") return appEl.appendChild(pageClassifieds());
  if (parts[0] === "classified" && parts[1]) return appEl.appendChild(pageClassifiedDetail(decodeURIComponent(parts[1])));
  if (parts[0] === "signup") return appEl.appendChild(pageSignup());
  if (parts[0] === "search") {
    const q = parts[1] ? decodeURIComponent(parts[1]) : "";
    return appEl.appendChild(pageSearch(q));
  }
  appEl.appendChild(pageHome());
}

window.addEventListener("hashchange", route);
route();
