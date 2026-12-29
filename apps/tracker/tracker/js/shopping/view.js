// The Shopping screen: three lists, the add box, and the item editor.

import { elements, toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { dayNumber } from "../lib/dates.js";
import { escapeHtml } from "../lib/format.js";
import { addItems, clearChecked, deleteItem, findItem, updateItem } from "./actions.js";
import { AISLES, LISTS, parseEntry, suggestions } from "./rules.js";

const byId = (id) => document.getElementById(id);
let currentList = "groceries";
let editingId = null;

export function showShoppingList(list) {
  if (list !== currentList) byId("item-name").value = "";
  currentList = LISTS[list] ? list : "groceries";
}

function age(item) {
  const days = dayNumber(new Date()) - dayNumber(new Date(item.createdAt));
  return days < 1 ? "Added today" : `Thinking for ${days} day${days === 1 ? "" : "s"}`;
}

function itemRow(item) {
  const id = escapeHtml(item.id);
  const meta = [item.note, item.source && `From ${item.source}`, item.list === "think" && !item.checkedAt && age(item)].filter(Boolean).join(" · ");
  return `
    <li class="item ${item.checkedAt ? "is-checked" : ""}">
      <button class="item-check" type="button" data-action="toggle-item" data-id="${id}" aria-pressed="${Boolean(item.checkedAt)}" aria-label="${item.checkedAt ? "Uncheck" : "Check off"} ${escapeHtml(item.name)}"><i data-lucide="check" aria-hidden="true"></i></button>
      <button class="item-body" type="button" data-action="edit-item" data-id="${id}">
        <span class="item-name">${escapeHtml(item.name)}</span>
        ${meta ? `<span class="entry-meta">${escapeHtml(meta)}</span>` : ""}
      </button>
      <span class="item-quantity">${escapeHtml(item.quantity || "")}</span>
    </li>`;
}

const group = (title, items) => `<section class="item-group">${title ? `<h3>${escapeHtml(title)}</h3>` : ""}<ul class="item-list">${items.map(itemRow).join("")}</ul></section>`;

export function renderShopping() {
  document.querySelectorAll("[data-shopping-tab]").forEach((link) => {
    const active = link.dataset.shoppingTab === currentList;
    link.classList.toggle("is-active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const items = app.state.shopping.filter((item) => item.list === currentList && !item.clearedAt);
  const open = items.filter((item) => !item.checkedAt);
  const checked = items.filter((item) => item.checkedAt);
  const groceries = currentList === "groceries";

  let html = "";
  if (!items.length) {
    html = `<p class="empty-line">${{ groceries: "The list is empty.", buy: "Nothing waiting to be bought.", think: "Nothing on your mind." }[currentList]}</p>`;
  } else if (groceries) {
    const aisle = (item) => (AISLES.includes(item.category) ? item.category : "Other");
    html = AISLES.map((name) => [name, open.filter((item) => aisle(item) === name)])
      .filter(([, list]) => list.length)
      .map(([name, list]) => group(name, list)).join("");
  } else if (open.length) {
    html = group("", open);
  }
  if (checked.length) {
    html += group(groceries ? "In the cart" : "Bought", checked) +
      '<button class="text-button" type="button" data-action="clear-checked">Clear checked</button>';
  }
  byId("item-list").innerHTML = html;
  byId("item-name").placeholder = groceries ? "Add an item, e.g. 2 lb chicken" : "Add an item";
  byId("item-note").classList.toggle("is-hidden", groceries);
  byId("item-suggestions").innerHTML = groceries
    ? suggestions(app.state.shopping).map((name) => `<option value="${escapeHtml(name)}"></option>`).join("")
    : "";
}

function openItemDialog(id) {
  const item = findItem(id);
  if (!item) return;
  editingId = id;
  byId("edit-item-name").value = item.name;
  byId("edit-item-quantity").value = item.quantity || "";
  byId("edit-item-list").value = item.list;
  byId("edit-item-aisle").innerHTML = AISLES.map((aisle) => `<option${aisle === (item.category || "Other") ? " selected" : ""}>${escapeHtml(aisle)}</option>`).join("");
  byId("edit-item-note").value = item.note || "";
  byId("edit-item-aisle-field").classList.toggle("is-hidden", item.list !== "groceries");
  elements.itemDialog.showModal();
}

export function setupShopping() {
  byId("item-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const text = byId("item-name").value;
    const entry = currentList === "groceries" ? parseEntry(text) : { name: text.trim() };
    if (!entry.name) return;
    addItems([{ ...entry, list: currentList, note: currentList === "groceries" ? "" : byId("item-note").value.trim() }]);
    byId("item-form").reset();
    byId("item-name").focus();
  });
  byId("edit-item-list").addEventListener("change", (event) => {
    byId("edit-item-aisle-field").classList.toggle("is-hidden", event.target.value !== "groceries");
  });
  byId("item-edit-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = byId("edit-item-name").value.trim();
    if (!name) return;
    const list = byId("edit-item-list").value;
    const moved = findItem(editingId)?.list !== list;
    updateItem(editingId, {
      name,
      list,
      quantity: byId("edit-item-quantity").value.trim(),
      note: byId("edit-item-note").value.trim(),
      category: list === "groceries" ? byId("edit-item-aisle").value : "",
    });
    elements.itemDialog.close();
    if (moved) toast(`Moved to ${LISTS[list]}.`);
  });
  byId("edit-item-delete").addEventListener("click", () => {
    elements.itemDialog.close();
    deleteItem(editingId);
  });
}

export const shoppingActions = {
  "toggle-item": ({ id }) => {
    const item = findItem(id);
    if (item) updateItem(id, { checked: !item.checkedAt });
  },
  "edit-item": ({ id }) => openItemDialog(id),
  "clear-checked": () => clearChecked(currentList),
};
