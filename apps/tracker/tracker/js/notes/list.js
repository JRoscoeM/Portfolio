// The list of notes beside the editor: sorting, search, and the archive toggle.

import { apiFetch } from "../core/api.js";
import { app } from "../core/store.js";
import { escapeHtml } from "../lib/format.js";

const byId = (id) => document.getElementById(id);
let query = "";
let archived = false;
let matches = null; // ids from the server's search, since bodies aren't all loaded

export function noteTitle(note) {
  return note.title || String(note.body || note.snippet || "").trim().split("\n")[0].slice(0, 60) || "Untitled";
}

export function sortedNotes(notes) {
  return [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

function found(note) {
  if (!query) return true;
  if (app.mode === "owner") return !matches || matches.has(note.id);
  return `${note.title} ${note.body || ""} ${note.tags.join(" ")}`.toLowerCase().includes(query.toLowerCase());
}

export function renderNoteList(openId) {
  const notes = sortedNotes(app.state.notes).filter((note) => note.archived === archived && found(note));
  byId("note-list").innerHTML = notes.length
    ? notes.map((note) => `
      <li>
        <a class="note-link ${note.id === openId ? "is-active" : ""}" href="#/notes/${escapeHtml(note.id)}"${note.id === openId ? ' aria-current="true"' : ""}>
          <span class="note-link-title">${note.pinned ? '<i data-lucide="pin" aria-hidden="true"></i><span class="visually-hidden">Pinned: </span>' : ""}${escapeHtml(noteTitle(note))}</span>
          <span class="entry-meta">${escapeHtml(note.tags.map((tag) => `#${tag}`).join(" "))}</span>
        </a>
      </li>`).join("")
    : `<li class="empty-line">${query ? "No notes match." : archived ? "Nothing archived." : "No notes yet."}</li>`;
}

export function setupNoteList(rerender) {
  let timer = null;
  byId("note-search").addEventListener("input", (event) => {
    query = event.target.value.trim();
    matches = null;
    window.clearTimeout(timer);
    rerender();
    if (!query || app.mode !== "owner") return;
    timer = window.setTimeout(async () => {
      const asked = query;
      try {
        const { ids } = await apiFetch(`/api/tracker/notes?q=${encodeURIComponent(asked)}`);
        if (asked === query) {
          matches = new Set(ids);
          rerender();
        }
      } catch (error) {
        console.warn("Note search failed", error);
      }
    }, 300);
  });
  byId("note-archived").addEventListener("change", (event) => {
    archived = event.target.checked;
    rerender();
  });
}
