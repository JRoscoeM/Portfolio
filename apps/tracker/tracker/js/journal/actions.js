// Changing journal entries: add, tick off, edit, migrate, delete.

import { toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { commit, send } from "../core/sync.js";
import { localDateKey } from "../lib/dates.js";
import { makeUuid } from "../lib/format.js";
import { calendarWarning } from "./calendar.js";
import { moveStatus } from "./rules.js";

const API = "/api/tracker/tasks";

export function findEntry(id) {
  return app.state.tasks.find((task) => task.id === id);
}

export function addEntry({ content, kind = "task", priority = false, logDate = null, logMonth = null }) {
  const task = {
    id: makeUuid(), kind, content, priority, status: "open", position: 0,
    logDate, logMonth: logDate ? null : logMonth,
    migratedFrom: null, dueDate: null, dueTime: null, calendarAddedFor: null,
    completedAt: null, createdAt: new Date().toISOString(),
  };
  app.state.tasks.push(task);
  return commit(`task:${task.id}`, () => send("POST", API, {
    id: task.id, kind, content, priority, logDate: task.logDate, logMonth: task.logMonth,
  }));
}

export function updateEntry(id, changes) {
  const task = findEntry(id);
  if (!task) return Promise.resolve(false);
  Object.assign(task, changes);
  if (changes.status) task.completedAt = changes.status === "done" ? task.completedAt || new Date().toISOString() : null;
  return commit(`task:${id}`, () => send("PATCH", `${API}?id=${id}`, changes));
}

export function toggleDone(id) {
  const task = findEntry(id);
  if (!task || task.kind === "note" || !["open", "done"].includes(task.status)) return;
  updateEntry(id, { status: task.status === "done" ? "open" : "done" });
  if (task.status === "done" && calendarWarning(task)) toast(calendarWarning(task));
}

export function deleteEntry(id) {
  const task = findEntry(id);
  if (!task) return;
  app.state.tasks = app.state.tasks.filter((item) => item !== task);
  commit(`task:${id}`, () => send("DELETE", `${API}?id=${id}`));
  toast(task.calendarAddedFor ? "Deleted. Daily Log can't remove the calendar event. Delete it in your calendar." : "Entry deleted.");
}

// The original stays where it was, marked > or <, and a fresh copy goes to the new day or month.
export function moveEntry(id, target) {
  const task = findEntry(id);
  if (!task || task.status !== "open") return;
  const logDate = target.logDate || null;
  const logMonth = logDate ? null : target.logMonth;
  const status = moveStatus({ logDate }, localDateKey());
  const copy = { ...task, id: makeUuid(), logDate, logMonth, migratedFrom: task.id, createdAt: new Date().toISOString() };
  task.status = status;
  app.state.tasks.push(copy);
  // Keyed on the original, so it waits for anything still saving there.
  commit(`task:${id}`, () => send("POST", `${API}?action=migrate&id=${id}`, { id: copy.id, logDate, logMonth, status }));
}
