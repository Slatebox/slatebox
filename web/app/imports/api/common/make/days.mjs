// The days in a sentence, each with its exact place in it. A day goes on a page the way it was written: "Sept 18", "the ninth of
// October 2027", "May 4 to May 6". The one thing that is added is the weekday, and only when the date can fall on no other: a day
// that has just passed, one in a sentence about something lost or found, and "5/6" stand as they were said. Pure, no agent.
//
//   daysIn(text, now)  → [{ start, end, said, line, print, iso, single, other?, holiday? }], in the order they stand, none lapping
//     line   how it is said back on "What should we make?": "Saturday, September 18"
//     print  what goes on a page: "Saturday, Sept 18" for "Sept 18"; the words as they were given where it is no single sure day
//     named  a holiday with its date, "Christmas Eve, December 24": what goes on a page that does not say the holiday elsewhere
//     other  the weekday they said, when the date falls on another one
import { datesAsked } from '../design/request.mjs'
import { WORDS_MAX } from '../words-limit.mjs'

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const SHORT = '(?:sun|mon|tues?|wed(?:s|nes)?|thu(?:rs?)?|fri|sat(?:ur)?)'
const DAY = `(?:${DAYS.join('|')})`
const PART = '(?: (?:morning|afternoon|evening|night))?'
const ORD = '(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty[- ](?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|thirtieth|thirty[- ]first)'
const ORDS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth']
const ordinal = (said) => { const at = ORDS.indexOf(said); if (at >= 0) return at + 1; if (said === 'thirtieth') return 30; if (/^thirty/.test(said)) return 31; return 20 + ORDS.indexOf(said.split(/[- ]/)[1]) + 1 }
const YEAR = '(?:,? (?:in )?(?:the year )?(20\\d{2}|two thousand(?: and)? [a-z]+(?:[- ][a-z]+)?))?'
const IN_WORDS = new RegExp(`(?<!\\p{L})(?:(?:the )?(${ORD})(?: day)? of (${MONTHS.join('|')})|(${MONTHS.join('|')}) (?:the )?(${ORD}))(?!\\p{L})${YEAR}`, 'giu')
// "every Monday", "the first Friday of the month", "Tuesday to Sunday", "Mondays and Wednesdays", "weekdays", "daily": theirs, as they said it
const REPEAT = new RegExp(`(?<![\\p{L}-])(?:(?:the )?(?:first|second|third|fourth|1st|2nd|3rd|4th|last|every(?: other)?|each) (?:${DAY}|day|week(?:day|end)?|month)${PART}(?: (?:of|in) (?:the|every|each) month)?|(?:this|next|coming) (?:${DAY}${PART}|week(?:end)?|month)|${DAY}s?(?:(?:,? (?:to|through|thru|and|or|&|-|–) |-|–|, ?| ?/ ?| )${DAY}s?(?![\\p{L}’'-]))+|weekdays|week(?:ends|nights)|daily)(?![\\p{L}-])`, 'giu')
// "Tue–Sun", "Mon, Wed and Fri", and "Sat 9 to 5": short names only where nothing else is meant by them
const SHORT_NAME = '(?:Sun|Mon|Tues?|Weds?|Thu(?:rs?)?|Fri|Sat)\\.?'
const SHORT_LIST = new RegExp(`(?<![\\p{L}-])${SHORT_NAME}(?:(?:,? ?(?:-|–|to|through|thru|and|&) ?|, ?| ?/ ?| )${SHORT_NAME}(?![\\p{L}]))+|(?<![\\p{L}-])${SHORT_NAME}(?=\\s*(?:$|[,;\\n]|\\d|(?:at|from) \\d))`, 'gu')
// "bake sale fri from 11:30 to 1", "this sat 9-1": in small letters too, but "sat", "sun", "mon" and "wed" are other words unless a time follows
const SMALL_NAME = /(?<![\p{L}\d'’-])(?:(?:this|next|every) (?:mon|tues?|weds?|thu(?:rs?)?|fri|sat|sun)(?![\p{L}'’-])|(?:tues?|thu(?:rs?)?|fri)(?=\s*(?:$|[,;.\n]|\d|(?:at|from|@|in the|noon)(?!\p{L})))|(?:mon|weds?|sat|sun)(?=,? (?:(?:at|from) )?(?:\d{1,2}(?::\d\d)? ?(?:[ap]\.?m|-|–|to |until |till )|\d{1,2}:\d\d|noon(?!\p{L}))))/gu
// "yoga mon wed fri 6am", "tue/thu at 8": two or more of them, and a time, a mark or nothing after them
const SMALL = '(?:mon|tues?|weds?|thu(?:rs?)?|fri|sat|sun)'
const SMALL_LIST = new RegExp(`(?<![\\p{L}\\d'’-])${SMALL}(?:(?:,? (?:to|through|thru|and|&) | ?[-–/] ?|, ?| )${SMALL}(?![\\p{L}'’-]))+(?=\\s*(?:$|[,;.\\n]|\\d|(?:at|from|@|noon)(?!\\p{L})))`, 'giu')
const WEEKDAY = new RegExp(`(?<![\\p{L}])(${DAY})(s?)${PART}(?:,? the \\d{1,2}(?:st|nd|rd|th))?(?![\\p{L}])`, 'giu')
const THE = /(?<!\p{L})the \d{1,2}(?:st|nd|rd|th)(?=\s*(?:$|[,.;!?\n]| (?:at|from|in)(?!\p{L})))/giu
const NEAR = /(?<!\p{L})(today|tonight|tomorrow(?: (?:morning|afternoon|evening|night))?|this (?:morning|afternoon|evening))(?!\p{L}|['’]s special)/giu
const HOLIDAYS = [[/(?<!\p{L})new year['’]?s eve(?!\p{L})/iu, 11, 31], [/(?<!\p{L})new year['’]?s day(?!\p{L})/iu, 0, 1], [/(?<!\p{L})christmas eve(?!\p{L})/iu, 11, 24], [/(?<!\p{L})christmas day(?!\p{L})/iu, 11, 25], [/(?<!\p{L})valentine['’]?s day(?!\p{L})/iu, 1, 14], [/(?<!\p{L})(?:the )?(?:fourth|4th) of july(?!\p{L})/iu, 6, 4]]
// "Easter Sunday", "Black Friday": the weekday in it is no day by itself
const NAMED_DAY = /(?<!\p{L})(?:(?:easter|palm|super bowl) sunday|easter monday|cyber monday|(?:shrove|fat) tuesday|ash wednesday|maundy thursday|(?:good|black) friday)(?!\p{L})/giu
const NUMBERS = /(?<![\d./$€£-])(?:(20\d{2})-(\d{1,2})-(\d{1,2})|(\d{1,2})([/.-])(\d{1,2})(?:\5(20\d{2}|\d{2}))?)(?![\d/%]|\.\d)/g
const ENGLISH = /(?<!\p{L})(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?!\p{L})/iu
const OVER = /(?<!\p{L})(?:found|lost|missing|last seen|seen|since|was|were|born|died|passed away|ago|stolen|happened|started)(?!\p{L})/iu
const LONG_OVER = 31 * 864e5

const capital = (words) => words.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())
const nameOf = (said) => DAYS.find((name) => name.slice(0, 3).toLowerCase() === said.slice(0, 3).toLowerCase())
const blank = (words, { start, end }) => words.slice(0, start) + '\u0002'.repeat(end - start) + words.slice(end)
const real = (year, month, day) => { const on = new Date(Date.UTC(year, month, day)); return on.getUTCMonth() === month && on.getUTCDate() === day ? on : null }

/** A month and a day, and the year when they gave one: the day it is, or null where no calendar has it. sure: it can be no other. */
function dayOf({ year = null, month, day, over = false }, now) {
  if (year !== null) { const on = real(year, month, day); return on && { on, sure: true } }
  const here = now.getFullYear(), next = new Date(here, month, day, 23, 59) < now ? here + 1 : here, on = real(next, month, day) ?? (month === 1 && day === 29 ? real(next + ((4 - (next % 4)) % 4), 1, 29) : null)
  if (!on) return null
  const passed = real(next - 1, month, day)
  return { on, before: passed, sure: !over && !(passed && now - passed < LONG_OVER) }
}
const spot = (start, said, more) => ({ start, end: start + said.length, said, ...more })

/** The days with a month in them, as spans: { start, end, said, month, day, year }. */
function monthDays(words, now) {
  const out = []
  let left = words.replace(IN_WORDS, (said, first, month, month2, second, year, start) => {
    const spoken = (year ?? '').match(/^two thousand(?: and)? (.+)$/i)?.[1]
    out.push(spot(start, said, { month: MONTHS.findIndex((name) => name.toLowerCase() === (month ?? month2).toLowerCase()), day: ordinal((first ?? second).toLowerCase()), year: spoken ? NaN : year ? Number(year) : null }))
    return '\u0002'.repeat(said.length)
  })
  for (let n = 0; n < 12; n += 1) {
    const [found] = datesAsked(left, now)
    if (!found) break
    let start = left.indexOf(found.said), { said, month, day } = found
    // "9 to 2 June 5", "turns 6 March 3": the number before the month belongs to what was said before it
    const other = /^(\d{1,2}) (\p{L}+\.?)$/u.exec(said), after = other && /^ (\d{1,2})(?:st|nd|rd|th)?(?!\d|[:.]\d|\s*(?:[ap]\.?m|h(?!\p{L})|h\d|Uhr|to(?!\p{L})|-|–|o['’]clock))/iu.exec(left.slice(start + said.length))
    if (after && Number(after[1]) >= 1 && Number(after[1]) <= 31) { start += other[1].length + 1; said = `${other[2]}${after[0]}`; day = Number(after[1]) }
    const year = /(?:^|\D)(20\d{2})$/.exec(said)?.[1]
    out.push(spot(start, said, { month, day, year: year ? Number(year) : null }))
    left = blank(left, out.at(-1))
  }
  return { out, left }
}
const TO = /^\s*(?:-|–|—|to(?!\p{L})|till(?!\p{L})|until(?!\p{L})|through(?!\p{L})|thru(?!\p{L})|and(?!\p{L})|&|or(?!\p{L})|,(?:\s*(?:and|&|or)(?!\p{L}))?)\s*(?:on )?$/iu
const TILL = /^\s*(?:-|–|—|to|till|through|thru|and|&)\s*(\d{1,2})(?:st|nd|rd|th)?(?!\d|[:.]\d|\s*(?:[ap]\.?m|o['’]clock|to(?!\p{L})|-|–)|\s+(?:people|persons?|guests?|kids?|children|adults?|seats?|spots?|places?|tables?|tickets?|rooms?|beds?|hours?|hrs?|min(?:ute)?s?|days?|weeks?|years?|yrs?|teams?|items?|courses?|miles?|laps?|boxes|each|per|dollars?|euros?|percent|points?|games?|rounds?|songs?|acts?|sets?|winners?|prizes?|of|street|st|avenue|ave|road|rd|lane|drive|ages?)(?!\p{L}))/iu
// "March 3-4 Austin": days and a town, where "June 5-7 people" is not
const TILL_TOWN = /^(?:-|–)(\d{1,2})(?= \p{Lu}\p{Ll}{2})/u
const FROM = /(?<![\d:.$€£])(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|to|and|&)\s*$/iu
// their own weekday beside a date in another language is kept with it, and never checked
const THEIRS = '(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lunes|martes|mi[ée]rcoles|jueves|viernes|s[áa]bado|domingo|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica|segunda|ter[çc]a|quarta|quinta|sexta|maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag)'
// "4, 5 & 6 March", "March 4, 5 and 6": every one of them
const MORE_BEFORE = /(?<![\d:.$€£/])(?:\d{1,2}(?:st|nd|rd|th)?, ?){1,6}$/iu, MORE_AFTER = /^(?:(?:, ?\d{1,2}(?:st|nd|rd|th)?){1,6},? ?(?:and|&) ?\d{1,2}(?:st|nd|rd|th)?(?!\d|[:.]\d|\s*(?:[ap]\.?m|o['’]clock))|(?:, ?\d{1,2}(?:st|nd|rd|th)?){2,8}(?=\s*(?:$|[,;.\n]\s*(?!\d{1,2}(?![\d:]|\s*[ap]\.?m)))))/iu
// "May 6, 7, 8 at 7pm", "July 6, 13, 20 from 9 to 12", "June 7-11, 14-18": with no "and" before the time. A pair ("May 6, 7 at 7pm") only before a sure time.
const LISTED = /^((?:, ?\d{1,2}(?:st|nd|rd|th)?(?: ?[-–] ?\d{1,2}(?:st|nd|rd|th)?)?){1,8})(?=\s+\d{1,2}(?::\d\d| ?[ap]\.?m)|\s*(?:$|[,;.\n]|(?!(?:people|persons?|guests?|kids?|children|adults?|seats?|spots?|places?|tables?|tickets?|rooms?|beds?|hours?|hrs?|min(?:ute)?s?|days?|weeks?|years?|yrs?|teams?|items?|courses?|miles?|laps?|boxes|per|dollars?|euros?|percent|points?|games?|rounds?|songs?|acts?|sets?|winners?|prizes?|of|street|st|avenue|ave|road|rd|lane|drive|ages?)(?!\p{L})|[ap]\.?m(?!\p{L})|o['’]clock|to(?!\p{L})|and(?!\p{L})|or(?!\p{L}))\p{Ll}|(?!(?:[\p{L}\d'’.-]+ ){0,4}(?:St|Street|Ave|Avenue|Rd|Road|Lane|Ln|Drive|Dr|Blvd|Way|Place|Pl|Court|Ct|Broadway|Row|Hill|Terrace|Close)(?!\p{L}))\p{Lu}))/u, SURE_TIME = /^(?:,?\s*(?:at|from|@) ?(?:\d{1,2}(?::\d\d| ?[ap]\.?m| ?(?:-|–|to) ?\d)|noon)|\s+\d{1,2}(?::\d\d| ?[ap]\.?m))/iu
/** How much of what follows a day is more days: the length, or 0. first: the last day so far. */
function listAfter(rest, first) {
  const list = LISTED.exec(rest)?.[1] ?? '', items = [...list.matchAll(/(\d{1,2})(?:st|nd|rd|th)?(?: ?[-–] ?(\d{1,2}))?/g)]
  let last = first
  for (const [, from, to] of items) {
    if (Number(from) <= last || Number(to ?? from) < Number(from) || Number(to ?? from) > 31 || (to && Number(to) <= 12)) return 0 // ("June 7-9, 10-12" may be the hours)
    last = Number(to ?? from)
  }
  return items.length > 1 || (items.length && (items[0][2] || SURE_TIME.test(rest.slice(list.length)))) ? list.length : 0
}
// "Thursday to Saturday May 6, 7, 8": the weekdays of the list, as they said them
const WEEKDAYS_BEFORE = new RegExp(`(?<!\\p{L})(?:${DAY}|${SHORT}\\.?)(?:(?:,? (?:to|through|thru|and|&) |, ?| ?[-–/] ?)(?:${DAY}|${SHORT}\\.?))+,?\\s+$`, 'iu')
const BEFORE = new RegExp(`(?<![\\p{L}])(${DAY}|${THEIRS}|${SHORT}\\.?)(?:,\\s*|\\s+)(?:the\\s+)?$`, 'iu')
const AFTER = new RegExp(`^(?:,\\s*|\\s+)?\\(?(${DAY})(?!s|\\p{L}|,? ${DAY})\\)?`, 'iu')

export function daysIn(text, now = new Date()) {
  const words = String(text ?? '').slice(0, WORDS_MAX)
  const found = monthDays(words, now), out = []
  let left = found.left
  for (const [said, y4, m4, d4, a, mark, b, y] of [...left.matchAll(NUMBERS)].map((match) => { match.push(match.index); return match }).slice(0, 12)) {
    // "24/7", "half off 1/2", "4.50" and a time are no dates
    if (/^(?:24\/7|[13]\/[234])$/.test(said) || (mark === '.' && !y) || (mark === '-' && y?.length !== 4)) continue
    const start = left.indexOf(said), year = y4 ? Number(y4) : y ? Number(y.length === 2 ? `20${y}` : y) : null
    const [m, d] = y4 ? [m4, d4] : (mark === '.' && Number(b) <= 12) || Number(a) > 12 ? [b, a] : [a, b]
    if (Number(m) > 12 || Number(m) < 1 || Number(d) < 1 || Number(d) > 31) continue
    found.out.push(spot(start, said, { month: Number(m) - 1, day: Number(d), year, numbers: true, either: !y4 && mark !== '.' && Number(a) <= 12 && Number(b) <= 12 && a !== b }))
    left = blank(left, found.out.at(-1))
  }
  // a weekday beside its date is one thing with it, and so are two dates with "to", "and" or a comma between them
  for (const one of found.out.sort((p, q) => p.start - q.start)) {
    const before = BEFORE.exec(words.slice(Math.max(0, one.start - 14), one.start)), last = out.at(-1), after = !before && AFTER.exec(words.slice(one.end, one.end + 14))
    const start = before ? one.start - before[0].length + before[0].search(/\S/) : one.start, end = after ? one.end + after[0].trimEnd().length : one.end
    const day = { ...one, start, end, weekday: before?.[1] ?? after?.[1] ?? null, dated: words.slice(one.start, one.end), single: true }
    if (last && TO.test(words.slice(last.end, start))) { last.end = end; last.single = false; continue }
    out.push(day)
  }
  for (const one of out) {
    const from = one.single && !one.weekday && !one.numbers ? FROM.exec(words.slice(Math.max(0, one.start - 12), one.start)) : null
    if (from && /^\d/.test(one.dated) && Number(from[1]) < one.day && !/(?:at|[:.]\d\d?)\s*$/i.test(words.slice(0, one.start - from[0].length))) { one.start -= from[0].length; one.single = false }
    const listed_ = !one.numbers && !/20\d{2}$/.test(one.dated) && /^\p{L}/u.test(one.dated) && one.single ? listAfter(words.slice(one.end, one.end + 80), one.day) : 0
    if (listed_) {
      const run = WEEKDAYS_BEFORE.exec(words.slice(Math.max(0, one.start - 40), one.dated ? words.indexOf(one.dated, one.start) : one.start))
      if (run) one.start = words.indexOf(one.dated, one.start) - run[0].length
      one.end += listed_; one.single = false; continue
    }
    const many = !one.numbers && !one.weekday ? MORE_AFTER.exec(words.slice(one.end, one.end + 48)) : null
    if (many && (many[0].match(/\d+/g) ?? []).every((n, i, all) => Number(n) > (i ? Number(all[i - 1]) : one.day) && Number(n) <= 31)) { one.end += many[0].length; one.single = false; continue }
    const listed = !one.single && /^\d/.test(words.slice(one.start, one.end)) ? MORE_BEFORE.exec(words.slice(Math.max(0, one.start - 40), one.start)) : null
    if (listed) one.start -= listed[0].length
    const till = !one.numbers && !/20\d{2}$/.test(words.slice(one.start, one.end)) ? TILL.exec(words.slice(one.end, one.end + 24)) ?? TILL_TOWN.exec(words.slice(one.end, one.end + 24)) : null
    if (till && Number(till[1]) > one.day && Number(till[1]) <= 31) { one.end += till[0].length; one.single = false; const year = /^,? 20\d{2}(?!\d)/.exec(words.slice(one.end)); if (year) one.end += year[0].length; else if (/^\p{L}/u.test(one.dated)) one.end += listAfter(words.slice(one.end, one.end + 80), Number(till[1])) }
  }
  left = out.reduce(blank, words)
  const dated = out.map((one) => {
    const said = words.slice(one.start, one.end), print = capital(said)
    const over = OVER.test(words.slice(Math.max(0, one.start - 60), one.start)) || /(?<!\p{L})(?:lost|found|missing|stolen)(?!\p{L})/iu.test(words.slice(0, 40))
    const at = one.single && !one.either && !Number.isNaN(one.year) ? dayOf({ ...one, over }, now) : null
    if (!at) return { start: one.start, end: one.end, said, line: print, print, iso: null, single: false }
    const weekday = DAYS[at.on.getUTCDay()], own = one.weekday && new RegExp(`^${THEIRS}$`, 'iu').test(one.weekday), theirs = one.weekday && !own && nameOf(one.weekday), plain = `${MONTHS[one.month]} ${one.day}`
    // theirs may be the day that has passed ("found on Tuesday, December 22")
    const fits = !theirs || theirs === weekday || (!at.sure && at.before && DAYS[at.before.getUTCDay()] === theirs), sure = at.sure || theirs === weekday
    return {
      start: one.start, end: one.end, said, line: sure ? `${weekday}, ${plain}` : fits ? theirs ? `${theirs}, ${plain}` : plain : `${weekday}, ${plain}`, iso: sure ? at.on.toISOString().slice(0, 10) : null, single: true,
      print: own ? print : theirs ? fits ? print : capital(one.dated) : sure && !one.numbers && ENGLISH.test(said) ? `${weekday}, ${said.replace(/^\p{Ll}(?!he )/u, (letter) => letter.toUpperCase())}` : print,
      ...(!fits && { other: theirs }), weekday: sure ? weekday : null,
    }
  })
  const claim = (pattern, make) => { for (const match of [...left.matchAll(pattern)].slice(0, 24)) { const one = spot(match.index, match[0], make(match)); if (one.line) { dated.push(one); left = blank(left, one) } } }
  const asSaid = (said) => { const line = capital(said.replace(/\p{L}+/gu, (word) => { const day = DAYS.find((name) => word.toLowerCase().replace(/s$/, '') === name.toLowerCase()); return day ? day + (/days$/i.test(word) ? 's' : '') : word })); return { line: line.charAt(0) + line.slice(1).replace(/(?<!\p{L})(?:To|And|Of|The)(?!\p{L})/gu, (word) => word.toLowerCase()), print: capital(said), iso: null, single: false } }
  for (const [name, month, day] of HOLIDAYS) claim(new RegExp(name.source, 'giu'), ([said]) => { const { on } = dayOf({ month, day }, now); return { line: `${DAYS[on.getUTCDay()]}, ${MONTHS[month]} ${day}`, named: `${capital(said)}, ${MONTHS[month]} ${day}`, print: `${DAYS[on.getUTCDay()]}, ${MONTHS[month]} ${day}`, iso: on.toISOString().slice(0, 10), single: true, holiday: true } })
  claim(NAMED_DAY, ([said]) => ({ line: capital(said), print: capital(said), iso: null, single: false, holiday: true }))
  claim(REPEAT, ([said]) => asSaid(said))
  claim(SHORT_LIST, ([said]) => ({ line: said, print: said, iso: null, single: false }))
  claim(SMALL_LIST, ([said]) => { const named = said.replace(new RegExp(`(?<!\\p{L})${SMALL}(?!\\p{L})`, 'giu'), (name) => name.charAt(0).toUpperCase() + name.slice(1)); return { line: named, print: named, iso: null, single: false } })
  claim(SMALL_NAME, ([said]) => ({ line: said.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()).replace(/ \p{Ll}/u, (letter) => letter.toUpperCase()), print: said.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()).replace(/ \p{Ll}/u, (letter) => letter.toUpperCase()), iso: null, single: false }))
  claim(NEAR, ([said]) => { const on = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + (/^tom/i.test(said) ? 1 : 0))); return { line: `${DAYS[on.getUTCDay()]}, ${MONTHS[on.getUTCMonth()]} ${on.getUTCDate()}`, print: capital(said), iso: on.toISOString().slice(0, 10), single: true, near: true } })
  claim(WEEKDAY, ([said]) => asSaid(said))
  claim(THE, ([said]) => asSaid(said))
  return dated.sort((a, b) => a.start - b.start)
}
