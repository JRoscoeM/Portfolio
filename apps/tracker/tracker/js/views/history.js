// The History tab: past workouts, the 28-day habit grid, and finished tasks.

import { COLOR_OPTIONS } from "../core/constants.js";
import { summaryMetric } from "../core/dom.js";
import { app } from "../core/store.js";
import { calculateStreak, habitEntry, habitGoal, isHabitComplete, isHabitDue } from "../habits/schedule.js";
import { localDateKey, shiftDate } from "../lib/dates.js";
import { escapeHtml, formatDuration, formatNumber, plural } from "../lib/format.js";
import { dayLabel } from "../lib/months.js";
import { entryList } from "../journal/entry-row.js";
import { calculateWorkoutVolume, workoutSetCount } from "../training/helpers.js";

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
  const workouts = [...app.state.workouts].sort((a, b) => new Date(b.startedAt || b.completedAt) - new Date(a.startedAt || a.completedAt));
  const totalVolume = workouts.reduce((sum, workout) => sum + calculateWorkoutVolume(workout), 0);
  const bestStreak = app.state.habits.filter((habit) => !habitGoal(habit)).reduce((best, habit) => Math.max(best, calculateStreak(habit)), 0);
  document.getElementById("history-highlights").innerHTML = [
    summaryMetric("dumbbell", String(workouts.length), "Recent workouts", "coral"),
    summaryMetric("weight", `${formatNumber(totalVolume)} ${app.state.profile.weightUnit}`, "Recent volume", "gold"),
    summaryMetric("flame", plural(bestStreak, "day"), "Best active streak", ""),
    summaryMetric("list-checks", String(completedTasks(30).length), "Tasks done / 30 days", ""),
  ].join("");
  renderTaskHistory();

  const history = document.getElementById("workout-history");
  history.innerHTML = workouts.length
    ? workouts.map((workout) => {
        const date = new Date(workout.startedAt || workout.completedAt);
        const exerciseCount = Number(workout.exerciseCount || workout.exercises?.length || 0);
        const sets = workoutSetCount(workout);
        return `
          <article class="history-row">
            <time class="history-date" datetime="${escapeHtml(workout.startedAt || workout.completedAt)}"><strong>${date.getDate()}</strong>${new Intl.DateTimeFormat("en-US", { month: "short" }).format(date)}</time>
            <div class="history-main"><h3>${escapeHtml(workout.name || "Workout")}</h3><p>${plural(exerciseCount, "exercise")} · ${plural(sets, "set")} · ${formatDuration(workout.durationSeconds)}</p></div>
            <div class="history-volume"><strong>${formatNumber(calculateWorkoutVolume(workout))} ${escapeHtml(app.state.profile.weightUnit)}</strong>volume</div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p>No workouts logged yet.</p><button class="text-button" type="button" data-action="empty-workout">Start one</button></div>`;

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
        return `<div class="consistency-row" style="--habit-color:${escapeHtml(habit.color || COLOR_OPTIONS[0])}"><p>${escapeHtml(habit.name)}</p><div class="heat-grid">${cells.join("")}</div></div>`;
      }).join("")
    : `<div class="empty-state"><p>No active habits.</p></div>`;
}
