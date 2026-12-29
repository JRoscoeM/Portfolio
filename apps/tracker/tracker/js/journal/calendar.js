// One-off "Add to calendar" copies. Daily Log never reads or edits the calendar afterwards,
// so the job here is building the event and warning when it's gone stale.

const pad = (number) => String(number).padStart(2, "0");

export function calendarStamp(task) {
  return task.dueDate ? `${task.dueDate}${task.dueTime ? ` ${task.dueTime}` : ""}` : null;
}

export function calendarWarning(task) {
  if (!task.calendarAddedFor) {
    return "";
  }
  if (task.status === "done" || task.status === "dropped") {
    return "Daily Log can't remove the calendar event. Delete it in your calendar.";
  }
  return task.calendarAddedFor === calendarStamp(task)
    ? ""
    : "Your calendar still shows the old date. Delete that event there, then add this one again.";
}

// Start and end as floating local times (no time zone), or whole dates when there's no time. Timed events last an hour.
function range(task) {
  const [year, month, day] = task.dueDate.split("-").map(Number);
  const [hour, minute] = (task.dueTime || "00:00").split(":").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const end = new Date(start.getTime() + (task.dueTime ? 60 : 24 * 60) * 60000);
  const format = (date) => {
    const stamp = `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`;
    return task.dueTime ? `${stamp}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}00` : stamp;
  };
  return [format(start), format(end)];
}

export function googleCalendarUrl(task) {
  const url = new URL("https://calendar.google.com/calendar/render");
  url.searchParams.set("action", "TEMPLATE");
  url.searchParams.set("text", task.content);
  url.searchParams.set("dates", range(task).join("/"));
  return url.toString();
}

export function icsFile(task, now = new Date()) {
  const escape = (text) => String(text).replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
  const [start, end] = range(task);
  const type = task.dueTime ? "" : ";VALUE=DATE";
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Daily Log//EN",
    "BEGIN:VEVENT",
    `UID:${task.id}@daily-log`,
    `DTSTAMP:${stamp}`,
    `DTSTART${type}:${start}`,
    `DTEND${type}:${end}`,
    `SUMMARY:${escape(task.content)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
