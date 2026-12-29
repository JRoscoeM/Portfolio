// The note editor. It keeps its own draft so a background refresh never touches what you're typing,
// saves a moment after you stop, and asks before overwriting a change made somewhere else.

import { apiFetch } from "../core/api.js";
import { persistGuestState } from "../core/data.js";
import { refreshIcons, toast } from "../core/dom.js";
import { app } from "../core/store.js";
import { send } from "../core/sync.js";
import { makeUuid } from "../lib/format.js";
import { navigate } from "../shell/render.js";
import { continueList, formatEdit } from "./format.js";
import { renderNoteList } from "./list.js";
import { renderMarkdown } from "./markdown.js";

const API = "/api/tracker/notes";
const SAVE_DELAY = 900;
const byId = (id) => document.getElementById(id);

// One of these per open note. Saves hold on to theirs, so switching notes can't cross the wires.
let open = null;

export const openNoteId = () => open?.id || null;
export const hasUnsavedNote = () => Boolean(open && (open.dirty || open.saving));

const fields = (note) => ({ title: note.title, body: note.body, tags: note.tags, pinned: note.pinned, archived: note.archived });

function parseTags(text) {
  return [...new Set(text.split(",").map((tag) => tag.trim().replace(/^#/, "").toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 10);
}

// Keeps the list entry in step with the draft.
function upsert(note) {
  const summary = { ...note, snippet: note.body.slice(0, 160) };
  if (app.mode === "owner") delete summary.body;
  const index = app.state.notes.findIndex((item) => item.id === note.id);
  if (index < 0) app.state.notes.unshift(summary);
  else app.state.notes[index] = summary;
}

function status(session, text) {
  if (session === open) byId("note-status").textContent = text;
}

function fill(note) {
  byId("note-title").value = note.title;
  byId("note-body").value = note.body;
  byId("note-tags").value = note.tags.join(", ");
  syncButtons(note);
  if (!byId("note-preview").classList.contains("is-hidden")) byId("note-preview").innerHTML = renderMarkdown(note.body);
}

function syncButtons(note) {
  byId("note-pin").setAttribute("aria-pressed", String(note.pinned));
  byId("note-pin").querySelector("span").textContent = note.pinned ? "Unpin" : "Pin";
  byId("note-archive").querySelector("span").textContent = note.archived ? "Restore" : "Archive";
}

function setPreview(on) {
  byId("note-preview").classList.toggle("is-hidden", !on);
  byId("note-body").classList.toggle("is-hidden", on);
  byId("note-preview-toggle").setAttribute("aria-pressed", String(on));
  byId("note-preview-toggle").querySelector("span").textContent = on ? "Edit" : "Preview";
  if (on) byId("note-preview").innerHTML = renderMarkdown(byId("note-body").value);
}

function showEditor(visible) {
  byId("note-editor").classList.toggle("is-hidden", !visible);
  byId("note-placeholder").classList.toggle("is-hidden", visible);
  byId("view-notes").classList.toggle("is-editing", visible);
  byId("note-conflict").classList.add("is-hidden");
}

function setLoading(loading) {
  byId("note-editor").querySelectorAll("input, textarea, button[data-note-control]").forEach((control) => { control.disabled = loading; });
}

export function newNote(title = "") {
  const now = new Date().toISOString();
  const note = { id: makeUuid(), title, body: "", tags: [], pinned: false, archived: false, version: 1, createdAt: now, updatedAt: now };
  upsert(note);
  let created = Promise.resolve();
  if (app.mode === "guest") persistGuestState();
  else {
    created = send("POST", API, { id: note.id, title }).catch((error) => {
      app.state.notes = app.state.notes.filter((item) => item.id !== note.id);
      toast(error.message, true);
    });
  }
  leaveNote();
  open = { id: note.id, note, chain: created, dirty: false, saving: 0, timer: null, conflict: null, isNew: !title };
  fill(note);
  setLoading(false);
  setPreview(false);
  showEditor(true);
  status(open, "");
  return note.id;
}

export async function openNote(id) {
  if (open?.id === id) {
    showEditor(true);
    return;
  }
  const summary = app.state.notes.find((note) => note.id === id);
  leaveNote();
  if (!summary) {
    navigate("notes");
    return;
  }
  const session = { id, note: { ...summary, body: summary.body || "" }, chain: Promise.resolve(), dirty: false, saving: 0, timer: null, conflict: null };
  open = session;
  fill(session.note);
  showEditor(true);
  setPreview(false);
  status(session, "");
  setLoading(app.mode === "owner");
  if (app.mode !== "owner") {
    setPreview(Boolean(session.note.body));
    return;
  }
  try {
    const { note } = await apiFetch(`${API}?id=${id}`);
    if (session !== open) return;
    session.note = note;
    fill(note);
    setLoading(false);
    setPreview(Boolean(note.body));
  } catch (error) {
    status(session, "Couldn't load this note.");
    toast(error.message, true);
  }
}

// Saves what's pending and lets go. A note you made but never wrote in is thrown away.
export function leaveNote() {
  const session = open;
  if (!session) return;
  const { title, body, tags } = session.note;
  if (session.isNew && !title && !body && !tags.length) removeNote(session);
  else if (session.dirty && !session.conflict) save(session);
  window.clearTimeout(session.timer);
  open = null;
  showEditor(false);
}

function edited() {
  const session = open;
  if (!session) return;
  Object.assign(session.note, {
    title: byId("note-title").value,
    body: byId("note-body").value,
    tags: parseTags(byId("note-tags").value),
    updatedAt: new Date().toISOString(),
  });
  changed(session, SAVE_DELAY);
}

function changed(session, delay) {
  session.dirty = true;
  upsert(session.note);
  renderNoteList(openNoteId());
  refreshIcons();
  window.clearTimeout(session.timer);
  if (app.mode === "guest") {
    persistGuestState();
    session.dirty = false;
    status(session, "Saved");
  } else if (!session.conflict) {
    status(session, "Unsaved changes");
    session.timer = window.setTimeout(() => save(session), delay);
  }
}

// Saves for one note run one after another, each naming the version the last one produced.
function save(session) {
  window.clearTimeout(session.timer);
  session.saving += 1;
  session.chain = session.chain.then(async () => {
    if (!session.dirty || session.conflict) return;
    session.dirty = false;
    status(session, "Saving…");
    try {
      const { note } = await send("PATCH", `${API}?id=${session.id}`, { ...fields(session.note), version: session.note.version });
      session.note.version = note.version;
      status(session, session.dirty ? "Unsaved changes" : "Saved");
    } catch (error) {
      session.dirty = true;
      if (error.status === 409 && error.data.note) {
        session.conflict = error.data.note;
        if (session === open) byId("note-conflict").classList.remove("is-hidden");
        else toast(`"${session.note.title || "A note"}" changed somewhere else, so your last edit wasn't saved.`, true);
      } else {
        toast(error.message, true);
      }
      status(session, "Not saved");
    }
  }).finally(() => { session.saving -= 1; });
  return session.chain;
}

function removeNote(session) {
  window.clearTimeout(session.timer);
  session.dirty = false;
  app.state.notes = app.state.notes.filter((note) => note.id !== session.id);
  if (app.mode === "guest") persistGuestState();
  else session.chain = session.chain.then(() => send("DELETE", `${API}?id=${session.id}`)).catch((error) => toast(error.message, true));
}

// Goes through insertText so Ctrl+Z still works.
function applyEdit({ from, to, insert, selectStart, selectEnd }) {
  const body = byId("note-body");
  body.focus();
  body.setSelectionRange(from, to);
  const typed = insert ? document.execCommand("insertText", false, insert) : document.execCommand("delete");
  if (!typed) {
    body.setRangeText(insert, from, to);
    edited();
  }
  body.setSelectionRange(selectStart, selectEnd);
}

function setupFormatting() {
  const body = byId("note-body");
  document.querySelectorAll("[data-format]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!open) return;
      if (body.classList.contains("is-hidden")) setPreview(false);
      applyEdit(formatEdit(body.value, body.selectionStart, body.selectionEnd, button.dataset.format));
    });
  });
  body.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const edit = continueList(body.value, body.selectionStart, body.selectionEnd);
    if (!edit) return;
    event.preventDefault();
    applyEdit(edit);
  });
}

