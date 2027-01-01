// Date helpers. Everything is keyed by local YYYY-MM-DD, never UTC, so "today" means your today.

export function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function dateFromKey(value) {
  const [year, month, day] = String(value).slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day, 12, 0, 0);
}

export function shiftDate(date, amount) {
  const shifted = new Date(date);
  shifted.setDate(shifted.getDate() + amount);
  return shifted;
}

// Weeks run Sunday to Saturday everywhere.
export function startOfWeek(date) {
  return shiftDate(date, -date.getDay());
}

export function daysAgo(amount) {
  return localDateKey(shiftDate(new Date(), -amount));
}

export function isoAgo(amount, hour = 18) {
  const date = shiftDate(new Date(), -amount);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

export function dayNumber(date) {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}
