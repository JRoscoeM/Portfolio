// Boot, sign-in, guest mode, and sign-out.

import { apiFetch } from "../core/api.js";
import { DEMO_STORAGE_KEY, normalizeState } from "../core/data.js";
import { buildDemoData } from "../core/demo-data.js";
import { elements, refreshIcons, toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { setupStaticControls } from "./events.js";
import { renderAll, switchView } from "./render.js";
import { stopRestTimer, stopWorkoutClock } from "../training/timers.js";

// Try to load as a signed-in user; if that fails, show the sign-in screen.
export async function initialize() {
  setupStaticControls();
  refreshIcons();
  try {
    await loadOwnerState();
  } catch (error) {
    if (![401, 404, 503].includes(error.status)) {
      console.warn("Tracker bootstrap failed", error);
    }
    showAccess();
    await showSignInOptions(error.status);
  }
}

async function loadOwnerState() {
  const data = await apiFetch("/api/tracker/bootstrap");
  app.state = normalizeState(data);
  app.mode = "owner";
  showApp();
}

const AUTH_ERROR_MESSAGES = {
  cancelled: "Sign-in was cancelled.",
  expired: "That sign-in attempt expired. Try again.",
  failed: "Sign-in could not be completed. Try again.",
};

// Reads and clears the ?auth_error= code the OAuth callback leaves on a failed sign-in.
function takeAuthError() {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("auth_error");
  if (!code) {
    return "";
  }
  url.searchParams.delete("auth_error");
  window.history.replaceState(null, "", url);
  return AUTH_ERROR_MESSAGES[code] || AUTH_ERROR_MESSAGES.failed;
}

async function showSignInOptions(bootstrapStatus) {
  const notConfigured = "Sign-in is not configured on this deployment.";
  let message = takeAuthError();
  let providers = [];
  if (bootstrapStatus === 503) {
    message = notConfigured;
  } else {
    try {
      providers = (await apiFetch("/api/tracker/auth")).providers || [];
      if (!providers.length) {
        message = notConfigured;
      }
    } catch (error) {
      message = message || "Sign-in is unavailable right now.";
    }
  }
  document.querySelectorAll("[data-auth-provider]").forEach((link) => {
    link.classList.toggle("is-hidden", !providers.includes(link.dataset.authProvider));
  });
  elements.loginError.textContent = message;
}

function showAccess() {
  stopWorkoutClock();
  stopRestTimer();
  elements.bootScreen.classList.add("is-hidden");
  elements.app.classList.add("is-hidden");
  elements.accessScreen.classList.remove("is-hidden");
  refreshIcons();
}

export function showApp() {
  elements.bootScreen.classList.add("is-hidden");
  elements.accessScreen.classList.add("is-hidden");
  elements.app.classList.remove("is-hidden");
  const isGuest = app.mode === "guest";
  elements.modeLabel.textContent = isGuest ? "Guest workspace" : "Your workspace";
  elements.guestBadge.classList.toggle("is-hidden", !isGuest);
  elements.guestBanner.classList.toggle("is-hidden", !isGuest);
  elements.exitModeLabel.textContent = isGuest ? "Exit demo" : "Sign out";
  renderAll();
  switchView(app.activeView);
}

export async function exitCurrentMode() {
  if (app.mode === "owner") {
    try {
      await apiFetch("/api/tracker/auth", { method: "DELETE" });
    } catch (error) {
      console.warn("Owner sign-out failed", error);
    }
  }
  app.activeWorkout = null;
  app.mode = null;
  app.state = null;
  showAccess();
  await showSignInOptions();
}

export function resetDemo() {
  window.localStorage.removeItem(DEMO_STORAGE_KEY);
  app.state = normalizeState(buildDemoData());
  app.activeWorkout = null;
  renderAll();
  toast("Guest workspace reset.");
}
