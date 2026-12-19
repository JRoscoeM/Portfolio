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

test("a once-a-week habit drops off after it's done, until the next Monday", async () => {
  const { isHabitDue } = await loadSchedule();
  const habit = { frequencyType: "weekly", targetDaysPerWeek: 1, targetValue: 1, entries: done("2026-12-15") };
  assert.equal(isHabitDue(habit, day("2026-12-15")), true, "still shown, as complete, on the day it was done");
  assert.equal(isHabitDue(habit, day("2026-12-17")), false);
  assert.equal(isHabitDue(habit, day("2026-12-21")), true);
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
