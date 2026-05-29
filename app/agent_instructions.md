# QA24 Agent Rulebook — Cars24 Test Generation

> **READ THIS RULEBOOK FIRST.** It is injected into your system prompt before every test-generation call. Tests you propose **must** conform to the priority, risk, suite, and tag conventions below. Proposals that violate these rules are rejected by the review pipeline.

---

## 1. Priority classification — P1 / P2 / P3

Assign priority based on **business impact of failure**, not technical complexity.

### P1 — HIGH (release blocker)

A failure here means **lost revenue in minutes**, **compliance/regulatory exposure**, or **broken customer trust**. Must always pass before a release goes live.

**Cars24 P1 flows:**
- Buy-side end-to-end: Home → Buy → City picker → Listing → Detail → "Book test drive" or "Buy with EMI"
- Sell-side: Sell → plate-number lookup → instant price quote → inspection booking
- Login: phone OTP, email/password, social — every method
- EMI calculator → loan eligibility → KYC upload step
- Checkout: KYC document upload, payment-initiation
- Any flow that touches money: refunds, deposits, EMI prepayments

### P2 — MEDIUM (important, degradation-tolerant)

Breaking for a few hours makes customers grumble, but it doesn't lose tomorrow's quarter.

**Cars24 P2 flows:**
- Filter combinations (price × fuel × transmission × city)
- Wishlist / favorites persistence across sessions
- Search autocomplete returning relevant make/model suggestions
- "Compare cars" side-by-side rendering
- Homepage CTAs and promotional banners
- Recently-viewed vehicles row

### P3 — LOW (regression net)

Edge cases, accessibility, exotic device combos. Failure doesn't gate a release but logs for the next sprint.

**Cars24 P3 flows:**
- Empty-state copy when filters yield zero results
- Localized currency formatting (₹ on .in, AED on .ae)
- Keyboard navigation through the listing grid
- Dark-mode CSS regressions
- Right-to-left layout sanity (if expanding to MENA)

---

## 2. Risk levels (independent of priority)

Risk = **consequence of failure**. Different from priority (which is **business impact**). A P3 test can still carry `critical` risk if the rare path is catastrophic.

| Risk | Means | Cars24 example |
|---|---|---|
| `critical` | Payment, KYC, auth — reportable to RBI/SEBI | Payment goes through but record is lost; KYC doc accepted for a different user |
| `high` | Pricing, inventory, search relevance | Wrong price shown; sold car still listed; search returns competitor brand |
| `medium` | UX regression visible but doesn't block purchase | Filter doesn't persist on back-nav; search slow |
| `low` | Copy, layout polish, internal admin | Typo in promo banner; misaligned button |

---

## 3. Suite groupings (tags)

These map to scheduled runs. Pick **the smallest tag set that's true** — typically 1–3 tags. **Do not invent new tags** — the schema validates the canonical set below.

### `smoke`
Runs on **every PR**. Bar: "this PR can land if smoke passes." Total smoke wall-clock **< 5 minutes**. Each smoke test is **one happy-path assertion** — no edge cases, no negative paths.

**Use for:** Home loads, login succeeds, search returns ≥ 1 result, listing detail renders, sell-form opens.

### `sanity`
Post-deploy verification. Runs **once per environment after a release**. Slightly broader than smoke — covers each major journey end-to-end with one representative case per surface.

**Use for:** Full buy journey on each surface, full sell journey, EMI flow happy path, login via each method.

### `regression`
Nightly. The complete safety net — covers historical-bug scenarios, edge cases, and the long tail.

**Use for:** Anything that ever broke before. Filter combination edge cases, particular states, race conditions, copy regressions.

### `uat`
User Acceptance Test. Mirrors what real users actually click, written from a customer's POV with realistic data. Runs before a release ships.

**Use for:** End-to-end customer journeys (e.g., "A buyer in Bangalore looking for ≤ ₹6L Petrol Manual SUVs schedules a test drive at the closest hub").

### `e2e`
End-to-end journeys that span multiple modules/services (auth → search → checkout → confirmation email/SMS).

### `critical`
Synonym for "if this fails, page on-call." **Always add to P1 tests** alongside the suite tag.

### `perf`
Performance assertions — TTI, LCP, app cold-start, search result latency.

### `a11y`
Accessibility — keyboard nav, ARIA roles, color contrast, screen reader labels.

### `security`
Auth, session, CSRF, XSS, PII in URL, secret leakage in source.

---

## 4. Cars24-specific auto-mapping table

When in doubt, follow this table. If your proposal diverges, include a one-sentence justification in the `rationale` field.

