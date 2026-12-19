// Markup for the live workout.

import { refreshIcons } from "../core/dom.js";
import { app } from "../core/store.js";
import { escapeHtml } from "../lib/format.js";
import { saveDraft } from "./draft.js";
import { updateWorkoutClock } from "./timers.js";

export function renderActiveWorkout() {
  if (!app.activeWorkout) {
    return;
  }
  const container = document.getElementById("active-workout");
  container.classList.remove("is-hidden");
  container.innerHTML = `
    <header class="workout-header">
      <div class="workout-header-main">
        <p class="section-kicker">Active workout · <span class="workout-timer">0:00</span></p>
        <h1>${escapeHtml(app.activeWorkout.name)}</h1>
      </div>
      <div class="workout-header-actions">
        <button class="button button-secondary" type="button" data-action="cancel-workout"><i data-lucide="x" aria-hidden="true"></i><span>Cancel</span></button>
        <button class="button button-primary" type="button" data-action="finish-workout"><i data-lucide="check" aria-hidden="true"></i>Finish</button>
      </div>
    </header>
    <div class="workout-exercises">
      ${app.activeWorkout.exercises.length ? app.activeWorkout.exercises.map(renderWorkoutExercise).join("") : '<div class="empty-state"><p>Add your first exercise to this workout.</p></div>'}
    </div>
    <div class="workout-bottom-actions">
      <button class="button button-secondary" type="button" data-action="add-exercise"><i data-lucide="plus" aria-hidden="true"></i>Add exercise</button>
    </div>`;
  updateWorkoutClock();
  refreshIcons();
  saveDraft();
}

function renderWorkoutExercise(exercise, exerciseIndex) {
  const distanceBased = exercise.trackingType === "distance";
  const durationBased = exercise.trackingType === "duration";
  const headerColumns = distanceBased
    ? `<th>Distance (${escapeHtml(app.state.profile.distanceUnit || "mi")})</th><th>Minutes</th><th>RPE</th>`
    : durationBased
      ? `<th>Minutes</th><th>RPE</th><th></th>`
      : `<th>Weight (${escapeHtml(app.state.profile.weightUnit || "lb")})</th><th>Reps</th><th>RPE</th>`;
  return `
    <article class="workout-exercise">
      <div class="exercise-heading">
        <div><h2>${escapeHtml(exercise.name)}</h2><p>${escapeHtml([exercise.targetText, exercise.previousText].filter(Boolean).join(" · "))}</p></div>
        <button class="icon-button" type="button" data-action="remove-exercise" data-exercise-index="${exerciseIndex}" aria-label="Remove ${escapeHtml(exercise.name)}" title="Remove exercise"><i data-lucide="trash-2" aria-hidden="true"></i></button>
      </div>
      <table class="set-table">
        <thead><tr><th>Set</th>${headerColumns}<th>Done</th></tr></thead>
        <tbody>${exercise.sets.map((set, setIndex) => renderWorkoutSet(exercise, set, exerciseIndex, setIndex)).join("")}</tbody>
      </table>
      <div class="exercise-footer"><button class="add-set-button" type="button" data-action="add-set" data-exercise-index="${exerciseIndex}">Add set</button></div>
    </article>`;
}

function renderWorkoutSet(exercise, set, exerciseIndex, setIndex) {
  const indexAttrs = `data-exercise-index="${exerciseIndex}" data-set-index="${setIndex}"`;
  let fields;
  if (exercise.trackingType === "distance") {
    fields = `
      <td><input class="set-input" type="number" min="0" step="0.01" value="${set.distance ?? ""}" data-workout-field="distance" ${indexAttrs} aria-label="Distance for set ${setIndex + 1}" /></td>
      <td><input class="set-input" type="number" min="0" step="1" value="${set.durationSeconds ? Math.round(set.durationSeconds / 60) : ""}" data-workout-field="durationMinutes" ${indexAttrs} aria-label="Minutes for set ${setIndex + 1}" /></td>
      <td><input class="set-input" type="number" min="1" max="10" step="0.5" value="${set.rpe ?? ""}" data-workout-field="rpe" ${indexAttrs} aria-label="RPE for set ${setIndex + 1}" /></td>`;
  } else if (exercise.trackingType === "duration") {
    fields = `
      <td><input class="set-input" type="number" min="0" step="1" value="${set.durationSeconds ? Math.round(set.durationSeconds / 60) : ""}" data-workout-field="durationMinutes" ${indexAttrs} aria-label="Minutes for set ${setIndex + 1}" /></td>
      <td><input class="set-input" type="number" min="1" max="10" step="0.5" value="${set.rpe ?? ""}" data-workout-field="rpe" ${indexAttrs} aria-label="RPE for set ${setIndex + 1}" /></td><td></td>`;
  } else {
    fields = `
      <td><input class="set-input" type="number" min="0" step="2.5" value="${set.weight ?? ""}" data-workout-field="weight" ${indexAttrs} aria-label="Weight for set ${setIndex + 1}" /></td>
      <td><input class="set-input" type="number" min="0" step="1" value="${set.reps ?? ""}" data-workout-field="reps" ${indexAttrs} aria-label="Reps for set ${setIndex + 1}" /></td>
      <td><input class="set-input" type="number" min="1" max="10" step="0.5" value="${set.rpe ?? ""}" data-workout-field="rpe" ${indexAttrs} aria-label="RPE for set ${setIndex + 1}" /></td>`;
  }
  return `
    <tr class="${set.completed ? "is-complete" : ""}">
      <td class="set-number">${setIndex + 1}</td>
      ${fields}
      <td class="set-actions-cell">
        <button class="set-check ${set.completed ? "is-complete" : ""}" type="button" data-action="complete-set" ${indexAttrs} aria-label="Complete set ${setIndex + 1}"><i data-lucide="check" aria-hidden="true"></i></button>
        <button class="remove-set" type="button" data-action="remove-set" ${indexAttrs} aria-label="Remove set ${setIndex + 1}"><i data-lucide="x" aria-hidden="true"></i></button>
      </td>
    </tr>`;
}
