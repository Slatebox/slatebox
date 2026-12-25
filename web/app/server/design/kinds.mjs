// Which lines of a design belong together, so that the layout can give them one size: a cat's name, its coat and its paws; the
// day, the place and the number to call; the dishes of a menu, and the headings over them. Every word gets a `kind`: headline,
// about, fact (when, where, how to reply), item, heading, from (who it is from) or ours. Read from the lines and the request,
// never from the model. Pure.
import { monthsIn, weekdaysIn } from './given.mjs'
import { fold, isNamed } from './spelling.mjs'

const PRICE = /(?:[$€£¥]\s?\d|(?:^|\s)\d{1,3}(?:[.,]\d\d)?\s?(?:[$€£¥円]|$))/mu
const FACT = /\d|@|\b(?:noon|midnight|weekends?|weekdays?|daily|today|tonight|tomorrow|call|text|email|rsvp|reply|book|our (?:house|place|home)|online)\b|\.[a-z]{2,}\b/iu
const PLACE = /\b(?:street|st|road|rd|avenue|ave|lane|ln|drive|boulevard|blvd|square|plaza|park|hall|library|church|school|gym|cafeteria|room|center|centre|house|theater|theatre|museum|lighthouse|farm|barn|beach|club|hotel|market)\b\.?/iu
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

/** The words with their kind: [{ …word, kind }]. */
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
  return words.map((word) => ({ ...word, kind: word.level === 'headline' ? 'headline' : kindOf(word) }))
}
