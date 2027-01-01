// Reading workouts back out of the database. Shared by /workouts and /bootstrap.
const { exerciseTrackingTypeForApi, kilogramsToWeight, metersToDistance } = require("./tracker-api");

function mapSummary(row, profile) {
  return {
    id: row.id,
    routineId: row.routine_id,
    name: row.name,
    notes: row.notes,
    startedAt: row.started_at,
    endedAt: row.completed_at,
    completedAt: row.completed_at,
    durationSeconds: Number(row.duration_seconds),
    exerciseCount: Number(row.exercise_count),
    setCount: Number(row.set_count),
    volume: kilogramsToWeight(row.volume_kg, profile.weight_unit),
    totalVolume: kilogramsToWeight(row.volume_kg, profile.weight_unit),
    volumeUnit: profile.weight_unit,
    distance: metersToDistance(row.distance_meters, profile.distance_unit),
    distanceUnit: profile.distance_unit,
  };
}

// Newest first, with totals worked out in SQL. Pass an id to get just that one, or from/to to get
// the ones started in that stretch of time.
async function loadSummaries(sql, userId, profile, limit, { id = null, from = null, to = null } = {}) {
  const rows = await sql`
    SELECT w.id, w.routine_id, w.name, w.notes, w.started_at, w.completed_at,
           EXTRACT(EPOCH FROM (w.completed_at - w.started_at))::integer AS duration_seconds,
           COUNT(DISTINCT we.id)::integer AS exercise_count,
           COUNT(ws.id)::integer AS set_count,
           COALESCE(SUM(ws.weight_kg * ws.reps) FILTER (WHERE ws.is_completed), 0) AS volume_kg,
           COALESCE(SUM(ws.distance_meters) FILTER (WHERE ws.is_completed), 0) AS distance_meters
    FROM tracker_workouts w
    LEFT JOIN tracker_workout_exercises we
      ON we.workout_id = w.id AND we.user_id = w.user_id
    LEFT JOIN tracker_workout_sets ws
      ON ws.workout_exercise_id = we.id AND ws.user_id = we.user_id
    WHERE w.user_id = ${userId}
      AND (${id}::uuid IS NULL OR w.id = ${id}::uuid)
      AND (${from}::timestamptz IS NULL OR w.started_at >= ${from}::timestamptz)
      AND (${to}::timestamptz IS NULL OR w.started_at < ${to}::timestamptz)
    GROUP BY w.id
    ORDER BY w.completed_at DESC
    LIMIT ${limit}
  `;
  return rows.map((row) => mapSummary(row, profile));
}

// Folds one-row-per-set results into exercises with nested sets. `unitsFor(row)` picks the display units.
function groupExercises(rows, unitsFor) {
  const exercises = new Map();
  for (const row of rows) {
    if (!exercises.has(row.workout_exercise_id)) {
      exercises.set(row.workout_exercise_id, {
        id: row.workout_exercise_id,
        exerciseId: row.exercise_id,
        name: row.exercise_name_snapshot,
        trackingType: exerciseTrackingTypeForApi(row.tracking_type_snapshot),
        position: row.exercise_position,
        notes: row.exercise_notes,
        sets: [],
      });
    }
    if (row.set_id) {
      const { weightUnit, distanceUnit } = unitsFor(row);
      exercises.get(row.workout_exercise_id).sets.push({
        id: row.set_id,
        position: row.set_number,
        setType: row.set_type,
        reps: row.reps,
        weight: kilogramsToWeight(row.weight_kg, weightUnit),
        weightUnit,
        durationSeconds: row.duration_seconds,
        distance: metersToDistance(row.distance_meters, distanceUnit),
        distanceUnit,
        rpe: row.rpe === null ? null : Number(row.rpe),
        completed: row.is_completed,
      });
    }
  }

  return Array.from(exercises.values());
}

// A single workout with every exercise and set, shown in the units it was logged in.
async function loadWorkout(sql, userId, profile, id) {
  const summaries = await loadSummaries(sql, userId, profile, 1, { id });
  if (!summaries.length) {
    return null;
  }

  const rows = await sql`
    SELECT we.id AS workout_exercise_id, we.exercise_id, we.position AS exercise_position,
           we.exercise_name_snapshot, we.tracking_type_snapshot, we.notes AS exercise_notes,
           ws.id AS set_id, ws.set_number, ws.set_type, ws.reps, ws.weight_kg,
           ws.duration_seconds, ws.distance_meters, ws.rpe, ws.is_completed,
           w.weight_unit_snapshot, w.distance_unit_snapshot
    FROM tracker_workout_exercises we
    JOIN tracker_workouts w ON w.id = we.workout_id AND w.user_id = we.user_id
    LEFT JOIN tracker_workout_sets ws
      ON ws.workout_exercise_id = we.id AND ws.user_id = we.user_id
    WHERE we.workout_id = ${id}::uuid AND we.user_id = ${userId}
    ORDER BY we.position, ws.set_number
  `;

  const exercises = groupExercises(rows, (row) => ({ weightUnit: row.weight_unit_snapshot, distanceUnit: row.distance_unit_snapshot }));

  return { ...summaries[0], exercises };
}

module.exports = {
  groupExercises,
  loadSummaries,
  loadWorkout,
};
