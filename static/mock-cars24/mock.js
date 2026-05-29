// ─── Mock listings data ──────────────────────────────────────────────
const LISTINGS = [
  {
    id: "ms-2021-blr-vxi",
    make: "Maruti", model: "Swift", variant: "VXi",
    year: 2021, km: 24300, fuel: "Petrol", transmission: "Manual",
    owners: 1, city: "Bangalore", color: "orange",
    price: 528000, inspectionScore: 4.5,
  },
  {
    id: "hc-2020-hyd-sx",
    make: "Hyundai", model: "Creta", variant: "SX Diesel",
    year: 2020, km: 38000, fuel: "Diesel", transmission: "Automatic",
    owners: 1, city: "Hyderabad", color: "blue",
    price: 1325000, inspectionScore: 4.7,
  },
  {
    id: "tn-2022-blr-xz",
    make: "Tata", model: "Nexon", variant: "XZ+ Petrol",
    year: 2022, km: 18500, fuel: "Petrol", transmission: "Manual",
    owners: 1, city: "Bangalore", color: "red",
    price: 925000, inspectionScore: 4.6,
  },
  {
    id: "hc-2019-mum-v",
    make: "Honda", model: "City", variant: "V CVT",
    year: 2019, km: 52000, fuel: "Petrol", transmission: "Automatic",
    owners: 2, city: "Mumbai", color: "grey",
    price: 815000, inspectionScore: 4.3,
  },
  {
    id: "mx-2021-blr-w8",
    make: "Mahindra", model: "XUV300", variant: "W8 (O) Diesel",
    year: 2021, km: 31200, fuel: "Diesel", transmission: "Manual",
    owners: 1, city: "Bangalore", color: "navy",
    price: 1085000, inspectionScore: 4.4,
  },
  {
    id: "kc-2022-hyd-ht",
    make: "Kia", model: "Seltos", variant: "HTX Petrol",
    year: 2022, km: 22000, fuel: "Petrol", transmission: "Automatic",
    owners: 1, city: "Hyderabad", color: "green",
    price: 1495000, inspectionScore: 4.8,
  },
  {
    id: "rd-2020-del-rxl",
    make: "Renault", model: "Duster", variant: "RXL",
    year: 2020, km: 44000, fuel: "Petrol", transmission: "Manual",
    owners: 2, city: "Delhi", color: "teal",
    price: 695000, inspectionScore: 4.2,
  },
  {
    id: "ts-2018-blr-zx",
    make: "Toyota", model: "Innova", variant: "ZX Diesel",
    year: 2018, km: 78000, fuel: "Diesel", transmission: "Manual",
    owners: 2, city: "Bangalore", color: "purple",
    price: 1450000, inspectionScore: 4.1,
  },
  {
    id: "ms-2023-che-zxi",
    make: "Maruti", model: "Baleno", variant: "Zeta",
    year: 2023, km: 12000, fuel: "Petrol", transmission: "Manual",
    owners: 1, city: "Chennai", color: "blue",
    price: 765000, inspectionScore: 4.7,
  },
  {
    id: "vw-2019-mum-hl",
    make: "Volkswagen", model: "Polo", variant: "Highline",
    year: 2019, km: 49000, fuel: "Petrol", transmission: "Manual",
    owners: 2, city: "Mumbai", color: "orange",
    price: 605000, inspectionScore: 4.0,
  },
];

const CITIES = ["Bangalore", "Hyderabad", "Mumbai", "Delhi", "Chennai", "Pune"];

const FUEL_OPTIONS = ["Petrol", "Diesel"];
const TRANS_OPTIONS = ["Manual", "Automatic"];

// ─── Planted bugs (toggled via ?bug=... query param) ──────────────────
// Parsed once at module load. Reload page to change bugs.
const activeBugs = new Set(
  (new URLSearchParams(location.search).get("bug") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
);

function renderBugIndicator() {
  if (!activeBugs.size) return;
  const topbarRight = document.querySelector(".m-topbar-right");
  if (!topbarRight) return;
  const pill = document.createElement("span");
  pill.id = "m-bug-indicator";
  pill.textContent = `BUGS: ${[...activeBugs].join(", ")}`;
  pill.style.cssText = "background: #ef5350; color: white; padding: 4px 10px; border-radius: 4px; font-size: 11px; font-weight: 600;";
  topbarRight.insertBefore(pill, topbarRight.firstChild);
}
renderBugIndicator();

// ─── State ────────────────────────────────────────────────────────────
const state = {
  city: localStorage.getItem("mock_city") || "Bangalore",
  user: JSON.parse(localStorage.getItem("mock_user") || "null"),
  wishlist: JSON.parse(localStorage.getItem("mock_wishlist") || "[]"),
  filters: { fuel: null, transmission: null, query: "" },
};

function persist() {
  localStorage.setItem("mock_city", state.city);
  localStorage.setItem("mock_user", JSON.stringify(state.user));
  localStorage.setItem("mock_wishlist", JSON.stringify(state.wishlist));
}

// ─── DOM helpers ──────────────────────────────────────────────────────
const appEl = document.getElementById("m-app");
const modalRoot = document.getElementById("m-modal-root");
const toastRoot = document.getElementById("m-toast-root");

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
  if (p >= 100000) return `₹${(p / 100000).toFixed(2)} L`;
  return `₹${p.toLocaleString("en-IN")}`;
}
function emiOf(p) {
  // crude EMI: 5y, 10%
  const r = 0.10 / 12, n = 60;
  const emi = p * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
  return `EMI ₹${Math.round(emi).toLocaleString("en-IN")}/mo`;
}
function toast(msg) {
  const t = el("div", { class: "m-toast" }, msg);
  toastRoot.appendChild(t);
  setTimeout(() => t.classList.add("show"), 10);
  setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 200); }, 2400);
}

