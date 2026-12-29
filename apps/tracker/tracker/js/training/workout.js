// The live workout: starting it, editing sets, finishing it.
// The session is saved to localStorage as you go (draft.js), so a refresh doesn't lose it.

import { apiFetch } from "../core/api.js";
import { formatRepRange, persistGuestState, reloadOwnerData } from "../core/data.js";
import { elements, toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { formatNumber, makeId } from "../lib/format.js";
import { renderAll, switchView } from "../shell/render.js";
import { clearDraft, saveDraft } from "./draft.js";
import { renderTrainingHome } from "./home.js";
import { startRestTimer, startWorkoutClock, stopRestTimer, stopWorkoutClock } from "./timers.js";
import { renderActiveWorkout } from "./workout-view.js";

export function startWorkout(routineId) {
  if (app.activeWorkout) {
    switchView("train");
    toast("Finish or cancel the current workout first.", true);
    return;
  }
  const routine = app.state.routines.find((item) => item.id === routineId) || null;
  app.activeWorkout = {
    id: makeId("active"),
    routineId: routine?.id || null,
    name: routine?.name || "Open workout",
    startedAt: new Date().toISOString(),
    notes: "",
    exercises: (routine?.exercises || []).map((template, index) => buildActiveExercise(template.exerciseId, {
      name: template.name,
      trackingType: template.trackingType,
      position: index + 1,
      targetSets: template.targetSets,
      targetRepsMin: template.targetRepsMin,
      targetRepsMax: template.targetRepsMax,
      restSeconds: template.restSeconds,
    })),
  };
  switchView("train");
  renderTrainingHome();
  renderActiveWorkout();
  startWorkoutClock();
}

// Pre-fills each set with what you lifted last time, falling back to the routine's low rep target.
function buildActiveExercise(exerciseId, options = {}) {
  const libraryExercise = app.state.exercises.find((exercise) => exercise.id === exerciseId) || {};
  const trackingType = options.trackingType || libraryExercise.trackingType || "weight_reps";
  const previous = lastExercisePerformance(exerciseId);
  const setCount = Number(options.targetSets || 3);
  const repsMin = options.targetRepsMin ?? options.targetReps ?? null;
  const repsMax = options.targetRepsMax ?? repsMin;
  const targetText = repsMin ? `Target: ${setCount} × ${formatRepRange(repsMin, repsMax)} reps` : "";
  return {
    exerciseId,
    name: options.name || libraryExercise.name || "Exercise",
    trackingType,
    position: Number(options.position || 1),
    restSeconds: Number(options.restSeconds || libraryExercise.defaultRestSeconds || 90),
    notes: "",
    previousText: previous.text,
    targetText,
    sets: Array.from({ length: setCount }, (_, index) => ({
      position: index + 1,
      setType: "working",
      weight: trackingType === "weight_reps" ? previous.sets[index]?.weight ?? null : null,
      weightUnit: app.state.profile.weightUnit || "lb",
      reps: trackingType === "weight_reps" || trackingType === "reps" ? previous.sets[index]?.reps ?? Number(repsMin || 8) : null,
      durationSeconds: null,
      distance: null,
      distanceUnit: app.state.profile.distanceUnit || "mi",
      rpe: null,
      completed: false,
    })),
  };
}

function lastExercisePerformance(exerciseId) {
  const workouts = [...app.state.workouts].sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
  for (const workout of workouts) {
    const exercise = (workout.exercises || []).find((item) => item.exerciseId === exerciseId);
    if (exercise) {
      const sets = (exercise.sets || []).filter((set) => set.completed !== false);
      const text = sets.length
        ? sets.slice(0, 3).map((set) => set.weight ? `${formatNumber(set.weight, 1)} × ${set.reps || 0}` : `${set.reps || 0} reps`).join(" · ")
        : "No completed sets";
      return { sets, text: `Previous: ${text}` };
    }
  }
  return { sets: [], text: "No previous performance" };
}

export function handleWorkoutInput(event) {
  const input = event.target.closest("[data-workout-field]");
  if (!input || !app.activeWorkout) {
    return;
  }
  const exercise = app.activeWorkout.exercises[Number(input.dataset.exerciseIndex)];
  const set = exercise?.sets[Number(input.dataset.setIndex)];
  if (!set) {
    return;
  }
  const value = input.value === "" ? null : Number(input.value);
  if (input.dataset.workoutField === "durationMinutes") {
    set.durationSeconds = value === null ? null : value * 60;
  } else {
    set[input.dataset.workoutField] = value;
  }
  saveDraft();
}

export function addExerciseToWorkout(exerciseId) {
  if (!app.activeWorkout) {
    return;
  }
  const existing = app.activeWorkout.exercises.find((exercise) => exercise.exerciseId === exerciseId);
  if (existing) {
    toast(`${existing.name} is already in this workout. Add a set to it instead.`, true);
    return;
  }
  app.activeWorkout.exercises.push(buildActiveExercise(exerciseId, { position: app.activeWorkout.exercises.length + 1 }));
  elements.exerciseDialog.close();
  renderActiveWorkout();
}

export function addWorkoutSet(exerciseIndex) {
  const exercise = app.activeWorkout?.exercises[Number(exerciseIndex)];
  if (!exercise) {
    return;
  }
  const previous = exercise.sets[exercise.sets.length - 1] || {};
  exercise.sets.push({
    ...previous,
    position: exercise.sets.length + 1,
    completed: false,
    rpe: null,
  });
  renderActiveWorkout();
}

export function removeWorkoutSet(exerciseIndex, setIndex) {
  const exercise = app.activeWorkout?.exercises[Number(exerciseIndex)];
  if (!exercise || exercise.sets.length <= 1) {
    toast("Each exercise needs at least one set.", true);
    return;
  }
  exercise.sets.splice(Number(setIndex), 1);
  exercise.sets.forEach((set, index) => { set.position = index + 1; });
  renderActiveWorkout();
}

export function removeWorkoutExercise(exerciseIndex) {
  if (!app.activeWorkout) {
    return;
  }
  app.activeWorkout.exercises.splice(Number(exerciseIndex), 1);
  app.activeWorkout.exercises.forEach((exercise, index) => { exercise.position = index + 1; });
  renderActiveWorkout();
}

export function toggleWorkoutSet(exerciseIndex, setIndex) {
  const exercise = app.activeWorkout?.exercises[Number(exerciseIndex)];
  const set = exercise?.sets[Number(setIndex)];
  if (!set) {
    return;
  }
  set.completed = !set.completed;
  if (set.completed) {
    set.completedAt = new Date().toISOString();
    startRestTimer(exercise.restSeconds);
  } else {
    set.completedAt = null;
  }
  renderActiveWorkout();
}

export function cancelWorkout() {
  if (!app.activeWorkout) {
    return;
  }
  if (!window.confirm("Discard this workout?")) {
    return;
  }
  app.activeWorkout = null;
  clearDraft();
  stopWorkoutClock();
  stopRestTimer();
  renderTrainingHome();
  toast("Workout discarded.");
}

// Only sets you ticked get saved. Exercises with none are left out.
export async function finishWorkout() {
  if (!app.activeWorkout) {
    return;
  }
  const completedSets = app.activeWorkout.exercises.flatMap((exercise) => exercise.sets).filter((set) => set.completed);
  if (!completedSets.length) {
    toast("Complete at least one set before finishing.", true);
    return;
  }
  const endedAt = new Date().toISOString();
  const payload = {
    routineId: app.activeWorkout.routineId,
    name: app.activeWorkout.name,
    startedAt: app.activeWorkout.startedAt,
    endedAt,
    notes: app.activeWorkout.notes,
    exercises: app.activeWorkout.exercises.map((exercise, exerciseIndex) => ({
      exerciseId: exercise.exerciseId,
      name: exercise.name,
      position: exerciseIndex + 1,
      notes: exercise.notes,
      sets: exercise.sets.filter((set) => set.completed).map((set, setIndex) => ({
        ...set,
        position: setIndex + 1,
      })),
    })).filter((exercise) => exercise.sets.length),
  };
  const button = document.querySelector("[data-action='finish-workout']");
  if (button) {
    button.disabled = true;
  }
  try {
    if (app.mode === "guest") {
      app.state.workouts.unshift({
        id: makeId("workout"),
        ...payload,
        completedAt: endedAt,
        durationSeconds: Math.round((new Date(endedAt) - new Date(payload.startedAt)) / 1000),
      });
      persistGuestState();
    } else {
      await apiFetch("/api/tracker/workouts", { method: "POST", body: JSON.stringify(payload) });
      await reloadOwnerData();
    }
    app.activeWorkout = null;
    clearDraft();
    stopWorkoutClock();
    stopRestTimer();
    renderAll();
    switchView("history");
    toast("Workout saved.");
  } catch (error) {
    toast(error.message, true);
    if (button) {
      button.disabled = false;
    }
  }
}
