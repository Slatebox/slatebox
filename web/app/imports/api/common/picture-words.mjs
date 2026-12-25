// The words the picture search says, the same in the style bar, the slate's background and Ask Slatebox (pure).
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
export const WEB_PICTURES_LINE = 'These pictures are from the web and may be copyrighted. Check the site each one is from before you use it.'
/** How many pictures a search has shown so far, for people who cannot see them arrive. */
export const READ_OUT = Object.freeze({ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' })
export const foundLine = (count) => `${count} ${count === 1 ? 'picture' : 'pictures'} found.`
/** A further page of results after the first ones, none of them twice. */
export const withMore = (had, next) => { const keyOf = (item) => item.id || item.link; const seen = new Set(had.map(keyOf)); return [...had, ...next.filter((item) => !seen.has(keyOf(item)))] }
export const SEARCH_COUNTS = 'A search counts as agent use.'
export const PICTURES_OFF = 'Picture search is not on for you on this server. You can still upload a picture.'
export const SEARCH_FAILED = 'Pictures could not be searched just now. Try again in a moment.'
