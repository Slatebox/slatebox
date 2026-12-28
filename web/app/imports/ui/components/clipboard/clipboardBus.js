// How a button asks for Copy or Paste of notes (eager, a few lines): the canvas page's clipboard layer (its own chunk) hears
// it inside the press, as a browser asks of whoever uses the clipboard.
export const CLIPBOARD_EVENT = 'slatebox:notes-clipboard'
/** The digest of the notes last copied in this browser: what is on the clipboard is this browser's own when it is the same. */
export const COPIED_KEY = 'slatebox:copied-notes'
export const loadNotesClipboard = () => import('./NotesClipboard')
/** @param {'copy' | 'paste'} what */
export const askNotesClipboard = (what) => window.dispatchEvent(new CustomEvent(CLIPBOARD_EVENT, { detail: { what } }))
/** Whether notes were copied in this browser, so a menu may offer Paste. */
export const notesWereCopied = () => { try { return Boolean(localStorage.getItem(COPIED_KEY)) } catch { return false } }
/** What Copy would take now, for a card of the chat: { ids, refused }. No ids where nothing is selected, or the canvas is not there yet. */
export function notesToCopy() {
  const detail = { what: 'which', ids: [], refused: '' }
  window.dispatchEvent(new CustomEvent(CLIPBOARD_EVENT, { detail }))
  return { ids: detail.ids, refused: detail.refused }
}
