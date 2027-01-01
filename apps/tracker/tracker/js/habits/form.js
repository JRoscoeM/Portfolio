// The new/edit habit dialog.

import { apiFetch } from "../core/api.js";
import { COLOR_OPTIONS, WEEKDAYS, displayColor } from "../core/constants.js";
import { persistGuestState, reloadOwnerData } from "../core/data.js";
import { elements, toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { localDateKey } from "../lib/dates.js";
import { makeId } from "../lib/format.js";
import { renderAll } from "../shell/render.js";

const SCHEDULE_HINTS = {
  weekly: "Weeks run Sunday to Saturday. It stays on Today until you've done it that week.",
  interval: "It stays on Today until you hit the goal for the current stretch of days. Every 7 days means Sunday to Saturday.",
};

let selectedScheduleMode = "daily";

let selectedHabitDays = new Set([0, 1, 2, 3, 4, 5, 6]);

let selectedWeeklyTarget = 1;

let selectedHabitColor = COLOR_OPTIONS[0];

export function buildWeekdayPicker() {
  document.getElementById("weekday-picker").innerHTML = WEEKDAYS.map((day) => `
    <button class="weekday-button" type="button" data-weekday="${day.value}" aria-label="${day.label}" title="${day.label}">${day.short}</button>`).join("");
}

function renderWeekdayPicker() {
  document.querySelectorAll("[data-weekday]").forEach((button) => {
    const selected = selectedHabitDays.has(Number(button.dataset.weekday));
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

export function buildColorPicker() {
  document.getElementById("color-picker").innerHTML = COLOR_OPTIONS.map((color, index) => `
    <button class="color-swatch" style="--swatch:${displayColor(color)}" type="button" data-habit-color="${color}" aria-label="Color ${index + 1}"></button>`).join("");
}

function renderColorPicker() {
  document.querySelectorAll("[data-habit-color]").forEach((button) => {
    const selected = button.dataset.habitColor === selectedHabitColor;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

export function setScheduleMode(scheduleMode) {
  selectedScheduleMode = scheduleMode;
  document.querySelectorAll("[data-schedule-mode]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.scheduleMode === scheduleMode);
  });
  document.getElementById("weekday-picker").classList.toggle("is-hidden", scheduleMode !== "specific_days");
  document.getElementById("interval-fields").classList.toggle("is-hidden", scheduleMode !== "interval");
  const hint = document.getElementById("schedule-hint");
  hint.textContent = SCHEDULE_HINTS[scheduleMode] || "";
  hint.classList.toggle("is-hidden", !hint.textContent);
}

export function syncHabitTargetField() {
  const type = document.getElementById("habit-tracking-type").value;
  const field = document.getElementById("habit-target-field");
  field.classList.toggle("is-hidden", type === "boolean");
  document.getElementById("habit-target").required = type !== "boolean";
  if (type === "duration" && !document.getElementById("habit-unit").value) {
    document.getElementById("habit-unit").value = "min";
  }
}

export function openHabitDialog(habitId = null) {
  elements.habitForm.reset();
  document.getElementById("habit-form-error").textContent = "";
  const habit = habitId ? app.state.habits.find((item) => item.id === habitId) : null;
  document.getElementById("habit-dialog-title").textContent = habit ? "Edit habit" : "New habit";
  document.getElementById("habit-id").value = habit?.id || "";
  document.getElementById("habit-name").value = habit?.name || "";
  document.getElementById("habit-description").value = habit?.description || "";
  document.getElementById("habit-tracking-type").value = habit?.trackingType || "boolean";
  document.getElementById("habit-target").value = habit?.targetValue || 1;
  document.getElementById("habit-unit").value = habit?.unit || "";
  selectedHabitColor = habit?.color || COLOR_OPTIONS[0];
  selectedScheduleMode = habit?.frequencyType === "weekdays" ? "specific_days"
    : ["specific_days", "weekly", "interval"].includes(habit?.frequencyType) ? habit.frequencyType : "daily";
  selectedWeeklyTarget = Number(habit?.targetDaysPerWeek || 1);
  document.getElementById("habit-interval-count").value = habit?.intervalCount || 3;
  document.getElementById("habit-interval-days").value = habit?.intervalDays || 7;
  selectedHabitDays = new Set((habit?.daysOfWeek || [0, 1, 2, 3, 4, 5, 6]).map(Number));
  document.getElementById("delete-habit").classList.toggle("is-hidden", !habit);
  syncHabitTargetField();
  setScheduleMode(selectedScheduleMode);
  renderWeekdayPicker();
  renderColorPicker();
  elements.habitDialog.showModal();
  document.getElementById("habit-name").focus();
}

function habitScheduleError(payload) {
  if (payload.frequencyType === "specific_days" && payload.daysOfWeek.length === 0) {
    return "Choose at least one day.";
  }
  if (payload.frequencyType === "interval") {
    const { intervalCount: count, intervalDays: days } = payload;
    if (!Number.isInteger(count) || !Number.isInteger(days) || count < 1 || days < 1 || days > 90) {
      return "Use whole numbers, with at most 90 days.";
    }
    if (count > days) {
      return "Times can't be more than the number of days.";
    }
  }
  return "";
}

export async function saveHabit(event) {
  event.preventDefault();
  const id = document.getElementById("habit-id").value;
  const trackingType = document.getElementById("habit-tracking-type").value;
  const payload = {
    name: document.getElementById("habit-name").value.trim(),
    description: document.getElementById("habit-description").value.trim(),
    trackingType,
    targetValue: trackingType === "boolean" ? 1 : Number(document.getElementById("habit-target").value),
    unit: trackingType === "boolean" ? "check-in" : document.getElementById("habit-unit").value.trim(),
    frequencyType: selectedScheduleMode,
    daysOfWeek: selectedScheduleMode === "specific_days" ? [...selectedHabitDays].sort() : [0, 1, 2, 3, 4, 5, 6],
    targetDaysPerWeek: selectedScheduleMode === "weekly" ? selectedWeeklyTarget : null,
    intervalCount: selectedScheduleMode === "interval" ? Number(document.getElementById("habit-interval-count").value) : null,
    intervalDays: selectedScheduleMode === "interval" ? Number(document.getElementById("habit-interval-days").value) : null,
    color: selectedHabitColor,
  };
  const scheduleError = habitScheduleError(payload);
  if (!payload.name || scheduleError) {
    document.getElementById("habit-form-error").textContent = payload.name ? scheduleError : "Give this habit a name.";
    return;
  }

  const submit = elements.habitForm.querySelector("button[type='submit']");
  submit.disabled = true;
  try {
    if (app.mode === "guest") {
      if (id) {
        const habit = app.state.habits.find((item) => item.id === id);
        Object.assign(habit, payload);
      } else {
        app.state.habits.push({ id: makeId("habit"), ...payload, startDate: localDateKey(), archivedAt: null, entries: [] });
      }
      persistGuestState();
    } else {
      await apiFetch(`/api/tracker/habits${id ? `?id=${encodeURIComponent(id)}` : ""}`, {
        method: id ? "PATCH" : "POST",
        // Without a start date the server uses its own, which is already tomorrow on a US evening.
        body: JSON.stringify(id ? payload : { ...payload, startDate: localDateKey() }),
      });
      await reloadOwnerData();
    }
    elements.habitDialog.close();
    renderAll();
    toast(id ? "Habit updated." : "Habit created.");
  } catch (error) {
    document.getElementById("habit-form-error").textContent = error.message;
  } finally {
    submit.disabled = false;
  }
}

export async function deleteCurrentHabit() {
  const id = document.getElementById("habit-id").value;
  if (!id || !window.confirm("Delete this habit and all of its history? This can't be undone.")) {
    return;
  }
  try {
    if (app.mode === "guest") {
      app.state.habits = app.state.habits.filter((habit) => habit.id !== id);
      persistGuestState();
    } else {
      await apiFetch(`/api/tracker/habits?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      await reloadOwnerData();
    }
    elements.habitDialog.close();
    renderAll();
    toast("Habit deleted.");
  } catch (error) {
    document.getElementById("habit-form-error").textContent = error.message;
  }
}

export function toggleWeekday(day) {
  if (selectedHabitDays.has(day)) {
    selectedHabitDays.delete(day);
  } else {
    selectedHabitDays.add(day);
  }
  renderWeekdayPicker();
}

export function selectHabitColor(color) {
  selectedHabitColor = color;
  renderColorPicker();
}
