// The habit week: every habit by name, Sunday to Saturday, with what's done and what's still ahead.
// It's drawn at the top of the Habits tab and under History, and opens two dialogs: one day, or one habit's month.

import { displayColor } from "../core/constants.js";
import { elements, refreshIcons } from "../core/dom.js";
import { app } from "../core/store.js";
import { entriesAreLoaded, loadEntriesFrom } from "../core/sync.js";
import { dateFromKey, localDateKey, shiftDate, startOfWeek } from "../lib/dates.js";
import { escapeHtml, formatNumber, plural } from "../lib/format.js";
import { dayLabel, monthDays, monthLabel, shiftMonth } from "../lib/months.js";
import { navigate } from "../shell/render.js";
import { toggleHabit } from "./entries.js";
import { dayScore, habitDayState, habitEntry, habitGoal, habitScheduleLabel, habitStart, habitWindow, monthSummary } from "./schedule.js";

const WEEKS_AHEAD = 4;
const STATE_LABELS = { done: "done", partial: "partly done", missed: "missed", todo: "to do", open: "any day", off: "not scheduled" };
const view = { week: "", day: "", dayHabit: "", monthHabit: "", month: "" };
let loadFailed = false;

const byId = (id) => document.getElementById(id);
const weekKey = (date) => localDateKey(startOfWeek(date));
const activeHabits = () => app.state.habits.filter((habit) => !habit.archivedAt);
const currentWeek = () => view.week || weekKey(new Date());
const addDays = (key, amount) => localDateKey(shiftDate(dateFromKey(key), amount));
const shortDate = (key) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(dateFromKey(key));

function firstWeek() {
  return weekKey(dateFromKey(activeHabits().map((habit) => habitStart(habit)).sort()[0] || localDateKey()));
}

export function showHabitWeek(param) {
  const today = localDateKey();
  let week = "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(param) && localDateKey(dateFromKey(param)) === param) {
    const latest = addDays(weekKey(new Date()), WEEKS_AHEAD * 7);
    week = [[weekKey(dateFromKey(param)), firstWeek()].sort()[1], latest].sort()[0];
  }
  view.week = week === weekKey(dateFromKey(today)) ? "" : week;
  load(currentWeek());
}

// Older entries come in when you page back to them. A flexible goal can reach further back than the week on screen.
async function load(firstDay) {
  const habits = activeHabits();
  const from = habits.map((habit) => habitWindow(habit, dateFromKey(firstDay))?.start || firstDay).concat(firstDay).sort()[0];
  if (entriesAreLoaded(from)) return;
  loadFailed = false;
  loadFailed = !(await loadEntriesFrom(from));
  if (app.state) renderHabitWeek();
}

function loadingLine(firstDay) {
  if (entriesAreLoaded(firstDay)) return "";
  return loadFailed
    ? '<p class="empty-line">Couldn\'t load these days. <button class="text-button" type="button" data-action="habit-week-retry">Try again</button></p>'
    : '<p class="empty-line">Loading habits…</p>';
}

// Redrawing replaces the button that was just pressed, so put the focus back on its replacement.
function redraw(host, html) {
  const focused = host.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
  host.innerHTML = html;
  if (!focused?.action) return;
  [...host.querySelectorAll(`[data-action="${focused.action}"]`)]
    .find((item) => item.dataset.id === focused.id && item.dataset.date === focused.date)?.focus({ preventScroll: true });
}

function amount(value) {
  return Number(value) >= 1000
    ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value)
    : formatNumber(value, 1);
}

const icon = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const STATE_ICONS = { done: icon("check"), missed: icon("x") };

// The same circle as the habit checks on Today: filled when done, a ring that fills up when partly done.
function dot(state, content = STATE_ICONS[state] || "", progress = 0) {
  return `<span class="habit-dot is-${state}"${progress ? ` style="--progress:${Math.round(progress * 100)}%"` : ""}>${content}</span>`;
}

function dayDot(habit, key, state) {
  if (state === "off" || (state === "open" && key > localDateKey())) return "";
  if (state !== "partial") return dot(state);
  const { value } = habitEntry(habit, key);
  return dot(state, amount(value), Math.min(1, value / habit.targetValue));
}

