// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a design made in steps is held to: the person's own words, numbers, days and colors. Here code sets the words and
// the agent only cuts them into pieces, so a page is checked against the request to the letter (words.mjs), far closer than
// a design drafted in one answer is (exec/design-draft.mjs, where the words are the agent's own and only a contact or a
// price is compared).
//
//   designProblem(nodes, design)   why a page is not what they asked for, in words for a second try, or null
//   kindIn(text)                   the design their words name first, where it is known that they ask for one
//   designEmpty(design)            whether they named what to make and gave nothing to put on it
//   readsAs(drawn, wanted)         whether a drawn color reads as the one they named
//   weekdaysIn, monthsIn(text)     the days and months some words name, read generously: "mon" is a Monday to them wherever it stands
//   surelyDays(text)               what is surely a day there, so that a page may be asked for it: every English name, "mar. 5 juin", never a French "mon frère"
//   daysMeant(text)                the days some words may mean, what surely is none left out: a page may say these
//
// No Meteor, no model.
import { dateLine, designNamed, designOf, DESIGNS, DESIGN_LABELS } from '../../imports/api/common/design/request.mjs'
import { inventedLines } from './invented.mjs'
import { besideClaims } from './safety.mjs'
import { daysAt, ENGLISH_DAYS } from './when-said.mjs'

const wordsOf = (node) => String(node?.options?.text ?? '').trim()


/** The design whose name comes first in some words, else a plain "design": for a caller that knows they ask for one. */
export function kindIn(text) {
  const words = String(text ?? '').toLowerCase()
  const [first] = DESIGNS.map(({ label }) => ({ label, at: words.search(new RegExp(`(?<![\\p{L}-])${label}(?![\\p{L}-])`, 'u')) })).filter(({ at }) => at >= 0).sort((a, b) => a.at - b.at || b.label.length - a.label.length)
  return designOf(first?.label ?? 'design')
}

// ---- days and months ---------------------------------------------------------------------------------------------------

const tokensOf = (text) => String(text ?? '').toLowerCase().normalize('NFC').match(/[\p{L}\p{N}]+/gu) ?? []

const MONTHS = [
  ['january', 'jan', 'enero', 'janeiro', 'janvier', 'januar', 'jänner', 'gennaio', 'januari', 'stycznia'], ['february', 'feb', 'febrero', 'fevereiro', 'février', 'fevrier', 'februar', 'febbraio', 'februari', 'lutego'],
  ['march', 'mar', 'marzo', 'março', 'marco', 'mars', 'märz', 'maerz', 'maart', 'marca'], ['april', 'apr', 'abril', 'avril', 'aprile', 'kwietnia'], ['may', 'mayo', 'maio', 'mai', 'maggio', 'mei', 'maja'],
  ['june', 'jun', 'junio', 'junho', 'juin', 'juni', 'giugno', 'czerwca'], ['july', 'jul', 'julio', 'julho', 'juillet', 'juli', 'luglio', 'lipca'], ['august', 'aug', 'agosto', 'août', 'aout', 'augustus', 'sierpnia'],
  ['september', 'sept', 'sep', 'septiembre', 'setembro', 'septembre', 'settembre', 'września'], ['october', 'oct', 'octubre', 'outubro', 'octobre', 'oktober', 'ottobre', 'października'],
  ['november', 'nov', 'noviembre', 'novembro', 'novembre', 'listopada'], ['december', 'dec', 'diciembre', 'dezembro', 'décembre', 'decembre', 'dezember', 'dicembre', 'grudnia'],
]
const MONTH_OF = Object.freeze(Object.fromEntries(MONTHS.flatMap((names, i) => names.map((name) => [name, i]))))
const WEEKDAYS = [
  ['sunday', 'sun', 'domingo', 'dimanche', 'sonntag', 'domenica', 'zondag', 'niedziela'], ['monday', 'mon', 'lunes', 'segunda-feira', 'lundi', 'montag', 'lunedì', 'maandag', 'poniedziałek'],
  ['tuesday', 'tues', 'tue', 'martes', 'terça-feira', 'terca-feira', 'mardi', 'dienstag', 'martedì', 'dinsdag', 'wtorek'], ['wednesday', 'wed', 'miércoles', 'miercoles', 'quarta-feira', 'mercredi', 'mittwoch', 'mitwoch', 'mercoledì', 'woensdag', 'środa'],
  ['thursday', 'thurs', 'thu', 'jueves', 'quinta-feira', 'jeudi', 'donnerstag', 'giovedì', 'donderdag', 'czwartek'], ['friday', 'fri', 'viernes', 'sexta-feira', 'vendredi', 'freitag', 'venerdì', 'vrijdag', 'piątek'],
  ['saturday', 'sat', 'sábado', 'sabado', 'samedi', 'samstag', 'sonnabend', 'sabato', 'zaterdag', 'sobota'],
]
const DAY_OF = Object.freeze(Object.fromEntries(WEEKDAYS.flatMap((names, i) => names.map((name) => [name, i]))))
const alternatives = (names) => [...names].sort((a, b) => b.length - a.length).join('|')
const DAY_WORDS = alternatives(Object.keys(DAY_OF))
const MONTH_WORDS = alternatives(Object.keys(MONTH_OF))
// ("Mon-Fri" names two days, "sun-dried" none)
const WEEKDAY = new RegExp(`(?<![\\p{L}])(${DAY_WORDS})s?(?!\\p{L}|-(?!(?:${DAY_WORDS})s?(?!\\p{L})|\\d))`, 'giu')

