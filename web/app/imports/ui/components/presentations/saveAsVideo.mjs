// "Save as video (MP4)": one dialog (video/open.jsx), and these words wherever there is a way to it: Export, the menu beside
// Present, the presenter, where a presentation is published, and Ask Slatebox. The dialog's code is fetched on the press.
export const SAVE_VIDEO = 'Save as video (MP4)'
export const ONE_IS_MADE = 'A video is being made. The next one can start when it is ready.'
export const NOT_OPEN = 'The slate is still opening. Try again in a moment.'
export const NOT_LOADED = 'The video maker could not be loaded. Check your connection, and try again.'

/**
 * Opens the dialog on the slate as it is on screen now: as Present plays it (a board's own notes are in it, what a board still
 * hides is not). engine: the slate's own, for a caller that has it; else the one the canvas has open (what the page keeps of a slate
 * beside it, jotai's currentSlate, cannot be drawn). presentationId: the version to film (the newest one when there is none).
 * onClose(): the dialog has gone, whichever way. → '' once it is open, or why it is not, in a sentence
 */
export async function saveAsVideo({ engine = window.slate?.v2 ?? window.slate, shareId, title = '', shape, presentationId, onClose }) {
  if (typeof engine?.exportJSON !== 'function') return NOT_OPEN
  try {
    const [{ openVideo }, { stageCopy }] = await Promise.all([import('./video/open.jsx'), import('./stageCopy.mjs')]), slateJSON = stageCopy(engine)
    if (!slateJSON) return NOT_OPEN
    const name = title || JSON.parse(slateJSON)?.options?.name || 'Presentation'
    return openVideo({ shareId, slateJSON, title: name, ...(shape && { shape }), ...(presentationId && { presentationId }), ...(onClose && { onClose }) }) ? '' : ONE_IS_MADE
  } catch { return NOT_LOADED }
}
/** Closes the dialog, if it is open. */
export const closeVideoDialog = () => import('./video/open.jsx').then(({ closeVideo }) => closeVideo(), () => {})
