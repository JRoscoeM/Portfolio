// Changing the shopping lists.

import { app } from "../core/store.js";
import { commit, send } from "../core/sync.js";
import { makeUuid } from "../lib/format.js";
import { guessAisle } from "./rules.js";

const API = "/api/tracker/shopping";

export function findItem(id) {
  return app.state.shopping.find((item) => item.id === id);
}

function newItem({ list = "groceries", name, quantity = "", note = "", source = "" }) {
  return {
    id: makeUuid(), list, name: name.slice(0, 120), quantity: quantity.slice(0, 40), note, source,
    category: list === "groceries" ? guessAisle(name) : "",
    checkedAt: null, clearedAt: null, createdAt: new Date().toISOString(),
  };
}

export function addItems(entries) {
  if (!entries.length) return Promise.resolve(true);
  const items = entries.map(newItem);
  app.state.shopping.push(...items);
  return commit(`items:${items[0].id}`, () => send("POST", API, {
    items: items.map(({ id, list, name, quantity, category, note, source }) => ({ id, list, name, quantity, category, note, source })),
  }));
}

export function updateItem(id, changes) {
  const item = findItem(id);
  if (!item) return Promise.resolve(false);
  const { checked, ...fields } = changes;
  Object.assign(item, fields);
  if (checked !== undefined) item.checkedAt = checked ? new Date().toISOString() : null;
  return commit(`item:${id}`, () => send("PATCH", `${API}?id=${id}`, changes));
}

export function deleteItem(id) {
  app.state.shopping = app.state.shopping.filter((item) => item.id !== id);
  return commit(`item:${id}`, () => send("DELETE", `${API}?id=${id}`));
}

// Ticked items leave the list but are remembered, so they can be suggested next time.
export function clearChecked(list) {
  const now = new Date().toISOString();
  app.state.shopping.forEach((item) => {
    if (item.list === list && item.checkedAt && !item.clearedAt) item.clearedAt = now;
  });
  return commit(`clear:${list}`, () => send("POST", `${API}?action=clear&list=${list}`));
}