// (words and names of their own, a letter away from a day: a hot fudge sundae is no Sunday)
const NO_DAY = new Set(['sundry', 'sundae', 'sunray', 'sunway', 'sundar', 'fridas'])
/** Misspelled weekdays count as the day they mean: "saterday", "thrusday", "wendsdays". One letter added, missing or changed, or two that changed places; Wednesday with any of its letters mixed up. */
export function nearWeekday(spelled) {
  const word = spelled.replace(/(?<=day)s$/, '')
  if (word.length < 6 || NO_DAY.has(word)) return null
  if (/^we[dnes]{2,6}day$/.test(word)) return 3
  const swapped = WEEKDAYS.findIndex(([name]) => name.length === word.length && [...name].some((letter, i) => letter !== word[i] && `${name.slice(0, i)}${name[i + 1] ?? ''}${letter}${name.slice(i + 2)}` === word))
  if (swapped >= 0) return swapped
  const near = (a, b) => {
    if (Math.abs(a.length - b.length) > 1) return false
    let i = 0; let j = 0; let edits = 0
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i += 1; j += 1; continue }
      edits += 1
      if (edits > 1) return false
      if (a.length > b.length) i += 1
      else if (b.length > a.length) j += 1
      else { i += 1; j += 1 }
    }
    return edits + (a.length - i) + (b.length - j) <= 1
  }
  const found = WEEKDAYS.findIndex(([name]) => near(word, name))
  return found < 0 ? null : found
}

