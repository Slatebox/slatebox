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

/** The person's own words when they are short, else the agent's title, else the beginning of what the slate is about. */
export function firstNoteWords({ asked, title, about } = {}) {
  const own = [asked, title, about].map(words)
  const fits = own.find(short)
  if (fits) return fits
  const longer = own[2] || own[1] || own[0]
  const letters = [...longer.split(' ').slice(0, TITLE_WORDS).join(' ')].slice(0, LONGEST)
  while (count(letters.join('')) > TITLE_WORDS) letters.pop()
  const start = letters.join('').trim()
  return start && start !== longer ? `${start}…` : start
}
