// Shared page bits: cached elements, icons, toasts, and the summary tiles.

import { escapeHtml } from "../lib/format.js";

export const elements = {
  bootScreen: document.getElementById("boot-screen"),
  accessScreen: document.getElementById("access-screen"),
  app: document.getElementById("app"),
  loginError: document.getElementById("login-error"),
  modeLabel: document.getElementById("mode-label"),
  guestBadge: document.getElementById("guest-badge"),
  guestBanner: document.getElementById("guest-banner"),
  habitDialog: document.getElementById("habit-dialog"),
  habitForm: document.getElementById("habit-form"),
  routineDialog: document.getElementById("routine-dialog"),
  routineForm: document.getElementById("routine-form"),
  exerciseDialog: document.getElementById("exercise-dialog"),
  exerciseCreateDialog: document.getElementById("exercise-create-dialog"),
  exerciseCreateForm: document.getElementById("exercise-create-form"),
  restTimer: document.getElementById("rest-timer"),
  entryDialog: document.getElementById("entry-dialog"),
  itemDialog: document.getElementById("item-dialog"),
  habitDayDialog: document.getElementById("habit-day-dialog"),
  habitMonthDialog: document.getElementById("habit-month-dialog"),
  quickDialog: document.getElementById("quick-dialog"),
  moreDialog: document.getElementById("more-dialog"),
};

export function refreshIcons() {
  if (window.lucide) {
    window.lucide.createIcons({ attrs: { "stroke-width": 1.8 } });
  }
}

export function toast(message, isError = false) {
  const toastElement = document.createElement("div");
  toastElement.className = `toast${isError ? " is-error" : ""}`;
  toastElement.textContent = message;
  document.getElementById("toast-region").appendChild(toastElement);
  window.setTimeout(() => toastElement.remove(), 3600);
}

export function summaryMetric(icon, value, label, colorClass) {
  return `
    <div class="summary-metric">
      <span class="metric-icon ${colorClass}"><i data-lucide="${icon}" aria-hidden="true"></i></span>
      <div>
        <p class="metric-value">${escapeHtml(value)}</p>
        <p class="metric-label">${escapeHtml(label)}</p>
      </div>
    </div>`;
}
