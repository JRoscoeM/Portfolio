// Finished workouts: history, details, and saving a new one.
const crypto = require("node:crypto");
const { getTrackerServices, noStore, requireUser } = require("../tracker-auth");
const {
  cleanText,
  distanceToMeters,
  finiteNumber,
  isUuid,
  methodNotAllowed,
  oneQueryValue,
  parseTimestamp,
  poundsToKilograms,
  readBody,
  serverError,
} = require("../tracker-api");
const { loadSummaries, loadWorkout } = require("../tracker-workouts");

const SET_TYPES = new Set(["warmup", "working", "drop", "failure", "cooldown"]);
const WEIGHT_UNITS = new Set(["lb", "kg"]);
const DISTANCE_UNITS = new Set(["mi", "km"]);
const MAX_RANGE_MS = 32 * 24 * 60 * 60 * 1000; // a month, and a bit for clock changes

function parseSet(raw, fallbackPosition, profile) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const position = finiteNumber(raw.position ?? raw.setNumber ?? fallbackPosition, { minimum: 1, maximum: 100, integer: true });
  const setType = raw.setType || "working";
  const reps = finiteNumber(raw.reps, { minimum: 0, maximum: 10000, integer: true });
  const weight = finiteNumber(raw.weight, { minimum: 0, maximum: 100000 });
  const durationSeconds = finiteNumber(raw.durationSeconds, { minimum: 0, maximum: 604800, integer: true });
  const distance = finiteNumber(raw.distance, { minimum: 0, maximum: 100000 });
  const rpe = finiteNumber(raw.rpe, { minimum: 0, maximum: 10 });
  const completed = raw.completed === undefined ? true : raw.completed;
  const weightUnit = raw.weightUnit || profile.weight_unit;
  const distanceUnit = raw.distanceUnit || profile.distance_unit;

  if (position === undefined || !SET_TYPES.has(setType) || reps === undefined || weight === undefined ||
      durationSeconds === undefined || distance === undefined || rpe === undefined ||
      typeof completed !== "boolean" || !WEIGHT_UNITS.has(weightUnit) || !DISTANCE_UNITS.has(distanceUnit) ||
      (reps === null && weight === null && durationSeconds === null && distance === null)) {
    return null;
  }

  return {
    id: crypto.randomUUID(),
    position,
    setType,
    reps,
    weightKg: poundsToKilograms(weight, weightUnit),
    durationSeconds,
    distanceMeters: distanceToMeters(distance, distanceUnit),
    rpe,
    completed,
  };
}

