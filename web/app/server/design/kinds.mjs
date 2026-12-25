// Which lines of a design belong together, so that the layout can give them one size: a cat's name, its coat and its paws; the
// day, the place and the number to call; the dishes of a menu, and the headings over them. Every word gets a `kind`: headline,
// about, fact (when, where, how to reply), item, heading, from (who it is from) or ours. On a page that is there to be answered
// (lost, for sale, sign up) the line that says how is marked `answer`; one that is a price, a date, a place or a name says so (`tells`). Read from the lines and the request, never from the model. Pure.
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

/** The parts of a list in the request, "Starters: grapefruit and mint, smoked trout toast": { headings, items }. */
function listsIn(request) {
  const headings = new Set(), items = []
  for (const match of String(request ?? '').matchAll(/(?:^|[.;,\n:]\s*|\s)(\p{L}[\p{L}&' ]{1,28}):\s+([^:;\n]+?)(?=\.\s|;|\n|$)/gu)) {
    const list = match[2].split(/,\s+/)
    if (list.length < 2 && !headings.size) continue
    headings.add(spaced(match[1])); items.push(...list.map(spaced))
  }
  return headings.size > 1 ? { headings, items } : { headings: new Set(), items: [] }
}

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
  const request = spaced(design.words), { headings, items } = listsIn(design.words)
  const priced = words.filter(({ text, level }) => level !== 'headline' && PRICE.test(text)).length > 2
  const last = /[.!?\n]\s*([^.!?\n]+?)[.!?\s]*$/u.exec(design.words ?? '')?.[1]
  const kindOf = ({ text, by }) => {
    const said = spaced(text), alone = said.replace(/:$/, '')
    if (by === 'ours') return 'ours'
    if (headings.has(alone)) return 'heading'
    if (items.some((item) => item === said) || (priced && PRICE.test(text) && !weekdaysIn(text).size && !monthsIn(text).size)) return 'item'
    if (/^(?:from|by|love|with love|de parte de|von)\s+\p{L}/u.test(said) && !/\d/.test(said) && !weekdaysIn(text).size && !monthsIn(text).size) return 'from'
    if (FACT.test(text) || PLACE.test(text) || weekdaysIn(text).size || monthsIn(text).size || new RegExp(`\\b(?:at|in|near)\\s+(?:the\\s+)?${escaped(alone.replace(/^(?:at|in|near)\s+(?:the\s+)?/, ''))}(?![\\p{L}\\p{N}])`, 'u').test(request)) return 'fact'
    if (last && spaced(last) === said && (isNamed(text, design) || last.split(/\s+/).every((word) => /^(?:[\p{Lu}&]|(?:and|of|the)$)/u.test(word)))) return 'from'
    return 'about'
  }
  const known = words.map(({ answer: _was, ...word }) => ({ ...word, kind: word.level === 'headline' ? 'headline' : kindOf(word) })), answers = answersOf(known, design)
  return known.map(({ tells: _was, ...word }) => { const tells = word.level === 'headline' ? null : tellsOf(word, design); return { ...word, ...(answers.has(word.n) && { answer: true }), ...(tells && { tells }) } })
}
