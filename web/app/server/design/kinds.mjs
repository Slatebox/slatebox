// Which lines of a design belong together, so that the layout can give them one size: a cat's name, its coat and its paws; the
// day, the place and the number to call; the dishes of a menu, and the headings over them. Every word gets a `kind`: headline,
// about, fact (when, where, how to reply), item, heading, from (who it is from) or ours. On a page that is there to be answered
// (lost, for sale, sign up) the line that says how is marked `answer`; one that is a price, a date, a place or a name says so (`tells`). Read from the lines and the request, never from the model. Pure.
//
// The shape of a word as the layout gets it (words.mjs makes it, layout.mjs and page.mjs set it):
//
//   { n, text, by, level, kind, answer?, tells?, group?, item?, price? }
//
//   group, item, price   only on a list: three or more things of one sort, with or without prices. Every thing is a word of its own, and a
//                        heading of theirs is one too, so no line ever holds "Tacos: al pastor $4":
//       { kind: 'heading', text: 'Tacos', group: 'Tacos' }
//       { kind: 'item', text: 'Al pastor $4', group: 'Tacos', item: 'Al pastor', price: '$4' }
//       { kind: 'item', text: 'Burrito $11', group: '', item: 'Burrito', price: '$11' }
//   group                the text of the heading it stands under, or '' for things under none. The words of a group stand next to each other,
//                        its heading first, and groups in the order they gave them
//   price                as it is printed ("$4", "4.50", "11"), or '' where a thing has none
//   text                 always `${item} ${price}` (or the item alone): what is checked, copied and read aloud. A layout that sets the price in
//                        a column sets `item` and `price` and nothing else of it, so nothing is said twice and nothing is dropped
import { CONTACT } from '../../imports/api/common/design/facts.mjs'
import { monthsIn, weekdaysIn } from './given.mjs'
import { aboutOne } from './photo-place.mjs'
import { fold, isNamed, looksNamed } from './spelling.mjs'

const PRICE = /(?:[$€£¥]\s?\d|(?:^|\s)\d{1,3}(?:[.,]\d\d)?\s?(?:[$€£¥円]|$))/mu
const FACT = /\d|@|\b(?:noon|midnight|weekends?|weekdays?|daily|today|tonight|tomorrow|call|text|email|rsvp|reply|book|our (?:house|place|home)|online)\b|\.[a-z]{2,}\b/iu
const PLACE = /\b(?:street|st|road|rd|avenue|ave|lane|ln|drive|boulevard|blvd|square|plaza|park|hall|library|church|school|gym|cafeteria|room|center|centre|house|theater|theatre|museum|lighthouse|farm|barn|beach|club|hotel|market)\b\.?/iu
// A page that is there to be answered: something lost, for sale or to let, a job, a list to sign. An invitation asks for a reply too, but it is
// about its day: there the reply is as large as the other facts, and no larger.
const ASKS_ANSWER = /\b(?:sign(?:ing)?[ -]?ups?|register|registration|enroll|hiring|help wanted|wanted|apply (?:now|by|at|to|online)|looking for (?:an?|two|three|new|some)\b|volunteers? (?:needed|wanted)|for (?:sale|rent|lease)|adopt|adoption)\b/iu
const REMEMBERS = /\b(?:in (?:loving )?memory|memorial|funeral|obituary|rest in peace|in memoriam|celebration of life|en memoria)\b/iu
const ANSWER_LINE = /^(?:please )?(?:sign[ -]?up|register|enroll|apply|rsvp|reply|call|text|phone|ring|e-?mail|write|contact)\b(?! (?:at|from|by) \d)/iu
const isAnswered = (design) => !REMEMBERS.test(design.words ?? '') && (ASKS_ANSWER.test(design.words ?? '') || aboutOne(design))
/** The lines that say how to answer: with a number or an address when there is one, else the ones that ask for it. */
function answersOf(words, design) {
  if (!isAnswered(design)) return new Set()
  const rest = words.filter(({ kind }) => kind === 'fact'), reached = rest.filter(({ text }) => CONTACT.test(text))
  return new Set((reached.length ? reached : rest.filter(({ text }) => ANSWER_LINE.test(text))).map(({ n }) => n))
}
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const spaced = (text) => fold(text).replace(/\s+/g, ' ').trim()

/** What a line tells that is worth the page's one loud color: a price, a date, a place or a name. "2 bedrooms" is none of them. */
function tellsOf({ text, kind }, design) {
  // (a number alone at the end is a price in a list, and the day in "From March 1")
  if (/[$€£¥円]/u.test(text) && PRICE.test(text)) return 'price'
  if (weekdaysIn(text).size || monthsIn(text).size) return 'date'
  if (kind === 'item' && PRICE.test(text)) return 'price'
  if (kind === 'fact' && !CONTACT.test(text) && (PLACE.test(text) || /^(?:at|in|near)\s/iu.test(text))) return 'place'
  return looksNamed(text, design) ? 'name' : null
}
/** The words with their kind: [{ …word, kind, answer?, tells? }]. */
export function withKinds(words, design) {
  const request = spaced(design.words)
  const last = /[.!?\n]\s*([^.!?\n]+?)[.!?\s]*$/u.exec(design.words ?? '')?.[1]
  const kindOf = ({ text, by, group, item }) => {
    const said = spaced(text), alone = said.replace(/:$/, '')
    if (by === 'ours') return 'ours'
    if (group !== undefined) return item === undefined ? 'heading' : 'item'
    if (/^(?:from|by|love|with love|de parte de|von)\s+\p{L}/u.test(said) && !/\d/.test(said) && !weekdaysIn(text).size && !monthsIn(text).size) return 'from'
    if (FACT.test(text) || PLACE.test(text) || weekdaysIn(text).size || monthsIn(text).size || new RegExp(`\\b(?:at|in|near)\\s+(?:the\\s+)?${escaped(alone.replace(/^(?:at|in|near)\s+(?:the\s+)?/, ''))}(?![\\p{L}\\p{N}])`, 'u').test(request)) return 'fact'
    if (last && spaced(last) === said && (isNamed(text, design) || last.split(/\s+/).every((word) => /^(?:[\p{Lu}&]|(?:and|of|the)$)/u.test(word)))) return 'from'
    return 'about'
  }
  const known = words.map(({ answer: _was, ...word }) => ({ ...word, kind: word.level === 'headline' ? 'headline' : kindOf(word) })), answers = answersOf(known, design)
  return known.map(({ tells: _was, ...word }) => { const tells = word.level === 'headline' ? null : tellsOf(word, design); return { ...word, ...(answers.has(word.n) && { answer: true }), ...(tells && { tells }) } })
}
