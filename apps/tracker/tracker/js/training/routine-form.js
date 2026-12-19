// The routine builder. The fiddly part is the exercise picker: ticked rows float to the top in the
// order you ticked them, and they're moved (not re-rendered) so anything you typed stays put.

import { apiFetch } from "../core/api.js";
import { persistGuestState, reloadOwnerData } from "../core/data.js";
import { elements, toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { escapeHtml, formatDuration, makeId } from "../lib/format.js";
import { renderAll } from "../shell/render.js";
import { noMatchMarkup } from "./exercise-library.js";
import { exerciseMatches, exerciseMeta, repRangeError, usesReps } from "./helpers.js";

const MIXED_REST = "mixed";

let routineTickOrder = [];

// Opens the routine form empty, or filled from an existing routine when `routineId` is given.
export function openRoutineDialog(routineId = null) {
  const routine = routineId ? app.state.routines.find((item) => item.id === routineId) : null;
  elements.routineForm.reset();
  document.getElementById("routine-form-error").textContent = "";
  document.getElementById("routine-exercise-search").value = "";
  document.getElementById("routine-id").value = routine?.id || "";
  document.getElementById("routine-dialog-title").textContent = routine ? "Edit routine" : "New routine";
  document.getElementById("routine-submit").textContent = routine ? "Save routine" : "Create routine";
  document.getElementById("routine-name").value = routine?.name || "";

  const ranges = new Map();
  const rests = new Set();
  for (const item of routine?.exercises || []) {
    ranges.set(item.exerciseId, { sets: item.targetSets, min: item.targetRepsMin, max: item.targetRepsMax, rest: item.restSeconds });
    rests.add(Number(item.restSeconds || 90));
  }
  const first = routine?.exercises?.[0];
  if (first) {
    document.getElementById("routine-sets").value = first.targetSets || 3;
    const firstWithReps = routine.exercises.find((item) => item.targetRepsMin);
    if (firstWithReps) {
      document.getElementById("routine-reps-min").value = firstWithReps.targetRepsMin;
      document.getElementById("routine-reps-max").value = firstWithReps.targetRepsMax;
    }
  }
  setRoutineRestOptions(rests);
  renderRoutinePicker(ranges);
  filterRoutinePicker();
  elements.routineDialog.showModal();
  document.getElementById("routine-name").focus();
}

// When a routine's exercises rest for different lengths, offer to keep each one's own rest.
function setRoutineRestOptions(rests) {
  const select = document.getElementById("routine-rest");
  select.querySelector(`option[value="${MIXED_REST}"]`)?.remove();
  if (rests.size > 1) {
    select.insertAdjacentHTML("afterbegin", `<option value="${MIXED_REST}">Per exercise</option>`);
    select.value = MIXED_REST;
    return;
  }
  const rest = String([...rests][0] || 90);
  if (![...select.options].some((option) => option.value === rest)) {
    select.insertAdjacentHTML("beforeend", `<option value="${rest}">${formatDuration(Number(rest))}</option>`);
  }
  select.value = rest;
}

export function defaultRoutineRepRange() {
  return {
    sets: Number(document.getElementById("routine-sets").value) || 3,
    min: Number(document.getElementById("routine-reps-min").value) || 8,
    max: Number(document.getElementById("routine-reps-max").value) || 12,
  };
}

// Ticked exercise ids with their rep ranges, read from the picker, so a re-render can keep them.
export function readRoutinePicker() {
  const ranges = new Map();
  elements.routineForm.querySelectorAll("input[name='exercise']:checked").forEach((input) => {
    const row = input.closest(".exercise-choice-row");
    ranges.set(input.value, {
      sets: Number(row.querySelector("[data-sets]")?.value),
      min: Number(row.querySelector("[data-rep-min]")?.value),
      max: Number(row.querySelector("[data-rep-max]")?.value),
      rest: row.dataset.rest ? Number(row.dataset.rest) : null,
    });
  });
  return ranges;
}

// Ticked exercises sit at the top in the order they were ticked (which is also the routine's order),
// followed by the rest of the library.
function routinePickerOrder(tickedIds) {
  const ticked = tickedIds.map((id) => app.state.exercises.find((exercise) => exercise.id === id)).filter(Boolean);
  const tickedSet = new Set(tickedIds);
  return [...ticked, ...app.state.exercises.filter((exercise) => !tickedSet.has(exercise.id))];
}

function markRoutinePickerGroups() {
  const rows = [...document.querySelectorAll("#routine-exercise-picker .exercise-choice-row")];
  const tickedRows = rows.filter((row) => row.querySelector("input[name='exercise']").checked);
  rows.forEach((row) => {
    row.classList.toggle("is-selected", tickedRows.includes(row));
    row.classList.toggle("is-last-selected", row === tickedRows[tickedRows.length - 1] && tickedRows.length < rows.length);
  });
}

export function renderRoutinePicker(ranges = new Map()) {
  const fallback = defaultRoutineRepRange();
  routineTickOrder = [...ranges.keys()];
  document.getElementById("routine-exercise-picker").innerHTML = app.state.exercises.length
    ? routinePickerOrder(routineTickOrder).map((exercise) => {
        const checked = ranges.has(exercise.id);
        const range = { ...fallback, ...(checked ? ranges.get(exercise.id) : {}) };
        const name = escapeHtml(exercise.name);
        const repInputs = usesReps(exercise)
          ? `<span aria-hidden="true">×</span>
              <input data-rep-min type="number" min="1" max="100" value="${range.min || fallback.min}" aria-label="${name} minimum reps" />
              <span aria-hidden="true">–</span>
              <input data-rep-max type="number" min="1" max="100" value="${range.max || fallback.max}" aria-label="${name} maximum reps" />`
          : "<span>sets</span>";
        const targetInputs = `<div class="rep-range-inputs${checked ? "" : " is-hidden"}" aria-label="Targets for ${name}">
              <input data-sets type="number" min="1" max="30" value="${range.sets || fallback.sets}" aria-label="${name} sets" />
              ${repInputs}
            </div>`;
        return `
        <div class="exercise-choice-row" data-exercise-id="${escapeHtml(exercise.id)}"${checked && range.rest ? ` data-rest="${Number(range.rest)}"` : ""}>
          <label class="exercise-choice">
            <input type="checkbox" name="exercise" value="${escapeHtml(exercise.id)}"${checked ? " checked" : ""} />
            <span class="exercise-choice-text"><strong>${escapeHtml(exercise.name)}</strong><span>${escapeHtml(exerciseMeta(exercise))}</span></span>
          </label>
          ${targetInputs}
        </div>`;
      }).join("")
    : `<div class="empty-state"><p>Your library is empty. Add an exercise below.</p></div>`;
  markRoutinePickerGroups();
}

// Moves rows into place without re-rendering, so typed rep ranges are kept.
function arrangeRoutinePicker() {
  const container = document.getElementById("routine-exercise-picker");
  const rows = new Map([...container.querySelectorAll(".exercise-choice-row")].map((row) => [row.dataset.exerciseId, row]));
  routinePickerOrder(routineTickOrder).forEach((exercise) => {
    const row = rows.get(exercise.id);
    if (row) {
      container.appendChild(row);
    }
  });
  markRoutinePickerGroups();
}

// Ticking moves an exercise to the end of the selected group and shows its rep range, starting from the default.
export function handleRoutinePickerChange(event) {
  const checkbox = event.target.closest("input[name='exercise']");
  if (!checkbox) {
    return;
  }
  routineTickOrder = routineTickOrder.filter((id) => id !== checkbox.value);
  if (checkbox.checked) {
    routineTickOrder.push(checkbox.value);
  }
  const row = checkbox.closest(".exercise-choice-row");
  const targets = row.querySelector(".rep-range-inputs");
  if (checkbox.checked) {
    const fallback = defaultRoutineRepRange();
    targets.querySelector("[data-sets]").value = fallback.sets;
    if (targets.querySelector("[data-rep-min]")) {
      targets.querySelector("[data-rep-min]").value = fallback.min;
      targets.querySelector("[data-rep-max]").value = fallback.max;
    }
  } else {
    delete row.dataset.rest;
  }
  targets.classList.toggle("is-hidden", !checkbox.checked);
  arrangeRoutinePicker();
}

// Hides picker rows that don't match, so ticks and rep ranges on hidden rows are kept.
export function filterRoutinePicker() {
  const query = document.getElementById("routine-exercise-search").value.trim();
  let visible = 0;
  document.querySelectorAll("#routine-exercise-picker .exercise-choice-row").forEach((row) => {
    const exercise = app.state.exercises.find((item) => item.id === row.querySelector("input[name='exercise']").value);
    const show = !exercise || exerciseMatches(exercise, query);
    row.classList.toggle("is-hidden", !show);
    visible += show ? 1 : 0;
  });
  const empty = document.getElementById("routine-exercise-empty");
  const noMatches = Boolean(query) && visible === 0;
  empty.innerHTML = noMatches ? noMatchMarkup(query, "routine") : "";
  empty.classList.toggle("is-hidden", !noMatches);
  document.getElementById("routine-exercise-picker").classList.toggle("is-hidden", noMatches);
}

export async function saveRoutine(event) {
  event.preventDefault();
  const ranges = readRoutinePicker();
  const payload = {
    name: document.getElementById("routine-name").value.trim(),
    exercises: [...ranges].map(([exerciseId, range], index) => {
      const exercise = app.state.exercises.find((candidate) => candidate.id === exerciseId) || {};
      const reps = usesReps(exercise);
      const restChoice = document.getElementById("routine-rest").value;
      return {
        exerciseId,
        position: index + 1,
        targetSets: range.sets,
        targetRepsMin: reps ? range.min : null,
        targetRepsMax: reps ? range.max : null,
        restSeconds: restChoice === MIXED_REST ? range.rest || 90 : Number(restChoice),
      };
    }),
  };
  const errorField = document.getElementById("routine-form-error");
  if (!payload.name || !payload.exercises.length) {
    errorField.textContent = payload.name ? "Choose at least one exercise." : "Give the routine a name.";
    return;
  }
  for (const item of payload.exercises) {
    const setsError = Number.isInteger(item.targetSets) && item.targetSets >= 1 && item.targetSets <= 30
      ? ""
      : "Sets must be a whole number from 1 to 30.";
    const error = setsError || (item.targetRepsMin === null ? "" : repRangeError(item.targetRepsMin, item.targetRepsMax));
    if (error) {
      const name = app.state.exercises.find((candidate) => candidate.id === item.exerciseId)?.name || "An exercise";
      errorField.textContent = `${name}: ${error}`;
      return;
    }
  }
  const submit = elements.routineForm.querySelector("button[type='submit']");
  submit.disabled = true;
  try {
    const routineId = document.getElementById("routine-id").value;
    const duplicateName = app.state.routines.find((routine) => routine.id !== routineId && routine.name.toLowerCase() === payload.name.toLowerCase());
    if (duplicateName) {
      throw new Error(`You already have a routine called ${duplicateName.name}.`);
    }
    if (app.mode === "guest") {
      const exercises = payload.exercises.map((item) => {
        const exercise = app.state.exercises.find((candidate) => candidate.id === item.exerciseId);
        return { ...item, name: exercise.name, trackingType: exercise.trackingType, targetReps: item.targetRepsMin };
      });
      const existing = app.state.routines.find((routine) => routine.id === routineId);
      if (existing) {
        Object.assign(existing, { name: payload.name, exercises });
      } else {
        app.state.routines.push({ id: makeId("routine"), name: payload.name, notes: "", exercises });
      }
      persistGuestState();
    } else {
      await apiFetch(`/api/tracker/routines${routineId ? `?id=${encodeURIComponent(routineId)}` : ""}`, {
        method: routineId ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      await reloadOwnerData();
    }
    elements.routineDialog.close();
    renderAll();
    toast(routineId ? "Routine updated." : "Routine created.");
  } catch (error) {
    document.getElementById("routine-form-error").textContent = error.message;
  } finally {
    submit.disabled = false;
  }
}
