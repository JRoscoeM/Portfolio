// Reading the address bar. Routes look like #/journal/daily/2026-01-31, #/shopping/groceries, or #/history/habits/2026-01-04.

export const VIEWS = ["today", "journal", "shopping", "notes", "habits", "train", "history"];

export function parseRoute(hash) {
  const [path, ...query] = String(hash || "").replace(/^#\/?/, "").split("?");
  const [view, sub = "", param = ""] = path.split("/");
  return {
    view: VIEWS.includes(view) ? view : "today",
    sub,
    param,
    query: new URLSearchParams(query.join("?")),
  };
}