// ─── Top-bar updates ──────────────────────────────────────────────────
function refreshTopbar() {
  document.getElementById("m-city-label").textContent = state.city;
  document.getElementById("m-login-btn").textContent = state.user ? `Hi, ${state.user.name || state.user.phone}` : "Login";
  document.querySelectorAll(".m-nav a").forEach((a) => a.classList.remove("active"));
  const hash = location.hash.replace(/^#\//, "");
  const key = hash.split("/")[0] || "home";
  const navMap = {
    buy: "buy", wishlist: "wishlist", sell: "sell", loans: "loans",
    challan: "challan", "car-check": "car-check", insurance: "insurance",
  };
  if (navMap[key]) document.querySelector(`[data-nav="${navMap[key]}"]`)?.classList.add("active");
}
document.getElementById("m-login-btn").addEventListener("click", () => {
  if (state.user) {
    if (confirm("Log out?")) { state.user = null; persist(); refreshTopbar(); route(); }
  } else {
    openLoginModal();
  }
});
document.getElementById("m-city-btn").addEventListener("click", () => openCityModal());

// ─── Modals: city, login ─────────────────────────────────────────────
function modal(content) {
  const overlay = el("div", {
    class: "m-modal-overlay",
    onClick: (e) => { if (e.target === overlay) close(); },
  }, el("div", { class: "m-modal" }, content));
  modalRoot.appendChild(overlay);
  function close() { overlay.remove(); }
  return { close };
}

function openCityModal() {
  const m = modal(el("div", null,
    el("h2", null, "Choose your city"),
    el("p", null, "Listings are filtered to your selected city."),
    ...CITIES.map((c) =>
      el("button", {
        class: `m-chip ${state.city === c ? "active" : ""}`,
        style: "margin: 4px 6px 4px 0;",
        onClick: () => { state.city = c; persist(); refreshTopbar(); route(); m.close(); toast(`City set to ${c}`); },
      }, c)
    ),
  ));
}

function openLoginModal(returnTo) {
  let phoneEntered = "";
  const errBox = el("div", { class: "m-modal-error" }, "");
  function setError(msg) {
    errBox.textContent = msg;
    errBox.classList.add("show");
  }

  function renderPhoneStep() {
    return el("div", null,
      el("h2", null, "Login"),
      el("p", null, "Enter your phone number to continue."),
      el("div", { class: "m-modal-hint" },
        "Mock auth: any 10-digit phone works. OTP is 000000."),
      el("div", { class: "m-modal-field" },
        el("label", { for: "m-phone" }, "Phone number"),
        el("input", { id: "m-phone", type: "tel", placeholder: "10-digit number", maxlength: 10 }),
      ),
      errBox,
      el("div", { class: "m-modal-actions" },
        el("button", { class: "m-btn m-btn-outline", onClick: () => m.close() }, "Cancel"),
        el("button", {
          class: "m-btn m-btn-primary",
          onClick: () => {
            const v = document.getElementById("m-phone").value.trim();
            if (!/^\d{10}$/.test(v)) { setError("Enter a valid 10-digit phone number"); return; }
            phoneEntered = v;
            clear(box);
            box.appendChild(renderOtpStep());
          },
        }, "Get OTP"),
      ),
    );
  }

  function renderOtpStep() {
    errBox.classList.remove("show");
    return el("div", null,
      el("h2", null, "Enter OTP"),
      el("p", null, `We sent a 6-digit code to ${phoneEntered}.`),
      el("div", { class: "m-modal-hint" }, "Mock OTP: 000000"),
      el("div", { class: "m-modal-field" },
        el("label", { for: "m-otp" }, "OTP"),
        el("input", { id: "m-otp", type: "tel", placeholder: "6-digit code", maxlength: 6 }),
      ),
      errBox,
      el("div", { class: "m-modal-actions" },
        el("button", { class: "m-btn m-btn-outline", onClick: () => { clear(box); box.appendChild(renderPhoneStep()); } }, "Back"),
        el("button", {
          class: "m-btn m-btn-primary",
          onClick: () => {
            const otp = document.getElementById("m-otp").value.trim();
            if (otp !== "000000") { setError("Invalid OTP. Try 000000."); return; }
            state.user = { phone: phoneEntered, name: null };
            persist();
            refreshTopbar();
            m.close();
            toast("Signed in");
            if (returnTo) navigate(returnTo);
          },
        }, "Verify"),
      ),
    );
  }

  const box = el("div", null);
  box.appendChild(renderPhoneStep());
  const m = modal(box);
}

// ─── Wishlist helpers ─────────────────────────────────────────────────
function isWishlisted(id) { return state.wishlist.includes(id); }
function toggleWishlist(id) {
  if (!state.user) { openLoginModal(); return; }
  const i = state.wishlist.indexOf(id);
  if (i === -1) { state.wishlist.push(id); toast("Added to wishlist"); }
  else { state.wishlist.splice(i, 1); toast("Removed from wishlist"); }
  persist();
}

// ─── Listing filtering ───────────────────────────────────────────────
function filteredListings() {
  return LISTINGS.filter((l) => {
    if (l.city !== state.city) return false;
    // Planted bug: broken-filter — Petrol filter does nothing (Diesel still works).
    const fuelFilterActive = state.filters.fuel &&
      !(activeBugs.has("broken-filter") && state.filters.fuel === "Petrol");
    if (fuelFilterActive && l.fuel !== state.filters.fuel) return false;
    if (state.filters.transmission && l.transmission !== state.filters.transmission) return false;
    if (state.filters.query) {
      const q = state.filters.query.toLowerCase();
      const blob = `${l.make} ${l.model} ${l.variant}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  });
}

// ─── Card renderer ────────────────────────────────────────────────────
function listingCard(l, idx) {
  const saved = isWishlisted(l.id);
  // Planted bug: missing-price — first card in a visible list shows "N/A" price.
  const showMissingPrice = activeBugs.has("missing-price") && idx === 0;
  const priceText = showMissingPrice ? "N/A" : formatINR(l.price);
  const emiText = showMissingPrice ? "—" : emiOf(l.price);
  return el("a", { class: "m-card", href: `#/car/${l.id}` },
    el("div", { class: "m-card-photo", "data-color": l.color },
      el("span", { class: "m-card-badge" }, `${l.inspectionScore} ★ Inspected`),
      el("button", {
        class: `m-card-wishlist ${saved ? "saved" : ""}`,
        onClick: (e) => { e.preventDefault(); e.stopPropagation(); toggleWishlist(l.id); route(); },
        title: saved ? "Remove from wishlist" : "Add to wishlist",
      }, saved ? "♥" : "♡"),
      el("span", { class: "m-card-photo-make" }, l.make),
      el("span", { class: "m-card-photo-model" }, l.model),
    ),
    el("div", { class: "m-card-body" },
      el("div", { class: "m-card-title" }, `${l.year} ${l.make} ${l.model}`),
      el("div", { class: "m-card-meta" },
        el("span", null, l.variant),
        el("span", { class: "m-card-meta-dot" }, `${l.km.toLocaleString("en-IN")} km`),
        el("span", { class: "m-card-meta-dot" }, l.fuel),
        el("span", { class: "m-card-meta-dot" }, l.transmission),
        el("span", { class: "m-card-meta-dot" }, `${l.owners} owner`),
      ),
      el("div", { class: "m-card-price" }, priceText),
      el("div", { class: "m-card-emi" }, emiText),
    ),
  );
}

// ─── Pages ────────────────────────────────────────────────────────────
function pageHome() {
  const featured = filteredListings().slice(0, 6);
  const hero = el("section", { class: "m-hero" },
    el("h1", null, "Buy quality used cars"),
    el("p", null, `${LISTINGS.filter(l => l.city === state.city).length} hand-picked cars in ${state.city}, each inspected on 200+ checkpoints.`),
    el("div", { class: "m-search-row" },
      el("input", {
        class: "m-search-input",
        placeholder: "Search by make, model or variant — e.g. \"Swift\"",
        onInput: (e) => { state.filters.query = e.target.value; },
        onKeyDown: (e) => { if (e.key === "Enter") navigate("/buy"); },
      }),
      el("button", { class: "m-btn m-btn-primary", onClick: () => navigate("/buy") }, "Search"),
    ),
  );

  return el("div", { class: "m-page" },
    hero,
    el("h2", { class: "m-section-title" }, "Featured cars"),
    el("p", { class: "m-section-sub" }, "Popular picks from inspected inventory."),
    el("div", { class: "m-grid" }, ...featured.map((l, i) => listingCard(l, i))),
    !featured.length ? el("div", { class: "m-empty" }, "No listings available in this city right now.") : null,
  );
}

function pageBuy() {
  function filterChip(label, group, value) {
    const active = state.filters[group] === value;
    return el("button", {
      class: `m-chip ${active ? "active" : ""}`,
      onClick: () => { state.filters[group] = active ? null : value; route(); },
    }, label);
  }
  const filterBar = el("div", { class: "m-filters" },
    el("span", { class: "m-filter-label" }, "Fuel"),
    el("div", { class: "m-filter-group" }, ...FUEL_OPTIONS.map((f) => filterChip(f, "fuel", f))),
    el("div", { class: "m-filter-sep" }),
    el("span", { class: "m-filter-label" }, "Transmission"),
    el("div", { class: "m-filter-group" }, ...TRANS_OPTIONS.map((t) => filterChip(t, "transmission", t))),
    el("button", {
      class: "m-filter-clear",
      onClick: () => { state.filters.fuel = null; state.filters.transmission = null; state.filters.query = ""; route(); },
    }, "Clear all"),
  );

  let list = filteredListings();
  // Planted bug: duplicate-listing — first listing appears twice on buy page.
  if (activeBugs.has("duplicate-listing") && list.length) {
    list = [list[0], { ...list[0], id: `${list[0].id}-dup` }, ...list.slice(1)];
  }
  return el("div", { class: "m-page" },
    el("section", { class: "m-hero", style: "padding:24px 28px;" },
      el("div", { class: "m-search-row" },
        el("input", {
          class: "m-search-input",
          placeholder: "Search by make, model or variant",
          value: state.filters.query,
          onInput: (e) => { state.filters.query = e.target.value; },
          onKeyDown: (e) => { if (e.key === "Enter") route(); },
        }),
        el("button", { class: "m-btn m-btn-primary", onClick: () => route() }, "Search"),
      ),
    ),
    filterBar,
    el("h2", { class: "m-section-title" }, `${list.length} cars in ${state.city}`),
    list.length
      ? el("div", { class: "m-grid" }, ...list.map((l, i) => listingCard(l, i)))
      : el("div", { class: "m-empty" }, `No cars match your filters in ${state.city}. Try clearing some filters.`),
  );
}

function pageDetail(id) {
  const l = LISTINGS.find((x) => x.id === id);
  if (!l) {
    return el("div", { class: "m-page" }, el("div", { class: "m-empty" }, "Listing not found."));
  }
  const saved = isWishlisted(l.id);
  return el("div", { class: "m-page" },
    el("a", { href: "#/buy", style: "font-size:13px;color:var(--c-text-dim);" }, "← Back to listings"),
    el("div", { class: "m-detail", style: "margin-top:14px;" },
      el("section", { class: "m-detail-gallery" },
        el("div", { class: "m-detail-photo", "data-color": l.color, style: "position:relative;" },
          el("span", { class: "m-card-photo-model", style: "font-size:80px;bottom:14px;right:18px;" }, l.model),
          el("span", { class: "m-card-badge", style: "top:14px;left:14px;" }, `${l.inspectionScore} ★ Inspected`),
        ),
        el("div", { class: "m-detail-thumbs" }, ...["", "", "", ""].map((_, i) =>
          el("div", { class: `m-detail-thumb ${i === 0 ? "active" : ""}`, "data-color": l.color }))),
      ),
      el("aside", { class: "m-detail-info" },
        el("h1", { class: "m-detail-title" }, `${l.year} ${l.make} ${l.model}`),
        el("div", { class: "m-detail-sub" }, `${l.variant} · ${l.city}`),
        el("div", { class: "m-detail-price" }, formatINR(l.price)),
        el("div", { class: "m-detail-emi" }, emiOf(l.price)),
        el("div", { class: "m-detail-specs" },
          el("div", null,
            el("div", { class: "m-detail-spec-label" }, "Fuel"),
            el("div", { class: "m-detail-spec-value" }, l.fuel)),
          el("div", null,
            el("div", { class: "m-detail-spec-label" }, "Transmission"),
            el("div", { class: "m-detail-spec-value" }, l.transmission)),
          el("div", null,
            el("div", { class: "m-detail-spec-label" }, "KM driven"),
            el("div", { class: "m-detail-spec-value" }, `${l.km.toLocaleString("en-IN")} km`)),
          el("div", null,
            el("div", { class: "m-detail-spec-label" }, "Owners"),
            el("div", { class: "m-detail-spec-value" }, `${l.owners}`)),
        ),
        el("div", { class: "m-detail-actions" },
          el("button", {
            class: "m-btn m-btn-primary",
            onClick: () => {
              if (!state.user) { openLoginModal(`/car/${l.id}`); return; }
              toast("Test drive booked! We'll call you shortly.");
            },
          }, "Book a test drive"),
          el("button", {
            class: "m-btn m-btn-outline",
            onClick: () => { toggleWishlist(l.id); route(); },
          }, saved ? "♥ In wishlist" : "♡ Save to wishlist"),
        ),
      ),
    ),
  );
}

function pageWishlist() {
  if (!state.user) {
    return el("div", { class: "m-page" },
      el("div", { class: "m-empty" },
        el("div", { style: "font-size:16px;color:var(--c-text);margin-bottom:8px;" }, "Login to view your wishlist"),
        el("button", { class: "m-btn m-btn-primary", onClick: () => openLoginModal("/wishlist") }, "Login")));
  }
  const saved = LISTINGS.filter((l) => state.wishlist.includes(l.id));
  return el("div", { class: "m-page" },
    el("h2", { class: "m-section-title" }, "Your wishlist"),
    saved.length
      ? el("div", { class: "m-grid" }, ...saved.map((l, i) => listingCard(l, i)))
      : el("div", { class: "m-empty" }, "No saved cars yet. Tap the heart on any listing to save it."),
  );
}

function pageStub(title, body) {
  return el("div", { class: "m-page" },
    el("h2", { class: "m-section-title" }, title),
    el("div", { class: "m-empty" }, body));
}

// ─── Sell flow ────────────────────────────────────────────────────────
const SELL_BRANDS = [
  { name: "Maruti Suzuki", logo: "M" },
  { name: "Hyundai", logo: "H" },
  { name: "Mahindra", logo: "M" },
  { name: "Tata", logo: "T" },
  { name: "Honda", logo: "H" },
  { name: "Toyota", logo: "T" },
  { name: "Kia", logo: "K" },
  { name: "Volkswagen", logo: "V" },
];

function estimatePriceFromPlate(plate) {
  // Deterministic-ish price based on plate hash
  let hash = 0;
  for (const c of plate) hash = (hash * 31 + c.charCodeAt(0)) | 0;
  const base = 400000 + Math.abs(hash) % 800000;  // ₹4-12 L range
  if (activeBugs.has("sell-no-price")) return { low: 0, high: 0 };
  return {
    low: Math.round(base * 0.92 / 1000) * 1000,
    high: Math.round(base * 1.08 / 1000) * 1000,
  };
}

function pageSell() {
  const page = el("div", { class: "m-page" });

  page.appendChild(el("section", { class: "m-hero" },
    el("h1", null, "Sell your car at the BEST PRICE in minutes"),
    el("p", null, "India's no.1 selling platform"),
  ));

  const result = el("div", { id: "m-sell-result" });

  function showQuote(plate, brand) {
    const tag = plate || `${brand} car`;
    const { low, high } = estimatePriceFromPlate(tag);
    clear(result);
    if (low === 0 && high === 0) {
      result.appendChild(el("div", { class: "m-quote-card error" },
        el("div", { class: "m-quote-label" }, "We couldn't fetch a quote"),
        el("div", { class: "m-quote-error" }, "Pricing service returned no value. Try again later."),
      ));
      return;
    }
    result.appendChild(el("div", { class: "m-quote-card" },
      el("div", { class: "m-quote-label" }, `Estimated price for ${tag}`),
      el("div", { class: "m-quote-range" }, `${formatINR(low)} – ${formatINR(high)}`),
      el("div", { class: "m-quote-sub muted-text" },
        "Based on similar cars sold recently. Final price after free home inspection."),
      el("button", {
        class: "m-btn m-btn-primary",
        onClick: () => {
          if (!state.user) { openLoginModal("/sell"); return; }
          toast("Home inspection booked! Our team will reach out shortly.");
        },
      }, "Schedule free home inspection"),
    ));
    result.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // Plate input
  const plateInput = el("input", {
    id: "m-plate-input",
    class: "m-plate-input",
    type: "text",
    placeholder: "DL 03 AB XXXX",
    maxlength: 12,
    oninput: (e) => { e.target.value = e.target.value.toUpperCase(); },
  });

  page.appendChild(el("div", { class: "m-sell-form" },
    el("h3", { class: "m-section-title" }, "Unlock your car's best price"),
    el("label", { class: "m-field-label" }, "Enter your car plate number"),
    plateInput,
    el("div", { class: "m-field-hint muted-text" },
      "This is the same as your registration number"),
    el("button", {
      class: "m-btn m-btn-primary m-btn-block",
      onClick: () => {
        const plate = plateInput.value.trim();
        if (!plate || plate.length < 6) { toast("Enter a valid 6+ character plate"); return; }
        showQuote(plate, null);
      },
    }, "Get instant car price"),

    el("div", { class: "m-or-sep" }, el("span", null, "OR")),

    el("div", { class: "m-brand-section" },
      el("div", { class: "m-brand-section-head" },
        el("h4", null, "Select your brand"),
        el("a", { href: "#/sell-all-brands" }, "View all brands"),
      ),
      el("div", { class: "m-brand-grid" },
        ...SELL_BRANDS.slice(0, 4).map((b) =>
          el("button", {
            class: "m-brand-card",
            onClick: () => showQuote(null, b.name),
          },
            el("div", { class: "m-brand-logo" }, b.logo),
            el("div", { class: "m-brand-name" }, b.name),
          ),
        ),
      ),
    ),
  ));

  page.appendChild(result);

  page.appendChild(el("section", { class: "m-info-section" },
    el("h3", { class: "m-section-title" }, "Why sell car to Cars24?"),
    el("p", null,
      "When you decide to sell your car, you shouldn't have to choose between a great price and a seamless experience. We give you free at-home inspection, instant payment, and no hidden charges."),
  ));

  return page;
}

// ─── Loans flow ───────────────────────────────────────────────────────
function pageLoans() {
  const page = el("div", { class: "m-page" });

  page.appendChild(el("section", { class: "m-hero" },
    el("h1", null, "Used car loans up to ₹50 lakh"),
    el("p", null, "Pre-approved in 60 seconds. EMIs starting at ₹4,999/month."),
  ));

  const amountInput = el("input", { id: "m-loan-amount", type: "number", min: 50000, max: 5000000, step: 10000, value: 500000 });
  const tenureSelect = el("select", { id: "m-loan-tenure" },
    el("option", { value: 12 }, "12 months"),
    el("option", { value: 24 }, "24 months"),
    el("option", { value: 36, selected: true }, "36 months"),
    el("option", { value: 48 }, "48 months"),
    el("option", { value: 60 }, "60 months"),
  );
  const rateSpan = el("span", null, "10.5%");
  const emiSpan = el("span", { id: "m-loan-emi" }, "—");
  const totalSpan = el("span", { id: "m-loan-total" }, "—");

  function recompute() {
    const P = Number(amountInput.value) || 0;
    const n = Number(tenureSelect.value) || 36;
    let r = 0.105 / 12;
    if (activeBugs.has("loan-wrong-emi")) r = 0.04 / 12;   // planted: too-low EMI
    const emi = P * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
    emiSpan.textContent = `₹${Math.round(emi).toLocaleString("en-IN")}/mo`;
    totalSpan.textContent = formatINR(Math.round(emi * n));
  }
  amountInput.addEventListener("input", recompute);
  tenureSelect.addEventListener("change", recompute);
  setTimeout(recompute, 0);

  page.appendChild(el("div", { class: "m-loan-calculator" },
    el("h3", { class: "m-section-title" }, "EMI Calculator"),
    el("div", { class: "m-loan-grid" },
      el("div", { class: "m-loan-field" },
        el("label", null, "Loan amount"),
        amountInput,
      ),
      el("div", { class: "m-loan-field" },
        el("label", null, "Tenure"),
        tenureSelect,
      ),
      el("div", { class: "m-loan-field" },
        el("label", null, "Interest rate"),
        el("div", { class: "m-loan-readonly" }, rateSpan),
      ),
    ),
    el("div", { class: "m-loan-result" },
      el("div", { class: "m-loan-result-item" },
        el("div", { class: "m-loan-result-label" }, "Your EMI"),
        el("div", { class: "m-loan-result-value primary" }, emiSpan),
      ),
      el("div", { class: "m-loan-result-item" },
        el("div", { class: "m-loan-result-label" }, "Total amount payable"),
        el("div", { class: "m-loan-result-value" }, totalSpan),
      ),
    ),
    el("button", {
      class: "m-btn m-btn-primary m-btn-block",
      onClick: () => {
        if (!state.user) { openLoginModal("/loans"); return; }
        toast("Loan application started. Our team will call you within 10 minutes.");
      },
    }, "Check eligibility"),
  ));

  return page;
}

// ─── Challan flow ─────────────────────────────────────────────────────
const FAKE_CHALLANS = {
  "DL03AB1234": [
    { id: "CH1029384", date: "2024-11-12", reason: "Over-speeding (Lajpat Nagar)", amount: 1500, status: "Pending" },
    { id: "CH9384751", date: "2024-09-03", reason: "Red light jump (Connaught Place)", amount: 2000, status: "Pending" },
  ],
  "KA01MN5678": [
    { id: "CHK4827", date: "2025-01-14", reason: "No helmet (Indiranagar)", amount: 1000, status: "Pending" },
    { id: "CHK4290", date: "2024-11-29", reason: "Wrong parking (MG Road)", amount: 500, status: "Paid" },
    { id: "CHK4188", date: "2024-08-21", reason: "Over-speeding (Hosur Rd)", amount: 1500, status: "Pending" },
  ],
};

function pageChallan() {
  const page = el("div", { class: "m-page" });

  page.appendChild(el("section", { class: "m-hero" },
    el("h1", null, "Check your e-Challans"),
    el("p", null, "Instant lookup across all states. Pay online in 30 seconds."),
  ));

  const input = el("input", {
    class: "m-plate-input",
    placeholder: "DL 03 AB 1234 (try \"DL03AB1234\" or \"KA01MN5678\")",
    oninput: (e) => { e.target.value = e.target.value.toUpperCase().replace(/\s+/g, ""); },
  });

  const result = el("div", { id: "m-challan-result" });

  function search() {
    const key = input.value.trim();
    clear(result);
    if (!key || key.length < 6) { toast("Enter a valid vehicle number"); return; }
    let list = FAKE_CHALLANS[key] || [];
    if (activeBugs.has("challan-misses-one") && list.length > 1) {
      // planted: drops the most recent one
      list = list.slice(1);
    }
    if (!list.length) {
      result.appendChild(el("div", { class: "m-empty" },
        "No challans found for this vehicle. You're clear!"));
      return;
    }
    const pending = list.filter(c => c.status === "Pending").reduce((s, c) => s + c.amount, 0);
    result.appendChild(el("div", { class: "m-challan-summary" },
      el("div", { class: "m-challan-count" }, `${list.length} challans found`),
      pending > 0 ? el("div", { class: "m-challan-pending" }, `Pending: ${formatINR(pending)}`) : null,
    ));
    const table = el("div", { class: "m-challan-list" });
    for (const c of list) {
      table.appendChild(el("div", { class: "m-challan-row" },
        el("div", { class: "m-challan-row-main" },
          el("div", { class: "m-challan-row-reason" }, c.reason),
          el("div", { class: "m-challan-row-meta muted-text" }, `#${c.id} · ${c.date}`),
        ),
        el("div", { class: "m-challan-row-amount" }, formatINR(c.amount)),
        el("span", { class: `m-challan-status ${c.status.toLowerCase()}` }, c.status),
      ));
    }
    result.appendChild(table);
  }

  page.appendChild(el("div", { class: "m-challan-form" },
    el("h3", { class: "m-section-title" }, "Search challans by vehicle number"),
    input,
    el("button", { class: "m-btn m-btn-primary m-btn-block", onClick: search }, "Check challan"),
  ));
  page.appendChild(result);

  return page;
}

// ─── Car check flow ───────────────────────────────────────────────────
const FAKE_CAR_REPORTS = {
  "DL03AB1234": {
    make: "Hyundai Creta SX", year: 2020, owner: "1st owner", color: "White",
    kmDriven: 38000, fuel: "Diesel", insurance: "Active till Aug 2026",
    accidents: 0, serviceRecords: 12,
  },
  "KA01MN5678": {
    make: "Maruti Swift VXi", year: 2021, owner: "1st owner", color: "Red",
    kmDriven: 24300, fuel: "Petrol", insurance: "Active till Mar 2026",
    accidents: 0, serviceRecords: 8,
  },
};

function pageCarCheck() {
  const page = el("div", { class: "m-page" });

  page.appendChild(el("section", { class: "m-hero" },
    el("h1", null, "Car history check in 30 seconds"),
    el("p", null, "Get the full RC, owner, accident and service history before you buy."),
  ));

  const input = el("input", {
    class: "m-plate-input",
    placeholder: "Vehicle number (try \"DL03AB1234\" or \"KA01MN5678\")",
    oninput: (e) => { e.target.value = e.target.value.toUpperCase().replace(/\s+/g, ""); },
  });

  const result = el("div", { id: "m-check-result" });

  function lookup() {
    const key = input.value.trim();
    clear(result);
    if (!key || key.length < 6) { toast("Enter a valid vehicle number"); return; }
    const r = FAKE_CAR_REPORTS[key];
    if (!r) {
      result.appendChild(el("div", { class: "m-empty" },
        "No records found. The RC lookup service is showing no history for this plate."));
      return;
    }
    result.appendChild(el("div", { class: "m-check-card" },
      el("h3", { class: "m-check-title" }, r.make),
      el("div", { class: "m-check-grid" },
        checkRow("Year", r.year),
        checkRow("Color", r.color),
        checkRow("Fuel", r.fuel),
        checkRow("Owner", r.owner),
        checkRow("KM driven", `${r.kmDriven.toLocaleString("en-IN")} km`),
        checkRow("Insurance", r.insurance),
        checkRow("Accidents reported", r.accidents),
        checkRow("Service records", r.serviceRecords),
      ),
      el("div", { class: r.accidents === 0 ? "m-check-verdict ok" : "m-check-verdict warn" },
        r.accidents === 0 ? "✓ Clean history — good to buy" : "⚠ Accident history found — proceed with caution"),
    ));
  }
  function checkRow(label, value) {
    return el("div", { class: "m-check-row" },
      el("div", { class: "m-check-row-label muted-text" }, label),
      el("div", { class: "m-check-row-value" }, String(value)),
    );
  }

  page.appendChild(el("div", { class: "m-challan-form" },
    el("h3", { class: "m-section-title" }, "Run a car history check"),
    input,
    el("button", { class: "m-btn m-btn-primary m-btn-block", onClick: lookup }, "Check car history"),
  ));
  page.appendChild(result);

  return page;
}

// ─── Insurance flow ───────────────────────────────────────────────────
function pageInsurance() {
  const page = el("div", { class: "m-page" });

  page.appendChild(el("section", { class: "m-hero" },
    el("h1", null, "Car insurance with cashless claims"),
    el("p", null, "Compare quotes from 5 insurers. Pick the best one in under a minute."),
  ));

  const makeSelect = el("select", { id: "m-ins-make" },
    el("option", null, "Maruti Swift"),
    el("option", null, "Hyundai Creta"),
    el("option", null, "Tata Nexon"),
    el("option", null, "Honda City"),
    el("option", null, "Mahindra XUV300"),
  );
  const yearSelect = el("select", { id: "m-ins-year" },
    ...[2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018].map(y => el("option", null, String(y)))
  );

  const result = el("div", { id: "m-ins-result" });
  function getQuotes() {
    clear(result);
    const baseY = Number(yearSelect.value);
    const age = 2026 - baseY;
    const idr = Math.max(150000, 800000 - age * 80000);
    const buggy = activeBugs.has("insurance-zero-quote");
    const insurers = [
      { name: "HDFC ERGO",  factor: 0.030, addOns: ["Zero dep", "Roadside assist"] },
      { name: "ICICI Lombard", factor: 0.028, addOns: ["Engine protect"] },
      { name: "Bajaj Allianz", factor: 0.032, addOns: ["Zero dep", "Engine protect"] },
    ];
    result.appendChild(el("div", { class: "m-ins-summary muted-text" },
      `${makeSelect.value} · ${baseY} · IDV ${formatINR(idr)}`));
    const list = el("div", { class: "m-ins-list" });
    for (const ins of insurers) {
      const premium = buggy ? 0 : Math.round(idr * ins.factor);
      list.appendChild(el("div", { class: "m-ins-row" },
        el("div", { class: "m-ins-logo" }, ins.name.split(" ")[0][0]),
        el("div", { class: "m-ins-body" },
          el("div", { class: "m-ins-name" }, ins.name),
          el("div", { class: "m-ins-addons" },
            ...ins.addOns.map((a) => el("span", { class: "m-ins-addon" }, a))),
        ),
        el("div", { class: "m-ins-price" }, `${formatINR(premium)}/yr`),
        el("button", {
          class: "m-btn m-btn-primary",
          onClick: () => toast(`Selected ${ins.name}. Sending quote to your email.`)
        }, "Buy"),
      ));
    }
    result.appendChild(list);
  }

  page.appendChild(el("div", { class: "m-ins-form" },
    el("h3", { class: "m-section-title" }, "Get instant insurance quotes"),
    el("div", { class: "m-loan-grid" },
      el("div", { class: "m-loan-field" }, el("label", null, "Car model"), makeSelect),
      el("div", { class: "m-loan-field" }, el("label", null, "Registration year"), yearSelect),
    ),
    el("button", { class: "m-btn m-btn-primary m-btn-block", onClick: getQuotes },
      "Get quotes"),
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
  if (parts[0] === "buy") return appEl.appendChild(pageBuy());
  if (parts[0] === "car" && parts[1]) return appEl.appendChild(pageDetail(parts[1]));
  if (parts[0] === "wishlist") return appEl.appendChild(pageWishlist());
  if (parts[0] === "sell") return appEl.appendChild(pageSell());
  if (parts[0] === "loans") return appEl.appendChild(pageLoans());
  if (parts[0] === "challan") return appEl.appendChild(pageChallan());
  if (parts[0] === "car-check") return appEl.appendChild(pageCarCheck());
  if (parts[0] === "insurance") return appEl.appendChild(pageInsurance());
  appEl.appendChild(pageHome());
}

window.addEventListener("hashchange", route);
route();
