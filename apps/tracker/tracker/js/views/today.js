// The Today dashboard: today's log first, then habits, with the rest down the side.

import { displayColor } from "../core/constants.js";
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
import { localDateKey, shiftDate, startOfWeek } from "../lib/dates.js";
import { escapeHtml, formatNumber } from "../lib/format.js";
import { addEntry } from "../journal/actions.js";
import { entryList } from "../journal/entry-row.js";
import { entriesForDay, parseRapid, reviewQueue } from "../journal/rules.js";
import { noteTitle, sortedNotes } from "../notes/list.js";

export function renderToday() {
  const today = new Date();
  document.getElementById("today-date").textContent = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(today);

  const dueHabits = app.state.habits.filter((habit) => isHabitDue(habit, today));
  const completed = dueHabits.filter((habit) => isHabitComplete(habit, habitEntry(habit))).length;
  const todayKey = localDateKey(today);
  const todaysTasks = app.state.tasks.filter((task) => task.kind === "task" && task.logDate === todayKey && ["open", "done"].includes(task.status));
  const weekStart = localDateKey(startOfWeek(today));
  const recentWorkouts = app.state.workouts.filter((workout) => localDateKey(new Date(workout.startedAt || workout.completedAt)) >= weekStart);

  document.getElementById("summary-strip").innerHTML = [
    summaryMetric("list-checks", `${todaysTasks.filter((task) => task.status === "done").length}/${todaysTasks.length}`, "Tasks done", "gold"),
    summaryMetric("circle-check-big", `${completed}/${dueHabits.length}`, "Habits complete", ""),
    summaryMetric("dumbbell", String(recentWorkouts.length), "Workouts this week", "coral"),
  ].join("");

  renderTodayLog(todayKey);
  renderGroceries();
  renderPinnedNotes();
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
      <article class="habit-row ${complete ? "is-complete" : ""}" style="--habit-color:${displayColor(habit.color)}">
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

function renderTodayLog(todayKey) {
  document.getElementById("today-entries").innerHTML = entryList(entriesForDay(app.state.tasks, todayKey), "Nothing logged yet today.");
  const waiting = reviewQueue(app.state.tasks, todayKey).length;
  const link = document.getElementById("today-review");
  link.classList.toggle("is-hidden", !waiting);
  link.textContent = `> ${waiting} to migrate`;
}

function renderGroceries() {
  const open = (list) => app.state.shopping.filter((item) => item.list === list && !item.checkedAt && !item.clearedAt);
  const groceries = open("groceries");
  const preview = groceries.slice(0, 4).map((item) => item.name).join(" · ");
  document.getElementById("today-groceries").innerHTML = `
    <a class="rail-card" href="#/shopping/groceries">
      <strong>${groceries.length} item${groceries.length === 1 ? "" : "s"} to get</strong>
      <span>${escapeHtml(preview || "The list is empty.")}${groceries.length > 4 ? ` +${groceries.length - 4}` : ""}</span>
    </a>
    <p class="rail-counts"><a href="#/shopping/buy">Buy it: ${open("buy").length}</a> <a href="#/shopping/think">Think about it: ${open("think").length}</a></p>`;
}

function renderPinnedNotes() {
  const pinned = sortedNotes(app.state.notes).filter((note) => note.pinned && !note.archived).slice(0, 5);
  document.getElementById("today-notes").innerHTML = pinned.length
    ? `<ul class="rail-list">${pinned.map((note) => `<li><a href="#/notes/${escapeHtml(note.id)}">${escapeHtml(noteTitle(note))}</a></li>`).join("")}</ul>`
    : '<p class="empty-line">Pin a note to keep it here.</p>';
}

export function setupToday() {
  document.getElementById("today-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.getElementById("today-input");
    const entry = parseRapid(input.value);
    if (!entry.content) return;
    addEntry({ ...entry, logDate: localDateKey() });
    input.value = "";
    input.focus();
  });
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
