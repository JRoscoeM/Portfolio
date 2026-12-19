// Keeps the in-progress workout in localStorage so a refresh or a closed tab doesn't lose it.

import { app } from "../core/store.js";

const keyFor = (mode) => `daily-log-workout-${mode}`;

export function saveDraft() {
  if (!app.mode || !app.activeWorkout) return;
  window.localStorage.setItem(keyFor(app.mode), JSON.stringify({ owner: app.state.profile.displayName, workout: app.activeWorkout }));
}

export function restoreDraft() {
  try {
    const draft = JSON.parse(window.localStorage.getItem(keyFor(app.mode)) || "null");
    // Someone else signing in on this browser shouldn't see your session.
    return draft && draft.owner === app.state.profile.displayName ? draft.workout : null;
  } catch (_error) {
    return null;
  }
}

export function clearDraft() {
  if (app.mode) window.localStorage.removeItem(keyFor(app.mode));
}
