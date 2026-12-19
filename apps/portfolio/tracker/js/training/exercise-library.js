// Searching the exercise library and adding your own exercises.

import { apiFetch } from "../core/api.js";
import { persistGuestState } from "../core/data.js";
import { elements, toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { escapeHtml, makeId } from "../lib/format.js";
import { exerciseMatches, exerciseMeta, findExerciseByName, repRangeError, usesReps } from "./helpers.js";
import {
  defaultRoutineRepRange,
  filterRoutinePicker,
  readRoutinePicker,
  renderRoutinePicker,
} from "./routine-form.js";
import { addExerciseToWorkout } from "./workout.js";

let exerciseCreateTarget = "workout";

export function openExerciseDialog() {
  document.getElementById("exercise-search").value = "";
  renderExerciseLibrary();
  elements.exerciseDialog.showModal();
  document.getElementById("exercise-search").focus();
}

export function noMatchMarkup(query, target) {
  const existing = findExerciseByName(query);
  const create = query && !existing
    ? `<button class="text-button" type="button" data-action="new-exercise" data-target="${target}">Create “${escapeHtml(query.trim())}”</button>`
    : "";
  return `<p>No exercises match that search.</p>${create}`;
}

export function renderExerciseLibrary() {
  if (!app.state) {
    return;
  }
  const rawQuery = document.getElementById("exercise-search").value.trim();
  const exercises = app.state.exercises.filter((exercise) => exerciseMatches(exercise, rawQuery));
  const inWorkout = new Set((app.activeWorkout?.exercises || []).map((exercise) => exercise.exerciseId));
  document.getElementById("exercise-library").innerHTML = exercises.length
    ? exercises.map((exercise) => {
        const added = inWorkout.has(exercise.id);
        return `
        <button class="exercise-option" type="button" data-action="choose-exercise" data-id="${escapeHtml(exercise.id)}"${added ? " disabled" : ""}>
          <span class="exercise-option-text"><strong>${escapeHtml(exercise.name)}</strong><span>${escapeHtml(exerciseMeta(exercise))}</span></span>
          ${added ? '<span class="exercise-option-status">In workout</span>' : ""}
        </button>`;
      }).join("")
    : `<div class="empty-state">${noMatchMarkup(rawQuery, "workout")}</div>`;
}

// Opens the new-exercise form on top of whichever picker asked for it ("workout" or "routine").
export function openExerciseCreateDialog(target) {
  exerciseCreateTarget = target === "routine" ? "routine" : "workout";
  elements.exerciseCreateForm.reset();
  document.getElementById("exercise-create-error").textContent = "";
  const search = document.getElementById(exerciseCreateTarget === "workout" ? "exercise-search" : "routine-exercise-search").value.trim();
  document.getElementById("exercise-create-name").value = search;
  if (exerciseCreateTarget === "routine") {
    const fallback = defaultRoutineRepRange();
    document.getElementById("exercise-create-reps-min").value = fallback.min;
    document.getElementById("exercise-create-reps-max").value = fallback.max;
  }
  syncExerciseCreateRepsField();
  elements.exerciseCreateDialog.showModal();
  document.getElementById("exercise-create-name").focus();
}

// The rep range applies to the routine being built, so it only shows there, and only for rep-based exercises.
export function syncExerciseCreateRepsField() {
  const tracking = document.getElementById("exercise-create-tracking").value;
  const show = exerciseCreateTarget === "routine" && usesReps({ trackingType: tracking });
  document.getElementById("exercise-create-reps-field").classList.toggle("is-hidden", !show);
}

export async function saveNewExercise(event) {
  event.preventDefault();
  const errorField = document.getElementById("exercise-create-error");
  const payload = {
    name: document.getElementById("exercise-create-name").value.trim().replace(/\s+/g, " "),
    category: document.getElementById("exercise-create-category").value,
    muscleGroup: document.getElementById("exercise-create-muscle").value.trim() || null,
    trackingType: document.getElementById("exercise-create-tracking").value,
  };
  if (!payload.name) {
    errorField.textContent = "Give the exercise a name.";
    return;
  }
  const duplicate = findExerciseByName(payload.name);
  if (duplicate) {
    errorField.textContent = `${duplicate.name} is already in your library. Search for it instead.`;
    return;
  }
  const repRange = {
    min: Number(document.getElementById("exercise-create-reps-min").value),
    max: Number(document.getElementById("exercise-create-reps-max").value),
  };
  const wantsRange = exerciseCreateTarget === "routine" && usesReps(payload);
  const rangeError = wantsRange ? repRangeError(repRange.min, repRange.max) : "";
  if (rangeError) {
    errorField.textContent = rangeError;
    return;
  }

  const submit = elements.exerciseCreateForm.querySelector("button[type='submit']");
  submit.disabled = true;
  try {
    let exercise;
    if (app.mode === "guest") {
      exercise = { id: makeId("exercise"), ...payload, defaultRestSeconds: 90 };
    } else {
      const data = await apiFetch("/api/tracker/exercises", { method: "POST", body: JSON.stringify(payload) });
      exercise = data.exercise;
    }
    app.state.exercises.push(exercise);
    app.state.exercises.sort((a, b) => `${a.category} ${a.name}`.localeCompare(`${b.category} ${b.name}`));
    persistGuestState();
    elements.exerciseCreateDialog.close();

    if (exerciseCreateTarget === "routine") {
      const ranges = readRoutinePicker();
      ranges.set(exercise.id, wantsRange ? repRange : defaultRoutineRepRange());
      document.getElementById("routine-exercise-search").value = "";
      renderRoutinePicker(ranges);
      filterRoutinePicker();
      document.getElementById("routine-form-error").textContent = "";
    } else {
      addExerciseToWorkout(exercise.id);
    }
    toast(`${exercise.name} added to your library.`);
  } catch (error) {
    errorField.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
}