const measured = (habit) => habit.trackingType !== "boolean";
const unitOf = (habit) => habit.unit || (habit.trackingType === "duration" ? "min" : "");
const target = (habit) => `${formatNumber(habit.targetValue, 1)} ${unitOf(habit)}`.trim();

function weekCell(habit, key) {
  const today = localDateKey();
  const state = habitDayState(habit, key, today);
  const classes = `week-mark is-${state}${key > today ? " is-ahead" : ""}`;
  const label = `${habit.name}, ${dayLabel(key)}: ${STATE_LABELS[state]}`;
  const cell = state === "off" || key > today
    ? `<span class="${classes}"${state === "off" ? "" : ` role="img" aria-label="${escapeHtml(label)}"`}>${dayDot(habit, key, state)}</span>`
    : `<button class="${classes}" type="button" data-action="habit-cell" data-id="${escapeHtml(habit.id)}" data-date="${key}" aria-label="${escapeHtml(label)}">${dayDot(habit, key, state)}</button>`;
  return `<td class="${key === today ? "is-today" : ""}">${cell}</td>`;
}

// "1 of 2", plus the last day when the goal doesn't line up with the week.
function goalProgress(habit, lastDay) {
  const goal = habitWindow(habit, dateFromKey(lastDay));
  return `${goal.done} of ${goal.count}${goal.unit === "week" ? "" : ` by ${shortDate(goal.end)}`}`;
}

function weekRow(habit, days) {
  const details = [measured(habit) && target(habit), habitGoal(habit) && goalProgress(habit, days[6])].filter(Boolean).join(" · ");
  return `
    <tr style="--habit-color:${displayColor(habit.color)}">
      <th scope="row"><button class="week-habit" type="button" data-action="habit-month" data-id="${escapeHtml(habit.id)}" title="See the month">
        ${escapeHtml(habit.name)}${details ? `<small>${escapeHtml(details)}</small>` : ""}
      </button></th>
      ${days.map((key) => weekCell(habit, key)).join("")}
    </tr>`;
}

function weekTable(days) {
  const habits = activeHabits();
  const today = localDateKey();
  const fixed = habits.filter((habit) => !habitGoal(habit));
  const flexible = habits.filter((habit) => habitGoal(habit));
  const column = (key) => (key === today ? "is-today" : "");
  return `
    <table class="habit-week-table">
      <caption class="visually-hidden">Habits for ${escapeHtml(dayLabel(days[0]))} to ${escapeHtml(dayLabel(days[6]))}</caption>
      <thead><tr><td></td>${days.map((key) => `
        <th scope="col" class="${column(key)}"><button class="week-day-button" type="button" data-action="habit-day" data-date="${key}" aria-label="${escapeHtml(dayLabel(key))}: see the list">
          ${new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(dateFromKey(key))}<strong>${dateFromKey(key).getDate()}</strong>
        </button></th>`).join("")}</tr></thead>
      <tbody>${fixed.map((habit) => weekRow(habit, days)).join("")}</tbody>
      ${flexible.length ? `<tbody><tr class="week-group"><th colspan="8" scope="rowgroup">Any day</th></tr>${flexible.map((habit) => weekRow(habit, days)).join("")}</tbody>` : ""}
      <tfoot><tr><th scope="row">Done</th>${days.map((key) => {
        const score = dayScore(habits, key, today);
        const text = key > today ? `${score.due || ""}` : score.due ? `${score.done}/${score.due}` : "";
        return `<td class="${column(key)}"${key > today && score.due ? ` title="${score.due} to do"` : ""}>${text}${key > today && score.due ? '<span class="visually-hidden"> to do</span>' : ""}</td>`;
      }).join("")}</tr></tfoot>
    </table>
    <p class="week-legend">
      <span>${dot("done")} Done</span><span>${dot("partial", "", 0.6)} Partly done</span><span>${dot("missed")} Missed</span><span>${dot("todo")} To do</span>
      <span>Days ahead show how many are due.</span>
    </p>`;
}

