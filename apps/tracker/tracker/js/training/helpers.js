// Workout math and exercise matching used across the training screens.

import { app } from "../core/store.js";
import { localDateKey } from "../lib/dates.js";

export function calculateWorkoutVolume(workout) {
  if (Number(workout?.totalVolume) > 0) {
    return Number(workout.totalVolume);
  }
  return (workout?.exercises || []).reduce((workoutTotal, exercise) => {
    return workoutTotal + (exercise.sets || []).reduce((setTotal, set) => {
      if (set.completed === false) {
        return setTotal;
      }
      return setTotal + ((Number(set.weight) || 0) * (Number(set.reps) || 0));
    }, 0);
  }, 0);
}

export function workoutSetCount(workout) {
  if (Number(workout?.setCount) > 0) {
    return Number(workout.setCount);
  }
  return (workout?.exercises || []).reduce((total, exercise) => total + (exercise.sets || []).filter((set) => set.completed !== false).length, 0);
}

// Local day -> the workouts started that day, earliest first.
export function workoutsByDay(workouts) {
  const started = (workout) => new Date(workout.startedAt || workout.completedAt);
  const days = new Map();
  [...workouts].sort((a, b) => started(a) - started(b)).forEach((workout) => {
    const day = localDateKey(started(workout));
    days.set(day, [...(days.get(day) || []), workout]);
  });
  return days;
}

export function usesReps(exercise) {
  return exercise.trackingType !== "duration" && exercise.trackingType !== "distance";
}

export function repRangeError(min, max) {
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max > 100) {
    return "Reps must be whole numbers from 1 to 100.";
  }
  return min > max ? "The rep range's low end can't be above its high end." : "";
}

export function exerciseMeta(exercise) {
  const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  return [exercise.category || "Other", exercise.equipment || exercise.muscleGroup || ""]
    .filter(Boolean)
    .map((part) => capitalize(String(part)))
    .join(" · ");
}

// Exercise names compare case- and spacing-insensitively, so "Chest press" and "chest  Press" are one exercise.
function exerciseNameKey(name) {
  return String(name || "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function findExerciseByName(name) {
  const key = exerciseNameKey(name);
  return app.state.exercises.find((exercise) => exerciseNameKey(exercise.name) === key) || null;
}

export function exerciseMatches(exercise, query) {
  const words = exerciseNameKey(query).split(" ").filter(Boolean);
  const haystack = `${exercise.name} ${exercise.category || ""} ${exercise.equipment || ""} ${exercise.muscleGroup || ""}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}