module.exports = async function handler(req, res) {
  noStore(res);
  if (!["GET", "POST"].includes(req.method)) {
    return methodNotAllowed(res, ["GET", "POST"]);
  }

  const services = getTrackerServices(res);
  const userId = services && requireUser(req, res, services);
  if (!userId) {
    return;
  }

  try {
    const profileRows = await services.sql`
      SELECT weight_unit, distance_unit
      FROM tracker_users
      WHERE id = ${userId}
      LIMIT 1
    `;
    if (!profileRows.length) {
      return res.status(500).json({ error: "Your tracker profile is missing. Sign out and sign in again." });
    }
    const profile = profileRows[0];

    if (req.method === "GET") {
      const id = oneQueryValue(req.query && req.query.id);
      if (id !== undefined) {
        if (!isUuid(id)) {
          return res.status(400).json({ error: "A valid workout id is required." });
        }
        const workout = await loadWorkout(services.sql, userId, profile, id);
        return workout
          ? res.status(200).json({ workout })
          : res.status(404).json({ error: "Workout not found." });
      }
      const requestedFrom = oneQueryValue(req.query && req.query.from);
      const requestedTo = oneQueryValue(req.query && req.query.to);
      if (requestedFrom !== undefined || requestedTo !== undefined) {
        const from = parseTimestamp(requestedFrom);
        const to = parseTimestamp(requestedTo);
        const length = new Date(to) - new Date(from);
        if (!from || !to || length <= 0 || length > MAX_RANGE_MS) {
          return res.status(400).json({ error: "Invalid history dates." });
        }
        const workouts = await loadSummaries(services.sql, userId, profile, 500, { from, to });
        return res.status(200).json({ workouts });
      }
      const requestedLimit = finiteNumber(oneQueryValue(req.query && req.query.limit) ?? 20, {
        minimum: 1,
        maximum: 50,
        integer: true,
      });
      if (requestedLimit === undefined) {
        return res.status(400).json({ error: "Invalid history limit." });
      }
      const workouts = await loadSummaries(services.sql, userId, profile, requestedLimit);
      return res.status(200).json({ workouts });
    }

    const body = readBody(req);
    const name = body && cleanText(body.name, 100, { required: true });
    const notes = body && cleanText(body.notes, 2000);
    const startedAt = body && parseTimestamp(body.startedAt);
    const endedAt = body && parseTimestamp(body.endedAt || body.completedAt);
    const routineId = body && (body.routineId || null);
    const exercises = body && body.exercises;

    if (!body || !name || notes === undefined ||
        !startedAt || !endedAt || new Date(endedAt) < new Date(startedAt) ||
        (routineId !== null && !isUuid(routineId)) || !Array.isArray(exercises) ||
        exercises.length < 1 || exercises.length > 40) {
      return res.status(400).json({ error: "Invalid completed workout details." });
    }

    if (routineId) {
      const routineRows = await services.sql`
        SELECT id FROM tracker_routines
        WHERE id = ${routineId}::uuid AND user_id = ${userId} AND is_archived = FALSE
        LIMIT 1
      `;
      if (!routineRows.length) {
        return res.status(400).json({ error: "Routine is unavailable." });
      }
    }

    const parsedExercises = [];
    const exercisePositions = new Set();
    for (let index = 0; index < exercises.length; index += 1) {
      const item = exercises[index];
      const position = item && finiteNumber(item.position ?? index + 1, { minimum: 1, maximum: 100, integer: true });
      const exerciseNotes = item && cleanText(item.notes, 1000);
      if (!item || !isUuid(item.exerciseId) || position === undefined || exercisePositions.has(position) ||
          exerciseNotes === undefined ||
          !Array.isArray(item.sets) || item.sets.length < 1 || item.sets.length > 50) {
        return res.status(400).json({ error: `Invalid workout exercise at position ${index + 1}.` });
      }
      exercisePositions.add(position);

      const sets = item.sets.map((set, setIndex) => parseSet(set, setIndex + 1, profile));
      const setPositions = new Set(sets.filter(Boolean).map((set) => set.position));
      if (sets.some((set) => !set) || setPositions.size !== sets.length) {
        return res.status(400).json({ error: `Invalid set data for workout exercise at position ${position}.` });
      }
      parsedExercises.push({
        id: crypto.randomUUID(),
        exerciseId: item.exerciseId,
        position,
        notes: exerciseNotes,
        sets,
      });
    }

    const exerciseIds = Array.from(new Set(parsedExercises.map((item) => item.exerciseId)));
    const catalogRows = await services.sql`
      SELECT id, name, tracking_type
      FROM tracker_exercises
      WHERE user_id = ${userId} AND is_archived = FALSE AND id = ANY(${exerciseIds}::uuid[])
    `;
    if (catalogRows.length !== exerciseIds.length) {
      return res.status(400).json({ error: "One or more exercises are unavailable." });
    }
    const catalog = new Map(catalogRows.map((row) => [row.id, row]));

    const workoutId = crypto.randomUUID();
    const queries = [
      services.sql`
        INSERT INTO tracker_workouts (
          id, user_id, routine_id, name, notes, started_at, completed_at,
          weight_unit_snapshot, distance_unit_snapshot
        ) VALUES (
          ${workoutId}::uuid, ${userId}, ${routineId}::uuid, ${name}, ${notes},
          ${startedAt}::timestamptz, ${endedAt}::timestamptz,
          ${profile.weight_unit}, ${profile.distance_unit}
        )
      `,
      ...parsedExercises.map((item) => {
        const definition = catalog.get(item.exerciseId);
        return services.sql`
          INSERT INTO tracker_workout_exercises (
            id, user_id, workout_id, exercise_id, position,
            exercise_name_snapshot, tracking_type_snapshot, notes
          ) VALUES (
            ${item.id}::uuid, ${userId}, ${workoutId}::uuid, ${item.exerciseId}::uuid,
            ${item.position}, ${definition.name}, ${definition.tracking_type}, ${item.notes}
          )
        `;
      }),
      ...parsedExercises.flatMap((item) => item.sets.map((set) => services.sql`
        INSERT INTO tracker_workout_sets (
          id, user_id, workout_exercise_id, set_number, set_type, reps,
          weight_kg, duration_seconds, distance_meters, rpe, is_completed
        ) VALUES (
          ${set.id}::uuid, ${userId}, ${item.id}::uuid, ${set.position}, ${set.setType},
          ${set.reps}, ${set.weightKg}, ${set.durationSeconds}, ${set.distanceMeters},
          ${set.rpe}, ${set.completed}
        )
      `)),
    ];
    await services.sql.transaction(queries);

    const workout = await loadWorkout(services.sql, userId, profile, workoutId);
    return res.status(201).json({ workout });
  } catch (error) {
    return serverError(res, "tracker workouts error", error);
  }
};
