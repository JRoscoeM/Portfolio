// The Notes screen: routes to the list and editor.

import { refreshIcons } from "../core/dom.js";
import { navigate } from "../shell/render.js";
import { leaveNote, newNote, openNote, openNoteId, setupNoteEditor } from "./editor.js";
import { renderNoteList, setupNoteList } from "./list.js";

export function renderNotes() {
  renderNoteList(openNoteId());
}

export function showNote(id) {
  if (id) openNote(id);
  else leaveNote();
}

export function setupNotes() {
  setupNoteList(() => {
    renderNotes();
    refreshIcons();
  });
  setupNoteEditor();
}

export const noteActions = {
  "new-note": () => navigate(`notes/${newNote()}`),
};
