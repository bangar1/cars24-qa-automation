# Test Authoring Guide — QA24

> **Audience:** QA engineers, PMs, and devs writing tests in QA24's prompt-to-test interface, plus anyone reviewing AI-discovered tests before accepting them.
>
> **Goal:** A pragmatic, opinionated playbook for *what* to test, *how* to write the test, and *which test goes first* — especially for `Cars24`, `Team-BHP`, and `Cars-Info` style products.

---

## 1. The anatomy of a good test

QA24 tests have **three layers**. The more layers you provide, the more deterministic the run.

| Layer | Field | Example | Required? |
|---|---|---|---|
| **Intent** | `title` | "Buyer applies Petrol filter on used cars listing" | Yes |
| **Free-form prompt** | `prompt` | "Open cars24.com, navigate to used cars, apply 'Fuel: Petrol' filter, verify at least one result is shown." | Yes |
| **Atomic steps** | `steps[]` | `["Open cars24.com", "Click 'Used Cars'", "Toggle 'Petrol' filter", "Assert ≥ 1 result card visible"]` | Strongly recommended for P0/P1 |

**Rule of thumb:** if the test would gate a release, write the atomic steps. The executor agent is allowed creative latitude on free-form prompts; atomic steps remove ambiguity.

### Step style (Gherkin-flavored, not strict)

Each step is **one imperative sentence**, ≤ 300 chars. We don't enforce Given/When/Then, but the spirit is the same.

✅ Good — atomic, observable, one action per step
```
- Open cars24.com on the homepage
- Tap the "Buy a Car" CTA in the top nav
- Pick "Bangalore" from the city picker
- Apply the "Petrol" fuel filter
- Verify at least 3 car cards render within 5 seconds
```

❌ Bad — bundled, ambiguous, unverifiable
```
- Browse cars on the site and check petrol cars are available
```

The executor will fight bundled steps. The critic agent will downgrade their result to `unverified_pass`. Atomic wins.

---

## 2. Priority matrix

Use these levels exactly as defined — they map to `priority` in the `TestCreate` schema and drive scheduling, alerting, and Linear ticket urgency.

### P0 — Revenue-critical / release blockers

If this breaks in production, **lost revenue measured in minutes**. Must pass on every PR. Failure auto-creates a `P0` Linear ticket.

| Cars24 examples | Team-BHP examples | CarInfo examples |
|---|---|---|
| Browse → Listing → Detail → "Buy with EMI" flow | Forum login + reply submission | License plate lookup returns owner state |
| Sell-your-car valuation form submission | New-thread creation in active subforum | RTO challan lookup with valid number |
| Login (mobile OTP + email) | Subscribed-threads notification badge | Insurance expiry query |
| Checkout: KYC upload step | Buy/Sell classifieds posting | Vehicle history report PDF download |
| EMI calculator final-payment screen | | |

P0 tests **always** include atomic steps. P0 tests **always** run on at least two surfaces (desktop web + mobile web *or* native app).

### P1 — Important, but degradation-tolerant

Breaks for a few hours = customers grumble, but the company doesn't lose tomorrow's quarter. Runs on the smoke suite for each release.

- Filter combinations (price range × fuel × transmission)
- Wishlist / favorites persistence across sessions
- Search autocomplete returning relevant make/model suggestions
- "Compare cars" side-by-side rendering
- Banner CTAs on the homepage
- Forum thread pagination (Team-BHP)
- Recently-viewed vehicles row (CarInfo)

### P2 — Nice-to-have / regression net

Edge cases, accessibility, exotic device combos. Failure doesn't gate a release but is logged for the next sprint.

- Empty-state copy when filters return zero results
- Localized currency formatting (₹ on .in domains, AED for cars24.ae)
- Right-to-left layout sanity (if expanding to MENA)
- Keyboard navigation through the listing grid
- Dark-mode CSS regressions

---

## 3. High-priority flows by product

The discovery agent already knows the Cars24/Team-BHP/CarInfo product surfaces. These are the flows you should **always cover manually** before relying on the agent to fill gaps:

### Cars24

1. **Home → Buy → City picker → Listing → Detail → Schedule test drive**
   The 80% revenue path. Test on desktop web, mobile web, *and* the Android app. P0.

2. **Sell → Valuation form → Inspection booking**
   The other revenue arm. Watch for: city detection, model autocomplete, OTP step. P0.

3. **Login flows**: phone OTP, email/password, social. Each is P0. Wrong-OTP and rate-limit cases are P1.

4. **EMI calculator → loan eligibility → KYC upload**
   Many integration points; flaky territory. P0 happy path, P1 on partial inputs.

5. **Filter combinations**: Petrol+Manual, Diesel+Automatic, ≤5L+Petrol+SUV. P1 each.

6. **Wishlist persistence**: add → logout → login → still there. P1.

### Team-BHP

1. **Forum login + post a reply** → P0 (highest user-action volume).
2. **Search across forum + classifieds combined** → P1.
3. **Photo attachment in a new thread** → P1 (notorious for flakiness on image hosts).
4. **Subscribed threads → notification → unread → mark-read** → P1.

