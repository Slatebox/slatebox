// The words on a design: only what the person gave, cut into numbered pieces, and at most one line written for them.
// The model proposes the pieces; this decides. A fact nobody gave ends the run (given.mjs designProblem), so nothing invented is ever set, drawn or shown. Pure.
import { PAGE_ID } from '../exec/design-draft.mjs'
import { daysMeant, designFaults, designProblem, letterDays, nearWeekday, weekdaysIn } from './given.mjs'
import { daysLeftOut, noticesLeftOut, turnedRound, wordsLeftOut } from './facts.mjs'
import { withKinds } from './kinds.mjs'
import { wordAt } from '../../imports/api/common/design/pages.mjs'
import { inventedLines } from './invented.mjs'
import { cutShort, halfSaid, ownLines, recast, tellsOfUs, toReader, unsaid } from './reader.mjs'
import { asidesOf, offThePage, toThem, stillOwed } from './asides.mjs'
import { besideClaims, safetyDoubt, safetyLeftOut, safetyMadeUp, withSafety } from './safety.mjs'
import { langOf } from '../../imports/api/common/design/lang.mjs'
import { asList, detailAlone, eventOf, greet, hasTitle, leading, plainMarks, together } from './lines.mjs'
import { EVENT, greetingFor, greetingWords, greets, without } from './sayings.mjs'
import { WORD, fold, inTwo, putRight, readsEnglish, saidWords, sameClock, sameWord, spellingTold } from './spelling.mjs'

export const LEVELS = Object.freeze(['headline', 'second', 'small'])
export const WORD_LIMITS = Object.freeze({ pieces: 30, chars: 220, total: 1400, ours: 90, question: 200 })

