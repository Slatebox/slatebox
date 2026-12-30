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

/** Whether a slate's name is one nobody gave it: none, or the name a new slate starts with. */
export const untitledSlateName = name => typeof name !== 'string' || !name.trim() || /^untitled( slate)?$/i.test(name.trim())

/**
 * The name a page made on an empty slate (a flyer, an invitation) gives it: its headline, the words in the largest letters, top to bottom
 * where a design splits them. '' where no words stand out, or where they are too long for a name.
 */
export function headlineName(notes) {
  const said = (notes ?? []).map(({ options: o = {} }) => ({ text: words(o.text), size: Number(o.fontSize) || 0, x: Number(o.xPos) || 0, y: Number(o.yPos) || 0 })).filter(({ text, size }) => size > 0 && /\p{L}/u.test(text))
  const most = Math.max(0, ...said.map(({ size }) => size))
  const large = said.filter(({ size }) => size > most * 0.8)
  if (!large.length || large.length === said.length && said.length > 1) return ''
  const line = large.sort((a, b) => a.y - b.y || a.x - b.x).map(({ text }) => text).join(' ')
  return short(line) ? line : ''
}

/**
 * The name a finished drawing gives its slate: its title, and only while nobody has named the slate. '' for none.
 * begun: what the drawing was started with, kept with the conversation (titled: SlateAIRunner.jsx).
 */
export const drawingNamesSlate = (name, begun) => (begun?.titled && untitledSlateName(name) ? firstNoteWords(begun.titled).slice(0, 100) : '')

/** What the agent is told of the first note: without it the agent begins with a title of its own, and the slate has two. '' with no words on it. */
export function titleStands(text) {
  const title = words(text)
  return title ? `A note with the title ${JSON.stringify(title)} already stands on the slate; its id is "main". It is the title, also when a title or heading is asked for above. Make no other note or category that names the whole, be it shorter, longer or in other words (no "Home Network" beside "Home Network Diagram"): the first one you make is the first part under it. Only a note asked for by its very words is still made.` : ''
}

/** What the agent is told of steps, for a drawing laid out as a tree (drawn-tree.mjs): else each of them hung on the title, side by side. */
export const STEPS_LEAD = 'Look first whether the parts follow one another: the steps of a process, a flow, an order of work. If they do, they are a chain, and every step hangs on the step right before it, never all of them on the title. For the steps receive, check, pay: receive has parentCategoryIds ["main"], check has [the id of receive], pay has [the id of check]. The details of a step hang on that step. Only parts that have no order hang side by side on "main".'

/** How the first note was made, to tell later whether somebody touched it (ui/components/ai/drawing.mjs): its height, and the rest as one string. */
export function noteLook(note) {
  const { height, ...rest } = note?.v2?.options ?? note?.options ?? {}
  return { height, rest: JSON.stringify(rest) }
}
