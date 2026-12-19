// Checking habits off. The screen updates first and the save happens after, so it feels instant.

import { apiFetch } from "../core/api.js";
import { persistGuestState, reloadOwnerData } from "../core/data.js";
import { refreshIcons, toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { renderHabitCatalog } from "./catalog.js";
import { habitEntry, isHabitComplete } from "./schedule.js";
import { localDateKey } from "../lib/dates.js";
import { renderAll } from "../shell/render.js";
import { renderHistory } from "../views/history.js";
import { renderToday } from "../views/today.js";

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

async function setHabitEntry(habit, value, status) {
  const key = localDateKey();
  const existing = habitEntry(habit, key);
  if (existing) {
    existing.value = value;
    existing.status = status;
  } else {
    habit.entries.push({ entryDate: key, value, status, note: "" });
  }
  renderToday();
  renderHabitCatalog();
  renderHistory();
  refreshIcons();
  try {
    if (app.mode === "guest") {
      persistGuestState();
    } else if (value === 0) {
      await apiFetch(`/api/tracker/habit-entries?habitId=${encodeURIComponent(habit.id)}&entryDate=${key}`, { method: "DELETE" });
      await reloadOwnerData();
    } else {
      await apiFetch("/api/tracker/habit-entries", {
        method: "PUT",
        body: JSON.stringify({ habitId: habit.id, entryDate: key, value, status, note: existing?.note || "" }),
      });
      await reloadOwnerData();
    }
    renderAll();
  } catch (error) {
    toast(error.message, true);
    if (app.mode === "owner") {
      await reloadOwnerData().catch(() => {});
      renderAll();
    }
  }
}
