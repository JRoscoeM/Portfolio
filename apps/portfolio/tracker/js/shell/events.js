// Wires up the page. Most clicks are handled by one delegated listener that reads data-action,
// so re-rendered buttons keep working without re-binding anything.

import { loadGuestState, persistGuestState } from "../core/data.js";
import { elements } from "../core/dom.js";
import { app } from "../core/store.js";
import { setHabitFilter } from "../habits/catalog.js";
import { changeHabitValue, toggleHabit } from "../habits/entries.js";
import {
  archiveCurrentHabit,
  buildColorPicker,
  buildWeekdayPicker,
  openHabitDialog,
  saveHabit,
  selectHabitColor,
  setScheduleMode,
  syncHabitTargetField,
  toggleWeekday,
} from "../habits/form.js";
import { switchView } from "./render.js";
import { exitCurrentMode, resetDemo, showApp } from "./session.js";
import {
  openExerciseCreateDialog,
  openExerciseDialog,
  renderExerciseLibrary,
  saveNewExercise,
  syncExerciseCreateRepsField,
} from "../training/exercise-library.js";
import {
  filterRoutinePicker,
  handleRoutinePickerChange,
  openRoutineDialog,
  saveRoutine,
} from "../training/routine-form.js";
import {
  addExerciseToWorkout,
  addWorkoutSet,
  cancelWorkout,
  finishWorkout,
  handleWorkoutInput,
  removeWorkoutExercise,
  removeWorkoutSet,
  startWorkout,
  toggleWorkoutSet,
} from "../training/workout.js";
import { nextRoutine } from "../views/today.js";

export function setupStaticControls() {
  document.getElementById("guest-login").addEventListener("click", () => {
    app.mode = "guest";
    app.state = loadGuestState();
    showApp();
  });

  document.getElementById("exit-mode").addEventListener("click", exitCurrentMode);
  document.getElementById("reset-demo").addEventListener("click", resetDemo);
  elements.habitForm.addEventListener("submit", saveHabit);
  elements.routineForm.addEventListener("submit", saveRoutine);
  elements.exerciseCreateForm.addEventListener("submit", saveNewExercise);
  document.getElementById("exercise-create-tracking").addEventListener("change", syncExerciseCreateRepsField);
  document.getElementById("routine-exercise-picker").addEventListener("change", handleRoutinePickerChange);
  document.getElementById("routine-exercise-search").addEventListener("input", filterRoutinePicker);
  document.getElementById("routine-exercise-search").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
    }
  });
  document.getElementById("archive-habit").addEventListener("click", archiveCurrentHabit);
  document.getElementById("habit-tracking-type").addEventListener("change", syncHabitTargetField);
  document.getElementById("exercise-search").addEventListener("input", renderExerciseLibrary);

  document.querySelectorAll("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", () => document.getElementById(button.dataset.closeDialog).close());
  });

  document.querySelectorAll("[data-schedule-mode]").forEach((button) => {
    button.addEventListener("click", () => setScheduleMode(button.dataset.scheduleMode));
  });

  document.addEventListener("click", handleDelegatedClick);
  document.addEventListener("input", handleWorkoutInput);
  window.addEventListener("beforeunload", persistGuestState);

  buildWeekdayPicker();
  buildColorPicker();
}

function handleDelegatedClick(event) {
  const nav = event.target.closest("[data-view]");
  if (nav) {
    switchView(nav.dataset.view);
    return;
  }

  const action = event.target.closest("[data-action]");
  if (action) {
    handleAction(action.dataset.action, action.dataset);
    return;
  }

  const filter = event.target.closest("[data-habit-filter]");
  if (filter) {
    setHabitFilter(filter);
    return;
  }

  const weekday = event.target.closest("[data-weekday]");
  if (weekday) {
    toggleWeekday(Number(weekday.dataset.weekday));
    return;
  }

  const swatch = event.target.closest("[data-habit-color]");
  if (swatch) {
    selectHabitColor(swatch.dataset.habitColor);
  }
}

function handleAction(action, data) {
  switch (action) {
    case "new-habit":
      openHabitDialog();
      break;
    case "edit-habit":
      openHabitDialog(data.id);
      break;
    case "toggle-habit":
      toggleHabit(data.id);
      break;
    case "habit-increment":
      changeHabitValue(data.id, 1);
      break;
    case "habit-decrement":
      changeHabitValue(data.id, -1);
      break;
    case "start-workout":
      startWorkout(nextRoutine()?.id || null);
      break;
    case "empty-workout":
      startWorkout(null);
      break;
    case "start-routine":
      startWorkout(data.id);
      break;
    case "new-routine":
      openRoutineDialog();
      break;
    case "edit-routine":
      openRoutineDialog(data.id);
      break;
    case "add-exercise":
      openExerciseDialog();
      break;
    case "new-exercise":
      openExerciseCreateDialog(data.target);
      break;
    case "choose-exercise":
      addExerciseToWorkout(data.id);
      break;
    case "add-set":
      addWorkoutSet(data.exerciseIndex);
      break;
    case "remove-set":
      removeWorkoutSet(data.exerciseIndex, data.setIndex);
      break;
    case "remove-exercise":
      removeWorkoutExercise(data.exerciseIndex);
      break;
    case "complete-set":
      toggleWorkoutSet(data.exerciseIndex, data.setIndex);
      break;
    case "cancel-workout":
      cancelWorkout();
      break;
    case "finish-workout":
      finishWorkout();
      break;
    default:
      break;
  }
}