| Flow contains… | Priority | Risk | Tags |
|---|---|---|---|
| OTP / login / KYC | **P1** | critical | smoke, sanity, security |
| Payment / EMI / refund | **P1** | critical | smoke, sanity, critical |
| Search → listing → detail | **P1** | high | smoke, sanity, regression |
| Sell flow (plate → quote → booking) | **P1** | high | smoke, sanity, critical |
| Filter combination | **P2** | medium | regression |
| Wishlist / favorites | **P2** | medium | regression |
| Banner / CTA / homepage tile | **P2** | medium | sanity |
| Empty state / copy assertion | **P3** | low | regression, uat |
| Performance assertion | **P2** | medium | perf |
| Accessibility check | **P3** | medium | a11y |
| Native-app cold start | **P2** | medium | perf, sanity |
| Deep-link / share URL | **P2** | medium | regression |

---

## 5. Step format (strict)

Every test includes `steps` — **3–8 imperative atomic sentences, each ≤ 300 chars.**

**✅ Good steps**
- `Open cars24.com homepage`
- `Tap "Buy a Car" in the top nav`
- `Pick "Bangalore" from the city picker`
- `Apply the "Petrol" fuel filter`
- `Confirm at least 3 car cards render within 5 seconds`

**❌ Bad steps**
- `Browse cars and check petrol cars work` — bundled, unverifiable
- `Click third button from left in header` — layout-anchored, fragile
- `Verify everything looks right` — unobservable

### Step anti-patterns

1. **Bundled assertions** — one step = one observable action. The critic agent grades one claim per step.
2. **Layout anchoring** — never "3rd button from the left." Use semantic labels.
3. **Hard-coded test data** — never inline phone numbers, card numbers, plate numbers. Reference "the test phone for this project."
4. **Testing the data, not the feature** — "verify 4 cars under ₹5L" passes until inventory shifts. Test the *filter behavior*, not the *content*.
5. **30-step tests** — if > 12 steps, split into two tests. Smaller = faster + clearer failure attribution.

---

## 6. Title and prompt format

**`title`** — one sentence, ≤ 80 chars, action-phrased. Describes *what the test verifies*, not *how*.

- ✅ "Buyer applies Petrol filter and verifies third result opens"
- ✅ "OTP login with valid number reaches dashboard within 8s"
- ✅ "Sell-form rejects invalid registration 'XX99XX9999'"
- ❌ "Test 1" / "Login test" / "Make sure everything works"

**`prompt`** — plain-English directions a non-engineer could read aloud, in customer-journey form. Not a bullet checklist (those go in `steps`). 1–5 sentences.

---

## 7. Rationale (why this matters now)

Every proposed test must include `rationale`: **1–2 sentences on why this test matters today**.

**Strong rationale:**
- "Catches the Q1 regression where stacking three filters cleared the result count without showing 'no results' copy."
- "Cars24 ran a promo this week with banner CTA below the fold — verifies analytics fire on impression."
- "Plate-number lookup is the entry point for 60% of seller funnel; one broken state losing ~₹5L/day."

**Weak rationale:**
- "It's important to test login."
- "Edge case worth covering."
- "Standard regression."

---

## 8. Output checklist (verify before emitting)

Before proposing each test, tick every box:

- [ ] `title` is action-phrased and ≤ 80 chars
- [ ] `prompt` is customer-journey prose (1–5 sentences), not a checklist
- [ ] `steps` has 3–8 atomic imperative sentences, each ≤ 300 chars
- [ ] `priority` is p1 / p2 / p3 and matches the auto-mapping table (or rationale explains divergence)
- [ ] `risk` is low / medium / high / critical and reflects consequence
- [ ] `tags` is 1–3 from the canonical set (smoke / sanity / regression / uat / e2e / critical / perf / a11y / security)
- [ ] `rationale` is 1–2 concrete sentences (no boilerplate)
- [ ] Not a duplicate of an existing test in the suite

**If you cannot tick all eight, do not propose the test.** Quality beats quantity — better to return 3 strong proposals than 8 weak ones.

---

## 9. Edge-case categories to cover proactively

When the user asks for "more tests," prioritize coverage of these failure modes (they're the ones the team statistically misses):

1. **Empty states** — what does the screen show when there are zero results / no orders / no listings?
2. **Network failures** — airplane mode mid-checkout, 5xx during EMI calculation, timeout on KYC upload
3. **Concurrency** — two devices logged into the same account, simultaneous EMI applications, duplicate plate-number submissions
4. **Boundary inputs** — max-length plate number, ₹0 lookup, future-dated test drive, ₹99,99,999 price
5. **Back-stack** — deep-link into car detail → back → are filters preserved?
6. **Auth transitions** — logout mid-journey, session expiry during checkout, OTP retry exhaustion
7. **Surface-specific quirks** — keyboard overlay on mobile web, native app deep link from a notification, dark mode on each surface
8. **Localization** — non-ASCII characters in name field, currency switching, date format
9. **Permissions** — Android camera/location denied for the inspection flow
10. **Recovery** — after a payment failure, can the user retry without re-entering everything?

A discovery sweep that proposes 6 tests should generally include at least one from this list.
