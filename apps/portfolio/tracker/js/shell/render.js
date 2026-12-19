// View switching and the redraw-everything button.

import { refreshIcons } from "../core/dom.js";
import { app } from "../core/store.js";
import { renderHabitCatalog } from "../habits/catalog.js";
import { renderTrainingHome } from "../training/home.js";
import { renderActiveWorkout } from "../training/workout-view.js";
import { renderHistory } from "../views/history.js";
import { renderToday } from "../views/today.js";

export function switchView(viewName) {
  app.activeView = viewName;
  document.querySelectorAll(".view").forEach((view) => {
    view.classList.toggle("is-active", view.id === `view-${viewName}`);
  });
  document.querySelectorAll(".nav-item[data-view]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.view === viewName);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
  refreshIcons();
}

export function renderAll() {
  renderToday();
  renderHabitCatalog();
  renderTrainingHome();
  renderHistory();
  if (app.activeWorkout) {
    renderActiveWorkout();
  }
  refreshIcons();
}
