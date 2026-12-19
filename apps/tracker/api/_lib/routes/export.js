// Everything you've stored, as one JSON document.
const { getTrackerServices, noStore, requireUser } = require("../tracker-auth");
const { methodNotAllowed, serverError } = require("../tracker-api");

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
  const { sql } = services;

  try {
    const tables = {
      profile: sql`SELECT * FROM tracker_users WHERE id = ${userId}`,
      habits: sql`SELECT * FROM tracker_habits WHERE user_id = ${userId}`,
      habitEntries: sql`SELECT * FROM tracker_habit_entries WHERE user_id = ${userId}`,
      exercises: sql`SELECT * FROM tracker_exercises WHERE user_id = ${userId}`,
      routines: sql`SELECT * FROM tracker_routines WHERE user_id = ${userId}`,
      routineExercises: sql`SELECT * FROM tracker_routine_exercises WHERE user_id = ${userId}`,
      workouts: sql`SELECT * FROM tracker_workouts WHERE user_id = ${userId}`,
      workoutExercises: sql`SELECT * FROM tracker_workout_exercises WHERE user_id = ${userId}`,
      workoutSets: sql`SELECT * FROM tracker_workout_sets WHERE user_id = ${userId}`,
      tasks: sql`SELECT * FROM tracker_tasks WHERE user_id = ${userId}`,
      shoppingItems: sql`SELECT * FROM tracker_shopping_items WHERE user_id = ${userId}`,
      notes: sql`SELECT * FROM tracker_notes WHERE user_id = ${userId}`,
    };
    const results = await Promise.all(Object.values(tables));
    const data = Object.fromEntries(Object.keys(tables).map((name, index) => [
      name,
      results[index].map(({ user_id: _owner, ...row }) => row),
    ]));
    return res.status(200).json({ exportedAt: new Date().toISOString(), ...data });
  } catch (error) {
    return serverError(res, "tracker export error", error);
  }
};
