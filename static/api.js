// Thin fetch wrappers around the FastAPI backend.

async function request(path, opts = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    let detail;
    try {
      detail = await res.json();
    } catch {
      detail = await res.text();
    }
    const err = new Error(
      typeof detail === "string" ? detail : detail.detail || JSON.stringify(detail),
    );
    err.status = res.status;
    err.body = detail;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  config: () => request("/api/config"),
  globalStats: () => request("/api/stats"),
  statsHeatmap: (days = 14) => request(`/api/stats/heatmap?days=${days}`),
  dashboards: (days = 30) => request(`/api/dashboards?days=${days}`),
  agentEvidence: (limit = 5) => request(`/api/agents/evidence?limit=${limit}`),
  pastRuns: (limit = 30, jobId = null) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (jobId) qs.set("job_id", jobId);
    return request(`/api/past-runs?${qs.toString()}`);
  },
  // Note: path is `/api/live-runs` (NOT /api/runs/live) — the parametric
  // /api/runs/{run_id} route in routes/runs.py registers first and would
  // otherwise swallow "live" as a run id.
  liveRuns: () => request("/api/live-runs"),
  agentStats: () => request("/api/agents/stats"),
  recentFailures: () => request("/api/failures/recent"),
  critique: (prompt, persist = true) =>
    request("/api/critique", { method: "POST", body: { prompt, persist } }),
  failuresAnalytics: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.days) qs.set("days", String(params.days));
    if (params.project_id) qs.set("project_id", params.project_id);
    if (params.surface) qs.set("surface", params.surface);
    if (params.status) qs.set("status", params.status);
    return request(`/api/failures/analytics?${qs.toString()}`);
  },
  costAnalytics: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.days) qs.set("days", String(params.days));
    if (params.model) qs.set("model", params.model);
    return request(`/api/cost/analytics?${qs.toString()}`);
  },
  agentInstructions: () => request("/api/agent-instructions"),

  // Automation Jobs
  listJobs: () => request("/api/jobs"),
  getJob: (jobId) => request(`/api/jobs/${jobId}`),
  listProjectJobs: (projectId) => request(`/api/projects/${projectId}/jobs`),
  createJob: (body) => request("/api/jobs", { method: "POST", body }),
  deleteJob: (jobId) => request(`/api/jobs/${jobId}`, { method: "DELETE" }),

  // Projects
  listProjects: () => request("/api/projects"),
  createProject: (body) =>
    request("/api/projects", { method: "POST", body }),
  getProject: (id) => request(`/api/projects/${id}`),
  updateProject: (id, body) =>
    request(`/api/projects/${id}`, { method: "PATCH", body }),
  deleteProject: (id) =>
    request(`/api/projects/${id}`, { method: "DELETE" }),

  // Tests
  listAllTests: () => request("/api/tests"),
  flakiness: () => request("/api/tests/flakiness"),
  prioritySuggestions: () => request("/api/tests/suggestions"),
  generateFromUrl: (body) => request("/api/tests/generate-from-url", { method: "POST", body }),
  generateFromApp: (body) => request("/api/tests/generate-from-app", { method: "POST", body }),
  generateFromScreenshot: (body) => request("/api/tests/generate-from-screenshot", { method: "POST", body }),
  reviewWithVision: (body) => request("/api/tests/review-with-vision", { method: "POST", body }),
  listTests: (projectId) => request(`/api/projects/${projectId}/tests`),
  // Per-test detail. Backend may not have this route yet — callers should
  // fall back to filtering listAllTests() by id on 404.
  getTest: (testId) => request(`/api/tests/${testId}`),
  // History of test_runs for a single test. Same fallback story.
  listTestRunsForTest: (testId, limit = 20) =>
    request(`/api/tests/${testId}/runs?limit=${limit}`),
  createTest: (projectId, body) =>
    request(`/api/projects/${projectId}/tests`, { method: "POST", body }),
  updateTest: (testId, body) =>
    request(`/api/tests/${testId}`, { method: "PATCH", body }),
  deleteTest: (testId) =>
    request(`/api/tests/${testId}`, { method: "DELETE" }),
  discoverTests: (projectId, body) =>
    request(`/api/projects/${projectId}/tests/discover`, {
      method: "POST",
      body,
    }),
  acceptProposed: (projectId, body) =>
    request(`/api/projects/${projectId}/tests/discover/accept`, {
      method: "POST",
      body,
    }),

  // Auth state
  captureAuth: (projectId) =>
    request(`/api/projects/${projectId}/auth/capture`, { method: "POST" }),
  saveAuth: (projectId, sessionId) =>
    request(`/api/projects/${projectId}/auth/save/${sessionId}`, { method: "POST" }),
  cancelAuth: (projectId, sessionId) =>
    request(`/api/projects/${projectId}/auth/cancel/${sessionId}`, { method: "POST" }),
  clearAuth: (projectId) =>
    request(`/api/projects/${projectId}/auth`, { method: "DELETE" }),

  // Bugs (Linear tickets filed by the agent)
  listBugs: (limit = 200) => request(`/api/bugs?limit=${limit}`),

  // Runs
  listRuns: (projectId) => request(`/api/projects/${projectId}/runs`),
  startRun: (projectId, body) =>
    request(`/api/projects/${projectId}/runs`, { method: "POST", body }),
  getRun: (runId) => request(`/api/runs/${runId}`),
  getTestRun: (testRunId) => request(`/api/test-runs/${testRunId}`),
};

// SSE helper
export function streamRunEvents(runId, handlers) {
  const es = new EventSource(`/api/runs/${runId}/events`);
  for (const [event, fn] of Object.entries(handlers)) {
    es.addEventListener(event, (e) => {
      let data = null;
      try {
        data = e.data ? JSON.parse(e.data) : null;
      } catch {
        data = e.data;
      }
      fn(data, e);
    });
  }
  return es;
}
