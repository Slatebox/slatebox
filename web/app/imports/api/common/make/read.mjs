// What a sentence asks for, read by rule in the page as someone types: which of the list's things (list.mjs), at what size, on
// what day, and whether anything is there to put on it. No agent, no request, nothing kept. It only lights a choice up and
// says back what it understood: a sentence it cannot place goes to Ask Slatebox as it stands.
//
//   readMake(text, { tag, now })  → { kinds, size, page, day, noDay, who, brand, ofThis, line }
//   gap(row, read)                → the one thing to ask before it is made, or null
//
// A thing is only named when the sentence asks for it: "a flyer for our open day" is a flyer, "a flyer distribution plan"
// is a plan, and "invite the team to the retro" is a retro. scripts/make-read.test.mjs holds the sentences.
import { datesAsked, sizeAsked } from '../design/request.mjs'
import { SIZES, boxOf, saidSize, sizeOf } from '../design/sizes.mjs'
import { DOOR, MAKE, makeOf } from './list.mjs'

const escaped = (words) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[ -]')
const NAMES = MAKE.flatMap((row) => row.words.map((words) => ({ row, words }))).sort((a, b) => b.words.length - a.words.length)
const NAMED = new RegExp(`(?<![\\p{L}\\d-])(?:${NAMES.map(({ words }, i) => `(?<n${i}>${escaped(words)}(?:e?s)?)`).join('|')})(?![\\p{L}\\d-])`, 'giu')

