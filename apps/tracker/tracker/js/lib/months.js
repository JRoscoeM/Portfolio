// YYYY-MM helpers and the month dropdown used by the future log.
import { dateFromKey, localDateKey } from "./dates.js";

export function shiftMonth(month, amount) {
  const [year, number] = month.split("-").map(Number);
  return localDateKey(new Date(year, number - 1 + amount, 1, 12)).slice(0, 7);
}

// A month laid out for a Sunday-first calendar: how many blank cells come first, then every day's key.
export function monthDays(month) {
  const [year, number] = month.split("-").map(Number);
  const length = new Date(year, number, 0, 12).getDate();
  return {
    blanks: new Date(year, number - 1, 1, 12).getDay(),
    days: Array.from({ length }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`),
  };
}

export function monthLabel(month) {
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(dateFromKey(`${month}-01`));
}

export function dayLabel(dateKey) {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" }).format(dateFromKey(dateKey));
}

// Options for the next two years of months. A <select>, because not every browser has a month picker.
export function monthOptions(selected = "", blank = "") {
  const first = shiftMonth(localDateKey().slice(0, 7), 1);
  const months = Array.from({ length: 24 }, (_, index) => shiftMonth(first, index));
  if (selected && !months.includes(selected)) months.unshift(selected);
  const options = months.map((month) => `<option value="${month}"${month === selected ? " selected" : ""}>${monthLabel(month)}</option>`);
  return (blank ? `<option value="">${blank}</option>` : "") + options.join("");
}
