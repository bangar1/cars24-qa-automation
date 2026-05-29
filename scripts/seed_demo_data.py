"""Seed the database with realistic demo data — 3 projects.

Run:    uv run python scripts/seed_demo_data.py
Reset:  uv run python scripts/seed_demo_data.py --reset

Creates a primary "Cars24 buyer flow" project plus two sister/competitor
projects:

  • Cars24 buyer flow      — primary, mock-cars24
  • Team-BHP               — competitor forum + reviews, mock-team-bhp
  • CarInfo                — Cars24 sister: RTO + insurance super-app,
                             mock-carinfo (VehicleInfo features folded in)

Spreads ~25 historical runs across all projects with realistic pass/fail mix.
Failed test_runs get critic grades, PM-readable failure narratives, and mock
Linear ticket keys so the dashboards look populated.
"""

from __future__ import annotations

import argparse
import itertools
import json
import random
import re
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app import db  # noqa: E402


# Project definitions ───────────────────────────────────────────────────
# Web projects double as both "Web" and "Mobile Web" surfaces — the same site,
# different device profile. Native-app surfaces live on the *_android projects.
PROJECTS = [
    {
        "id": "proj_df13be37e456",
        "name": "Cars24",
        "description": (
            "Cars24's full marketplace surface: buy, sell, used-car loans, challan "
            "check, car history, insurance, login, wishlist, city switching, and "
            "search. Backed by the local mock-cars24 app."
        ),
        "build_url": "https://www.cars24.com/",
        "target_type": "web",
        "android_package": None,
        "journeys": [
            "Buyer searches for a make/model in their city and opens a listing",
            "Buyer applies fuel + transmission filters and compares listings",
            "Seller enters their plate number and gets an instant price quote",
            "Owner calculates an EMI for a used-car loan",
            "Driver checks pending challans by vehicle number",
            "Buyer runs a car-history check before purchase",
            "Owner compares insurance quotes",
            "User signs in with phone + OTP",
        ],
        "n_runs": 14,
    },
    {
        "id": "proj_32795dcbafc6",
        "name": "Cars24 (Android)",
        "description": (
            "Native Cars24 Seller app on Android (Pixel 7, API 34). Same buyer / "
            "seller flows as the web project, exercised through Appium + "
            "UiAutomator2 against the production APK on the Play Store image."
        ),
        "build_url": "appium://com.cars24.seller",
        "target_type": "android_native",
        "android_package": "com.cars24.seller",
        "journeys": [
            "Seller launches the app, enters their plate number, gets an instant quote",
            "Seller browses car brand cards on the home screen",
            "User signs in with phone + OTP",
        ],
        "n_runs": 6,
    },
    {
        "id": "proj_team_bhp",
        "name": "Team-BHP",
        "description": (
            "India's largest car enthusiast forum and reviews site. Competitive "
            "monitoring — we test core flows (reviews, classifieds, ownership "
            "reports) to benchmark UX expectations against ours."
        ),
        "build_url": "https://www.team-bhp.com/",
        "target_type": "web",
        "android_package": None,
        "journeys": [
            "Reader browses Official Reviews by manufacturer",
            "Reader opens an Ownership Report thread and scrolls",
            "Buyer browses Classifieds and filters by city",
            "User searches the forum for a specific model",
            "Visitor signs up for a forum account",
        ],
        "n_runs": 5,
    },
    {
        "id": "proj_team_bhp_android",
        "name": "Team-BHP (Android)",
        "description": (
            "Native Team-BHP Android app — forum reader, reviews, classifieds. "
            "Tested via Appium + UiAutomator2 against the Play Store APK."
        ),
        "build_url": "appium://com.teambhp.app",
        "target_type": "android_native",
        "android_package": "com.teambhp.app",
        "journeys": [
            "Reader browses Official Reviews from the home tab",
            "User searches the forum for a model",
            "Buyer opens Classifieds and filters by city",
        ],
        "n_runs": 4,
    },
    {
        "id": "proj_carinfo",
        "name": "CarInfo",
        "description": (
            "Cars24's sister vehicle-info super-app — RTO services, FASTag, "
            "challan, RC details, PUC, insurance lookups + insurance-quote "
            "comparison. (VehicleInfo features have been folded in here.)"
        ),
        "build_url": "https://carinfo.app/",
        "target_type": "web",
        "android_package": None,
        "journeys": [
            "User looks up vehicle details by RC number",
            "User checks pending challans",
            "User views FASTag balance / recharges",
            "User checks PUC (pollution) status",
            "User views active insurance status for a vehicle",
            "User compares insurance quotes from multiple insurers",
        ],
        "n_runs": 6,
    },
    {
        "id": "proj_f2fb1971f335",
        "name": "CarInfo (Android)",
        "description": (
            "Native CarInfo Android app (com.cuvora.carinfo) — RC lookup, "
            "challan, FASTag, PUC, insurance. Tested via Appium + UiAutomator2."
        ),
        "build_url": "appium://com.cuvora.carinfo",
        "target_type": "android_native",
        "android_package": "com.cuvora.carinfo",
        "journeys": [
            "User opens the app and looks up an RC number",
            "User checks pending challans for a plate",
            "User views FASTag balance",
        ],
        "n_runs": 5,
    },
]

# Projects we used to seed but have since consolidated. We delete these.
DEPRECATED_PROJECT_IDS = ["proj_vehicleinfo", "proj_other_cars24"]
DEVICES = ["desktop_chrome", "mobile_chrome"]
ANDROID_DEVICES = ["pixel_7_api34"]


