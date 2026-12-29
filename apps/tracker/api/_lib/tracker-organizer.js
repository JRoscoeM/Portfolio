// Reading journal entries, shopping items, and notes. Shared by their routes and /bootstrap.
// Dates are selected as text so no driver gets a chance to shift them across a time zone.

function mapTask(row) {
  return {
    id: row.id,
    kind: row.kind,
    content: row.content,
    status: row.status,
    logDate: row.log_date,
    logMonth: row.log_month,
    priority: row.priority,
    position: row.position,
    migratedFrom: row.migrated_from,
    dueDate: row.due_date,
    dueTime: row.due_time,
    calendarAddedFor: row.calendar_added_for,
    completedAt: row.completed_at,
    createdAt: row.created_at,
  };
}

function mapItem(row) {
  return {
    id: row.id,
    list: row.list,
    name: row.name,
    quantity: row.quantity,
    category: row.category,
    note: row.note,
    source: row.source,
    checkedAt: row.checked_at,
    clearedAt: row.cleared_at,
    createdAt: row.created_at,
  };
}

// Without a body this is a list entry: a short preview stands in for the text.
function mapNote(row) {
  const note = {
    id: row.id,
    title: row.title,
    tags: row.tags || [],
    pinned: row.pinned,
    archived: Boolean(row.archived_at),
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    snippet: row.snippet ?? String(row.body || "").slice(0, 160),
  };
  if (row.body !== undefined) {
    note.body = row.body;
  }
  return note;
}

async function loadTasks(sql, userId) {
  const rows = await sql`
    SELECT id, kind, content, status, log_date::text AS log_date, log_month, priority, position, migrated_from,
           due_date::text AS due_date, due_time, calendar_added_for, completed_at, created_at
    FROM tracker_tasks
    WHERE user_id = ${userId}
    ORDER BY position, created_at
  `;
  return rows.map(mapTask);
}

async function loadItems(sql, userId) {
  const rows = await sql`
    SELECT id, list, name, quantity, category, note, source, checked_at, cleared_at, created_at
    FROM tracker_shopping_items
    WHERE user_id = ${userId}
    ORDER BY position, created_at
  `;
  return rows.map(mapItem);
}

async function loadNoteSummaries(sql, userId) {
  const rows = await sql`
    SELECT id, title, LEFT(body, 160) AS snippet, tags, pinned, archived_at, version, created_at, updated_at
    FROM tracker_notes
    WHERE user_id = ${userId}
    ORDER BY updated_at DESC
  `;
  return rows.map(mapNote);
}

module.exports = { loadItems, loadNoteSummaries, loadTasks, mapItem, mapNote, mapTask };
