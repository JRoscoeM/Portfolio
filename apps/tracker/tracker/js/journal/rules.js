// Bullet-journal rules: what goes where, what needs migrating, what each bullet looks like.
// No DOM in here, so it can be tested in Node.

const BY_ORDER = (a, b) => (a.position || 0) - (b.position || 0) || String(a.createdAt || "").localeCompare(String(b.createdAt || ""));

export function entriesForDay(tasks, dateKey) {
  return tasks.filter((task) => task.logDate === dateKey).sort(BY_ORDER);
}

// Open tasks left on past days, plus anything parked in the future log whose month has arrived.
export function reviewQueue(tasks, todayKey) {
  const month = todayKey.slice(0, 7);
  return tasks
    .filter((task) => task.status === "open" &&
      ((task.kind === "task" && task.logDate && task.logDate < todayKey) || (task.logMonth && task.logMonth <= month)))
    .sort((a, b) => String(a.logDate || a.logMonth).localeCompare(String(b.logDate || b.logMonth)) || BY_ORDER(a, b));
}

// Events and tasks for one month, grouped by day. Undated entries for the month come back separately.
export function monthLog(tasks, month) {
  const days = new Map();
  tasks
    .filter((task) => task.kind !== "note" && task.logDate?.startsWith(month))
    .sort((a, b) => a.logDate.localeCompare(b.logDate) || BY_ORDER(a, b))
    .forEach((task) => days.set(task.logDate, [...(days.get(task.logDate) || []), task]));
  return { days, undated: tasks.filter((task) => task.logMonth === month).sort(BY_ORDER) };
}

export function futureLog(tasks, todayKey) {
  const months = new Map();
  tasks
    .filter((task) => task.logMonth && task.logMonth > todayKey.slice(0, 7))
    .sort((a, b) => a.logMonth.localeCompare(b.logMonth) || BY_ORDER(a, b))
    .forEach((task) => months.set(task.logMonth, [...(months.get(task.logMonth) || []), task]));
  return months;
}

// Rapid logging shorthand: "* " marks priority, "o " is an event, "- " is a note.
export function parseRapid(text) {
  let content = String(text || "").trim();
  let kind = "task";
  let priority = false;
  for (let match = content.match(/^([*o•○–-])\s+/); match; match = content.match(/^([*o•○–-])\s+/)) {
    if (match[1] === "*") priority = true;
    else if (match[1] === "o" || match[1] === "○") kind = "event";
    else if (match[1] === "-" || match[1] === "–") kind = "note";
    content = content.slice(match[0].length);
  }
  return { kind, content: content.slice(0, 500), priority };
}

// Moving to today (or earlier) is a migration ">"; parking it further out is scheduling "<".
export function moveStatus(target, todayKey) {
  return target.logDate && target.logDate <= todayKey ? "migrated" : "scheduled";
}

export function bullet(task) {
  if (task.status === "done") return "×";
  if (task.status === "migrated") return ">";
  if (task.status === "scheduled") return "<";
  return { task: "•", event: "○", note: "–" }[task.kind] || "•";
}
