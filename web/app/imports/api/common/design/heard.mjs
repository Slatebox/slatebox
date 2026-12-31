// A correction the way people type it, said again the way the rows of say.mjs read it: "a week later" is another date, "her name is
// spelled Norah" another word for the one that is nearly it, "put the date first" an order of the lines. What it can't be sure of it
// asks, in one short question; what is so already, or is not there, it says. English, by rule, no model. Pure.
//
//   heard(text, { page, pages, now, last, selected })  → null (nothing of this kind), or one of
//     { as: 'change “5 pm” to “6 pm”' }       a sentence say.mjs reads
//     { does: { id, input, ids } }            an action on these notes of the page
//     { told: { ask | say, choices? } }       nothing changes
//     { again: 'it's Sunday', first?, adds? } the same without what stood around it, read when the sentence itself is not (first: before
//                                             it); adds: what is asked instead, where all that comes of it is one more line
//   mended(text, page)  → the sentence with its slips of typing put right, or null: only words that tell what to do, never what is printed
import { cleanRequest } from '../chat-intents/words.mjs'
import { colorsAsked } from './request.mjs'
import { clockOf, daysOn, meantOf, pieceOn, readFacts, same, timesOn, typed } from './facts.mjs'
import { kindOf, setOf, thingsSaid, wordAt, wordsOf } from './pages.mjs'
import { colorsOf, lightOf } from './palettes.mjs'
import { isRemark } from './remarks.mjs'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const COUNT = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, 'a couple of': 2, 'a couple': 2, 'a few': null }
const N = '(?:a couple of|a couple|an?|one|two|three|four|five|six|\\d{1,2})'
const countOf = (said) => COUNT[String(said).toLowerCase()] ?? (Number(said) || null)
const one = (source) => new RegExp(`^(?:${source})$`, 'iu')
const told = (what, choices) => ({ told: { ...what, ...(choices && { choices }) } })
const line = (text) => String(text).replace(/\s*\n\s*/g, ' ').trim()
const cut = (text, most = 48) => { const all = line(text); return all.length > most ? `${all.slice(0, most - 1).trimEnd()}…` : all }
const q = (text) => `“${cut(text)}”`
const texts = (page) => page.parts.filter((o) => kindOf(o) === 'words' && wordsOf(o))

// what people put around what they mean
const BEFORE = /^(?:(?:(?:i |we )?(?:really )?(?:love|like) (?:it|this|that)|nice|great|good|perfect|cool|lovely|looks (?:good|great|nice|lovely)|thanks|thank you|yes|yeah|yep|ok|okay|(?:no|nope)(?=[,.!])|oh|oops|sorry|(?:i |we )?(?:meant|mean) (?!to )|my (?:bad|mistake)|hmm+|um+|hey|so|well|wait|and|also|but|now|then|please|pls|plz|actually|just|maybe|btw)(?:[,.!]+ ?|(?<= )| |$)(?:(?:but|and|so) )?)+/iu
const AFTER = /[ ,]+(?:pls|plz|please|thx|thanks|ty|sorry|actually|instead|now|tho|though|ok|okay|if (?:you can|possible))[.! ]*$/iu
const WISH = /^(?:(?:(?:can|could|may) (?:we|i) (?:please )?)?(?:have|get) (?=(?:other|different|new) )|(?:can|could|should) (?=(?:the|our|my|her|his) )|(?:can|could|would|will) (?:you|we|i|it|u) (?:please |pls |maybe |also |just )?|(?:i|we)(?:['’]d| would)? (?:want|like|love|need|prefer) (?:you |it |this )?(?:to )?|(?:i|we) (?:think|guess) (?:that )?|(?:we|you|it) (?:should|need to|needs to|have to|has to|had to) |let['’]?s |lets )+/iu
/** The sentence without what stands around it: "nice, but can we do it a week later pls" → "do it a week later". */
export function bareOf(text) {
  let words = cleanRequest(typed(text)).replace(/[?]+$/, '').replace(/(\d) ?(?:percent|per cent|pct)(?!\p{L})/giu, '$1%'), was
  do { was = words; words = (cleanRequest(words) || words).replace(BEFORE, '').replace(AFTER, '').replace(/(?<=\S) (?:and|&)$/iu, '').replace(/[.!, ]+$/, '') } while (words && words !== was)
  words = words.replace(/^(?:make|have) it (?:say|read) (?=.+ (?:not|instead of) )|^it (?:should|has to|needs to|must) (?:say|read) (?=.+ (?:not|instead of) )/iu, '')
  // ("the time is wrong its 6")
  return (words || cleanRequest(text)).trim().replace(/^(?:the |her |his |their |our |my )?(\p{L}+(?: \p{L}+)?)(?:['’]s| is| are) (?:wrong|not right|incorrect|off),? (?:(?:it|that)(?:['’]s| is)|its|it should be|should be|make it) (?=\S)/iu, 'the $1 is ')
    // ("theres a typo in her name its gloriah", and "make the time 6 instead of 5")
    .replace(/^(?:there(?: is|['’]?s) )?(?:an? )?(?:typo|mistake|error) in (?:the |her |his |their |our |my )?(\p{L}+),? (?:(?:it|that)(?:['’]s| is)|its|it should be|should be) (?=\S)/iu, (_, what) => (/^name$/i.test(what) ? 'her name is ' : `the ${what} is `))
    .replace(/^(?:make|change|set|put) (?=the (?:time|date|day|price|address|number|name|title) [^"“”]+ (?:instead of|not|rather than) )/iu, '').replace(/^(the (?:time|date|day|price|address|number|name|title)) (?:to |is )?([^"“”]{1,40}) (?:instead of|rather than) (?=\S)/iu, '$1 is $2 not ')
}

// ---- later and earlier ------------------------------------------------------------------------------------------------------
const PUSH = '(?:(?:make|do|have|move|push|shift|put|start|set|begin|bring|postpone|delay|hold) (?:it|this|that|the (?:time|date|day|start|party|show|event|class|whole thing))?|(?:it|this|that|the (?:time|date|day|party|show|event|class|start))(?:[\'’]?s| is| starts?| should be| has to be| moved| got moved| was moved| will be)?|its|starts?|starting|ends?|closes?|extend(?: (?:it|this|that))?|postponed|delayed|pushed(?: back)?)'
const WAY = '(?<way>later|earlier|sooner|after|before|back|forward|up|ahead)'
const HOURS = one(`(?:${PUSH} )?(?:(?<way2>back|forward|up|ahead|later|earlier) )?(?:(?:to|by) )?(?<n>${N}|half an|half|a half|a quarter of an|thirty|fifteen) ?(?<unit>hours?|hrs?|minutes?|mins?)(?<half> and a half)?(?: ${WAY})?`)
const DAYS = one(`(?:${PUSH} )?(?:(?<way2>back|forward|up|ahead|later|earlier) )?(?:(?:to|by|for) )?(?<n>${N}|the) (?:(?<next>next|following|previous) )?(?<unit>days?|weeks?|months?|years?)(?: ${WAY})?(?: (?:that|it))?`)
const minutesOf = (clock, half) => (clock.wide || clock.hour > 12 || clock.hour === 0 ? clock.hour * 60 : half ? (clock.hour % 12) * 60 + (half === 'p' ? 720 : 0) : clock.hour * 60) + Number(clock.minutes || 0)

/** The time of a page moved by so many minutes, written as it stood: "1 to 3 pm" → "2 to 4 pm". Null when it goes past midnight. */
function movedTime(found, by, { start = true, end = true } = {}) {
  const a = clockOf(found.from), b = found.to ? clockOf(found.to) : null
  if (!a) return null
  const late = b?.half ?? null, early = a.half ?? (b && !a.wide && late ? (minutesOf(a, late) <= minutesOf(b, late) ? late : late === 'p' ? 'a' : null) : null)
  const tell = (clock, half, moves, as) => {
    if (!moves) return { text: as, half }
    const sure = half || clock.wide, at = minutesOf(clock, half) + by
    if (sure ? at < 0 || at >= 1440 : at < 60) return null
    const hour = Math.floor(at / 60), minutes = at % 60, now = clock.wide ? hour : (hour % 12) || 12
    return { text: `${now}${minutes || (clock.wide && clock.minutes) || /[:.]\d\d/.test(as) && minutes ? `:${String(minutes).padStart(2, '0')}` : clock.wide ? ':00' : ''}`, half: clock.wide || !half ? null : hour >= 12 ? 'p' : 'a' }
  }
  const from = tell(a, early, start, found.from), to = b && tell(b, late, end, found.to)
  if (!from || (b && !to)) return null
  const pm = (half) => (half ? `${/\d[ap]/i.test(found.text) ? '' : ' '}${/[ap]\.m/i.test(found.text) ? `${half}.m.` : /[AP]M/.test(found.text) ? `${half.toUpperCase()}M` : `${half}m`}` : '')
  const bare = (text) => text.replace(/ ?[ap]\.?m\.?$/i, '')
  if (!to) return `${bare(from.text)}${pm(from.half)}`
  return `${bare(from.text)}${from.half && from.half !== to.half ? pm(from.half) : a.half && from.half ? pm(from.half) : ''}${found.sep}${bare(to.text)}${pm(to.half)}`
}
const both = (way) => (/^(?:later|after)$/i.test(way) ? 1 : /^(?:earlier|sooner|before)$/i.test(way) ? -1 : 0)
function laterTime(words, page) {
  const { n, unit, half, way, way2 } = HOURS.exec(words)?.groups ?? {}
  if (!unit || !(way ?? way2)) return null
  const size = /^half|^a half/i.test(n) ? 0.5 : /quarter/i.test(n) ? 0.25 : /thirty/i.test(n) ? 30 : /fifteen/i.test(n) ? 15 : countOf(n)
  if (!size) return null
  const by = Math.round((/^h/i.test(unit) ? size * 60 : size) + (half ? 30 : 0)), found = meantOf(timesOn(page), 'time|hours')
  if (!found) return told({ say: 'It says no time yet. Say when it starts, like “at 7 pm”.' })
  if (found.several) return told({ ask: `It says ${[...new Set(found.several.map(({ text }) => text))].slice(0, 3).join(' and ')}. Which of them? Say the new time with it.` })
  const said = way ?? way2, sign = both(said) || (/^back$/i.test(said) && /(?:push|pushed|postpone|delay)/i.test(words) ? 1 : /^forward$/i.test(said) && /bring/i.test(words) ? -1 : 0)
  const to = (plus) => movedTime(found, by * plus), as = (text) => `change “${found.text}” to “${text}”`
  if (!sign) { const [early, late] = [to(-1), to(1)]; return early && late ? told({ ask: `Earlier or later? It says ${found.text}, so that is ${early} or ${late}.` }, [as(early), as(late)]) : null }
  const next = to(sign)
  if (!next) return told({ ask: `That goes past midnight. It says ${found.text}. Say the new time, and the day if that changes too.` })
  if (found.to && /^(?:it |the (?:party|show|event|class) )?(?:ends?|finish(?:es)?|closes?|is over) /i.test(words)) { const only = movedTime(found, by * sign, { start: false }); if (only) return { as: as(only) } }
  // ("it starts an hour later", of something that also says when it ends)
  if (found.to && /^(?:it |the (?:party|show|event|class) )?start/i.test(words)) { const only = movedTime(found, by * sign, { end: false }); if (only && only !== next) return told({ ask: `Does it still end at ${found.to}?` }, [as(only), as(next)]) }
  return { as: as(next) }
}