### CarInfo

1. **License plate lookup** (any state) → P0.
2. **Challan lookup with rate-limited backend** → P1 (test the 429 path explicitly).
3. **Insurance expiry / PUC expiry alerts** → P1.
4. **Login + saved vehicle list** → P1.

---

## 4. Tags — pick ≤ 3

Tags scope a run via the `tags` filter on the run picker. Stick to the canonical set:

| Tag | Use it for |
|---|---|
| `smoke` | Runs on every PR. Must finish in < 5 min total. |
| `sanity` | Post-deploy sanity checks. Few minutes per surface. |
| `regression` | Full nightly. Don't put P0s here only — they belong in `smoke` too. |
| `e2e` | End-to-end journeys spanning multiple modules. |
| `critical` | Synonym for "if this fails, page on-call." Add to all P0s. |
| `a11y` | Accessibility-focused checks. |
| `perf` | Performance assertions (TTI, LCP, app cold-start). |
| `security` | Auth, session, CSRF, XSS. |

**Don't invent new tags.** The schema validates them.

---

## 5. Risk levels

`risk` is a *consequence-of-failure* signal, separate from priority.

- `critical` — payment, KYC, auth. A bug here is reportable to RBI / SEBI.
- `high` — pricing display, inventory accuracy, search relevance.
- `medium` — UX regressions visible to the user but not blocking purchase.
- `low` — copy, layout polish, internal admin screens.

The narrative agent uses risk to set the *tone* of the auto-generated Linear ticket. A `critical` failure gets escalation language; a `low` one gets a polite log.

---

## 6. Test naming conventions

Title = one descriptive sentence; the agent and the report read it verbatim.

✅ Good
- "Buyer applies Petrol filter and verifies third result opens"
- "OTP login with valid number reaches dashboard within 8s"
- "Sell-form rejects invalid registration number 'XX99XX9999'"

❌ Bad
- "Test 1" / "Login test" — gives the executor zero context
- "Make sure everything works" — unverifiable
- "Login (Should fail with wrong OTP and show error and not crash and stay on the same screen and...)" — that's the prompt, not the title

---

## 7. Anti-patterns

### Don't write *what to click* unless it's a stable selector

```
❌ "Click the third button from the left in the header"
✅ "Open the user menu and pick 'My Bookings'"
```

The executor reads the page semantically. Anchoring to layout will break the test the next time a designer moves a thing.

### Don't bundle assertions

```
❌ "Apply the petrol filter and check results and verify count and check first card"
✅ Multiple atomic steps, each with one assertion.
```

The critic can only audit one claim per step.

### Don't hard-code data

```
❌ "Enter phone 9876543210"
✅ "Enter the test phone number for this project" — set it once in project settings.
```

### Don't test the test data

```
❌ "Verify the homepage shows 4 cars under ₹5L"
```
The agent will pass this until inventory shifts, then fail forever. Test *the filter*, not *the data*.

### Don't write 30-step tests

If your test has > 12 steps, it's two tests. Split it. Smaller tests = faster runs + clearer failure attribution.

---

## 8. Working with the Discovery agent

The discovery agent reads project context (description, journeys, target devices, existing tests) and proposes tests you didn't write. Review its output with this checklist:

1. **Is it duplicating an existing test?** Reject. The agent does check, but isn't perfect.
2. **Is the assertion verifiable from the screen?** If not, edit the prompt to make it observable, or reject.
3. **Is the risk classification right?** The agent leans cautious; downgrade if appropriate.
4. **Does it have atomic steps?** If it didn't generate them and the test is P0/P1, add them before accepting.
5. **Is the tag set canonical?** It usually is, but check.

You can flag the proposal as `mark_outdated` to retire a stale existing test the agent thinks should be replaced — that's a feature, use it.

---

## 9. Reading agent output

Every test run produces four artifacts:

1. **Pass / fail status + per-step screenshots** — executor agent.
2. **Critic grade** (`verified_pass`, `unverified_pass`, `verified_fail`, `verified_error`) — second-opinion LLM. If you see `unverified_pass`, **don't trust the green check**. The executor claimed success but the evidence doesn't prove it.
3. **Failure narrative** — 2-4 sentences, PM-readable, on failures only. This is what lands in the Linear ticket.
4. **Run GIF** (web only, native pending) — the failure replay.

**The `unverified_pass` signal is uniquely valuable.** Triage these as if they were failures. The model confidently lied about the result; the critic caught it.

---

## 10. One-page cheat sheet

```
TITLE        one sentence, descriptive, ≤ 80 chars
PROMPT       what a real customer would do, ≤ 2000 chars
STEPS        one imperative sentence each, ≤ 300 chars, ≤ 12 steps
PRIORITY     P0 release-blocker · P1 important · P2 nice-to-have
RISK         critical | high | medium | low — consequence of failure
TAGS         ≤ 3 from the canonical set (smoke/sanity/regression/e2e/critical/a11y/perf/security)
SURFACE      web · mobile_web · android_native · ios — match the product
```

If you only remember one thing: **atomic steps + verifiable assertions**. Everything else is polish.
