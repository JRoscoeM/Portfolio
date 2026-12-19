// Ingredients sent over from Group Cookbook. You review them first; nothing is saved until you say so.

import { toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { escapeHtml } from "../lib/format.js";
import { navigate } from "../shell/render.js";
import { addItems, updateItem } from "./actions.js";
import { planImport, readImport } from "./rules.js";

// Held in sessionStorage so it survives signing in.
const KEY = "daily-log-import";
const byId = (id) => document.getElementById(id);

export function stashImport(data) {
  window.sessionStorage.setItem(KEY, data);
}

export function hasPendingImport() {
  return Boolean(window.sessionStorage.getItem(KEY));
}

export function showImport(visible) {
  const pending = visible ? readImport(window.sessionStorage.getItem(KEY)) : null;
  byId("import-panel").classList.toggle("is-hidden", !pending);
  if (visible && !pending) {
    if (hasPendingImport()) toast("That ingredient list couldn't be read.", true);
    window.sessionStorage.removeItem(KEY);
  }
  if (!pending) return;
  byId("import-title").textContent = `Add ingredients from ${pending.recipe}`;
  byId("import-list").innerHTML = pending.items.map((item, index) => `
    <label class="import-item">
      <input type="checkbox" value="${index}" checked />
      <span>${escapeHtml(item.name)}</span>
      <span class="item-quantity">${escapeHtml(item.quantity)}</span>
    </label>`).join("");
}

function finish() {
  window.sessionStorage.removeItem(KEY);
  byId("import-panel").classList.add("is-hidden");
  navigate("shopping/groceries");
}

export function setupImport() {
  byId("import-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const pending = readImport(window.sessionStorage.getItem(KEY));
    if (!pending) return finish();
    const chosen = [...byId("import-list").querySelectorAll("input:checked")].map((input) => pending.items[Number(input.value)]);
    const plan = planImport(app.state.shopping, chosen);
    plan.updates.forEach(({ id, quantity }) => updateItem(id, { quantity }));
    addItems(plan.adds.map((item) => ({ ...item, source: pending.recipe })));
    toast(chosen.length ? `Added ${chosen.length} ingredient${chosen.length === 1 ? "" : "s"}.` : "Nothing added.");
    return finish();
  });
  byId("import-cancel").addEventListener("click", finish);
}
