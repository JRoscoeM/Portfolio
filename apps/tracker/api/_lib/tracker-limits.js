// Sign-up is open and people can store free text, so every account gets a write rate and row caps.
const WRITES_PER_MINUTE = 120;
const ROW_LIMITS = {
  exercises: 500,
  habits: 200,
  notes: 500,
  routines: 100,
  shopping: 1000,
  tasks: 5000,
  workouts: 3000,
};

// One counter row per user, reset whenever the minute changes. Serverless has no shared memory, hence SQL.
async function allowWrite(sql, userId) {
  const rows = await sql`
    INSERT INTO tracker_rate_limits (user_id, window_start, writes)
    VALUES (${userId}, date_trunc('minute', NOW()), 1)
    ON CONFLICT (user_id) DO UPDATE SET
      writes = CASE WHEN tracker_rate_limits.window_start = EXCLUDED.window_start
                    THEN tracker_rate_limits.writes + 1 ELSE 1 END,
      window_start = EXCLUDED.window_start
    RETURNING writes
  `;
  return !rows.length || rows[0].writes <= WRITES_PER_MINUTE;
}

function countRows(sql, userId, resource) {
  switch (resource) {
    case "exercises": return sql`SELECT COUNT(*)::integer AS n FROM tracker_exercises WHERE user_id = ${userId}`;
    case "habits": return sql`SELECT COUNT(*)::integer AS n FROM tracker_habits WHERE user_id = ${userId}`;
    case "notes": return sql`SELECT COUNT(*)::integer AS n FROM tracker_notes WHERE user_id = ${userId}`;
    case "routines": return sql`SELECT COUNT(*)::integer AS n FROM tracker_routines WHERE user_id = ${userId}`;
    case "shopping": return sql`SELECT COUNT(*)::integer AS n FROM tracker_shopping_items WHERE user_id = ${userId}`;
    case "tasks": return sql`SELECT COUNT(*)::integer AS n FROM tracker_tasks WHERE user_id = ${userId}`;
    case "workouts": return sql`SELECT COUNT(*)::integer AS n FROM tracker_workouts WHERE user_id = ${userId}`;
    default: return null;
  }
}

async function roomToCreate(sql, userId, resource, adding = 1) {
  const query = countRows(sql, userId, resource);
  if (!query) {
    return true;
  }
  const rows = await query;
  return (rows[0]?.n || 0) + adding <= ROW_LIMITS[resource];
}

module.exports = { ROW_LIMITS, WRITES_PER_MINUTE, allowWrite, roomToCreate };
