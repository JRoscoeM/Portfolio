// Routing and the redraw-everything button. The address bar says which view is showing.

import { refreshIcons } from "../core/dom.js";
import { app } from "../core/store.js";
import { renderHabitCatalog } from "../habits/catalog.js";
import { renderHabitWeek, showHabitWeek } from "../habits/week.js";
import { renderJournal, showJournal } from "../journal/view.js";
import { leaveNote } from "../notes/editor.js";
import { renderNotes, showNote } from "../notes/view.js";
import { showImport, stashImport } from "../shopping/import.js";
import { renderShopping, showShoppingList } from "../shopping/view.js";
import { renderTrainingHome } from "../training/home.js";
import { renderActiveWorkout } from "../training/workout-view.js";
import { renderHistory, showHistory } from "../views/history.js";
import { renderToday } from "../views/today.js";
import { parseRoute } from "./routes.js";

export function navigate(path) {
  if (window.location.hash === `#/${path}`) {
    applyRoute();
  } else {
    window.location.hash = `#/${path}`;
  }
}

export function switchView(viewName) {
  navigate(viewName);
}

// A recipe's ingredients arrive in the address. Tuck them away and tidy the URL before anything else.
export function captureImport() {
  const route = parseRoute(window.location.hash);
  const data = route.view === "shopping" && route.sub === "import" ? route.query.get("data") : null;
  if (data) {
    stashImport(data);
    window.history.replaceState(null, "", "#/shopping/import");
  }
}

export function applyRoute() {
  captureImport();
  if (!app.state) return;
  const route = parseRoute(window.location.hash);
  const viewChanged = route.view !== app.activeView;
  app.activeView = route.view;
  document.querySelectorAll(".view").forEach((view) => {
    view.classList.toggle("is-active", view.id === `view-${route.view}`);
  });
  document.querySelectorAll(".nav-item[data-view], .nav-more").forEach((button) => {
    const active = button.dataset.view
      ? button.dataset.view === route.view
      : ["habits", "train", "history"].includes(route.view);
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });

  if (route.view === "journal") showJournal(route.sub, route.param);
  if (route.view === "habits") showHabitWeek(route.sub);
  if (route.view === "history") showHistory(route.sub, route.param);
  if (route.view === "shopping") {
    showShoppingList(route.sub);
    showImport(route.sub === "import");
  }
  if (route.view === "notes") showNote(route.sub);
  else leaveNote();

  renderAll();
  if (viewChanged) window.scrollTo({ top: 0 });
}

export function renderAll() {
  if (!app.state) return;
  renderToday();
  renderJournal();
  renderShopping();
  renderNotes();
  renderHabitCatalog();
  renderHabitWeek();
  renderTrainingHome();
  renderHistory();
  if (app.activeWorkout) {
    renderActiveWorkout();
  }
  refreshIcons();
}
