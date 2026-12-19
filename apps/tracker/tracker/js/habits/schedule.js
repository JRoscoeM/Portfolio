// The habit rules: what's due, what counts as done, streaks and rates.
// No DOM in here on purpose, so it can be tested in Node.

import { WEEKDAYS } from "../core/constants.js";
import { dateFromKey, dayNumber, localDateKey, shiftDate } from "../lib/dates.js";

// Anchors "every N days" windows for habits that have no start date (older guest data).
const INTERVAL_ANCHOR_DATE = "2026-01-05";

// Dates default to today. Returns null when nothing was logged that day.
export function habitEntry(habit, dateKey = localDateKey()) {
  return (habit.entries || []).find((entry) => String(entry.entryDate).slice(0, 10) === dateKey) || null;
}

export function isHabitComplete(habit, entry) {
  if (!entry || entry.status === "skipped") {
    return false;
  }
  return entry.status === "completed" || entry.status === "complete" || Number(entry.value) >= Number(habit.targetValue || 1);
}

// Flexible habits ("once a week", "3 times every 10 days") have a goal per window of days instead of fixed days.
export function habitGoal(habit) {
  if (habit.frequencyType === "weekly") {
    return { count: Number(habit.targetDaysPerWeek || 1), days: 7, unit: "week" };
  }
  if (habit.frequencyType === "interval") {
    return { count: Number(habit.intervalCount || 1), days: Number(habit.intervalDays || 1), unit: "cycle" };
  }
  return null;
}

// First day of the goal window holding `date`: the Monday for weekly goals, otherwise
// back-to-back windows of `goal.days` days counted from the habit's start date.
function habitWindowStart(habit, goal, date) {
  if (habit.frequencyType === "weekly") {
    return shiftDate(date, -((date.getDay() + 6) % 7));
  }
  const offset = dayNumber(date) - dayNumber(dateFromKey(habit.startDate || INTERVAL_ANCHOR_DATE));
  return shiftDate(date, -(((offset % goal.days) + goal.days) % goal.days));
}

function completionsBetween(habit, start, endExclusive) {
  let count = 0;
  for (let cursor = new Date(start); dayNumber(cursor) < dayNumber(endExclusive); cursor = shiftDate(cursor, 1)) {
    if (isHabitComplete(habit, habitEntry(habit, localDateKey(cursor)))) {
      count += 1;
    }
  }
  return count;
}

function isGoalWindowMet(habit, goal, start) {
  return completionsBetween(habit, start, shiftDate(start, goal.days)) >= goal.count;
}

export function isHabitDue(habit, date = new Date()) {
  if (habit.archivedAt) {
    return false;
  }
  // Days before the habit existed don't count against it, unless something was logged back then.
  if (habit.startDate && localDateKey(date) < String(habit.startDate).slice(0, 10) && !habitEntry(habit, localDateKey(date))) {
    return false;
  }
  const goal = habitGoal(habit);
  if (goal) {
    // Due until the window's goal is met; a day it was done on still counts as due so it shows as complete.
    if (isHabitComplete(habit, habitEntry(habit, localDateKey(date)))) {
      return true;
    }
    return completionsBetween(habit, habitWindowStart(habit, goal, date), date) < goal.count;
  }
  if (habit.frequencyType === "specific_days" || habit.frequencyType === "weekdays") {
    return (habit.daysOfWeek || []).map(Number).includes(date.getDay());
  }
  return true;
}

export function habitScheduleLabel(habit) {
  const goal = habitGoal(habit);
  if (goal && habit.frequencyType === "weekly") {
    return goal.count === 1 ? "Once a week" : `${goal.count} times a week`;
  }
  if (goal) {
    const times = goal.count === 1 ? "Once" : `${goal.count} times`;
    return goal.days === 1 ? `${times} a day` : `${times} every ${goal.days} days`;
  }
  if (habit.frequencyType === "specific_days" || habit.frequencyType === "weekdays") {
    const days = (habit.daysOfWeek || []).map((day) => WEEKDAYS.find((item) => item.value === Number(day))?.label.slice(0, 3)).filter(Boolean);
    return days.length ? days.join(", ") : "No days selected";
  }
  return "Every day";
}

export function streakLabel(habit) {
  return `${calculateStreak(habit)} ${habitGoal(habit)?.unit || "day"} streak`;
}

// Short status line for a habit on Today: goal progress for flexible habits, otherwise the streak.
export function habitStatusLabel(habit) {
  const goal = habitGoal(habit);
  if (!goal) {
    return streakLabel(habit);
  }
  const start = habitWindowStart(habit, goal, new Date());
  const done = completionsBetween(habit, start, shiftDate(start, goal.days));
  return `${Math.min(done, goal.count)}/${goal.count} this ${goal.unit} · ${streakLabel(habit)}`;
}

// Today not being done yet doesn't break a streak; only a missed day in the past does.
export function calculateStreak(habit) {
  const goal = habitGoal(habit);
  if (goal) {
    // Counts back whole windows; the current window only adds once it is met and never breaks the streak.
    let streak = 0;
    let start = habitWindowStart(habit, goal, new Date());
    for (let scanned = 0; scanned < 104; scanned += 1) {
      if (isGoalWindowMet(habit, goal, start)) {
        streak += 1;
      } else if (scanned > 0) {
        break;
      }
      start = shiftDate(start, -goal.days);
    }
    return streak;
  }
  let streak = 0;
  let cursor = new Date();
  for (let scanned = 0; scanned < 365; scanned += 1) {
    if (!isHabitDue(habit, cursor)) {
      cursor = shiftDate(cursor, -1);
      continue;
    }
    const entry = habitEntry(habit, localDateKey(cursor));
    if (isHabitComplete(habit, entry)) {
      streak += 1;
    } else if (localDateKey(cursor) !== localDateKey()) {
      break;
    }
    cursor = shiftDate(cursor, -1);
  }
  return streak;
}

export function completionRateLabel(habit) {
  const goal = habitGoal(habit);
  return goal ? `4-${goal.unit} rate` : "7-day rate";
}

export function completionRate(habit, days = 7) {
  const goal = habitGoal(habit);
  if (goal) {
    // Share of the last four windows that met the goal; the current window counts only once it is met.
    let start = habitWindowStart(habit, goal, new Date());
    let counted = 0;
    let met = 0;
    if (isGoalWindowMet(habit, goal, start)) {
      counted = 1;
      met = 1;
    }
    const born = habit.startDate ? dayNumber(dateFromKey(habit.startDate)) : -Infinity;
    while (counted < 4) {
      start = shiftDate(start, -goal.days);
      // A window that ended before the habit existed isn't a miss.
      if (dayNumber(shiftDate(start, goal.days)) <= born) break;
      counted += 1;
      met += isGoalWindowMet(habit, goal, start) ? 1 : 0;
    }
    return counted ? Math.round((met / counted) * 100) : 0;
  }
  let due = 0;
  let complete = 0;
  for (let offset = 0; offset < days; offset += 1) {
    const date = shiftDate(new Date(), -offset);
    if (!isHabitDue(habit, date)) {
      continue;
    }
    due += 1;
    if (isHabitComplete(habit, habitEntry(habit, localDateKey(date)))) {
      complete += 1;
    }
  }
  return due ? Math.round((complete / due) * 100) : 0;
}