// What may follow a design's name when the design is the thing asked for: the end, a mark, or a small word. Another noun means
// it only describes that noun ("a poster session", "the invitation list"). In Hebrew and Arabic the small word is the next word's first letter.
const AFTER = /^\s*(?:$|[.,;:!?()"“”&+\n–—]|(?:for|of|with|on|in|at|to|from|about|that|which|saying|says|showing|announcing|using|and|or|plus|by|like|as|please|we|so|para|für|pour|per|zur?|zum|am|von|de|del|di|du|au|avec|con|voor|van|today|tonight|tomorrow|next|this)(?!\p{L})|[לשبل]\p{L}|\d)/iu
// or a day, or a name: "party invitation Dec 20", "birthday invitation Maya turns 6". "Flyer Distribution Plan" is a plan.
const AFTER_DAY = /^\s*(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)(?!\p{L})|(?:sun|mon|tues|wednes|thurs|fri|satur)days?(?!\p{L}))/iu
const AFTER_NAME = /^\s+\p{Lu}[\p{L}'’.-]*/u
const NOUN_AFTER = /^\s+(?:[\p{L}'’-]+\s+){0,3}(?:plans?|lists?|sessions?|campaigns?|boards?|trackers?|ideas?|reviews?|templates?|makers?|tasks?|distribution|budgets?|timelines?|schedules?|checklists?|studio|workflow|process)(?!\p{L})/iu
const follows = (after, words) => AFTER.test(after) || AFTER_DAY.test(after) || (!LOOSE.has(words) && AFTER_NAME.test(after) && !NOUN_AFTER.test(after))
// Words that are often something else: one counts as a design only with an article, a number or a word for it before it, or first.
const LOOSE = new Set(['post', 'story', 'card', 'ad', 'sign', 'cover', 'label', 'labels', 'banner', 'badge', 'announcement', 'award', 'menu', 'ticket', 'program'])
const BEFORE_LOOSE = /(?:^|(?<!\p{L})(?:an?|one|two|three|some|new|social|\d+|our|my|the)(?:\s+(?!blog|forum|epic)[\p{L}\d-]+){0,2}\s*|(?<!\p{L})(?:holiday|jar|wedding|birthday|thank[ -]you|social)\s*)$/iu
// Before a design's name, a word for doing something else with it: sending, tracking or talking about invitations makes none.
// "open late Friday, post for instagram": where it goes says that it is one
const TO_POST = /^\s*(?:for|on|to)\s+(?:(?:our|my|the)\s+)?(?:insta(?:gram)?|ig|facebook|fb|linkedin|whatsapp|tiktok|threads|socials?|social media)(?!\p{L})/iu
// "Harbor Cafe menu. Soup $6, pie $4": two prices after it say that it is one
const PRICED = /(?:[$€£]\s?\d|\d\s?[$€£])[\s\S]*?\p{L}[\s\S]*?(?:[$€£]\s?\d|\d\s?[$€£])/u
const OTHER_WORK = /(?<!\p{L})(?:שלח(?:תי|נו)?|לשלוח|أرسل\p{L}*|send|sent|sending|track|tracking|plan|planning|review|reviewing|schedule|organi[sz]e|collect|sort|count|approve|discuss|distribute|compare|update|fix|manage|who|how|why|user|customer|job|success|back|support|process|run|open|close|assign|feature|epic|about|for|of|to|into|from|on|with|at)(?!\p{L})/iu
// ("a back to school night flyer", "an open mic poster": these words are part of what it is for)
const PART_OF_IT = /(?<!\p{L})(?:back[ -]to[ -]school|open (?:house|day|mic|studio|night|evening|doors)|job fair|support group|(?:run|running) club|(?:fun|color|charity|\d+k) run|meet the \p{L}+|(?:end|start) of (?:the )?(?:year|term|season|school)|celebration of life)(?!\p{L})/giu
const NOT_THIS = { menu: /^\s*of\s+(?:options|choices|services|features|ideas)/i, card: /^\s*for\s+each/i, story: /^\s*(?:points?|map)/i, week: /^\s*ahead/i }
const JOINED = /^(?=.*(?:[,&+/]|(?<!\p{L})(?:and|or|plus|also|then|y|und|et)(?!\p{L})))(?:[\s,&+/]|(?:and|or|plus|also|then|an?|the|one|matching|with|y|und|et)(?!\p{L}))*$/iu

/** The rows a sentence asks for, in the order it names them. */
function kindsIn(text) {
  const found = [...text.matchAll(NAMED)].map((match) => {
    const { row, words } = NAMES[Number(Object.entries(match.groups).find(([, value]) => value !== undefined)[0].slice(1))]
    const start = match.index, end = start + match[0].length, before = text.slice(0, start), after = text.slice(end)
    const design = row.group === 'designs'
    const named = !(NOT_THIS[words] ?? NOT_THIS[row.id])?.test(after) && (!design || (follows(after, words) && !(words === 'invite' && /^\s*(?:for|to)\s+(?:review|comment)/i.test(after))))
    const posts = ['post', 'story', 'ad'].includes(words) && TO_POST.test(after)
    const asked = !design || ((!LOOSE.has(words) || BEFORE_LOOSE.test(before) || posts || (words === 'menu' && PRICED.test(after))) && !OTHER_WORK.test(before.split(posts ? /[.!?\n;,:]/ : /[.!?\n;]/).at(-1).replace(PART_OF_IT, ' ')))
    return { row, start, end, named, asked, design }
  })
  const first = found.find(({ named, asked }) => named && asked)
  if (!first) return []
  const kinds = [first.row]
  let last = first
  // "a post, a story and a poster": each one named right after the last. What the first is about is not a second thing.
  for (const next of found.slice(found.indexOf(first) + 1)) {
    if (!JOINED.test(text.slice(last.end, next.start)) || !next.named) break
    if (!kinds.includes(next.row)) kinds.push(next.row)
    last = next
  }
  return kinds
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAY = `(?:${DAYS.join('|')})`
const WEEKDAY = new RegExp(`(?<!\\p{L})(${DAYS.join('|')})(s?)(?!\\p{L})`, 'iu')
// "every Monday", "Tuesday to Sunday", "next Friday": theirs, as they said it
const WHICH = new RegExp(`(?<!\\p{L})(?:(?:every|each|this|next) ${DAY}|${DAY}s?,? (?:to|through|and|&|-|–) ${DAY}s?)(?!\\p{L})`, 'iu')
const HOLIDAYS = [[/(?<!\p{L})new year['’]?s eve(?!\p{L})/iu, 11, 31], [/(?<!\p{L})new year['’]?s day(?!\p{L})/iu, 0, 1], [/(?<!\p{L})christmas eve(?!\p{L})/iu, 11, 24], [/(?<!\p{L})christmas day(?!\p{L})/iu, 11, 25], [/(?<!\p{L})valentine['’]?s day(?!\p{L})/iu, 1, 14], [/(?<!\p{L})(?:the )?(?:fourth|4th) of july(?!\p{L})/iu, 6, 4]]
const NUMBERS = /(?<![\d./$€£-])(\d{1,2})([/.])(\d{1,2})(?:\2(20\d{2}|\d{2}))?(?![\d/%]|\.\d)/g
const capital = (words) => words.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())
const dated = (year, month, day, said, now, more = {}) => {
  let on = new Date(Date.UTC(year ?? now.getFullYear(), month, day))
  if (year === undefined && new Date(now.getFullYear(), month, day, 23, 59) < now) on = new Date(Date.UTC(now.getFullYear() + 1, month, day))
  return on.getUTCMonth() === month && on.getUTCDate() === day ? { year: on.getUTCFullYear(), month, day, weekday: on.getUTCDay(), said, ...more } : null
}
/** "5/6", "12.6.2027": the month first, as most of our people write it, unless only the other way is a day. alt: the other reading. */
function numbered(text, now) {
  for (const [said, a, mark, b, y] of text.matchAll(NUMBERS)) {
    // "24/7", "half off 1/2", "4.50" and a time are no dates
    if (/^(?:24\/7|[13]\/[234])$/.test(said) || (mark === '.' && !y)) continue
    const year = y ? Number(y.length === 2 ? `20${y}` : y) : undefined, [m, d] = mark === '.' || Number(a) > 12 ? [b, a] : [a, b]
    const date = Number(m) <= 12 && dated(year, Number(m) - 1, Number(d), said, now)
    if (!date) continue
    const other = mark === '/' && Number(a) <= 12 && Number(b) <= 12 && a !== b ? dated(year, Number(b) - 1, Number(a), said, now) : null
    return { ...date, ...(other && { alt: `${MONTHS[other.month]} ${other.day}` }) }
  }
  return null
}
/** "today", "tomorrow", and the days everybody knows. */
function known(text, now) {
  const near = /(?<!\p{L})(today|tonight|tomorrow)(?!\p{L}|['’]s special)/iu.exec(text)?.[1]
  if (near) { const on = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (/^tom/i.test(near) ? 1 : 0)); return dated(on.getFullYear(), on.getMonth(), on.getDate(), near, now) }
  for (const [name, month, day] of HOLIDAYS) { const said = name.exec(text)?.[0]; if (said) return dated(undefined, month, day, said, now, { holiday: true }) }
  return null
}
/**
 * The day they gave: { line: "Friday, September 18", iso, said }, or { line: "Saturday", iso: null } for a weekday alone.
 * other: the weekday they said, when the date falls on another one; alt: the day "5/6" may mean instead; holiday: `said` is a name
 * of its own ("New Year's Eve"), which stays where they said it.
 */
export function dayIn(text, now = new Date()) {
  // ("turns 6 March 3": the 6 is how old she is)
  const words = String(text ?? '').replace(/(?<!\p{L})(?:turns|turning|is) \d{1,3}(?=\s)/giu, (age) => ' '.repeat(age.length))
  const [named] = datesAsked(words, now), date = named ?? numbered(words, now) ?? known(words, now)
  const own = WEEKDAY.exec(words), which = WHICH.exec(words)?.[0]
  if (date) {
    const weekday = DAYS[date.weekday], on = `${MONTHS[date.month]} ${date.day}`
    const till = /^\s*(?:-|–|to|and|through|&)\s*(\d{1,2})(?:st|nd|rd|th)?(?!\d|[:.]\d|\s*(?:[ap]\.?m|o['’]clock))/iu.exec(words.slice(words.indexOf(date.said) + date.said.length))
    if (named && till && Number(till[1]) > date.day && Number(till[1]) <= 31) return { line: `${on} to ${till[1]}`, iso: iso(date), said: date.said + till[0] }
    return { line: `${weekday}, ${on}`, iso: iso(date), said: date.said, ...(date.alt && { alt: date.alt }), ...(date.holiday && { holiday: true }),
      // they said another weekday than the date falls on: theirs is never put on a page unasked
      ...(own && !own[2] && !which && own[1].toLowerCase() !== weekday.toLowerCase() && { other: DAYS.find((name) => name.toLowerCase() === own[1].toLowerCase()) }) }
  }
  if (which) return { line: capital(which.replace(/\p{L}+/gu, (word) => DAYS.find((name) => word.toLowerCase().replace(/s$/, '') === name.toLowerCase())?.concat(/days$/i.test(word) ? 's' : '') ?? word.toLowerCase())), iso: null, said: which }
  return own ? { line: `${DAYS.find((name) => name.toLowerCase() === own[1].toLowerCase())}${own[2].toLowerCase()}`, iso: null, said: own[0] } : null
}
const iso = ({ year, month, day }) => `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
/** What to say of a day that does not add up, "September 18 is a Saturday, not a Friday.", or null. */
export const dayDoubt = (day) => (day?.other ? `${day.line.replace(/^\w+, /, '')} is a ${day.line.split(',')[0]}, not a ${day.other}.` : day?.alt ? `I read ${day.said} as ${day.line.replace(/^\w+, /, '')}, not ${day.alt}.` : null)
/** A day no calendar has, "September 31", or null. */
export function noDay(text) {
  const said = new RegExp(`(?<!\\p{L})(${MONTHS.join('|')}) (\\d{1,2})(?!\\d|[:.]\\d)`, 'iu').exec(String(text ?? ''))
  if (!said) return null
  const month = MONTHS.findIndex((name) => name.toLowerCase() === said[1].toLowerCase())
  return Number(said[2]) > new Date(Date.UTC(2028, month + 1, 0)).getUTCDate() || said[2] === '0' ? `${MONTHS[month]} ${said[2]}` : null
}

// Words that tell which language a request is in, where its own words must not stand beside ours.
const TONGUES = Object.freeze({
  de: [/(?<!\p{L})(?:einladung|hochzeit|geburtstag|speisekarte|heiraten|herzlich|uhr)(?!\p{L})/iu, 'und'], es: [/(?<!\p{L})(?:invitaci[oó]n|boda|cumpleaños|casamos)(?!\p{L})/iu, 'y'],
  fr: [/(?<!\p{L})(?:faire-part|mariage|anniversaire|marions)(?!\p{L})/iu, 'et'], it: [/(?<!\p{L})(?:matrimonio|compleanno|invito)(?!\p{L})/iu, 'e'], pt: [/(?<!\p{L})(?:casamento|aniversário|convite)(?!\p{L})/iu, 'e'], nl: [/(?<!\p{L})(?:uitnodiging|bruiloft|verjaardag)(?!\p{L})/iu, 'en'],
})
/** The language a request is in: { id, and } for one that is not English ("other" for another alphabet), or null. */
export function tongueOf(text) {
  const words = String(text ?? ''), id = Object.keys(TONGUES).find((key) => TONGUES[key][0].test(words))
  if (id) return { id, and: TONGUES[id][1] }
  return (words.match(/(?!\p{Script=Latin})\p{L}/gu) ?? []).length >= 3 ? { id: 'other', and: '&' } : null
}

const LEAD = /(?<!\p{L})(?:please|can you|could you|i(?:['’]d like| need| want)|we need|we want|make|create|design|draw|build|write|print|me|us|our|my|an?|the|new|some|for|of|with|on|in|at|to|by|and|about|that|quick|simple|nice|beautiful|wedding|birthday|printed?|x|we(?:['’]re)?|are|is|have|hochzeit|geburtstag|boda|cumpleaños|mariage|anniversaire|für|zur|zum|de|una?|einen?)(?!\p{L})/giu
/** Whether they said anything to put on it: what is left once its name, the day, its size and the small words are gone. */
function saysWho(text, kinds, day) {
  const rest = text.replace(NAMED, (name, ...more) => (kinds.includes(NAMES[Number(Object.entries(more.at(-1)).find(([, value]) => value !== undefined)[0].slice(1))].row) ? ' ' : name)).replace(day?.said ?? ' ', ' ').replace(WEEKDAY, ' ').replace(/\d+(?:[.,]\d+)?\s*(?:x|×|by)\s*\d+(?:[.,]\d+)?\s*(?:in(?:ch(?:es)?)?|cm|mm|px)?/gi, ' ').replace(/(?<!\p{L})(?:our|my) (?:brand|logo|colou?rs)(?!\p{L})/giu, ' ').replace(LEAD, ' ')
  return /\p{L}{2,}/u.test(rest)
}

const inUnits = ({ width, height, said }) => {
  const unit = /px$/.test(said) ? 'px' : /mm$/.test(said) ? 'mm' : 'in', per = { px: 1, in: 96, mm: 96 / 25.4 }[unit]
  const [w, h] = [width, height].map((n) => Math.round((n / per) * 100) / 100)
  return { w, h, unit }
}

export function readMake(text, { tag = null, now = new Date() } = {}) {
  const words = String(text ?? '').slice(0, 1200)
  const tagged = makeOf(tag)
  const kinds = [...new Set([...(tagged ? [tagged] : []), ...kindsIn(words)])]
  // ("a talk about our retro", asked for as a talk: the retro is what it is about)
  const itself = tagged ? kinds.filter((row) => row === tagged || (row.group === tagged.group && row.opens === tagged.opens && tagged.opens === 'design')) : kinds
  const [first] = kinds
  const isDesign = first?.group === 'designs'
  const asked = isDesign ? sizeAsked(words) : null
  const near = asked && SIZES.filter((one) => { const box = boxOf(one); return Math.abs(box.width - asked.width) < 2 && Math.abs(box.height - asked.height) < 2 })
  const size = near?.find(({ id }) => id === first.page) ?? near?.[0] ?? (asked ? null : sizeOf(first?.page))
  const day = dayIn(words, now)
  const page = asked && !size ? inUnits(asked) : null
  const said = size ?? page
  return {
    kinds: kinds.map(({ id }) => id), size: isDesign ? size?.id ?? null : null, page: isDesign ? page : null, day,
    who: saysWho(words, itself, day),
    // a date in letters this does not read (Hebrew, Arabic) is there all the same: nobody is asked for it again
    ...(!day && /[\u0590-\u06ff]/.test(words) && /\d/.test(words) && { dated: true }),
    brand: /(?<!\p{L})(?:our|my|the company['’]?s?) (?:brand|logo|colou?rs|style)(?!\p{L})/iu.test(words),
    ofThis: /(?<!\p{L})(?:of|from|out of) (?:this|these|it|that)(?!\p{L})(?!\s+\p{L}{4,})/iu.test(words),
    noDay: day ? null : noDay(words), dayless: NO_DAY.test(words),
    line: first && words.trim() ? [`${first.label}${isDesign && said ? `, ${saidSize(said)}` : ''}.`, ...(day ? [dayDoubt(day) ?? `${day.line}.`] : [])].join(' ') : null,
  }
}

// a lost dog, a job, a room to rent: there is no day to ask for
const NO_DAY = /(?<!\p{L})(?:lost|missing|hiring|hire|help wanted|for (?:rent|sale|hire)|apprentice)(?!\p{L})/iu
/** The one thing to ask before a thing is made, with the words that go on without it, or null. */
export function gap(row, read) {
  if (!row || row.opens === 'job' || row.opens === 'empty' || read.ofThis) return null
  if (row.needs.includes('who') && !read.who) return { need: 'who', question: row.ask, skip: row.group === 'designs' ? ['Show me designs first'] : [] }
  if (row.needs.includes('day') && !read.day && !read.dated && !read.dayless) return { need: 'day', question: read.noDay ? `There is no ${read.noDay}. When is it?` : 'When is it?', skip: [DOOR.noDate, 'Show me designs first'] }
  return null
}
