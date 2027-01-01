// The History tab's workout calendar: laying out a month, grouping by day, and the range query behind it.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createResponse, database, signInAs, useTestEnvironment } = require("./helpers");
const workoutsHandler = require("../api/_lib/routes/workouts");

test("months start on the right weekday and have the right number of days", async () => {
  const { monthDays } = await import("../tracker/js/lib/months.js");
  const december = monthDays("2026-12");
  assert.equal(december.blanks, 2, "1 December 2026 is a Tuesday");
  assert.equal(december.days.length, 31);
  assert.equal(december.days[8], "2026-12-09");
  assert.equal(monthDays("2026-02").blanks, 0, "1 February 2026 is a Sunday");
  assert.equal(monthDays("2028-02").days.length, 29);
});

test("workouts are grouped by the local day they started, earliest first", async () => {
  const { workoutsByDay } = await import("../tracker/js/training/helpers.js");
  const at = (...parts) => new Date(...parts).toISOString();
  const days = workoutsByDay([
    { name: "Evening run", startedAt: at(2026, 11, 9, 23, 30), completedAt: at(2026, 11, 10, 0, 15) },
    { name: "Upper A", startedAt: at(2026, 11, 9, 7) },
    { name: "Lower A", startedAt: at(2026, 11, 11, 7) },
  ]);
  assert.deepEqual([...days].map(([day, list]) => [day, list.map((workout) => workout.name)]), [
    ["2026-12-09", ["Upper A", "Evening run"]],
    ["2026-12-11", ["Lower A"]],
  ]);
});

test("a month of workouts can be loaded for the signed-in user", async (t) => {
  useTestEnvironment(t);
  const cookie = await signInAs(t, { sub: "7007", email: "calendar@example.com", email_verified: true });
  const profile = [{ weight_unit: "lb", distance_unit: "mi" }];
  const get = async (query) => {
    database.queries = [];
    const response = createResponse();
    await workoutsHandler({ method: "GET", query, headers: { cookie } }, response);
    return response;
  };

  const from = "2026-11-01T06:00:00.000Z";
  const to = "2026-12-01T07:00:00.000Z";
  database.results = [profile, [{ id: "a", name: "Upper A", started_at: from, volume_kg: 0, distance_meters: 0 }]];
  const month = await get({ from, to });
  assert.equal(month.statusCode, 200);
  assert.equal(month.body.workouts[0].name, "Upper A");
  for (const value of ["google:7007", from, to]) assert.ok(database.queries[1].includes(value), value);

  for (const query of [{ from }, { to }, { from: to, to: from }, { from: "soon", to }, { from: "2025-01-01T00:00:00Z", to }]) {
    database.results = [profile];
    assert.equal((await get(query)).statusCode, 400, JSON.stringify(query));
  }
});
