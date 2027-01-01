// The History tab: the workout calendar, the 28-day habit grid, and finished tasks.

import { displayColor } from "../core/constants.js";
import { summaryMetric } from "../core/dom.js";
import { app } from "../core/store.js";
import { calculateStreak, habitEntry, habitGoal, isHabitComplete, isHabitDue } from "../habits/schedule.js";
import { localDateKey, shiftDate } from "../lib/dates.js";
import { escapeHtml, formatNumber, plural } from "../lib/format.js";
import { dayLabel } from "../lib/months.js";
import { entryList } from "../journal/entry-row.js";
import { calculateWorkoutVolume } from "../training/helpers.js";
import { renderWorkoutCalendar } from "./workout-calendar.js";

function completedTasks(days) {
  const from = localDateKey(shiftDate(new Date(), -(days - 1)));
  return app.state.tasks
    .filter((task) => task.kind === "task" && task.status === "done" && task.completedAt && localDateKey(new Date(task.completedAt)) >= from)
    .sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)));
}

function renderTaskHistory() {
  const days = new Map();
  completedTasks(14).forEach((task) => {
    const day = localDateKey(new Date(task.completedAt));
    days.set(day, [...(days.get(day) || []), task]);
  });
  document.getElementById("task-history").innerHTML = [...days].map(([day, tasks]) => `
    <section class="month-day"><h3>${escapeHtml(dayLabel(day))}</h3>${entryList(tasks, "")}</section>`).join("")
    || '<p class="empty-line">Nothing completed in the last two weeks.</p>';
}

export function renderHistory() {
  const { workouts } = app.state;
  const totalVolume = workouts.reduce((sum, workout) => sum + calculateWorkoutVolume(workout), 0);
  const bestStreak = app.state.habits.filter((habit) => !habitGoal(habit)).reduce((best, habit) => Math.max(best, calculateStreak(habit)), 0);
  document.getElementById("history-highlights").innerHTML = [
    summaryMetric("dumbbell", String(workouts.length), "Recent workouts", "coral"),
    summaryMetric("weight", `${formatNumber(totalVolume)} ${app.state.profile.weightUnit}`, "Recent volume", "gold"),
    summaryMetric("flame", plural(bestStreak, "day"), "Best active streak", ""),
    summaryMetric("list-checks", String(completedTasks(30).length), "Tasks done / 30 days", ""),
  ].join("");
  renderTaskHistory();
  renderWorkoutCalendar();

  const activeHabits = app.state.habits.filter((habit) => !habit.archivedAt);
  document.getElementById("habit-history").innerHTML = activeHabits.length
    ? activeHabits.map((habit) => {
        const cells = [];
        for (let offset = 27; offset >= 0; offset -= 1) {
          const date = shiftDate(new Date(), -offset);
          const due = isHabitDue(habit, date);
          const done = isHabitComplete(habit, habitEntry(habit, localDateKey(date)));
          cells.push(`<span class="heat-cell ${done ? "is-done" : ""}" style="${due ? "" : "opacity:.3"}" title="${localDateKey(date)}${due ? (done ? ": complete" : ": incomplete") : ": not scheduled"}"></span>`);
        }
        return `<div class="consistency-row" style="--habit-color:${displayColor(habit.color)}"><p>${escapeHtml(habit.name)}</p><div class="heat-grid">${cells.join("")}</div></div>`;
      }).join("")
    : `<div class="empty-state"><p>No active habits.</p></div>`;
}