function weekHtml() {
  const week = currentWeek();
  const days = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const thisWeek = weekKey(new Date());
  if (!activeHabits().length) {
    return '<div class="empty-state"><p>No habits yet.</p><button class="text-button" type="button" data-action="new-habit">Create a habit</button></div>';
  }
  return `
    <div class="week-nav">
      <button class="icon-button" type="button" data-action="habit-week-prev" aria-label="Previous week"${week <= firstWeek() ? " disabled" : ""}><i data-lucide="chevron-left" aria-hidden="true"></i></button>
      <h3 aria-live="polite">${shortDate(days[0])} – ${shortDate(days[6])}${week.slice(0, 4) === thisWeek.slice(0, 4) ? "" : `, ${days[6].slice(0, 4)}`}</h3>
      <button class="icon-button" type="button" data-action="habit-week-next" aria-label="Next week"${week >= addDays(thisWeek, WEEKS_AHEAD * 7) ? " disabled" : ""}><i data-lucide="chevron-right" aria-hidden="true"></i></button>
      ${week === thisWeek ? "" : '<button class="text-button" type="button" data-action="habit-week-today">This week</button>'}
    </div>
    ${loadingLine(week) || weekTable(days)}`;
}

function dayRow(habit, key) {
  const today = localDateKey();
  const id = escapeHtml(habit.id);
  const name = escapeHtml(habit.name);
  const complete = habitDayState(habit, key, today) === "done";
  const editable = key <= today;
  const value = `${formatNumber(habitEntry(habit, key)?.value || 0, 1)} / ${target(habit)}`;
  const button = (action, label, icon, className) => `<button class="${className}" type="button" data-action="${action}" data-id="${id}" data-date="${key}" aria-label="${label} ${name}"><i data-lucide="${icon}" aria-hidden="true"></i></button>`;
  return `
    <article class="habit-row ${complete ? "is-complete" : ""}" style="--habit-color:${displayColor(habit.color)}">
      ${editable ? button("toggle-habit", complete ? "Undo" : "Complete", "check", "habit-check") : `<span class="week-mark is-ahead">${dot("todo")}</span>`}
      <div class="habit-main">
        <p class="habit-name">${name}</p>
        <span class="habit-meta">${escapeHtml(habitGoal(habit) ? `Any day · ${goalProgress(habit, key)}` : habit.description || habitScheduleLabel(habit))}</span>
      </div>
      ${!measured(habit) ? "" : editable
        ? `<div class="habit-progress">${button("habit-decrement", "Decrease", "minus", "stepper-button")}<span class="progress-value">${escapeHtml(value)}</span>${button("habit-increment", "Increase", "plus", "stepper-button")}</div>`
        : `<div class="habit-progress habit-meta">${escapeHtml(target(habit))}</div>`}
    </article>`;
}

function renderDay() {
  if (!elements.habitDayDialog.open) return;
  const today = localDateKey();
  // A flexible habit that has already met its goal isn't something to remember for a later day.
  const listed = (habit) => {
    const goal = view.day > today && habitWindow(habit, dateFromKey(view.day));
    return habitDayState(habit, view.day, today) !== "off" && !(goal && goal.done >= goal.count);
  };
  const habits = activeHabits().filter((habit) => (view.dayHabit ? habit.id === view.dayHabit : listed(habit)));
  const score = dayScore(habits, view.day, today);
  const anyDay = habits.length - score.due;
  byId("habit-day-title").textContent = dayLabel(view.day);
  byId("habit-day-summary").textContent = view.dayHabit ? "" : view.day > today ? `${score.due} scheduled${anyDay ? ` · ${anyDay} any day` : ""}` : `${score.done} of ${score.due} done`;
  redraw(byId("habit-day-list"), habits.map((habit) => dayRow(habit, view.day)).join("") || '<p class="empty-line">Nothing scheduled.</p>');
}

function openDay(day, habitId = "") {
  Object.assign(view, { day, dayHabit: habitId });
  elements.habitDayDialog.showModal();
  renderHabitWeek();
}

function monthCell(habit, key) {
  const today = localDateKey();
  const state = habitDayState(habit, key, today);
  const number = dateFromKey(key).getDate();
  const ahead = key > today ? " is-ahead" : "";
  const value = Number(habitEntry(habit, key)?.value || 0);
  const mark = key > today || state === "off" || state === "open" ? "" : measured(habit) && value ? amount(value) : STATE_ICONS[state] || "";
  return `<button class="habit-month-day is-${state}${ahead}${key === today ? " is-today" : ""}" type="button" data-action="habit-open-week" data-date="${key}" aria-label="${escapeHtml(`${dayLabel(key)}: ${STATE_LABELS[state]}${value && measured(habit) ? `, ${formatNumber(value, 1)} ${unitOf(habit)}` : ""}`)}">${number}<span>${mark}</span></button>`;
}

