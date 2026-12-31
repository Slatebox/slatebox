// How much of a person's words a finished page is made of. A resume of three pages is within it. The rules of this folder read those words
// many times over; of more than this no finished page is tried, and the agent draws the design as it does any other.
//
//   readable(text)      whether finished pages are made of so much
//   READ_MOST           the most letters, blanks counted
//
// A word of hundreds of letters or digits is none: nothing here looks for anything in it. Pure.
export const READ_MOST = 8000, WORD_MOST = 200

const wordsFit = (text) => text.split(/[^\p{L}\p{N}]+/u).every((word) => word.length <= WORD_MOST)
export const readable = (text, most = READ_MOST) => { const words = String(text ?? ''); return words.length <= most && wordsFit(words) }
