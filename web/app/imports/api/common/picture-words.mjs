// The words the picture search says, the same in the style bar, the slate's background and Ask Slatebox (pure).
import { OWN_DESIGN_URL } from './own-design.mjs'
/** Nothing found by Google's search, where the open collections are off. */
export const NO_WEB_PICTURES = 'No pictures found. Try other words.'
// draw: whether this person can have Slatebox draw it from where they search (its chat is open to them, and an agent answers).
export const nothingFound = (query, { draw = false } = {}) => `Nothing found for "${query}". Try a simpler English word${draw ? ', ask Slatebox to draw it,' : ''} or upload your own picture.`
// What the sources allow, and no more: each frees the work itself, and none speaks for the people or brands in it.
export const OPEN_PICTURES_LINE = 'Public domain or CC0: free to use, also commercially. People and brands shown may have rights of their own.'
export const NOTE_CREDIT_LINE = 'The credit stays with the note.'
/** A note whose own facts leave no place for the credit (picture-credit.mjs roomForCredit). */
export { CREDIT_IN_FILE_LINE } from './picture-credit.mjs'
// Google's own results, until its search ends: from any site, with no license given.
export const WEB_PICTURES_LINE = 'These pictures are from the web and belong to their owners. Use one only where its owner allows it.'
/** Where to read more, and what the link says. */
export const WEB_PICTURES_MORE = Object.freeze({ label: 'What you may use', href: OWN_DESIGN_URL })
/** How many pictures a search has shown so far, for people who cannot see them arrive. */
export const READ_OUT = Object.freeze({ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' })
export const foundLine = (count) => `${count} ${count === 1 ? 'picture' : 'pictures'} found.`
/** A further page of results after the first ones, none of them twice. */
export const withMore = (had, next) => { const keyOf = (item) => item.id || item.link; const seen = new Set(had.map(keyOf)); return [...had, ...next.filter((item) => !seen.has(keyOf(item)))] }
/** Above the card, once its search has an answer: never before, and never where the search was refused. */
export const lookedFor = (query) => `I looked for public domain and CC0 pictures of ${query}.`
/** What a guest hears wherever they would search: what an account brings on this server. needPro: a new account has no search of its own
 *  (metering/context.mjs proNeededHere: Slatebox Cloud, never a self-hosted server that leaves it to everybody). */
export const guestPictures = (needPro) => (needPro
  ? 'Finding pictures comes with Slatebox Pro or a balance. Signing in is the first step.'
  : 'Finding pictures needs an account. Sign in to search.')
/** The same in a presentation, where the open collections are on: their pictures cost it nothing on any plan (methods/images.js ownPicturesOpen). */
export const DECK_PICTURES_ACCOUNT = 'Sign in to add pictures. An account is free.'
// The page's copy of that answer (slates.open: picturesNeedPro). Until it is here, a server that counts use is taken to need Pro.
let needProHere = null
export const picturesNeedProTold = (yes) => { needProHere = yes }
export const guestPicturesHere = () => guestPictures(needProHere ?? globalThis.Meteor?.settings?.public?.metered === true)
export const SEARCH_COUNTS = 'A search counts as agent use.'
export const PICTURES_OFF = 'Picture search is not on for you on this server. You can still upload a picture.'
export const SEARCH_FAILED = 'Pictures could not be searched just now. Try again in a moment.'
