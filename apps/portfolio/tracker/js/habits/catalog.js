// The Habits tab.

import { COLOR_OPTIONS } from "../core/constants.js";
import { refreshIcons } from "../core/dom.js";
import { app } from "../core/store.js";
import {
  calculateStreak,
  completionRate,
  completionRateLabel,
  habitEntry,
  habitGoal,
  habitScheduleLabel,
  isHabitComplete,
} from "./schedule.js";
import { localDateKey, shiftDate } from "../lib/dates.js";
import { escapeHtml } from "../lib/format.js";

let habitFilter = "active";

export function renderHabitCatalog() {
  const container = document.getElementById("habit-catalog");
  if (!container || !app.state) {
    return;
  }
  const showArchived = habitFilter === "archived";
  const habits = app.state.habits.filter((habit) => Boolean(habit.archivedAt) === showArchived);
  document.getElementById("habit-count").textContent = `${habits.length} ${habits.length === 1 ? "habit" : "habits"}`;
  if (!habits.length) {
    container.innerHTML = `<div class="empty-state"><p>${showArchived ? "No archived habits." : "Start with one habit you want to see every day."}</p>${showArchived ? "" : '<button class="text-button" type="button" data-action="new-habit">Create a habit</button>'}</div>`;
    return;
  }
  container.innerHTML = habits.map((habit) => {
    const weekCells = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = shiftDate(new Date(), -offset);
      weekCells.push(`<span class="mini-day ${isHabitComplete(habit, habitEntry(habit, localDateKey(date))) ? "is-done" : ""}" title="${localDateKey(date)}"></span>`);
    }
    return `
      <article class="habit-card" style="--habit-color:${escapeHtml(habit.color || COLOR_OPTIONS[0])}">
        <div class="habit-card-header">
          <div>
            <h3>${escapeHtml(habit.name)}</h3>
            <p>${escapeHtml(habitScheduleLabel(habit))}</p>
          </div>
          <button class="icon-button" type="button" data-action="edit-habit" data-id="${escapeHtml(habit.id)}" aria-label="Edit ${escapeHtml(habit.name)}" title="Edit habit">
            <i data-lucide="pencil" aria-hidden="true"></i>
          </button>
        </div>
        <div class="habit-card-stats">
          <div><strong>${calculateStreak(habit)}</strong><span>${habitGoal(habit) ? `${habitGoal(habit).unit} streak` : "current streak"}</span></div>
          <div><strong>${completionRate(habit)}%</strong><span>${completionRateLabel(habit)}</span></div>
          <div class="mini-week" aria-label="Last seven days">${weekCells.join("")}</div>
        </div>
      </article>`;
  }).join("");
  refreshIcons();
}

export function setHabitFilter(selected) {
  habitFilter = selected.dataset.habitFilter;
  document.querySelectorAll("[data-habit-filter]").forEach((button) => {
    button.classList.toggle("is-active", button === selected);
  });
  renderHabitCatalog();
}
