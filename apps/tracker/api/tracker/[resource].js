// The one serverless function behind every /api/tracker/<resource> URL. Keeping it to one leaves plenty
// of room under Vercel's per-deployment function limit. Add a resource by adding it to ROUTES.
const { getTrackerServices, sessionUserId } = require("../_lib/tracker-auth");
const { allowWrite, roomToCreate } = require("../_lib/tracker-limits");
const { oneQueryValue, readBody, serverError } = require("../_lib/tracker-api");

const ROUTES = {
  auth: require("../_lib/routes/auth"),
  bootstrap: require("../_lib/routes/bootstrap"),
  exercises: require("../_lib/routes/exercises"),
  export: require("../_lib/routes/export"),
  "habit-entries": require("../_lib/routes/habit-entries"),
  habits: require("../_lib/routes/habits"),
  notes: require("../_lib/routes/notes"),
  routines: require("../_lib/routes/routines"),
  shopping: require("../_lib/routes/shopping"),
  tasks: require("../_lib/routes/tasks"),
  workouts: require("../_lib/routes/workouts"),
};

module.exports = async function router(req, res) {
  const resource = oneQueryValue(req.query && req.query.resource);
  if (!Object.hasOwn(ROUTES, resource)) {
    return res.status(404).json({ error: "Not found." });
  }

  // Signed-in writes are rate limited and capped. Anonymous requests fall through to the route's own 401.
  if (resource !== "auth" && req.method !== "GET") {
    const services = getTrackerServices(res);
    if (!services) {
      return;
    }
    const userId = sessionUserId(req, services.sessionSecret);
    if (userId) {
      try {
        if (!(await allowWrite(services.sql, userId))) {
          res.setHeader("Retry-After", "60");
          return res.status(429).json({ error: "Too many changes at once. Give it a minute." });
        }
        // Clearing a shopping list is a POST that adds nothing, and is how a full list gets emptied.
        const clearing = resource === "shopping" && oneQueryValue(req.query.action) === "clear";
        if (req.method === "POST" && !clearing) {
          const body = readBody(req) || {};
          const adding = Array.isArray(body.items) ? body.items.length : 1;
          if (!(await roomToCreate(services.sql, userId, resource, adding))) {
            return res.status(409).json({ error: "You've hit the storage limit for this. Delete some first." });
          }
        }
      } catch (error) {
        return serverError(res, "tracker limit check error", error);
      }
    }
  }

  return ROUTES[resource](req, res);
};
