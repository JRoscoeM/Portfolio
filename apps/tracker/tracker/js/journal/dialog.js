// The edit-entry dialog, including the "Add to calendar" buttons.

import { elements } from "../core/dom.js";
import { localDateKey } from "../lib/dates.js";
import { monthOptions } from "../lib/months.js";
import { deleteEntry, findEntry, updateEntry } from "./actions.js";
import { calendarStamp, calendarWarning, googleCalendarUrl, icsFile } from "./calendar.js";

const byId = (id) => document.getElementById(id);
let editingId = null;

function readForm() {
  const logDate = byId("entry-date").value || null;
  return {
    content: byId("entry-content").value.trim(),
    kind: byId("entry-kind").value,
    status: byId("entry-status").value,
    priority: byId("entry-priority").checked,
    logDate,
    logMonth: logDate ? null : byId("entry-month").value || null,
    dueDate: byId("entry-due-date").value || null,
    dueTime: byId("entry-due-date").value ? byId("entry-due-time").value.slice(0, 5) || null : null,
  };
}

// Warns as soon as the form stops matching what was sent to the calendar.
function syncCalendar() {
  const task = { ...findEntry(editingId), ...readForm() };
  byId("entry-calendar-warning").textContent = calendarWarning(task);
  byId("entry-calendar-buttons").querySelectorAll("button").forEach((button) => { button.disabled = !task.dueDate; });
}

// Opened from the calendar icon, the due date starts as the day the entry is on.
export function openEntryDialog(id, { calendar = false } = {}) {
  const task = findEntry(id);
  if (!task) return;
  editingId = id;
  byId("entry-content").value = task.content;
  byId("entry-kind").value = task.kind;
  byId("entry-status").value = task.status;
  byId("entry-priority").checked = task.priority;
  byId("entry-date").value = task.logDate || "";
  byId("entry-month").innerHTML = monthOptions(task.logMonth || "", "—");
  byId("entry-due-date").value = task.dueDate || (calendar ? task.logDate || "" : "");
  byId("entry-due-time").value = task.dueTime || "";
  byId("entry-error").textContent = "";
  syncCalendar();
  elements.entryDialog.showModal();
  if (calendar) {
    byId("entry-due-date").focus();
    byId("entry-calendar-buttons").scrollIntoView({ block: "nearest" });
  }
}

// Returns true when the form was good and the changes are on their way.
function save() {
  const task = findEntry(editingId);
  const changes = readForm();
  if (!task) return false;
  if (!changes.content || (!changes.logDate && !changes.logMonth)) {
    byId("entry-error").textContent = changes.content ? "Pick a day or a month." : "Write something first.";
    return false;
  }
  const changed = Object.fromEntries(Object.entries(changes).filter(([key, value]) => task[key] !== value));
  if (Object.keys(changed).length) updateEntry(editingId, changed);
  return true;
}

function addToCalendar(provider) {
  if (!save()) return;
  const task = findEntry(editingId);
  if (provider === "google") {
    window.open(googleCalendarUrl(task), "_blank", "noopener");
  } else {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([icsFile(task)], { type: "text/calendar" }));
    link.download = `daily-log-${task.dueDate || localDateKey()}.ics`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  updateEntry(editingId, { calendarAddedFor: calendarStamp(task) });
  syncCalendar();
}

export function setupEntryDialog() {
  byId("entry-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!save()) return;
    const warning = calendarWarning(findEntry(editingId));
    elements.entryDialog.close();
    if (warning) window.alert(warning);
  });
  ["entry-due-date", "entry-due-time", "entry-status"].forEach((id) => byId(id).addEventListener("input", syncCalendar));
  byId("entry-delete").addEventListener("click", () => {
    const task = findEntry(editingId);
    const extra = task?.calendarAddedFor ? "\n\nDaily Log can't remove the calendar event. Delete it in your calendar." : "";
    if (!window.confirm(`Delete this entry?${extra}`)) return;
    elements.entryDialog.close();
    deleteEntry(editingId);
  });
  document.querySelectorAll("[data-calendar]").forEach((button) => {
    button.addEventListener("click", () => addToCalendar(button.dataset.calendar));
  });
}
