// Claude-style AI command palette. Self-contained ES module.
//
// Usage from app.js:
//   import { setupCommandPalette } from "./command-palette.js";
//   setupCommandPalette({ navigate, toast });
//
// Behavior:
//   - Cmd+K (macOS) / Ctrl+K (other) toggles the palette.
//   - Custom event "open-command-palette" (bubbled on document) opens it.
//   - POSTs the prompt to /api/command, previews the interpreted action,
//     then on confirm executes the action and dispatches to navigate()/fetch.

const PLACEHOLDERS = [
  "Run all tests on Cars24",
  "Add a smoke test for the Petrol filter",
  "Show me recent failures",
  "Open the Cars24 project",
  "Run discovery to find missing tests",
];

const SUGGESTIONS = [
  "Run all tests on Cars24",
  "Add a smoke test for the Petrol filter",
  "Show me recent failures",
  "Run discovery to find missing tests",
  "Open the Cars24 project",
];

const STYLE_ID = "cp-styles";
const STYLE_CSS = `
.cp-overlay {
  position: fixed; inset: 0;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  display: flex; align-items: flex-start; justify-content: center;
  padding-top: 12vh;
  z-index: 3000;
  animation: cp-overlay-in 180ms var(--md-sys-motion-easing-standard, ease);
}
.cp-overlay.closing { animation: cp-overlay-out 160ms ease forwards; }
@keyframes cp-overlay-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes cp-overlay-out { from { opacity: 1; } to { opacity: 0; } }

.cp-modal {
  background: var(--md-sys-surface-container-lowest, #ffffff);
  border: 1px solid var(--md-sys-outline-variant, #c4c1cc);
  border-radius: var(--md-sys-shape-corner-xl, 28px);
  width: min(640px, calc(100vw - 32px));
  max-height: calc(100vh - 24vh);
  display: flex; flex-direction: column;
  padding: 24px 24px 20px;
  box-shadow:
    0 24px 60px rgba(63, 81, 181, 0.18),
    0 6px 18px rgba(15, 23, 42, 0.10);
  font-family: "Inter", system-ui, -apple-system, "Segoe UI", sans-serif;
  color: var(--md-sys-on-surface, #1a1b21);
  animation: cp-modal-in 220ms var(--md-sys-motion-easing-emphasized, cubic-bezier(0.05, 0.7, 0.1, 1));
}
@keyframes cp-modal-in {
  from { opacity: 0; transform: translateY(-8px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.cp-head { margin-bottom: 16px; }
.cp-title {
  font-size: 20px; font-weight: 600; margin: 0;
  letter-spacing: -0.01em;
}
.cp-subtitle {
  font-size: 13px;
  color: var(--md-sys-on-surface-variant, #46474f);
  margin-top: 4px;
}

.cp-input-row {
  position: relative;
  display: flex; align-items: center;
  background: var(--md-sys-surface-container, #efedf4);
  border: 1.5px solid transparent;
  border-radius: var(--md-sys-shape-corner-lg, 16px);
  padding: 4px 6px 4px 16px;
  transition: border-color 150ms ease, background 150ms ease;
}
.cp-input-row:focus-within {
  border-color: var(--md-sys-primary, #3f51b5);
  background: var(--md-sys-surface-container-low, #f5f2f9);
}
.cp-input {
  flex: 1;
  background: transparent;
  border: none; outline: none;
  font-size: 16px;
  font-family: inherit;
  color: var(--md-sys-on-surface, #1a1b21);
  padding: 14px 8px 14px 0;
  min-width: 0;
}
.cp-input::placeholder {
  color: var(--md-sys-on-surface-muted, #74757d);
  transition: opacity 240ms ease;
}

.cp-mic {
  flex: none;
  width: 40px; height: 40px;
  border-radius: 50%;
  border: none;
  background: var(--md-sys-primary-container, #e2e7ff);
  color: var(--md-sys-on-primary-container, #0a1361);
  cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  transition: transform 120ms ease, background 150ms ease;
}
.cp-mic:hover { transform: scale(1.04); }
.cp-mic:disabled { opacity: 0.4; cursor: not-allowed; }
.cp-mic svg { width: 18px; height: 18px; }
.cp-mic.recording {
  background: var(--md-sys-error, #ba1a1a);
  color: #ffffff;
  animation: cp-mic-pulse 1.2s ease-in-out infinite;
}
@keyframes cp-mic-pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(186, 26, 26, 0.55); }
  50% { box-shadow: 0 0 0 10px rgba(186, 26, 26, 0); }
}

.cp-chips {
  display: flex; flex-wrap: wrap; gap: 8px;
  margin: 14px 0 0;
}
.cp-chip {
  background: var(--md-sys-surface-container, #efedf4);
  border: 1px solid var(--md-sys-outline-variant, #c4c1cc);
  color: var(--md-sys-on-surface-variant, #46474f);
  border-radius: var(--md-sys-shape-corner-full, 999px);
  padding: 6px 12px;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
}
.cp-chip:hover, .cp-chip:focus-visible {
  background: var(--md-sys-primary-container, #e2e7ff);
  border-color: var(--md-sys-primary, #3f51b5);
  color: var(--md-sys-on-primary-container, #0a1361);
  outline: none;
}

.cp-actions {
  display: flex; justify-content: flex-end; align-items: center;
  gap: 8px;
  margin-top: 20px;
}
.cp-hint {
  flex: 1;
  font-size: 11px;
  color: var(--md-sys-on-surface-muted, #74757d);
}
.cp-hint kbd {
  background: var(--md-sys-surface-container-high, #e9e7ef);
  border-radius: 4px;
  padding: 2px 5px;
  font-family: "JetBrains Mono", ui-monospace, monospace;
  font-size: 10px;
}
.cp-btn {
  appearance: none;
  border: none;
  border-radius: var(--md-sys-shape-corner-full, 999px);
  padding: 10px 18px;
  font-size: 13px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, opacity 120ms ease;
}
.cp-btn-text {
  background: transparent;
  color: var(--md-sys-on-surface-variant, #46474f);
}
.cp-btn-text:hover { background: var(--md-sys-surface-container, #efedf4); }
.cp-btn-primary {
  background: var(--md-sys-primary, #3f51b5);
  color: var(--md-sys-on-primary, #ffffff);
}
.cp-btn-primary:hover { background: var(--md-sys-primary-dark, #303f9f); }
.cp-btn-primary:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.cp-thinking {
  display: flex; align-items: center; gap: 10px;
  margin-top: 16px;
  font-size: 13px;
  color: var(--md-sys-on-surface-variant, #46474f);
}
.cp-spinner {
  width: 16px; height: 16px;
  border: 2px solid var(--md-sys-outline-variant, #c4c1cc);
  border-top-color: var(--md-sys-primary, #3f51b5);
  border-radius: 50%;
  animation: cp-spin 720ms linear infinite;
}
@keyframes cp-spin { to { transform: rotate(360deg); } }

.cp-preview {
  margin-top: 16px;
  background: var(--md-sys-primary-container, #e2e7ff);
  border: 1.5px solid var(--md-sys-primary, #3f51b5);
  border-radius: var(--md-sys-shape-corner-md, 12px);
  padding: 14px 16px;
  color: var(--md-sys-on-primary-container, #0a1361);
  animation: cp-preview-in 200ms ease;
}
@keyframes cp-preview-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
.cp-preview-label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-weight: 600;
  opacity: 0.75;
  margin-bottom: 6px;
  display: flex; align-items: center; gap: 6px;
}
.cp-preview-dot {
  display: inline-block;
  width: 6px; height: 6px;
  border-radius: 50%;
  background: var(--md-sys-primary, #3f51b5);
}
.cp-preview-body {
  font-size: 14px;
  line-height: 1.45;
}
.cp-preview-action {
  margin-top: 6px;
  font-size: 12px;
  font-family: "JetBrains Mono", ui-monospace, monospace;
  opacity: 0.78;
}

.cp-error {
  margin-top: 16px;
  background: var(--md-sys-error-container, #ffdad6);
  border: 1px solid var(--md-sys-error, #ba1a1a);
  border-radius: var(--md-sys-shape-corner-md, 12px);
  padding: 12px 14px;
  color: var(--md-sys-on-error-container, #410002);
  font-size: 13px;
  animation: cp-preview-in 200ms ease;
}

[hidden] { display: none !important; }
`;

