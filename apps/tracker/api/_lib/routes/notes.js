// Long-term notes. Bodies are only sent one note at a time; saves must name the version they started from.
const crypto = require("node:crypto");
const { getTrackerServices, noStore, requireUser } = require("../tracker-auth");
const { isUuid, methodNotAllowed, oneQueryValue, readBody, serverError } = require("../tracker-api");
const { loadNoteSummaries, mapNote } = require("../tracker-organizer");

function parseNote(body, current = {}) {
  const note = { title: "", body: "", tags: [], pinned: false, archived: false, ...current };
  for (const key of ["title", "body", "tags", "pinned", "archived"]) {
    if (body[key] !== undefined) {
      note[key] = body[key];
    }
  }
  if (typeof note.title !== "string" || note.title.length > 200 || typeof note.body !== "string" || note.body.length > 50000 ||
      !Array.isArray(note.tags) || note.tags.length > 10 ||
      !note.tags.every((tag) => typeof tag === "string" && tag.trim() && tag.length <= 30) ||
      typeof note.pinned !== "boolean" || typeof note.archived !== "boolean") {
    return null;
  }
  return { ...note, title: note.title.trim(), tags: [...new Set(note.tags.map((tag) => tag.trim().toLowerCase()))] };
}

async function findNote(sql, userId, id) {
  const rows = await sql`
    SELECT id, title, body, tags, pinned, archived_at, version, created_at, updated_at
    FROM tracker_notes
    WHERE id = ${id}::uuid AND user_id = ${userId}
  `;
  return rows[0] ? mapNote(rows[0]) : null;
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
    const query = req.query || {};
    const id = oneQueryValue(query.id);

    if (req.method === "GET") {
      if (id !== undefined) {
        const note = isUuid(id) && (await findNote(sql, userId, id));
        return note ? res.status(200).json({ note }) : res.status(404).json({ error: "Note not found." });
      }
      const search = String(oneQueryValue(query.q) || "").trim().slice(0, 100);
      if (!search) {
        return res.status(200).json({ notes: await loadNoteSummaries(sql, userId) });
      }
      // Escape LIKE's wildcards so searching for "50%" means just that.
      const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      const rows = await sql`
        SELECT id FROM tracker_notes
        WHERE user_id = ${userId}
          AND (title ILIKE ${pattern} OR body ILIKE ${pattern} OR array_to_string(tags, ' ') ILIKE ${pattern})
      `;
      return res.status(200).json({ ids: rows.map((row) => row.id) });
    }

    if (req.method === "POST") {
      const body = readBody(req) || {};
      const note = parseNote(body);
      const noteId = body.id === undefined ? crypto.randomUUID() : body.id;
      if (!note || !isUuid(noteId)) {
        return res.status(400).json({ error: "Invalid note." });
      }
      await sql`
        INSERT INTO tracker_notes (id, user_id, title, body, tags, pinned)
        VALUES (${noteId}::uuid, ${userId}, ${note.title}, ${note.body}, ${note.tags}::text[], ${note.pinned})
      `;
      return res.status(201).json({ note: await findNote(sql, userId, noteId) });
    }

    if (!isUuid(id)) {
      return res.status(400).json({ error: "A valid note id is required." });
    }
    const current = await findNote(sql, userId, id);
    if (!current) {
      return res.status(404).json({ error: "Note not found." });
    }
    if (req.method === "DELETE") {
      await sql`DELETE FROM tracker_notes WHERE id = ${id}::uuid AND user_id = ${userId}`;
      return res.status(200).json({ ok: true, id });
    }

    const body = readBody(req) || {};
    const note = parseNote(body, current);
    if (!note || !Number.isInteger(body.version)) {
      return res.status(400).json({ error: "Invalid note." });
    }
    const rows = await sql`
      UPDATE tracker_notes
      SET title = ${note.title}, body = ${note.body}, tags = ${note.tags}::text[], pinned = ${note.pinned},
          archived_at = CASE WHEN ${note.archived}::boolean THEN COALESCE(archived_at, NOW()) END,
          version = version + 1, updated_at = NOW()
      WHERE id = ${id}::uuid AND user_id = ${userId} AND version = ${body.version}
      RETURNING id
    `;
    if (!rows.length) {
      return res.status(409).json({ error: "This note was changed somewhere else.", note: await findNote(sql, userId, id) });
    }
    return res.status(200).json({ note: await findNote(sql, userId, id) });
  } catch (error) {
    if (error && error.code === "23505") {
      return res.status(409).json({ error: "That note already exists." });
    }
    return serverError(res, "tracker notes error", error);
  }
};
