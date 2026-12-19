// How the address bar is read.
const test = require("node:test");
const assert = require("node:assert/strict");

test("routes split into view, section, and parameter, and unknown views land on today", async () => {
  const { parseRoute } = await import("../tracker/js/shell/routes.js");
  const { view, sub, param } = parseRoute("#/journal/daily/2026-12-18");
  assert.deepEqual([view, sub, param], ["journal", "daily", "2026-12-18"]);
  assert.equal(parseRoute("").view, "today");
  assert.equal(parseRoute("#/nope").view, "today");
  const imported = parseRoute(`#/shopping/import?data=${encodeURIComponent('{"a":"1+1 & ?"}')}`);
  assert.equal(imported.query.get("data"), '{"a":"1+1 & ?"}');
});

test("new habits aren't counted as missed before they existed", async () => {
  const { completionRate, isHabitDue } = await import("../tracker/js/habits/schedule.js");
  const { localDateKey } = await import("../tracker/js/lib/dates.js");
  const habit = { frequencyType: "daily", targetValue: 1, startDate: localDateKey(), entries: [{ entryDate: localDateKey(), value: 1, status: "complete" }] };
  assert.equal(isHabitDue(habit, new Date(Date.now() - 3 * 86400000)), false);
  assert.equal(completionRate(habit), 100);
});
