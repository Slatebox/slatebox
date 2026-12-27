// What a copy of a library item, or of a slate somebody may only read, doesn't have, and the sentence its person is told.
export const LEFT_OUT_OF_COPY = Object.freeze({
  notes: 'This slate keeps some notes hidden. Your copy doesn\'t have them.',
  explanations: 'This quiz keeps its explanations for the people who can edit it. Your copy doesn\'t have them.',
})
/** The sentences for what was left out (a list of the keys above; anything else says nothing). */
export const leftOutWords = (kept) => (Array.isArray(kept) ? [...new Set(kept)].filter((key) => Object.hasOwn(LEFT_OUT_OF_COPY, key)).map((key) => LEFT_OUT_OF_COPY[key]) : [])