# Tests per project ─────────────────────────────────────────────────────
CARS24_TESTS: list[dict] = [
    # Buy / search / filter / wishlist
    {"title": "Search for Maruti Swift in Bangalore",
     "prompt": "Switch the city to Bangalore. Open the Buy used car page, type 'Maruti Swift' in the search bar and submit. Confirm at least one Maruti Swift listing appears with a price.",
     "source": "manual", "tags": ["smoke", "p0"], "priority": "p1"},
    {"title": "Apply Petrol filter on listings page",
     "prompt": "Open the Buy used car page and tap the Petrol fuel filter. Confirm only Petrol cars are visible in the results.",
     "source": "manual", "tags": ["smoke", "regression"], "priority": "p2"},
    {"title": "Open first listing and verify CDP",
     "prompt": "Open the Buy used car page, tap the first listing. Confirm the car detail page shows price, year, km, fuel, transmission and owner count.",
     "source": "manual", "tags": ["smoke"], "priority": "p1"},
    {"title": "Wishlist a listing without login prompts login modal",
     "prompt": "On the Buy page (logged out), tap the heart icon on the first listing. Confirm the login modal appears.",
     "source": "discovered", "risk": "high", "rationale": "Authentication gate on a primary CTA",
     "tags": ["regression"], "priority": "p2"},
    {"title": "Switch city changes listing set",
     "prompt": "Change the city from Bangalore to Hyderabad. Confirm the listings on the Buy page update to show Hyderabad cars only.",
     "source": "discovered", "risk": "medium", "rationale": "City state drives content - regression-prone",
     "tags": ["regression"], "priority": "p2"},
    {"title": "Search with no results shows recovery actions",
     "prompt": "On the Buy page, search for 'Lamborghini'. Confirm the empty-state message is shown and a clear-filters action is visible.",
     "source": "discovered", "risk": "medium", "rationale": "Edge case: no results",
     "tags": ["sanity"], "priority": "p3"},
    # Sell
    {"title": "Plate number on Sell page returns instant price",
     "prompt": "Open the Sell car page. Enter the plate number DL01AB1234. Click Get instant car price. Confirm a price range card appears with a non-zero range.",
     "source": "manual", "tags": ["smoke", "critical"], "priority": "p1"},
    {"title": "Brand card on Sell page returns instant price",
     "prompt": "Open the Sell car page. Click the Maruti Suzuki brand card without entering a plate. Confirm a price range card appears.",
     "source": "discovered", "risk": "medium", "rationale": "Alternative entry path",
     "tags": ["sanity"], "priority": "p2"},
    {"title": "Sell flow blocks home-inspection booking until login",
     "prompt": "On the Sell page, get a price quote, then click Schedule free home inspection while logged out. Confirm the login modal appears.",
     "source": "discovered", "risk": "high", "rationale": "Login-gated conversion",
     "tags": ["regression"], "priority": "p2"},
    # Loans
    {"title": "Loan EMI calculator updates live with tenure change",
     "prompt": "Open the Loans page. Note the EMI for the default amount. Change tenure to 60 months. Confirm EMI updates and is lower than the 36-month value.",
     "source": "discovered", "risk": "medium", "rationale": "Reactive form behavior",
     "tags": ["sanity"], "priority": "p2"},
    {"title": "Loan EMI for ₹5L at 36 months is roughly ₹16K",
     "prompt": "Open the Loans page. Set loan amount to 500000 and tenure to 36 months. Confirm the EMI shown is between ₹15,000 and ₹17,000 per month.",
     "source": "manual", "tags": ["regression"], "priority": "p3"},
    # Challan
    {"title": "Challan lookup for known plate returns entries",
     "prompt": "Open the Challan page. Enter KA01MN5678 and click Check challan. Confirm at least 2 challan entries are shown with pending or paid status.",
     "source": "manual", "tags": ["smoke"], "priority": "p2"},
    {"title": "Challan total pending amount is computed",
     "prompt": "Open the Challan page. Enter DL03AB1234 and submit. Confirm the page shows a Pending amount that matches the sum of pending challans.",
     "source": "discovered", "risk": "medium", "rationale": "Aggregation correctness",
     "tags": ["regression"], "priority": "p3"},
    # Car check
    {"title": "Car check returns clean report for known plate",
     "prompt": "Open Car check. Enter DL03AB1234 and submit. Confirm the report shows owner, KM driven, fuel and a clean-history verdict.",
     "source": "manual", "tags": ["smoke"], "priority": "p2"},
    {"title": "Car check for unknown plate shows not-found message",
     "prompt": "Open Car check. Enter ZZ99ZZ9999. Confirm a not-found message is shown rather than a broken state.",
     "source": "discovered", "risk": "medium", "rationale": "Negative path",
     "tags": ["sanity"], "priority": "p3"},
    # Insurance
    {"title": "Insurance quotes show 3 insurers with non-zero premium",
     "prompt": "Open Insurance. Select model 'Maruti Swift' and year 2021. Click Get quotes. Confirm 3 insurer rows appear, each showing a non-zero ₹/yr amount.",
     "source": "manual", "tags": ["smoke", "regression"], "priority": "p2"},
    # Login
    {"title": "Login with phone + OTP 000000 succeeds",
     "prompt": "Open the Login modal. Enter phone 9999999999. Click Get OTP. Enter 000000. Confirm you are signed in.",
     "source": "manual", "tags": ["smoke", "critical", "p0"], "priority": "p1"},
    {"title": "Invalid OTP shows error and blocks sign-in",
     "prompt": "Open Login. Enter phone 9999999999, request OTP, then enter 123456. Confirm a validation error is shown and the user is NOT signed in.",
     "source": "discovered", "risk": "high", "rationale": "Negative auth path",
     "tags": ["regression"], "priority": "p2"},
]