const plain = (text) => String(text ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[’‘`´]/g, "'")
export const tokensOf = (text) => plain(text).match(/[\p{L}\p{N}]+/gu) ?? []
// joining words, and ways of writing what they gave: "9am to noon" for "9-12", "May 3rd" for "the third of May"
const JOINS = new Set('a an and at by for from in is of on or the to with de del el la las los en y a da das do dos e em o os au aux le les du et la un une der die das den dem ein eine im am um und von zum zur il lo gli e di am pm a.m p.m st nd rd th o clock no tel'.split(' '))

const DAYS = [/^sun(days?)?$/, /^mon(days?)?$/, /^tue(s|sdays?)?$/, /^wed(s|nesdays?)?$/, /^thu(r|rs|rsdays?)?$/, /^fri(days?)?$/, /^sat(urdays?)?$/]
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const COUNTS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']

/**
 * Whether a word may be on the page: theirs, theirs put right (spelling.mjs), or the same day, month or number written another
 * way. A word one letter off, another ending ("dogs" for "dog") or a name spelled better is not theirs.
 */
const OF_AGE = /(?<!\p{L})(?:i am|i['’]?m|(?:he|she)(?:['’]?s| is)|age|aged|turns?|turning) \d{1,2}(?![\d%]|[:.]\d| ?(?:[ap]\.?m|minutes?|hours?|miles?|km|weeks?|months?|days?)\b)/iu
function knownTo(design) {
  const said = saidWords(design), all = [...said]
  // (a day that comes again: "chess club, wednesday, starts jan 13")
  const recurs = ['every', 'each', 'weekly', 'starts', 'starting', 'lessons', 'classes', 'hours'].some((word) => said.has(word)), lettered = letterDays(`${design.words}\n${design.known ?? ''}`).flatMap(({ days }) => days)
  // ("chez mon frère" lets no page say Monday)
  const meant = daysMeant(`${design.words}\n${design.known ?? ''}`)
  const known = (token) => said.has(token) || JOINS.has(token) || /^\d/.test(token) // numbers: designProblem checks each
    || (/'s$/.test(token) && said.has(token.slice(0, -2))) || Boolean(inTwo(token)?.every((half) => said.has(half)))
    || (COUNTS.includes(token) && said.has(String(COUNTS.indexOf(token) + 1)))
    || lettered.some((day) => DAYS[day].test(token))
    || design.dates.some((date) => (DAYS[date.weekday].test(token) && !token.endsWith('days')) || (token.length >= 3 && MONTHS[date.month].startsWith(token)))
    || all.some((word) => word.length >= 3 && MONTHS.some((month) => month.startsWith(word) && month.startsWith(token) && token.length >= 3))
    || all.some((word) => DAYS.some((day, i) => day.test(word) && day.test(token) && (!i || meant.has(i)) && (word.endsWith('days') === token.endsWith('days') || recurs)))
    // ("I am 15" is "15 years old", and "turning 5" too)
    || (['years', 'year', 'old', 'aged', 'age'].includes(token) && OF_AGE.test(design.words))
    // ("wendsday" put right)
    || DAYS.some((day, i) => day.test(token) && (!token.endsWith('days') || recurs) && all.some((word) => !DAYS.some((other) => other.test(word)) && nearWeekday(word) === i))
  return (word) => known(fold(word))
}
// Words that turn theirs into a sentence and hold nothing a person could rely on: no offer, no number, no day, nobody and nothing
// new, not who may come. "Join us for", "Learn to", "50 years together", "Drinks" over their drinks. Beside words of theirs, or as a heading.
const PLAIN = new Set("happy us our you your yours let's here for about with come join see meet hello hi please kindly help learn celebrate celebrating celebration together enjoy shh year years dear who what when where name date time place menu drinks food sides sweets dessert desserts".split(' '))
const HEADS = /^(?:the )?(?:menu|drinks|food|sides|sweets|desserts?|what|when|where|who|name|date|time|place)$/
/** Whether a word is one of those, in a piece that is theirs besides. */
export function plainly(text, design) {
  if (design.only || !readsEnglish(design.words)) return () => false
  const known = knownTo(design), words = (String(text ?? '').match(WORD) ?? []).map(fold)
  const theirs = words.filter((word) => !PLAIN.has(word) && !JOINS.has(word) && known(word)), rest = words.filter((word) => !JOINS.has(word) && !known(word))
  const fits = HEADS.test(words.join(' ')) || (theirs.length > 0 && theirs.length * 2 >= rest.length)
  return (word) => fits && PLAIN.has(word)
}

/** The words in a piece that the request does not have. may: words a line written anew for its reader may have (reader.mjs). */
export function strangers(text, design, may = () => false) {
  const known = knownTo(design)
  return [...new Set((String(text ?? '').match(WORD) ?? []).filter((word) => !known(word) && !may(fold(word))).map(fold))]
}

// "flyer seeking a roommate" is "Roommate wanted"
const SOUGHT = /\b(?:seeking|looking for|searching for|in search of|needs?|wants?|hiring)\b/i

// What only they can say: a price, an offer, who may come, what to do, how good it is.
const PROMISE = /\b(?:free|sales?|discounts?|deals?|offers?|off|save|win|prizes?|gifts?|guaranteed?|refunds?|tickets?|parking|included?|all ages|everyone|anyone|members?|call|text|email|visit|register|sign up|rsvp|reserve|open|closed|until|every|daily|weekly|award\S*|best|cheapest|largest|biggest|certified|licensed|trusted|since|limited|last chance|gratis|gratuit\w*|kostenlos)\b/i
// "2 spots open" for "has 2 spots"
const ROOM = /\d\s+(?:spots?|spaces?|places?|seats?|positions?|openings?)\b/i
const LINK = /https?:|www\.|[\w-]+\.(?:com|org|net|io|co)\b|@/i
/** The one short question the model may ask instead of a design, or null when it is not one. */
export function questionOf(text) {
  const said = String(text ?? '').replace(/\s+/g, ' ').trim()
  return said && said.length <= WORD_LIMITS.question && said.endsWith('?') && !LINK.test(said) && !/[<>{}]/.test(said) ? said : null
}

// A shape they asked for ("16:9") is about the page, not on it.
const SHAPE = /(?<![\d:])(?:16 ?: ?9|9 ?: ?16|4 ?: ?5|5 ?: ?4|3 ?: ?4|4 ?: ?3|1 ?: ?1)(?![\d:]|\s*(?:am|pm)\b)/gi
// "9-12" is two numbers, as "9 to 12" is; a phone number is one (555-0164), and so is a date (2026-05-03)
const spelledOut = (text) => String(text).replace(/(?<![\d./-])(\d{1,2}(?::\d\d)?) ?[-–—] ?(\d{1,2}(?::\d\d)?)(?![\d/-]|\.\d)/g, '$1 to $2')
// all they wrote: the request, what they said before it and what their slate says
const saidIn = (design) => `${design.words.replace(SHAPE, ' ')}\n${design.known ?? ''}`
// (what they ask for, at the front, is beside no number of theirs: "menu 2 eggs any style 7", "flyer 5k fun run")
const KIND = /^\s*(?:(?:an?|the|my|our)\s+)?(?:flyer|flier|poster|post|sign|card|story|menu|invitation|invite|notice|banner|leaflet)s?(?:\s+(?:for|of))?\s+(?=\d)/i
const turned = (words, design) => turnedRound(words.map((word) => word.text), saidIn(design).replace(KIND, ''))
/** Why the words alone can't be shown, or null: facts left out, never given (the old way's own check), or turned round (facts.mjs). */
export const factProblem = (words, design) => {
  const fine = letBe.get(design)
  if (!fine) return missedOrAdded(words, design) ?? (turned(words, design).join('; ') || null)
  return [...designFaults(...asked(words, design)), ...turned(words, design)].filter((fault) => !fine.has(fault)).join('; ') || null
}
// what was still not certain after the second answer, and is on the page all the same: the reply names it (steps.mjs)
const letBe = new WeakMap()
/** The doubts of an answer let be, for this design, and the sentence that names them. */
export function letDoubtsBe(read, design) {
  letBe.set(design, new Set(read.wrong))
  // (what is a part of another one is said once: “2 bedroom, 1 bath”, never “bedroom” beside it)
  const all = [...new Set(read.look.filter(Boolean))], looks = all.filter((look) => !all.some((other) => other.length > look.length && wordAt(other, look) >= 0)).slice(0, 2).map((look) => `“${look}”`)
  return looks.length ? `I was not sure of ${looks.join(' and ')}: take a look before you use it.` : ''
}
const missedOrAdded = (words, design) => designProblem(...asked(words, design))
// (the age of the ones it is for is no number of the page's: it may be there, and is not missed)
const ages = (design) => asidesOf(design).filter(({ sort }) => sort === 'audience').map(({ said }) => said)
const asked = (words, design) => [asNodes(words, design), { ...design, words: spelledOut(ages(design).reduce((text, said) => text.replace(said, ' '), design.words).replace(SHAPE, ' ')), known: [design.known, ...ages(design), ...words.map(({ text }) => { const light = plainly(text, design); return (text.match(WORD) ?? []).filter((word) => light(fold(word))).join(' ') })].filter(Boolean).join('\n'), colors: [], avoid: [], own: words.filter((word) => word.by === 'ours').map((word) => spelledOut(word.text)) }]
// a greeting of ours is no word of theirs and no fact: what is held to the request is the rest of its line
const besideGreeting = (text, design) => { const greeting = greetingFor(design), said = greeting && saidWords(design); return greeting && [...greetingWords(text, greeting)].some((word) => !said.has(word)) ? without(text, greeting) : text }
const asNodes = (words, design) => [
  { options: { id: PAGE_ID, text: '', x: 0, y: 0, xPos: 0, yPos: 0, width: design.page.width, height: design.page.height } },
  ...words.map(({ n, text }) => ({ n, text: besideGreeting(text, design) })).filter(({ text }) => text).map(({ n, text }) => ({ options: { id: `w${n}`, text: spelledOut(text), x: 10, y: 10, xPos: 10, yPos: 10, width: 10, height: 10 } })),
]

// what a second answer may never add: a price, a date, a time, an address (a number is designFaults' to find)
const PRICED = /^(?:free|sales?|discounts?|deals?|offers?|off|save|win|prizes?|gifts?|guaranteed?|refunds?|gratis|gratuit\w*|kostenlos|noon|midnight|today|tonight|tomorrow)$/i
const STREET = /^(?:street|avenue|road|lane|boulevard|drive|highway|plaza|court)$/i
/** A word they did not say that is a fact of its own: a day, an offer, an address. */
const isFact = (word) => /\d/.test(word) || PRICED.test(word) || LINK.test(word) || STREET.test(word) || DAYS.some((day) => day.test(word)) || MONTHS.some((month) => month === word || (word.length === 3 && month.startsWith(word)))

/**
 * What the model cut their words into, put right where that is certain (spelling.mjs) and checked.
 * → { words: [{ n, text, by, level, kind, … }] (kinds.mjs has the whole shape), wrong: [sentences for the retry], soft, left, say, moved? }
 * Nothing wrong: `words` can be set. look: no number, price, date, time or address is invented, so a second answer that has this too is
 * used and these words are named to the person, '' for what is named in `left` (steps.mjs); else null. `soft` faults are said once and then let be. kind: lines of one kind get one size
 * (kinds.mjs). moved: pieces were split or added, so no place of the model's holds. left: names and notices of theirs that are not on the page, which the person is told. say:
 * what the reply says of the words, or '': what was put right, and a line about themself that was left out, asked about.
 */
export function checkWords(answer, design, { ownLine = true } = {}) {
  const wrong = [], doubts = new Map(), doubt = (problem, look) => { wrong.push(problem); doubts.set(problem, look) }
  const soft = []
  const list = Array.isArray(answer) ? answer : []
  let words = []
  const seen = new Set()
  for (const item of list.slice(0, WORD_LIMITS.pieces + 1)) {
    const text = typeof item?.text === 'string' ? item.text.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim() : ''
    if (!text) continue
    if (!Number.isInteger(item.n) || seen.has(item.n)) { wrong.push('give every piece of words its own whole number'); continue }
    seen.add(item.n)
    words.push({ n: item.n, text, by: item.by === 'ours' ? 'ours' : 'them', level: LEVELS.includes(item.level) ? item.level : 'small' })
  }
  if (!words.length) return { words, wrong: ['there are no words: cut what they gave into pieces'], soft, left: [], say: '', look: null }
  if (words.length > WORD_LIMITS.pieces || words.reduce((sum, w) => sum + w.text.length, 0) > WORD_LIMITS.total || words.some((w) => w.text.length > WORD_LIMITS.chars)) wrong.push('there are too many words for one page: use only what goes on it')
  const known = knownTo(design), kept = [], spelt = { asTyped: [], righted: [] }, page = words.map(({ text }) => text)
  toReader(page, design).forEach((text, i) => { if (words[i].by === 'them' && (text || words[i].level !== 'headline')) words[i].text = text })
  words = words.filter(({ text }) => text)
  // what they said to us, and not to the reader, is on no line (asides.mjs)
  const greeting = greetingFor(design), off = words.map((word) => (word.by === 'them' ? offThePage(word.text, design) : { text: word.text, gone: [] }))
  const notes = off.some(({ text }) => text) || greeting?.must ? off.flatMap(({ gone }) => gone) : []
  if (notes.length) words = words.map((word, i) => ({ ...word, text: off[i].text })).filter(({ text }) => text)
  // what a page of its kind says of itself, and how its lines are cut and led (sayings.mjs, lines.mjs)
  const shaped = inShape(words.map((word) => (word.by === 'them' ? { ...word, text: plainMarks(word.text, design) } : word)), design, greeting)
  words = shaped.words
  for (const word of words) {
    const hello = greetingWords(word.text, greeting), light = plainly(word.text, design), right = putRight(word.text, design, (raw) => known(raw) || hello.has(fold(raw))), anew = toThem(right.text, design) ?? recast(right.text, design, page), may = (token) => hello.has(token) || Boolean(anew?.(token)) || right.fine.includes(token) || (/^(?:wanted|needed)$/.test(token) && SOUGHT.test(design.words)) || (token === 'open' && ROOM.test(right.text) && ROOM.test(design.words)) || light(token)
    // a line said to be ours that is only theirs is theirs, and so is one of theirs written for its reader
    if (word.by === 'ours' && !strangers(right.text, design, may).length) word.by = 'them'
    if (word.by !== 'them') continue
    word.text = plainMarks(right.text, design)
    word.may = may
    kept.push(...right.kept)
    spelt.asTyped.push(...right.asTyped ?? [])
    spelt.righted.push(...right.righted ?? [])
  }
  // (a word put right may be what names a thing or its price)
  words = asList(words, design).words
  sameClock(words.map(({ text }) => text), design).forEach((text, i) => { words[i].text = text })
  const ours = words.filter((w) => w.by === 'ours'), gave = `${design.words}\n${design.known ?? ''}`
  if (ours.length > (ownLine && !design.only ? 1 : 0)) wrong.push(ownLine && !design.only ? 'only one line may be ours' : 'use only their words, with no line of ours')
  for (const { text } of ours) {
    if (/\d/.test(text) || text.length > WORD_LIMITS.ours || text.split(/[.!?]\s+\S/).length > 2) wrong.push(`our line is one short sentence with no number in it: "${text.slice(0, 60)}"`)
    const promise = PROMISE.exec(besideClaims(text, gave))?.[0]
    if (promise) wrong.push(`our line promises something ("${promise}"): only they can say that`)
    const names = text.split(/\s+/).slice(1).filter((word, i, all) => /^\p{Lu}\p{Ll}/u.test(word) && !/[.!?:]$/.test(all[i - 1] ?? '') && strangers(word, design).length)
    if (names.length) wrong.push(`our line names something they did not: ${names.slice(0, 3).join(', ')}`)
  }
  for (const { text } of words) { const claim = safetyMadeUp(text, gave); if (claim) wrong.push(`"${short(text)}": ${claim}`) }
  for (const word of words) {
    if (word.by !== 'them') continue
    const added = strangers(besideClaims(word.text, gave), design, word.may), cut = cutShort(word.text, design), half = !cut && halfSaid(word.text, design, page)
    delete word.may
    if (cut) doubt(`"${short(word.text)}" tells the reader to do it: they said "${short(cut.said)}" about themself. Write it for the reader, with who and what it is about and nothing more, or keep their whole sentence`, short(word.text))
    if (half) doubt(`"${short(word.text)}" is not what they said: "${short(half.said)}"`, short(word.text))
    if (added.length) { const said = `"${short(word.text)}" has words they did not say: ${added.slice(0, 5).join(', ')}`; if (added.some(isFact)) wrong.push(said); else doubt(said, fromTo(word.text, added)) }
  }
  // (two things each with the other's price are turned round; one alone may be their own words read wrongly)
  const round = turned(words, design), swapped = round.filter((fault) => /in the wrong place: they gave it for /.test(fault) && / puts \S*\d/.test(fault))
  for (const fault of round) if (/ in the wrong place/.test(fault) && swapped.length < 2 || / stands apart from /.test(fault)) doubt(fault, /^"([^"]*)"/.exec(fault)?.[1] ?? ''); else wrong.push(fault)
  const faults = designFaults(...asked(words, design)), problem = faults.length ? missedOrAdded(words, design) : null
  // what is missing is named to them as not on it, and what was added as what to look at
  const missed = [], typedAs = (n) => (n.length > 200 ? n : new RegExp(`(?<!\\d)${[...n].join('[\\s().,:-]{0,2}')}(?!\\d)`).exec(design.words)?.[0] ?? n)
  if (problem && faults.every((fault) => !INVENTED.test(fault) && !(/^it adds words/.test(fault) && NOW.test(fault)))) for (const fault of faults) {
    const [, numbers] = /^it leaves out ([\d, ]+), which/.exec(fault) ?? [], lines = /^these exact words are missing/.test(fault) ? [...fault.matchAll(/"([^"]*)"/g)].map(([, line]) => line) : numbers?.split(', ').map(typedAs)
    if (lines) missed.push(...lines)
    doubt(fault, lines ? '' : /"([^"]*)"/.exec(fault)?.[1] ?? (/twice/.test(fault) ? 'what it says twice' : ''))
  }
  else if (problem) wrong.push(problem.replace(/\. Draw the whole .*$/s, '').replace(/^the .*? is not what they asked for: /, ''))
  const detail = detailAlone(words, design), event = eventOf(design)
  if (detail) soft.push(`"${short(detail)}" is a detail: the headline says what this is${event ? `, "${short(event.phrase)}"` : ''}`)
  if (event && !hasTitle(event) && !greets_(greeting, words) && !words.some(({ text }) => tokensOf(text).some((token) => sameWord(token, event.head)) || EVENT.test(text) || (event.head === 'sale' && /%|\bhalf\b|\boff\b/i.test(text)))) soft.push(`nowhere does it say what it is: "${short(event.phrase)}"`)
  const told = words.find(({ by, text }) => by === 'them' && tellsOfUs(text, design))
  if (told) soft.push(`"${short(told.text)}" tells what they do: write it for the reader, what there is and for whom`)
  const heads = words.filter((w) => w.level === 'headline')
  if (heads.length !== 1) soft.push('choose exactly one headline')
  else if (tokensOf(heads[0].text).length > 8) soft.push('the headline is six words at most: put the rest in a second piece')
  const on = new Set(tokensOf(words.map((w) => w.text).join(' ')))
  // a color they asked for is on the page as a color; "nothing else on it" leaves out the rest on purpose
  const colors = new Set([...design.colors, ...design.avoid].flatMap(({ said }) => tokensOf(said)))
  const names = design.only ? [] : togetherIn(design.words, namesIn(design.words).filter((name) => !tokensOf(name).every((token) => on.has(token) || colors.has(token))))
  if (names.length) soft.push(`these names of theirs may be missing: ${names.slice(0, 5).join(', ')}`)
  const notices = design.only ? [] : noticesLeftOut(words.map((w) => w.text), design.words).map((said) => stillOwed(said, words.map((w) => w.text), design)).filter(Boolean)
  const facts = design.only ? [] : wordsLeftOut(words.map((w) => w.text), design.words)
  if (facts.length) soft.push(`this is missing: ${facts.join('; ')}`)
  if (notices.length) soft.push(`this is missing: ${notices.slice(0, 3).join('; ')}`)
  const safe = safetyLeftOut(words.map((w) => w.text), design.words)
  if (safe.length) soft.push(`this is missing: ${safe.slice(0, 3).join('; ')}`)
  const days = design.only ? [] : daysLeftOut(words.map((w) => w.text), design.words, design.dates)
  if (days.length) soft.push(`they said ${days.join(' and ')}, and it is nowhere`)
  const texts = words.map((w) => w.text), out = design.only ? [] : unsaid(texts, design)
  const kept_ = notes.find(({ sort, said }) => sort === 'about' && !texts.some((text) => fold(text).includes(fold(said))))
  const say = [safetyDoubt(texts, gave, langOf(design.words) ?? 'en'), spellingTold(texts, design, kept, spelt), kept_ ? `I took “${short(kept_.said, 80)}” as a note for me, so it is not a line on it.` : '', out.length ? `I left out “${short(out[0].said, 120)}”. How should it read for the people who see this?` : ''].filter(Boolean).join(' ')
  const look = wrong.length && wrong.every((one) => doubts.has(one)) ? [...new Set(wrong.map((one) => doubts.get(one)))] : null
  return { words: withKinds(oneHeadline(words), design), ...(shaped.moved && { moved: true }), wrong: [...new Set(wrong)], look, soft, left: withSafety([...new Set([...missed, ...days, ...facts, ...names, ...notices])], words.map((w) => w.text), design.words).slice(0, 5), say }
}
// ("it says 45, which they never gave", a web address, a weekday: what no second answer may bring)
const INVENTED = /^it says [\d, ]+, which they never gave|^it adds (?:a web address|an email address|a handle|an offer)|^it names a (?:weekday|month)|^it leaves marks from the program/
const NOW = /\b(?:today|tonight|tomorrow|this (?:week|weekend|month)|next (?:week|weekend|month))\b/i
/** The first two words nobody gave, as the line has them: "bedroom, 1 bath", or the first alone where they stand far apart. */
function fromTo(text, [first, second]) {
  const at = [...String(text).matchAll(WORD)].filter(([word]) => [first, second].includes(fold(word))), a = at.find(([word]) => fold(word) === first), b = at.find((match) => fold(match[0]) === second && match.index > (a?.index ?? 0))
  const part = a && b ? short(String(text).slice(a.index, b.index + b[0].length)) : ''
  return part && part.split(' ').length < 5 ? part.toLowerCase() : first
}
const short = (text, most = 60) => String(text).replace(/\s+/g, ' ').trim().slice(0, most)

/**
 * Pieces that were wrong twice, put right by code where their own words say how: a price by itself goes back beside its thing
 * (one whose thing is on no piece goes, and comes back with it),
 * a number left out comes back in the words they wrote around it, and a line of ours that may not be there goes. So does what
 * they say about themself when it could not be written for a reader (checkWords tells them, and asks). → pieces to
 * check again (checkWords decides, as for any others), or null when there is nothing to mend.
 */
export function mendWords(words, design) {
  const said = String(design.words ?? '').replace(/\s+/g, ' '), PRICE = /^[$€£¥]?\s?\d+(?:[.,]\d{1,2})?\s?[$€£¥]?$/
  const literal = (text) => text.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), inWords = (text) => (text.match(/[\p{L}\p{N}]+/gu) ?? []).join('[^\\p{L}\\p{N}]+')
  const find = (pattern) => new RegExp(pattern, 'iu').exec(said)
  const page = words.map(({ text }) => text), lost = unsaid(page, design).length > 0
  const told = (text) => cutShort(text, design) || halfSaid(text, design, page) || (lost && !/\d/.test(text) && strangers(text, design, recast(text, design, page) ?? undefined).length)
  let list = words.filter((word) => word.by !== 'ours' && !told(word.text)).map((word) => ({ ...word }))
  // a line that is nobody's ("Cozy") goes; one that offers something is no slip, and is never quietly taken off
  const own = list.filter((word) => PROMISE.test(word.text) || /\d/.test(word.text) || !inventedLines(word.text, design).length)
  if (own.length > 1) list = own
  // nothing else to say: their own whole sentence speaks for itself
  if (!list.length) list = ownLines(design).slice(0, 1).map(({ said: whole }) => ({ n: 1, text: whole[0].toUpperCase() + whole.slice(1), by: 'them', level: 'headline' }))
  /** The words they wrote around it, from one mark to the next. */
  const around = (at) => {
    const from = Math.max(0, ...[...said.slice(0, at).matchAll(/[.!?;:,]\s/g)].map((mark) => mark.index + mark[0].length)), end = /[.!?;:,](?=\s|$)/.exec(said.slice(at))
    return said.slice(from, end ? at + end.index : undefined).trim().replace(/^(?:and|or|y|et|und)\s+/i, '')
  }
  const add = (text) => {
    if (!text || text.length > 80 || list.length >= WORD_LIMITS.pieces) return false
    list.push({ n: Math.max(0, ...list.map(({ n }) => n)) + 1, text: text[0].toUpperCase() + text.slice(1), by: 'them', level: 'small' })
    return true
  }
  for (const price of list.filter(({ text }) => PRICE.test(text.trim()))) {
    const alone = `(?<![\\d.,$€£¥])${literal(price.text)}(?![.,:]?\\d)`, clause = around(find(alone)?.index ?? 0), gap = PRICE.test(clause) ? '[\\s:,–—-]+' : '[\\s:–—-]+'
    // the longest piece they wrote right beside it, before it first
    const near = (pattern) => list.filter((one) => one !== price && /\p{L}/u.test(one.text) && find(pattern(inWords(one.text)))).sort((a, b) => b.text.length - a.text.length)[0]
    const thing = near((text) => `(?<![\\p{L}\\p{N}])${text}${gap}${alone}`) ?? near((text) => `${alone}\\s+${text}(?![\\p{L}\\p{N}])`)
    if (!find(alone) || (!thing && PRICE.test(clause))) return null
    list = list.filter((one) => one !== price)
    if (thing) thing.text = `${thing.text} ${price.text.trim()}`
    else if (!add(clause)) return null
  }
  for (let turn = 0; turn < WORD_LIMITS.pieces; turn += 1) {
    const left = /it leaves out (\d+)[^;]*?, which they gave/.exec(missedOrAdded(list, design) ?? '')?.[1]
    // (the check names a number without its marks: 5550101 for 555-0101)
    const at = left ? find(`(?<!\\d)${[...left].join('[\\s().,:-]{0,2}')}(?!\\d)`)?.index : undefined
    if (at === undefined) break
    // a year goes back on the date it stands behind
    const date = /^(?:19|20)\d\d$/.test(left) && /(\p{L}{3,}\.?) (\d{1,2})(?:st|nd|rd|th)?,? $/u.exec(said.slice(0, at))
    const day = date && list.find((one) => new RegExp(`${date[1].slice(0, 3)}\\p{L}*\\.? ${date[2]}(?:st|nd|rd|th)?$`, 'iu').test(one.text))
    if (day) day.text = `${day.text}, ${left}`
    else if (!add(around(at))) break
  }
  return list.length && JSON.stringify(list) !== JSON.stringify(words) ? list : null
}

/** Lines of theirs that mending took off, with something of theirs that is nowhere on the page now: the person is told. */
export function takenOff(before, after, design) {
  const said = saidWords(design), on = new Set(after.flatMap(({ text }) => tokensOf(text)))
  return before.filter(({ by, text }) => by !== 'ours' && !after.some((word) => word.text === text) && tokensOf(text).some((token) => (token.length > 3 || /\d/.test(token)) && said.has(token) && !JOINS.has(token) && !on.has(token))).map(({ text }) => short(text, 80))
}

const PLACES = /^(?:Instagram|Insta|Facebook|LinkedIn|Twitter|TikTok|WhatsApp|Pinterest|Threads|Bluesky|Canva|Slatebox|Post|Flyer|Poster|Story|Card|Menu|Invitation|Letter|Please|Thanks|Thank|Use|Make|Add|Put|Include)$/i
/** Names in a request: capitalized words that do not open a sentence or a line. */
export function namesIn(text) {
  const out = []
  const lines = String(text ?? '').split(/\n|[.!?:]\s/)
  for (const [at, line] of lines.entries()) {
    const all = line.trim().split(/\s+/)
    // a few words by themselves at the end, each with a capital, are who it is from: "... Rosie's Bakery"
    if (at && at === lines.length - 1 && all.length <= 4 && all.every((word) => /^(?:\p{Lu}|\d|&|and$|of$|the$)/u.test(word))) { out.push(...all.filter((word) => /^\p{Lu}\p{Ll}{2,}/u.test(word)).map((word) => word.replace(/[^\p{L}\p{N}'-]+$/u, '').replace(/['’]s$/, '')).filter((word) => !PLACES.test(word))); continue }
    if (all.filter((word) => /^\p{Lu}/u.test(word)).length > all.length * 0.7) continue // all capitals, or a title: no telling
    for (const word of all.slice(1)) if (/^\p{Lu}\p{Ll}{2,}/u.test(word)) { const name = word.replace(/[^\p{L}\p{N}'-]+$/u, '').replace(/['’]s$/, ''); if (!PLACES.test(name) && !name.split('-').every((piece) => weekdaysIn(piece).size)) out.push(name) }
  }
  // ("Mon-Fri" is an opening range, also on the line that closes a request, and no name)
  return [...new Set(out)].filter((name) => !(name.includes('-') && name.split('-').every((piece) => weekdaysIn(piece).size)))
}

/** Names that stand side by side in the request, as one: Dana, Reyes → Dana Reyes. */
function togetherIn(text, names) {
  const out = []
  for (const name of names) {
    const last = out.at(-1)
    if (last && String(text).replace(/\s+/g, ' ').includes(`${last} ${name}`)) out[out.length - 1] = `${last} ${name}`
    else out.push(name)
  }
  return out
}

const greets_ = (greeting, words) => Boolean(greeting && greets(words.map(({ text }) => text), greeting))
/** The words cut and led as a page needs them. moved: a piece is new, so what the model laid out holds no longer (steps.mjs). */
function inShape(words, design, greeting) {
  const list = asList(words, design), hello = greet(together(list.words, design), design, greeting), led = leading(oneHeadline(hello.words), design)
  return { words: led.words, moved: list.moved || hello.moved || led.moved }
}

/** Exactly one headline: the first said to be one, else the shortest second piece. The others are second. */
function oneHeadline(words) {
  const heads = words.filter((w) => w.level === 'headline')
  const chosen = heads[0] ?? [...words].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.text.length - b.text.length)[0]
  return words.map((w) => ({ ...w, level: w === chosen ? 'headline' : w.level === 'headline' ? 'second' : w.level }))
}
