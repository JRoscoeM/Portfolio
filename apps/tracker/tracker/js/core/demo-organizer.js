// Guest demo content for the journal, shopping lists, and notes. Dates are relative to today.

import { daysAgo, isoAgo, localDateKey, shiftDate } from "../lib/dates.js";
import { shiftMonth } from "../lib/months.js";

export function buildOrganizerDemo() {
  const later = (days) => localDateKey(shiftDate(new Date(), days));
  const task = (id, content, extra = {}) => ({
    id: `demo-task-${id}`, kind: "task", content, status: "open", priority: false, position: 0,
    logDate: daysAgo(0), logMonth: null, migratedFrom: null, dueDate: null, dueTime: null,
    calendarAddedFor: null, completedAt: null, createdAt: isoAgo(0, 8 + (id % 10)), ...extra,
  });
  const done = (ago) => ({ status: "done", logDate: daysAgo(ago), completedAt: isoAgo(ago, 12) });
  const tasks = [
    task(1, "Finish the lab write-up", { priority: true, dueDate: later(2), dueTime: "17:00" }),
    task(2, "Dentist at 3pm", { kind: "event" }),
    task(3, "Call mom back"),
    task(4, "Morning walk felt great, keep doing it", { kind: "note" }),
    task(5, "Submit timesheet", done(0)),
    task(6, "Renew library books", { logDate: daysAgo(1) }),
    task(7, "Email the landlord about the faucet", { logDate: daysAgo(2) }),
    task(8, "Change the air filter", done(1)),
    task(9, "Book train tickets", done(3)),
    task(10, "Friend's birthday dinner", { kind: "event", logDate: later(5) }),
    task(11, "Plan a spring hiking trip", { logDate: null, logMonth: shiftMonth(daysAgo(0).slice(0, 7), 2) }),
  ];

  const item = (id, list, name, extra = {}) => ({
    id: `demo-item-${id}`, list, name, quantity: "", category: "", note: "", source: "",
    checkedAt: null, clearedAt: null, createdAt: isoAgo(1), ...extra,
  });
  const shopping = [
    item(1, "groceries", "Spinach", { category: "Produce", quantity: "1 bag" }),
    item(2, "groceries", "Lemons", { category: "Produce", quantity: "3" }),
    item(3, "groceries", "Chicken thighs", { category: "Meat & fish", quantity: "2 lb" }),
    item(4, "groceries", "Greek yogurt", { category: "Dairy & eggs" }),
    item(5, "groceries", "Rice", { category: "Pantry", checkedAt: isoAgo(0, 9) }),
    item(6, "groceries", "Coffee", { category: "Drinks", checkedAt: isoAgo(8), clearedAt: isoAgo(7) }),
    item(7, "buy", "Bike lights", { note: "Front and rear, rechargeable" }),
    item(8, "buy", "Desk lamp"),
    item(9, "think", "Mechanical keyboard", { note: "The old one still works", createdAt: isoAgo(23) }),
    item(10, "think", "Standing desk", { createdAt: isoAgo(6) }),
  ];

  const note = (id, title, body, extra = {}) => ({
    id: `demo-note-${id}`, title, body, tags: [], pinned: false, archived: false, version: 1,
    createdAt: isoAgo(20), updatedAt: isoAgo(id), ...extra,
  });
  const notes = [
    note(1, "Training goals", "## This season\n- Bench **185 lb** for 5\n- Run a 5k under 25 minutes\n\nDeload every fourth week.", { tags: ["training"], pinned: true }),
    note(2, "Gift ideas", "- Mom: the gardening kneeler\n- Sam: *that* board game", { tags: ["gifts"], pinned: true }),
    note(3, "Apartment", "Filter size: `16x25x1`\n\nTrash goes out **Tuesday** night.", { tags: ["home"] }),
    note(4, "Books to read", "1. The Pragmatic Programmer\n2. Deep Work", { tags: ["reading"] }),
  ];

  return { tasks, shopping, notes };
}
