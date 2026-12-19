// Journal entries: tasks, events, and notes in the rapid log.
const crypto = require("node:crypto");
const { getTrackerServices, noStore, requireUser } = require("../tracker-auth");
const { cleanText, isDate, isUuid, methodNotAllowed, oneQueryValue, readBody, serverError } = require("../tracker-api");
const { loadTasks, mapTask } = require("../tracker-organizer");

const KINDS = new Set(["task", "event", "note"]);
const STATUSES = new Set(["open", "done", "migrated", "scheduled", "dropped"]);
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ADDED_FOR = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/;

// Merges the request over the current row (if any) and checks the result. Null means it's invalid.
function parseTask(body, current = {}) {
  const task = { kind: "task", status: "open", priority: false, position: 0, ...current };
  for (const key of ["kind", "content", "status", "logDate", "logMonth", "priority", "position", "migratedFrom", "dueDate", "dueTime", "calendarAddedFor"]) {
    if (body[key] !== undefined) {
      task[key] = body[key] === "" ? null : body[key];
    }
  }
  task.content = cleanText(task.content, 500, { required: true });
  task.logDate = task.logDate || null;
  task.logMonth = task.logDate ? null : task.logMonth || null;
  task.dueDate = task.dueDate || null;
  task.dueTime = task.dueDate ? task.dueTime || null : null;
  task.migratedFrom = task.migratedFrom || null;
  task.calendarAddedFor = task.calendarAddedFor || null;

  const valid =
    task.content && KINDS.has(task.kind) && STATUSES.has(task.status) && typeof task.priority === "boolean" &&
    Number.isInteger(task.position) && Math.abs(task.position) < 1e9 &&
    (task.logDate ? isDate(task.logDate) : MONTH.test(task.logMonth || "")) &&
    (!task.dueDate || isDate(task.dueDate)) && (!task.dueTime || TIME.test(task.dueTime)) &&
    (!task.migratedFrom || isUuid(task.migratedFrom)) &&
    (!task.calendarAddedFor || ADDED_FOR.test(task.calendarAddedFor));
  return valid ? task : null;
}

async function findTask(sql, userId, id) {
  const rows = await sql`
    SELECT id, kind, content, status, log_date::text AS log_date, log_month, priority, position, migrated_from,
           due_date::text AS due_date, due_time, calendar_added_for, completed_at, created_at
    FROM tracker_tasks
    WHERE id = ${id}::uuid AND user_id = ${userId}
  `;
  return rows[0] ? mapTask(rows[0]) : null;
}

// Marks the original as moved and writes the copy in one statement, so you can't end up with half of it.
async function migrate(req, res, sql, userId, id) {
  const body = readBody(req) || {};
  const newId = body.id === undefined ? crypto.randomUUID() : body.id;
  const logDate = body.logDate || null;
  const logMonth = logDate ? null : body.logMonth || null;
  const status = body.status;
  if (!isUuid(newId) || !(logDate ? isDate(logDate) : MONTH.test(logMonth || "")) ||
      !["migrated", "scheduled"].includes(status)) {
    return res.status(400).json({ error: "Invalid migration details." });
  }
  const rows = await sql`
    WITH original AS (
      UPDATE tracker_tasks SET status = ${status}, updated_at = NOW()
      WHERE id = ${id}::uuid AND user_id = ${userId} AND status = 'open'
      RETURNING *
    )
    INSERT INTO tracker_tasks (id, user_id, kind, content, log_date, log_month, priority, migrated_from, due_date, due_time, calendar_added_for)
    SELECT ${newId}::uuid, user_id, kind, content, ${logDate}::date, ${logMonth}, priority, id, due_date, due_time, calendar_added_for
    FROM original
    RETURNING id
  `;
  if (!rows.length) {
    return res.status(404).json({ error: "That entry is no longer open." });
  }
  return res.status(201).json({ task: await findTask(sql, userId, newId) });
}

module.exports = async function handler(req, res) {
  noStore(res);
  if (!["GET", "POST", "PATCH", "DELETE"].includes(req.method)) {
    return methodNotAllowed(res, ["GET", "POST", "PATCH", "DELETE"]);
  }
  const services = getTrackerServices(res);
  const userId = services && requireUser(req, res, services);
  if (!userId) {
    return;
  }
  const { sql } = services;

  try {
    if (req.method === "GET") {
      return res.status(200).json({ tasks: await loadTasks(sql, userId) });
    }

    const query = req.query || {};
    const id = oneQueryValue(query.id);
    const migrating = req.method === "POST" && oneQueryValue(query.action) === "migrate";

    if (req.method === "POST" && !migrating) {
      const body = readBody(req) || {};
      const task = parseTask(body);
      const taskId = body.id === undefined ? crypto.randomUUID() : body.id;
      if (!task || !isUuid(taskId)) {
        return res.status(400).json({ error: "Invalid journal entry." });
      }
      await sql`
        INSERT INTO tracker_tasks (id, user_id, kind, content, status, log_date, log_month, priority, position, due_date, due_time, calendar_added_for, completed_at)
        VALUES (${taskId}::uuid, ${userId}, ${task.kind}, ${task.content}, ${task.status}, ${task.logDate}::date, ${task.logMonth},
                ${task.priority}, ${task.position}, ${task.dueDate}::date, ${task.dueTime}, ${task.calendarAddedFor},
                CASE WHEN ${task.status} = 'done' THEN NOW() END)
      `;
      return res.status(201).json({ task: await findTask(sql, userId, taskId) });
    }

    if (!isUuid(id)) {
      return res.status(400).json({ error: "A valid entry id is required." });
    }
    if (migrating) {
      return await migrate(req, res, sql, userId, id);
    }
    const current = await findTask(sql, userId, id);
    if (!current) {
      return res.status(404).json({ error: "Entry not found." });
    }
    if (req.method === "DELETE") {
      await sql`DELETE FROM tracker_tasks WHERE id = ${id}::uuid AND user_id = ${userId}`;
      return res.status(200).json({ ok: true, id });
    }

    const task = parseTask(readBody(req) || {}, current);
    if (!task) {
      return res.status(400).json({ error: "Invalid journal entry." });
    }
    await sql`
      UPDATE tracker_tasks
      SET kind = ${task.kind}, content = ${task.content}, status = ${task.status}, log_date = ${task.logDate}::date,
          log_month = ${task.logMonth}, priority = ${task.priority}, position = ${task.position},
          due_date = ${task.dueDate}::date, due_time = ${task.dueTime}, calendar_added_for = ${task.calendarAddedFor},
          completed_at = CASE WHEN ${task.status} = 'done' THEN COALESCE(completed_at, NOW()) END, updated_at = NOW()
      WHERE id = ${id}::uuid AND user_id = ${userId}
    `;
    return res.status(200).json({ task: await findTask(sql, userId, id) });
  } catch (error) {
    if (error && error.code === "23505") {
      return res.status(409).json({ error: "That entry already exists." });
    }
    return serverError(res, "tracker tasks error", error);
  }
};

module.exports.parseTask = parseTask;
