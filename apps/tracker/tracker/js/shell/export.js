// Download everything as JSON.

import { apiFetch } from "../core/api.js";
import { toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { localDateKey } from "../lib/dates.js";

export async function exportData() {
  try {
    const data = app.mode === "owner"
      ? await apiFetch("/api/tracker/export")
      : { exportedAt: new Date().toISOString(), ...app.state };
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    link.download = `daily-log-${localDateKey()}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } catch (error) {
    toast(error.message, true);
  }
}