/** Whether "sun" is a Sunday there: "Sat and Sun, 9 to 4", "sun 11-3", "on sun". Not "fun in the sun" or "sun hats". */
function aSunday(words, at) {
  const before = words.slice(0, at), after = words.slice(at + 3)
  if (/(?:^|[^\p{L}])(?:the|in|full|of|no|some|and)\s+$/iu.test(before) && !/(?:^|[^\p{L}])(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|(?:mon|tues|wednes|thurs|fri|satur)days?)\s+and\s+$/iu.test(before)) return false
  return /^\.?\s*(?:\d|$|[,;)!?\n]|noon|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*\s+\d)/iu.test(after) || /^\.?\s*(?:[-–—/&+]|and|or|to|thru|through)\s*(?:mon|tue|wed|thu|fri|sat)/iu.test(after)
    || /(?:^|[^\p{L}])(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|(?:mon|tues|wednes|thurs|fri|satur)days?)\.?\s*(?:[-–—/&+,]|and|or|to|thru|through)\s*$/iu.test(before) || /(?:^|[^\p{L}])(?:every|this|next|on)\s+$/iu.test(before)
    // ("Sat 9-2, closed Sun.")
    || (/(?:^|[^\p{L}])(?:closed|open)\s+$/iu.test(before) && /^\.?(?:\s*$|\s+\p{Lu}|\s*[-–—(/])/u.test(after))
}
// "m/w/f", "mwf", "t/th", "m-f": the days as people write them on a class list. Two letters alone may be anything (m/f, m/w), so there are
// three, or one of them is "th" or "tu". Not "s/m/l", and not the "m/w/d" of a job
const LETTER = { m: 1, t: 2, tu: 2, w: 3, th: 4, f: 5, sa: 6, su: 0 }, EDGE = "(?<![\\p{L}\\p{N}./@&'’-])", END = "(?![\\p{L}\\p{N}@'’]|\\s?[/&+]\\s?\\p{L}|[-.]\\p{L})"
const LETTERED = new RegExp(`${EDGE}(?:(?<list>(?:m|tu?|w|th|f|sa|su)(?:(?:\\s?[/&+,]\\s?|\\s?,?\\s(?:and|&)\\s)(?:tu|th?|w|f|sa|su))+)|(?<run>mt?wt?h?f|mtwth|tu?th)|m\\s?[-–]\\s?(?<to>f|th|sa|su))${END}`, 'giu')
/** The days written as letters: [{ index, text, days }], as numbers. */
export function letterDays(text) {
  const out = []
  for (const match of String(text ?? '').matchAll(LETTERED)) {
    const { list, run, to } = match.groups, letters = to ? ['m', to.toLowerCase()] : (list ?? run).toLowerCase().replace(/\band\b/g, '').match(/th|tu|sa|su|[mtwf]/g)
    const days = []
    for (const letter of letters) { const day = letter === 't' && days.at(-1) >= 2 ? 4 : LETTER[letter]; days.push(day) }
    const rising = days.every((day, i) => !i || (day || 7) > (days[i - 1] || 7))
    if (rising && (to || run || days.length > 2 || letters.some((letter) => letter === 'th' || letter === 'tu'))) out.push({ index: match.index, text: match[0], days })
  }
  return out
}
/** Each weekday named in some words with its place, [{ word, day, index }], so that a date or a deadline is that of its own day. */
export function weekdaysNamed(text) {
  const words = String(text ?? '').normalize('NFC')
  const found = [...words.matchAll(WEEKDAY)].filter(({ 1: name, index }) => name.toLowerCase() !== 'sun' || aSunday(words, index)).map(({ 0: word, 1: name, index }) => ({ word, day: DAY_OF[name.toLowerCase()], index }))
  for (const { 0: word, index } of words.matchAll(/[\p{L}\p{N}]+/gu)) {
    const day = found.some((one) => one.index <= index && index < one.index + one.word.length) ? null : nearWeekday(word.toLowerCase())
    if (day !== null) found.push({ word, day, index })
  }
  return found
}
/** The weekdays named in some words, by number (0 is Sunday). */
export function weekdaysIn(text) {
  const words = String(text ?? '')
  const days = new Set([...words.matchAll(WEEKDAY)].filter((match) => match[1].toLowerCase() !== 'sun' || aSunday(words, match.index + match[0].toLowerCase().indexOf('sun'))).map((match) => DAY_OF[match[1].toLowerCase()]))
  for (const word of tokensOf(words)) {
    const day = DAY_OF[word] === undefined ? nearWeekday(word) : null
    if (day !== null) days.add(day)
  }
  for (const { days: written } of letterDays(words)) for (const day of written) days.add(day)
  return days
}
const without = (text, found) => found.reduce((words, { index, word }) => words.slice(0, index) + '_'.repeat(word.length) + words.slice(index + word.length), text)
// (weekdaysIn reads the English names wherever they stand; the short names of the other languages come on top)
const added = (found, sure) => found.filter(({ word, is }) => (sure ? is === 'day' : is !== 'no') && !ENGLISH_DAYS.has(word.toLowerCase()))
/** Some words with what is no day there blanked out (only a French "mon"), and the short names of the other languages that surely are days. */
export function surelyDays(text) {
  const words = String(text ?? '').normalize('NFC'), found = daysAt(words)
  return { words: without(words, found.filter(({ word, is }) => ENGLISH_DAYS.has(word.toLowerCase()) && is !== 'day')), short: added(found, true) }
}
/** The days some words may mean, by number: all that weekdaysIn reads but a French "mon" ("chez mon frère"), and the short names of the other languages. */
export function daysMeant(text) {
  const words = String(text ?? '').normalize('NFC'), found = daysAt(words)
  return new Set([...weekdaysIn(without(words, found.filter(({ word, is }) => ENGLISH_DAYS.has(word.toLowerCase()) && is === 'no'))), ...found.some(({ word, is }) => word.toLowerCase() === 'mon' && is === 'maybe') ? [1] : [], ...added(found, false).map(({ day }) => day)])
}
export const monthsIn = (text) => new Set(tokensOf(text).map((word) => (word === 'may' || word === 'mars' || word === 'mar' ? null : MONTH_OF[word])).filter((month) => Number.isInteger(month)))

