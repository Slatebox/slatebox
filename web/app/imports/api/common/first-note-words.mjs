// The words of the first note some kinds begin with (scribe). It holds a title: the agent's own wording of the whole
// request made it a column of text taller than the drawing under it.
export const TITLE_WORDS = 8
const LONGEST = 80
// Chinese, Japanese, Korean and Thai are written with few or no spaces: about three letters are a word.
const WIDE = /[\u0e00-\u0e7f\u1100-\u11ff\u3000-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/g
const LETTERS_A_WORD = 3

const words = (text) => (typeof text === 'string' ? text : '').replace(/\s+/g, ' ').trim()
const count = (text) => Math.max(text ? text.split(' ').length : 0, (text.match(WIDE)?.length ?? 0) / LETTERS_A_WORD)
const short = (text) => Boolean(text) && text.length <= LONGEST && count(text) <= TITLE_WORDS

/**
 * The agent's title, else what the slate is about when that is short, else the person's words when they are, else the
 * beginning of what it is about. The title comes first: a request is never put on a slate as it was typed (2026-12-26).
 */
export function firstNoteWords({ asked, title, about } = {}) {
  // (words of more than one line are a request with its answer, or a text: never a title)
  const own = [title, about, /\n/.test(typeof asked === 'string' ? asked.trim() : '') ? '' : asked].map(words)
  const fits = own.find(short)
  if (fits) return fits
  const longer = own[1] || own[0] || words(asked)
  const letters = [...longer.split(' ').slice(0, TITLE_WORDS).join(' ')].slice(0, LONGEST)
  while (count(letters.join('')) > TITLE_WORDS) letters.pop()
  const start = letters.join('').trim()
  return start && start !== longer ? `${start}…` : start
}

/** How the first note was made, to tell later whether somebody touched it (ui/components/ai/drawing.mjs): its height, and the rest as one string. */
export function noteLook(note) {
  const { height, ...rest } = note?.v2?.options ?? note?.options ?? {}
  return { height, rest: JSON.stringify(rest) }
}