TEAMBHP_TESTS: list[dict] = [
    {"title": "Browse Official Reviews and open a Maruti review",
     "prompt": "On the Team-BHP site, navigate to Reviews. Find a Mahindra or Honda review and open it. Confirm the page shows the review title, vehicle, member name, and the review body.",
     "source": "manual", "tags": ["smoke"], "priority": "p2"},
    {"title": "Search forum for 'Mahindra Thar' returns results",
     "prompt": "Use the Team-BHP forum search field (top of the page) for 'Mahindra Thar'. Confirm at least 1 result appears with a title and source category.",
     "source": "manual", "tags": ["smoke", "regression"], "priority": "p1"},
    {"title": "Open an Ownership Report and verify content loads",
     "prompt": "On Team-BHP, navigate to Ownership Reports. Open any report. Confirm the body text is visible and the post metadata (author, vehicle, duration) is rendered.",
     "source": "discovered", "risk": "medium", "rationale": "Long-page rendering",
     "tags": ["sanity"], "priority": "p2"},
    {"title": "Classifieds list shows price for each card",
     "prompt": "Open the Classifieds section. Confirm every classified listing card shows a price column or price field.",
     "source": "discovered", "risk": "medium", "rationale": "Catches the planted price-missing bug",
     "tags": ["regression"], "priority": "p2"},
    {"title": "Signup form validates required fields",
     "prompt": "Open Signup. Submit the form with all fields blank. Confirm validation errors are shown and the user is NOT created.",
     "source": "discovered", "risk": "high", "rationale": "Catches the planted validation-off bug",
     "tags": ["regression", "security"], "priority": "p1"},
]

CARINFO_TESTS: list[dict] = [
    # Original CarInfo tests
    {"title": "RC lookup by registration number returns details",
     "prompt": "Open the RC lookup page on CarInfo. Enter DL01AB1234 and submit. Confirm a result card appears with owner name, make, model, year, and RTO.",
     "source": "manual", "tags": ["smoke", "p0"], "priority": "p1"},
    {"title": "Challan check returns at least 2 entries for known plate",
     "prompt": "Open the Challan page on CarInfo. Enter KA05CD5678 and submit. Confirm at least 2 challan rows appear with date, amount, and status.",
     "source": "manual", "tags": ["smoke"], "priority": "p2"},
    {"title": "FASTag balance + recharge form load for valid vehicle",
     "prompt": "Open the FASTag page on CarInfo. Enter MH12EF9012. Confirm the balance card shows a ₹ amount and recharge chips (200/500/1000/2000) are tappable.",
     "source": "discovered", "risk": "medium", "rationale": "Cross-service nav",
     "tags": ["sanity"], "priority": "p2"},
    {"title": "PUC check shows expiry date and renewal CTA",
     "prompt": "Open the PUC page on CarInfo. Enter DL01AB1234. Confirm the validity date is shown and a Renew CTA is visible.",
     "source": "discovered", "risk": "medium", "rationale": "Form complexity + status display",
     "tags": ["regression"], "priority": "p3"},
    # VehicleInfo features merged in
    {"title": "Insurance status shows policy details for active vehicle",
     "prompt": "Open the Insurance status page on CarInfo. Enter KA05CD5678. Confirm the active policy card shows insurer, policy number, expiry date, premium, IDV, and NCB.",
     "source": "manual", "tags": ["smoke", "p0"], "priority": "p1"},
    {"title": "Insurance quote comparison shows 4 insurers",
     "prompt": "Open the Insurance Quotes page on CarInfo. Enter MH12EF9012. Confirm quote cards appear for at least 4 insurers (HDFC ERGO, ICICI Lombard, Bajaj Allianz, TATA AIG), each with a premium amount.",
     "source": "manual", "tags": ["smoke"], "priority": "p2"},
    {"title": "Empty RC number on insurance form shows validation",
     "prompt": "On the Insurance Status page, submit the lookup form with an empty input. Confirm a clear validation error appears and no policy is shown.",
     "source": "discovered", "risk": "medium", "rationale": "Negative path",
     "tags": ["sanity"], "priority": "p3"},
]

CARS24_ANDROID_TESTS: list[dict] = [
    {"title": "Cars24 launches and shows the home screen",
     "prompt": "Launch the Cars24 Seller app. Confirm the home screen loads with the plate-number input and the Sell your car CTA.",
     "source": "manual", "tags": ["smoke", "critical", "p0"], "priority": "p1"},
    {"title": "Plate-number quote flow on native app",
     "prompt": "Open the Cars24 app. Tap the plate number input. Type DL01AB1234. Tap Get instant price. Confirm a price-range card is shown.",
     "source": "manual", "tags": ["smoke"], "priority": "p1"},
    {"title": "Brand-card quote flow on native app",
     "prompt": "Open the Cars24 app. Scroll to the brand cards. Tap the Maruti Suzuki card. Confirm the model picker opens.",
     "source": "manual", "tags": ["regression"], "priority": "p2"},
    {"title": "Login with phone + OTP 000000 succeeds on native app",
     "prompt": "From the Cars24 app login screen, enter 9999999999 and tap Get OTP. Enter 000000. Confirm sign-in.",
     "source": "manual", "tags": ["smoke", "critical"], "priority": "p1"},
    {"title": "Settings screen lists app version",
     "prompt": "Open the Cars24 app. Open the menu, tap Settings. Confirm an App version row is shown with a semver string.",
     "source": "discovered", "risk": "low", "rationale": "Smoke-check for menu nav",
     "tags": ["sanity"], "priority": "p3"},
]

