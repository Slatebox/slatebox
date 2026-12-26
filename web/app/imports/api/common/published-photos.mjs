// The photos people put on a slate and the copy of it a published talk plays: which of them a visitor is given, and what
// Publish says of the others. One rule for both, so the line on the page is never another than the copy
// (server/methods/presentationDeck.mjs playerSlate). Pure.
import { isStudentAccount } from './classroom.mjs'
import { withoutOriginals } from './design/cutout-address.mjs'
import { safeImageUrl } from '../../ui/components/presentations/presentationCompose.mjs'

const SHOWN = false
/**
 * Whether a talk this person publishes from now on shows them too. The one place to change: Publish (presentations.js) and its
 * line both ask here, and nothing else that makes a copy does, so a talk published before stays without them, whatever makes
 * its copy anew. A student's account never shows any; whose photo it is on a slate a class worked on is for the teacher who
 * publishes it. A note a board hides is out of the copy before its photo is looked at.
 */
export const ownPhotosShown = (publisher, shown = SHOWN) => shown && !isStudentAccount(publisher)

/** The address of a note's picture in the copy, or null. A style's own (its art, one found for a step with its credit) always; a person's only when asked for (own). From a safe link only, and a cut-out without the photo it was made from. */
export const publishedPicture = (options, { own = false } = {}) => (options?.styleRole || own ? safeImageUrl(withoutOriginals(options?.image)) : null)

const pictured = (url) => typeof url === 'string' && url.trim() !== '' && url !== 'none'
/** How many photos of a slate its published copy goes without: those on its notes (without the ones a board hides), and the one behind them all. */
export const photosKeptBack = (nodes, containerStyle, how) =>
  (nodes ?? []).filter(({ options } = {}) => pictured(options?.image) && !options.styleRole && !publishedPicture(options, how)).length + (pictured(containerStyle?.backgroundImage) ? 1 : 0)

/** What whoever publishes is told of them before they press; '' when there are none. */
export const photosLine = (count) => (count > 0 ? `${count} ${count === 1 ? 'photo on this slate isn\'t' : 'photos on this slate aren\'t'} shown to visitors.` : '')
/** And once it is published, when the talk had to be shown as the slate's own drawing, which has them (presentations.js publishedLook gave no copy). */
export const photosDrawnLine = (count) => (count > 0 ? `This presentation shows your photo${count === 1 ? '' : 's'}, because it is shown as you drew it.` : '')
