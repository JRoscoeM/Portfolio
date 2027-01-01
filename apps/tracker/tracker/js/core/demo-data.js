// The fake history guests get to poke at. Dates are relative to today so the demo never looks stale.

import { COLOR_OPTIONS } from "./constants.js";
import { buildOrganizerDemo } from "./demo-organizer.js";
import { daysAgo, isoAgo } from "../lib/dates.js";

export function buildDemoData() {
  const exercises = [
    { id: "demo-bench", name: "Barbell Bench Press", category: "Chest", equipment: "Barbell", trackingType: "weight_reps", defaultRestSeconds: 120 },
    { id: "demo-row", name: "Chest-Supported Row", category: "Back", equipment: "Dumbbell", trackingType: "weight_reps", defaultRestSeconds: 90 },
    { id: "demo-ohp", name: "Overhead Press", category: "Shoulders", equipment: "Barbell", trackingType: "weight_reps", defaultRestSeconds: 120 },
    { id: "demo-pulldown", name: "Lat Pulldown", category: "Back", equipment: "Cable", trackingType: "weight_reps", defaultRestSeconds: 90 },
    { id: "demo-squat", name: "Back Squat", category: "Legs", equipment: "Barbell", trackingType: "weight_reps", defaultRestSeconds: 180 },
    { id: "demo-rdl", name: "Romanian Deadlift", category: "Legs", equipment: "Barbell", trackingType: "weight_reps", defaultRestSeconds: 150 },
    { id: "demo-lunge", name: "Walking Lunge", category: "Legs", equipment: "Dumbbell", trackingType: "weight_reps", defaultRestSeconds: 90 },
    { id: "demo-curl", name: "Dumbbell Curl", category: "Arms", equipment: "Dumbbell", trackingType: "weight_reps", defaultRestSeconds: 60 },
    { id: "demo-run", name: "Treadmill Run", category: "Conditioning", equipment: "Machine", trackingType: "distance", defaultRestSeconds: 60 },
  ];

  const habits = [
    {
      id: "demo-habit-water",
      name: "Drink water",
      description: "Eight glasses across the day",
      trackingType: "count",
      targetValue: 8,
      unit: "glasses",
      frequencyType: "daily",
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      color: COLOR_OPTIONS[3],
      archivedAt: null,
      entries: [
        { entryDate: daysAgo(0), value: 5, status: "partial" },
        { entryDate: daysAgo(1), value: 8, status: "completed" },
        { entryDate: daysAgo(2), value: 8, status: "completed" },
        { entryDate: daysAgo(3), value: 8, status: "completed" },
        { entryDate: daysAgo(4), value: 6, status: "partial" },
        { entryDate: daysAgo(5), value: 8, status: "completed" },
      ],
    },
    {
      id: "demo-habit-read",
      name: "Read",
      description: "Uninterrupted pages before bed",
      trackingType: "duration",
      targetValue: 20,
      unit: "min",
      frequencyType: "daily",
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      color: COLOR_OPTIONS[2],
      archivedAt: null,
      entries: [
        { entryDate: daysAgo(0), value: 20, status: "completed" },
        { entryDate: daysAgo(1), value: 25, status: "completed" },
        { entryDate: daysAgo(2), value: 20, status: "completed" },
        { entryDate: daysAgo(4), value: 30, status: "completed" },
        { entryDate: daysAgo(5), value: 20, status: "completed" },
        { entryDate: daysAgo(6), value: 20, status: "completed" },
      ],
    },
    {
      id: "demo-habit-mobility",
      name: "Mobility",
      description: "Ten-minute hip and shoulder reset",
      trackingType: "boolean",
      targetValue: 1,
      unit: "session",
      frequencyType: "specific_days",
      daysOfWeek: [1, 3, 5],
      color: COLOR_OPTIONS[4],
      archivedAt: null,
      entries: [
        { entryDate: daysAgo(2), value: 1, status: "completed" },
        { entryDate: daysAgo(4), value: 1, status: "completed" },
        { entryDate: daysAgo(6), value: 1, status: "completed" },
      ],
    },
    {
      id: "demo-habit-plan",
      name: "Plan tomorrow",
      description: "Write the next day's top three",
      trackingType: "boolean",
      targetValue: 1,
      unit: "check-in",
      frequencyType: "daily",
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      color: COLOR_OPTIONS[0],
      archivedAt: null,
      entries: [
        { entryDate: daysAgo(1), value: 1, status: "completed" },
        { entryDate: daysAgo(2), value: 1, status: "completed" },
        { entryDate: daysAgo(3), value: 1, status: "completed" },
        { entryDate: daysAgo(4), value: 1, status: "completed" },
        { entryDate: daysAgo(5), value: 1, status: "completed" },
      ],
    },
    {
      id: "demo-habit-call",
      name: "Call family",
      description: "Whoever it's been longest since",
      trackingType: "boolean",
      targetValue: 1,
      unit: "check-in",
      frequencyType: "interval",
      intervalCount: 2,
      intervalDays: 7,
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      color: COLOR_OPTIONS[1],
      archivedAt: null,
      entries: [
        { entryDate: daysAgo(1), value: 1, status: "completed" },
        { entryDate: daysAgo(6), value: 1, status: "completed" },
      ],
    },
  ];

  const routines = [
    {
      id: "demo-routine-upper",
      name: "Upper A",
      notes: "Press and pull",
      exercises: [
        { exerciseId: "demo-bench", name: "Barbell Bench Press", trackingType: "weight_reps", position: 1, targetSets: 3, targetReps: 8, restSeconds: 120 },
        { exerciseId: "demo-row", name: "Chest-Supported Row", trackingType: "weight_reps", position: 2, targetSets: 3, targetReps: 10, restSeconds: 90 },
        { exerciseId: "demo-ohp", name: "Overhead Press", trackingType: "weight_reps", position: 3, targetSets: 3, targetReps: 8, restSeconds: 120 },
        { exerciseId: "demo-pulldown", name: "Lat Pulldown", trackingType: "weight_reps", position: 4, targetSets: 3, targetReps: 10, restSeconds: 90 },
      ],
    },
    {
      id: "demo-routine-lower",
      name: "Lower A",
      notes: "Squat emphasis",
      exercises: [
        { exerciseId: "demo-squat", name: "Back Squat", trackingType: "weight_reps", position: 1, targetSets: 4, targetReps: 6, restSeconds: 180 },
        { exerciseId: "demo-rdl", name: "Romanian Deadlift", trackingType: "weight_reps", position: 2, targetSets: 3, targetReps: 8, restSeconds: 150 },
        { exerciseId: "demo-lunge", name: "Walking Lunge", trackingType: "weight_reps", position: 3, targetSets: 3, targetReps: 10, restSeconds: 90 },
      ],
    },
    {
      id: "demo-routine-upper-b",
      name: "Upper B",
      notes: "Shoulders and arms",
      exercises: [
        { exerciseId: "demo-ohp", name: "Overhead Press", trackingType: "weight_reps", position: 1, targetSets: 4, targetReps: 6, restSeconds: 150 },
        { exerciseId: "demo-pulldown", name: "Lat Pulldown", trackingType: "weight_reps", position: 2, targetSets: 3, targetReps: 10, restSeconds: 90 },
        { exerciseId: "demo-curl", name: "Dumbbell Curl", trackingType: "weight_reps", position: 3, targetSets: 3, targetReps: 12, restSeconds: 60 },
      ],
    },
  ];

  const workouts = [
    {
      id: "demo-workout-1",
      routineId: "demo-routine-lower",
      name: "Lower A",
      startedAt: isoAgo(2, 17),
      completedAt: isoAgo(2, 18),
      durationSeconds: 3260,
      notes: "Felt steady. Add five pounds to squats next time.",
      exercises: [
        {
          exerciseId: "demo-squat",
          name: "Back Squat",
          position: 1,
          sets: [
            { position: 1, weight: 185, weightUnit: "lb", reps: 6, rpe: 7, completed: true },
            { position: 2, weight: 185, weightUnit: "lb", reps: 6, rpe: 7.5, completed: true },
            { position: 3, weight: 185, weightUnit: "lb", reps: 6, rpe: 8, completed: true },
            { position: 4, weight: 185, weightUnit: "lb", reps: 6, rpe: 8.5, completed: true },
          ],
        },
        {
          exerciseId: "demo-rdl",
          name: "Romanian Deadlift",
          position: 2,
          sets: [
            { position: 1, weight: 155, weightUnit: "lb", reps: 8, rpe: 7, completed: true },
            { position: 2, weight: 155, weightUnit: "lb", reps: 8, rpe: 7.5, completed: true },
            { position: 3, weight: 155, weightUnit: "lb", reps: 8, rpe: 8, completed: true },
          ],
        },
      ],
    },
    {
      id: "demo-workout-2",
      routineId: "demo-routine-upper",
      name: "Upper A",
      startedAt: isoAgo(5, 17),
      completedAt: isoAgo(5, 18),
      durationSeconds: 2890,
      notes: "Clean reps throughout.",
      exercises: [
        {
          exerciseId: "demo-bench",
          name: "Barbell Bench Press",
          position: 1,
          sets: [
            { position: 1, weight: 145, weightUnit: "lb", reps: 8, rpe: 7, completed: true },
            { position: 2, weight: 145, weightUnit: "lb", reps: 8, rpe: 8, completed: true },
            { position: 3, weight: 145, weightUnit: "lb", reps: 7, rpe: 9, completed: true },
          ],
        },
        {
          exerciseId: "demo-row",
          name: "Chest-Supported Row",
          position: 2,
          sets: [
            { position: 1, weight: 55, weightUnit: "lb", reps: 10, rpe: 7, completed: true },
            { position: 2, weight: 55, weightUnit: "lb", reps: 10, rpe: 8, completed: true },
            { position: 3, weight: 55, weightUnit: "lb", reps: 10, rpe: 8, completed: true },
          ],
        },
      ],
    },
    {
      id: "demo-workout-3",
      routineId: "demo-routine-upper-b",
      name: "Upper B",
      startedAt: isoAgo(9, 17),
      completedAt: isoAgo(9, 18),
      durationSeconds: 2650,
      exercises: [
        {
          exerciseId: "demo-ohp",
          name: "Overhead Press",
          position: 1,
          sets: [
            { position: 1, weight: 95, weightUnit: "lb", reps: 6, rpe: 7, completed: true },
            { position: 2, weight: 95, weightUnit: "lb", reps: 6, rpe: 8, completed: true },
            { position: 3, weight: 95, weightUnit: "lb", reps: 6, rpe: 8.5, completed: true },
          ],
        },
      ],
    },
  ];

  return {
    profile: {
      displayName: "Guest",
      timezone: "America/Denver",
      weightUnit: "lb",
      distanceUnit: "mi",
    },
    habits,
    routines,
    exercises,
    workouts,
    ...buildOrganizerDemo(),
  };
}
