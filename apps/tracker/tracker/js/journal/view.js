// The Journal screen: daily, monthly, and future logs, plus the migration review.

import { toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { dateFromKey, localDateKey, shiftDate } from "../lib/dates.js";
import { escapeHtml } from "../lib/format.js";
import { dayLabel, monthLabel, monthOptions, shiftMonth } from "../lib/months.js";
import { navigate } from "../shell/render.js";
import { addEntry, moveEntry, toggleDone, updateEntry } from "./actions.js";
import { entryList, entryRow } from "./entry-row.js";
import { entriesForDay, futureLog, monthLog, parseRapid, reviewQueue } from "./rules.js";

const route = { tab: "daily", day: "", month: "" };
const byId = (id) => document.getElementById(id);

const currentDay = () => route.day || localDateKey();
const currentMonth = () => route.month || localDateKey().slice(0, 7);

export function showJournal(sub, param) {
  route.tab = ["monthly", "future"].includes(sub) ? sub : "daily";
  route.day = route.tab === "daily" && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : "";
  route.month = route.tab === "monthly" && /^\d{4}-\d{2}$/.test(param) ? param : "";
  byId("month-entry-date").value = "";
  byId("future-entry-month").innerHTML = monthOptions();
}

export function renderJournal() {
  document.querySelectorAll("[data-journal-tab]").forEach((link) => {
    const active = link.dataset.journalTab === route.tab;
    link.classList.toggle("is-active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  ["daily", "monthly", "future"].forEach((tab) => byId(`journal-${tab}`).classList.toggle("is-hidden", tab !== route.tab));
  if (route.tab === "daily") renderDaily();
  else if (route.tab === "monthly") renderMonthly();
  else renderFuture();
}

function renderDaily() {
  const day = currentDay();
  byId("day-title").textContent = day === localDateKey() ? `Today · ${dayLabel(day)}` : dayLabel(day);
  byId("day-entries").innerHTML = entryList(entriesForDay(app.state.tasks, day), "Nothing logged. Type below and press Enter.");
  const queue = day === localDateKey() ? reviewQueue(app.state.tasks, day) : [];
  byId("review").classList.toggle("is-hidden", !queue.length);
  byId("review-list").innerHTML = queue.map((task) => `
    <li class="review-item">
      <ul class="entry-list">${entryRow(task, { showDate: true, showComplete: false })}</ul>
      <div class="review-actions">
        <button class="text-button" type="button" data-action="review-complete" data-id="${escapeHtml(task.id)}">Complete</button>
        <button class="text-button" type="button" data-action="review-today" data-id="${escapeHtml(task.id)}">Move to today</button>
        <label class="review-date">Schedule <input type="date" min="${localDateKey(shiftDate(new Date(), 1))}" data-review-date="${escapeHtml(task.id)}" /></label>
        <button class="text-button is-quiet" type="button" data-action="review-drop" data-id="${escapeHtml(task.id)}" title="Not going to do it. Crosses it out without completing it">Drop</button>
      </div>
    </li>`).join("");
}

function renderMonthly() {
  const month = currentMonth();
  byId("month-title").textContent = monthLabel(month);
  const { days, undated } = monthLog(app.state.tasks, month);
  const dated = [...days].map(([day, tasks]) => `
    <section class="month-day">
      <h3><a href="#/journal/daily/${day}">${escapeHtml(dayLabel(day))}</a></h3>
      ${entryList(tasks, "")}
    </section>`).join("");
  const loose = undated.length ? `<section class="month-day"><h3>Sometime this month</h3>${entryList(undated, "")}</section>` : "";
  byId("month-entries").innerHTML = loose + dated || '<p class="empty-line">Nothing this month yet.</p>';
  const input = byId("month-entry-date");
  input.min = `${month}-01`;
  input.max = localDateKey(shiftDate(dateFromKey(`${shiftMonth(month, 1)}-01`), -1));
  if (!input.value.startsWith(month)) {
    input.value = month === localDateKey().slice(0, 7) ? localDateKey() : `${month}-01`;
  }
}

function renderFuture() {
  const months = [...futureLog(app.state.tasks, localDateKey())];
  byId("future-entries").innerHTML = months.map(([month, tasks]) => `
    <section class="month-day"><h3>${escapeHtml(monthLabel(month))}</h3>${entryList(tasks, "")}</section>`).join("")
    || '<p class="empty-line">Nothing parked for later months.</p>';
}

// Reads a rapid-log form, adds the entry, and leaves the cursor ready for the next one.
function submitEntry(event, target) {
  event.preventDefault();
  const input = event.target.querySelector("input[type='text']");
  const entry = parseRapid(input.value);
  if (!entry.content) return;
  addEntry({ ...entry, ...target() });
  input.value = "";
  input.focus();
}

export function setupJournal() {
  byId("day-form").addEventListener("submit", (event) => submitEntry(event, () => ({ logDate: currentDay() })));
  byId("month-form").addEventListener("submit", (event) => submitEntry(event, () => ({
    logDate: byId("month-entry-date").value || `${currentMonth()}-01`,
  })));
  byId("future-form").addEventListener("submit", (event) => submitEntry(event, () => ({
    logMonth: byId("future-entry-month").value,
  })));
  byId("review-list").addEventListener("change", (event) => {
    const input = event.target.closest("[data-review-date]");
    if (input && input.value > localDateKey()) moveEntry(input.dataset.reviewDate, { logDate: input.value });
  });
}

export const journalActions = {
  "journal-help": () => document.getElementById("help-dialog").showModal(),
  "review-complete": ({ id }) => {
    toast("Marked complete.");
    toggleDone(id);
  },
  "review-today": ({ id }) => moveEntry(id, { logDate: localDateKey() }),
  "review-drop": ({ id }) => updateEntry(id, { status: "dropped" }),
  "day-prev": () => navigate(`journal/daily/${localDateKey(shiftDate(dateFromKey(currentDay()), -1))}`),
  "day-next": () => navigate(`journal/daily/${localDateKey(shiftDate(dateFromKey(currentDay()), 1))}`),
  "day-today": () => navigate("journal/daily"),
  "month-prev": () => navigate(`journal/monthly/${shiftMonth(currentMonth(), -1)}`),
  "month-next": () => navigate(`journal/monthly/${shiftMonth(currentMonth(), 1)}`),
};