TEAMBHP_ANDROID_TESTS: list[dict] = [
    {"title": "Team-BHP app launches and shows feed",
     "prompt": "Launch the Team-BHP Android app. Confirm the home feed loads with at least one thread card.",
     "source": "manual", "tags": ["smoke", "critical"], "priority": "p1"},
    {"title": "Open Official Reviews tab",
     "prompt": "From the home screen, tap Reviews. Confirm a list of vehicle reviews is shown with at least 3 cards.",
     "source": "manual", "tags": ["smoke"], "priority": "p2"},
    {"title": "Forum search returns results for a model",
     "prompt": "Tap the search icon. Type 'Mahindra Thar'. Confirm at least 1 result appears.",
     "source": "manual", "tags": ["regression"], "priority": "p2"},
    {"title": "Classifieds tab shows price column",
     "prompt": "Open the Classifieds tab. Confirm every visible card shows a price.",
     "source": "discovered", "risk": "medium", "rationale": "Catches missing-price bug",
     "tags": ["regression"], "priority": "p2"},
]

CARINFO_ANDROID_TESTS: list[dict] = [
    {"title": "CarInfo launches and shows the RC lookup input",
     "prompt": "Launch the CarInfo app. Confirm the RC number input is visible on the home screen.",
     "source": "manual", "tags": ["smoke", "critical", "p0"], "priority": "p1"},
    {"title": "RC lookup for DL01AB1234 returns owner details",
     "prompt": "On the home screen, type DL01AB1234 in the RC input. Tap Search. Confirm a result card shows owner name, make, model.",
     "source": "manual", "tags": ["smoke"], "priority": "p1"},
    {"title": "Challan tab opens and shows form",
     "prompt": "Tap the Challan tab. Confirm a plate-number input and Check button are shown.",
     "source": "manual", "tags": ["sanity"], "priority": "p2"},
    {"title": "FASTag tab shows recharge chips",
     "prompt": "Tap the FASTag tab. Confirm recharge amount chips (200/500/1000) are visible.",
     "source": "discovered", "risk": "low", "rationale": "Smoke for tab nav",
     "tags": ["regression"], "priority": "p3"},
]

PROJECT_TESTS = {
    "proj_df13be37e456":     CARS24_TESTS,
    "proj_32795dcbafc6":     CARS24_ANDROID_TESTS,
    "proj_team_bhp":         TEAMBHP_TESTS,
    "proj_team_bhp_android": TEAMBHP_ANDROID_TESTS,
    "proj_carinfo":          CARINFO_TESTS,
    "proj_f2fb1971f335":     CARINFO_ANDROID_TESTS,
}


