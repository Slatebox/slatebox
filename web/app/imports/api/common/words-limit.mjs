// How much a person may say at once, on the start page and in Ask Slatebox: the one place for that number, in the page and on
// the server. Longer words are never cut: the box keeps them all, says by how much they are too long, and sends nothing until
// they fit. Small and free of imports: every page's first load reads it (first-slate-stored.mjs).

export const WORDS_MAX = 6000
/** The same as a sentence says it. */
export const WORDS_SAID = '6,000'
/** What one message holds: their words, and the few Slatebox puts round them ("Make an infographic about …", start-goals.mjs). */
export const MESSAGE_MAX = WORDS_MAX + 400

/** How long words are to a person: an emoji is one character, not two. */
export const lengthOf = (text) => { let n = 0; for (const _ of String(text ?? '')) n += 1; return n }
/** Whether words fit. Nothing that is not text does. */
export const fitsWords = (text, most = WORDS_MAX) => typeof text === 'string' && (text.length <= most || (text.length <= most * 2 && lengthOf(text) <= most))
/** By how many characters words are too long, 0 when they fit. The spaces round them are not counted: they are not sent. */
export const tooLongBy = (text, most = WORDS_MAX) => { const words = String(text ?? '').trim(); return fitsWords(words, most) ? 0 : lengthOf(words) - most }
/** What the box says then, or ''. */
export function tooLongLine(text, most = WORDS_MAX) {
  const over = tooLongBy(text, most)
  return over ? `That is ${over.toLocaleString('en-US')} ${over === 1 ? 'character' : 'characters'} too long. Up to ${most.toLocaleString('en-US')} fit in one message.` : ''
}
