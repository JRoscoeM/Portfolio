// The workout calendar on the History tab: a month at a time, with each day's workouts named on it.

import { apiFetch } from "../core/api.js";
import { app } from "../core/store.js";
import { dateFromKey, localDateKey } from "../lib/dates.js";
import { escapeHtml, formatDuration, formatNumber, plural } from "../lib/format.js";
import { dayLabel, monthDays, monthLabel, shiftMonth } from "../lib/months.js";
import { navigate } from "../shell/render.js";
import { calculateWorkoutVolume, workoutSetCount, workoutsByDay } from "../training/helpers.js";

const byId = (id) => document.getElementById(id);
const view = { month: "", day: "" };

// Signing in only loads about the last month of workouts, so earlier months are fetched when opened.
// Only owner mode uses this, and signing in reloads the page, so it never outlives the account.
const fetched = new Map(); // month -> { status: "loading" | "ready" | "error", workouts }

const thisMonth = () => localDateKey().slice(0, 7);
const currentMonth = () => view.month || thisMonth();

export function showWorkoutMonth(param) {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(param) && param < thisMonth() ? param : "";
  if (month !== view.month) view.day = "";
  view.month = month;
  loadMonth();
}

async function loadMonth() {
  const month = currentMonth();
  const status = fetched.get(month)?.status;
  if (app.mode !== "owner" || month === thisMonth() || status === "loading" || status === "ready") return;
  fetched.set(month, { status: "loading", workouts: [] });
  // Midnight to midnight in this browser's time zone, to match the days drawn on the calendar.
  const start = (key) => new Date(`${key}-01T00:00:00`).toISOString();
  try {
    const query = new URLSearchParams({ from: start(month), to: start(shiftMonth(month, 1)) });
    const { workouts } = await apiFetch(`/api/tracker/workouts?${query}`);
    fetched.set(month, { status: "ready", workouts });
  } catch (error) {
    console.warn("Could not load workouts", error);
    fetched.set(month, { status: "error", workouts: [] });
  }
  if (app.state && currentMonth() === month) renderWorkoutCalendar();
}

function workoutRow(workout) {
  const exerciseCount = Number(workout.exerciseCount || workout.exercises?.length || 0);
  return `
    <article class="history-row">
      <div class="history-main"><h3>${escapeHtml(workout.name || "Workout")}</h3><p>${plural(exerciseCount, "exercise")} · ${plural(workoutSetCount(workout), "set")} · ${formatDuration(workout.durationSeconds)}</p></div>
      <div class="history-volume"><strong>${formatNumber(calculateWorkoutVolume(workout))} ${escapeHtml(app.state.profile.weightUnit)}</strong>volume</div>
    </article>`;
}

function dayCell(day, workouts) {
  const today = day === localDateKey() ? " is-today" : "";
  const number = `<span class="calendar-number">${dateFromKey(day).getDate()}</span>`;
  if (!workouts) return `<div class="calendar-day${today}">${number}</div>`;
  const names = workouts.map((workout) => workout.name || "Workout");
  return `
    <button class="calendar-day has-workout${today}" type="button" data-action="workout-day" data-day="${day}" aria-pressed="${day === view.day}" aria-label="${escapeHtml(`${dayLabel(day)}: ${names.join(", ")}`)}">
      ${number}${names.map((name) => `<span class="calendar-workout">${escapeHtml(name)}</span>`).join("")}
    </button>`;
}

function detail(days, status) {
  if (status === "loading") return '<p class="empty-line">Loading workouts…</p>';
  if (status === "error") return '<p class="empty-line">Couldn\'t load this month. <button class="text-button" type="button" data-action="workout-month-retry">Try again</button></p>';
  if (view.day) return `<h3 class="calendar-detail-title">${escapeHtml(dayLabel(view.day))}</h3>${days.get(view.day).map(workoutRow).join("")}`;
  return app.state.workouts.length
    ? '<p class="empty-line">No workouts this month.</p>'
    : '<div class="empty-state"><p>No workouts logged yet.</p><button class="text-button" type="button" data-action="empty-workout">Start one</button></div>';
}

export function renderWorkoutCalendar() {
  const month = currentMonth();
  const extra = app.mode === "owner" ? fetched.get(month) : null;
  const known = new Map([...(extra?.workouts || []), ...app.state.workouts].map((workout) => [workout.id, workout]));
  const days = new Map([...workoutsByDay([...known.values()])].filter(([day]) => day.startsWith(month)));
  // Until a day is picked, show the month's latest.
  if (!days.has(view.day)) view.day = [...days.keys()].sort().pop() || "";

  byId("workout-month").textContent = monthLabel(month);
  byId("workout-month-next").disabled = month === thisMonth();
  const { blanks, days: keys } = monthDays(month);
  byId("workout-calendar").innerHTML =
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((name) => `<span class="calendar-weekday" aria-hidden="true">${name}</span>`).join("") +
    '<span class="calendar-blank"></span>'.repeat(blanks) +
    keys.map((day) => dayCell(day, days.get(day))).join("");
  byId("workout-day-detail").innerHTML = detail(days, extra?.status);
}

export const workoutCalendarActions = {
  "workout-month-prev": () => navigate(`history/${shiftMonth(currentMonth(), -1)}`),
  "workout-month-next": () => navigate(`history/${shiftMonth(currentMonth(), 1)}`),
  "workout-month-retry": () => {
    loadMonth();
    renderWorkoutCalendar();
  },
  "workout-day": ({ day }) => {
    view.day = day;
    renderWorkoutCalendar();
    byId("workout-calendar").querySelector(`[data-day="${day}"]`)?.focus(); // the redraw replaced the button that had it
  },
};
