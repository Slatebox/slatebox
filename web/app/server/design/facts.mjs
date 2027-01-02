// Facts that can go wrong with every word still theirs: a "no" that is dropped ("No dogs allowed" → "Dogs allowed"), a
// price beside another dish, a day beside the other word ("open Monday"), a name nobody put on the page. words.mjs asks.
//
// What they wrote is read in short stretches (a clause, a line). In each, every number, weekday and month is tied to the
// words beside it. A value on the page is turned round only when three things hold: the words beside it there are not the
// ones beside it in the request, it has words of its own there, and those words have another value of the same sort. So a
// value set alone, or one the request says little about, is never called wrong. Pure.
import { agesIn, numbersOfStreet, numbersWithWords, onlyOther, placesOf } from './number-words.mjs'
import { datesAsked } from '../../imports/api/common/design/request.mjs'
import { daysMeant, letterDays, monthsIn, surelyDays, weekdaysIn, weekdaysNamed } from './given.mjs'
import { isEnglish } from './when-said.mjs'

const plain = (text) => String(text ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[’‘`´]/g, "'")
  .replace(/\b(do|does|did|is|are|was|were|wo|should|would|could|has|have|must|need)n'?t\b/g, '$1 not').replace(/\bcan(?:'?t|not)\b/g, 'can not')
  // how long is a thing of its own, no number beside a price: "15 for half an hour, 25 for an hour"
  .replace(/\b(?:a |one )?half(?: an?|-)?[ -]hour\b|\bhalf-hour\b/g, 'halfhour').replace(/\b(?:an|one|per|1)[ -]hour\b/g, 'onehour').replace(/\b(\d+(?:\.5)?) ?(?:hours?|hrs?)\b(?=\s*(?:for |is |:|,|$|[$€£]?\d))/g, 'h$1')
  .replace(/'(?=\p{L})/gu, '') // "mom's" is their "moms", "we're" their "were"
const NOT = /^(?:not?|never|without|neither|nor|sin|sem|nao|nunca|ni|pas|sans|non|senza|nicht|nie|ohne|kein\w{0,2})$/
// words that carry no fact of their own, and units, which belong to the number
const SMALL = new Set(`a an and at by for from in is are be of on or the to with de del el la las los en y e da do das dos em o os au aux le les du et un une der die das den dem ein eine im am um und von zum zur il lo gli di
  am pm uhr h hr hrs hour hours each per person ea st nd rd th o clock oclock no tel this that it its our your my we you they there s t just only so if as until till till til about hier este esta son es est sont ist sind sono sao`.split(/\s+/))
const same = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (`${a}s` === b || `${b}s` === a)) || (a.length >= 5 && b.length >= 5 && Math.abs(a.length - b.length) <= 1 && oneOff(a, b))
function oneOff(a, b) {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
}
const has = (list, word) => list.some((each) => same(each, word))
const meets = (a, b) => a.some((word) => has(b, word))
const number = (text) => text.replace(/,(?=\d{3}\b)/g, '').replace(/[.,:]0+$/, '').replace(/,/g, '.').replace(/^0+(?=\d)/, '')

// ---- reading ---------------------------------------------------------------------------------------------------------

const TOKENS = /(\d{3,}(?:[-. ]\d{3,})+|\d{3}[-. ]\d{4})|(\d+(?:[.,:]\d+)*)|([\p{L}][\p{L}\p{N}']*)|([;,\n()、。•·|]|[.!?](?=\s|$)|:(?=\s+\p{L})|\s[-–—]\s(?=\D))/gu
// "70th birthday": the word right behind says what is the 70th, whatever other date stands near
const ORDINAL = /^(?:st|nd|rd|th)\s+(\p{L}[\p{L}\p{N}]*)/u
// "February 25, 2027" is one date, not two facts
const YEAR = /(\d{1,2}(?:st|nd|rd|th)?),\s+(?=(?:19|20)\d\d\b)/g
// the size of the page is not a fact on it
const SIZES = /\d+(?:\.\d+)?\s*(?:"|in(?:ch(?:es)?)?|cm|mm)?\s*[x×]\s*\d+(?:\.\d+)?/gi

// "April Rose turns 5", "Mei-Ling", "for June": a month is one beside a number, behind a word that says when, or in a row of months. By itself it is a name
const WHEN_BEFORE = /(?:\d(?:st|nd|rd|th|\.)?\s+(?:of\s+|de\s+|do\s+)?|(?:^|[^\p{L}])(?:in|im|en|em|since|until|till|til|by|before|after|through|thru|during|from|this|next|last|every|each|early|mid|late|end of|start of|month of|seit|bis|ab|ende|anfang|mitte|desde|hasta|ate|depuis|jusqu'en|fin)[\s-]+)$/u
const aMonth = (said, from, word) => {
  const before = said.slice(Math.max(0, from - 14), from), after = said.slice(from + word.length, from + word.length + 14)
  if (/^-\p{L}/u.test(after) && !monthsIn(after.slice(1).split(/[^\p{L}]/u)[0]).size) return false
  return WHEN_BEFORE.test(before) || /^\.?,?\s+(?:the\s+)?\d/u.test(after) || monthsIn((/^\s*(?:-|–|to|and|&|\/|,|or|y|e|et|und|bis|a)\s*(\p{L}+)/u.exec(after) ?? [])[1] ?? '').size > 0 || monthsIn((/(\p{L}+)\s*(?:-|–|to|and|&|\/|,|or|y|e|et|und|bis|a)\s*$/u.exec(before) ?? [])[1] ?? '').size > 0
}
// "Lindenweg 8", "Calle Mayor 12": the number behind the name of a street is part of that name, and no value of what comes next
const STREET_THEN = /(?:(?<!\p{L})\p{L}{2,}(?:weg|strasse|str|gasse|allee|platz|ring|damm|ufer|straat|laan)\.?|(?<!\p{L})(?:calle|avenida|avda|plaza|paseo|rua|travessa|via|viale|piazza)(?: \p{L}+){1,4}),? ?$/u
/**
 * The numbers they gave once as the number of a house or as an age ("8 rue du Port", "40 ans"), each kind in a set. Each belongs to
 * its own words and to nothing else, so it is no value that could stand at the wrong thing. Of two streets or two ages nothing is said here,
 * and both ends of "de 6 à 10 ans" are ages.
 */
const ownNumbers = (said) => Object.fromEntries(['street', 'age'].flatMap((kind) => { const all = new Set(numbersWithWords(said).filter((one) => one.kind === kind).map(({ number }) => number)); return all.size === 1 ? [[kind, kind === 'age' ? agesIn(said) : all]] : [] }))
/** A text with such numbers read as part of a name: "8 rue" is "n8 rue". */
const asNames = (text, own) => placesOf(text, (kind, number) => own[kind]?.has(number)).reduce((out, at) => `${out.slice(0, at)}n${out.slice(at)}`, String(text))
/** The stretches of a text, each a list of { word } and { value, sort: day | month | phone | time | date | money | share | any }. */
function stretches(text) {
  // ("olive oil cake 11 / poached quince, bay cream 12": a slash behind a price ends the dish)
  const said = plain(text).replace(SIZES, ' ').replace(YEAR, '$1 ').replace(/(\d)\s+\/\s+(?=\p{L})/gu, '$1; ')
  const out = [[]]
  let comma = false
  for (const match of said.matchAll(TOKENS)) {
    const [whole, phone, digits, word, stop] = match
    const before = said.slice(Math.max(0, match.index - 3), match.index), after = said.slice(match.index + whole.length, match.index + whole.length + 12)
    let last = out.at(-1)
    if (stop) { if (last.length) out.push([]); comma = /[,\s]/.test(stop); if (last.length) out.at(-1).comma = comma; continue }
    if (word) {
      // ("may" is a word of its own, and the month beside a day: "may 8, 2pm")
      const dated = /^(?:may|march|mar)$/.test(word) && (/^\s+\d{1,2}(?![\d:])/.test(after) || /\d(?:st|nd|rd|th)?\s+(?:of\s+)?$/.test(said.slice(Math.max(0, match.index - 9), match.index)))
      // ("le 12 mars": a planet has no number before it)
      const mars = word === 'mars' && /(?<![\d:.,])\d{1,2}(?:er)?\s+$/.test(said.slice(Math.max(0, match.index - 6), match.index)) && !/^\s+bars?\b/.test(after)
      const [day] = weekdaysIn(word), month = dated || mars ? (word === 'may' ? 4 : 2) : aMonth(said, match.index, word) ? [...monthsIn(word)][0] : undefined
      if (day !== undefined && word !== 'sun' && word !== 'mon') last.push({ value: `day${day}`, sort: 'day', said: word })
      else if (month !== undefined) last.push({ value: `month${month}`, sort: 'month', said: word })
      // ("kids eat free tuesday, adults 12": free is a price)
      else if (word === 'free' && !/(?:gluten|sugar|dairy|smoke|nut|meat|fat|feel|hands|duty|pet|care)[- ]$/.test(said.slice(0, match.index))) last.push({ value: 'free', sort: 'money', free: true, said: word, next: /^\s+(\p{L}{3,})/u.exec(said.slice(match.index + whole.length))?.[1] })
      else last.push({ word, said: word })
      continue
    }
    if (digits && /^\d{1,4}$/.test(digits) && STREET_THEN.test(said.slice(Math.max(0, match.index - 60), match.index)) && !/^(?: ?(?:uhr|h|am|pm|€|\$|euro)\b|[:.]\d| ?[€$])/.test(after)) { last.push({ word: digits, said: digits }); continue }
    const value = number(phone ?? digits)
    let sort = 'any'
    if (phone) sort = 'phone'
    else if (/^\s*(?:am\b|pm\b|a\.m|p\.m|uhr\b|h\b|o'? ?clock)/.test(after) || /:\d\d$/.test(digits)) sort = 'time'
    else if (/[$€£¥₹]\s?$/.test(before) || /^\s?[€£¥円]/.test(after) || /[.,]\d\d$/.test(digits)) sort = 'money'
    else if (/^\s?%/.test(after)) sort = 'share'
    else if (/^(?:st|nd|rd|th)\b/.test(after) || /^(?:19|20)\d\d$/.test(digits)) sort = 'date'
    last.push({ value, sort, said: whole.trim(), ...(ORDINAL.test(after) && { of: ORDINAL.exec(after)[1] }), joined: /^\s?(?:[-–—]|to\b|a\b|bis\b|until\b)/.test(after) })
  }
  // "2-4 pm": both are times. A number beside a month is its day
  for (const line of out) line.forEach((each, i) => {
    if (each.sort !== 'any') return
    const next = line.slice(i + 1).find((other) => other.value || !SMALL.has(other.word)), last = line.slice(0, i).reverse().find((other) => other.value || !SMALL.has(other.word))
    if (each.joined && next?.sort === 'time') each.sort = 'time'
    else if (last?.sort === 'month' || next?.sort === 'month' || (last?.sort === 'date' && next?.value)) each.sort = 'date'
  })
  // "June 12, 6 pm": nothing but values goes with what is before it
  const joined = []
  for (const line of out.filter((each) => each.length)) {
    if (joined.length && line.comma && line.every((each) => each.value || SMALL.has(each.word))) joined.at(-1).push(...line)
    else joined.push(line)
  }
  return joined
}

/**
 * The values of one stretch, each with the words beside it: [{ value, sort, words, group }]. loose: a word between two
 * values may belong to either (how a request is read); else to the ones it stands on the same side of as the rest do.
 */
function tied(line, loose) {
  const groups = []
  let open = null
  let words = []
  let lead = null // whether this group began with a day, and whether the other sort has followed
  for (const each of line) {
    if (each.value) {
      const kind = each.sort === 'day' ? 'day' : 'other'
      if (!open || (lead.other && kind === lead.kind)) { open = { values: [], before: words, after: [] }; groups.push(open); words = []; lead = { kind, other: false } }
      else if (kind !== lead.kind) lead.other = true
      open.values.push(each)
    } else if (!SMALL.has(each.word) && !NOT.test(each.word)) { if (open) { open.after.push(each.word); words = open.after } else words.push(each.word); open = null }
  }
  if (!groups.length) return []
  const ends = groups.at(-1).after.length > 0, starts = groups[0].before.length > 0
  return groups.flatMap((group, i) => {
    const next = groups[i + 1]
    // the words after a group are the ones before the next: the same list
    const after = group.after, before = group.before
    const own = loose && starts === ends ? [...before, ...after]
      : starts ? [...before, ...(next ? [] : after)] : [...after, ...(i ? [] : before)]
    const days = group.values.filter((each) => each.sort === 'day').map((each) => each.value)
    return group.values.map((each) => ({ ...each, group, words: each.sort === 'day' ? own : [...own, ...days] }))
  })
}

const near = (a, b) => a === b || (['any', 'money', 'time'].includes(a) && ['any', 'money', 'time'].includes(b) && (a === 'any' || b === 'any'))
const wordsIn = (list) => [...new Set(list.map(String))]
const show = (text) => `"${String(text).replace(/\bhalfhour\b/g, 'half an hour').replace(/\bonehour\b/g, 'an hour').replace(/\bh(\d+(?:\.5)?)\b/g, '$1 hours').replace(/\s+/g, ' ').trim().slice(0, 60)}"`

// ---- values turned round ----------------------------------------------------------------------------------------------

function swaps(text, given) {
  const wrong = new Map()
  for (const at of stretches(text).flatMap((line) => tied(line, false))) {
    if (!at.words.length) continue
    const theirs = given.filter((each) => each.value === at.value)
    if (!theirs.length) continue
    // ("free guitar lessons" after "a flyer for free guitar lessons": the free thing itself is named)
    if (at.free && at.next && theirs.some((each) => each.next && same(each.next, at.next))) continue
    if (at.of && theirs.some((each) => each.of && same(each.of, at.of))) continue
    const its = at.of && theirs.every((each) => each.of) && given.find((each) => each.value !== at.value && each.of && same(each.of, at.of))
    if (its) { wrong.set(at.value, { said: theirs[0].said, own: theirs[0].of, here: at.of, other: its.said }); continue }
    const own = wordsIn(theirs.flatMap((each) => each.words))
    if (!own.length || meets(at.words, own)) continue
    const other = given.find((each) => each.value !== at.value && theirs.some(({ sort }) => near(sort, each.sort)) && meets(at.words, each.words))
    if (other) wrong.set(at.value, { said: theirs[0].said, own: own.find((word) => !/^day\d/.test(word)), here: at.words.find((word) => has(other.words, word) && !/^day\d/.test(word)), other: other.said })
  }
  return wrong
}

// ---- a "no" ----------------------------------------------------------------------------------------------------------

/** Clauses with what each "no" is about: { text, words: [content words], nots: [[head, next?]] }. */
function clauses(text) {
  const said = plain(text).replace(/\bno\.?\s*(?=\d)/g, ' ').replace(/\s+but\s+|\s+aber\s+|\s+pero\s+|\s+mais\s+/g, ', ')
  return said.split(/[;,\n()、。•·|]|[.!?](?=\s|$)|:(?=\s+\p{L})|\s[-–—]\s/u).map((part) => {
    const tokens = part.match(/[\p{L}\p{N}]+/gu) ?? []
    const nots = []
    tokens.forEach((token, i) => {
      if (!NOT.test(token) || tokens.slice(0, i).includes('if')) return
      const next = tokens.slice(i + 1).filter((word) => !SMALL.has(word) && !NOT.test(word) && !/^(?:please|pls|plz|thanks|thank)$/.test(word)).slice(0, 2)
      const head = next.length ? next : tokens.slice(0, i).filter((word) => !SMALL.has(word) && !NOT.test(word)).slice(-1)
      if (head.length) nots.push(head)
    })
    return { text: part.trim(), words: tokens.filter((word) => !SMALL.has(word) && !NOT.test(word)), nots, no: tokens.some((token) => NOT.test(token)) }
  }).filter((each) => each.words.length)
}
const all = (words, inside) => words.every((word) => has(inside, word))

function noes(text, given) {
  const wrong = []
  // a break inside a piece is only where its line ends: "NO / DOGS"
  for (const here of clauses(String(text).replace(/\n/g, ' '))) {
    for (const each of given) for (const head of each.nots) {
      if (here.no || !all(head, here.words) || given.some((other) => !other.no && all(head, other.words))) continue
      wrong.push(`they said ${show(each.text)}, and ${show(text)} says the opposite: keep their "no" or "not"`)
    }
    for (const head of here.nots) {
      // ("No soup on Mondays", where the soup is on the menu and it is the chili that is not there)
      if (given.some((other) => other.no && (all(head, other.words) || has(other.words, head[0]))) || !given.some((other) => !other.no && has(other.words, head[0]))) continue
      wrong.push(`${show(text)} says no to something they did not`)
    }
  }
  return wrong
}

// ---- a place beside another thing -----------------------------------------------------------------------------------------

const WHERE = /(?:^|\s)(?:at|in|on)\s+(?:the\s+|our\s+|my\s+)?(?=\p{L})/u, WHEN = /^(?:noon|midnight|night|dawn|dusk|home|door|gate|last|first|least|once|time|start|end)$/
/** "dinner after at the mill" as { things: [dinner, after], place: [mill] }: the clauses that say where a thing is. */
const placesIn = (text) => plain(text).split(/[;,\n()、。•·|]|[.!?](?=\s|$)|:(?=\s+\p{L})|\s[-–—]\s/u).flatMap((part) => {
  const at = WHERE.exec(part), read = (words) => (words.match(/\p{L}[\p{L}\p{N}]*/gu) ?? []).filter((word) => !SMALL.has(word) && !NOT.test(word))
  const things = at ? read(part.slice(0, at.index)) : [], place = at ? read(part.slice(at.index + at[0].length)) : []
  return things.length && place.length && !place.some((word) => WHEN.test(word) || weekdaysIn(word).size || monthsIn(word).size) ? [{ things, place }] : []
})
function misplaced(text, places, said) {
  return placesIn(String(text).replace(/\n/g, ' ')).flatMap((here) => {
    const its = places.filter((each) => meets(each.things, here.things))
    if (!its.length || its.some((each) => meets(each.place, here.place)) || !here.place.every((word) => has(said, word))) return []
    return [`${show(text)} puts ${show(here.things.join(' '))} in the wrong place: they gave it for ${show(its[0].place.join(' '))}`]
  })
}

// ---- the page against the request -----------------------------------------------------------------------------------------

/** What the pieces of a page say that is their words turned round, in sentences for the retry. said: all they wrote. */
export function turnedRound(pieces, said) {
  const own = ownNumbers(said), given = stretches(asNames(said, own)).flatMap((line) => tied(line, true))
  const spoken = clauses(said), places = placesIn(said), words_ = plain(said).match(/\p{L}[\p{L}\p{N}]*/gu) ?? []
  const wrong = []
  const priced = given.filter((each) => !each.free && ['money', 'any'].includes(each.sort) && each.words.some((word) => !/^day\d/.test(word)))
  const groups = (list) => new Set(list.map((each) => each.group)).size
  const money = priced.filter((each) => each.sort === 'money')
  const list = groups(money) > 1 || (money.length > 0 && groups(priced) > 2)
  for (const text of pieces) {
    wrong.push(...noes(text, spoken), ...misplaced(text, places, words_))
    // a line of a list by itself, and the piece as one: only what is wrong both ways is
    const [whole, lines] = [swaps(asNames(String(text).replace(/\n/g, ' '), own), given), swaps(asNames(text, own), given)]
    const upward = swaps(asNames(String(text).replace(/\n(?=\W*\d)/g, ' '), own), given)
    for (const [value, { said: at, own: its, here, other }] of whole) {
      if (!lines.has(value) && !upward.has(value)) continue
      wrong.push(`${show(text)} puts ${at} in the wrong place${its ? `: they gave it for ${show(its)}` : ''}${here ? `, and ${other} for ${show(here)}` : ''}`)
    }
    // ("20 rue du Port", where 20 is the hour and the house is number 8)
    // (wrong only when none of theirs of that kind has the number: the other street of two, the other end of "6 à 10 ans" is right)
    for (const one of numbersWithWords(text)) {
      const theirs = one.kind === 'street' ? numbersOfStreet(one.said, said) : agesIn(said)
      if (theirs.size && !theirs.has(one.number) && (one.kind === 'street' ? new RegExp(`(?<!\\d)${one.number}(?!\\d)`).test(String(said)) : onlyOther(one.number, said))) wrong.push(`${show(text)} puts ${one.number} in the wrong place: they gave ${[...theirs].join(' and ')} there`)
    }
    // "7 / 4.50 / 3.25" apart from the dishes: nothing says which is which
    const words = plain(text).match(/\p{L}+/gu)?.filter((word) => !SMALL.has(word)) ?? []
    // (a price of a thousand and more is of a house or a car, not of a thing on a list)
    const alone = list && !words.length && stretches(text).flat().find((each) => !(each.sort === 'money' && Number(each.value) > 999) && priced.some((other) => other.value === each.value))
    if (alone) wrong.push(`${show(text)} stands apart from what it is the price of: put each price in the same piece as its thing`)
  }
  return [...new Set(wrong)]
}

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], WHOLE_WEEK = /\b(?:weekdays?|weekends?|daily|every ?day|7 days|all week)\b/i
// "i need it by friday" is about the job
const NEEDED = /\b(?:need|want|due|ready|print\w*|send|finish\w*)\b[^,.;\n]{0,24}\b(?:by|before|for|on)\s+$/i
/** Weekdays of theirs that are nowhere on the page, by name: not one whose date is there, or one a "Mon to Fri" spans. dates: [{ weekday, day }]. */
export function daysLeftOut(pieces, said, dates = []) {
  const page = pieces.join('\n'), on = isEnglish(String(said ?? '')) ? new Set([...weekdaysIn(page), ...surelyDays(page).short.map(({ day }) => day)]) : daysMeant(page), numbers = new Set((page.match(/\d+/g) ?? []).map(Number)), { words: text, short } = surelyDays(said)
  if (WHOLE_WEEK.test(page)) return []
  // "Fri to Sun" has the Saturday in it
  for (const [, from, to] of page.matchAll(/(\p{L}{3,9})\s*(?:-|–|to|thru|through|until|til+)\s*(\p{L}{3,9})/giu)) {
    const [a] = weekdaysIn(`every ${from}`), [b] = weekdaysIn(`every ${to}`)
    if (a !== undefined && b !== undefined) for (let i = a; i !== b; i = (i + 1) % 7) on.add(i)
  }
  const out = [], lettered = letterDays(text).flatMap(({ days }) => days), named = [...weekdaysNamed(text), ...short], onPage = (day) => day !== undefined && numbers.has(Number(day))
  for (const [i, name] of WEEK.entries()) {
    if (on.has(i) || dates.some((date) => date.weekday === i && numbers.has(date.day))) continue
    const at = named.filter(({ day }) => day === i)
    // (beside a day of the month that is on the page: "sat may 2". One that is not there stands in for nothing)
    if (lettered.includes(i) || at.some(({ word, index }) => !NEEDED.test(text.slice(0, index)) && !onPage(/^s?[\s,.]*(?:the\s+|(?!(?:ore|alle|dalle|from|starting|vanaf|desde|depuis)\s)\p{L}{3,9}\.?\s+)?(\d{1,2})(?![\d:])(?!\s*(?:am|pm|-|–|to|(?:a|à|às|até|bis|tot|alle)\s?\d|(?:h|hrs|uhr|uur|noon|midnight|horas|heures|o['’]clock)(?!\p{L})))/iu.exec(text.slice(index + word.length))?.[1]))) out.push(name)
  }
  return out
}

// (an hour or a price that holds the number of the day: "5 pm", "a las 5 de la tarde" and "5 dollars" are no June 5)
const DAY_HOUR = "(?:[:.]\\d\\d)? ?(?:(?:-|–|to|bis|a|à) ?\\d{1,2}(?:[:.]\\d\\d)? ?)?(?:[ap]\\.? ?m\\b|uhr|h(?!\\p{L})|hrs|horas|heures|o['’]clock|€|dollars?|euros?|bucks|d[ea] (?:la )?(?:tarde|mañana|manhã|noche|noite))"
const AT_HOUR = '(?<!(?<!\\p{L})(?:at|um|a las|às|à) )'
/** Dates of theirs that are nowhere on the page, as they wrote them: not as a date, nor their day as a number of its own. dates: [{ said, month, day }]. */
export function datesLeftOut(pieces, said, dates = []) {
  const page = pieces.join('\n'), text = String(said ?? ''), on = datesAsked(page)
  return dates.filter(({ month, day }) => !on.some((one) => one.day === day && one.month === month) && !new RegExp(`(?<![\\d:]|[$€£] ?)${AT_HOUR}0?${day}(?!\\d|:\\d|${DAY_HOUR})`, 'iu').test(page)).filter((date) => !NEEDED.test(text.slice(0, Math.max(0, text.indexOf(date.said))))).map((date) => date.said)
}

const FREE = /(?<![\p{L}-])(?:free (?:entry|entrance|admission|parking|delivery|shipping|coffee|food|drinks?|snacks|lunch|pizza|wi-?fi|samples?|lessons?|class(?:es)?|trial|event)|(?:entry|entrance|admission|parking|delivery|event) (?:is )?free|(?<=^|[,;.!\n]\s*)(?:it'?s |all )?free(?=\s*(?:$|[,;.!\n])))(?![\p{L}-])/iu
/** Noon, midnight and what is free, said and nowhere on the page. */
export function wordsLeftOut(pieces, said) {
  const page = pieces.join('\n'), text = String(said ?? ''), out = []
  for (const [word, there] of [['noon', /(?<!\p{L})(?:noon|midday)(?!\p{L})|(?<!\d)12(?!\d)/iu], ['midnight', /(?<!\p{L})midnight(?!\p{L})|(?<!\d)12(?!\d)/iu]]) if (new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, 'iu').test(text) && !there.test(page)) out.push(word)
  const free = FREE.exec(text)?.[0]
  if (free && !/(?<!\p{L})(?:free|gratis|complimentary|no (?:charge|cover|fee))(?!\p{L})/iu.test(page)) out.push(free.trim())
  return out
}

// What a reader must know that begins with a "no". A "no" about the job ("no pictures", "not too funny") is not one.
const NOTICE = /\b(?:allowed|permitted|need(?:ed)?|necessary|required|refunds?|returns?|exchanges?|cash|cards?|cost|charge|fee|free|smoking|dogs?|pets?|animals|kids|children|parking|alcohol|food|drinks?|glass|experience|reservations?|bookings?|tickets?|appointments?|walk[- ]?ins?|phones?|cameras?|strollers?|deliver\w*|entry|admission|open|hiring|gifts?|presents?)\b/i
const JOB = /\b(?:pictures?|photos?|images?|drawings?|illustrations?|graphics?|borders?|fonts?|text|words|colou?rs?|emojis?|clip ?art|logos?|background|make|use|put|include|add|want|look)\b/i
/** Their notices that begin with a "no" and are nowhere on the page, as they wrote them. */
export function noticesLeftOut(pieces, said) {
  const page = pieces.flatMap((text) => clauses(String(text).replace(/\n/g, ' ')))
  const original = String(said ?? '').split(/[;,\n()]|[.!?](?=\s|$)|:(?=\s+\p{L})/u).map((part) => part.trim()).filter(Boolean)
  return original.filter((part) => {
    const [read] = clauses(part)
    // ("open day at Fire Station No. 5": a number, and nothing is forbidden)
    if (!read?.nots.length || !NOTICE.test(part) || JOB.test(part) || /(?<!\p{L})no$/iu.test(part)) return false
    return !page.some((here) => here.no && read.nots.some((head) => all(head, here.words)))
  }).map((part) => part.replace(/\s+/g, ' ').slice(0, 80))
}
