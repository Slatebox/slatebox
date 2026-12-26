// How a button asks for photos (eager, a few lines): the canvas page's photo layer (its own chunk) hears it and opens the
// file picker. noteId: the note whose picture is to be replaced; none adds new photos. done():
// called once that note has its new picture.
export const PHOTOS_EVENT = 'slatebox:photos'
/** Fired on window when the photo layer's card comes, changes or goes (data-photo-card): on a phone it stands at the canvas's top. */
export const PHOTO_CARD_MOVED = 'slatebox:photo-card'
/** The question about what a photo shows is put away: they have gone on to something else. */
export const PHOTO_WORDS_LATER = 'slatebox:photo-words-later'
/** The words of a note were changed on this page: { id }. The other sizes of a design may still say the old ones (design/SizesCard.jsx). */
export const WORDS_CHANGED = 'slatebox:words-changed'
export const wordsChanged = ({ id }) => window.dispatchEvent(new CustomEvent(WORDS_CHANGED, { detail: { id } }))
export const loadPhotoLayer = () => import('./PhotoLayer')
export function askForPhotos(detail = {}) {
  window.dispatchEvent(new CustomEvent(PHOTOS_EVENT, { detail }))
}
