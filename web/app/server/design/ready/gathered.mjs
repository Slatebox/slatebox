// What of all they gave a finished page is made of. The agent that writes the page decides it, by meaning, in the call it makes anyway: it
// reads every source with a number (what they said before, the notes and pages on the slate, a file with the request, the request itself)
// and names the numbers that belong to this page (ask.mjs `about`). Here is what code can do with that:
//
//   numbered(design)             the sources for the agent, or null when there is only the request
//   about(design, answer)        the design made of the request and the sources it named, and of nothing else: its words, its dates, and what
//                                counts as given. A source that was not named is no word of theirs for this page, so nothing of it can stand
//                                there (guard.mjs, claims.mjs). apart: what they told that is not on it, which the reply says
//   behind(design, made)         the design that knows which of their messages finished pages were made of (made: the words of each)
//   servedWith(design, serve)    { design, served }: the same before anybody was asked, and what serves it (serve: make.mjs servedBy)
//
// Without an answer that can be used the request counts, a file with it, the notes they selected, and what they said since the last finished
// page; a request that tells a day or a number itself stands alone with its file. The words come from the person alone
// (exec/design-draft.mjs `gave`), and a note a board still hides is never among them. Pure.
import { CONTACT } from '../../../imports/api/common/design/facts.mjs'
import { datesAsked } from '../../../imports/api/common/design/request.mjs'
import { offThePage } from '../asides.mjs'
import { monthsIn, weekdaysIn } from '../given.mjs'
import { tokensOf } from '../words.mjs'
import { READ_MOST, readable } from './length.mjs'
import { makesItFor, subjectIn } from './opening.mjs'
import { namesPaper, placeStands } from './sure.mjs'

// (this much is owed to them line by line; of more, the page holds what the agent chose, and the reply says what it left out)
const MOST = 4000
/** Whether a text tells a number or a day. */
const tells = (text) => /\d/.test(text) || weekdaysIn(text).size > 0
const joined = (...texts) => texts.flat().filter((text) => String(text ?? '').trim()).join('\n')
const textsOf = (list) => list.map(({ text }) => text)

/** What everything is made from again: the request as it came, and all that is beside it. */
const sourceOf = (design) => design.gave?.source ?? { ...design.gave, words: design.words, turns: design.turns ?? [design.words], dates: design.dates }
const untouched = (design) => !design?.gave || design.again || design.ready || design.card
/** Every source with its number, the request last: the messages first, so that their numbers are their places. */
function sourcesOf({ earlier = [], slate = [], files = '' }) {
  const all = [...earlier.map((text) => ({ kind: 'message', text })), ...slate, ...(files.trim() ? [{ kind: 'file', text: files.trim() }] : [])]
  return all.map((one, i) => ({ n: i + 1, ...one }))
}

export function behind(design, made) {
  if (untouched(design) || !made?.length) return design
  const pages = made.map((words) => `\n${words}\n`), pieces = (design.gave.earlier ?? []).flatMap((text, i) => (text.trim() && pages.some((words) => words.includes(`\n${text}\n`)) ? [i + 1] : []))
  return { ...design, gave: { ...design.gave, pieces, since: Math.max(0, ...pieces) } }
}

export function numbered(design) {
  if (untouched(design)) return null
  const source = sourceOf(design), all = sourcesOf(source)
  // (as far as there is room, what is nearest to the request first: what is not read cannot be named)
  let room = 3 * MOST
  const rank = ({ kind, n, selected }) => (kind === 'file' ? 0 : selected ? 1 : kind === 'message' ? 2 - n / 1000 : 3 + n / 1e6)
  const read = new Set([...all].filter(({ text }) => text.trim()).sort((a, b) => rank(a) - rank(b)).filter(({ text }) => { const fits = text.length <= room; if (fits) room -= text.length; return fits }).map(({ n }) => n))
  return read.size ? { sources: all.filter(({ n }) => read.has(n)), request: source.words, n: all.length + 1 } : null
}

/** The numbers of an answer: { of, from } when they can be used. The request is always one of them: a list without any is no answer. */
function numbersIn(answer, read) {
  const list = (value) => (Array.isArray(value) ? [...new Set(value)] : []), of = list(answer?.about), from = list(answer?.takesFrom)
  const can = new Set([...read.sources.map(({ n }) => n), read.n])
  return of.length && [...of, ...from].every((n) => can.has(n)) ? { of: new Set(of), from: new Set(from.filter((n) => n !== read.n && !of.includes(n))) } : null
}
const isMonth = (word) => monthsIn(word).size > 0 || /^(?:may|mars?)$/iu.test(word)
/**
 * The values a text tells, by what kind they are, in any language: { contact, price, day, hour, house, bare, other }. Bare is a number with
 * no word beside it ("no, 9"), other one that says nothing of its kind ("kids under 6", "we are 9").
 */