export function setupNoteEditor() {
  setupFormatting();
  ["note-title", "note-body", "note-tags"].forEach((id) => byId(id).addEventListener("input", edited));
  byId("note-preview-toggle").addEventListener("click", () => setPreview(byId("note-preview").classList.contains("is-hidden")));
  const toggle = (key) => () => {
    if (!open) return;
    open.note[key] = !open.note[key];
    open.note.updatedAt = new Date().toISOString();
    syncButtons(open.note);
    changed(open, 0);
    if (key === "archived") toast(open.note.archived ? "Note archived." : "Note restored.");
  };
  byId("note-pin").addEventListener("click", toggle("pinned"));
  byId("note-archive").addEventListener("click", toggle("archived"));
  byId("note-delete").addEventListener("click", () => {
    if (!open || !window.confirm("Delete this note for good?")) return;
    const session = open;
    removeNote(session);
    open = null;
    showEditor(false);
    navigate("notes");
  });
  byId("note-load-theirs").addEventListener("click", () => {
    const session = open;
    if (!session?.conflict) return;
    session.note = session.conflict;
    session.conflict = null;
    session.dirty = false;
    upsert(session.note);
    fill(session.note);
    if (byId("note-preview").classList.contains("is-hidden")) setPreview(false);
    byId("note-conflict").classList.add("is-hidden");
    renderNoteList(session.id);
    refreshIcons();
    status(session, "Loaded the newer copy.");
  });
  byId("note-keep-mine").addEventListener("click", () => {
    const session = open;
    if (!session?.conflict) return;
    session.note.version = session.conflict.version;
    session.conflict = null;
    session.dirty = true;
    byId("note-conflict").classList.add("is-hidden");
    save(session);
  });
  window.addEventListener("beforeunload", (event) => {
    if (hasUnsavedNote()) {
      if (open.dirty && !open.conflict) save(open);
      event.preventDefault();
    }
  });
}
