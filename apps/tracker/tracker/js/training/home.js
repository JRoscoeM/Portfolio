// The Train tab when no workout is running.

import { app } from "../core/store.js";
import { shiftDate } from "../lib/dates.js";
import { escapeHtml, formatNumber, plural } from "../lib/format.js";
import { calculateWorkoutVolume, workoutSetCount } from "./helpers.js";

export function renderTrainingHome() {
  const home = document.getElementById("training-home");
  const active = document.getElementById("active-workout");
  home.classList.toggle("is-hidden", Boolean(app.activeWorkout));
  active.classList.toggle("is-hidden", !app.activeWorkout);
  if (app.activeWorkout) {
    return;
  }

  const routineList = document.getElementById("routine-list");
  if (!app.state.routines.length) {
    routineList.innerHTML = `<div class="empty-state"><p>Create a routine or begin an empty workout.</p><button class="text-button" type="button" data-action="new-routine">Create routine</button></div>`;
  } else {
    routineList.innerHTML = app.state.routines.map((routine, index) => `
      <article class="routine-card">
        <div class="routine-card-header">
          <span class="routine-number">${String(index + 1).padStart(2, "0")}</span>
          <button class="icon-button" type="button" data-action="edit-routine" data-id="${escapeHtml(routine.id)}" aria-label="Edit ${escapeHtml(routine.name)}" title="Edit routine">
            <i data-lucide="pencil" aria-hidden="true"></i>
          </button>
        </div>
        <h3>${escapeHtml(routine.name)}</h3>
        <p>${plural(routine.exercises.length, "exercise")} · ${escapeHtml(routine.exercises.slice(0, 2).map((exercise) => exercise.name).join(" · "))}</p>
        <button class="routine-start" type="button" data-action="start-routine" data-id="${escapeHtml(routine.id)}">Start routine</button>
      </article>`).join("");
  }

  const cutoff = shiftDate(new Date(), -30);
  const recent = app.state.workouts.filter((workout) => new Date(workout.startedAt || workout.completedAt) >= cutoff);
  const volume = recent.reduce((sum, workout) => sum + calculateWorkoutVolume(workout), 0);
  const totalSets = recent.reduce((sum, workout) => sum + workoutSetCount(workout), 0);
  const duration = recent.reduce((sum, workout) => sum + Number(workout.durationSeconds || 0), 0);
  document.getElementById("training-metrics").innerHTML = [
    trainingStat(recent.length, "Workouts"),
    trainingStat(`${formatNumber(volume)} ${app.state.profile.weightUnit}`, "Volume"),
    trainingStat(totalSets, "Working sets"),
    trainingStat(`${Math.round(duration / 3600)} hr`, "Training time"),
  ].join("");
}

function trainingStat(value, label) {
  return `<div class="training-stat"><strong>${escapeHtml(value)}</strong><span>${escapeHtml(label)}</span></div>`;
}