function valuesIn(text) {
  const found = { contact: [], price: [], day: [], hour: [], house: [], bare: [], other: [] }
  let left = String(text ?? '')
  const take = (kind, form, is = () => true) => { left = left.replace(form, (all, ...parts) => (is(...parts) ? (found[kind].push(all.trim()), ' ; ') : all)) }
  take('contact', new RegExp(CONTACT.source, 'giu'))
  take('price', /\p{Sc}\s?\d[\d.,]*|\d[\d.,]*\s?\p{Sc}/gu)
  take('day', /(?<!\p{L})(\p{L}+)\.?\s+\d{1,2}(?!\d|\s?[:h]|\s?[ap]\.?m)/giu, isMonth)
  take('day', /\d{1,2}(?:\.|st|nd|rd|th|er|º)?\s+(?:de\s+|of\s+)?(\p{L}+)/giu, isMonth)
  take('day', /\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?(?!\d)/g)
  take('day', /(\p{L}+)/gu, (word) => weekdaysIn(word).size > 0)
  take('hour', /\d{1,2}(?::\d\d)?\s?(?:-|–|\p{L}{1,3})\s?\d{1,2}(?::\d\d)?(?:\s?(?:[apAP]\.?[mM]\b\.?|h\b|[uU]hr\b))?(?!\s?\d|\s\p{Lu})/gu)
  take('hour', /\d{1,2}(?::\d\d)?\s?(?:[ap]\.?m\b|uhr\b|h(?:\d\d)?\b)|\d{1,2}:\d\d/giu)
  take('hour', /(?<!\p{L})(?:at|um|ab|a las|às|à)\s\d{1,2}(?=\s*(?:$|[,.;!?\n]))/giu)
  take('house', /\d+[a-z]?\s+\p{Lu}[\p{L}.’'-]+|\p{Lu}\p{L}{3,}\s\d+[a-z]?(?![\p{L}\d])/gu)
  for (const piece of piecesOf(left)) for (const [value] of piece.matchAll(/\d+/g)) found[/\p{L}/u.test(piece) ? 'other' : 'bare'].push(value)
  return found
}
/**
 * The sources without what a later one put right: { its, unsure }. The agent gives the old words as they stand there, and it can be wrong, so
 * code asks for more: something of the same kind was said after it, a phone for a phone, an hour for an hour. What is taken out this way is
 * told to them (reply.mjs), so an hour that was meant to stay is seen. It goes even when the agent wrote it: a page never holds the wrong
 * day beside the right one. Where the kind of what came later is not clear, the old one stays and they are asked (unsure).
 */
function rightened(its, answer, request) {
  const old = (Array.isArray(answer?.noLonger) ? answer.noLonger : []).map((one) => String(one ?? '').trim()).filter((one) => one && one.length <= 60 && tells(one)), unsure = []
  if (!old.length) return { its, unsure }
  const out = its.map((one, i) => {
    if (one.kind !== 'message') return one
    const later = its.slice(i + 1).filter(({ kind }) => kind === 'message').map(({ text }) => text).concat(request).join('\n'), after = valuesIn(later), was = []
    const text = old.reduce((left, value) => {
      const kinds = Object.entries(valuesIn(value)).filter(([, list]) => list.length).map(([kind]) => kind)
      if (!kinds.length || standsIn(value, later) || !standsIn(value, left)) return left
      if (kinds.every((kind) => kind !== 'other' && (after[kind].length || (kind === 'hour' && after.bare.length)))) { was.push(value); return left.replace(standing(value), ' ').replace(/[ \t]{2,}/g, ' ').trim() }
      if (after.other.length || after.bare.length || (kinds.includes('other') && Object.values(after).some((list) => list.length))) unsure.push(value)
      return left
    }, one.text)
    return was.length ? { ...one, text, whole: one.text, was } : one
  })
  // ("Sorry, it is June 13": the word that begins a correction is said to us)
  const from = out.findIndex(({ whole }) => whole)
  return { unsure, its: from < 0 ? its : out.map((one, i) => (i > from && one.kind === 'message' && tells(one.text) ? { ...one, text: one.text.replace(/^\s*\p{L}+,\s+(?=\p{Ll})/u, ''), whole: one.whole ?? one.text } : one)) }
}
const standing = (words) => new RegExp(`(?<![\\p{L}\\p{N}])${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu')
const standsIn = (words, text) => standing(words).test(text)
/** Whether an answer names its sources in a way that can be used. */
export const names = (design, answer) => { const read = numbered(design); return !read || numbersIn(answer, read) !== null }

/** A lone word that stood beside what was taken out ("show 8 pm"): nothing they told. */
const restsOf = (its) => its.filter(({ was }) => was).flatMap(({ text, whole }) => { const were = piecesOf(whole); return piecesOf(text).filter((one) => !were.includes(one) && tokensOf(one).length < 2) })
export const piecesOf = (text) => text.split(/[.!?;,\n]+/).map((one) => one.trim()).filter(Boolean)

/** What counts without an answer. */
function unasked(all, { words, since = 0, pieces = [] }) {
  const own = tells(words), file = all.filter(({ kind }) => kind === 'file'), chosen = all.filter(({ selected }) => selected), after = all.filter(({ kind, n, text }) => kind === 'message' && n > since && text.trim())
  // ("now as a poster", right behind the page: what that page was made of)
  const said = after.length || file.length || chosen.length ? after : all.filter(({ n }) => pieces.includes(n))
  return new Set([...file, ...(own ? [] : [...chosen, ...said])].map(({ n }) => n))
}
/** What of these is on no line of a page, sentence by sentence, as far as it tells a number or a day. */
const parts = (text) => text.split(/(?<=[.!?])\s+|\n+/).map((one) => one.trim()).filter(Boolean)
const flat = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')
export const notOn = (texts, page) => { const on = ` ${flat(page)} `; return texts.flatMap(parts).filter((one) => { const figures = flat(one).split(' ').filter((word) => /\d/.test(word)); return figures.length > 0 && figures.every((word) => !on.includes(` ${word} `)) }) }

const isFigure = (text) => tells(text) || text.includes('@')
/** A name inside a piece, by its capital ("RSVP to Jen"). German writes every noun with one: there it tells nothing. */
const hasName = (text, lang) => lang !== 'de' && piecesOf(text).some((one) => /[^\s“"'(]\s+[“"'(]?\p{Lu}\p{L}/u.test(one))
// (what a reader of the page has to know, in a word: the lead's ruling, one line too many is better than one that is lost)
const CONDITION = new RegExp(`(?<!\\p{L})(?:${[
  "only|no|not|without|free|bring|cash|cards?|must|please|rsvp", "nur|kein\\p{L}*|nicht|ohne|frei\\p{L}*|kostenlos|gratis|mitbring\\p{L}*|bring\\p{L}*|bar|barzahlung|bitte|bei|anmeld\\p{L}*",
  "s[oó]lo|solamente|sin|libre|tra(?:e|er|iga\\p{L}*)|efectivo|favor", "só|somente|apenas|não|sem|grátis|gratuit\\p{L}*|traga\\p{L}*|trazer|dinheiro", "seulement|uniquement|pas|sans|apport\\p{L}*|espèces|plaît",
].join('|')})(?!\\p{L})`, 'iu')
// (in front of a place or an hour)
export const WHERE = /^(?:at|in|on|from|until|till|to|en|a|al|desde|hasta|no|na|em|das|às|ab|um|am|im|bis|von|dans|de|à|au|aux|chez|location|venue|ort|lugar|local|lieu)$/iu
// ("bring your own mat" is about the mat)
const THEIRS = /^(?:the|any|some|your|their|our|own|(?:ihre?|eure?|eigene)[nmrs]?|sus?|tus?|vos|votre|leurs?|seus?|suas?)$/iu
const POLITE = /^(?:please|bitte|favor|plaît|bei|not|nicht|pas)$/iu
// (all of a piece that asks for a page but its conditions: "and say cash only")
const ASKING = /^.*?(?=(?<!\p{L})(?:only|no|without|free|bring|cash|nur|kein\p{L}*|ohne|s[oó]lo|sin|gratis|só|sem|sans)(?!\p{L}))|^.*$/iu
/**
 * What is only said to us ("she likes things tidy"): the agent says it, by meaning and in their words (toUs), and it can take too much. So
 * each sentence of it is looked at, and one with a number, a day, an address, a name or a condition in it is no remark, nor is one that is
 * all of a message, nor the request read back with what they told in it.
 */
export function remarksIn(toUs, page, design, lang = 'en') {
  const on = new Set(tokensOf(page).filter((word) => word.length > 3).map((word) => word.slice(0, 5))), { words, turns } = sourceOf(design)
  const request = flat(words).trim(), whole = new Set([...turns, ...(design.its ?? [])].map((text) => flat(text).trim()))
  return (toUs ?? []).filter((one) => { const pieces = piecesOf(one); return !(request && flat(one).includes(request)) && !(pieces.length > 1 && pieces.some((piece) => tokensOf(piece).some((word) => word.length > 3 && on.has(word.slice(0, 5))))) })
    .flatMap(parts).filter((one) => !isFigure(one) && !hasName(one, lang) && !CONDITION.test(one) && !whole.has(flat(one).trim()))
}
/**
 * Whether an answer leaves open what the page is for: no headline and no matter. Code would have to pick one of their sentences, and "the money
 * goes to the new playground" stands where "bake sale on June 5" does; so the agent is asked once more, and a page that comes without them all
 * the same is always read again.
 */
export const headless = (answer) => [answer?.words?.title, answer?.matter].every((one) => typeof one !== 'string' || !one.trim())
const FROM_NOTES = /(?<!\p{L})(?:notes|notas|notizen|notizzettel)(?!\p{L})/iu
/**
 * Whether an answer passes by what they meant. Right behind messages that tell something it names none of those but notes of the slate that nobody
 * chose, and the request says nothing that stands in them ("make a flyer for it", "for Instagram"). Or they ask for a page from the notes and it
 * names none. It may be right all the same, so it is only asked for once more.
 */
export function passesBy(design, answer) {
  const read = numbered(design), named = read && numbersIn(answer, read)
  if (!named) return false
  const { words, since = 0 } = sourceOf(design), taken = read.sources.filter((one) => named.of.has(one.n)), isNote = ({ kind }) => kind !== 'message' && kind !== 'file', subject = subjectIn(words)
  if (FROM_NOTES.test(words)) return read.sources.some(isNote) && !taken.some((one) => isNote(one) || one.kind === 'file')
  return read.sources.some(({ kind, n, text }) => kind === 'message' && n > since && tells(text)) && !tells(words) && taken.length > 0 && taken.every((one) => isNote(one) && !one.selected) && !(subject && mattersIn(subject).some(onPage(textsOf(taken).join('\n'))))
}
/** What is left of a piece of theirs without those remarks, whole or in part. */
export function owedOf(piece, remarks) {
  const text = ` ${flat(piece).trim()} `
  if (isFigure(piece)) return text
  const said = (remarks ?? []).map((one) => ` ${flat(one).trim()} `).filter((one) => one.trim())
  return said.some((one) => one.includes(text)) ? '' : said.reduce((left, one) => left.replaceAll(one, ' '), text)
}
// A clock they typed in one piece ("7:30pm", "19h30") is one word, and is there only when a clock of the page tells that same time: "7:30 pm", "6 to 7:30 p.m.", "19:30". The
// numbers of an address, a date or a price are no clock. ("6-7pm" loses its dash before it comes here: "6 7pm" is both hours, or 6:07)
const minutesOf = (hour, minutes, half) => (hour > 23 || minutes > 59 ? null : (half ? (hour % 12) + (/^p/i.test(half) ? 12 : 0) : hour) * 60 + Number(minutes || 0))
const HALF_OR_UNIT = "(?:([ap])\\.? ?m(?![\\p{L}\\p{N}])\\.?|(?:h|hrs?|uhr|uur|heures?|horas?|o['’]clock)(?![\\p{L}\\p{N}]))", HOUR_THERE = `(\\d{1,2})(?:(?:[:.]| ?h ?)(\\d\\d))?(?!\\d)( ?${HALF_OR_UNIT})?`
const CLOCKS_THERE = new RegExp(`(?<![\\p{L}\\p{N}$€£#]|\\d[.,:/-])${HOUR_THERE}(?: ?(?:-|–|—|to|until|till|bis|a|à|às|as) ?${HOUR_THERE})?(?![\\p{L}\\p{N}])`, 'giu')
function clocksOn(page) {
  const all = new Set()
  if (/(?<!\p{L})noon(?!\p{L})/iu.test(page)) all.add(720)
  if (/(?<!\p{L})midnight(?!\p{L})/iu.test(page)) all.add(0)
  for (const [, h1, m1, u1, half1, h2, m2, u2, half2] of page.replace(/[^\S\n]+/g, ' ').matchAll(CLOCKS_THERE)) {
    const second = Boolean(h2 && (u2 || m2))
    if (second) all.add(minutesOf(Number(h2), m2, half2))
    // ("6 to 7:30 pm" begins at 6 pm, "10 to 2 pm" in the morning)
    const taken = !u1 && second && half2 && Number(h1) < 13 ? (Number(h1) % 12 < Number(h2) % 12 ? half2 : /p/i.test(half2) ? 'a' : 'p') : half1
    if (u1 || m1 || second) all.add(minutesOf(Number(h1), m1, taken))
  }
  all.delete(null)
  return all
}
const CLOCK_WORD = /(?:(\d{1,2})[:. ])?(\d{1,2})(?:([ap])m|(?:h|hrs?|uhr|uur)(\d\d)?)/iu, WORDS_AT = new RegExp(`(?<![\\p{L}\\p{N}])${CLOCK_WORD.source.replace(/\((?!\?)/g, '(?:')}(?![\\p{L}\\p{N}])|[\\p{L}\\p{N}]+`, 'giu'), IS_CLOCK = new RegExp(`^${CLOCK_WORD.source}$`, 'iu')
const wordsAt = (text) => [...text.matchAll(WORDS_AT)].map(({ 0: word, index }) => ({ word: IS_CLOCK.test(word) ? word.toLowerCase() : flat(word).trim(), from: index, to: index + word.length })), WHOLE_CONDITION = new RegExp(`^${CONDITION.source}$`, 'iu')
/** Whether a word stands on the page, as it is or in another form of it ("raise", "raising"). */
const onPage = (page) => {
  const all = [...new Set(flat(page).split(' ').filter(Boolean))], clocks = clocksOn(page)
  // ("19.30uhr" is cut at its dot before it comes here: "30uhr" is the minutes of one)
  const clock = ([, first, hour, half, after]) => (!first && !after && Number(hour) > 23 && [...clocks].some((one) => one % 60 === Number(hour))) || (!(half && Number(hour) > 12) && clocks.has(minutesOf(Number(hour), after, half)) && (!first || all.includes(first))) || Boolean(first && !after && hour.length === 2 && clocks.has(minutesOf(Number(first), hour, half)))
  return (word) => { const its = IS_CLOCK.exec(word); return its ? clock(its) : all.some((one) => one === word || (word.length > 3 && one.length > 3 && (one.startsWith(word.slice(0, 5)) || word.startsWith(one.slice(0, 5))))) }
}
const isDated = ({ word }) => /\d/.test(word) || isMonth(word) || weekdaysIn(word).size > 0, JOINS = /^(?:on|at|from|this|next|am|um|ab|im|el|le|em|no|às|as)$/iu, OF = /^(?:of|de|del|du|do|da|des|vom|zum)$/iu
/**
 * What a page is for, without a day that only stands behind it: "science fair on June 5" is a science fair, and "garage sale June 5" a garage
 * sale (loosely). A day that is part of the name stays: "First Friday Art Walk", "Bal du 14 juillet", "Black Friday".
 */
function headOf(subject, loosely = true) {
  const words = wordsAt(subject), at = words.findIndex(isDated), cut = (n) => { const own = words.slice(0, n); while (own.length && (own.at(-1).word.length <= 3 && (JOINS.test(own.at(-1).word) || OF.test(own.at(-1).word)) || POLITE.test(own.at(-1).word))) own.pop(); return own.length ? subject.slice(own[0].from, own.at(-1).to) : null }
  if (at < 0) return cut(words.length)
  const ends = words.slice(at).every((one) => isDated(one) || one.word.length <= 3), joined = at > 0 && JOINS.test(words[at - 1].word)
  return (joined && (loosely || ends)) || (loosely && ends && at > 1 && !OF.test(words[at - 1].word)) ? cut(at) : cut(words.length)
}
/**
 * Whether what they told names a matter, and not only when and where it is: a word of weight in front of the day ("Bake sale Saturday"), or
 * behind one that comes first ("On Sunday we give away kittens"; "in Elm Park" behind it is a place).
 */
export function namesMatter(text) {
  const isDay = ({ word }) => /\d/.test(word) || isMonth(word) || weekdaysIn(word).size > 0, weighs = (list) => list.some(({ word }) => word.length > 3)
  return piecesOf(text).some((piece) => {
    const words = wordsAt(piece), first = words.findIndex(isDay), before = first < 0 ? words : words.slice(0, first), behind = first < 0 ? [] : words.slice(words.findLastIndex(isDay) + 1)
    if (placeStands(piece) || !words.length) return false
    if (before.length) return weighs(before) && !WHERE.test(before[0].word)
    // ("9 Lake Road" is a street: nothing but a day has a matter behind it)
    return weighs(behind) && !WHERE.test(behind[0].word) && words.some(({ word }) => isMonth(word) || weekdaysIn(word).size > 0)
  })
}
/**
 * The conditions of a piece that no line of the page takes up though another part of the piece stands there, each with the word it is about
 * ("our garage sale with free lemonade", "and say cash only"). Anything else a page may well say in other words: claims.mjs readNowhere.
 */
function partsLost(piece, stands, lang) {
  const words = wordsAt(piece), missing = (one) => !stands(one.word), spans = []
  words.forEach((one, i) => {
    if (!WHOLE_CONDITION.test(one.word) || POLITE.test(one.word) || (lang === 'pt' && one.word === 'no') || (lang !== 'de' && one.word === 'bar')) return // ("no dia 14" is on the day, and a bar is a bar)
    const step = (from, by) => { for (let k = from; k >= 0 && k < words.length; k += by) if (words[k].word.length > 2 && !POLITE.test(words[k].word) && !THEIRS.test(words[k].word)) return k; return -1 }, next = step(i + 1, 1), about = next < 0 ? step(i - 1, -1) : next
    // (a "no" by itself is an answer: "no, at noon")
    if (about < 0 && one.word.length < 3) return
    if (missing(one) || (about >= 0 && missing(words[about]))) spans.push([Math.min(i, about < 0 ? i : about), Math.max(i, about)])
  })
  const out = []
  for (const [from, to] of spans.sort((a, b) => a[0] - b[0])) { const last = out.at(-1); if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to); else out.push([from, to]) }
  return out.map(([from, to]) => piece.slice(words[from].from, words[to].to))
}
/**
 * Whether a piece is torn apart on the page: what it is about stands alone on a line of its own, and the rest only in the page's fields, where
 * it says something else. "Music until 10 pm" as a line "Music" and the hour of the party, "Parking at Oak Street" as "Parking" and its address.
 */
function tornIn(piece, content, gone = false) {
  if (!content) return false
  const texts = (all) => all.map((one) => one?.text ?? one).filter((one) => typeof one === 'string' && one.trim()), weights = wordsAt(piece).filter(({ word }) => word.length > 3 || /\d/.test(word)).map(({ word }) => word)
  const free = texts([content.line, ...(content.what ?? []), ...(content.notes ?? [])]).map(onPage), fields = onPage(texts([content.title, content.day, content.time, content.place, content.address]).join('\n')), [first, ...rest] = weights
  const own = first && !fields(first) ? free.filter((stands) => stands(first)) : []
  // (gone: what it is about stands nowhere at all, only its place or its hour does, and no word of the headline is in it)
  if (gone) return Boolean(first) && !fields(first) && !own.length && rest.some(fields) && !weights.some(onPage(texts([content.title]).join('')))
  return own.length > 0 && rest.some(fields) && !own.some((stands) => rest.some(stands))
}
// ("until 10 pm" on a page that says "10 pm" alone, which reads as the beginning; "2 to 10 pm" and "2 – 10 pm" say it)
const END = /(?<!\p{L})(?:until|till|bis|hasta|até|jusqu['’]?(?:à|au)?) (?:(?:zum|las?|los|el|às|as|à|le) )?([\p{L}\p{N}]+)/giu
// ("a las 22:00", "à 22h" and "to" say an end only behind an hour, "de 14h à 22h". Alone they say when it begins, and behind a day too)
const SAYS_END = /(?<!\p{L})(?:until|till|bis|hasta|até|jusqu['’]?(?:à|au)?)(?: (?:zum|las?|los|el|às|as|à|le))? ?$/iu
const SPAN = /(?<![\d/.:])(?:\d{1,2}(?:[:.h]\d{2})? ?(?:[ap]\.? ?m\.?|h|hrs?|uhr|horas|heures|o['’]clock)?|noon|midday|midnight|mittag|mediod[ií]a|meio-dia|midi) ?(?:(?<!\p{L})(?:to|a|à|às|as)(?: (?:las?|as|às))?|[–—-]) ?$/iu
const saysEnd = (before) => { const span = SPAN.exec(before); return SAYS_END.test(before) || (span !== null && !isMonth(wordsAt(before.slice(0, span.index)).at(-1)?.word ?? '')) }
function endLost(piece, page) {
  return [...piece.matchAll(END)].some(([, to]) => {
    const on = page.split('\n').flatMap((line) => [...line.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${to}(?![\\p{L}\\p{N}])`, 'giu'))].map(({ index }) => line.slice(0, index)))
    return on.length > 0 && !on.some(saysEnd)
  })
}
/**
 * What a source of this page or the request tells and no line of the page takes up, piece by piece: "cash only", "kids under 6 eat free", or
 * only a part of one (partsLost). Numbers are looked after one by one by guard.mjs leftOut. The asking for the page is owed to nobody, what
 * the page is for is ("Make a flyer for our science fair": the science fair), and what is only said to us (remarks) is not. Of a request
 * alone that no agent has read (remarks null) nothing is named: code cannot tell the two apart.
 */
export function lostOf(design, page, remarks = null, lang = 'en', content = null) {
  const read = numbered(design), stands = onPage(page), asked = remarks || read ? sourceOf(design).turns.join('\n') : '', points = read?.sources.some(({ kind }) => kind === 'message') && !tells(asked), out = []
  if (design.matter && !mattersIn(design.matter).some(stands)) out.push(design.matter)
  for (const piece of new Set([asked, ...(design.its ?? [])].flatMap(piecesOf))) {
    if (design.rests?.includes(piece)) continue
    // (a request that points at what they told before is about that, "a flyer for the party": the second reading looks after it. When the agent
    // said twice not what the page is for, what the request calls it is named: one line too many before a lost fact)
    // (and "mach ein Schild dafür" asks too, whatever the paper is called)
    const asks = namesPaper(piece) || (Boolean(read) && asked.includes(piece) && makesItFor(piece)), subject = asks && (!points || design.unheaded) ? subjectIn(piece) : null, head = subject && headOf(subject), own = asks ? subject ?? '' : piece
    if (offThePage(piece, design).text.trim() === '') continue
    if (head && mattersIn(head).length && !mattersIn(head).some(stands)) out.push(head)
    const left = owedOf(own, remarks).trim(), weight = wordsAt(left).filter(({ word }) => word.length > 3), figures = wordsAt(left).filter(({ word }) => /\d/.test(word))
    // (a time of theirs that is not there is named, whatever else of the sentence is: "10am-4pm" with only "10 am" on the page)
    if (!asks && wordsAt(left).some(({ word }) => IS_CLOCK.test(word) && !stands(word))) { out.push(piece); continue }
    if (!asks && weight.length && !weight.some(({ word }) => stands(word)) && !(figures.length && figures.every(({ word }) => stands(word)))) { out.push(piece); continue }
    if (!asks && left && (tornIn(left, content) || endLost(left, page))) { out.push(piece); continue }
    if (!left) continue
    out.push(...partsLost(asks && !subject ? piece.replace(ASKING, '') : left === flat(own).trim() ? own : left, stands, lang).filter((part) => !out.some((one) => flat(one).includes(flat(part).trim()))))
  }
  return [...new Set(out)]
}

/**
 * Whether the page may lack something they told: two words of weight in a row that no line has. It may as well say them in other words, so
 * nothing is named for it; it is what the second reading is asked for (claims.mjs readNowhere).
 */
export function mayLack(design, page, remarks = null, content = null) {
  const stands = onPage(page)
  return [sourceOf(design).turns.join('\n'), ...(design.its ?? [])].flatMap(piecesOf).some((piece) => {
    if (design.rests?.includes(piece) || offThePage(piece, design).text.trim() === '') return false
    if (!namesPaper(piece) && tornIn(owedOf(piece, remarks), content, true)) return true
    let row = 0
    return wordsAt(owedOf(namesPaper(piece) ? subjectIn(piece) ?? '' : piece, remarks)).some(({ word }) => {
      if (/\d/.test(word) || isMonth(word) || weekdaysIn(word).size) row = 0
      else if (word.length > 3) row = stands(word) ? 0 : row + 1
      return row > 1
    })
  })
}

/** A word that begins a remark and is no name: "Questions? Text Lou", "Sorry, it is the 13th", and any word of a request that only points at the rest. */
export function onlyOpens(word, design) {
  if (!design.its?.length || /\s/.test(word) || !/^\p{L}+$/u.test(word)) return false
  const request = design.gave?.source?.words ?? '', opens = (text, marks) => new RegExp(`(?:^|[.!?\\n]\\s*)${word}[${marks}]`, 'iu').test(text)
  return (!tells(request) && standsIn(word, request) && !design.its.some((text) => standsIn(word, text))) || design.its.some((text) => opens(text, '?!:')) || (design.put && [request, ...design.its].some((text) => opens(text, ',')))
}

// (words that only point: they name nothing)
export const POINTS = /^(?:th(?:at|is|em|ese|ose|ings?)|everything|dies(?:e[mnrs]?)?|alles|est[oae]s?|es[oa]s|todo|iss?[ot]o?|tudo|cel(?:a|ui)|ceci|tout|da(?:f[uü]r|von|mit|zu|r[uü]ber))$/iu
/** The words of a matter that say something: no day, no number, nothing that only points. Short ones when there are no others ("5K fun run"). */
const mattersIn = (text) => { const own = wordsAt(text).filter((one) => !isDated(one) && !POINTS.test(one.word)).map(({ word }) => word), long = own.filter((word) => word.length > 3), short = own.filter((word) => word.length === 3); return long.length || short.length < 2 ? long : short }
function matterIn(said, texts) {
  const one = typeof said === 'string' ? said.replace(/\s+/g, ' ').trim().replace(/[.,;:!?]+$/, '') : ''
  // (a day alone is no matter. "Bake sale on June 5" when that day was put right since: the bake sale)
  if (one.length > 60) return null
  return [one, headOf(one, false)].find((own) => own && mattersIn(own).length && texts.some((text) => ` ${tokensOf(text).join(' ')} `.includes(` ${tokensOf(own).join(' ')} `))) ?? null
}
// (these say which end of the day it is, and stand on the page or are lost: "until 10 pm" is not "10 pm")
const ENDS = /^(?:from|until|till|to|desde|hasta|ab|bis|von)$/iu
/**
 * Whether everything a piece says of the page's own matter stands on it, on several lines: "1. Mai Fest um 11 Uhr am Hafen" under the headline
 * "1. Mai Fest". Only of the matter: "Music until 10 pm" is not said by a line "Music" and the hour of the party.
 */
export function spread(piece, page, title) {
  const own = tokensOf(piece), stands = new Set(tokensOf(page)), head = tokensOf(title ?? '').join(' ')
  return head !== '' && `${own.join(' ')} `.startsWith(`${head} `) && !CONDITION.test(piece) && own.some((word) => word.length > 3) && own.every((word) => stands.has(word) || (!ENDS.test(word) && (JOINS.test(word) || WHERE.test(word))) || /^(?:the|las?|los|les?|l|der|die|das|dem|den|os)$/iu.test(word))
}
/** The matter as a headline of this page: without a day behind it when the page has a line for that day, else whole ("Closed on Monday"). */
export function matterFor(matter, page) {
  const own = headOf(matter, false), stands = new Set(tokensOf(page))
  return own && own !== matter && tokensOf(matter.slice(matter.indexOf(own) + own.length)).every((word) => JOINS.test(word) || stands.has(word)) ? own : matter
}
export function about(design, answer = null, now = new Date()) {
  if (untouched(design)) return design
  const source = sourceOf(design), { site = '', told = '', since = 0 } = source, all = sourcesOf(source), read = numbered(design), named = read && numbersIn(answer, read), numbers = named?.of ?? unasked(all, source)
  const { its, unsure } = rightened(all.filter(({ n, text }) => numbers.has(n) && text.trim()), named && answer, source.words), beside = all.filter(({ n }) => named?.from.has(n)), off = all.filter(({ n }) => !its.some((one) => one.n === n) && !beside.some((one) => one.n === n))
  // (what a file says is told to its agent in another way too, with what its pictures show: that goes with it, or when it has no words)
  const file = all.find(({ kind }) => kind === 'file'), known = joined(site, textsOf(its), textsOf(beside), !file || !off.includes(file) ? told : '')
  // what is owed line by line, the file first
  let room = Math.min(MOST, READ_MOST - joined(source.turns).length)
  const order = [...its.filter(({ kind }) => kind === 'file'), ...its.filter(({ kind }) => kind !== 'file')], owed = order.filter(({ text }) => { const fits = text.length < room && readable(text); if (fits) room -= text.length + 1; return fits }), over = textsOf(order.filter((one) => !owed.includes(one)))
  const words = owed.length ? joined(source.turns, textsOf(owed)) : source.words
  // what is not on it is said: what they told since the last page, a file and notes they chose. Of the rest of the slate only when nobody
  // could tell what the page is of
  const bare = !its.length && !tells(source.words), missed = off.filter(({ text }) => tells(text)), near = missed.filter(({ kind, n, selected }) => (kind === 'message' ? n > since : kind === 'file' || selected)), last = missed.filter(({ kind }) => kind === 'message' || !named)
  // (what the page is for, as the agent that read it all names it, when it is truly their words)
  const matter = named ? matterIn(answer?.matter, [source.words, ...textsOf(its)]) : null
  return {
    ...design, ...(matter && { matter }), words, turns: owed.length ? [words] : source.turns, dates: owed.length ? datesAsked(words, now) : source.dates, known,
    // (kept: the words a page is remembered by hold what they typed to us, never what a file or a note says)
    ...(owed.length && { kept: joined(source.words, owed.filter(({ kind }) => kind === 'message').map(({ text, whole }) => whole ?? text)) }), apart: textsOf(near.length ? near : bare ? last.slice(-2) : []), over, its: textsOf(owed), ...(its.some(({ whole }) => whole) && { put: its.flatMap(({ was }) => was ?? []), rests: restsOf(its) }),
    ...(unsure.length && { unsure }),
    gave: { files: joined(textsOf([...its, ...beside].filter(({ kind }) => kind === 'file'))), earlier: textsOf([...its, ...beside].filter(({ kind }) => kind !== 'file')), source },
  }
}

export function servedWith(design, serve, now = new Date()) {
  if (untouched(design)) return { design, served: serve(design) }
  const own = serve({ ...design, known: design.gave.site ?? '' }), whole = about(design, null, now), served = serve(whole) ?? own
  // (in the language of the request. again: what serves it once the agent has said what it is made of)
  return { design: whole, served: served && { ...served, ...(own?.lang && { lang: own.lang }), again: serve } }
}
