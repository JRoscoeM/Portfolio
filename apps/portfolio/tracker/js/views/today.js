// The Today dashboard.

import { COLOR_OPTIONS } from "../core/constants.js";
import { summaryMetric } from "../core/dom.js";
import { app } from "../core/store.js";
import {
  habitEntry,
  habitGoal,
  habitStatusLabel,
  isHabitComplete,
  isHabitDue,
  streakLabel,
} from "../habits/schedule.js";
import { localDateKey, shiftDate } from "../lib/dates.js";
import { escapeHtml, formatNumber } from "../lib/format.js";
import { calculateWorkoutVolume } from "../training/helpers.js";

export function renderToday() {
  const today = new Date();
  document.getElementById("today-date").textContent = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(today);

  const dueHabits = app.state.habits.filter((habit) => isHabitDue(habit, today));
  const completed = dueHabits.filter((habit) => isHabitComplete(habit, habitEntry(habit))).length;
  const weekStart = shiftDate(today, -6);
  const recentWorkouts = app.state.workouts.filter((workout) => new Date(workout.startedAt || workout.completedAt) >= weekStart);
  const recentVolume = recentWorkouts.reduce((total, workout) => total + calculateWorkoutVolume(workout), 0);

  document.getElementById("summary-strip").innerHTML = [
    summaryMetric("circle-check-big", `${completed}/${dueHabits.length}`, "Habits complete", ""),
    summaryMetric("dumbbell", String(recentWorkouts.length), "Workouts / 7 days", "coral"),
    summaryMetric("trending-up", `${formatNumber(recentVolume)} lb`, "7-day volume", "gold"),
  ].join("");

  renderTodayHabits(dueHabits);
  renderNextSession();
  renderWeekActivity();
}

function renderTodayHabits(habits) {
  const container = document.getElementById("today-habits");
  if (!habits.length) {
    container.innerHTML = `<div class="empty-state"><p>No habits scheduled today.</p><button class="text-button" type="button" data-action="new-habit">Add a habit</button></div>`;
    return;
  }
  container.innerHTML = habits.map((habit) => {
    const entry = habitEntry(habit);
    const value = Number(entry?.value || 0);
    const complete = isHabitComplete(habit, entry);
    const target = Number(habit.targetValue || 1);
    const unit = habit.trackingType === "duration" ? (habit.unit || "min") : (habit.unit || "");
    const progress = habit.trackingType === "boolean"
      ? `<span class="habit-meta">${escapeHtml(habitStatusLabel(habit))}</span>`
      : `<div class="habit-progress">
          <button class="stepper-button" type="button" data-action="habit-decrement" data-id="${escapeHtml(habit.id)}" aria-label="Decrease ${escapeHtml(habit.name)}"><i data-lucide="minus" aria-hidden="true"></i></button>
          <span class="progress-value">${formatNumber(value, 1)} / ${formatNumber(target, 1)} ${escapeHtml(unit)}</span>
          <button class="stepper-button" type="button" data-action="habit-increment" data-id="${escapeHtml(habit.id)}" aria-label="Increase ${escapeHtml(habit.name)}"><i data-lucide="plus" aria-hidden="true"></i></button>
        </div>`;
    return `
      <article class="habit-row ${complete ? "is-complete" : ""}" style="--habit-color:${escapeHtml(habit.color || COLOR_OPTIONS[0])}">
        <button class="habit-check" type="button" data-action="toggle-habit" data-id="${escapeHtml(habit.id)}" aria-label="${complete ? "Undo" : "Complete"} ${escapeHtml(habit.name)}">
          <i data-lucide="check" aria-hidden="true"></i>
        </button>
        <div class="habit-main">
          <p class="habit-name">${escapeHtml(habit.name)}</p>
          ${habit.trackingType === "boolean" ? progress : `<span class="habit-meta">${escapeHtml(habitGoal(habit) ? habitStatusLabel(habit) : habit.description || streakLabel(habit))}</span>`}
        </div>
        ${habit.trackingType === "boolean" ? "" : progress}
      </article>`;
  }).join("");
}

// Routines rotate: whatever comes after the one you did last.
export function nextRoutine() {
  if (!app.state.routines.length) {
    return null;
  }
  const latestRoutineId = [...app.state.workouts]
    .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0]?.routineId;
  const latestIndex = app.state.routines.findIndex((routine) => routine.id === latestRoutineId);
  return app.state.routines[(latestIndex + 1 + app.state.routines.length) % app.state.routines.length];
}

function renderNextSession() {
  const container = document.getElementById("next-session-content");
  const routine = nextRoutine();
  if (!routine) {
    container.innerHTML = `<div class="empty-state"><p>No routines yet.</p><button class="text-button" type="button" data-action="new-routine">Create routine</button></div>`;
    return;
  }
  const exerciseNames = routine.exercises.slice(0, 3).map((exercise) => exercise.name).join(" · ");
  container.innerHTML = `
    <div class="next-session-card">
      <h3>${escapeHtml(routine.name)}</h3>
      <p>${escapeHtml(exerciseNames)}${routine.exercises.length > 3 ? ` +${routine.exercises.length - 3}` : ""}</p>
      <button class="button button-secondary" type="button" data-action="start-routine" data-id="${escapeHtml(routine.id)}">
        <i data-lucide="play" aria-hidden="true"></i>
        Begin session
      </button>
    </div>`;
}

function renderWeekActivity() {
  const container = document.getElementById("week-activity");
  const days = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = shiftDate(new Date(), -offset);
    const due = app.state.habits.filter((habit) => isHabitDue(habit, date));
    const done = due.filter((habit) => isHabitComplete(habit, habitEntry(habit, localDateKey(date)))).length;
    days.push({ date, ratio: due.length ? done / due.length : 0 });
  }
  container.innerHTML = days.map(({ date, ratio }) => `
    <div class="week-day" title="${Math.round(ratio * 100)}% complete">
      <div class="week-bar"><span class="week-bar-fill" style="height:${Math.max(3, ratio * 100)}%"></span></div>
      <span>${new Intl.DateTimeFormat("en-US", { weekday: "narrow" }).format(date)}</span>
    </div>`).join("");
}
