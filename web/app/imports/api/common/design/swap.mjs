// Swap, in words both the page and the server use: what a drawing is called, what each of three new ones is told so that they
// really differ, and what is said while they are made and once one is taken. Pure.

/** The most a person may say of what it should be. */
export const SWAP_WORDS = 200
/** How many are drawn at a time, and about how long it takes, in words. */
export const SWAP_TAKES = 3
export const SWAP_ABOUT = 'about a minute'

const clean = (text) => String(text ?? '').slice(0, 2000).replace(/\s+/g, ' ').trim()
const upper = (text) => (text ? text[0].toUpperCase() + text.slice(1) : '')
const lower = (text) => (/^[A-Z][a-z]|^[AI] /.test(text) ? text[0].toLowerCase() + text.slice(1) : text)
const ARTICLE = /^(?:an?|the|one|two|three|some)\s+/i

/** What a drawing on a slate is called: its own title, else the name its design gave it. options: the note's. */
export const titleOf = (options) => clean(/<title>([^<]{1,200})<\/title>/.exec(options?.artwork?.svg ?? options?.svgContent ?? '')?.[1]?.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')) || clean(options?.artwork?.title) || 'Drawing'

/** "A pistachio ice cream bar dipped in chocolate and nuts, one bite gone" is a pistachio ice cream bar. */
export function thingName(title) {
  const all = clean(title).replace(/[.!]+$/, '')
  const short = all.split(/[,;:(]| (?:with|dipped|covered|seen|standing|on|in|at|from|against|beside|next|whose|that|which|and its|its|one bite|growing|crossing|going|asleep|hung|rolling|sitting|lying|coasting|leaning|tied|screwed|held|lifted)\b/i)[0].trim()
  return clean(short).slice(0, 48).trim() || 'Drawing'
}
/** As it stands under its picture: "Double scoop cone". */
export const thingLabel = (title) => upper(thingName(title).replace(ARTICLE, ''))
/** As it stands in a sentence, with a word before it: "the pistachio ice cream bar", "a double scoop cone". */
const the = (title) => `the ${lower(thingName(title).replace(ARTICLE, ''))}`
/** "chairs", "beets and radishes" are; "a glass" is. */
const many = (title) => !/^(?:an?|one)\s/i.test(thingName(title)) && (/[^su]s$/i.test(thingName(title)) || /s and /i.test(thingName(title)))
function one(title) {
  const name = lower(thingName(title))
  if (ARTICLE.test(name) || many(name)) return name
  return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`
}

const same = (a, b) => thingLabel(a).toLowerCase() === thingLabel(b).toLowerCase()
/** What changed, in one line for the talk and the panel: never only that something was drawn again. */
export function swapSaid(before, after, { photo = false } = {}) {
  if (photo) return `${upper(the(before))} ${many(before) ? 'are' : 'is'} your photo now.`
  const is = many(before) ? 'are' : 'is'
  if (same(before, after)) return `${upper(the(before))} ${is} drawn another way now.`
  return `${upper(the(before))} ${is} ${one(after)} now.`
}
/** The same before it is kept: what is there "becomes" the other. */
export function swapWill(before, after) {
  if (!before) return 'The drawing is drawn another way.'
  const plural = many(before)
  return !after || same(before, after) ? `${upper(the(before))} ${plural ? 'are' : 'is'} drawn another way.` : `${upper(the(before))} ${plural ? 'become' : 'becomes'} ${one(after)}.`
}
export const swapBack = (before) => `${upper(the(before))} ${many(before) ? 'are' : 'is'} back.`

/** The line while they are drawn: what, how many are here, and that nothing is lost meanwhile. */
export function swapWaiting({ words, old, here = 0 }) {
  const what = clean(words) ? `“${clean(words)}”` : `other ideas for ${the(old)}`
  return { title: `Drawing ${what}`, line: here ? `${here} of ${SWAP_TAKES} ${here === 1 ? 'is' : 'are'} here. More are on their way.` : `Three to choose from, in ${SWAP_ABOUT}. The one you have stays.` }
}

// What makes each of the three another picture. With words of theirs it is the thing they said, three ways; with none, the
// same subject twice and something else that belongs beside it.
const SAID = [
  'Show the whole thing by itself, upright and seen straight on, simple and easy to recognize.',
  'Show it from another side and in the middle of something: tilted, tipping, or in use.',
  'Come very close, so that it is far larger than the picture and is cut off by its edges on two sides or more.',
]
const OPEN = [
  'Draw the same subject in another pose and from another side, doing something it was not doing.',
  'Draw the same subject from very close, so that it is far larger than the picture and is cut off by its edges on two sides or more.',
  'Draw another thing altogether that says the same as this one did.',
]
/** How the n-th of three differs, for the model. */
export const swapHow = (n, { said = false } = {}) => (said ? SAID : OPEN)[n % SWAP_TAKES]

export const SWAP_SAYS = Object.freeze({
  close: 'What came back looked almost like the one you have, so I left it out. It did not count. Say another thing, or how it should differ.',
  none: 'That did not come out well enough to show. It did not count. Say it more simply, or try again.',
  stopped: 'Stopped. Nothing changed, and it did not count.',
  left: 'Some of them looked almost like another one, so I left those out.',
  gone: 'That drawing is not on the slate any more, so nothing changed.',
  empty: 'Choose one below. It shows on the page before you decide.',
})
/** How it ended, when nothing is offered. That it did not count is said only when it did not: past a day's free tries it does. */
export const swapEnd = (how, free) => (free ? SWAP_SAYS[how] : SWAP_SAYS[how].replace(/ It did not count\.|, and it did not count/, ''))
/** Said in the talk when a sentence opened the panel. */
export const SWAP_OPEN = 'It is open at the drawing: the one you have, beside what it could be. Nothing changes until you choose.'