/** The day a page says, as a date: { at, found }, by its year, else by its weekday, else the next time that day comes round. */
function dateOn(found, now) {
  const day = readFacts(found.text, now)?.day, [, month, n] = /^(\p{L}+) (\d{1,2})$/u.exec(day?.bare ?? '') ?? [], m = MONTHS.indexOf(month)
  if (m < 0) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), year = Number(/\d{4}/.exec(found.year ?? day.year ?? '')?.[0]) || null
  const all = (year ? [year] : [now.getFullYear(), now.getFullYear() + 1]).map((y) => new Date(y, m, Number(n))).filter((at) => at.getMonth() === m)
  return all.find((at) => year || at >= today) ?? null
}
const dayText = (at, year) => `${MONTHS[at.getMonth()]} ${at.getDate()}${year ? `, ${at.getFullYear()}` : ''}`
const long = (at) => `${WEEKDAYS[at.getDay()]}, ${dayText(at)}`
function laterDay(words, page, now) {
  const [, any] = one(`(?:${SO})(?:on )?an? (${WEEKDAYS.join('|')})(?: (?:now|instead))?`).exec(words) ?? []
  if (any && daysOn(page).length) return { as: `its on ${any}` }
  if (/^(?:the )?same time (?:the )?(?:next|following) week$/i.test(words)) return laterDay('a week later', page, now)
  const [, bare] = one(`(?:${PUSH} )?(?:a (?:little|bit) )?(later|earlier|sooner)`).exec(words) ?? []
  // ("later" by itself is "not now")
  if (bare && !/^later$/i.test(words) && (daysOn(page).length || timesOn(page).length)) return told({ ask: `How much ${bare.toLowerCase()}? Say it, like “an hour ${bare.toLowerCase()}” or “a week ${bare.toLowerCase()}”.` })
  const { n, unit, next, way, way2 } = DAYS.exec(words)?.groups ?? {}
  const more = /^extend/i.test(words)
  if (!unit || (!way && !way2 && !next && !more && !/^(?:move|push|shift) (?:it|this|that) (?:by )?(?:an?|one|two|three|\d+) (?:days?|weeks?)$/i.test(words)) || (/^the$/i.test(n) && !next && !/^(?:after|before)$/i.test(way ?? ''))) return null
  const found = meantOf(daysOn(page), 'day|date'), size = /^the$/i.test(n) ? 1 : countOf(n)
  if (!size) return null
  if (!found) return told({ say: 'It says no date yet. Say it, like “Saturday, June 12”.' })
  if (found.several) return told({ ask: `It says ${[...new Set(found.several.map(({ text }) => text))].slice(0, 3).join(' and ')}. Which of them? Say the new date.` })
  if (found.only) return told({ ask: `It says ${found.text}, with no date. Which day is it now?` })
  const at = dateOn(found, now)
  if (!at) return told({ ask: `It says ${found.text}. What is the new date?` })
  if (/^(?:move|push|shift|had to move|have to move)(?: it| this| that)?(?: by)? /i.test(words) && !way && !way2 && !next) return told({ ask: `Earlier or later? It says ${line(found.text)}, so that is ${long(new Date(at.getFullYear(), at.getMonth(), at.getDate() - (/^w/i.test(unit) ? 7 : 1) * size))} or ${long(new Date(at.getFullYear(), at.getMonth(), at.getDate() + (/^w/i.test(unit) ? 7 : 1) * size))}.` })
  const said = way ?? way2 ?? (/previous/i.test(next ?? '') ? 'earlier' : 'later'), sign = both(said) || (/^back$/i.test(said) && /(?:push|postpone|delay)/i.test(words) ? 1 : /^forward$/i.test(said) && /bring/i.test(words) ? -1 : 0)
  const months = /^(?:month|year)/i.test(unit) ? size * (/^y/i.test(unit) ? 12 : 1) : 0, days = months ? 0 : size * (/^w/i.test(unit) ? 7 : 1)
  const move = (plus) => new Date(at.getFullYear(), at.getMonth(), at.getDate() + days * plus), to = (when) => `change the date to ${dayText(when, Boolean(found.year) || when.getFullYear() > now.getFullYear() + 1)}`
  if (months) {
    // the same number, or the same day of the week: nobody but them knows
    const plus = sign || 1, flat = new Date(at.getFullYear(), at.getMonth() + months * plus, 1), there = new Date(flat.getFullYear(), flat.getMonth() + 1, 0).getDate() >= at.getDate() ? new Date(flat.getFullYear(), flat.getMonth(), at.getDate()) : null
    const round = new Date(at.getFullYear(), at.getMonth(), at.getDate() + (/^y/i.test(unit) ? 364 : 28) * size * plus), all = [there, round].filter(Boolean).filter((one_, i, list) => list.findIndex((other) => +other === +one_) === i)
    return told({ ask: `It says ${line(found.text)}. ${there ? '' : `${MONTHS[flat.getMonth()]} has no ${at.getDate()}. `}${all.map(long).join(' or ')}?` }, all.map(to))
  }
  if (!sign) return told({ ask: `Earlier or later? It says ${line(found.text)}, so that is ${long(move(-1))} or ${long(move(1))}.` }, [to(move(-1)), to(move(1))])
  return { as: to(move(sign)) }
}
/** "It's at 130", "130 not 5": a time with nothing between its hours and its minutes, on a page that says one. */
function shortClock(words, page) {
  const [, lead = '', hour, minutes, half = '', rest = ''] = /^((?:it|that|this|its|it['’]s|(?:the )?time)?(?: ?(?:is|starts?|begins?|should be))? ?(?:at |from )?)([1-9]|1[0-2])([0-5]\d)( ?[ap]\.?m\.?)?((?:,? (?:and )?not| instead of) .{1,20})?$/iu.exec(words) ?? []
  const [time] = hour ? timesOn(page) : []
  if (!time || (!/at |from |start|begin|time/i.test(lead) && !half && !(rest && (/\d ?[ap]\.?m|:/i.test(rest) || wordAt(time.text, rest.replace(/^.*(?:not|of) /i, '')) >= 0)))) return null
  if (texts(page).some((o) => wordAt(wordsOf(o), `${hour}${minutes}`) >= 0)) return null
  return { as: `it starts at ${hour}:${minutes}${half}` }
}

// ---- how a word is spelled --------------------------------------------------------------------------------------------------
const letters = (word) => String(word).toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N} ]/gu, '')
/** How many letters are other, missing, too many or the wrong way round. */
export function apart(a, b) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 0; j <= b.length; j += 1) rows[0][j] = j
  for (let i = 1; i <= a.length; i += 1) for (let j = 1; j <= b.length; j += 1) {
    rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1)
  }
  return rows[a.length][b.length]
}
/** A word typed in small letters, as the words it takes the place of are written: "larch road" for "Larch Street" is "Larch Road". */
export function writtenLike(was, to) {
  const small = /^(?:a|an|and|at|by|for|in|of|on|or|the|to|with|de|la|del|di|da|du|van|von|der|den)$/iu, mixed = /\p{Lu}/u.test(to)
  const from = String(was).split(/\s+/).filter((word) => /\p{L}/u.test(word))
  if (!mixed && from.join('').length > 2 && !/\p{Ll}/u.test(from.join('')) && /\p{Lu}{2}/u.test(from.join(''))) return to.toUpperCase()
  if (!from.length || !from.every((word) => /^\P{L}*\p{Lu}/u.test(word) || small.test(word))) return to
  return to.replace(/(?<![\p{L}\p{N}'’])\p{Ll}[\p{L}'’]*/gu, (word, at) => (/\p{Lu}/u.test(word) || (at && small.test(word)) ? word : word[0].toUpperCase() + word.slice(1)))
}
const NAMEABLE = /^[\p{L}][\p{L}'’.-]*(?: [\p{L}][\p{L}'’.-]*){0,3}$/u
const CALENDAR = new RegExp(`^(?:${[...WEEKDAYS, ...MONTHS].join('|')})s?$`, 'iu')
/** The words of a page that are nearly these: the closest first, each once. exact: they are there already. */
function nearly(page, said) {
  const many = said.split(' ').length, want = letters(said), seen = new Map()
  for (const o of texts(page)) {
    const words = [...line(o.text).matchAll(/[\p{L}][\p{L}'’-]*/gu)].map(([word]) => word.replace(/['’]s$/u, ''))
    for (let i = 0; i + many <= words.length; i += 1) {
      const group = words.slice(i, i + many), text = group.join(' ')
      if (!group.every((word) => /^\p{Lu}/u.test(word) && !CALENDAR.test(word)) || !line(o.text).includes(text)) continue
      const by = apart(letters(text), want)
      if (by <= Math.max(1, Math.round(want.length * 0.34)) && letters(text)[0] && !seen.has(text)) seen.set(text, by)
    }
  }
  return [...seen].map(([text, by]) => ({ text, by })).sort((a, b) => a.by - b.by)
}
/** The name in "Her name is Gloria." on a page, as it is written there. */
const nameSaid = (page) => texts(page).map((o) => /(?<!\p{L})name(?:['’]s| is) (\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’-]*)*)/u.exec(line(o.text))?.[1]).find(Boolean) ?? null
const HOW_SPELLED = 'How is it spelled? Say “it is spelled …”, with the whole name.'
function spelled(typed_, page) {
  // ("moms name is glorya": hers, and no other word for "Mom")
  const [, owner, named] = /^(?:my |our |the )?(\p{L}{2,12}?)['’]?s (?:first |last )?name(?: is|['’]s|s| should be) (?:actually |really |spelled |spelt )*(\p{L}[\p{L}'’. -]{1,60})$/iu.exec(typed_) ?? [], whose_ = named && !/^(?:it|that|thi|hi|her|their|our|your)$/i.test(owner) ? letters(owner) : '', words_ = whose_ ? `her name is spelled ${named}` : typed_
  // ("g-l-o-r-i-a-h", and "Glorria with two r's")
  const words = words_.replace(/(?<![\p{L}\p{N}-])\p{L}(?:-\p{L}){2,}(?![\p{L}\p{N}-])/gu, (all) => all.replace(/-/g, '').toLowerCase()).replace(/^((?:it|its|it's|that's|her name is|his name is) (?:spelled )?[\p{L}'’-]{3,}) with (?:an?|one|two) ["'“]?\p{L}(?:['’]?s)?["'”]?$/iu, '$1')
  if (/^(?:her|his|their|my|our|the) (?:first |last )?name (?:has|needs|should have|is with) (?:an?|one|two|double) \p{L}(?:['’]?s)?$/iu.test(words)) return told({ ask: HOW_SPELLED })
  if (one('(?:you|u) (?:spelled|spelt|wrote|got|misspelled|mispelled) (?:her|his|their|my|our|the|your) names?(?: wrong| incorrectly)?|(?:her|his|their|my|our|the) names? (?:is|are|\'s)? ?(?:wrong|misspelled|mispelled|spelled wrong|spelt wrong|not right)|(?:it|that|its|it\'s|that\'s)(?: is)? (?:spelled|spelt) wrong|(?:wrong|bad) spelling|(?:there is|there\'s|theres) a (?:typo|spelling mistake)|typo').test(words)) return told({ ask: HOW_SPELLED })
  // ("Gloria with a y": which of its letters that is, only they know)
  const [, whose, letter] = /^(?:(?:it|that|its|it's|her name|his name|the name|[\p{L}'’-]+)(?:'s| is)? )?(?:(?:spelled|spelt) )?()with (?:an? |two )['"“]?(\p{L})s?['"”]?$/iu.exec(words) ?? []
  if (letter && whose !== undefined) return told({ ask: HOW_SPELLED })
  const { to: said, not } = /^(?:(?:(?:her|his|their|the|my|our|your) (?:first |last )?names?|it|that|this|its|it's|that's|[\p{L}'’-]+)(?:'s| is| are|s)? |should be |is )?(?:actually )?(?:spelled|spelt|written)(?: like(?: this)?| as)?:? ["“]?(?<to>[\p{L}'’. -]{2,40}?)["”]?(?:,? (?:and )?not ["“]?(?<not>[\p{L}'’. -]{2,40}?)["”]?)?$/iu.exec(words)?.groups ?? /^(?:her|his|their) (?:first |last )?name(?:'s| is|s) (?:actually |really )?(?<to>[\p{L}'’. -]{2,40})$/iu.exec(words)?.groups ?? {}
  // ("her name is gloria marsh", of a page that says "Her name is Gloria.")
  const [, full] = /^(?:her|his|their|the) (?:first |last |full |whole )?name(?:['’]?s| is| should be) (?:actually |really |spelled |spelt )*(\p{L}[\p{L}'’. -]{1,40})$/iu.exec(words) ?? [], had = full && !isRemark(full) && !colorIn(full) && !/^(?:with|wrong|right|like|in|not|the|a|an|too|missing|on|at)(?!\p{L})|(?<!\p{L})not(?!\p{L})/iu.test(full) ? nameSaid(page) : null
  if (had) return same(had) === same(full) ? told({ say: `It says ${q(had)} already.` }) : { as: `change “${had}” to “${writtenLike(had, full)}”` }
  if (full && !had && !/\p{Lu}/u.test(full) && full.includes(' ') && nearly(page, full.split(' ')[0])[0]?.by === 0 && !nearly(page, full).length) return { as: `her name is ${writtenLike('Aa', full)}` }
  // ("its norah", of a page that says Nora)
  const [, bare] = /^(?:it|its|it's|that's|thats) (?:is )?(\p{L}[\p{L}'’-]{2,30})$/iu.exec(words) ?? [], [its] = bare && !isRemark(bare) && !colorIn(bare) ? nearly(page, bare) : []
  if (its?.by === 1) return { as: `change “${its.text}” to “${writtenLike(its.text, bare)}”` }
  if (!said || !NAMEABLE.test(said) || isRemark(said) || /^(?:with|wrong|right|like|in|not|the|a|an)(?!\p{L})/iu.test(said)) return null
  const sure = /spel/i.test(words) || Boolean(whose_), near = nearly(page, said).filter(({ text }) => !whose_ || letters(text) !== whose_), here = near.find(({ by }) => by === 0)
  if (not && texts(page).some((o) => wordAt(line(o.text), not) >= 0)) return { as: `change “${not}” to “${writtenLike(near.find(({ text }) => same(text) === same(not))?.text ?? 'Aa', said)}”` }
  if (here && (letters(here.text) !== here.text.toLowerCase() || !/\p{Lu}/u.test(said) || here.text === said)) return told({ say: `It says ${q(here.text)} already.` })
  if (here) return { as: `change “${here.text}” to “${said}”` }
  if (!near.length) return sure ? told({ ask: `I see no name like ${q(writtenLike('Aa', said))} on it. Which word is it for? Say “change … to ${cut(writtenLike('Aa', said), 24)}”.` }) : null
  const closest = near.filter(({ by }) => by === near[0].by)
  if (closest.length > 1) return told({ ask: `Which one? It says ${closest.slice(0, 3).map(({ text }) => q(text)).join(' and ')}.` }, closest.slice(0, 2).map(({ text }) => `change “${text}” to “${writtenLike(text, said)}”`))
  return { as: `change “${near[0].text}” to “${writtenLike(near[0].text, said)}”` }
}

// ---- one thing, and not another ---------------------------------------------------------------------------------------------
const SO = "(?:(?:it|that|this|its|it['’]s|that['’]s|the (?:address|place|street|number|phone number|house number|name|title|date|time|price))(?: is| should be)? )?(?:at |on |in |for )?"
const TITLE = /^(?:(?:change|set|make) )?(?:the |our |my )?(?<thing>title|headline|heading) (?:(?:should|needs to|has to|must) (?:be|say|read) |to (?:say |be )?|say |reads? )(?<to>[^"“”]{3,100})$/iu
function titled(words) {
  const { to } = TITLE.exec(words)?.groups ?? {}
  return !to || /^\p{Ll}*\p{Lu}/u.test(to) || isRemark(to) || colorIn(to) || /^(?:the|something|another|a (?:different|new|bit)|in|on|at|\d+ ?(?:pt|px)?$)(?!\p{L})/iu.test(to) ? null : { as: `change the headline to “${to[0].toUpperCase()}${to.slice(1)}”` }
}
/** "Ends the 31st", "do 5:30": the day or the time by itself. */
const TEN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
function bareFact(said_, page, now) {
  // ("half past" is read elsewhere; "one thirty" is a time as well)
  const words = said_.replace(new RegExp(`(?<![\\p{L}])(${TEN.join('|')}) (fifteen|thirty|forty[- ]five)(?![\\p{L}])`, 'iu'), (_, hour, late) => `${TEN.indexOf(hour.toLowerCase()) + 1}:${{ f: '15', t: '30' }[late[0].toLowerCase()] && !/^forty/i.test(late) ? { f: '15', t: '30' }[late[0].toLowerCase()] : '45'}`)
  if (words !== said_ && timesOn(page).length) return { as: words }
  // ("the sale starts tomorrow", of a page that only says when it ends, and the other way round)
  const [, verb, when] = /^(?:the |our |it )?(?:sale |offer |show |it )?(starts?|begins?|opens?|ends?|closes?)(?: on)? (.{3,30})$/iu.exec(words) ?? [], fact = when ? readFacts(when, now) : null, days = fact?.day && !fact.time ? daysOn(page) : []
  if (days.length === 1) {
    const before = line(days[0].o.text).slice(0, wordAt(line(days[0].o.text), days[0].text)), ending = /(?:ends?|until|till|through|closes?|last day)[: ]*$/iu.test(before.trim()), starting = /(?:starts?|from|begins?|opens?)[: ]*$/iu.test(before.trim()), ends = /^(?:end|close)/i.test(verb)
    if (ending && !ends || starting && ends) { const add = `${verb[0].toUpperCase()}${verb.slice(1).toLowerCase().replace(/s?$/, 's')} ${dateOn({ text: when }, now) ? long(dateOn({ text: when }, now)) : when}`; return told({ ask: `It says ${q(days[0].o.text)}, and I left it. Shall I add ${q(add)}?` }, [`add ${q(add)}`]) }
  }
  // ("starting january 12", of a page that says "Tuesdays": every week still, from then on)
  const [, since] = /^(?:starting|starts?|from|beginning|begins)(?: on| from)? (.{3,30})$/iu.exec(words) ?? [], weekly = daysOn(page)
  if (since && readFacts(since, now)?.day && !readFacts(since, now).time && weekly.length === 1 && /days(?!\p{L})/iu.test(weekly[0].text)) {
    const add = `Starting ${dateOn({ text: since }, now) ? long(dateOn({ text: since }, now)) : since}`
    return told({ ask: `It says ${q(weekly[0].text)}. Shall I add ${q(add)}, or is it on that day alone?` }, [`add ${q(add)}`, `change ${q(weekly[0].text)} to ${q(add.slice(9))}`])
  }
  const [, fresh] = /^(?:do|go with|have it|make it)(?: on)? (.{4,40})$/iu.exec(words) ?? [], facts = fresh && !/later|earlier|before|after/i.test(fresh) ? readFacts(fresh, now) : null
  if (facts?.day && facts.time && daysOn(page).length) return { as: `its ${fresh}` }
  const [, day] = /^(?:it )?(?:ends?|closes?|until|till|runs? (?:to|until|till)|lasts? (?:to|until|till))(?: on)? (.{3,30})$/iu.exec(words) ?? [], [, time] = /^(?:do|go with|try|say|have it at|do it at) (\d{1,2}(?:[:.]\d{2})?(?: ?[ap]\.?m)?)$/iu.exec(words) ?? []
  if (day && daysOn(page).length && readFacts(day, now)?.day) return { as: `its ${day}` }
  const [, till] = /^extend (?:it |this )?(?:to|until|till) (.{3,30})$/iu.exec(words) ?? []
  if (till && daysOn(page).length && readFacts(till, now)?.day) return { as: `its ${till}` }
  // ("feb 30", which there is not)
  const [, m, n] = new RegExp(`^(?:${SO})?(?:on )?(${MONTHS.map((name) => `${name}|${name.slice(0, 3)}`).join('|')})\\.? (\\d{1,2})(?:st|nd|rd|th)?$`, 'iu').exec(words) ?? [], at = m ? MONTHS.findIndex((name) => name.slice(0, 3).toLowerCase() === m.slice(0, 3).toLowerCase()) : -1
  if (at >= 0 && Number(n) > new Date(2028, at + 1, 0).getDate() && daysOn(page).length) return told({ ask: `${MONTHS[at]} has no ${Number(n)}, so I left the date. Which day is it?` })
  // ("2 to 4", of a page that says "1 to 3 pm": afternoon still)
  const [, from, to, sharp = ''] = one(`(?:${SO})?(?:at |from )?(noon|\\d{1,2}(?::\\d{2})?) (?:to|until|till|-|–) (\\d{1,2}(?::\\d{2})?)( sharp| on the dot)?`).exec(words) ?? [], [was] = timesOn(page), late = was?.to && /([ap])\.?m\.?$/i.exec(was.text)?.[0]
  if (from && late && clockOf(was.to) && minutesOf(clockOf(to), 'p') > (from === 'noon' ? 720 : minutesOf(clockOf(from), 'p')) && Number.parseInt(to, 10) < 12 && !(/^a/i.test(late))) return { as: `change “${was.text}” to “${from.toLowerCase()}${was.sep ?? ' to '}${to}${/ [ap]\.?m/i.test(was.text) ? ' ' : ''}${late}${/^\s*(?:sharp|on the dot)(?!\p{L})/iu.test(String(was.o.text).slice(was.index + was.text.length)) ? '' : sharp.toLowerCase()}”` }
  return time && timesOn(page).length ? { as: `it starts at ${time}` } : null
}
/** Another place, of a page that says where it is, where no rule knows which line it is: instead of it, or a line of its own? */
/** "sign up at the desk", of a page that says "Call 555-0142": instead of it, or as well? */
function anotherWay(words, page) {
  const way = one('(?:sign up|sign in|register|book|rsvp|enroll?) (?:at|online|in person|by|with|here|there)(?!\\p{L})[\\p{L}’\' ]{0,40}').test(words) ? texts(page).filter((o) => /\d{3}[- .]\d{4}|@|(?<!\p{L})(?:rsvp|reply|call|text)(?!\p{L})/iu.test(line(o.text))) : []
  if (way.length === 1) { const as = `${words[0].toUpperCase()}${words.slice(1)}`; return told({ ask: `Instead of ${q(way[0].text)}, or a line of its own?` }, [`change ${q(line(way[0].text))} to ${q(as)}`, `add ${q(as)}`]) }
  return null
}
function elsewhere(words, page) {
  const [, place] = one(`(?:it|its|it['’]s|it is|it will be|we['’]?re|the party is|the show is|move it|have it|let['’]?s do it|do it)?(?: is)? ?(?:at|to) (?=\\p{L})(?!(?:noon|midnight|night|day|dawn|dusk|sunset|sunrise|lunch|dinner|brunch|breakfast|risk|once|all|least|last|\\p{L}+ (?:o|time|price|the))(?!\\p{L}))(?:the |our )?([\\p{L}\\p{N}'’& ]{3,40})`).exec(words) ? [null, words.replace(/^(?:.*? )?(?:at|to) (?:our (?=\S))?/iu, '')] : [], where = place && !isRemark(place) && !readFacts(place, new Date())?.time && !readFacts(place, new Date())?.day ? [lineOn(page, 'address')].filter(Boolean).map((o) => ({ o, text: String(o.text) })) : []
  if (where.length === 1 && texts(page).every((o) => wordAt(line(o.text), place) < 0) && !/\d/.test(place)) { const now_ = cut(line(where[0].text), 40), as = `${place[0].toUpperCase()}${place.slice(1)}`; return told({ ask: `Instead of ${q(now_)}, or a line of its own?` }, [`change ${q(line(where[0].text))} to ${q(as)}`, `add ${q(as)}`]) }
  return null
}
// ("winter coats 50% off not 40", "pottery for kids not beginners": what stands around the one word is on the line already)
const bareToken = (token) => token.toLowerCase().replace(/^&$/, 'and').replace(/[^\p{L}\p{N}]+/gu, '')
const tokensOf = (text) => line(text).split(/\s+/).filter(Boolean).map((text_) => ({ text: text_, is: bareToken(text_) }))
const CALENDAR_WORD = new RegExp(`^(?:${[...WEEKDAYS, ...MONTHS].flatMap((name) => [name, name.slice(0, 3)]).join('|')}|\\d.*)$`, 'iu')
/** "A not B" where A says more of the line than what is new: { as } or a question; null when A is only what takes B's place. */
function aroundIt(page, to, from) {
  const said = tokensOf(to), old = tokensOf(from).map(({ is }) => is), when = readFacts(to, new Date()), dated = Boolean(when?.day || when?.time)
  let twice = null
  for (const o of texts(page)) {
    const on = tokensOf(o.text)
    for (let i = 0; i + old.length <= on.length; i += 1) {
      if (!old.every((word, k) => on[i + k].is === word)) continue
      const j = i + old.length, like = (a, b) => a?.is && a.is === b?.is && !(dated && CALENDAR_WORD.test(a.text))
      let head = Math.min(said.length - 1, i), tail
      while (head > 0 && !said.slice(0, head).every((word, k) => like(word, on[i - head + k]))) head -= 1
      tail = Math.min(said.length - head - 1, on.length - j)
      while (tail > 0 && !said.slice(said.length - tail).every((word, k) => like(word, on[j + k]))) tail -= 1
      const left = said.slice(head, said.length - tail), was = on.slice(i, j).map(({ text }) => text).join(' ').replace(/[,;:.]$/, ''), now = left.map(({ text }) => text).join(' ').replace(/^(\p{L}+)s$/u, (all, name) => (/['’]s$/u.test(was) ? `${name}’s` : all))
      if (head + tail) {
        if (dated || left.some(({ text }) => CALENDAR.test(text))) return { as: `its ${now} not ${was}` }
        // (its sign stays: "30" for "25%" is "30%")
        const number = left.length === 1 && /^([^\p{L}\d]*)\d[\d.,:-]*([^\p{L}\d]*)$/u.exec(was), next = number && /^[^\p{L}\d]*(\d[\d.,:-]*?)[^\p{L}\d]*$/u.exec(now)?.[1]
        return { as: `change “${was}” to “${next ? `${number[1]}${next}${number[2]}` : (i && !/[.!?]$/.test(on[i - 1].text)) || !/^\p{Lu}/u.test(was) ? writtenLike(was, now) : writtenLike(was, now).replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())}”` }
      }
      // ("chess club not chess night", of a headline whose words stand on two lines: the one word that is other)
      const split = !String(o.text).includes(on.slice(i, j).map(({ text }) => text).join(' ')), same_ = said.findIndex(({ is }, k) => is !== old[k])
      if (!dated && split && same_ === old.length) return { as: `change “${on[j - 1].text}” to “${on[j - 1].text} ${writtenLike(on[j - 1].text, `x ${said.slice(same_).map(({ text }) => text).join(' ')}`).slice(2)}”` }
      if (!dated && split && same_ > 0 && same_ < old.length) return { as: `change “${on.slice(i + same_, j).map(({ text }) => text).join(' ')}” to “${writtenLike(on[i + same_].text, said.slice(same_).map(({ text }) => text).join(' '))}”` }
      const rest = [...on.slice(0, i), ...on.slice(j)].map(({ is }) => is)
      if (!dated && said.length > 1 && left.some(({ is }) => is.length > 3 && rest.includes(is))) twice = { whole: line(o.text), was, now }
    }
  }
  return twice ? told({ ask: `The whole line, or only ${q(twice.was)}?` }, [`change ${q(twice.whole)} to ${q(`${twice.now[0].toUpperCase()}${twice.now.slice(1)}`)}`, `change ${q(twice.was)} to ${q(twice.now)}`]) : null
}
const SHORT_STREET = { street: 'st', road: 'rd', avenue: 'ave', lane: 'ln', drive: 'dr', boulevard: 'blvd', court: 'ct' }
/** "Its on Larch St", of a page that says "418 Larch Street": that is there. And another street typed small is written as the page writes it. */
function sameStreet(words, page, alone) {
  const [, place] = one(`(?:${SO}|(?:now )?(?:at |on |in ))((?:the )?[\\p{L}\\p{N}][\\p{L}\\p{N}'’.& ]{2,50})`).exec(words) ?? [], street = (is) => SHORT_STREET[is] ?? is
  const said = place ? tokensOf(place).map(({ is }) => street(is)) : [], want = said[0] === 'the' ? said.slice(1) : said
  // ("at the library", of a page that says "Hollis Street Library")
  const lone = want.length === 1 && alone && /(?:^|\s)at (?:the|our) /i.test(words) ? lineOn(page, 'address') : null
  if (lone && tokensOf(lone.text).some(({ is }) => is === want[0] || is === want[0].replace(/^our/, ''))) return told({ say: `It says ${q(lone.text)} already.` })
  if (want.length < 2 || !want.some((is) => Object.values(SHORT_STREET).includes(is))) return null
  for (const o of alone ? texts(page) : []) {
    const on = tokensOf(o.text), at = on.findIndex((_, i) => want.every((is, k) => street(on[i + k]?.is) === is))
    if (at >= 0) return told({ say: `It says ${q(on.slice(at, at + want.length).map(({ text }) => text).join(' ').replace(/[,;:.]$/, ''))} already.` })
  }
  const here = /^(?:the )?\P{Lu}+$/u.test(place) && /(?:^|\s)(?:at|on|in) /i.test(words) && !/\d/.test(place) ? lineOn(page, 'address') : null
  return here ? { as: `its at ${writtenLike(line(here.text), place)}` } : null
}
/** "Morning not evening", of "An evening of piano": "An evening" is "A morning". The sentence with its "a" or "an", or null. */
function article(page, was, to) {
  const o = texts(page).find((one_) => wordAt(line(one_.text), was) > 1), [, an] = /(?<!\p{L})(an?) $/iu.exec(o ? line(o.text).slice(0, wordAt(line(o.text), was)) : '') ?? []
  if (!an || !/^\p{L}/u.test(to) || /^(?:an?|the) /i.test(to)) return null
  const next = /^[aeiou]/i.test(to) ? 'an' : 'a'
  return next === an.toLowerCase() || /^(?:hour|honest|uni|use|one|eu)/i.test(to) ? null : `change “${an} ${was}” to “${an[0]}${next.slice(1)} ${to}”`
}
/** "Change Nora to Norah everywhere". */
function everywhere(words, page) {
  const { a, b } = /^(?:change|replace|switch|swap) ["“]?(?<a>\p{L}[^"“”]{1,40}?)["”]? (?:to|with|for|by) ["“]?(?<b>\p{L}[^"“”]{1,40}?)["”]?$/iu.exec(words)?.groups ?? {}, whole = a && article(page, asOn(page, a), b)
  if (whole) return { as: whole }
  const { was, to } = /^(?:change|replace|switch|swap) (?:every |all (?:the )?)?["“]?(?<was>[^"“”]{2,40}?)["”]? (?:to|with|into|for|by) ["“]?(?<to>[^"“”]{1,40}?)["”]? (?:everywhere|throughout|every time|each time|on (?:all|both|every)(?: .{2,14})?|in (?:all|both|every)(?: .{2,14})?)$/iu.exec(words)?.groups ?? {}
  return was && texts(page).some((o) => wordAt(line(o.text), was) >= 0) ? { as: `change “${asOn(page, was)}” to “${writtenLike(asOn(page, was), to)}”` } : null
}
const SHORT_DAYS = { mon: 'Monday', tue: 'Tuesday', tues: 'Tuesday', wed: 'Wednesday', weds: 'Wednesday', thu: 'Thursday', thur: 'Thursday', thurs: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' }
/** "Every Saturday", of a page that says one day; "weds not tues". */
function everyDay(words, page) {
  const [, day, not] = one(`${SO}(${Object.keys(SHORT_DAYS).join('|')}),? (?:and )?not (?:on )?(${Object.keys(SHORT_DAYS).join('|')})`).exec(words) ?? []
  if (day) return { as: `its ${SHORT_DAYS[day.toLowerCase()]} not ${SHORT_DAYS[not.toLowerCase()]}` }
  const [, each] = one(`(?:${SO})(?:now )?(?:every|each) (${WEEKDAYS.join('|')})s?`).exec(words) ?? [], found = each ? daysOn(page) : []
  if (found.length !== 1) return null
  const name = `${each[0].toUpperCase()}${each.slice(1).toLowerCase()}`
  if (!/\d/.test(found[0].text)) return line(found[0].text).toLowerCase().includes(`${name.toLowerCase()}s`) ? told({ say: `It says ${q(found[0].text)} already.` }) : null
  return told({ ask: `It says ${q(found[0].text)}. Every ${name} instead of that one day?` }, [`change ${q(found[0].text)} to “Every ${name}”`])
}
/** Words as the page writes them. */
const asOn = (page, said) => texts(page).map((o) => { const at = wordAt(line(o.text), said); return at < 0 ? null : line(o.text).slice(at).slice(0, said.length) }).find(Boolean) ?? said
function notThis(words, page, alone) {
  const { was: old, be, say, no } = one("(?:the word )?[\"“']?(?<was>[\\p{L}\\p{N}'’-]+)[\"”']? (?:should be|should say|has to be|needs to be|must be) [\"“']?(?<be>[\\p{L}\\p{N}'’-]+)[\"”']?|(?:say|write|put) [\"“']?(?<say>[\\p{L}\\p{N}'’ -]{2,40}?)[\"”']?,? (?:and )?(?:not|instead of) [\"“']?(?<no>[\\p{L}\\p{N}'’ -]{2,40})[\"”']?").exec(words)?.groups ?? {}, off = old ?? no, right = be ?? say
  if (off && !/^(?:it|this|that|they|these|those|everything|all|title|headline|date|day|time|address|place|name|price|page|background|size|font|text|words|letters)$/iu.test(off) && !colorIn(right) && !isRemark(right) && !/^(?:bigger|larger|smaller|bold|italic|first|last|higher|lower|centered|gone|there|here|on|in|at)(?!\p{L})/iu.test(right)) {
    const at = texts(page).map((o) => wordAt(line(o.text), off)).findIndex((index) => index >= 0), as = at < 0 ? null : line(texts(page)[at].text).slice(wordAt(line(texts(page)[at].text), off)).slice(0, off.length)
    if (as) return { as: `change “${as}” to “${writtenLike(as, right)}”` }
  }
  const { to, from } = one(`${SO}(?<to>[^"“”]{1,60}?),? (?:and )?not (?:at |on |in |for )?(?<from>[^"“”]{1,60})`).exec(words)?.groups ?? {}
  const [, there] = one(`(?:it|its|it['’]s|that['’]s) (?:is )?(?:at )?(\\p{L}[\\p{L}\\p{N}'’ ]{4,50})`).exec(words) ?? []
  if (!to && alone && there?.includes(' ') && texts(page).some((o) => wordAt(line(o.text), there) >= 0)) return told({ say: `It says ${q(asOn(page, there))} already.` })
  if (!to || /(?<!\p{L})(?:is|are|do|does|did|why|should|must|can)$/iu.test(to) || (isRemark(to) && bareToken(to.split(' ')[0]) !== bareToken(from.split(' ')[0]))) return null
  const has = (said) => texts(page).filter((o) => wordAt(line(o.text), said) >= 0), was = has(from)
  // ("1 to 4 not 1 to 3", of "1 to 3 pm": afternoon still)
  const hours = /^\d{1,2}(?::\d{2})? ?(?:to|-|–) ?\d{1,2}(?::\d{2})?(?: sharp| on the dot)?$/i.test(to) && was.length === 1 ? bareFact(to, page, new Date()) : null
  if (hours) return hours
  // ("at 6 not 5", of a page that says "5pm" or "5:00 PM" in one piece)
  const hour = /^\d{1,2}(?::\d{2})?$/, [clock, ...more] = hour.test(to) && hour.test(from) && !was.length ? timesOn(page).filter((time) => !time.to && clockOf(time.from)?.hour === clockOf(from)?.hour && minutesOf(clockOf(time.from)) % 60 === minutesOf(clockOf(from)) % 60) : []
  if (clock && !more.length && timesOn(page).length === 1) return { as: `it starts at ${to}` }
  const around = aroundIt(page, to, from)
  if (around) return around
  const anew = was.length ? article(page, asOn(page, from), writtenLike(asOn(page, from), to)) : null
  if (anew) return { as: anew }
  if (was.length) {
    // ("she plays cello not piano": it is the cello that changes, not the whole clause)
    const [, bare] = /^(?:i|she|he|they|we|it) (?:is |are |will )?\p{L}+ (?:the |an? )?(\S.*)$/iu.exec(to) ?? []
    if (bare && !/\d/.test(to)) return { as: `change “${asOn(page, from)}” to “${writtenLike(asOn(page, from), bare)}”` }
    // (a name for a name wherever it stands, never the one inside an e-mail address; the rest say.mjs reads)
    const name = NAMEABLE.test(to) && nearly(page, from).find(({ by }) => by === 0)?.text, street = !name && /^\d+ \p{L}/u.test(from) && /^\d+ \p{L}/u.test(to) && !/\p{Lu}/u.test(to) && !readFacts(from)?.time && !readFacts(from)?.day ? line(was[0].text).slice(wordAt(line(was[0].text), from)).slice(0, from.length) : null
    return name && apart(letters(name), letters(to)) < 4 ? { as: `change “${name}” to “${writtenLike(name, to)}”` } : street ? { as: `change “${street}” to “${writtenLike(street, to)}”` } : null
  }
  const [now] = alone ? [has(to), has(to.replace(/(\d)(?:st|nd|rd|th)(?!\p{L})/giu, '$1'))].flat() : []
  return now ? told({ say: `It says ${q(asOn(page, has(to).length ? to : to.replace(/(\d)(?:st|nd|rd|th)(?!\p{L})/giu, '$1')))} already.` }) : null
}
const STREET = '\\d{1,5}[a-z]? (?:\\p{L}[\\p{L}\'’.-]*(?: |$)){1,4}'
/** "The house number is 481", "481 larch street", "418 not 481": the number of the street the page says. */
function doorNumber(words, page, alone) {
  const [, n = null] = one("(?:the |our |my )?(?:house |street |door |building )?number(?:['’]s| is| should be) (\\d{1,5}[a-z]?)").exec(words) ?? []
  const [, m = null, street = null] = one(`(?:${SO}|address is |our address is )(\\d{1,5}[a-z]?) (\\p{L}[\\p{L}'’.-]*(?: [\\p{L}\\p{N}][\\p{L}\\p{N}'’.-]*){1,4})`).exec(words) ?? [], number = n ?? m ?? /^(?:(?:the|our|my) )?(?:(?:new|right|correct) )?address(?: is|:)?(?: now)? (\d{1,5})/i.exec(words)?.[1]
  if (!number) return null
  const here = texts(page).flatMap((o) => [...line(o.text).matchAll(new RegExp(`(?<!\\p{L}|\\d)(\\d{1,5}[a-z]?) (\\p{Lu}[\\p{L}'’.-]*(?: \\p{Lu}[\\p{L}'’.-]*)+)`, 'gu'))].map(([all, is, name]) => ({ all, is, name })))
  const short = (name) => same(name).replace(/ street$/, ' st').replace(/ road$/, ' rd').replace(/ avenue$/, ' ave').replace(/ lane$/, ' ln').replace(/ drive$/, ' dr')
  // ("new address 22 oak lane": in the place of the one that is there)
  const [, fresh] = one("(?:(?:the|our|my) )?(?:(?:new|right|correct) )?address(?: is|:)?(?: now)? (\\d{1,5}[a-z]? \\p{L}[\\p{L}\\p{N}'’., -]{2,50})").exec(words) ?? []
  if (fresh && here.length === 1) return short(here[0].all) === short(fresh) ? told({ say: `It says ${q(here[0].all)} already.` }) : { as: `change “${here[0].all}” to “${writtenLike(here[0].all, fresh)}”` }
  // ("418 larch street apt 2")
  const longer = street ? here.find(({ is, name }) => is === number && same(street).startsWith(`${same(name)} `)) : null
  if (longer) return { as: `change “${longer.all}” to “${longer.all}, ${street.slice(longer.name.length).trim().replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())}”` }
  const fits = street ? here.filter(({ name }) => same(name) === same(street) || short(name) === short(street)) : here
  if (fits.length !== 1) return null
  // (what this page says already, another size of it may not: act.mjs looks at them all)
  if (fits[0].is === number && !alone) return null
  return fits[0].is === number ? told({ say: `It says ${q(fits[0].all)} already.` }) : { as: `change “${fits[0].all}” to “${number} ${fits[0].name}”` }
}

// ---- free ---------------------------------------------------------------------------------------------------------------------
const FREE = one("(?:(?:it|that|this|its|it['’]s|that['’]s|entry|entrance|admission|tickets?|everything|the (?:class|show|event|party|concert|price|entry|admission|tickets?))(?: is| are|['’]s)?(?: all)? |make (?:it|this|the (?:entry|class|show|tickets?)) |say (?:it['’]?s |that it['’]?s )?|(?:add|put|write) )?(?<what>free(?: (?:entry|entrance|admission|of charge|to (?:enter|get in|attend|come)|for (?:all|everyone|everybody)|event|class|show|tickets?))?|no (?:charge|cost|fee|entry fee)|(?:entry|entrance|admission) free|free,? no tickets? needed)(?: to (?:get in|enter|attend))?")
const SUM = /(?<![\p{L}\p{N}.,])(?:[$€£] ?\d[\d,]*(?:\.\d{1,2})?|\d[\d,]*(?:[.,]\d{1,2})? ?€|\d[\d,]*(?:\.\d{1,2})? (?:pounds|euros?|dollars|bucks)(?!\p{L}))/giu
const AROUND_SUM = /(?<!\p{L})(?:tickets?|entry|entrance|admission|price|cost|costs|fee|cover|only|just|at|the|door|on|in|advance|a|an|per|each|person|people|head|pp|for|adults?|car|family|class|lesson|session|seat|includes?|is|are|:)(?!\p{L})/giu
function free(words, page) {
  const { what } = FREE.exec(words)?.groups ?? {}
  if (!what) return null
  const says = /admission/i.test(words) ? 'Free admission' : /for (?:all|everyone|everybody)/i.test(what) ? `Free ${/for .*/i.exec(what)[0].toLowerCase()}` : 'Free entry', plain = !/entry|entrance|admission|charge|get in|enter|attend|tickets?|for (?:all|every)/i.test(words)
  const already = texts(page).map((o) => /(?<!\p{L})(?:free(?: \p{L}+)?|no charge)(?![\p{L}-])/iu.exec(line(o.text))?.[0]).find(Boolean)
  const all = sums(page)
  if (!all.length) return already ? told({ say: `It says ${q(already)} already.` }) : plain ? told({ ask: 'It says no price. Shall I add “Free entry”?' }, ['add “Free entry”']) : { as: `add “${says}”` }
  if (all.length > 1) return told({ ask: `It says ${all.slice(0, 3).map(({ text }) => text).join(' and ')}. Which of them is free? Say “change ${all[0].text} to free”.` })
  // the piece of its line that is the price and nothing else
  const [{ o, index, text }] = all, whole = String(o.text), left = Math.max(-1, ...[...whole.slice(0, index).matchAll(/[\n·|;,–—]/gu)].map((match) => match.index)), after = whole.slice(index + text.length).search(/[\n·|;,–—]|\.(?!\d)/u)
  const piece = whole.slice(left + 1, after < 0 ? whole.length : index + text.length + after).trim()
  if (/\p{L}/u.test(piece.replace(text, ' ').replace(AROUND_SUM, ' '))) return told({ ask: `It says ${q(piece)}. What should that say?` }, [`change “${cut(piece, 60)}” to “${says}”`])
  return { as: `change “${piece}” to “${plain && !/ticket|entry|entrance|admission|door/i.test(piece) ? 'Free' : says}”` }
}
const sums = (page) => texts(page).flatMap((o) => [...String(o.text).matchAll(SUM)].map((match) => ({ o, index: match.index, text: match[0] })))
const EACH = '(?: (?:now|each|a piece|a person|per person|a head|pp|per head|a ticket|at the door|a class|off))*'
/** "Tickets are 15", "$25 a person not 20", "30% off not 40", "coats 50% off": another number where the page has one of its kind, with the sign it had. */
function sum(words, page) {
  const [, coins] = one(`${SO}(\\d{1,4}) (?:dollars|bucks)${EACH}`).exec(words) ?? [], [had] = sums(page)
  if (coins && had && sums(page).length === 1 && /^\$/.test(had.text)) return had.text.replace(/[^\d.]/g, '') === coins ? told({ say: `It says ${q(had.text)} already.` }) : { as: `change “${had.text}” to “$${coins}”` }
  const { to, from } = one(`${SO}(?<to>[$€£]? ?\\d{1,4}(?:[.,]\\d{2})?%?)${EACH},? (?:and )?not (?:[$€£] ?)?(?<from>\\d{1,4}(?:[.,]\\d{2})?)%?${EACH}`).exec(words)?.groups ?? {}, digits = (said) => said.replace(/[^\d.,]/g, '')
  const put = (was, number) => ({ as: `change “${was}” to “${was.replace(/\d[\d.,]*/, number)}”` }), money = sums(page), shares = texts(page).flatMap((o) => [...line(o.text).matchAll(/(?<!\d)\d{1,3} ?%/g)].map(([text]) => ({ o, text })))
  // ("20 each not 20 a person" is about the words beside it)
  if (to && digits(to) === from) return null
  if (to) { const hits = [...new Set([...money, ...shares].map(({ text }) => text).filter((text) => digits(text) === from))]; return hits.length === 1 ? put(hits[0], digits(to)) : null }
  const { price } = one(`(?:(?:change|make|set|put) )?(?:the )?(?:tickets?|entry|entrance|admission|price|cost|fee|ticket price)(?:['’]?s| is| are| cost|:| to| should be| now)* (?<price>[$€£]? ?\\d{1,4}(?:[.,]\\d{2})?)(?: (?:dollars|bucks|euros?|pounds))?${EACH}`).exec(words)?.groups ?? {}
  if (price) { const all = [...new Set(money.map(({ text }) => text))]; return all.length === 1 ? put(all[0], digits(price)) : all.length ? told({ ask: `It says ${all.slice(0, 3).join(' and ')}. Which of them is ${price} now?` }) : told({ ask: `It says no price. Is that ${/^\d/.test(price) ? `$${price}` : price}?` }, [`add “Tickets ${/^\d/.test(price) ? `$${price}` : price}”`]) }
  const { what, share } = /^(?:the )?(?<what>\p{L}[\p{L} ]{1,30}?)(?: (?:is|are|now|at))* (?<share>\d{1,2}) ?%(?: off)?$/iu.exec(words)?.groups ?? {}, its = what ? shares.filter(({ o }) => wordAt(line(o.text), what) >= 0) : []
  if (its.length === 1) return digits(its[0].text) === share ? told({ say: `It says ${its[0].text} already.` }) : put(its[0].text, share)
  const [, only] = new RegExp(`^(?:${SO}|make it |now )(?:now )?(\\d{1,2}) ?%(?: off)?$`, 'iu').exec(words) ?? [], said = [...new Set(shares.map(({ text }) => text))]
  if (only && said.length > 1) return told({ ask: `It says ${said.slice(0, 3).join(' and ')}. Which of them is ${only}% now?` }, shares.slice(0, 2).map(({ text }) => `change “${text}” to “${only}%”`))
  if (only && said.length === 1 && digits(said[0]) !== only) return put(said[0], only)
  const [, bare] = one('(?:make it |its |it is |change it to )(\\d{1,3})').exec(words) ?? []
  if (bare && money.length && money.every(({ text }) => digits(text) === bare)) return told({ say: `It says ${q(money[0].text)} already.` })
  return bare && money.length && !(Number(bare) < 13 && timesOn(page).length) ? told({ ask: `Is ${bare} the price? It says ${money[0].text}.` }, [`change “${money[0].text}” to “${money[0].text.replace(/\d[\d.,]*/, bare)}”`]) : null
}

// ---- the order of the lines -------------------------------------------------------------------------------------------------
const THING = "(?:the |our |my |his |her |their )?[\\p{L}\\p{N}'’&$ ]{2,40}?"
const FIRST = one(`(?:(?:put|move|place|have|show|say|list|bring|get) )?(?<thing>${THING}) (?:should (?:be|go|come) |to be |goes |go |comes |come )?(?:to |at |on |in )?(?:the )?(?:very )?(?<end>first|top|start|beginning|last|bottom|end)(?: of (?:the |this |our )?(?:page|list|flyer|poster|invitation|card|design))?`)
const BY = one(`(?:(?:put|move|place|have|show|say|list) )?(?<thing>${THING}) (?:should (?:be|go|come) |goes |go |comes |come )?(?<side>before|above|over|after|below|under|underneath|beneath) (?<than>${THING})`)
const SWAP = one(`(?:swap|switch|flip|swop|exchange)(?: (?:around|round))? (?<thing>${THING}) (?:and|with|for) (?<than>${THING})(?: (?:around|round|over))?`)
/** The line of a page that says this, or null: one note of words and no more. */
function lineOn(page, said) {
  const thing = `the ${String(said).trim().replace(/^(?:the|our|my|his|her|their) /iu, '')}`, piece = PIECE.find(([, names]) => names.test(thing.slice(4)))?.[0]
  const own = piece ? pieceOn(page, piece) : [], meant = piece === 'day' ? meantOf(own, 'day|date') : piece === 'time' ? meantOf(own, 'time|hours') : own.length === 1 ? own[0] : null
  if (meant?.o) return meant.o
  if (piece && own.length) return null
  const [clock] = /^\d{1,2}(?:[:.]\d{2})? ?[ap]\.?m\.?$/i.test(thing.slice(4)) ? timesOn(page).filter(({ text }) => same(text).replace(/ /g, '') === same(thing.slice(4)).replace(/ /g, '')) : []
  if (clock) return clock.o
  const found = thingsSaid(page, thing)
  if (found.length === 1) return kindOf(found[0]) === 'words' ? found[0] : null
  const bare = said.replace(/^(?:the|our|my|his|her|their) /iu, ''), all = texts(page)
  if (/^(?:first|last|top|bottom)(?: line)?$/i.test(bare)) { const down = [...all].sort((a, b) => (a.y ?? a.yPos) - (b.y ?? b.yPos)); return down.at(/^(?:first|top)/i.test(bare) ? 0 : -1) }
  // ("the birthday line", and "Nora" where one line says it large and another is her e-mail address)
  if (PART.test(bare)) return lineOn(page, bare.replace(PART, ''))
  const hits = all.filter((o) => wordAt(line(o.text), bare) >= 0).sort((a, b) => Number(b.fontSize) - Number(a.fontSize))
  return hits.length === 1 || (hits.length > 1 && Number(hits[0].fontSize) > Number(hits[1].fontSize) * 1.6) ? hits[0] : null
}
const PIECE = [['day', /^(?:date|day)$/i], ['time', /^(?:time|start(?:ing)? time|hours?)$/i], ['place', /^(?:address|place|location|venue)$/i], ['phone', /^(?:phone(?: number)?|number|telephone(?: number)?|tel)$/i], ['email', /^e-?mail(?: address)?$/i], ['website', /^(?:website|web address|site|url)$/i]]
function order(words, page) {
  // ("put rsvp by jan 15 under the date": where it goes is not printed)
  const [, reply, side, beside] = /^(?:put|add|write|place) ((?:rsvp|reply|call|text|e-?mail|ask for)(?!\p{L})[^"“”]{2,70}) (under|below|beneath|underneath|above|over) ((?:the|our|my) [^"“”]{2,40})$/iu.exec(words) ?? []
  if (reply && lineOn(page, beside)) return { as: `add “${`${reply[0].toUpperCase()}${reply.slice(1)}`.replace(/^rsvp(?!\p{L})/iu, 'RSVP')}” ${/^(?:above|over)$/i.test(side) ? 'above' : 'under'} the ${beside.replace(/^(?:the|our|my) /iu, '')}` }
  const by = BY.exec(words)?.groups, swap = SWAP.exec(words)?.groups, end = FIRST.exec(words)?.groups, { thing, than } = by ?? swap ?? end ?? {}
  if (!thing) return null
  const o = lineOn(page, thing), other = than ? lineOn(page, than) : null
  if (!o && !than && /^(?:put|move|place|bring) .* first$/i.test(words) && !/(?:page|side|one|it|this|that)$/i.test(thing) && !thingsSaid(page, `the ${thing.replace(/^the /i, '')}`).length) return told({ ask: `Which line is ${q(thing.replace(/^(?:the|our|my) /i, ''))}? Say some of its words, like “put ${cut(wordsOf(texts(page).at(-1)), 20)} first”.` })
  if (!o || (than && !other)) return null
  if (than && o === other) return told({ say: `Those are one line: ${q(o.text)}. Say it as you want to read it, like “change … to …”.` })
  if (end && /^(?:top|bottom|start|beginning|end)$/i.test(end.end) && !/^(?:put|move|place|have|show|bring|get) /i.test(words) && !/(?:should|goes?|comes?) /i.test(words) && !/ (?:at|to) /i.test(words)) return null
  const place = end ? (/^(?:first|top|start|beginning)$/i.test(end.end) ? { first: true } : { last: true }) : swap ? { swap: other.id } : /^(?:before|above|over)$/i.test(by.side) ? { above: other.id } : { below: other.id }
  // ("at the bottom" is a spot of the page too: there it goes when no order of the lines has room for it, and the reply says what it touches)
  const spot = end && /^(?:top|bottom)$/i.test(end.end) ? { spot: [null, place.first ? 0 : 1] } : null
  return { does: { id: 'move', input: { place, ...spot }, ids: [o.id] } }
}

// ---- larger, smaller, gone --------------------------------------------------------------------------------------------------
const SIZE = '(?<size>(?:(?:a (?:little|bit|lot|tad)|much|way|slightly|even) )?(?:bigger|larger|smaller))'
const SHORT_SIZE = [one(`(?:make )?${SIZE} (?:(?:letters|words|text|font|type) (?:for|on|in) )?(?<thing>${THING})`), one(`(?:make |have |get )?(?<thing>${THING}) (?:to be |be |should be |needs? to be |has to be |must be |written |printed )?${SIZE}`)]
function sized(words, page) {
  const { size, thing } = SHORT_SIZE.map((how) => how.exec(words)?.groups).find(Boolean) ?? {}, [, up, more] = one(`(enlarge|shrink|increase|decrease|reduce) (?:the size of |the font of )?(${THING})(?: size)?`).exec(words) ?? [], said = thing ?? more
  if (!said || /^(?:it|this|that|them|these|those|everything|(?:all )?(?:the )?(?:words|text|letters)|the (?:page|design|flyer|poster|invitation|card))$/iu.test(said)) return null
  const pair = said.split(/ and /i), notes = pair.length === 2 ? pair.map((one_) => lineOn(page, one_)) : []
  if (notes.length && notes.every(Boolean) && notes[0] !== notes[1]) return { does: { id: 'textSize', input: { by: /small/i.test(size ?? '') || /^(?:shrink|de|re)/i.test(up ?? '') ? 'smaller' : 'bigger', much: 'some' }, ids: notes.map((one_) => one_.id) } }
  const o = lineOn(page, said), bare = said.replace(/^(?:the|our|my|his|her|their) /iu, '')
  // (the rows know "the date"; a line by its words is named here)
  if (o && !(thingsSaid(page, `the ${bare}`).length === 1 && thingsSaid(page, `the ${bare}`)[0] === o)) return { does: { id: 'textSize', input: { by: /small/i.test(size ?? '') || /^(?:shrink|de|re)/i.test(up ?? '') ? 'smaller' : 'bigger', much: 'some' }, ids: [o.id] } }
  return o ? { as: `make the ${bare} ${size ?? (/^(?:enlarge|increase)$/i.test(up) ? 'bigger' : 'smaller')}` } : null
}
const OUT = one("(?:(?:remove|delete|erase|take (?:out|off|down|away)|get rid of|drop|cut|lose|leave (?:out|off)|hide|skip|omit) (?<thing>.{2,60}?)|(?:no|without|minus) (?<none>.{2,30}?)|(?:don['’]?t|do not|no need to) (?:show|say|print|mention|put|include|need|want) (?<not>.{2,60}?)|(?:(?:i|we) )?(?:don['’]?t|do not) (?:need|want) (?<need>.{2,60}?)|take (?<take>.{2,60}?) (?:out|off|away))(?: (?:on it|on there|from it|off it|from the \\p{L}+|at all|anymore|any more))?")
const PART = / (?:part|bit|line|sentence|thing|text|words)$/iu
const loose = (text) => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
function gone(words, page) {
  const groups = OUT.exec(words)?.groups
  if (!groups) return null
  const said = (groups.thing ?? groups.none ?? groups.not ?? groups.need ?? groups.take).replace(/^(?:the|our|my|that|any|a|an) /iu, '').replace(/^(?:line|part|bit) (?:about|with|that says) /iu, ''), bare = said.replace(PART, '').replace(/^["“]|["”]$/gu, '')
  const [piece] = PIECE.find(([, names]) => names.test(bare)) ?? []
  if (piece) {
    if (groups.none && !/phone|e-?mail|address|website|site|date|time|number/i.test(bare)) return null
    const found = pieceOn(page, piece)
    if (!found.length && !thingsSaid(page, `the ${bare}`).length) return told({ say: `There is no ${bare.toLowerCase()} on it.` })
    return groups.thing || groups.take ? null : { as: `take out the ${bare.toLowerCase()}` }
  }
  if (/^(?:price|cost)$/i.test(bare)) return texts(page).some((o) => /[$€£] ?\d/.test(wordsOf(o))) ? (groups.thing ? null : { as: 'take out the price' }) : told({ say: `There is no ${bare.toLowerCase()} on it.` })
  if (/^(?:first|last|top|bottom) line$/i.test(said) && lineOn(page, said)) return { does: { id: 'remove', input: {}, ids: [lineOn(page, said).id], named: true } }
  if (groups.none && /^(?:drawings?|pictures?|photos?|illustrations?)$/i.test(bare) && thingsSaid(page, `the ${bare}`).length === 1) return { as: `take out the ${bare.toLowerCase()}` }
  if (groups.none) return null // ("no kids" is something to print, or not: nobody knows)
  // the sentence of a line that says it, when the line says more
  const want = loose(bare), hits = want.length < 3 ? [] : texts(page).flatMap((o) => pieces(String(o.text)).filter((one_) => ` ${loose(one_)} `.includes(` ${want} `)).map((text) => ({ o, text })))
  const several = said.split(/,? and (?:the )?|, (?:the )?/iu).filter(Boolean), lines = several.length > 1 && several.length < 4 && !hits.length ? several.map((one_) => lineOn(page, one_)) : []
  if (lines.length && lines.every((o, i) => o && !/^(?:dish|price|about) \d+$/i.test(o.partName ?? '') && lines.indexOf(o) === i && pieces(String(o.text)).length === 1 && !(daysOn(page).some((d) => d.o === o) && timesOn(page).some((t) => t.o === o)))) return { does: { id: 'remove', input: {}, ids: lines.map((o) => o.id), named: true } }
  if (hits.length !== 1 || /^(?:dish|price|about) \d+$/i.test(hits[0].o.partName ?? '')) return null
  const [{ o, text }] = hits
  if (loose(text) === loose(o.text)) return want === loose(o.text) || PART.test(said) ? { does: { id: 'remove', input: {}, ids: [o.id], named: true } } : null
  // (a word of a sentence is not the sentence: "take out Gloria". And "her name is" is not her name)
  return PART.test(said) || loose(text) === want || loose(text).startsWith(want) && /^(?: (?:please|thanks|thank you|now|only|today|here|ok|allowed|welcome|needed))*$/.test(loose(text).slice(want.length)) ? { does: { id: 'remove', input: { words: text }, ids: [o.id] } } : null
}
const pieces = (text) => text.split(/(?<=[.!?])\s+|\n/u).map((one_) => one_.trim()).filter(Boolean)

// ---- colors -----------------------------------------------------------------------------------------------------------------
const colorIn = (said) => { const { asked } = colorsAsked(said); return asked.length === 1 && !said.toLowerCase().replace(asked[0].said.toLowerCase(), '').replace(/\b(?:dark|light|bright|pale|deep|soft|hot|a|an|in|all|the|colou?r|colou?red|shade|of|one)\b|\s/g, '') ? asked[0] : null }
const PLAIN_COLOR = one('(?:(?:change |make |set |have |turn |switch )?(?:the |its )?colou?rs? (?:should be |to be |be |to |into |is )?|(?:what|how) about |try |in |do it in |go (?:with )?|make it |turn it |change it to |change to |more |(?:it )?should be |be )?(?:it )?(?<color>(?:an? )?(?:(?:dark|light|bright|pale|deep|soft|hot) )?\\p{L}+)(?: (?:one|version))?')
const ALL = one('(?:make |turn |change |paint |have |i want )?(?:everything|all of it|it all|the whole (?:thing|page|design|flyer|poster|invitation|card))(?: (?:to|into|in|be))? (?<color>.{3,30}?)(?:,? (?:and )?(?:the )?(?:drawing|picture|\\p{L}+) (?:too|as well|also))?|(?:make |turn |change )?(?:it|the page) (?:to |into )?(?<color2>.{3,30}?),? (?:and |with )?(?:the )?(?:drawing|picture|illustration) (?:too|as well|also)|(?:make |turn |change )?(?:it|the page) and the (?:drawing|picture) (?:to |into )?(?<color3>.{3,30})')
function colored(words, page, { selected, last }) {
  const { color, color2, color3 } = ALL.exec(words)?.groups ?? {}, every = color ?? color2 ?? color3, one_ = every && colorIn(every)
  if (one_) return { does: { id: 'colors', input: { colors: [one_.hex], said: every.trim().toLowerCase(), all: true }, ids: [page.id] } }
  const [, line_, ink] = one(`(?:make |put |write |print )?(${THING}) in (.{3,20})`).exec(words) ?? [], on = ink && colorIn(ink) ? lineOn(page, line_) : null
  if (on) return { as: `make the ${line_.replace(/^(?:the|our|my) /iu, '')} ${ink.replace(/^an? /iu, '')}` }
  const plain = PLAIN_COLOR.exec(words)?.groups.color, its = plain && colorIn(plain)
  if (!its || (selected && selected.kind !== 'page')) return null
  const said = plain.replace(/^an? /i, '').toLowerCase(), notes = page.parts.filter((o) => last?.includes(o.id))
  // ("make it pink" right after the headline was made bigger: that line, or the page?)
  if (/(?:^| )it(?: |$)/i.test(words) && !selected && notes.length === 1 && last.length === 1 && kindOf(notes[0]) === 'words') return told({ ask: `The page, or ${q(cut(wordsOf(notes[0]), 28))}?` }, [`make the page ${said}`, `make “${cut(wordsOf(notes[0]), 28)}” ${said}`])
  return { does: { id: 'colors', input: { colors: [its.hex], said }, ids: [page.id] } }
}

// ---- what they think of it --------------------------------------------------------------------------------------------------
// ("put moms name on it": the word "name" is not what is to be printed)
const GIVE = one("(?:add|put|write|include|show) (?:in )?(?:the |my |our |his |her |their |your )?(?:\\p{L}+['’]?s )?(?<give>name|phone number|phone|number|address|e-?mail(?: address)?|date|day|time|price|website|location|place)(?: (?:on|to|in|onto) (?:it|this|that|there|here|the (?:\\p{L}+)))?(?: too| as well| also)?")
const FACTS = '(?<what>date|day|time|address|place|location|(?:first |last )?name|title|headline|price|phone number|number|email|website)'
const WRONG = [one(`(?:the |her |his |their |our |my )?${FACTS}(?:['’]?s| is| are| looks?)? (?:wrong|not right|incorrect|off|not correct)|(?:the |her |his |their |our |my )?(?<what2>date|time|address|name|title|headline|phone number|number|email|website) has (?:a|an) (?:typo|mistake|error)`), one(`(?:that|thats|that['’]s|its|it['’]s|this)(?: is|['’]s)? (?:the )?(?:wrong|not the right|not our|not my) ${FACTS}`), one(`(?:wrong|incorrect) ${FACTS}`)]
const ASKS = { date: 'What is the right date?', day: 'What is the right date?', time: 'What is the right time?', address: 'What is the right address?', place: 'Where is it?', location: 'Where is it?', price: 'What is the right price? Say it with what it is for, like “tickets are $12”.', title: 'What should the title say? Say “the title should say …”.', headline: 'What should the headline say? Say “the headline should say …”.', name: HOW_SPELLED }
const PLEASED = one("(?:(?:i |we )?(?:really )?(?:love|like) (?:it|this|that)(?: a lot| so much)?|(?:it |this |that )?looks? (?:good|great|nice|lovely|amazing|perfect|awesome)(?: to me)?|(?:its |it's |that's |thats |this is )?(?:perfect|great|good|nice|lovely|beautiful|awesome|amazing|wonderful|cool|fine|ok|okay|super)(?: now| job| work)?|thanks?(?: you)?(?: so much| a lot)?|thx|ty|well done|good job|nice job|wow|yay|that works|works for me|all good|done)[ !.]*")
const NOT_PLEASED = one("(?:(?:i |we )?(?:don['’]?t|do not|didn['’]?t) (?:really )?(?:like|love) (?:it|this|that)(?: at all| much)?|(?:i |we )?hate (?:it|this|that)|(?:its |it's |that's |thats |this is |it is |that is )?(?:ugly|boring|bad|awful|terrible|horrible|meh|not (?:good|great|nice|it)|not what i (?:want|wanted|meant|asked for))|(?:this|it) (?:sucks|is bad))")
const JUST_WRONG = one("(?:(?:its|it's|it is|that's|thats|that is|this is|something is|somethings|something's) )?(?:wrong|not right|incorrect|not correct|off)")
const LEAVE = one("(?:no,? )?(?:never ?mind|nvm|forget it|forget about it|leave it(?: (?:as it is|like that|alone))?|it['’]?s (?:fine|ok|okay|good)(?: (?:as it is|like that|now))?|its (?:fine|ok|okay|good)|don['’]?t change (?:it|anything))")
const UNSURE = one("(?:idk|i don['’]?t know|not sure(?: yet)?|dunno|let me think|wait|hold on)")
const OTHER_ONE = one("(?:no,? )?(?:not (?:that|this)(?: one)?,? )?(?:(?:i mean(?:t)? )?the other(?: one)?|not (?:that|this) one|(?:i mean(?:t)? )?that one)")
const COLOR_GONE = one("(?:i |we )?(?:don['’]?t|do not) (?:really )?(?:like|love|want) (?:the |that |this )?(?<color>[\\p{L} ]{3,20}?)(?: colou?r)?|(?:less|no|not so) (?<color2>[\\p{L}]{3,12})")
function thought(whole, words, page) {
  const { what: said, what2 } = WRONG.map((how) => how.exec(words)?.groups).find(Boolean) ?? {}, what = (said ?? what2)?.replace(/^(?:first|last) /i, '')
  if (what) return told({ ask: ASKS[what.toLowerCase()] ?? `What is the right ${what.toLowerCase()}?` })
  const { what: which } = one(`(?:change|fix|correct|update|edit) (?:the |her |his |their |our |my )?${FACTS}`).exec(words)?.groups ?? {}, thing = which?.toLowerCase()
  if (thing) return told({ ask: /^name$/.test(thing) ? 'What should the name be?' : /^(?:title|headline|price)$/.test(thing) ? ASKS[thing].replace('is the right price', 'should the price be') : `What should the ${thing} be?` })
  const { give } = GIVE.exec(words)?.groups ?? {}, given = give && !/^name$/i.test(give) ? lineOn(page, give) : null
  if (give) return told(given ? { ask: `It says ${q(given.text)}. Is there another ${give.toLowerCase()}? Say it, like “add …”.` } : { ask: `What is the ${give.toLowerCase()}? Say it, like “add …”.` })
  if (LEAVE.test(whole) || LEAVE.test(words)) return told({ say: 'All right. Nothing changed.' })
  if (/^(?:start (?:over|again)|(?:delete|remove|clear) (?:everything|it all|all of it))$/i.test(words)) return told({ ask: 'Other designs, or none at all? Say “another look” for new ones, or “delete the page”.' })
  if (OTHER_ONE.test(words)) return told({ ask: 'Which one do you mean? Say some of its words, or press it.' })
  if (UNSURE.test(whole)) return told({ say: 'No hurry. Nothing changed.' })
  if (PLEASED.test(whole) || PLEASED.test(words)) return told({ say: 'Good. Say “download it” or “send me a link” when you want to hand it out.' })
  if (NOT_PLEASED.test(words)) return told({ ask: 'What would you change: the words, the colors or the drawing? “Another look” makes new ones.' })
  if (JUST_WRONG.test(words)) return told({ ask: 'What is wrong? Say how it should be, like “it’s at 6 pm”.' })
  if (one("(?:change|switch|fix) (?:the |its )?colou?r|(?:the )?colou?rs?(?:['’]s| is| are) (?:wrong|off|not right|bad|ugly)|(?:the )?wrong colou?rs?").test(words)) return told({ ask: 'Which color would you like instead? Say it, or “try other colors”.' })
  const { color, color2 } = COLOR_GONE.exec(words)?.groups ?? {}
  if ((color || color2) && colorIn(color ?? color2)) return told({ ask: 'Which color would you like instead? Say it, or “try other colors”.' })
  const [, read] = one("(?:i |we |you |people )?(?:can['’]?t|cannot|can not|can hardly|can barely) (?:really )?(?:read|see) (?<read>.{2,40}?)(?: (?:well|very well|at all))?").exec(words) ?? [], o = read && lineOn(page, read)
  if (o) { const bare = read.replace(/^(?:the|our|my) /iu, ''); return told({ ask: `Bigger, or in a stronger color?` }, [`make the ${bare} bigger`, `make the ${bare} ${lightOf(colorsOf(page).paper) > 0.5 ? 'darker' : 'lighter'}`]) }
  return null
}

const SHORT_LINE = one("no (?!the |that|this|not |i |you |one|drawing|picture|photo|wait|thanks|thank|problem|idea|need|worries|way|not|its|it|more|changes?|date|time|address|phone|colou?rs?|title|background|text|words)[\\p{L} ]{3,30}|(?:bring|wear) (?!it|this|that|them|the (?:date|time|title|address|price|name|drawing))[\\p{L}'’ ]{3,40}|[\\p{L}'’ ]{3,30} (?:welcome|needed|required|included|not included|only)|(?:kids|children|under \\d+s?|students|seniors|members) (?:are |get in |go )?free|(?:its |it['’]s |it is )?(?:sold out|cancell?ed|postponed)")
/** What a sentence corrects on a page, read the way people type it. Null when it is none of these. */
export function heard(text, { page = null, pages = [], now = new Date(), selected = null, last = [] } = {}) {
  if (!page || !texts(page).length || (selected && !selected.page)) return null
  const whole = cleanRequest(typed(text)) || String(text ?? '').trim(), words = bareOf(text), wish = words.replace(WISH, '').trim() || words
  if (!whole || whole.length > 160) return null
  if (/^(?:change|turn|switch|make) (?:it|that|this) back(?: (?:how|to how|the way|to the way|to what) it was(?: before)?)?$/i.test(words)) return { as: 'undo' }
  const own = !selected || selected.kind === 'page', alone = setOf(pages, page).length < 2
  for (const said of [...new Set([words, wish])]) {
    const found = laterTime(said, page) ?? laterDay(said, page, now) ?? everyDay(said, page) ?? shortClock(said, page) ?? everywhere(said, page) ?? spelled(said, page) ?? sameStreet(said, page, alone) ?? doorNumber(said, page, alone) ?? free(said, page) ?? sum(said, page) ?? titled(said) ?? bareFact(said, page, now)
      ?? (own ? order(said, page) ?? sized(said, page) ?? gone(said, page) ?? anotherWay(said, page) : null) ?? colored(said, page, { selected, last }) ?? notThis(said, page, alone) ?? (own ? thought(whole, said, page) : null)
    const [, same_, to] = /^change “([^”]+)” to “([^”]+)”$/u.exec(found?.as ?? '') ?? []
    const whole_ = same_ && to && article(page, same_, to)
    if (whole_) return { ...found, as: whole_ }
    if (same_ && same_ === to) return told({ say: `It says ${q(to)} already.` })
    if (found) return found
  }
  // the same sentence without what stood around it
  const not = / not /i.test(words) && !new RegExp(`^${SO}`, 'iu').exec(words)?.[0] ? `it's ${words}` : null
  // ("text Sam instead" is said without a number, and is no line to add)
  // ("no flower", of a drawing of one, is about the drawing)
  const drawn = (said) => page.parts.some((o) => o.svgContent && said.split(' ').some((word) => word.length > 3 && loose(/<title>([^<]*)/.exec(o.svgContent)?.[1] ?? '').includes(loose(word))))
  // ("no kids", "kids welcome", "sold out": may be a line to print, and may be about something else)
  if (own && SHORT_LINE.test(words) && !(/^no /i.test(words) && drawn(words)) && words.split(' ').length < 6 && !/ not /i.test(words) && !/^(?:add|make|put|write|say|change|show|move|is|are|do|does|can|what|why|how)(?!\p{L})/iu.test(words) && !texts(page).some((o) => wordAt(line(o.text), words) >= 0)) { const as = `${words[0].toUpperCase()}${words.slice(1)}`.replace(/^(?:It['’]?s|It is) (\p{L})/u, (_, letter) => letter.toUpperCase()), out = /^no (.+)$/i.exec(words)?.[1], there = out ? lineOn(page, out) : null
    if (there) return told({ ask: `Take out ${q(there.text)}, or add ${q(as)}?` }, [`take out “${cut(there.text, 60)}”`, `add ${q(as)}`])
    return told({ ask: `Shall I add ${q(as)}?` }, [`add ${q(as)}`]) }
  const other = own ? elsewhere(wish, page) : null
  if (other) return { again: wish, adds: other }
  const opened = /^(?:oh|wait|sorry|oops|um+|hmm+|hey|well|so|btw)(?!\p{L})| (?:wrong|not right|incorrect),? (?:it|that|should|make)/iu.test(whole)
  return (not || wish !== whole) && !/^(?:text|call|ring|phone|e-?mail|ask) .* instead$/i.test(whole) && !/["“”]/.test(whole) ? { again: not ?? wish, ...(opened && { first: true }) } : null
}

// ---- slips of typing --------------------------------------------------------------------------------------------------------
const KNOWN = 'make change move take remove delete bigger smaller larger darker lighter bolder warmer background headline title address number phone price later earlier hour week month date time first last before after spelled should instead pink yellow orange purple green white black brown color colors font drawing picture everything bottom middle center entry free without'.split(' ')
const NEAR = new Set('take make name same date data late rate gate game time tune line lime fine mine wine dine more move love live like lake cake bake hate head read lead free tree three there where here hear year week weak meet meat last fast past cast back lack pack track list lost first fist price prince pride white write while title tile table later water letter latter better number member phone phones place plane house horse hours month mouth green greet black block brown crown front font fonts found should shoulder'.split(' '))
// the short ones that are no word of their own, so they are read right at once
const SLIPS = { teh: 'the', hte: 'the', tke: 'take', taek: 'take', tkae: 'take', mkae: 'make', amke: 'make', maek: 'make', adn: 'and', nad: 'and', tiem: 'time', tmie: 'time', titel: 'title', tilte: 'title', tittle: 'title', adress: 'address', adres: 'address', addres: 'address', fisrt: 'first', frist: 'first', waht: 'what', thsi: 'this', ti: 'it', ot: 'to', dtae: 'date', daet: 'date', biger: 'bigger', smaler: 'smaller', colr: 'color' }
const DAYS_TYPED = new RegExp(`(?<![\\p{L}\\p{N}@./-])(?:(?:${MONTHS.map((name) => `${name}|${name.slice(0, 3)}|${name.slice(0, 4)}`).join('|')})(?=\\.? \\d)|(?:${WEEKDAYS.join('|')})s?(?![\\p{L}\\p{N}@-]))`, 'giu')
const PRINTS = /^(?:please |pls |also )?(?:add|put|write|include|say|(?:change|make|set) the (?:title|headline)|(?:the )?(?:title|headline))(?!\p{L})/iu
const named = (text, page) => { const name = page && PRINTS.test(text) && nameSaid(page); return name ? text.replace(new RegExp(`(?<![\\p{L}\\p{N}@./-])${name}(?![\\p{L}\\p{N}@-])`, 'giu'), name) : text }
/** The same words with those put right, and a day written as one ("january 20" → "January 20"): what they add is printed so. */
export const slipped = (text, page) => (/["“”]/.test(text) ? text : named(String(text), page).replace(DAYS_TYPED, (day) => `${day[0].toUpperCase()}${day.slice(1)}`).replace(/(?<![\p{L}\p{N}@./'’-])\p{Ll}{2,7}(?![\p{L}\p{N}@/'’-])/gu, (word) => (SLIPS[word] && !(page && texts(page).some((o) => wordAt(line(o.text), word) >= 0)) ? SLIPS[word] : word)))
/** The sentence with its slips put right, for a second reading: words nobody means and that the page doesn't say, one letter from one that tells what to do. Null when there are none. */
export function mended(text, page) {
  const says = new Set(page ? texts(page).flatMap((o) => letters(o.text).split(' ')) : []), fixed = []
  const out = String(text).replace(/(?<![\p{L}\p{N}@./'’-])\p{L}{4,}(?![\p{L}\p{N}@/'’-])/gu, (word, at) => {
    const low = word.toLowerCase()
    if (says.has(low) || KNOWN.includes(low) || NEAR.has(low) || /^colou?rs?$/.test(low) || (at && /^\p{Lu}/u.test(word))) return word
    const near = KNOWN.filter((known) => Math.abs(known.length - low.length) < 2 && known.length > 3 && apart(low, known) === 1)
    if (near.length !== 1) return word
    fixed.push(near[0])
    return near[0]
  })
  return fixed.length ? { text: out, fixed } : null
}
