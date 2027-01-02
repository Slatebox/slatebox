// The facts of a page (its day, its time, its place, who to reply to, whose it is), as a sentence gives them and as they stand on
// the page. What somebody says is printed as they said it, or asked about: never guessed, never half of it. By rule, English. Pure.
//
//   readFacts(text, now)          → { time?, day?, place?, reply?, names?, quiet? } or null when the sentence says anything else
//     time   { from?, to?, of?, whole? }   clocks as said: "it starts at 7", "it ends at 9", "6 to 8 pm"
//     day    { line, bare, year?, weekday?, doubt?, none? }   place { text, ask? }   reply { text?, contact?, by?, ask? }   names [one, other]
//     ask    it may say what somebody thinks of the line, and no words for it: asked before it is printed (remarks.mjs)
//     loose  a number by itself: a time only where one was asked for
//     quiet  "no date yet", "skip": nothing to put on, and nothing to change
//   findFact(page, kind, …)       → { o, at, was, … } where it stands, { several }, or null
import { ZONE } from '../make/facts.mjs'
import { daysIn as daysSaid } from '../make/days.mjs'
import { dayDoubt, dayIn, noDay } from '../make/read.mjs'
import { kindOf, wordsOf } from './pages.mjs'
import { isRemark, isWritten } from './remarks.mjs'

const L = '(?<![\\p{L}\\p{N}])', R = '(?![\\p{L}\\p{N}])'
const NUMBER = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 }
const WORDED = Object.keys(NUMBER), WORD = WORDED.join('|')
const HALF = '(?: ?[ap]\\.?m(?:\\.(?!\\p{L})|(?!\\p{L}))| in the (?:morning|afternoon|evening)| at night)'
const CLOCK = `(?:noon|midnight|(?:half past |quarter (?:past|to) )?(?:(?:${WORD})(?:[ -](?:thirty|fifteen|forty-five))?|\\d{1,2}(?:[:.]\\d{2})?(?!\\d))(?: ?o['’]clock)?${HALF}?)`
const TILL = '(?: ?[-–—] ?| (?:to|until|till|through) )'
const TIMES = new RegExp(`(?<![\\p{L}\\p{N}$€£#./:-])(?<from>${CLOCK})(?:(?<sep>${TILL})(?<to>${CLOCK}))?(?![\\p{L}\\p{N}%]|[-:/]\\d|\\.\\d)`, 'giu')
const one = (source) => new RegExp(`^(?:${source})$`, 'iu')
const capital = (words) => words.replace(/^\p{Ll}(?!\p{Ll}*\p{Lu})/u, (letter) => letter.toUpperCase())
const same = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase()

// ---- a clock ---------------------------------------------------------------------------------------------------------------

