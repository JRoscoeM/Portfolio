// One line of the rapid log. Used by the journal and by Today.

import { dayLabel, monthLabel } from "../lib/months.js";
import { escapeHtml } from "../lib/format.js";
import { calendarWarning } from "./calendar.js";
import { bullet } from "./rules.js";

export function entryRow(task, { showDate = false, showComplete = true } = {}) {
  const id = escapeHtml(task.id);
  const tickable = task.kind !== "note" && (task.status === "open" || task.status === "done");
  const state = { done: "done", migrated: "migrated", scheduled: "scheduled", dropped: "dropped" }[task.status] || "open";
  const details = [
    showDate && (task.logDate ? dayLabel(task.logDate) : monthLabel(task.logMonth)),
    task.dueDate && `Due ${dayLabel(task.dueDate)}${task.dueTime ? ` ${task.dueTime}` : ""}`,
  ].filter(Boolean).join(" · ");
  const label = task.kind === "note" ? `Note: ${task.content}` : `${task.status === "done" ? "Reopen" : "Complete"} ${task.content}`;
  return `
    <li class="entry is-${state} is-kind-${escapeHtml(task.kind)}">
      <span class="entry-priority" aria-hidden="true">${task.priority ? "*" : ""}</span>
      <button class="entry-bullet" type="button" data-action="toggle-entry" data-id="${id}" aria-label="${escapeHtml(label)}"${tickable ? "" : " disabled"}>${escapeHtml(bullet(task))}</button>
      <button class="entry-body" type="button" data-action="edit-entry" data-id="${id}">
        <span class="entry-content">${task.priority ? '<span class="visually-hidden">Priority: </span>' : ""}${escapeHtml(task.content)}</span>
        ${details ? `<span class="entry-meta">${escapeHtml(details)}</span>` : ""}
        ${calendarWarning(task) ? '<span class="entry-meta entry-warning">Calendar copy is out of date</span>' : ""}
      </button>
      ${task.kind !== "note" && task.status === "open" ? `<button class="entry-calendar" type="button" data-action="calendar-entry" data-id="${id}" aria-label="Add ${escapeHtml(task.content)} to a calendar" title="Add to calendar"><i data-lucide="calendar-plus" aria-hidden="true"></i></button>` : ""}
      ${tickable && showComplete ? `<button class="entry-complete" type="button" data-action="toggle-entry" data-id="${id}" aria-label="${escapeHtml(label)}" title="${task.status === "done" ? "Completed. Click to reopen" : "Mark complete"}"><i data-lucide="check" aria-hidden="true"></i></button>` : ""}
    </li>`;
}

export function entryList(tasks, emptyText, options) {
  return tasks.length
    ? `<ul class="entry-list">${tasks.map((task) => entryRow(task, options)).join("")}</ul>`
    : `<p class="empty-line">${escapeHtml(emptyText)}</p>`;
}
