// Optimistic saves. Change app.state first, then call commit() with the request that makes it true.
// Saves to the same thing run in order, and we only reload from the server once nothing is left in flight,
// so a slow response can't overwrite something you changed since.

import { apiFetch } from "./api.js";
import { dateFromKey, daysAgo, localDateKey, shiftDate } from "../lib/dates.js";
import { fetchOwnerData, habitHistory, persistGuestState } from "./data.js";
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
    const { state, from } = await fetchOwnerData();
    if (startedAt === changes && app.mode === "owner") {
      app.state = state;
      habitHistory.loaded = from;
      renderAll();
    }
  } catch (error) {
    console.warn("Could not refresh", error);
    return false;
  }
  return true;
}

// One day inside the server's default, so a browser a day behind UTC never counts on a day it didn't get.
export function entriesAreLoaded(dateKey) {
  return app.mode !== "owner" || dateKey >= (habitHistory.loaded || daysAgo(88));
}

// Resolves false if the older entries couldn't be fetched.
export async function loadEntriesFrom(dateKey) {
  if (!habitHistory.wanted || dateKey < habitHistory.wanted) {
    // A couple of months at a time, so paging back isn't one request per week.
    habitHistory.wanted = localDateKey(shiftDate(dateFromKey(dateKey), -60));
  }
  // If something is saving, the refresh that follows it picks this up.
  return pending ? true : refresh();
}

// The usual JSON request.
export function send(method, url, body) {
  return apiFetch(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
}