/** "half past six pm" → { hour: 6, minutes: "30", half: "p", worded, wide }. wide: written as 18:00 is. */
export function clockOf(said) {
  const text = String(said ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
  if (text === 'noon' || text === 'midnight') return { hour: 12, minutes: '', half: text === 'noon' ? 'p' : 'a', named: text }
  const half = /[ap](?=\.?m\.?$)/.exec(text)?.[0] ?? (/in the morning$/.test(text) ? 'a' : /(?:in the (?:afternoon|evening)|at night)$/.test(text) ? 'p' : null)
  const [, turn, rest] = /^(half past |quarter past |quarter to )?(.+?)(?: ?o['’]clock)?(?: ?[ap]\.?m\.?| in the \p{L}+| at night)?$/u.exec(text) ?? []
  if (!rest) return null
  const [first, second] = rest.split(/[ :.-]/)
  let hour = NUMBER[first] ?? Number(first)
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null
  const given = { thirty: '30', fifteen: '15', forty: '45' }[second] ?? (/^\d{2}$/.test(second ?? '') ? second : '')
  if (Number(given) > 59) return null
  const minutes = turn ? { h: '30', p: '15', t: '45' }[turn.startsWith('half') ? 'h' : turn.includes('past') ? 'p' : 't'] : given
  if (turn?.includes('to ')) hour = hour === 1 ? 12 : hour - 1
  return { hour, minutes, half, worded: Boolean(NUMBER[first]) && !half, wide: !half && /^\d{1,2}[:.]\d{2}$/.test(rest) && (hour > 12 || hour === 0 || /^0/.test(rest)) }
}
/** Minutes from midnight, when that is known. */
const minuteOf = ({ hour, minutes, half, wide }, as = half) => (wide || hour > 12 || hour === 0 ? hour * 60 : as ? (hour % 12) * 60 + (as === 'p' ? 720 : 0) : NaN) + Number(minutes || 0)
const written = ({ hour, minutes, named }, half = null, like = '') => named ?? `${hour}${minutes ? `:${minutes}` : ''}${half ? `${/\d[ap]/i.test(like) ? '' : ' '}${/\.m/i.test(like) ? `${half}.m.` : /[AP]M/.test(like) ? `${half.toUpperCase()}M` : `${half}m`}` : ''}`
/** A clock as it was said, but in digits, with a space before "pm" where the page has one. */
const asSaid = (said, like = '') => { const clock = clockOf(said); return clock && (/^\d/.test(said.trim()) && !/ (?:in the|at) |o['’]clock/i.test(said) ? said.trim().replace(/(\d) ?([ap]\.?m)/i, /\d[ap]/i.test(like) ? '$1$2' : '$1 $2') : written(clock, clock.half, like)) }
const wordOf = (hour) => WORDED[hour - 1]
const FAR = 5 * 60 // further than this from the time it had, "11" may be either half of the day
/** The page's own half would put it in the night: "5" of a page that says 10 am, "10" of one that says 5 pm. */
const unlikely = (at, old) => at < 7 * 60 && old >= 7 * 60 && old - at >= 120 || at >= 22 * 60 && at - old >= FAR
// what is on in one half of the day alone, and at which hours that is sure
const evening = (hour) => (hour >= 4 && hour < 12 ? 'p' : null)
const HALVES = [
  [/breakfasts?|sunrise|dawn|mornings?/, (hour) => (hour >= 4 && hour < 12 ? 'a' : null)],
  [/brunch(?:es)?/, (hour) => (hour >= 9 && hour < 12 ? 'a' : hour === 12 || hour < 4 ? 'p' : null)],
  [/lunch(?:es|eon)?/, (hour) => (hour === 11 ? 'a' : hour === 12 || hour < 4 ? 'p' : null)],
  [/afternoons?/, (hour) => (hour === 12 || hour < 7 ? 'p' : null)],
  [/dinners?|suppers?|evenings?|tonight|nights?|sunset|happy hour|doors(?= (?:at|open)|:)/, evening],
].map(([words, half]) => [new RegExp(`(?<!\\p{L})(?:${words.source})(?!\\p{L})`, 'iu'), half])
/** Which half of the day words say an hour is in ("tonight", "Pancake breakfast"): 'a', 'p', or null when they do not say, or say both. */
export function halfOf(text, said) {
  const hour = clockOf(said)?.hour, found = new Set(hour ? HALVES.filter(([words]) => words.test(String(text ?? ''))).map(([, half]) => half(hour)) : [])
  return found.size === 1 ? [...found][0] : null
}

/**
 * Another start, another end, or both, for a time as it stands. was: "6 to 8 pm", said: { from?, to? } → { text } or { ask, choices }.
 * What was not said stays: "it starts at 7" on "6 to 8 pm" is "7 to 8 pm". An hour without am or pm has the page's own, but never
 * one that puts it in the night: then what they said (`said.half`) or the page (`around`: its words) tells which, or it is asked, once.
 */
export function timeAnew(was, said, around = '') {
  const [now] = timesIn(was, true)
  if (!now) return null
  const from = clockOf(now.from), to = now.to ? clockOf(now.to) : null
  if (!from) return null
  if (said.from && said.to) return { text: `${asSaid(said.from, was)}${now.sep && !/[a-z]/i.test(now.sep) ? now.sep : ' to '}${asSaid(said.to, was)}` }
  const end = Boolean(said.to), clock = clockOf(end ? said.to : said.from)
  if (!clock) return null
  // which half each has: its own, or the one written once for both
  const late = to?.half ?? null, early = from.half ?? (to && !from.wide ? (late && minuteOf(from, late) <= minuteOf(to, late) ? late : null) : null)
  const wide = from.wide || to?.wide
  let half = clock.half
  // ("5 pm" for "10 am to 12 pm": it would end before it starts, so it is as long as it was)
  const moved = (as) => {
    const [start, old, last] = [minuteOf(clock, as), minuteOf(from, early), to ? minuteOf(to, late) : NaN], stop = start + last - old
    if (end || said.sharp || !(last > old) || start < last) return null
    const [one, two] = [start, stop].map((at) => ({ hour: Math.floor(at / 60) % 12 || 12, minutes: at % 60 ? String(at % 60).padStart(2, '0') : '', half: Math.floor(at / 60) % 24 < 12 ? 'a' : 'p' }))
    return `it is ${written(one, one.half === two.half ? null : one.half)} to ${written(two, two.half)}`
  }
  const which = (a, b) => { const named = [a, b].map((as) => (clock.hour === 12 && !clock.minutes ? (as === 'p' ? 'noon' : 'midnight') : written(clock, as))); return { ask: `${capital(named[0])} or ${named[1]}? It says ${was} now.`, choices: named.map((one_, i) => moved([a, b][i]) ?? `it ${end ? 'ends' : 'starts'} at ${one_}${said.sharp ? ` ${said.sharp}` : ''}`), which: true } }
  if (!half && !clock.wide && clock.hour <= 12 && (early || late || wide)) {
    if (end) {
      // the first time that hour comes round after it starts
      const start = minuteOf(from, early), next = ['a', 'p'].map((as) => [as, (minuteOf(clock, as) - start + 1440) % 1440 || 1440]).sort((a, b) => a[1] - b[1])[0]
      if (Number.isNaN(start)) half = late
      else [half] = next
    } else {
      const old = minuteOf(from, early), far = ['a', 'p'].map((as) => [as, Math.abs(minuteOf(clock, as) - old)]).sort((a, b) => a[1] - b[1])
      const [[near, by]] = far, own = wide ? near : early
      const open = Number.isNaN(old) ? !late : near !== own || by > FAR || unlikely(minuteOf(clock, own), old)
      half = said.half ?? (open ? halfOf(around, said.from) : Number.isNaN(old) ? late : near)
      if (!half) return which('a', 'p')
    }
  }
  const start = end ? { ...from, half: early } : { ...clock, half }, stop = end ? { ...clock, half } : to && { ...to, half: late }
  const [a, b] = [minuteOf(start), stop ? minuteOf(stop) : NaN]
  // it cannot end before it starts, unless it goes past midnight
  if (stop && (a === b || a > b && !(start.half === 'p' && stop.half === 'a'))) return { ask: `It ${end ? 'starts' : 'ends'} at ${end ? asSaid(now.from) : asSaid(now.to)}${(end ? early && !from.half : false) ? ` ${early}m` : ''}, so ${asSaid(end ? said.to : said.from)} does not fit. When does it start and end?`, choices: [end ? 'it is 3 to 5 pm' : 'it is 7 to 9 pm'] }
  if (wide) {
    const as = (clock_, half_) => { if (clock_.named || !Number.isFinite(minuteOf(clock_, half_))) return clock_.named ?? written(clock_); const m = minuteOf(clock_, half_); return `${String(Math.floor(m / 60)).padStart(/^0/.test(now.from) ? 2 : 1, '0')}:${String(m % 60).padStart(2, '0')}` }
    return { text: stop ? `${as(start, start.half)}${now.sep ?? ' to '}${as(stop, stop.half)}` : clock.half ? asSaid(said.from, was) : as(start, start.half) }
  }
  const sep = now.sep ?? ' to ', worded = from.worded && (to ? to.worded || to.named : true)
  // ("7:30" for "seven o'clock" is 7:30, as they typed it)
  if (worded && !half && (stop || !/\d[:.]\d/.test(said.from))) {
    const as = ({ hour, minutes, named }) => named ?? (hour > 12 || hour < 1 ? null : minutes === '30' ? `half past ${wordOf(hour)}` : minutes ? null : wordOf(hour))
    const pair = [start, stop].filter(Boolean).map(as)
    if (pair.every(Boolean)) return { text: pair.join(sep) }
  }
  if (!stop) return { text: half ? (clock.half ? asSaid(said.from, was) : written(clock, half, was)) : asSaid(said.from, was) }
  // a side that never said which half stays without one, unless the other one settles it ("3 pm" to "eight" is 3 to 8 pm)
  if (!stop.half && start.half && !end && stop.hour <= 12 && minuteOf(stop, start.half) > a) stop.half = start.half
  if (start.half && start.half === stop.half && !start.named && !stop.named && !(from.half && !from.named && to)) return { text: `${written(start)}${sep}${written(stop, stop.half, was)}` }
  return { text: `${written(start, start.half, was)}${sep}${written(stop, stop.half, was)}` }
}

/** "5 sharp", "5 pm on the dot": how they said it, or null. Not what they say it is not ("5, not 5 sharp"). */
const onTheDot = (text) => /(?:\d|[ap]\.?m\.?|o['’]?clock|noon|midnight) (?<how>sharp|on the dot)(?!\p{L})/iu.exec(String(text ?? '').split(/(?<!\p{L})(?:not|instead of)(?!\p{L})/iu)[0])?.groups.how.toLowerCase() ?? null

/** Which half of the day the sentence itself says: "it's at 5 tonight", "dinner is at 6". */
const saysHalf = (text, clock) => { const half = halfOf(String(text ?? '').split(/(?<!\p{L})(?:not|instead of)(?!\p{L})/iu)[0], clock); return half && { half } }

/** The times in a text: [{ index, text, from, to, sep }]. alone: nothing before it has to say that a number is one. */
export function timesIn(text, alone = false) {
  const words = String(text ?? '')
  return [...words.matchAll(TIMES)].flatMap((match) => {
    const { from, to, sep } = match.groups, before = words.slice(0, match.index), after = words.slice(match.index + match[0].length)
    const sure = [from, to].some((one_) => one_ && (/noon|midnight|\d[:]\d|past|quarter|o['’]clock/i.test(one_) || new RegExp(`${HALF}$`, 'iu').test(one_)))
    if ([from, to].some((one_) => one_ && !clockOf(one_))) return []
    if (/(?:ages?|aged|grades?|class(?:es)?|years?|pages?|rooms?|under|over|numbers?|no\.?)\s*$/iu.test(before)) return []
    if (!sure) {
      if (/^\s*(?:people|guests|dollars|euros|years|percent|x\s*\d|(?:st|street|road|lane|avenue)(?!\p{L})|(?:\p{Lu}\p{L}* )?(?:St|Street|Ave|Avenue|Rd|Road|Lane|Ln|Drive|Way|Place|Row|Square)(?!\p{L}))/u.test(after)) return []
      const said = /(?:^|\s)(?:at|from|until|till|by|starts|begins|opens?|doors|show)\s*$/iu.test(before), whole = !before.trim() && !after.trim()
      if (!alone && !said && !whole && !(to && (/[,\n]\s*$/.test(before) || /day\s*$/iu.test(before)))) return []
      if (/^\s+\p{Lu}\p{Ll}/u.test(after) && !alone) return []
    }
    const zone = ZONE.exec(after)?.[0] ?? ''
    return [{ index: match.index, text: match[0] + zone, zone, from, to: to ?? null, sep: sep ?? null }]
  }).reduce((all, time) => {
    // ("10am PT / 1pm ET" is one time, said for two places: another one takes the place of both)
    const last = all.at(-1), between = last && words.slice(last.index + last.text.length, time.index)
    if (last?.zone && time.zone && /^(?: ?[/|] ?| \(| or )$/i.test(between)) last.text += `${between}${time.text}${/\($/.test(between) && words[time.index + time.text.length] === ')' ? ')' : ''}`
    else all.push(time)
    return all
  }, [])
}

// ---- a day ------------------------------------------------------------------------------------------------------------------
const WEEKDAY = '(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day'
const MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\\.?'
const SHORT_DAY = '(?:Mon|Tues?|Wed|Thu(?:rs?)?|Fri|Sat|Sun)\\.?'
const FULL = `(?:(?<weekday>${WEEKDAY}|${SHORT_DAY}),? (?:the )?)?(?:${MONTH} \\d{1,2}(?:st|nd|rd|th)?(?!\\d|[:.]\\d)(?: ?(?:to|and|&|–|-) ?(?:${MONTH} )?\\d{1,2}(?:st|nd|rd|th)?(?![\\d:.]|\\s?[ap]\\.?m))?|\\d{1,2}(?:st|nd|rd|th)? (?:of )?${MONTH})(?!\\p{L})(?<year>,? 20\\d\\d)?`
const DAYS = new RegExp(`(?<![\\p{L}\\p{N}])(?:${FULL}|(?:(?:every|each|this|next) )?(?<only>${WEEKDAY})(?:,? the \\d{1,2}(?:st|nd|rd|th)|s?(?:,? (?:to|through|and|&|-|–) ${WEEKDAY}s?)?))(?![\\p{L}\\p{N}])`, 'giu')
const BEFORE_REPLY = /(?:by|before|until|no later than)(?: (?:on|the))?\s*$/iu
// ("Wren and Otis wed June 5" is no Wednesday)
const unwed = (match) => { const [verb] = /^wed (?=\S)/.exec(match[0]) ?? []; return verb ? Object.assign([match[0].slice(verb.length)], { index: match.index + verb.length, groups: { ...match.groups, weekday: undefined } }) : match }
// "May 6, 7, 8", "June 7-11, 14-18", "Thursday to Saturday May 6, 7, 8": on a page the whole list is the day, as it is where it was said
const wholeList = (text) => {
  const lists = /\d[^\n]*[,&]|(?:day|[a-z]{3}\.?) [^\n]*\d[^\n]*,/iu.test(text) ? daysSaid(text).filter(({ single }) => !single) : []
  return (match) => {
    const end = match.index + match[0].length, list = !match.groups.only && lists.find((one) => one.start <= match.index && one.end >= end && one.end - one.start > match[0].length)
    const more = list ? text.slice(list.start, match.index) + text.slice(end, list.end) : ''
    return more && !new RegExp(`(?<!\\p{L})${MONTH}(?!\\p{L})`, 'iu').test(more) ? Object.assign([text.slice(list.start, list.end)], { index: list.start, groups: { ...match.groups, weekday: undefined } }) : match
  }
}
export const daysIn = (text) => [...String(text ?? '').matchAll(DAYS)].map(unwed).map(wholeList(String(text ?? ''))).filter(({ index }) => !BEFORE_REPLY.test(String(text).slice(0, index))).map((match) => ({ index: match.index, text: match[0], weekday: match.groups.weekday ?? null, only: match.groups.only ?? null, year: match.groups.year ?? null }))

// ---- how to reply -----------------------------------------------------------------------------------------------------------
// (tried once from where a word begins, or behind a number or a site it is stuck to, and parted at its first @: long text is read at once)
const EMAIL = /(?:(?<![^\s,;:<>()\d])|(?![a-z\d-]))[^\s,;:<>()][^\s,;:<>()@]*@[^\s,;<>()]+\.[a-z]{2,}/i
const PHONE = /(?<![\d/.:,$€£+-])(?!\d{1,2}[.-]\d{1,2}[.-](?:\d{4}|\d{2}(?![.-]\d)))(?=\(?\+?\d(?:[^\d\n]{0,2}\d){8})(?:\+\d{1,3}(?:[ .-]?\(?\d{1,5}\)?){2,6}|\(?0\d{1,4}\)?(?:[ .-]\d{2,8}){1,4}|0\d{8,11}|\d{3} \d{3} \d{3})(?![\d:/%])|(?<![\d/])(?:\+?\d{1,2}[ .-]?)?(?:\(?\d{3}\)?[ .-]?)?\d{3}[ .-]\d{4}(?!\d)/
// (07700 900123, 020 7946 0958, +44 7700 900123, 06 12 34 56 78, 0221 123456; then 555 0142 and its like)
const SITE = /(?<![\p{L}\d@.-])(?:https?:\/\/)?(?:[a-z\d-]+\.)+(?:com|org|net|shop|co|io|studio|art|cafe|example|de|es|fr|uk|us|edu)(?:\/[^\s,;]*)?(?![\p{L}\d-])/iu
export const CONTACT = new RegExp(`${EMAIL.source}|${PHONE.source}|${SITE.source}`, 'iu')
const ASKS_REPLY = /(?<!\p{L})(?:rsvp|repl(?:y|ies)|respond|let (?:me|us) know|tell (?:me|us)|answer|apply|sign up|book|call|text|ring|phone|e-?mail|write to|contact)(?!\p{L})/iu
// (the verbs in any case, but a name after them only with its capital: "email Ana", never "email the menu")
const anyCase = (words) => words.replace(/(?<!\\)[a-z]/g, (letter) => `[${letter}${letter.toUpperCase()}]`)
const REPLY = new RegExp(`${L}(?:${anyCase('(?:please )?(?:rsvp|regrets(?: only)?|repl(?:y|ies)|respond|apply|sign up|let (?:me|us) know|tell (?:me|us)|answer)')}(?=:? (?:to|by|at|before|with|via|on|no later|\\p{Lu}|\\+?\\d|\\(\\d|[^\\s,]+@))|${anyCase('(?:please )?(?:call|text|ring|phone|e-?mail|contact|write to)')}(?= (?:(?:me|us|(?:my|our) \\p{L}+|\\p{Lu}[\\p{L}'’.-]*)(?: \\p{Lu}[\\p{L}'’.-]*)? )?(?:(?:at|on|by) )?(?:\\+?\\d|\\(\\d|[^\\s,]+@|[\\w-]+\\.[a-z]{2}|\\p{Lu})))`, 'u')
const BY = new RegExp(`(?:,? )?(?:by|before|no later than|until) (?:the )?(?:${FULL.replace('<weekday>', '<w2>').replace('<year>', '<y2>')}|${WEEKDAY}|the end of ${MONTH}|\\d{1,2}(?:st|nd|rd|th))(?![\\p{L}\\p{N}])`, 'iu')

// ---- a place ----------------------------------------------------------------------------------------------------------------
const NOUN = 'church|chapel|cathedral|temple|synagogue|mosque|hall|house|home|barn|park|school|studios?|hotel|gardens?|farm|library|cent(?:er|re)|club|museum|gallery|beach|inn|restaurant|caf[eé]|bar|pub|theat(?:er|re)|vineyard|winery|mill|yard|court|square|pier|lodge|ranch|estate|orchard|market|shop|store|gym|pool|lake|island|bridge|plaza|building|office|kitchen|bakery|boathouse|street|road|lane|avenue|ave|st|rd|hill|drive|way|place|terrace|rooftop|flat|apartment|cafeteria|classroom|field|meadow|woods|cottage|cabin|tent'
const NAMED = new RegExp(`^(?:the )?(?:(?:\\p{Lu}|\\d)[\\p{L}\\d'’.-]* |of |the |de |la |& |and )*(?:\\p{Lu}[\\p{L}'’.-]*)$`, 'u')
const ENDS = new RegExp(`(?<![\\p{L}])(?:${NOUN})(?: \\d+[a-z]?)?$`, 'iu')
export const ADDRESS = /^\d{1,5}[a-z]?(?: (?:North|South|East|West|[NSEW]\.?))? \p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*)*(?:,? .{1,60})?$/u
const NO_PLACE = /^(?:(?:the|a|an|my|our) )?(?:(?:very |top |bottom )?(?:left|right|top|bottom|middle|cent(?:er|re)|corner|side|back|front|edge|end|start|beginning|page|background|foreground|foot|headline|title|names?|words|text|other|same|next|first|second|third|last|story|post|poster|card|invitation|flyer|photo|picture|drawing|date|time)|morning|afternoon|evening|night|moment|way|style|color|mood|spanish|french|german|english|italian|bold|italics?|capitals|caps|uppercase|lowercase|fire|sale|time|hold|it|this|that|them|us|me|all|least|once|first|last|home page)(?!\p{L}|['’])/iu
const PREP = /^(?:in|at|on|near|by|under|behind|inside|outside|next to|around the corner from)\s+(?=\S)/iu
/**
 * A place as people say one: { text }, "in the orchard" as "The orchard", or null. sure: they said that it is the place. stated: as
 * "the place is …", which may as well say what they think of it. What is plainly that is no place; what may be is asked about.
 */
function placeIn(said, sure, stated) {
  const words = said.trim().replace(/[,;]$/, '').replace(/(?<=\S),? (?:now|instead|then)$/u, ''), bare = words.replace(PREP, '')
  // ("near the river" is not the river)
  const near = /^(?:near|by|under|behind|outside|next to|around the corner from) /iu.test(words) ? words.slice(0, words.length - bare.length) : ''
  if (!bare || bare.length > 90 || /["“”?!]/.test(bare) || /^(?:wrong|not|incorrect|right|fine|good|ok(?:ay)?|missing|different|too|changed)(?!\p{L})/iu.test(bare) && !/^\p{L}+ \p{Lu}/u.test(bare)) return null
  if (isRemark(words) || isRemark(bare)) return null
  if (!sure && (NO_PLACE.test(bare) || /(?<!\p{L})(?:is|are|has|have|will|and then)(?!\p{L})/iu.test(bare))) return null
  const [first, ...rest] = bare.split(/\s*,\s*/)
  const named = ADDRESS.test(bare) || (NAMED.test(first) && ENDS.test(first)) || (/^(?:the|our|my|his|her|their) (?:[\p{L}'’-]+ ){0,3}[\p{L}'’-]+$/iu.test(first) && !/(?<!\p{L})(?:for|to|with|from)(?!\p{L})/iu.test(first) && ENDS.test(first)) || /^\p{Lu}[\p{L}.-]*(?: \p{Lu}[\p{L}.-]*)?['’]s?(?: \p{Ll}+)?$/u.test(first) && bare !== words
  if (!sure && !named && !(bare !== words && !/^(?:by|on) /i.test(words) && /^(?:(?:the|our|my) \p{L}|\p{Lu})/u.test(bare))) return null
  // a name and its address are two lines, as a design sets them
  return { text: capital(rest.length && !/^\d/.test(first) && ADDRESS.test(rest[0]) ? `${first}\n${rest.join(', ')}` : near + bare), ...(sure && stated && !named && !isWritten(words) && { ask: true }) }
}

// ---- reading a sentence -----------------------------------------------------------------------------------------------------
const QUIET = one('(?:(?:i |we )?(?:have |there[\'’]?s |there is )?(?:no|not a?) (?:date|day|time|place|idea|reply|rsvp|address|location)(?:,? (?:yet|set|fixed|needed|for now|thanks))?|not (?:yet|now|sure|decided|known)(?: yet)?|(?:i |we )?(?:don[\'’]?t|do not) (?:know|have (?:one|it|that|a (?:date|time|place)))(?: (?:yet|when|where|the (?:date|day|time|place)))*|tbd|tba|to be (?:decided|announced)|undecided|(?:maybe )?later|skip(?: (?:it|this|that))?|none|nothing(?: (?:else|more))?|leave (?:it|that|them) (?:off|out)|that[\'’]?s (?:all|it|fine)|no need)')
const START = '(?:starts?|begins?|kicks? off|opens?)', END = '(?:ends?|finish(?:es)?|closes?|is over|are over|wraps? up)'
const OF = `(?<of>it|we|they|(?:the |our )?(?!what|who|when|where|page|change|make|move|set|add|put)[\\p{L}-]+(?: (?!is|are|starts?|begins?|opens?|ends?|closes?|at|on|in)[\\p{L}-]+)?)`
const LEADS = [
  // "date: June 12", "new time 4 pm"
  ['day', /^(?:(?:the |our )?(?:new )?(?:date|day|when):|new (?:date|day)(?= ))/iu], ['time', /^(?:(?:the |our )?(?:new )?(?:time|hours):|new (?:time|hours)(?= ))/iu],
  ['place', /^(?:(?:the |our )?(?:new )?(?:place|venue|location|address|where):|new (?:place|venue|location|address)(?= )|address(?= \d))/iu],
  ['any', /^(?:(?:it|that|(?:the|our) (?:date|day|party|wedding|event|show|sale|dinner|meeting))(?:['’]s| is| was| has| has been)? (?:now |been )?)?(?:moved|postponed|rescheduled|pushed(?: back)?|brought forward) to(?= )/iu],
  // "we are open until 5 now"
  ['time', /^(?:(?:we|it|they)(?:['’](?:re|s)| are| is)? )?(?:now )?(?<way>open)(?: now)?(?= (?:until|till|til) )/iu],
  ['time', new RegExp(`^${OF}(?:['’]s)? (?:now |actually |really )?(?<way>${START}|${END}|goes(?: on)?|lasts?|runs?)(?: now)?(?=$|[ ,])`, 'iu')],
  ['time', /^(?:the )?(?<way>start(?:ing)?|end(?:ing)?|opening|closing)(?: time)? (?:is|at|should be)(?: now)?/iu], ['time', /^(?<way>starts|begins|opens?|ends|closes?|finishes)(?: now)?(?: at)?(?= (?:\d|noon|midnight|half|quarter))/iu],
  ['time', /^(?:change|move|set|make|push|bring|put|update|fix|correct) (?:the |our )?(?:(?<way>start(?:ing)?|end(?:ing)?|opening|closing) ?)?(?:time|start|end|hours?)(?: (?:of|for) (?:the |our )?(?<of>[\p{L}-]+))? (?:to|at|as|back to|up to)(?= )/iu],
  ['time', /^(?:the |our )?(?:new |right |correct )?(?:time|hours) (?:is|are|should be|will be)(?: now)?/iu],
  ['day', /^(?:change|move|set|make|push|bring|put|update|fix|correct) (?:the |our )?(?:date|day|wedding|party|event|dinner|shower|meeting|sale|show|concert|celebration) (?:to|as|for|on|back to|up to)(?= )/iu],
  ['day', /^(?:the |our )?(?:new |right |correct )?(?:date|day) (?:is|should be|will be)(?: now)?/iu],
  ['place', /^(?:change|move|set|make|update|fix|correct) (?:the |our )?(?:place|venue|location|address|where|pub|bar|church|chapel|hall|restaurant|caf[eé]|hotel|school|gym|club|park) (?:to|as)(?= )/iu],
  ['place', /^(?:the |our )?(?:new |right |correct )?(?:place|venue|location|address) (?:is|should be|will be)(?: now)?(?: (?:in|at|on)(?= ))?/iu],
  ['reply', /^(?:change|set|make|update|fix|correct) (?:the |our )?(?:reply|rsvp|contact|phone|number|phone number|email|website)(?: line| address)? (?:to|as)(?= )/iu],
  ['contact', /^(?:(?:the |our |my )?(?:new |right |correct )?(?:phone|number|phone number|email|website)(?: address)? (?:is|should be|will be)(?: now)?|(?:(?:the |our |my )(?:new )?|new )(?:phone|number|phone number|email|website)(?: address)?:?(?= \S*[\d@.])|(?:phone|number|phone number|e-?mail|website)(?: address)?:(?= ))/iu],
  ['reply', /^(?:the |our |my )?(?:new |right |correct )?(?:reply|rsvp|contact)(?: line)? (?:is|should be|will be|should say)(?: now)?/iu],
  ['names', /^(?:change|set|make|update|fix|correct) (?:the |our |their )?(?:names|couple) (?:to|as)(?= )/iu],
  ['names', /^(?:the |our |their )?(?:new |right |correct )?(?:names|couple) (?:is|are|should be)(?: now)?/iu],
  ['any', /^(?:move|change|make|set|push|bring|switch) (?:it|that|this) (?:to|for|on|at|back to|up to)(?= )/iu],
  ['any', /^make (?:it|that)(?= )/iu],
  ['any', new RegExp(`^${OF} (?:is|are|will be|should be|takes place|happens|must be|has to be|needs to be)(?: now| actually| going to be)?(?: held)?`, 'iu')],
  ['any', /^(?:it|that)['’]s(?: now| actually| going to be)?/iu], ['any', /^we['’]re(?: now)?/iu],
  ['any', new RegExp('^(?<of>doors|dinner|lunch|brunch|breakfast|drinks|ceremony|reception|show|music)(?= at )', 'iu')],
]
const GENERIC = /^(?:it|this|that|we|they|now|party|event|start|starting|time|wedding|ceremony|shower|birthday|celebration|gathering|open day|meeting|sale|day|night|evening|bake sale|yard sale)$/iu
const whose = (of) => { const word = String(of ?? '').toLowerCase().replace(/^(?:the|our) /, '').trim(); return !word || GENERIC.test(word) ? null : word }
const JOINS = /^(?:[\s,;.:–-]|(?:and|also|plus|but|on|at|from|for|starting|the date is|the time is|it['’]s|it is|now|instead|please|sharp|onwards?)(?![\p{L}'’]))+|(?:[\s,;.:–-]|(?<![\p{L}])(?:the|and|also|on|at|from|now|instead|please|sharp|onwards?))+$/giu
const trimmed = (words) => { let was, now = words; do { was = now; now = now.replace(JOINS, '') } while (now !== was); return now }
const NAME = "\\p{Lu}[\\p{L}'’.-]*(?: \\p{Lu}[\\p{L}'’.-]*){0,3}"
const PAIR = new RegExp(`^(${NAME}) (?:and|&|\\+|y|und|et) (${NAME})$`, 'u')

/** "its in the cafeteria now", "hes turning 8": the apostrophe a phone leaves out, where the next word shows it was meant. */
export const typed = (text) => String(text ?? '').replace(/^(\s*(?:(?:no|oh|and|also|actually|sorry|ok|okay)[, ]+)*)(it|he|she|that)s (?=(?:\d|at|in|on|now|not|from|going|the|called|spelled|starting|moved|turning|with|for|by|noon|midnight|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?!\p{L})|\p{Lu}|\d|(\p{L}+) not )/iu, "$1$2's ")
  // "not the orchard, the barn", "not Otis, Otto": the same as "it's the barn, not the orchard"
  .replace(/^\s*(?:no,? )?(?:it['’]?s |it is )?not ((?:(?:at|on|in|with|for|from) )?[^,;."“”]{2,40})[,;] ?(?:(?:it['’]?s|but|it is) )?(?!(?:not|and|or|please|thanks|just|yet|now|sure|sorry)(?!\p{L}))([^,;"“”]{2,60})$/iu, "it's $2 not $1")
  // ("half 2" is half past two)
  .replace(/(?<=(?:^|\s)(?:at|to|from|until|till|is|it['’]?s) )half (?=(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?!\p{L}|\d|[:.%]))/giu, 'half past ')
  .replace(/^(\s*(?:please )?)(?:make|have) (it|the \p{L}+) (start|begin|end|open|close|finish) (?=at |on |by |\d)/iu, '$1$2 $3s ')
const DAY_FIRST = new RegExp(`(?<!\\d)\\d{1,2}(?:st|nd|rd|th)? (?:of )?${MONTH}(?!\\p{L})`, 'iu'), A_MONTH = new RegExp(`(?<!\\p{L})${MONTH}(?!\\p{L})`, 'iu')
/** "Monday, March 15, 2027" the way whoever says "15 March" writes it: "Monday, 15 March 2027". */
export const dayFirst = (line) => String(line).replace(/^(\p{L}+, )?(\p{L}+) (\d{1,2})(?:, (\d{4}))?$/u, (all, weekday = '', month, day, year) => `${weekday}${day} ${month}${year ? ` ${year}` : ''}`)
export const isDayFirst = (words) => DAY_FIRST.test(String(words))
/** What a sentence says of a page's facts, or null when any of it is something else. */
export function readFacts(said, now = new Date()) {
  const text = typed(said)
  // "can you change the time to 5?" asks for it; "is it at 5?" asks about it
  let words = String(text ?? '').replace(/\s+/g, ' ').trim().replace(/^(?:(?:can|could|would|will) you (?:please )?)(.+?) ?\?$/iu, '$1')
  // "the address is wrong, it's 41 Canal Street"
  // "we changed the venue to Oak Barn"
  words = words.replace(/^(?:we|i)(?:['’]ve| have)?(?: had to| just)? (change|move)d? (?=(?:(?:the|our) \p{L}+|it) to )/iu, '$1 ')
  words = words.replace(/^((?:the|our|my) [\p{L} ]{3,20}? is) (?:wrong|not right|incorrect)[,;.:–-]* (?:it|that)(?:['’]?s| is| should be) /iu, '$1 ')
  if (!words || words.length > 200 || /[?"“”]|(?<!\p{L})(?:not (?!yet|sure|decided|known|a |now)|instead of)/iu.test(words)) return null
  words = words.replace(/[.! ]+$/, '')
  if (QUIET.test(words)) return { quiet: true }
  words = words.replace(/^(?:(?:ok|okay|sure|yes|yeah|yep|and|also|well|actually|sorry|oh|hi|hello|please|so|no|then|now)(?:[, ]+)(?=\S))+/iu, '').replace(/(?:,? (?:please|thanks|thank you|instead|now))+$/iu, '').replace(/^(?:(?:can|could) you |you can )/iu, '')
  if (QUIET.test(words)) return { quiet: true }
  words = words.replace(new RegExp(`(${MONTH}) the (?=\\d)`, 'iu'), '$1 ')
  // ("actually sunday 21st")
  words = words.replace(new RegExp(`${L}(${WEEKDAY}),? (\\d{1,2}(?:st|nd|rd|th))${R}(?!,? (?:of )?${MONTH})`, 'iu'), '$1 the $2')
  // "it starts at 3 and ends at 5" is from 3 to 5
  words = words.replace(new RegExp(`(?<=${CLOCK}),? (?:and|but) (?:it )?(?:${END}|goes(?: on)?)(?: (?:at|by|until|till))? (?=${CLOCK})`, 'iu'), ' to ')
  words = words.replace(/^(?:(?:the|our|my) )?(?:web ?site|web address|site) (?=\S+\.\p{L}{2,}\S*$)/iu, 'add website ')
  // (a website or a number is put where the page has room for it)
  words = words.replace(/^((?:add|put|write|include) .*\S*[\d@.]\S+) at the (?:very )?(?:bottom|top|end)$/iu, '$1')
  let expect = null, way = null, of = null, stated = false, own = false // own: a number or an address that is said to be one, beside whatever else the page gives
  const A_CONTACT = /(?:phone|number|e-?mail|website|web address|site)(?!\p{L})/iu
  words = words.replace(/^(?:add|put(?: on| in)?|write|say|include|note)(?: (?:that|on|in))?:? (?=(?:the |our |a )?(?:date|day|time|place|address|location|venue|reply(?: line)?|rsvp|phone(?: number)?|e-?mail|website|web address|site)?(?:[:, ]|$)|\S*[\d@.]\S+$)/iu, () => { expect = 'add'; own = true; return '' })
  if (expect) words = words.replace(/^(?:the |our |a )?(date|day|time|place|address|location|venue|reply(?: line)?|phone(?: number)?|e-?mail(?: address)?|website|web address|site)(?: (?:on|to) (?:it|this|there|the (?:page|invitation|flyer|poster|card|design)))?[:, ]+(?=\S)(?!(?:under|below|above|beside|next|for|to|on|in) (?:the|it|this)(?!\p{L})|(?:line|number|address)(?!\p{L}))/iu, (all, named) => { expect = /date|day/i.test(named) ? 'day' : /time/i.test(named) ? 'time' : /reply|phone|mail|web|site/i.test(named) ? 'reply' : 'place'; return '' }).replace(/ (?:to|on) (?:it|the page|this|the (?:invitation|flyer|poster|card|design))$/iu, '')
  for (const [kind, pattern] of LEADS) {
    const match = pattern.exec(words)
    if (!match) continue
    const after = words.slice(match[0].length)
    if (after && !/^[ ,]/.test(after)) continue
    // ("the wedding of Ana and Luis is on June 5" says more than a day: what it is of is read by nobody here)
    own = A_CONTACT.test(match[0])
    stated = /(?<!\p{L})(?:is|should be|will be)(?!\p{L})/iu.test(match[0])
    expect = kind; way = match.groups?.way?.toLowerCase() ?? null; of = match.groups?.of ?? null
    words = after.trim()
    break
  }
  if (!words) return null
  const out = {}
  if (expect === 'names') { const pair = PAIR.exec(words); return pair ? { names: [pair[1], pair[2]] } : null }

  // how to reply: to the end of what they said, but for a day, a time or a place said after it
  const reply = REPLY.exec(words)
  if (reply) {
    const lead = words.slice(0, reply.index), clauses = words.slice(reply.index).split(/(?<=\S)\s*[,;]\s*(?=\S)/), tail = []
    while (clauses.length > 1 && !/^(?:by|before|to|at \S+@|or|call|text|email|no later)(?!\p{L})/iu.test(clauses.at(-1))) {
      const more = readFacts(clauses.at(-1), now)
      if (!more || more.quiet || more.reply || more.names) break
      tail.unshift(clauses.pop())
    }
    const line = clauses.join(', ').trim()
    // ("put the RSVP on two lines")
    if (isRemark(line.replace(/^(?:please )?\p{L}+(?: (?:me|us))?:? /iu, ''))) return null
    out.reply = { text: capital(line).replace(/^rsvp(?!\p{L})/iu, 'RSVP'), contact: CONTACT.exec(line.replace(BY, ''))?.[0] ?? /(?:to|with|at|call|text|email|contact|tell|know) ((?:(?:Mr|Mrs|Ms|Dr)\.? )?\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*)*)$/iu.exec(line.replace(BY, ''))?.[1] ?? null, by: BY.exec(line)?.[0].replace(/^,? /, '') ?? null }
    words = [lead, ...tail].join(' ')
    words = trimmed(words)
    if (!words) return out
  } else if (CONTACT.test(words)) {
    // a number or an address on the web by itself is where to reply
    const [contact] = CONTACT.exec(words), rest = trimmed(words.replace(contact, ' ').replace(BY, ' ').trim())
    if (rest && !['reply', 'contact'].includes(expect)) return null
    return { reply: { ...(rest && { text: capital(words) }), contact, by: BY.exec(words)?.[0].trim() ?? null, ...(own && { own }) } }
  } else if (expect === 'contact') return null
  // ("the reply line is hard to read", "put the phone number at the bottom")
  else if (expect === 'reply') return words.length <= 100 && !isRemark(words) ? { reply: { text: capital(words), ...((stated || PREP.test(words)) && !isWritten(words) && { ask: true }), contact: null, by: BY.exec(` ${words}`)?.[0].trim() ?? null } } : null

  // the day
  if (expect !== 'place') {
    const none = noDay(words)
    if (none) return { day: { none } }
    // ("it's on Wednesdays now")
    if (new RegExp(`^(?:on )?${WEEKDAY}s$`, 'iu').test(words)) { const line = capital(words.replace(/^on /iu, '').toLowerCase()); return { ...out, day: { line, bare: line, full: false, year: null } } }
    const day = dayIn(words, now)
    // ("the sale ends March 13": the day it starts is another one)
    if (day && /^(?:end|finish|clos|wrap|is over|are over)/.test(way ?? '')) return null
    if (day) {
      const weekday = new RegExp(`${L}(?:on )?(?:${WEEKDAY}|${SHORT_DAY})${R},?`, 'iu').exec(words)
      const at = words.indexOf(day.said), year = /^,? (20\d\d)(?!\d)/.exec(words.slice(at + day.said.length))?.[1] ?? /20\d\d/.exec(day.said)?.[0] ?? null
      const full = day.iso !== null || /\d/.test(day.line)
      // (a day of ours is worked out from the calendar of the year they said)
      const dated = year && full ? dayIn(words, new Date(Number(year), 0, 1)) ?? day : day
      const line = dated.other ? dated.line.replace(/^\p{L}+, /u, '') : dated.line
      out.day = { line, bare: dated.line.replace(/^\p{L}+, /u, ''), full, year, ...(DAY_FIRST.test(day.said) ? { order: / of /i.test(day.said) ? 'of' : 'day' } : A_MONTH.test(day.said) && { order: 'month' }), ...(/\p{L}{3}/u.test(day.said) && !A_MONTH.test(day.said) && full && /\d/.test(day.said) && !/(?:st|nd|rd|th)$/i.test(day.said) && { theirs: day.said }), ...(dated.other && { other: dated.other }), ...(dayDoubt(dated) && { doubt: dayDoubt(dated) }) }
      words = words.slice(0, at) + ' ' + words.slice(at + day.said.length).replace(/^,? 20\d\d/, '')
      if (full && weekday) words = words.replace(new RegExp(`${L}(?:on )?(?:${WEEKDAY}|${SHORT_DAY})${R},?`, 'iu'), ' ')
      words = trimmed(words.replace(/\s+/g, ' '))
      if (!words) return out
    }
  }

  // the time
  if (expect !== 'place') {
    const [time, ...others] = timesIn(words, true)
    if (time) {
      const lead = words.slice(0, time.index), told = expect === 'time' || expect === 'any' || expect === 'add' || /(?:^| )(?:at|from|until|till|by) *$/iu.test(lead) || Boolean(out.day) || time.to
      const loose = expect === null && words === time.text
      const sure = Boolean(time.zone) || /noon|midnight|\d[:.]\d\d|past|quarter|o['’]clock|m\.?$|morning|afternoon|evening|night/iu.test(time.text)
      if (others.length || !(told || sure || loose)) return null
      const ends = /^(?:end|finish|clos|is over|are over|wrap)/.test(way ?? '') || /(?:^| )(?:until|till)\s*$/iu.test(lead) || /^(?:goes|lasts?|runs?)/.test(way ?? '') && /(?:until|till|to)\s*$/iu.test(lead)
      out.time = { ...(time.to ? { from: time.from, to: time.to } : ends ? { to: time.from } : { from: time.from }), ...(time.zone && { zone: time.zone }), ...(whose(of) && { of: whose(of) }), ...((way || /^(?:at|from)/iu.test(lead) && !(of && /^at/i.test(lead))) && !time.to && { side: true }), ...(onTheDot(text) && { sharp: onTheDot(text) }), ...(!time.to && !ends && !clockOf(time.from)?.half && saysHalf(text, time.from)) }
      words = trimmed(`${lead.replace(/(?:^| )(?:at|from|until|till|by)\s*$/iu, ' ')} ${words.slice(time.index + time.text.length)}`.replace(/\s+/g, ' '))
      // ("three", and nothing else: only when a time is what the page is without)
      if (loose && !told && !sure) out.loose = true
      if (!words) return out
    } else if (expect === 'time') return null
  }
  if (expect === 'day' && !out.day && !out.time) return null
  if (of && whose(of) && !out.time) return null

  // and where ("Rooftop, 6 pm, free parking": what is left on both sides of a day or a time is more than a place)
  if (/,\s*,/.test(words)) return null
  const place = placeIn(words, expect === 'place', stated || own && PREP.test(words))
  if (!place || (way && !out.time)) return null
  return { ...out, place }
}

// ---- finding one on a page --------------------------------------------------------------------------------------------------
const sizeOf = (o) => Number(o.fontSize) || 12
const partIs = (o, names) => new RegExp(`^(?:${names})$`, 'iu').test(String(o.partName ?? '').trim())
export const isReply = (o) => partIs(o, 'reply|rsvp|contact|phone') || new RegExp(`^\\s*(?:please )?${ASKS_REPLY.source}`, 'iu').test(wordsOf(o)) && (CONTACT.test(wordsOf(o)) || BY.test(wordsOf(o)) || / to /.test(wordsOf(o)))
const PART_OF_IT = /(?<!\p{L})(?:dinner|lunch|brunch|breakfast|supper|drinks|cake|dancing|speeches|doors|show|reception|music|after-?party)(?: (?:open|opens|starts|begins|is|are))?(?: at| from|:)? $/iu
const worded = (page) => page.parts.filter((o) => kindOf(o) === 'words')

// (a day or a time that a narrow line broke in two is still one: "Saturday January\n30", "at 5\npm")
const SPLIT = new RegExp(`(?<=(?<!\\p{L})${MONTH})\\n(?=\\d{1,2}(?:st|nd|rd|th)?(?![\\d:.]| ?[ap]\\.?m))|(?<=\\d)\\n(?=[ap]\\.?m(?!\\p{L}))`, 'giu')
/** A headline is broken where it fits, "this\nFriday": one line to read, each letter where it was. What a day or a time is written under is a line of its own. */
const lineOf = (o) => (partIs(o, 'title|what|name|words') ? String(o.text ?? '').replace(/\n/g, ' ') : String(o.text ?? '').replace(SPLIT, ' '))
/** Every time on a page: [{ o, index, text, from, to, sep, part }]. part: it is a part of the day's ("Dinner at 7"). */
export function timesOn(page) {
  // (a number by itself is a price or a score, unless its part is the time)
  const maybe = (o) => !isReply(o) && !/^(?:price|dish)(?: \d+)?$/i.test(o.partName ?? '') && (partIs(o, 'time|hours') || !/^\s*\d+(?:[.,]\d+)?\s*$/.test(o.text))
  return worded(page).filter(maybe).flatMap((o) => timesIn(lineOf(o), partIs(o, 'time|hours')).map((time) => ({ ...time, o, part: PART_OF_IT.test(String(o.text).slice(0, time.index)) }))).sort((a, b) => partIs(b.o, 'time|hours') - partIs(a.o, 'time|hours') || sizeOf(b.o) - sizeOf(a.o))
}
// ("Six Sunday buns", "our Friday quiz": the weekday says which buns. "Sunday at 4", "Friday night" and "Fridays from 6" are when)
const WHEN = /^\s+(?!(?:at|from|to|until|till?|through|thru|and|or|mornings?|afternoons?|evenings?|nights?|noon|midnight|only|in|on|by|is|are|we|you|with|for|the|this|next|after|before|starts?|starting|doors)(?!\p{L}))\p{Ll}/u
const isWhich = ({ o, index, text, only }) => Boolean(only) && !partIs(o, 'day|date') && WHEN.test(lineOf(o).slice(index + text.length))
/** Every day on a page, but for the one to reply by. dated: without a weekday that only says which one something is, whose place no date takes. */
export const daysOn = (page, { dated = false } = {}) => worded(page).filter((o) => !isReply(o)).flatMap((o) => daysIn(lineOf(o)).map((day) => ({ ...day, o }))).filter((day) => !dated || !isWhich(day)).sort((a, b) => partIs(b.o, 'day|date') - partIs(a.o, 'day|date') || Boolean(a.only) - Boolean(b.only) || sizeOf(b.o) - sizeOf(a.o))
/** The one meant of several: the part that is named for it, else the only one, else the one written larger. */
export function meantOf(found, names) {
  if (!found.length) return null
  const [first, ...rest] = found, others = rest.filter((other) => same(other.text) !== same(first.text))
  if (!others.length || partIs(first.o, names) && !others.some(({ o }) => partIs(o, names)) || sizeOf(first.o) > sizeOf(others[0].o) * 1.02 || (first.only === null && others.every(({ only }) => only))) return first
  return { several: found }
}
/** Where a page says it is: { o, index, text }, the lines of its place, or null. */
export function placeOn(page) {
  const all = worded(page).filter((o) => !isReply(o)), named = all.filter((o) => partIs(o, 'place|venue|location|address|where'))
  const free = (o) => {
    // the lines of the note that are no day and no time
    const lines = String(o.text).split('\n'), own = lines.filter((line) => !daysIn(line).length && !timesIn(line).length && !CONTACT.test(line))
    if (!own.length || own.length < lines.length && !lines.join('\n').includes(own.join('\n'))) return null
    const text = own.join('\n')
    return { o, index: String(o.text).indexOf(text), text }
  }
  if (named.length === 1) return free(named[0])
  if (named.length > 1) return { several: named.map((o) => ({ o, index: 0, text: String(o.text) })) }
  // ("In the orchard", "The orchard", as an agent writes a place: the biggest words of a page are what it is about)
  const biggest = Math.max(...all.map((o) => Number(o.fontSize) || 0)), under = (o) => (Number(o.fontSize) || 0) < biggest && !partIs(o, 'title|what|name|names|team|school|host')
  const seen = all.filter((o) => { const words = wordsOf(o); return /^(?:in|at) (?:the|our|my|\p{Lu})/u.test(words) || (under(o) && !new RegExp(MONTH, 'iu').test(words) && (/^(?:In|At) (?:the|our|my|\p{Lu})[^.!?]{1,40}$/u.test(words) || (/^The [^.!?,]{2,30}$/u.test(words) && ENDS.test(words)))) || ADDRESS.test(words) || (NAMED.test(words) && ENDS.test(words) && !partIs(o, 'title|what|name|team|school|host')) })
  return seen.length === 1 ? free(seen[0]) : seen.length ? { several: seen.map((o) => ({ o, index: 0, text: String(o.text) })) } : null
}
// (what stands right behind the day or the time: "8 willow way", "The Red Lion", "st marys school"; or anywhere behind an "at")
const INSIDE = [new RegExp(`(?<![\\p{L}\\d])\\d{1,5}[a-z]? (?:[\\p{L}'’.-]+ ){1,3}(?:${NOUN})(?!\\p{L})`, 'iu'), /(?<!\p{L})The(?: \p{Lu}[\p{L}'’-]*)+/u, new RegExp(`^\\W*(?:at |in )?(?<name>(?:[\\p{L}'’.-]+ ){0,3}(?!(?:st|way|home|place|drive)(?!\\p{L}))(?:${NOUN}))(?!\\p{L})`, 'iu')]
/** Where it is, as one line says it among its day or time and other words: the words themselves, or null. */
export function placeInside(page) {
  for (const o of worded(page).filter((one) => !isReply(one))) {
    const text = String(lineOf(o)), hits = [...daysIn(text), ...timesIn(text)]
    if (!hits.length) continue
    const first = Math.min(...hits.map(({ index }) => index)), cut = hits.reduce((words, hit) => words.slice(0, hit.index) + '|'.repeat(hit.text.length) + words.slice(hit.index + hit.text.length), text)
    const near = /(?<!\p{L})at (?<name>(?:the |our |my )?\p{Lu}[^|,.\n]{1,40}?)(?= *(?:[|,.\n]|on \||$))/u.exec(cut.slice(0, first + 1))
    if (near) return near.groups.name.trim()
    for (const piece of cut.slice(first).split(/\|+/)) for (const pattern of INSIDE) { const found = pattern.exec(piece); if (found) return (found.groups?.name ?? found[0]).trim() }
  }
  return null
}
const KINDS = [EMAIL, PHONE, SITE]
/** Whether a text gives a number, an e-mail address or a website of the kind this one is. */
export const sameKind = (text, contact) => KINDS[contactKind(contact)]?.test(text) ?? false
const contactKind = (text) => KINDS.findIndex((kind) => kind.test(text ?? ''))
/** The e-mail addresses, numbers or web addresses on a page, of one kind (0, 1, 2): [{ o, index, text }]. */
const contactsOn = (page, kind) => worded(page).flatMap((o) => { const match = KINDS[kind]?.exec(o.text), first = match && contactKind(match[0]) === kind ? match : null; return first ? [{ o, index: first.index, text: first[0] }] : [] })
/**
 * One thing a page says, as somebody names it to take it away ("the address", "the phone number"): [{ o, index, text }], the words
 * of it alone, though they share a line. A line that says how to reply goes whole: "RSVP to by May 1" is no line.
 */
export function pieceOn(page, piece) {
  if (piece === 'time') return timesOn(page)
  if (piece === 'day') return daysOn(page)
  if (piece === 'place') { const found = placeOn(page); return !found ? [] : found.several ?? [found] }
  return contactsOn(page, { email: 0, phone: 1, website: 2 }[piece]).map((one) => (isReply(one.o) && ASKS_REPLY.test(wordsOf(one.o)) ? { o: one.o, index: 0, text: String(one.o.text) } : one))
}
/** Whether a page gives its numbers and addresses by themselves, as a business card does, with no word to reply. */
export const bareContacts = (page) => !askingOn(page).length && KINDS.some((_, kind) => contactsOn(page, kind).length)
/** The lines that ask for a reply, or are the place for one: not a number or an address that stands by itself. */
const askingOn = (page) => worded(page).filter((o) => (partIs(o, 'reply|rsvp') || isReply(o)) && (ASKS_REPLY.test(wordsOf(o)) || partIs(o, 'reply|rsvp') && CONTACT.exec(wordsOf(o))?.[0] !== wordsOf(o)))
/** The line that says how to reply: { o, index, text }, or null. contact: what is said instead, so that an e-mail address never takes the place of a phone number that stands by itself; own: "the email is …", beside a line to call. */
export function replyOn(page, contact = null, own = false) {
  const kind = contactKind(contact), asks = askingOn(page)
  if (kind >= 0 && !asks.length) { const found = contactsOn(page, kind); return found.length === 1 ? found[0] : found.length ? { several: found } : null }
  if (kind >= 0 && own && !asks.some((o) => KINDS[kind].test(wordsOf(o)))) { const found = contactsOn(page, kind); return found.length === 1 ? found[0] : found.length ? { several: found } : null }
  const all = worded(page), named = all.filter((o) => partIs(o, 'reply|rsvp')), seen = named.length ? named : all.filter(isReply), bare = seen.length ? seen : all.filter((o) => CONTACT.test(wordsOf(o)))
  return bare.length === 1 ? { o: bare[0], index: 0, text: String(bare[0].text) } : bare.length ? { several: bare.map((o) => ({ o, index: 0, text: String(o.text) })) } : null
}
/** The line for a number or an address that was given by itself. A website is no one to reply to: it stands alone. */
export const isSite = (contact) => contactKind(contact) === 2
export const replyTo = (contact) => (isSite(contact) ? contact : `Reply to ${contact}`)
/** The reply line with what was said put in: who to, by when, or all of it. */
export function replyAnew(was, said) {
  // (a number by itself stays one: "email priya@nair.example" on a business card)
  if (said.contact && CONTACT.exec(was)?.[0] === was.trim() && /^(?:call|text|ring|phone|e-?mail) \S+(?: \d[\d -]*)?$/iu.test(said.text ?? '')) return said.contact
  if (said.text && said.contact && said.by) return said.text
  const broken = /\n/.test(was), line = was.replace(/\s+/g, ' ')
  const by = BY.exec(line), head = by ? `${line.slice(0, by.index)}${line.slice(by.index + by[0].length)}`.trim() : line
  if (said.contact) {
    // (what they said is the line; the day to answer by stays)
    const old = CONTACT.exec(head)?.[0]
    const next = said.text ?? (old ? head.replace(old, said.contact) : replyTo(said.contact))
    return by && !said.by ? `${next}${broken ? '\n' : ' '}${by[0].replace(/^,? /, '')}` : next
  }
  if (said.by) return `${head}${broken ? '\n' : ' '}${said.by}`
  return said.text
}
/** The two names a page says largest, and the notes they are in: { names, notes }, or null. */
export function pairOn(page) {
  const all = worded(page), most = Math.max(0, ...all.map(sizeOf)), large = all.filter((o) => sizeOf(o) >= most * 0.7).sort((a, b) => Number(a.y ?? a.yPos) - Number(b.y ?? b.yPos) || Number(a.x ?? a.xPos) - Number(b.x ?? b.xPos))
  const text = large.map(wordsOf).join(' '), match = new RegExp(`(${NAME}) (?:and|&|\\+|y|und|et) (${NAME})`, 'u').exec(text)
  // ("Congratulations Ana and Bo": the names, and not what is said to them)
  return match ? { names: [match[1].replace(/^(?:Congratulations|Congrats|Welcome|Dear|Thank You|Happy \p{L}+|Merry \p{L}+),? (?=\p{Lu})/iu, ''), match[2]], notes: large } : null
}
/** Whether a page has a line of the kind of any of these facts. */
export const saysSuch = (page, facts) => Boolean((facts.day && daysOn(page).length) || (facts.time && timesOn(page).length) || (facts.place && placeOn(page)) || (facts.reply && replyOn(page)) || (facts.names && pairOn(page)))
export { same, partIs, capital }
