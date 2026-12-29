// The workout stopwatch and the rest countdown.

import { elements, refreshIcons, toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { formatDuration } from "../lib/format.js";

let workoutClock = null;

let restClock = null;

let restRemaining = 0;

export function startWorkoutClock() {
  stopWorkoutClock();
  workoutClock = window.setInterval(updateWorkoutClock, 1000);
  updateWorkoutClock();
}

export function stopWorkoutClock() {
  if (workoutClock) {
    window.clearInterval(workoutClock);
    workoutClock = null;
  }
}

export function updateWorkoutClock() {
  const display = document.querySelector(".workout-timer");
  if (display && app.activeWorkout) {
    display.textContent = formatDuration((Date.now() - new Date(app.activeWorkout.startedAt).getTime()) / 1000);
  }
}

export function startRestTimer(seconds) {
  stopRestTimer();
  restRemaining = Number(seconds || 90);
  elements.restTimer.classList.remove("is-hidden");
  renderRestTimer();
  restClock = window.setInterval(() => {
    restRemaining -= 1;
    renderRestTimer();
    if (restRemaining <= 0) {
      stopRestTimer();
      toast("Rest complete. Next set.");
    }
  }, 1000);
}

function renderRestTimer() {
  elements.restTimer.innerHTML = `
    <div><span class="section-kicker">Rest</span><span class="rest-time">${formatDuration(restRemaining)}</span></div>
    <button id="extend-rest" type="button" aria-label="Add 30 seconds" title="Add 30 seconds">+30</button>
    <button id="close-rest" type="button" aria-label="Dismiss rest timer" title="Dismiss"><i data-lucide="x" aria-hidden="true"></i></button>`;
  document.getElementById("extend-rest").onclick = () => { restRemaining += 30; renderRestTimer(); };
  document.getElementById("close-rest").onclick = stopRestTimer;
  refreshIcons();
}

export function stopRestTimer() {
  if (restClock) {
    window.clearInterval(restClock);
    restClock = null;
  }
  if (elements.restTimer) {
    elements.restTimer.classList.add("is-hidden");
  }
}
