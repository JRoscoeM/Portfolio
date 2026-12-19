// Reading routines back out of the database. Shared by /routines and /bootstrap so the two can't drift.
const { exerciseTrackingTypeForApi, kilogramsToWeight, metersToDistance } = require("./tracker-api");

// The query returns one row per routine exercise; this folds them back into nested routines.
function rowsToRoutines(rows, profile) {
  const routines = new Map();
  for (const row of rows) {
    if (!routines.has(row.routine_id)) {
      routines.set(row.routine_id, {
        id: row.routine_id,
        name: row.routine_name,
        description: row.routine_description,
        exercises: [],
      });
    }
    if (row.routine_exercise_id) {
      routines.get(row.routine_id).exercises.push({
        id: row.routine_exercise_id,
        exerciseId: row.exercise_id,
        name: row.exercise_name,
        trackingType: exerciseTrackingTypeForApi(row.tracking_type),
        position: row.position,
        notes: row.notes,
        targetSets: row.target_sets,
        targetRepsMin: row.target_reps_min,
        targetRepsMax: row.target_reps_max,
        targetWeight: kilogramsToWeight(row.target_weight_kg, profile.weight_unit),
        targetDurationSeconds: row.target_duration_seconds,
        targetDistance: metersToDistance(row.target_distance_meters, profile.distance_unit),
        restSeconds: row.target_rest_seconds,
      });
    }
  }
  return Array.from(routines.values());
}

// All active routines, or just one when routineId is given.
async function loadRoutines(sql, userId, routineId = null) {
  return sql`
    SELECT r.id AS routine_id, r.name AS routine_name, r.description AS routine_description,
           re.id AS routine_exercise_id, re.exercise_id, re.position, re.notes,
           re.target_sets, re.target_reps_min, re.target_reps_max,
           re.target_weight_kg, re.target_duration_seconds, re.target_distance_meters,
           re.target_rest_seconds,
           e.name AS exercise_name, e.tracking_type
    FROM tracker_routines r
    LEFT JOIN tracker_routine_exercises re
      ON re.routine_id = r.id AND re.user_id = r.user_id
    LEFT JOIN tracker_exercises e
      ON e.id = re.exercise_id AND e.user_id = re.user_id
    WHERE r.user_id = ${userId}
      AND r.is_archived = FALSE
      AND (${routineId}::uuid IS NULL OR r.id = ${routineId}::uuid)
    ORDER BY r.created_at, re.position
  `;
}

module.exports = {
  loadRoutines,
  rowsToRoutines,
};
