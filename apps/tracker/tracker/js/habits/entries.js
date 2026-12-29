// Checking habits off. The screen updates first and the save happens after (see core/sync.js), so it feels instant.

import { apiFetch } from "../core/api.js";
import { app } from "../core/store.js";
import { commit } from "../core/sync.js";
import { habitEntry, isHabitComplete } from "./schedule.js";
import { localDateKey } from "../lib/dates.js";

export async function toggleHabit(habitId) {
  const habit = app.state.habits.find((item) => item.id === habitId);
  if (!habit) {
    return;
  }
  const entry = habitEntry(habit);
  const complete = isHabitComplete(habit, entry);
  const value = complete ? 0 : Number(habit.targetValue || 1);
  await setHabitEntry(habit, value, complete ? "partial" : "complete");
}

export async function changeHabitValue(habitId, direction) {
  const habit = app.state.habits.find((item) => item.id === habitId);
  if (!habit) {
    return;
  }
  const entry = habitEntry(habit);
  const step = habit.trackingType === "duration" ? 5 : 1;
  const value = Math.max(0, Number(entry?.value || 0) + (direction * step));
  const status = value >= Number(habit.targetValue || 1) ? "complete" : "partial";
  await setHabitEntry(habit, value, status);
}

// Zero means "no entry", so it deletes. Saving what's already there does nothing.
function setHabitEntry(habit, value, status) {
  const key = localDateKey();
  const existing = habitEntry(habit, key);
  if (Number(existing?.value || 0) === value) {
    return Promise.resolve(true);
  }
  const note = existing?.note || "";
  if (value === 0) {
    habit.entries = habit.entries.filter((entry) => entry !== existing);
  } else if (existing) {
    existing.value = value;
    existing.status = status;
  } else {
    habit.entries.push({ entryDate: key, value, status, note });
  }
  return commit(`habit:${habit.id}:${key}`, () => (value === 0
    ? apiFetch(`/api/tracker/habit-entries?habitId=${encodeURIComponent(habit.id)}&entryDate=${key}`, { method: "DELETE" })
    : apiFetch("/api/tracker/habit-entries", {
        method: "PUT",
        body: JSON.stringify({ habitId: habit.id, entryDate: key, value, status, note }),
      })));
}
