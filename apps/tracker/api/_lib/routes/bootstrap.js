// Everything the app needs on load, in one request.
const { getTrackerServices, noStore, requireUser } = require("../tracker-auth");
const {
  isDate,
  mapExercise,
  mapHabit,
  mapHabitEntry,
  mapProfile,
  methodNotAllowed,
  oneQueryValue,
  serverError,
} = require("../tracker-api");
const { loadRoutines, rowsToRoutines } = require("../tracker-routines");
const { groupExercises, loadSummaries } = require("../tracker-workouts");
const { loadItems, loadNoteSummaries, loadTasks } = require("../tracker-organizer");

// Exercises and sets for several workouts in one query, shown in the profile's current units.
async function loadWorkoutExercises(sql, userId, workoutIds, profile) {
  if (!workoutIds.length) {
    return new Map();
  }
  const rows = await sql`
    SELECT we.workout_id, we.id AS workout_exercise_id, we.exercise_id,
           we.position AS exercise_position, we.exercise_name_snapshot,
           we.tracking_type_snapshot, we.notes AS exercise_notes,
           ws.id AS set_id, ws.set_number, ws.set_type, ws.reps, ws.weight_kg,
           ws.duration_seconds, ws.distance_meters, ws.rpe, ws.is_completed
    FROM tracker_workout_exercises we
    LEFT JOIN tracker_workout_sets ws
      ON ws.workout_exercise_id = we.id AND ws.user_id = we.user_id
    WHERE we.user_id = ${userId} AND we.workout_id = ANY(${workoutIds}::uuid[])
    ORDER BY we.workout_id, we.position, ws.set_number
  `;
  const units = () => ({ weightUnit: profile.weight_unit, distanceUnit: profile.distance_unit });
  return new Map(workoutIds.map((id) => [id, groupExercises(rows.filter((row) => row.workout_id === id), units)]));
}

module.exports = async function handler(req, res) {
  noStore(res);
  if (req.method !== "GET") {
    return methodNotAllowed(res, ["GET"]);
  }

  const services = getTrackerServices(res);
  const userId = services && requireUser(req, res, services);
  if (!userId) {
    return;
  }

  try {
    const requestedFrom = oneQueryValue(req.query && req.query.from);
    const defaultFrom = new Date(Date.now() - 89 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const from = isDate(requestedFrom) ? requestedFrom : defaultFrom;

    const profileRows = await services.sql`
      SELECT display_name, timezone, weight_unit, distance_unit
      FROM tracker_users
      WHERE id = ${userId}
      LIMIT 1
    `;
    if (!profileRows.length) {
      return res.status(500).json({ error: "Your tracker profile is missing. Sign out and sign in again." });
    }
    const profileRow = profileRows[0];

    const [habitRows, entryRows, exerciseRows, routineRows, recentWorkouts, tasks, shopping, notes] = await Promise.all([
      services.sql`
        SELECT id, name, description, color, icon, tracking_type, unit, target_value,
               schedule_type, days_of_week, target_days_per_week, interval_count, interval_days,
               start_date, archived_at
        FROM tracker_habits
        WHERE user_id = ${userId}
        ORDER BY archived_at NULLS FIRST, created_at, name
      `,
      services.sql`
        SELECT e.id, e.habit_id, e.entry_date, e.value, e.status, e.note
        FROM tracker_habit_entries e
        JOIN tracker_habits h ON h.id = e.habit_id AND h.user_id = e.user_id
        WHERE e.user_id = ${userId}
          AND e.entry_date >= ${from}::date
        ORDER BY e.entry_date DESC
      `,
      services.sql`
        SELECT id, name, category, muscle_group, tracking_type
        FROM tracker_exercises
        WHERE user_id = ${userId} AND is_archived = FALSE
        ORDER BY category, name
      `,
      loadRoutines(services.sql, userId),
      loadSummaries(services.sql, userId, profileRow, 100),
      loadTasks(services.sql, userId),
      loadItems(services.sql, userId),
      loadNoteSummaries(services.sql, userId),
    ]);

    const entriesByHabit = new Map();
    for (const row of entryRows) {
      if (!entriesByHabit.has(row.habit_id)) {
        entriesByHabit.set(row.habit_id, []);
      }
      entriesByHabit.get(row.habit_id).push(mapHabitEntry(row));
    }

    // The last 30 days for the training totals, and never fewer than 12 sessions.
    const monthAgo = Date.now() - 31 * 24 * 60 * 60 * 1000;
    const workouts = recentWorkouts.filter((workout, index) => index < 12 || new Date(workout.completedAt) >= monthAgo);

    const detailsByWorkout = await loadWorkoutExercises(services.sql, userId, workouts.map((workout) => workout.id), profileRow);

    return res.status(200).json({
      profile: mapProfile(profileRow),
      habits: habitRows.map((row) => mapHabit(row, entriesByHabit.get(row.id) || [])),
      routines: rowsToRoutines(routineRows, profileRow),
      exercises: exerciseRows.map(mapExercise),
      workouts: workouts.map((workout) => ({ ...workout, exercises: detailsByWorkout.get(workout.id) || [] })),
      tasks,
      shopping,
      notes,
    });
  } catch (error) {
    return serverError(res, "tracker bootstrap error", error);
  }
};
