// The browser's scheduling rules: what's due today, goal windows, and streaks.
const test = require("node:test");
const assert = require("node:assert/strict");

const loadSchedule = () => import("../tracker/js/habits/schedule.js");
const day = (key) => new Date(`${key}T12:00:00`);
const done = (...keys) => keys.map((entryDate) => ({ entryDate, value: 1, status: "complete" }));

test("specific-day habits are only due on their days", async () => {
  const { isHabitDue } = await loadSchedule();
  const habit = { frequencyType: "specific_days", daysOfWeek: [1, 3, 5], entries: [] };
  assert.equal(isHabitDue(habit, day("2026-12-14")), true); // Monday
  assert.equal(isHabitDue(habit, day("2026-12-15")), false); // Tuesday
});

test("a once-a-week habit drops off after it's done, until the next Sunday", async () => {
  const { isHabitDue } = await loadSchedule();
  const habit = { frequencyType: "weekly", targetDaysPerWeek: 1, targetValue: 1, entries: done("2026-12-15") };
  assert.equal(isHabitDue(habit, day("2026-12-15")), true, "still shown, as complete, on the day it was done");
  assert.equal(isHabitDue(habit, day("2026-12-17")), false);
  assert.equal(isHabitDue(habit, day("2026-12-19")), false, "Saturday is still the same week");
  assert.equal(isHabitDue(habit, day("2026-12-20")), true, "Sunday starts a new one");
});

test("interval windows are counted from the habit's start date", async () => {
  const { isHabitDue } = await loadSchedule();
  const habit = {
    frequencyType: "interval", intervalCount: 2, intervalDays: 10, startDate: "2026-12-01", targetValue: 1,
    entries: done("2026-12-02", "2026-12-04"),
  };
  assert.equal(isHabitDue(habit, day("2026-12-10")), false, "goal met for Dec 1-10");
  assert.equal(isHabitDue(habit, day("2026-12-11")), true, "new window");
});

test("N times every 7 days is a Sunday-to-Saturday week, whatever day the habit began", async () => {
  const { habitWindow, habitScheduleLabel } = await loadSchedule();
  const habit = { frequencyType: "interval", intervalCount: 2, intervalDays: 7, startDate: "2026-12-02", targetValue: 1, entries: done("2026-12-13", "2026-12-19", "2026-12-20") };
  assert.deepEqual(habitWindow(habit, day("2026-12-16")), { start: "2026-12-13", end: "2026-12-19", done: 2, count: 2, unit: "week" });
  assert.equal(habitScheduleLabel(habit), "2 times a week");
});

test("each day in the week grid is done, partial, missed, to do, open, or off", async () => {
  const { habitDayState } = await loadSchedule();
  const today = "2026-12-16"; // Wednesday
  const water = { frequencyType: "daily", targetValue: 8, startDate: "2026-12-14", entries: [{ entryDate: "2026-12-14", value: 5, status: "partial" }] };
  const state = (habit, key) => habitDayState(habit, key, today);
  assert.deepEqual(["2026-12-13", "2026-12-14", "2026-12-15", today, "2026-12-17"].map((key) => state(water, key)), ["off", "partial", "missed", "todo", "todo"]);
  const mobility = { frequencyType: "specific_days", daysOfWeek: [1, 3], targetValue: 1, startDate: "2026-12-01", entries: done("2026-12-15") };
  assert.equal(state(mobility, "2026-12-15"), "done", "done on a day off still shows");
  assert.equal(state(mobility, "2026-12-18"), "off");
  const call = { frequencyType: "weekly", targetDaysPerWeek: 1, targetValue: 1, startDate: "2026-12-01", entries: [] };
  assert.equal(state(call, "2026-12-14"), "open", "flexible habits are never missed on one day");
});

test("day scores and month summaries leave out what can't be missed yet", async () => {
  const { dayScore, monthSummary } = await loadSchedule();
  const read = { frequencyType: "daily", targetValue: 1, startDate: "2026-12-12", entries: done("2026-12-13", "2026-12-15") };
  const call = { frequencyType: "weekly", targetDaysPerWeek: 1, targetValue: 1, startDate: "2026-12-06", entries: done("2026-12-15") };
  assert.deepEqual(dayScore([read, call], "2026-12-14", "2026-12-16"), { done: 0, due: 1 });
  assert.deepEqual(dayScore([read, call], "2026-12-15", "2026-12-16"), { done: 2, due: 2 });
  const days = Array.from({ length: 31 }, (_, index) => `2026-12-${String(index + 1).padStart(2, "0")}`);
  assert.deepEqual(monthSummary(read, days, "2026-12-16"), { done: 2, due: 4 });
  const weeks = monthSummary(call, days, "2026-12-16");
  assert.deepEqual([weeks.done, weeks.due, weeks.windows.length], [1, 2, 2]);
});
