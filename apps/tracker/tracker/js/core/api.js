// One fetch wrapper for the whole app. Non-2xx responses throw, so callers just try/catch.

import { app } from "./store.js";

let sessionExpired = () => {};

// session.js says what happens when a signed-in request comes back 401.
export function onSessionExpired(handler) {
  sessionExpired = handler;
}

export async function apiFetch(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "The request could not be completed.");
    error.status = response.status;
    error.data = data;
    if (response.status === 401 && app.mode === "owner") {
      sessionExpired();
    }
    throw error;
  }
  return data;
}