# Automation Jobs — CodeVigil-style named suites ─────────────────────────
# Each entry pins a job to a project + surface + kind + test selection. The
# `test_select` rule decides which of the project's tests belong to this job:
#   * "smoke"      → tests whose tags include 'smoke' (or are p1/critical)
#   * "regression" → all tests in the project
#   * a callable that takes the test dict and returns bool
JOBS: list[dict] = [
    # Cars24 Web
    {
        "id": "job_cars24_web_smoke",
        "project_id": "proj_df13be37e456",
        "name": "Cars24 Web — Smoke Test Suite",
        "description": "Critical-path smoke run across buy / sell / login on the Cars24 marketplace. Triggered on every deploy to staging.",
        "kind": "smoke",
        "surface": "web",
        "schedule_cron": "0 */4 * * *",
        "schedule_human": "Every 4 hours",
        "devices": ["desktop_chrome"],
        "test_select": "smoke",
        "n_runs": 8,
    },
    {
        "id": "job_cars24_web_regression",
        "project_id": "proj_df13be37e456",
        "name": "Cars24 Web — Regression Test Suite",
        "description": "Full regression sweep of every marketplace surface — buy, sell, loans, challan, car-check, insurance, login.",
        "kind": "regression",
        "surface": "web",
        "schedule_cron": "0 2 * * *",
        "schedule_human": "Nightly at 02:00 IST",
        "devices": ["desktop_chrome"],
        "test_select": "regression",
        "n_runs": 7,
    },
    # Cars24 Mobile Web
    {
        "id": "job_cars24_mobile_web_smoke",
        "project_id": "proj_df13be37e456",
        "name": "Cars24 Mobile Web — Smoke Test Suite",
        "description": "Same Cars24 site rendered in mobile Chrome (Pixel viewport). Critical buyer flows only.",
        "kind": "smoke",
        "surface": "mobile_web",
        "schedule_cron": "0 */6 * * *",
        "schedule_human": "Every 6 hours",
        "devices": ["mobile_chrome"],
        "test_select": "smoke",
        "n_runs": 6,
    },
    {
        "id": "job_cars24_mobile_web_regression",
        "project_id": "proj_df13be37e456",
        "name": "Cars24 Mobile Web — Regression Test Suite",
        "description": "Full Cars24 marketplace regression on mobile Chrome — catches responsive-layout breakage.",
        "kind": "regression",
        "surface": "mobile_web",
        "schedule_cron": "30 3 * * *",
        "schedule_human": "Nightly at 03:30 IST",
        "devices": ["mobile_chrome"],
        "test_select": "regression",
        "n_runs": 5,
    },
    # Cars24 Android App
    {
        "id": "job_cars24_android_smoke",
        "project_id": "proj_32795dcbafc6",
        "name": "Cars24 Mobile App — Smoke Test Suite",
        "description": "Native Cars24 Seller app smoke — launch, plate-quote, login. Runs on the Pixel 7 emulator via Appium.",
        "kind": "smoke",
        "surface": "android_native",
        "schedule_cron": "0 */8 * * *",
        "schedule_human": "Every 8 hours",
        "devices": ["pixel_7_api34"],
        "test_select": "smoke",
        "n_runs": 7,
    },
    {
        "id": "job_cars24_android_regression",
        "project_id": "proj_32795dcbafc6",
        "name": "Cars24 Mobile App — Regression Test Suite",
        "description": "Full regression of the native Cars24 Seller app — every seller-side surface exercised.",
        "kind": "regression",
        "surface": "android_native",
        "schedule_cron": "0 4 * * *",
        "schedule_human": "Nightly at 04:00 IST",
        "devices": ["pixel_7_api34"],
        "test_select": "regression",
        "n_runs": 5,
    },
    # Team-BHP Mobile App
    {
        "id": "job_teambhp_android_smoke",
        "project_id": "proj_team_bhp_android",
        "name": "Team-BHP Mobile App — Smoke Test Suite",
        "description": "Smoke run on the Team-BHP Android app — launch, reviews, classifieds.",
        "kind": "smoke",
        "surface": "android_native",
        "schedule_cron": "0 */12 * * *",
        "schedule_human": "Every 12 hours",
        "devices": ["pixel_7_api34"],
        "test_select": "smoke",
        "n_runs": 5,
    },
    {
        "id": "job_teambhp_android_regression",
        "project_id": "proj_team_bhp_android",
        "name": "Team-BHP Mobile App — Regression Test Suite",
        "description": "Full Team-BHP Android regression — every tab + classifieds.",
        "kind": "regression",
        "surface": "android_native",
        "schedule_cron": "0 5 * * *",
        "schedule_human": "Nightly at 05:00 IST",
        "devices": ["pixel_7_api34"],
        "test_select": "regression",
        "n_runs": 4,
    },
    # CarInfo Mobile App
    {
        "id": "job_carinfo_android_smoke",
        "project_id": "proj_f2fb1971f335",
        "name": "CarInfo Mobile App — Smoke Test Suite",
        "description": "Smoke run on the CarInfo Android app — RC lookup + tab nav.",
        "kind": "smoke",
        "surface": "android_native",
        "schedule_cron": "0 */6 * * *",
        "schedule_human": "Every 6 hours",
        "devices": ["pixel_7_api34"],
        "test_select": "smoke",
        "n_runs": 6,
    },
    {
        "id": "job_carinfo_android_regression",
        "project_id": "proj_f2fb1971f335",
        "name": "CarInfo Mobile App — Regression Test Suite",
        "description": "Full CarInfo Android regression — every service tab exercised.",
        "kind": "regression",
        "surface": "android_native",
        "schedule_cron": "0 6 * * *",
        "schedule_human": "Nightly at 06:00 IST",
        "devices": ["pixel_7_api34"],
        "test_select": "regression",
        "n_runs": 5,
    },
    # Competitor / sister-site web monitoring — single regression suite each
    {
        "id": "job_teambhp_web_regression",
        "project_id": "proj_team_bhp",
        "name": "Team-BHP Web — Regression Test Suite",
        "description": "Competitive monitoring: full Team-BHP forum / reviews / classifieds sweep.",
        "kind": "regression",
        "surface": "web",
        "schedule_cron": "0 7 * * *",
        "schedule_human": "Nightly at 07:00 IST",
        "devices": ["desktop_chrome"],
        "test_select": "regression",
        "n_runs": 5,
    },
    {
        "id": "job_carinfo_web_regression",
        "project_id": "proj_carinfo",
        "name": "CarInfo Web — Regression Test Suite",
        "description": "Sister-site CarInfo regression — RC, challan, FASTag, PUC, insurance.",
        "kind": "regression",
        "surface": "web",
        "schedule_cron": "0 8 * * *",
        "schedule_human": "Nightly at 08:00 IST",
        "devices": ["desktop_chrome"],
        "test_select": "regression",
        "n_runs": 6,
    },
]


def _select_tests_for_job(test_rows: list[dict], rule: str) -> list[dict]:
    """Pick the subset of a project's tests that belong to a job."""
    if rule == "smoke":
        return [
            t for t in test_rows
            if "smoke" in (t.get("tags") or [])
            or "critical" in (t.get("tags") or [])
            or "p0" in (t.get("tags") or [])
            or (t.get("priority") in ("p1",))
        ][:6] or test_rows[:3]
    if rule == "regression":
        return list(test_rows)
    if callable(rule):
        return [t for t in test_rows if rule(t)]
    return list(test_rows)


NARRATIVES = {
    "broken-filter": (
        "When tapping the Petrol fuel filter on the Buy page, the chip highlighted "
        "but the cars shown didn't change — diesel listings were still visible "
        "alongside petrol."
    ),
    "missing-price": (
        "The first listing on the results page showed 'N/A' instead of a rupee "
        "amount. A buyer scanning prices would skip this card entirely."
    ),
    "sell-no-price": (
        "After entering a valid plate number on the Sell page and clicking Get "
        "instant car price, the quote card returned ₹0 – ₹0 instead of a range."
    ),
    "loan-wrong-emi": (
        "The EMI shown on the Loans page is materially lower than expected for "
        "the selected amount and tenure."
    ),
    "challan-misses-one": (
        "Pulling up challans returned fewer entries than the vehicle actually "
        "has — the most recent challan is silently dropped."
    ),
    "insurance-zero-quote": (
        "All three insurance quotes returned ₹0/yr. A buyer comparing premiums "
        "has no way to make an informed choice."
    ),
    "thirdparty-slow": (
        "The page took longer than expected to load and the agent could not "
        "find the expected element within the allotted time."
    ),
    "thirdparty-changed": (
        "The element the test was meant to interact with was not present in the "
        "current page layout — the site may have updated its design."
    ),
    "generic-timeout": (
        "The agent navigated to the requested page but the expected content "
        "never loaded within the allotted time."
    ),
}

