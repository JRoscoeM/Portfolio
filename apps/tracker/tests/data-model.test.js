// Unit conversions, input validation, and keeping the seed data in sync.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { STARTER_EXERCISES } = require("../api/_lib/tracker-users");
const {
  distanceToMeters,
  isDate,
  kilogramsToWeight,
  metersToDistance,
  poundsToKilograms,
} = require("../api/_lib/tracker-api");

test("weight and distance conversions round-trip in owner display units", () => {
  const kilograms = poundsToKilograms(225, "lb");
  assert.ok(Math.abs(kilogramsToWeight(kilograms, "lb") - 225) < 0.001);

  const meters = distanceToMeters(3.1, "mi");
  assert.ok(Math.abs(metersToDistance(meters, "mi") - 3.1) < 0.001);
});

test("weights read back exactly after being stored as kilograms to 3 decimals", () => {
  // Mirrors the NUMERIC(10, 3) weight_kg column.
  const stored = (pounds) => Math.round(poundsToKilograms(pounds, "lb") * 1000) / 1000;
  for (const pounds of [50, 55, 60, 135, 225, 2.5, 52.5, 47.25, 12.34, 999.99]) {
    assert.equal(kilogramsToWeight(stored(pounds), "lb"), pounds);
  }
  for (let pounds = 0; pounds <= 1000; pounds += 0.25) {
    assert.equal(kilogramsToWeight(stored(pounds), "lb"), pounds, `${pounds} lb`);
  }
  assert.equal(kilogramsToWeight(1.125, "kg"), 1.125, "kilograms keep their stored precision");
});

test("date validation rejects impossible and malformed dates", () => {
  assert.equal(isDate("2026-09-21"), true);
  assert.equal(isDate("2026-02-30"), false);
  assert.equal(isDate("09/21/2026"), false);
});

test("the starter exercise catalog matches the migration seed", () => {
  const migration = fs.readFileSync(path.join(__dirname, "../db/migrations/001_tracker.sql"), "utf8");
  const seedStatement = migration.slice(migration.indexOf("INSERT INTO tracker_exercises"));
  const seeded = Array.from(
    seedStatement.matchAll(/\('owner', '([^']+)', '([^']+)', (?:'([^']+)'|NULL), '([^']+)'\)/g),
    (match) => [match[1], match[2], match[3] ?? null, match[4]]
  );
  assert.deepEqual(STARTER_EXERCISES, seeded);
});
