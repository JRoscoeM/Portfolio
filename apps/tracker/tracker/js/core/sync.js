// Optimistic saves. Change app.state first, then call commit() with the request that makes it true.
// Saves to the same thing run in order, and we only reload from the server once nothing is left in flight,
// so a slow response can't overwrite something you changed since.

import { apiFetch } from "./api.js";
import { normalizeState, persistGuestState } from "./data.js";
import { toast } from "./dom.js";
import { app } from "./store.js";
import { renderAll } from "../shell/render.js";

const queues = new Map();
let pending = 0;
let changes = 0;

// Resolves true once saved, false if the server said no (the reload then puts the screen right).
export function commit(key, request) {
  renderAll();
  if (app.mode === "guest") {
    persistGuestState();
    return Promise.resolve(true);
  }
  pending += 1;
  changes += 1;
  const result = (queues.get(key) || Promise.resolve()).then(request).then(
    () => true,
    (error) => {
      if (error.status !== 401) toast(error.message, true);
      return false;
    },
  );
  queues.set(key, result);
  return result.then(async (saved) => {
    pending -= 1;
    if (!pending) {
      queues.clear();
      await refresh();
    }
    return saved;
  });
}

async function refresh() {
  const startedAt = changes;
  try {
    const data = await apiFetch("/api/tracker/bootstrap");
    if (startedAt === changes && app.mode === "owner") {
      app.state = normalizeState(data);
      renderAll();
    }
  } catch (error) {
    console.warn("Could not refresh after saving", error);
  }
}

// The usual JSON request.
export function send(method, url, body) {
  return apiFetch(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
}
