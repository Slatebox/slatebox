// The words in the phone's "Edit text" sheet (PhoneTextSheet.jsx) while it is open on a note, for the page that must close
// the note itself: the right to edit ended, or the session did (offlineCanvas.js closeNote).
let sheet = null

/** `read` answers { id, text } of the sheet's note, or null when nothing was typed, and leaves the sheet nothing to keep. */
export function holdPhoneText(read) {
  sheet = read
  return () => { if (sheet === read) sheet = null }
}

export const takePhoneText = () => sheet?.() ?? null
