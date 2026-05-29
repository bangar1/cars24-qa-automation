from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

DeviceId = str  # e.g. "pixel_7_api34"

# Gherkin-style atomic step: one imperative sentence the agent should perform,
# capped at 300 chars so step lists stay scannable and don't blow the prompt.
TestStep = Annotated[str, StringConstraints(min_length=1, max_length=300)]
TestSource = Literal["manual", "discovered"]
RiskLevel = Literal["low", "medium", "high", "critical"]


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    build_url: str = Field(..., min_length=5, max_length=500)
    journeys: list[str] = Field(default_factory=list)
    devices: list[DeviceId] = Field(default_factory=lambda: ["pixel_7_api34"])
    target_type: Literal["web", "android_native"] = "web"
    android_package: str | None = None


class ProjectUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    build_url: str | None = None
    journeys: list[str] | None = None
    devices: list[DeviceId] | None = None
    target_type: Literal["web", "android_native"] | None = None
    android_package: str | None = None


TestTag = Literal[
    "smoke", "sanity", "regression", "uat", "integration", "e2e",
    "functional", "exploratory", "critical", "perf", "a11y", "security",
    "p0", "p1",
]
TestPriority = Literal["p1", "p2", "p3"]


class TestCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    prompt: str = Field(..., min_length=3, max_length=2000)
    risk: RiskLevel | None = None
    priority: TestPriority | None = None
    tags: list[TestTag] = Field(default_factory=list)
    # Gherkin-style atomic steps: ordered imperative sentences the agent
    # should perform. Empty = free-form prompt-only test (legacy behaviour).
    steps: list[TestStep] = Field(default_factory=list)


class TestUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    prompt: str | None = Field(default=None, min_length=3, max_length=2000)
    priority: TestPriority | None = None
    status: Literal["active", "outdated", "archived"] | None = None
    tags: list[TestTag] | None = None
    steps: list[TestStep] | None = None


class TestDiscoverRequest(BaseModel):
    count: int = Field(default=6, ge=1, le=15)
    mode: Literal["new", "rediscover"] = "new"


class ProposedTest(BaseModel):
    title: str
    prompt: str
    risk: RiskLevel
    rationale: str
    priority: TestPriority | None = None
    tags: list[TestTag] = Field(default_factory=list)
    steps: list[TestStep] = Field(default_factory=list)
    action: Literal["create", "update", "mark_outdated"] = "create"
    target_test_id: str | None = None


class DiscoverResponse(BaseModel):
    proposed: list[ProposedTest]


class AcceptProposedRequest(BaseModel):
    proposed: list[ProposedTest]


class GenerateFromUrlRequest(BaseModel):
    url: str = Field(..., min_length=4, max_length=500)
    hint: str | None = Field(default=None, max_length=400)
    count: int = Field(default=4, ge=1, le=10)


class GenerateFromAppRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    kind: Literal["web", "android", "ios", "unknown"] = "unknown"
    hint: str | None = Field(default=None, max_length=400)
    count: int = Field(default=4, ge=1, le=10)


class GenerateFromScreenshotRequest(BaseModel):
    image_b64: str = Field(..., min_length=50)
    hint: str | None = Field(default=None, max_length=400)
    count: int = Field(default=3, ge=1, le=6)


class ReviewProposalRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=2000)
    image_b64: str = Field(..., min_length=50)
    context: str | None = Field(default=None, max_length=400)


class RunCreate(BaseModel):
    test_ids: list[str] | None = None
    devices: list[DeviceId] | None = None
    # Bumped from 20 → 30 — Cars24 native flows burn 5-8 steps on pre-flight
    # (location picker + city select + onboarding) before the actual test
    # journey starts. Web tests are still fine at 20-30. Cap stays at 60.
    max_steps: int = Field(default=30, ge=1, le=60)
    tags: list[TestTag] | None = None
    priority: TestPriority | None = None
    job_id: str | None = None
    # Safety-net: if `test_ids` resolve to zero matching tests and `prompt`
    # is supplied, the run endpoint auto-creates a one-shot test from this
    # prompt instead of failing with "No matching tests". Makes the Home
    # chat ergonomic — type a journey, it always lands in a real run.
    prompt: str | None = Field(default=None, max_length=2000)
    title: str | None = Field(default=None, max_length=200)


# ─── Automation Jobs ──────────────────────────────────────────────────

JobKind = Literal["smoke", "regression", "sanity", "uat", "e2e"]
JobSurface = Literal["web", "mobile_web", "android_native", "ios"]


class JobCreate(BaseModel):
    project_id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=600)
    kind: JobKind = "smoke"
    surface: JobSurface = "web"
    schedule_cron: str | None = Field(default=None, max_length=80)
    schedule_human: str | None = Field(default=None, max_length=80)
    test_ids: list[str] = Field(default_factory=list)
    devices: list[DeviceId] = Field(default_factory=list)