const MIC_ICON_SVG = `
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
     stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path>
  <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
  <line x1="12" y1="19" x2="12" y2="23"></line>
  <line x1="8" y1="23" x2="16" y2="23"></line>
</svg>`;

const VOICE_UNSUPPORTED_TOOLTIP =
  "Voice not supported in this browser — Chrome works best";

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = STYLE_CSS;
  document.head.appendChild(style);
}

function isMac() {
  const plat = (navigator.platform || "").toLowerCase();
  return plat.includes("mac");
}

export function setupCommandPalette({ navigate, toast }) {
  if (typeof navigate !== "function") {
    throw new TypeError("setupCommandPalette: `navigate` must be a function");
  }
  if (typeof toast !== "function") {
    throw new TypeError("setupCommandPalette: `toast` must be a function");
  }

  injectStyles();

  // ── Speech Recognition (graceful degradation) ──────────────────────
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const voiceSupported = typeof SR === "function";

  // ── Module-level state ─────────────────────────────────────────────
  let overlayEl = null;
  let inputEl = null;
  let micBtnEl = null;
  let submitBtnEl = null;
  let cancelBtnEl = null;
  let chipsEl = null;
  let thinkingEl = null;
  let previewEl = null;
  let errorEl = null;
  let placeholderTimer = null;
  let placeholderIdx = 0;
  let recognizer = null;
  let isRecording = false;
  let voiceAutoSubmitTimer = null;
  let pendingInterpretation = null; // server response we are about to confirm
  let isOpen = false;
  let inflight = false; // submission in-flight

  // ── Helpers ────────────────────────────────────────────────────────
  function cyclePlaceholder() {
    if (!inputEl) return;
    inputEl.setAttribute("placeholder", PLACEHOLDERS[placeholderIdx]);
    placeholderIdx = (placeholderIdx + 1) % PLACEHOLDERS.length;
  }

  function startPlaceholderCycle() {
    stopPlaceholderCycle();
    placeholderIdx = 0;
    cyclePlaceholder();
    placeholderTimer = setInterval(cyclePlaceholder, 3000);
  }

  function stopPlaceholderCycle() {
    if (placeholderTimer) {
      clearInterval(placeholderTimer);
      placeholderTimer = null;
    }
  }

  function clearPreview() {
    if (previewEl) {
      previewEl.hidden = true;
      previewEl.innerHTML = "";
    }
    pendingInterpretation = null;
    if (submitBtnEl) submitBtnEl.textContent = "Submit";
  }

  function clearError() {
    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = "";
    }
  }

  function showError(msg) {
    if (!errorEl) return;
    errorEl.textContent = msg;
    errorEl.hidden = false;
  }

  function setThinking(on) {
    if (!thinkingEl) return;
    thinkingEl.hidden = !on;
    if (submitBtnEl) submitBtnEl.disabled = on;
  }

  function stopVoice() {
    if (recognizer && isRecording) {
      try {
        recognizer.stop();
      } catch {
        /* noop */
      }
    }
    if (voiceAutoSubmitTimer) {
      clearTimeout(voiceAutoSubmitTimer);
      voiceAutoSubmitTimer = null;
    }
    isRecording = false;
    if (micBtnEl) micBtnEl.classList.remove("recording");
  }

  // ── Modal lifecycle ────────────────────────────────────────────────
  function buildModal() {
    overlayEl = document.createElement("div");
    overlayEl.className = "cp-overlay";
    overlayEl.setAttribute("role", "dialog");
    overlayEl.setAttribute("aria-modal", "true");
    overlayEl.setAttribute("aria-label", "AI command palette");

    const modal = document.createElement("div");
    modal.className = "cp-modal";

    const head = document.createElement("div");
    head.className = "cp-head";
    head.innerHTML = `
      <h2 class="cp-title">Ask anything</h2>
      <div class="cp-subtitle">Type a command or speak — I'll figure out what to do</div>
    `;

    const inputRow = document.createElement("div");
    inputRow.className = "cp-input-row";

    inputEl = document.createElement("input");
    inputEl.type = "text";
    inputEl.className = "cp-input";
    inputEl.autocomplete = "off";
    inputEl.spellcheck = false;
    inputEl.setAttribute("aria-label", "Command prompt");

    micBtnEl = document.createElement("button");
    micBtnEl.type = "button";
    micBtnEl.className = "cp-mic";
    micBtnEl.setAttribute("aria-label", "Voice input");
    micBtnEl.innerHTML = MIC_ICON_SVG;
    if (!voiceSupported) {
      micBtnEl.disabled = true;
      micBtnEl.title = VOICE_UNSUPPORTED_TOOLTIP;
    }

    inputRow.append(inputEl, micBtnEl);

    chipsEl = document.createElement("div");
    chipsEl.className = "cp-chips";
    SUGGESTIONS.forEach((text) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "cp-chip";
      chip.textContent = text;
      chip.addEventListener("click", () => {
        if (!inputEl) return;
        inputEl.value = text;
        inputEl.focus();
        clearError();
      });
      chipsEl.appendChild(chip);
    });

    thinkingEl = document.createElement("div");
    thinkingEl.className = "cp-thinking";
    thinkingEl.hidden = true;
    thinkingEl.innerHTML = `<div class="cp-spinner"></div><span>Thinking…</span>`;

    previewEl = document.createElement("div");
    previewEl.className = "cp-preview";
    previewEl.hidden = true;

    errorEl = document.createElement("div");
    errorEl.className = "cp-error";
    errorEl.hidden = true;

    const actions = document.createElement("div");
    actions.className = "cp-actions";

    const hint = document.createElement("div");
    hint.className = "cp-hint";
    hint.innerHTML = `<kbd>Esc</kbd> to close · <kbd>Enter</kbd> to submit`;

    cancelBtnEl = document.createElement("button");
    cancelBtnEl.type = "button";
    cancelBtnEl.className = "cp-btn cp-btn-text";
    cancelBtnEl.textContent = "Cancel";

    submitBtnEl = document.createElement("button");
    submitBtnEl.type = "button";
    submitBtnEl.className = "cp-btn cp-btn-primary";
    submitBtnEl.textContent = "Submit";

    actions.append(hint, cancelBtnEl, submitBtnEl);

    modal.append(head, inputRow, chipsEl, thinkingEl, previewEl, errorEl, actions);
    overlayEl.appendChild(modal);

    // Click outside (on the overlay itself, not the modal) closes.
    overlayEl.addEventListener("mousedown", (e) => {
      if (e.target === overlayEl) close();
    });

    // Submit (or confirm preview)
    submitBtnEl.addEventListener("click", () => {
      if (pendingInterpretation) {
        executePending();
      } else {
        submitPrompt();
      }
    });

    cancelBtnEl.addEventListener("click", () => close());

    // Voice mic toggle
    micBtnEl.addEventListener("click", () => {
      if (!voiceSupported) return;
      if (isRecording) {
        stopVoice();
      } else {
        startVoice();
      }
    });

    // Enter to submit (input)
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (pendingInterpretation) executePending();
        else submitPrompt();
      }
    });

    // Whenever the user edits the input after a preview, drop the preview.
    inputEl.addEventListener("input", () => {
      if (pendingInterpretation) clearPreview();
      clearError();
    });
  }

  function open() {
    if (isOpen) return;
    if (!overlayEl) buildModal();

    // Reset state
    if (inputEl) inputEl.value = "";
    clearPreview();
    clearError();
    setThinking(false);

    document.body.appendChild(overlayEl);
    isOpen = true;

    startPlaceholderCycle();

    // Focus the input after the modal appears
    setTimeout(() => {
      if (inputEl) inputEl.focus();
    }, 0);
  }

  function close() {
    if (!isOpen || !overlayEl) return;
    stopVoice();
    stopPlaceholderCycle();

    overlayEl.classList.add("closing");
    const node = overlayEl;
    setTimeout(() => {
      if (node.parentNode) node.parentNode.removeChild(node);
      node.classList.remove("closing");
    }, 180);

    isOpen = false;
    inflight = false;
    pendingInterpretation = null;
  }

  // ── Voice ──────────────────────────────────────────────────────────
  function startVoice() {
    if (!voiceSupported) return;
    try {
      recognizer = new SR();
    } catch (err) {
      showError("Could not start voice input.");
      return;
    }
    recognizer.lang = "en-US";
    recognizer.continuous = false;
    recognizer.interimResults = true;

    let lastFinal = "";

    recognizer.onresult = (evt) => {
      let interim = "";
      let final = "";
      for (let i = evt.resultIndex; i < evt.results.length; i++) {
        const r = evt.results[i];
        if (r.isFinal) final += r[0].transcript;
        else interim += r[0].transcript;
      }
      const combined = (lastFinal + final + interim).trim();
      if (inputEl) inputEl.value = combined;

      if (final) {
        lastFinal += final;
        // Auto-submit 700ms after a final result lands
        if (voiceAutoSubmitTimer) clearTimeout(voiceAutoSubmitTimer);
        voiceAutoSubmitTimer = setTimeout(() => {
          stopVoice();
          submitPrompt();
        }, 700);
      }
    };

    recognizer.onerror = (evt) => {
      stopVoice();
      if (evt && evt.error && evt.error !== "no-speech") {
        showError(`Voice error: ${evt.error}`);
      }
    };

    recognizer.onend = () => {
      isRecording = false;
      if (micBtnEl) micBtnEl.classList.remove("recording");
      // If we already have text and didn't auto-submit, give it a chance now.
      if (voiceAutoSubmitTimer) return;
      const txt = inputEl && inputEl.value.trim();
      if (txt && !pendingInterpretation && !inflight) {
        voiceAutoSubmitTimer = setTimeout(() => {
          submitPrompt();
        }, 700);
      }
    };

    try {
      recognizer.start();
      isRecording = true;
      if (micBtnEl) micBtnEl.classList.add("recording");
    } catch (err) {
      stopVoice();
    }
  }

  // ── Submit prompt ──────────────────────────────────────────────────
  async function submitPrompt() {
    if (inflight) return;
    const prompt = inputEl && inputEl.value.trim();
    if (!prompt) {
      showError("Type or speak a command first.");
      return;
    }
    clearError();
    clearPreview();
    setThinking(true);
    inflight = true;
    try {
      const res = await fetch("/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      if (!res.ok) {
        let detail = "";
        try {
          const j = await res.json();
          detail = j.detail || JSON.stringify(j);
        } catch {
          detail = await res.text();
        }
        throw new Error(detail || `Request failed (${res.status})`);
      }
      const data = await res.json();
      handleInterpretation(data);
    } catch (err) {
      showError(err && err.message ? err.message : String(err));
    } finally {
      setThinking(false);
      inflight = false;
    }
  }

  function handleInterpretation(data) {
    if (!data || typeof data !== "object") {
      showError("Got an empty response from the server.");
      return;
    }
    const action = data.action;
    const explanation = data.explanation || "";
    const params = data.params || {};

    if (action === "unclear") {
      const hint =
        params.hint ||
        explanation ||
        "I couldn't figure out what you meant. Try rephrasing?";
      showError(hint);
      return;
    }

    // Stash and show preview card
    pendingInterpretation = { action, params, explanation };

    const friendlyAction = friendlyActionLabel(action);
    previewEl.innerHTML = `
      <div class="cp-preview-label">
        <span class="cp-preview-dot"></span>
        About to do this
      </div>
      <div class="cp-preview-body"></div>
      <div class="cp-preview-action">${escapeHtml(friendlyAction)}</div>
    `;
    previewEl.querySelector(".cp-preview-body").textContent =
      explanation || friendlyAction;
    previewEl.hidden = false;

    submitBtnEl.textContent = "Run it";
    submitBtnEl.focus();
  }

  function friendlyActionLabel(action) {
    switch (action) {
      case "navigate":
        return "navigate";
      case "create_test":
        return "create_test";
      case "trigger_run":
        return "trigger_run";
      case "run_discovery":
        return "run_discovery";
      case "search_failures":
        return "search_failures";
      default:
        return action || "unknown";
    }
  }

  // ── Execute the confirmed action ───────────────────────────────────
  async function executePending() {
    if (!pendingInterpretation || inflight) return;
    const { action, params } = pendingInterpretation;
    inflight = true;
    setThinking(true);
    try {
      switch (action) {
        case "navigate":
          await doNavigate(params);
          break;
        case "create_test":
          await doCreateTest(params);
          break;
        case "trigger_run":
          await doTriggerRun(params);
          break;
        case "run_discovery":
          await doRunDiscovery(params);
          break;
        case "search_failures":
          navigate("/failures");
          close();
          break;
        default:
          showError(`Unknown action: ${action}`);
      }
    } catch (err) {
      showError(err && err.message ? err.message : String(err));
    } finally {
      setThinking(false);
      inflight = false;
    }
  }

  async function doNavigate(params) {
    const route = params && params.route;
    if (!route) {
      showError("Missing `route` in navigate params.");
      return;
    }
    navigate(route);
    close();
  }

  async function doCreateTest(params) {
    const projectId = params && params.project_id;
    if (!projectId) {
      showError("Missing `project_id` for create_test.");
      return;
    }
    // Forward all params except project_id as the test body.
    const body = {};
    for (const [k, v] of Object.entries(params)) {
      if (k !== "project_id") body[k] = v;
    }
    const res = await fetch(`/api/projects/${projectId}/tests`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await safeReadError(res);
      throw new Error(detail || `Failed to create test (${res.status})`);
    }
    close();
    toast("Test added", "ok");
    navigate(`/projects/${projectId}/tests`);
  }

  async function doTriggerRun(params) {
    const projectId = params && params.project_id;
    if (!projectId) {
      showError("Missing `project_id` for trigger_run.");
      return;
    }
    const body = {
      test_ids: params.test_ids || [],
      devices: params.devices || [],
      max_steps: 20,
    };
    const res = await fetch(`/api/projects/${projectId}/runs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await safeReadError(res);
      throw new Error(detail || `Failed to start run (${res.status})`);
    }
    const data = await res.json();
    const runId = data && data.run_id;
    close();
    if (runId) {
      navigate(`/projects/${projectId}/runs/${runId}`);
    } else {
      navigate(`/projects/${projectId}/runs`);
    }
  }

  async function doRunDiscovery(params) {
    const projectId = params && params.project_id;
    if (!projectId) {
      showError("Missing `project_id` for run_discovery.");
      return;
    }
    const body = { count: params.count || 5 };
    const res = await fetch(
      `/api/projects/${projectId}/tests/discover`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) {
      const detail = await safeReadError(res);
      throw new Error(detail || `Discovery failed (${res.status})`);
    }
    const data = await res.json();
    const proposed =
      (data && (data.proposed || data.tests || data.candidates)) || [];
    const n = Array.isArray(proposed) ? proposed.length : 0;
    close();
    navigate(`/projects/${projectId}/tests`);
    toast(
      n > 0
        ? `Discovery proposed ${n} test${n === 1 ? "" : "s"}`
        : "Discovery finished",
      "info",
    );
  }

  async function safeReadError(res) {
    try {
      const j = await res.json();
      return j.detail || JSON.stringify(j);
    } catch {
      try {
        return await res.text();
      } catch {
        return "";
      }
    }
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ── Global listeners (Cmd/Ctrl+K + custom event + Esc) ─────────────
  const triggerKey = isMac() ? "metaKey" : "ctrlKey";

  document.addEventListener("keydown", (e) => {
    // Cmd/Ctrl+K
    if (e[triggerKey] && (e.key === "k" || e.key === "K")) {
      e.preventDefault();
      if (isOpen) close();
      else open();
      return;
    }
    // Esc closes when open
    if (e.key === "Escape" && isOpen) {
      e.preventDefault();
      close();
    }
  });

  document.addEventListener("open-command-palette", () => {
    open();
  });
}