// ---- nothing to put on it ----------------------------------------------------------------------------------------------

const FILLERS = new Set(('a an the my our your his her their me us we i you it this that some something of for to with and or on in at by is are be please pls plz hey hi can could would u ' +
  'make create design draw do build generate write draft prepare need want like get have give put together new nice good great cool cute simple quick fun modern clean pretty beautiful look looks looking ' +
  'post story flyer poster invitation invite menu card badge sign page cover banner label ticket image picture graphic social media instagram insta ig facebook fb linkedin ' +
  'un una uno el la los las de del para por mi mis nuestro haz hazme crea quiero necesito une le les des pour mon ma mes je veux fais ein eine einen der die das für mein meine ich brauche mach mache um uma o os as meu minha quero').split(' '))
const NAMES = new Set(DESIGN_LABELS.flatMap(tokensOf))
/** Whether they named what to make and gave nothing to put on it ("make me a post", "I need a nice flyer"). */
export const designEmpty = (design) => tokensOf(design.words).every((word) => FILLERS.has(word) || NAMES.has(word))

// ---- what is wrong with a page -----------------------------------------------------------------------------------------

const plain = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[’‘`´]/g, "'").replace(/["“”„«»]/g, '').replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' ').trim()
const tight = (text) => plain(text).replace(/[^\p{L}\p{N}]+/gu, '')
const SPOKEN = { __proto__: null, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, noon: 12, midnight: 12, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6 }
// "4.50", "1,240", "555-0142": a number as they wrote it, its separators kept out of the comparison
const numbersIn = (text) => (plain(text).match(/\d+(?:[.,:-]\d+)*/g) ?? []).map((n) => n.replace(/[.,:]0+$/, '').replace(/\D/g, '')).filter(Boolean)
const SIZE_WORDS = /#[0-9a-f]{3,8}\b|\d+(?:[.,]\d+)?\s*(?:in(?:ch(?:es)?)?|["”″]|cm|mm|px)?\s*(?:x|×|by)\s*\d+(?:[.,]\d+)?\s*(?:in(?:ch(?:es)?)?\b|["”″]|cm\b|mm\b|px\b|pixels?\b)?|\b(?:din[ -]?)?a[3-6]\b|\b\d+ ?: ?\d+(?= (?:ratio|format|shape))/gi
// numbers that say how the design is made up, not what is printed on it: "3 photos and a short caption", "4 courses"
const COUNTED = /\b\d{1,2}\s+(?:big\s+|small\s+|short\s+)?(?:photos?|pictures?|images?|lines?|words?|copies|columns?|pages?|sides?|courses?|tabs?|colou?rs?|fonts?)\b/gi
// what a design is often given and nobody asked for
const PROMISES = [
  [/\bsources?:|\byour words\b|\bmade (?:with|by) slatebox\b/i, 'a source or credit line'],
  [/(?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:com|org|net|co|io|shop|store)\b/i, 'a web address'],
  [/[\w.+-]+@[\w-]+\.\w+/, 'an email address'],
  [/(?:^|\s)[@#][\p{L}_][\p{L}\d_]{2,}/u, 'a handle or hashtag'],
  [/\b(?:limited[- ]time|while (?:supplies|stocks?) last|guarantee\w*|best (?:in|price)|award[- ]winning|(?:100|one hundred) ?%|satisfaction|don'?t miss|act (?:now|fast)|hurry)\b/i, 'a promise or sales line'],
  [/\b(?:free (?:entry|admission|parking|delivery|shipping|samples?|refreshments)|refreshments|raffle|prizes?|giveaway|discounts?|all (?:ages|are) welcome|everyone(?: is|'s)? welcome|(?:tickets?|parking) available)\b/i, 'an offer'],
  [/\b(?:rsvp|book (?:now|today)|order (?:now|today|online)|call (?:now|today)|tap to|swipe up|link in bio|apply (?:now|today)|shop now|scan)\b/i, 'a call to act'],
]
// kinds whose name is a plain heading of their own: "Menu", "Invitation", "Certificate"
const SAYS_ITS_NAME = new Set(['menu', 'invitation', 'certificate', 'gift-card', 'ticket', 'label', 'cover'])
const has = (pattern, text) => { pattern.lastIndex = 0; return pattern.test(text) }

const rgb = (color) => {
  const hex = /^#([0-9a-f]{6}|[0-9a-f]{3})(?:[0-9a-f]{2})?$/i.exec(String(color ?? '').trim())?.[1]
  if (!hex) return { white: [255, 255, 255], black: [0, 0, 0] }[String(color ?? '').trim().toLowerCase()] ?? null
  const six = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
  return [0, 2, 4].map((i) => parseInt(six.slice(i, i + 2), 16))
}
const hsl = ([r, g, b]) => {
  const [R, G, B] = [r / 255, g / 255, b / 255]
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min, l = (max + min) / 2
  const h = d === 0 ? 0 : max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4
  return { h: h * 60, s: d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), l, c: d }
}
/** Whether a drawn color reads as the color they named: near its hue, or as light or dark as it when it has none. */
export function readsAs(drawn, wanted) {
  const a = rgb(drawn), b = rgb(wanted)
  if (!a || !b) return false
  const x = hsl(a), y = hsl(b)
  if (y.c < 0.12) return x.c < 0.16 && Math.abs(x.l - y.l) < 0.2
  const turn = Math.abs(x.h - y.h)
  return x.c >= 0.06 && Math.min(turn, 360 - turn) <= 32 && Math.abs(x.l - y.l) < 0.42
}
/** The numbers of theirs a drawing leaves out, and the ones on it they never gave. */
function numberProblems(said, drawn, design) {
  // ("flyer 4 a rave": for, not a number)
  const theirs = said.replace(SIZE_WORDS, ' ').replace(/(?<=\p{L}\s)4(?=\s(?:an?|the|my|our|ur|u|you|your|sale|rent)\b)/giu, ' ')
  const printed = numbersIn(theirs.replace(COUNTED, ' '))
  const known = new Set([...numbersIn(`${said}\n${design.known ?? ''}`), ...design.dates.flatMap((d) => [String(d.year), String(d.day), String(d.month + 1)])])
  for (const word of plain(said).match(/\p{L}+/gu) ?? []) if (SPOKEN[word]) known.add(String(SPOKEN[word]))
  const on = numbersIn(drawn)
  const flat = drawn.replace(/\D+/g, ' ')
  const spokenOn = new Set((plain(drawn).match(/\p{L}+/gu) ?? []).filter((word) => SPOKEN[word]).map((word) => String(SPOKEN[word])))
  const missing = [...new Set(printed)].filter((n) => !on.includes(n) && !spokenOn.has(n) && !tight(drawn).includes(n) && !flat.split(' ').includes(n))
  const extra = [...new Set(on)].filter((n) => !known.has(n) && ![...known].some((k) => k.length >= 4 && (k.includes(n) || n.includes(k)))) // a phone number split in two
  return { missing, extra }
}

const quote = (list) => list.map((words) => `"${words.replace(/\s+/g, ' ').slice(0, 60)}"`).join(', ')

/** What is wrong with the words of a page, in sentences for a second try. */
export function designFaults(nodes, design) {
  if (!design || !Array.isArray(nodes) || !nodes.length) return []
  const said = `${design.words}\n${design.known ?? ''}`
  const wrong = []
  const drawnNotes = nodes.map(wordsOf).filter(Boolean)
  const drawn = drawnNotes.join('\n')
  const left = design.quoted.filter((words) => !tight(drawn).includes(tight(words)))
  // "Carte de remerciement pour nos bénévoles": what they called the piece is not what it says
  if (!SAYS_ITS_NAME.has(design.id)) {
    const printed = drawnNotes.find((text) => designNamed(text) && !/\d\s+(?:a|per)\s/i.test(text) && !design.quoted.some((words) => tight(words).includes(tight(text))))
    if (printed) wrong.push(`it prints what they asked for ("${printed.replace(/\s+/g, ' ').slice(0, 60)}") instead of what the ${design.label} says`)
  }
  if (left.length) wrong.push(`these exact words are missing: ${quote(left)}`)
  const { missing, extra } = numberProblems(design.words, drawn, design)
  if (missing.length) wrong.push(`it leaves out ${missing.slice(0, 6).join(', ')}, which they gave (a price, a time, a date or a phone number)`)
  if (extra.length) wrong.push(`it says ${extra.slice(0, 6).join(', ')}, which they never gave`)
  // own: a line the design steps wrote for them on purpose and point out (design/words.mjs); every other rule holds for it
  const added = drawnNotes.filter((text) => !design.own?.includes(text)).flatMap((text) => inventedLines(besideClaims(text, said), design))
  if (added.length) wrong.push(`it adds words they never gave (${quote(added.slice(0, 5))}): leave them out`)
  // ("Free parking" for "parking free")
  const turned = (words) => { const [one, two, more] = plain(words).split(' '); return Boolean(two) && !more && plain(said).split(/[,;.\n]/).some((part) => ` ${part.trim()} `.includes(` ${two} ${one} `)) }
  for (const [pattern, name] of PROMISES) if (has(pattern, drawn) && !has(pattern, said) && !turned((drawn.match(pattern)?.[0] ?? '').trim())) wrong.push(`it adds ${name} they did not ask for ("${(drawn.match(pattern)?.[0] ?? '').trim().slice(0, 40)}")`)
  const days = wrongDays(drawnNotes, design)
  if (days.length) wrong.push(`it names a weekday they did not give (${days.join(', ')})${design.dates.length ? `; ${design.dates.map(dateLine).join('; ')}` : ''}`)
  const months = [...monthsIn(drawn)].filter((month) => !monthsIn(said).has(month) && !design.dates.some((d) => d.month === month))
  if (months.length) wrong.push('it names a month they did not give')
  const marks = drawn.match(/(?<![\w-])[fs]\d{1,2}(?![\w-])|\bundefined\b|\bnull\b|\{\{?[^}\n]*\}|\[[^\]\n]{1,40}\]|\\n/g)?.filter((mark) => !said.includes(mark))
  if (marks?.length) wrong.push(`it leaves marks from the program in the words (${[...new Set(marks)].slice(0, 3).join(', ')})`)
  const seen = new Map()
  for (const text of drawnNotes.filter((t) => tight(t).length >= 12)) seen.set(tight(text), (seen.get(tight(text)) ?? 0) + 1)
  if ([...seen.values()].some((n) => n > 1) && !/\btabs?\b|\btear[- ]?off\b|\bcopies\b/i.test(said)) wrong.push('it says the same thing twice')
  return wrong
}

/** Why a drawing is not the design they asked for, in words for the redraft, or null. `nodes`: the notes it adds. */
export function designProblem(nodes, design) {
  const wrong = designFaults(nodes, design)
  if (!wrong.length) return null
  return `the ${design.label} is not what they asked for: ${wrong.join('; ')}. Draw the whole ${design.label} again with only their words, every fact they gave and nothing they did not`
}

/** The weekdays on a drawing that they neither gave nor could be worked out from a date they gave. */
function wrongDays(texts, design) {
  const said = `${design.words}\n${design.known ?? ''}`, given = daysMeant(said), theirs = new Set(tokensOf(said))
  const right = new Set(design.dates.map((date) => date.weekday))
  const out = new Set()
  for (const text of texts) for (const match of text.matchAll(WEEKDAY)) {
    const sun = /^sun$/i.test(match[1])
    if (sun && !aSunday(text, match.index + match[0].toLowerCase().indexOf('sun'))) continue // the sun, not a Sunday
    // ("Mon anniversaire" is no Monday: a short name of theirs is their own word, whatever it means)
    if (!sun && match[1].length < 6 && theirs.has(match[1].toLowerCase())) continue
    const [day] = sun ? [0] : weekdaysIn(match[0])
    if (day !== undefined && !given.has(day) && !right.has(day)) out.add(match[0])
  }
  return [...out]
}
