// Getting state in and out: tidying up whatever we loaded, guest saves, and owner reloads.
// Guest mode lives in localStorage; owner mode lives in the database. Every save path has to handle both.

import { apiFetch } from "./api.js";
import { buildDemoData } from "./demo-data.js";
import { app } from "./store.js";
import { calculateWorkoutVolume } from "../training/helpers.js";

const DEMO_STORAGE_KEY = "daily-log-guest-v2";
const LEGACY_STORAGE_KEY = "daily-log-guest-v1";

// Routine exercises carry a rep range; older data (and the guest demo) only has a single `targetReps`.
function normalizeRepRange(exercise) {
  if (exercise.trackingType === "duration" || exercise.trackingType === "distance") {
    return { targetRepsMin: null, targetRepsMax: null, targetReps: null };
  }
  const min = Number(exercise.targetRepsMin ?? exercise.targetReps ?? 8);
  const max = Math.max(min, Number(exercise.targetRepsMax ?? exercise.targetReps ?? min));
  return { targetRepsMin: min, targetRepsMax: max, targetReps: min };
}

export function formatRepRange(min, max) {
  return min === max ? `${min}` : `${min}–${max}`;
}

// Fills in defaults and coerces numbers, so the rest of the app can trust the shape of what it's given.
export function normalizeState(data) {
  const normalized = data || {};
  normalized.profile = normalized.profile || {
    displayName: "Owner",
    timezone: "America/Denver",
    weightUnit: "lb",
    distanceUnit: "mi",
  };
  normalized.habits = (normalized.habits || []).map((habit) => ({
    ...habit,
    targetValue: Number(habit.targetValue ?? 1),
    daysOfWeek: (habit.daysOfWeek || [0, 1, 2, 3, 4, 5, 6]).map(Number),
    entries: (habit.entries || []).map((entry) => ({ ...entry, value: Number(entry.value || 0) })),
  }));
  normalized.routines = (normalized.routines || []).map((routine) => ({
    ...routine,
    exercises: (routine.exercises || []).map((exercise, index) => ({
      ...exercise,
      exerciseId: exercise.exerciseId || exercise.id,
      position: Number(exercise.position || index + 1),
      targetSets: Number(exercise.targetSets || 3),
      ...normalizeRepRange(exercise),
      restSeconds: Number(exercise.restSeconds || 90),
    })),
  }));
  normalized.exercises = normalized.exercises || [];
  normalized.workouts = (normalized.workouts || []).map((workout) => ({
    ...workout,
    exercises: workout.exercises || [],
    durationSeconds: Number(workout.durationSeconds || 0),
    totalVolume: Number(workout.totalVolume || calculateWorkoutVolume(workout)),
  }));
  normalized.tasks = normalized.tasks || [];
  normalized.shopping = normalized.shopping || [];
  normalized.notes = normalized.notes || [];
  return normalized;
}

function readGuestData() {
  const saved = window.localStorage.getItem(DEMO_STORAGE_KEY);
  if (saved) {
    return JSON.parse(saved);
  }
  const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
  // Guests from before the organizer keep their habits and workouts, and get demo data for the new sections.
  return legacy ? { ...buildDemoData(), ...JSON.parse(legacy) } : buildDemoData();
}

export function clearGuestState() {
  window.localStorage.removeItem(DEMO_STORAGE_KEY);
  window.localStorage.removeItem(LEGACY_STORAGE_KEY);
}

export function loadGuestState() {
  try {
    return normalizeState(readGuestData());
  } catch (error) {
    console.warn("Could not load guest data", error);
    return normalizeState(buildDemoData());
  }
}

export function persistGuestState() {
  if (app.mode !== "guest") {
    return;
  }
  window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(app.state));
}

// The server sends about 90 days of habit entries unless asked for more. Paging back moves this earlier, and every
// later reload asks for the same stretch, so older days don't vanish after the next save.
export const habitHistory = { wanted: "", loaded: "" };

export async function fetchOwnerData() {
  const from = habitHistory.wanted;
  const data = await apiFetch(`/api/tracker/bootstrap${from ? `?from=${from}` : ""}`);
  return { state: normalizeState(data), from };
}

export async function reloadOwnerData() {
  if (app.mode !== "owner") {
    return;
  }
  const { state, from } = await fetchOwnerData();
  app.state = state;
  habitHistory.loaded = from;
}