function renderMonth() {
  if (!elements.habitMonthDialog.open) return;
  const habit = app.state.habits.find((item) => item.id === view.monthHabit);
  if (!habit) {
    elements.habitMonthDialog.close();
    return;
  }
  const today = localDateKey();
  byId("habit-month-name").textContent = habit.name;
  byId("habit-month-schedule").textContent = [habitScheduleLabel(habit), measured(habit) && target(habit)].filter(Boolean).join(" · ");
  byId("habit-month-title").textContent = monthLabel(view.month);
  byId("habit-month-prev").disabled = view.month <= habitStart(habit).slice(0, 7);
  byId("habit-month-next").disabled = view.month >= today.slice(0, 7);
  const { blanks, days } = monthDays(view.month);
  const waiting = loadingLine(days[0] < habitStart(habit) ? habitStart(habit) : days[0]);
  const grid = byId("habit-month-grid");
  grid.style.setProperty("--habit-color", displayColor(habit.color));
  redraw(grid, waiting ? "" : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((name) => `<span class="calendar-weekday" aria-hidden="true">${name}</span>`).join("") +
    '<span class="calendar-blank"></span>'.repeat(blanks) + days.map((key) => monthCell(habit, key)).join(""));
  if (waiting) {
    byId("habit-month-summary").innerHTML = waiting;
    return;
  }
  const summary = monthSummary(habit, days, today);
  byId("habit-month-summary").innerHTML = summary.windows
    ? `<p>${summary.due ? `Goal met in ${summary.done} of ${plural(summary.due, summary.unit)}` : `No finished ${summary.unit}s yet`}</p><ul class="goal-list">${summary.windows.map((goal) => `<li class="${goal.done >= goal.count ? "is-met" : ""}">${shortDate(goal.start)}${goal.start === goal.end ? "" : ` – ${shortDate(goal.end)}`}: ${goal.done}/${goal.count}</li>`).join("")}</ul>`
    : `<p>Done ${summary.done} of ${plural(summary.due, "day")}</p>`;
}

function showMonth(month) {
  view.month = month;
  load(`${month}-01`);
  renderHabitWeek();
}

export function renderHabitWeek() {
  document.querySelectorAll("[data-habit-week]").forEach((host) => redraw(host, weekHtml()));
  renderDay();
  renderMonth();
  refreshIcons();
}

function goToWeek(week) {
  navigate(`${app.activeView === "history" ? "history/habits" : "habits"}${week ? `/${week}` : ""}`);
}

export const habitWeekActions = {
  "habit-week-prev": () => goToWeek(addDays(currentWeek(), -7)),
  "habit-week-next": () => goToWeek(addDays(currentWeek(), 7)),
  "habit-week-today": () => goToWeek(""),
  "habit-week-retry": () => {
    load(elements.habitMonthDialog.open ? `${view.month}-01` : currentWeek());
    renderHabitWeek();
  },
  // Yes/no habits tick straight from the grid. Amounts need the - and + buttons.
  "habit-cell": ({ id, date }) => {
    const habit = app.state.habits.find((item) => item.id === id);
    if (habit && measured(habit)) openDay(date, id);
    else toggleHabit(id, date);
  },
  "habit-day": ({ date }) => openDay(date),
  "habit-month": ({ id }) => {
    view.monthHabit = id;
    elements.habitMonthDialog.showModal();
    // Open on the month being looked at, but never one that hasn't started.
    showMonth([currentWeek().slice(0, 7), localDateKey().slice(0, 7)].sort()[0]);
  },
  "habit-month-prev": () => showMonth(shiftMonth(view.month, -1)),
  "habit-month-next": () => showMonth(shiftMonth(view.month, 1)),
  "habit-open-week": ({ date }) => {
    elements.habitMonthDialog.close();
    goToWeek(weekKey(dateFromKey(date)));
  },
};