CRITIC_REASONS = {
    "verified_pass": "The agent navigated to the right page, performed the requested interaction, and the screenshots confirm the expected state.",
    "verified_fail": "The executor correctly identified that the expected behavior didn't occur — the evidence aligns with a real product issue.",
    "unverified_pass": "The agent reported success but the evidence shows the assertion was never actually checked.",
    "verified_error": "The agent encountered a technical issue (load timeout or selector failure) unrelated to the product behavior being tested.",
}


def _ts(dt: datetime) -> str:
    return dt.replace(tzinfo=timezone.utc).isoformat(timespec="seconds")


def reset_all_projects() -> None:
    for p in PROJECTS:
        with db.cursor() as cur:
            cur.execute("DELETE FROM tests WHERE project_id = ?", (p["id"],))
            cur.execute("DELETE FROM runs  WHERE project_id = ?", (p["id"],))
            cur.execute("DELETE FROM jobs  WHERE project_id = ?", (p["id"],))
    print(f"  ✓ Wiped tests + runs + jobs for {len(PROJECTS)} projects")
    # Drop projects we've since consolidated, along with everything attached.
    for dead_id in DEPRECATED_PROJECT_IDS:
        if db.get_project(dead_id):
            db.delete_project(dead_id)
            print(f"  ✓ Removed deprecated project {dead_id}")


