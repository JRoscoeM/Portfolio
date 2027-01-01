// The History tab: the workout calendar or the habit week, and finished tasks.

import { summaryMetric } from "../core/dom.js";
import { app } from "../core/store.js";
import { calculateStreak, habitGoal } from "../habits/schedule.js";
import { localDateKey, shiftDate } from "../lib/dates.js";
import { escapeHtml, formatNumber, plural } from "../lib/format.js";
import { dayLabel } from "../lib/months.js";
import { entryList } from "../journal/entry-row.js";
import { calculateWorkoutVolume } from "../training/helpers.js";
import { showHabitWeek } from "../habits/week.js";
import { navigate } from "../shell/render.js";
import { renderWorkoutCalendar, showWorkoutMonth } from "./workout-calendar.js";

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

// #/history/2026-01 is a month of workouts; #/history/habits/2026-01-04 is a week of habits.
export function showHistory(sub, param) {
  const tab = sub === "habits" ? "habits" : "workouts";
  ["workouts", "habits"].forEach((name) => document.getElementById(`history-${name}`).classList.toggle("is-hidden", name !== tab));
  document.querySelectorAll("[data-history-tab]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.historyTab === tab);
    button.setAttribute("aria-pressed", String(button.dataset.historyTab === tab));
  });
  if (tab === "habits") showHabitWeek(param);
  else showWorkoutMonth(sub);
}

export const historyActions = {
  "history-tab": ({ historyTab }) => navigate(historyTab === "habits" ? "history/habits" : "history"),
};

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
}
