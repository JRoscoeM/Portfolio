// The three shopping lists: groceries, buy it, and think about it.
const crypto = require("node:crypto");
const { getTrackerServices, noStore, requireUser } = require("../tracker-auth");
const { cleanText, isUuid, methodNotAllowed, oneQueryValue, readBody, serverError } = require("../tracker-api");
const { loadItems, mapItem } = require("../tracker-organizer");

const LISTS = new Set(["groceries", "buy", "think"]);
const FIELDS = { name: 120, quantity: 40, category: 40, note: 500, source: 120 };
const SUGGESTION_HISTORY = 200;

function parseItem(body, current = {}) {
  const item = { list: "groceries", checkedAt: null, clearedAt: null, ...current };
  if (body.list !== undefined) {
    item.list = body.list;
  }
  for (const [key, maximum] of Object.entries(FIELDS)) {
    const raw = body[key] === undefined ? item[key] : body[key];
    item[key] = cleanText(raw, maximum, { required: key === "name" });
    if (item[key] === undefined) {
      return null;
    }
  }
  if (body.checked !== undefined) {
    item.checkedAt = body.checked ? item.checkedAt || new Date().toISOString() : null;
  }
  return LISTS.has(item.list) ? item : null;
}

async function findItem(sql, userId, id) {
  const rows = await sql`
    SELECT id, list, name, quantity, category, note, source, checked_at, cleared_at, created_at
    FROM tracker_shopping_items
    WHERE id = ${id}::uuid AND user_id = ${userId}
  `;
  return rows[0] ? mapItem(rows[0]) : null;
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
      return res.status(200).json({ items: await loadItems(sql, userId) });
    }
    const query = req.query || {};

    // Hide ticked items. They're kept for suggestions, up to a point.
    if (req.method === "POST" && oneQueryValue(query.action) === "clear") {
      const list = oneQueryValue(query.list);
      if (!LISTS.has(list)) {
        return res.status(400).json({ error: "Unknown list." });
      }
      await sql.transaction([
        sql`
          UPDATE tracker_shopping_items SET cleared_at = NOW(), updated_at = NOW()
          WHERE user_id = ${userId} AND list = ${list} AND checked_at IS NOT NULL AND cleared_at IS NULL
        `,
        sql`
          DELETE FROM tracker_shopping_items WHERE id IN (
            SELECT id FROM tracker_shopping_items
            WHERE user_id = ${userId} AND cleared_at IS NOT NULL
            ORDER BY cleared_at DESC OFFSET ${SUGGESTION_HISTORY}
          )
        `,
      ]);
      return res.status(200).json({ ok: true });
    }

    if (req.method === "POST") {
      const body = readBody(req) || {};
      const incoming = Array.isArray(body.items) ? body.items : [body];
      if (!incoming.length || incoming.length > 100) {
        return res.status(400).json({ error: "Add between 1 and 100 items at a time." });
      }
      const items = incoming.map((raw) => {
        const item = raw && parseItem(raw);
        const id = raw?.id === undefined ? crypto.randomUUID() : raw.id;
        return item && isUuid(id) ? { ...item, id } : null;
      });
      if (items.some((item) => !item)) {
        return res.status(400).json({ error: "Invalid shopping item." });
      }
      await sql.transaction(items.map((item) => sql`
        INSERT INTO tracker_shopping_items (id, user_id, list, name, quantity, category, note, source, checked_at)
        VALUES (${item.id}::uuid, ${userId}, ${item.list}, ${item.name}, ${item.quantity}, ${item.category},
                ${item.note}, ${item.source}, ${item.checkedAt}::timestamptz)
      `));
      return res.status(201).json({ ids: items.map((item) => item.id) });
    }

    const id = oneQueryValue(query.id);
    if (!isUuid(id)) {
      return res.status(400).json({ error: "A valid item id is required." });
    }
    const current = await findItem(sql, userId, id);
    if (!current) {
      return res.status(404).json({ error: "Item not found." });
    }
    if (req.method === "DELETE") {
      await sql`DELETE FROM tracker_shopping_items WHERE id = ${id}::uuid AND user_id = ${userId}`;
      return res.status(200).json({ ok: true, id });
    }
    const item = parseItem(readBody(req) || {}, current);
    if (!item) {
      return res.status(400).json({ error: "Invalid shopping item." });
    }
    await sql`
      UPDATE tracker_shopping_items
      SET list = ${item.list}, name = ${item.name}, quantity = ${item.quantity}, category = ${item.category},
          note = ${item.note}, source = ${item.source}, checked_at = ${item.checkedAt}::timestamptz, updated_at = NOW()
      WHERE id = ${id}::uuid AND user_id = ${userId}
    `;
    return res.status(200).json({ item: await findItem(sql, userId, id) });
  } catch (error) {
    if (error && error.code === "23505") {
      return res.status(409).json({ error: "That item already exists." });
    }
    return serverError(res, "tracker shopping error", error);
  }
};