def ensure_project(proj_spec: dict) -> dict:
    devices = ANDROID_DEVICES if proj_spec.get("target_type") == "android_native" else DEVICES
    existing = db.get_project(proj_spec["id"])
    if existing:
        db.update_project(
            proj_spec["id"],
            name=proj_spec["name"],
            description=proj_spec["description"],
            build_url=proj_spec["build_url"],
            journeys=proj_spec["journeys"],
            devices=devices,
            target_type=proj_spec.get("target_type", "web"),
            android_package=proj_spec.get("android_package"),
        )
        return db.get_project(proj_spec["id"])
    ts = db.now()
    with db.cursor() as cur:
        cur.execute(
            """INSERT INTO projects (id, name, description, build_url, journeys_json, devices_json,
                                      target_type, android_package, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (proj_spec["id"], proj_spec["name"], proj_spec["description"], proj_spec["build_url"],
             json.dumps(proj_spec["journeys"]), json.dumps(devices),
             proj_spec.get("target_type", "web"), proj_spec.get("android_package"), ts, ts),
        )
    return db.get_project(proj_spec["id"])


_SENT_SPLIT = re.compile(r"(?<=[.!?])\s+(?=[A-Z])")


def _infer_steps(prompt: str) -> list[str]:
    """Split a prose prompt into Gherkin-style atomic steps.

    Most of our prompts are already authored as 'Do X. Then Y. Confirm Z.'
    so naive sentence splitting yields a useful 3-5 step list. Truncates each
    step at 300 chars to match the backend validator.
    """
    parts = [p.strip().rstrip(".") for p in _SENT_SPLIT.split(prompt.strip()) if p.strip()]
    # Re-add a trailing period only if it looks like a full sentence we kept.
    parts = [p[:300] for p in parts if len(p) >= 4]
    return parts[:7]


def seed_tests(project_id: str, test_specs: list[dict]) -> list[dict]:
    created = []
    for t in test_specs:
        steps = t.get("steps") or _infer_steps(t["prompt"])
        row = db.create_test(
            project_id=project_id,
            title=t["title"],
            prompt=t["prompt"],
            source=t.get("source", "manual"),
            risk=t.get("risk"),
            rationale=t.get("rationale"),
            tags=t.get("tags", []),
            priority=t.get("priority"),
            steps=steps,
        )
        created.append(row)
    return created


# Realistic defect messages — multiple test_runs hit the SAME string so the
# Defects panel groups them like CodeVigil's "200 new" counter.
DEFECT_MESSAGES = {
    "broken-filter":       "AssertionError: Petrol filter result set contains diesel listings (expected 0)",
    "missing-price":       "AssertionError: listing price element returned 'N/A' (expected currency value)",
    "sell-no-price":       "AssertionError: instant price card shows ₹0 – ₹0 range (expected non-zero)",
    "loan-wrong-emi":      "AssertionError: EMI ₹14,200 outside expected band ₹15,000 – ₹17,000",
    "challan-misses-one":  "AssertionError: challan count 3 != expected 4 for plate DL03AB1234",
    "insurance-zero-quote":"AssertionError: insurer quote rows show ₹0/yr premium",
    "thirdparty-slow":     "TimeoutError: element did not appear within 30000ms",
    "thirdparty-changed":  "NoSuchElementError: selector '#main-cta' not found in current DOM",
    "generic-timeout":     "TimeoutError: page did not reach idle state within 45000ms",
}


def _seed_evidence(cur, tr_id: str, run_id: str, test: dict, started_dt: datetime,
                   total_dur_sec: int, status: str, error: str | None,
                   rng: random.Random) -> None:
    """Write per-step `evidence` rows for a single historical test_run.

    Without this, the run-detail page's Log trace / step list is empty for any
    seeded test_run — defeating the CodeVigil-depth point. We synthesise N rows
    where N = len(test.steps) (or 3 if steps missing), distributing the test
    duration across them and tagging the last row with the failure narrative
    when the run failed.
    """
    steps = test.get("steps") or _infer_steps(test["prompt"])
    if not steps:
        steps = ["Open the page", "Perform the test action", "Verify the result"]
    n = len(steps)
    step_dur = max(1, total_dur_sec // n)
    cursor_dt = started_dt
    for i, step_text in enumerate(steps, start=1):
        is_last = i == n
        # Make the LAST step the one that "fails" when the test failed —
        # mirrors how the agent typically gets to the verify step before
        # noticing things are wrong.
        fail_here = is_last and status in ("failed", "error")
        evaluation = "Verify expected outcome" if is_last else f"Step {i} of {n}"
        memory = f"completed step {i-1} of {n}" if i > 1 else "starting test"
        actions = [{"name": "step", "args": {"description": step_text}, "result": {"ok": not fail_here}}]
        if fail_here and error:
            actions.append({"name": "assertion_failed", "args": {"reason": error[:200]}, "result": {"ok": False}})
        cur.execute(
            """INSERT INTO evidence (test_run_id, step_num, url, title, screenshot_url,
                                     next_goal, evaluation, memory, actions_json, created_at)
               VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)""",
            (
                tr_id, i, None, None,
                step_text[:300],
                evaluation,
                memory,
                json.dumps(actions),
                _ts(cursor_dt),
            ),
        )
        cursor_dt += timedelta(seconds=step_dur)


def _pick_narrative_key(title: str, project_id: str) -> str:
    if project_id != "proj_df13be37e456":
        # Sister / competitor sites — third-party variance is the usual culprit
        return random.choice(["thirdparty-slow", "thirdparty-changed"])
    t = title.lower()
    if "petrol" in t or "filter" in t: return "broken-filter"
    if "price" in t and ("listing" in t or "cdp" in t): return "missing-price"
    if "sell" in t or ("plate" in t and "price" in t): return "sell-no-price"
    if "loan" in t or "emi" in t: return "loan-wrong-emi"
    if "challan" in t: return "challan-misses-one"
    if "insurance" in t: return "insurance-zero-quote"
    return "generic-timeout"


def seed_runs_for_job(rng: random.Random, project_id: str, job_id: str,
                      tests: list[dict], devices: list[str],
                      n_runs: int, ticket_counter, base_now: datetime,
                      flakiness: float = 0.15,
                      kind: str = "regression") -> tuple[int, int]:
    """Seed historical runs for a single automation job.

    Every generated run gets `job_id` set so the Past Executions page can
    group + filter by suite. Smoke jobs use a smaller subset (≤4 tests) and
    have a lower flakiness; regression jobs run the full suite.
    """
    test_runs_created = 0
    failures_created = 0
    if not tests:
        return 0, 0

    # Smoke jobs run the full smoke set every time. Regression jobs run a
    # broader subset (75-100% of tests) per execution.
    is_smoke = kind == "smoke"

    for _ in range(n_runs):
        days_ago = rng.uniform(0, 14)
        hour = rng.randint(8, 22)
        minute = rng.randint(0, 59)
        started_dt = (base_now - timedelta(days=days_ago)).replace(hour=hour, minute=minute, second=0)
        if started_dt > base_now:
            started_dt -= timedelta(days=1)

        if is_smoke:
            subset = list(tests)
        else:
            subset_n = max(min(3, len(tests)), int(len(tests) * rng.uniform(0.75, 1.0)))
            subset = rng.sample(tests, k=min(subset_n, len(tests)))
        total_tr = len(subset) * len(devices)

        bad_run = rng.random() < flakiness
        # Tightened pass-rate bounds so demo data always has visible defects to
        # surface in the CodeVigil-style Defects panel + grouped error counters.
        pass_rate = rng.uniform(0.40, 0.62) if bad_run else rng.uniform(0.72, 0.92)

        dur_sec = len(subset) * len(devices) * rng.randint(28, 65)
        finished_dt = started_dt + timedelta(seconds=dur_sec)

        rid = f"run_{uuid.uuid4().hex[:12]}"
        with db.cursor() as cur:
            cur.execute(
                """INSERT INTO runs (id, project_id, job_id, status, started_at, finished_at,
                                     devices_json, test_count, passed_count, failed_count)
                   VALUES (?, ?, ?, 'completed', ?, ?, ?, ?, 0, 0)""",
                (rid, project_id, job_id, _ts(started_dt), _ts(finished_dt),
                 json.dumps(devices), total_tr),
            )

        passed_count = 0
        failed_count = 0
        cursor_dt = started_dt
        for test in subset:
            for dev in devices:
                tr_id = f"tr_{uuid.uuid4().hex[:12]}"
                passed = rng.random() < pass_rate
                tr_dur = rng.randint(25, 110)
                tr_started = cursor_dt
                tr_finished = cursor_dt + timedelta(seconds=tr_dur)
                cursor_dt = tr_finished

                if passed:
                    status = "passed"
                    final_result = f"Verified: {test['title']}."
                    error = None
                    critic_grade = "verified_pass" if rng.random() < 0.95 else "unverified_pass"
                    critic_reason = CRITIC_REASONS[critic_grade]
                    narrative = None
                    linear_key = None
                    linear_url = None
                    passed_count += 1
                else:
                    failures_created += 1
                    failed_count += 1
                    narrative_key = _pick_narrative_key(test["title"], project_id)
                    narrative = NARRATIVES[narrative_key]
                    final_result = "Failure observed — see narrative."
                    # Use the GROUPED defect string for this narrative kind, so
                    # the Defects panel can show "N new" counters across runs.
                    error = DEFECT_MESSAGES.get(narrative_key)
                    if rng.random() < 0.9:
                        critic_grade = "verified_fail"
                        status = "failed"
                    else:
                        critic_grade = "verified_error"
                        status = "error"
                        if not error:
                            error = "selector_timeout: expected element did not appear within 30s"
                    critic_reason = CRITIC_REASONS[critic_grade]
                    n = next(ticket_counter)
                    linear_key = f"QA-{n}"
                    linear_url = f"https://linear.app/cars24-qa/issue/QA-{n}"

                with db.cursor() as cur:
                    cur.execute(
                        """INSERT INTO test_runs
                           (id, run_id, test_id, test_title, device, status,
                            final_result, error, gif_url,
                            linear_issue_key, linear_issue_url,
                            critic_grade, critic_reason, failure_narrative,
                            started_at, finished_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)""",
                        (tr_id, rid, test["id"], test["title"], dev, status,
                         final_result, error,
                         linear_key, linear_url,
                         critic_grade, critic_reason, narrative,
                         _ts(tr_started), _ts(tr_finished)),
                    )
                    # Per-step evidence rows — CodeVigil-depth: every test_run
                    # now has 3-7 evidence entries with step text + actions +
                    # the failure marker on the last step when the test failed.
                    _seed_evidence(
                        cur, tr_id, rid, test, tr_started, tr_dur,
                        status, error, rng,
                    )
                test_runs_created += 1

        with db.cursor() as cur:
            cur.execute(
                "UPDATE runs SET passed_count = ?, failed_count = ?, status = ? WHERE id = ?",
                (passed_count, failed_count, "failed" if failed_count else "completed", rid),
            )

    return test_runs_created, failures_created


def seed_jobs_for_project(project_id: str, project_tests: list[dict]) -> list[dict]:
    """Materialise every JOB definition that targets this project.

    Each job pins a subset of the project's tests (per ``test_select`` rule)
    and stores its surface + schedule for the UI. Returns the created jobs
    so the run-seeding loop can attach historical runs to them.
    """
    out: list[dict] = []
    for spec in JOBS:
        if spec["project_id"] != project_id:
            continue
        # Wipe any existing job with this id first — idempotent seed.
        if db.get_job(spec["id"]):
            db.delete_job(spec["id"])
        selected = _select_tests_for_job(project_tests, spec["test_select"])
        job = db.create_job(
            project_id=project_id,
            name=spec["name"],
            job_id=spec["id"],
            description=spec.get("description"),
            kind=spec["kind"],
            surface=spec["surface"],
            schedule_cron=spec.get("schedule_cron"),
            schedule_human=spec.get("schedule_human"),
            test_ids=[t["id"] for t in selected],
            devices=spec["devices"],
        )
        # Stash run-seeding metadata on the returned row for the caller.
        job["_n_runs"] = spec["n_runs"]
        job["_test_select"] = spec["test_select"]
        job["_selected_tests"] = selected
        out.append(job)
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true",
                        help="Delete existing tests + runs + jobs for the demo projects before seeding")
    args = parser.parse_args()

    print(f"Cars24 QA — demo data seeder ({len(PROJECTS)} projects · {len(JOBS)} jobs)")
    print("─────────────────────────────")

    db.init_db()

    if args.reset:
        reset_all_projects()
    else:
        any_existing = any(db.list_tests(p["id"]) for p in PROJECTS)
        if any_existing:
            print("  ⚠ Existing seed data detected. Re-run with --reset to wipe + reseed.")
            return

    rng = random.Random(20260529)
    base_now = datetime.now(timezone.utc).replace(tzinfo=None)
    ticket_counter = itertools.count(401)

    total_tr = total_fl = total_runs = 0
    total_jobs = 0

    for spec in PROJECTS:
        proj = ensure_project(spec)
        tests = seed_tests(proj["id"], PROJECT_TESTS.get(proj["id"], []))
        jobs = seed_jobs_for_project(proj["id"], tests)
        # Third-party projects are flakier (we don't control them)
        is_primary = proj["id"] in ("proj_df13be37e456", "proj_32795dcbafc6")
        flakiness_default = 0.15 if is_primary else 0.28
        proj_tr = proj_fl = proj_runs = 0
        for job in jobs:
            # Smoke jobs are tuned to fail less often than regression sweeps.
            flakiness = flakiness_default * (0.6 if job["kind"] == "smoke" else 1.0)
            tr, fl = seed_runs_for_job(
                rng, proj["id"], job["id"],
                job["_selected_tests"], job["devices"],
                n_runs=job["_n_runs"],
                ticket_counter=ticket_counter, base_now=base_now,
                flakiness=flakiness,
                kind=job["kind"],
            )
            proj_tr += tr
            proj_fl += fl
            proj_runs += job["_n_runs"]
        print(f"  ✓ {proj['name']:30s} {len(tests):2d} tests · {len(jobs)} jobs · {proj_runs:2d} runs · {proj_fl} failures")
        total_tr += proj_tr
        total_fl += proj_fl
        total_runs += proj_runs
        total_jobs += len(jobs)

    print("─────────────────────────────")
    print(f"  Total: {total_jobs} jobs · {total_runs} runs · {total_tr} test-runs · {total_fl} failures ({total_fl} mock Linear tickets)")
    print("Done. Open http://127.0.0.1:8000")


if __name__ == "__main__":
    main()
