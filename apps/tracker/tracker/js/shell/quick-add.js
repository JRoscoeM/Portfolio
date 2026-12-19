// The + button that's on every screen: a task, a grocery item, or a note in two taps.

import { elements, toast } from "../core/dom.js";
import { addEntry } from "../journal/actions.js";
import { parseRapid } from "../journal/rules.js";
import { localDateKey } from "../lib/dates.js";
import { newNote } from "../notes/editor.js";
import { addItems } from "../shopping/actions.js";
import { parseEntry } from "../shopping/rules.js";
import { navigate } from "./render.js";

const byId = (id) => document.getElementById(id);
const PLACEHOLDERS = { task: "Call the bank (o for an event, - for a note)", grocery: "2 lb chicken", note: "Note title" };
let type = "task";

function setType(next) {
  type = next;
  document.querySelectorAll("[data-quick-type]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.quickType === type);
    button.setAttribute("aria-pressed", String(button.dataset.quickType === type));
  });
  byId("quick-input").placeholder = PLACEHOLDERS[type];
  byId("quick-input").focus();
}

export function setupQuickAdd() {
  byId("quick-add").addEventListener("click", () => {
    byId("quick-input").value = "";
    elements.quickDialog.showModal();
    setType(type);
  });
  document.querySelectorAll("[data-quick-type]").forEach((button) => {
    button.addEventListener("click", () => setType(button.dataset.quickType));
  });
  byId("quick-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const text = byId("quick-input").value.trim();
    if (!text) return;
    elements.quickDialog.close();
    if (type === "note") {
      navigate(`notes/${newNote(text.slice(0, 200))}`);
    } else if (type === "grocery") {
      addItems([parseEntry(text)]);
      toast("Added to groceries.");
    } else {
      const entry = parseRapid(text);
      if (!entry.content) return;
      addEntry({ ...entry, logDate: localDateKey() });
      toast("Added to today's log.");
    }
  });
}
