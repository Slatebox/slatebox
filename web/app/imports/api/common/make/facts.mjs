// What is certain in a sentence, cut out first: the days, the times, a phone, an email, a site, a price, a street address, a
// number with a mark inside it, "Ms.", and anything in quotation marks. Each keeps its exact place and its exact letters, and
// stands in the sentence as one sign from then on, so nothing that reads the rest can break "5:45 pm", "$425,000" or "Ms. Ortiz"
// in two, or take a part of it for something else. What is cut out comes back letter for letter (`full`).
//
//   factsIn(text, now)  → { t, full, of, is }   t: the text with a sign for each fact; full(t): the words again;
//                         of(t): the facts in a piece, in order; is(kind): the class of a kind's signs for a pattern
//   piecesOf(t)         → the pieces between commas, colons, dashes, stops and new lines, each with where it stands
// Pure. Every pattern here is bounded and the text is cut at LONGEST, so a hostile one costs no more than a plain one.
import { daysIn } from './days.mjs'
import { WORDS_MAX, fitsWords } from '../words-limit.mjs'

/** The most of a request that is read. Longer ones are cut between two words, and Slatebox says so (starters.mjs toldOf). */
export const LONGEST = WORDS_MAX
const KINDS = ['day', 'time', 'phone', 'email', 'site', 'price', 'street', 'number', 'short', 'quote']
const BLOCK = 128, FIRST = 0xe000, STOP = '\uf8ff'
export const signs = (...kinds) => `[${kinds.map((kind) => { const at = FIRST + KINDS.indexOf(kind) * BLOCK; return `\\u${at.toString(16)}-\\u${(at + BLOCK - 1).toString(16)}` }).join('')}]`
export const FACT = signs(...KINDS)
const GONE = '\u0002'

const EMAIL = /[\p{L}\d._%+'-]{1,64}@(?:[\p{L}\d-]{1,63}\.){1,5}[\p{L}]{2,24}(?![\p{L}\d-])/giu
const SITE = /(?<![\p{L}\d@.-])(?:https?:\/\/[^\s<>"“”]{3,200}[^\s<>"“”.,;:!?)]|(?:[a-z\d-]{1,63}\.){1,5}(?:com|org|net|shop|co|io|studio|art|cafe|club|info|biz|app|dev|me|de|es|fr|it|nl|uk|us|ca|au|edu|gov|church|school|events?|rsvp|wedding|love|life|live|store|online|site|example|test)(?:\/[^\s,;<>"“”]{0,200}[^\s,;<>"“”.!?:)])?)(?![\p{L}\d-])/giu
const HANDLE = /(?<![\p{L}\d@.])@[\p{L}\d_][\p{L}\d_.]{1,29}(?<!\.)/giu
const PHONE = /(?<![\p{L}\d/.,:$€£#-])(?:\+\d{1,3}[ .-]?|1[ .-])?(?:\(\d{1,5}\)[ .-]?)?\d{2,5}(?:[ .-]\d{2,6}){1,5}(?![\d:/%]|[.,]\d)(?: ?(?:ext|x)\.? ?\d{1,5}(?!\d))?/giu
const SOLID = /(?<![\p{L}\d/.,:$€£#-])\+?\d{7,13}(?![\d:/%\p{L}]|[.,]\d)/giu
const PRICE = /(?:(?:US|CA|A|NZ)?[$€£¥₹₪]|(?<!\p{L})(?:USD|EUR|GBP) ?) ?\d{1,3}(?:[ .,]?\d{3}){0,4}(?:[.,]\d{1,2})?(?!\d)(?: ?(?:k|m|million)(?!\p{L}))?|(?<![\d.,])\d{1,3}(?:[.,]?\d{3}){0,4}(?:[.,]\d{1,2})? ?(?:[€£₪₹]|(?:dollars|euros?|pounds|bucks|cents|kr|zł|usd|eur|gbp)(?!\p{L}))/giu
const NUMBER = /(?<![\d.,])\d+(?:[.,:/]\d+)+(?!\d)/gu
const QUOTE = /"[^"\n]{1,200}"|“[^”\n]{1,200}”|„[^“”\n]{1,200}[“”]|«[^»\n]{1,200}»/gu
const SHORT = /(?<![\p{L}\d.])(?:(?:Mr|Mrs|Ms|Mx|Dr|Prof|Rev|Fr|Sr|Sra|Srta|Dra|Jr|St|Ste|Mt|Ft|Hon|Capt|Det|Cllr|Lt|Sgt|Col|Gen|Gov|Mme|Mlle|No|Nr|Hr|Fr|vs|etc|e\.g|i\.e|approx|Dept|Inc|Ltd|Co|Bros|Apt|Ave|Rd|Blvd|[Aa]vail|[Ii]ncl|[Mm]ax|[Mm]in|[Ee]xt)\.|(?:\p{Lu}\.){1,4})(?=\s|,|$)/gu
export const TYPE = '(?:Street|St|Road|Rd|Lane|Ln|Avenue|Ave|Drive|Dr|Boulevard|Blvd|Court|Ct|Way|Place|Pl|Square|Sq|Row|Hill|Terrace|Close|Crescent|Parkway|Pkwy|Highway|Hwy|Circle|Cir|Trail|Alley|Quay|Walk|Mews|Broadway|Gardens)'
const ROOM = '(?:,? (?:(?:Apt|Apartment|Suite|Ste|Unit|Floor|Room|Rm)\\.? ?#?[\\p{L}\\d-]{1,6}|# ?[\\p{L}\\d-]{1,6}))?'
// "55 Queen St W", "210 Main Street North": the side of town it ends with
const SIDE = "(?: (?:NE|NW|SE|SW|[NSEW]|North|South|East|West)(?=\\s*(?:$|[,.;\\n)])))?"
const STREET = new RegExp(`(?<![\\p{L}\\d.,:$€£-])\\d{1,5}[A-Za-z]?(?:[-–]\\d{1,5})? (?:(?:[NSEW]|North|South|East|West)\\.? )?(?:(?:\\p{Lu}[\\p{L}'’.-]{0,24}|\\d{1,3}(?:st|nd|rd|th)|de|la|del|of|the) ){1,4}${TYPE}(?:\\.|(?![\\p{L}'’]))${SIDE}${ROOM}|(?<![\\p{L}\\d.,:$€£-])\\d{1,5} (?!(?:min|hour|day|week|month|year|foot|mile|am|pm)[\\p{L}]{0,5} )(?:[\\p{L}'’-]{2,24} ){1,3}(?:street|st|road|rd|lane|avenue|ave|drive|blvd|boulevard)(?:\\.|(?!\\p{L}))${ROOM}|(?<!\\p{L})(?:Calle|Avenida|Av\\.|Rua|Via|Viale|Corso|Piazza|Plaza|Carrer) (?:\\p{L}[\\p{L}'’.-]{0,24} ?){1,4},? ?\\d{1,4}(?!\\d|[:.]\\d)|(?<!\\p{L})\\p{Lu}\\p{L}{1,24}(?:straße|strasse|str\\.|weg|platz|gasse|allee|laan|straat|gade|gatan) \\d{1,4}[a-z]?(?![\\p{L}\\d]|[:.]\\d)|(?<![\\p{L}\\d.,:$€£-])\\d{1,4}(?: ?(?:bis|ter))?,? (?:[Rr]ue|[Aa]venue|[Bb]oulevard|[Pp]lace|[Ii]mpasse|[Cc]hemin|[Qq]uai|[Cc]ours|[Aa]llée) (?:(?:de|du|des|la|le|les|l['’]) ?){0,2}\\p{Lu}[\\p{L}'’-]{1,24}(?: \\p{Lu}[\\p{L}'’-]{1,24}){0,2}`, 'gu')

// ---- times -----------------------------------------------------------------------------------------------------------------
const WORD = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)'
const HALF = '(?:[ap]\\.?m\\.?(?!\\p{L})|[AP]\\.?M\\.?(?!\\p{L}))'
const IN_THE = '(?: (?:in the (?:morning|afternoon|evening)|at night))?'
const HOUR = '(?:[01]?\\d|2[0-4])'
// what can be nothing but a time
const SURE = `(?:${HOUR}:[0-5]\\d(?: ?${HALF}| ?(?:Uhr|hrs|h|horas|heures|hours)(?!\\p{L}))?|(?:0?[1-9]|1[0-2])(?:\\.[0-5]\\d)? ?${HALF}|${HOUR} ?h(?: ?[0-5]\\d)?(?![\\p{L}\\d])|${HOUR}(?:[.:][0-5]\\d)? Uhr(?: [0-5]\\d(?!\\d))?|(?:${WORD}|0?[1-9]|1[0-2]) ?(?:o['’]clock)|${WORD}(?: (?:fifteen|thirty|forty-five))? ?${HALF}|(?:${WORD}|0?[1-9]|1[0-2]) (?:in the (?:morning|afternoon|evening)|at night)|(?:half past|quarter past|quarter to|a quarter past|a quarter to|(?:five|ten|twenty|twenty-five)(?: minutes)? (?:past|to)) (?:${WORD}|1[0-2]|[1-9])(?!\\d)|(?:12 )?(?:noon|midnight|midday))`
const LOOSE = `(?:(?:0?[1-9]|1[0-2])(?!\\d|[.:,]\\d|%|\\s?(?:x|×)\\s?\\d|st|nd|rd|th|\\p{L})|${WORD}(?: (?:fifteen|thirty|forty-five))?|half ${WORD})`
const DOT = '(?:(?:0?[1-9]|1\\d|2[0-3])\\.[0-5]\\d(?!\\d))'
const ANY = `(?:(?:about |around )?(?:${SURE}|${DOT}|${LOOSE})${IN_THE})`
// ("7 for 7:30 pm": come at seven, sit down at half past)
const TILL = `(?: ?(?:-|–|—|to|until|till|til|bis|à|tot) ?| for (?=${HOUR}[:.][0-5]\\d|${HOUR} ?${HALF}))`
const LATE = '(?:late|close|closing|dusk|dark|sunset|dawn|whenever|the end)'
const SHARP = '(?: (?:sharp|prompt|onwards?|on the dot))?'
const EDGE = '(?<![\\p{L}\\d.,:/$€£#-])', END = '(?![\\p{L}\\d]|[.:,]\\d|-\\d)'
const RANGE = new RegExp(`${EDGE}(?:(?:from|between|open|a las|de|von|de las) )?${ANY}(?:${TILL}| and (?=${ANY}))(?:about |around )?(?:${ANY}|${LATE})${SHARP}${END}`, 'giu')
const AT = new RegExp(`${EDGE}(?:(?:at|from|starting at|a las?|um|ab|à|alle|às|om)|@) ?(?:about |around )?(?:${SURE}|${DOT}|${LOOSE})${IN_THE}(?: (?:until|till|to) ${LATE})?${SHARP}${END}`, 'giu')
const BARE = new RegExp(`${EDGE}${SURE}${IN_THE}${SHARP}${END}`, 'giu')
const ON_THE_DOT = new RegExp(`${EDGE}(?:${LOOSE}|${DOT}) (?:sharp|onwards?|on the dot)${END}`, 'giu')
// "grades 3 to 5", "for two to four people", "at 4 Kings", "Psalm 23:4", "won 3 to 1": numbers of something else
const COUNTED = /(?<!\p{L})(?:grades?|ages?|aged|class(?:es)?|years?|pages?|rooms?|under|over|numbers?|no|chapters?|levels?|sizes?|steps?|kids|children|adults|teams?|of|for|won|beat|lost|score|psalms?|john|luke|mark|matthew|genesis|exodus|isaiah|proverbs|romans|corinthians|acts|hebrews|james|peter|aged?|ratio|scale|version|table|gate|bus|route|line|kindergarten|K|first|top|only|with|has|have|buy|x|times|between ages)\s*$/iu
const OF_THINGS = /^\s*(?:%|x\s*\d|(?:people|persons|guests|seats|spots|places|kids|children|adults|teams?|players|years?|months?|weeks?|days?|hours?|minutes?|mins?|dollars|euros|pounds|bucks|miles|km|kg|lbs?|oz|inch(?:es)?|feet|cm|mm|dozen|ounces|servings|courses|dishes|items|pieces|bedrooms?|baths?|rooms?|tickets|pairs|books|dogs|cats|puppies|each|for \$|of (?:us|them|the|our|you)|votes?|points?|percent|win|to 1)(?!\p{L}))/iu
const NAMED_NEXT = /^ (?:\p{Lu}\p{Ll}|\p{Ll}+ (?:street|road|lane|st|rd)(?!\p{L}))/u
// (after "at 3" may stand only what goes on about when, where and who)
const GOES_ON = new RegExp(`^(?:\\s*(?:$|[\\n,.;:!?)(\\u2014\\u2013|&+\\u0002-])|\\s+(?:in|on|at|with|and|for|to|by|then|or|every|this|when|where|rsvp|we|dress|bring|no|near|our|my|the|his|her|their|tomorrow|tonight|today|until|till|from|followed|please|come|free|over|behind|under|outside|inside|because|so|if|hosted|as|y|en|und|im|et|à|chez)(?!\\p{L}))`, 'iu')

const isDigits = (said) => said.replace(/\D/g, '')
const phoneLike = (said) => {
  const digits = isDigits(said), groups = said.match(/\d+/g) ?? []
  if (digits.length < 7 || digits.length > 15 || /^20\d\d [0-2]?\d[.:]\d\d$/.test(said) || /^(?:19|20)\d\d\s?[-–. ]\s?(?:19|20)\d\d$/.test(said)) return false
  return said.startsWith('+') || !groups.every((group) => group.length === 2) || said.startsWith('0')
}

/** The zone a time is in, written behind it: "1 pm EST". By its capitals: "à 8h et demie" has none. */
export const ZONE = /^ (?:[ECMP][SD]?T|GMT|BST|UTC|CES?T|IST|AE[SD]T)(?!\p{L})/u
// "10am PT / 1pm ET" is one time said twice, and stays one
const AGAIN = new RegExp(`^(?: ?[/|] ?| \\(| or )${SURE}(?: (?:[ECMP][SD]?T|GMT|BST|UTC|CES?T|IST|AE[SD]T)(?!\\p{L}))\\)?`, 'iu')
function zoned(words) {
  let said = ZONE.exec(words)?.[0] ?? ''
  for (let n = 0; said && n < 3; n += 1) { const more = AGAIN.exec(words.slice(said.length))?.[0]; if (!more) break; said += more }
  return said
}
/** The time a match is, or null when it counts something else. */
function timeAt(kind, match, words, dayEnds) {
  const said = match[0], before = words.slice(Math.max(0, match.index - 24), match.index), after = words.slice(match.index + said.length, match.index + said.length + 40)
  const sure = new RegExp(`(?:${SURE})`, 'iu').test(said)
  if (/(?:john|luke|mark|matthew|psalms?|genesis|exodus|isaiah|proverbs|romans|corinthians|acts|hebrews|james|peter|ratio|scale|score|won|beat|lost)\s*$/iu.test(before)) return null
  if (/at one$/i.test(said) && /^ with /i.test(after)) return null
  if (OF_THINGS.test(after) || (sure && /^:\d/.test(after))) return null
  if (sure) return said
  // ("Sat 8-1 Oak Park": right behind its day two hours are when, whatever follows)
  if (kind === 'range' && /^\s$/.test(words[match.index - 1] ?? '') && dayEnds.includes(match.index - 1)) return said
  if (kind === 'range') return /^(?:from|open)\s/iu.test(said) ? GOES_ON.test(after) && !NAMED_NEXT.test(after) ? said : null : COUNTED.test(before) || !GOES_ON.test(after) ? null : said
  return GOES_ON.test(after) && !NAMED_NEXT.test(after) ? said : null
}

/** listed: a list with prices, where "Riesling 8/30" is a glass and a bottle and no day */
export function factsIn(text, now = new Date(), { listed = false } = {}) {
  const whole = String(text ?? ''), spans = []
  let left = whole
  const claim = (kind, start, whole_, more = {}) => {
    // "7 pm." and "22 Vine Road." end a sentence there; "7 p.m." and "200 Main St." are written so
    const said = (kind === 'time' && !/\.\s?m\.$/iu.test(whole_)) || (kind === 'street' && /\p{L}{5,}\.$|(?:Road|Lane|Way|Row|Hill)\.$/u.test(whole_)) ? String(whole_ ?? '').replace(/\.$/, '') : whole_
    if (!said || spans.filter((one) => one.kind === kind).length >= BLOCK - 1) return
    spans.push({ kind, start, end: start + said.length, said, ...more })
    left = left.slice(0, start) + GONE.repeat(said.length) + left.slice(start + said.length)
  }
  const each = (kind, pattern, fits = () => true) => { for (const match of [...left.matchAll(pattern)].slice(0, 96)) if (fits(match[0], match)) claim(kind, match.index, match[0]) }
  each('quote', QUOTE)
  each('email', EMAIL)
  each('site', SITE)
  each('site', HANDLE)
  const dated = daysIn(left, now).filter(({ said }) => !(listed && /^\d{1,2}\/\d{1,2}$/.test(said)))
  // (an ISO date and "5.6.2027" are no phone; a day's words are cut out after the phones so "June 5 555 0142" keeps both)
  for (const day of dated) if (/^\d.*\d$/.test(day.said) && /[-/.]/.test(day.said)) claim('day', day.start, day.said, { day })
  each('price', PRICE)
  each('street', STREET)
  each('phone', PHONE, phoneLike)
  each('phone', SOLID, phoneLike)
  for (const day of dated) if (!left.slice(day.start, day.end).includes(GONE)) claim('day', day.start, day.said, { day })
  for (const [kind, pattern] of [['range', RANGE], ['at', AT], ['bare', BARE], ['bare', ON_THE_DOT]]) for (const match of [...left.matchAll(pattern)].slice(0, 48)) {
    if (left.slice(match.index, match.index + match[0].length).includes(GONE)) continue
    const lead = /^open /iu.exec(match[0])?.[0].length ?? 0
    if (timeAt(kind, match, left, spans.filter((one) => one.kind === 'day').map(({ end }) => end))) claim('time', match.index + lead, match[0].slice(lead) + zoned(left.slice(match.index + match[0].length)), { range: kind === 'range' })
  }
  each('number', NUMBER)
  each('short', SHORT)

  const kept = [], counts = {}
  let t = '', at = 0
  for (const one of spans.sort((a, b) => a.start - b.start)) {
    const n = counts[one.kind] = (counts[one.kind] ?? -1) + 1, sign = String.fromCharCode(FIRST + KINDS.indexOf(one.kind) * BLOCK + n)
    kept.push({ ...one, sign })
    t += whole.slice(at, one.start) + sign
    at = one.end
    // "at 5 p.m. Black tie", "200 Main St. Free coffee": the stop belongs to both
    if (one.kind !== 'short' && one.said.endsWith('.') && /^\s+[\p{Lu}$£€"“]/u.test(whole.slice(at))) t += STOP
  }
  t += whole.slice(at)
  const by = new Map(kept.map((one) => [one.sign, one])), ANY_SIGN = new RegExp(FACT, 'gu')
  return { t, facts: kept, full: (piece) => String(piece ?? '').replaceAll(STOP, '').replace(ANY_SIGN, (sign) => by.get(sign)?.said ?? sign), of: (piece) => (String(piece ?? '').match(ANY_SIGN) ?? []).map((sign) => by.get(sign)).filter(Boolean) }
}

/** What a page may not carry inside words that are read: signs of our own and marks nobody sees. */
export const cleaned = (text) => {
  const whole = String(text ?? '').slice(0, LONGEST * 4).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\ue000-\uf8ff\u200b\u2028\u2029\ufeff]/g, ' ')
  if (fitsWords(whole)) return { whole, cut: false }
  return { whole: whole.slice(0, LONGEST + 1).replace(/\S*$/u, '').trimEnd() || whole.slice(0, LONGEST), cut: true }
}

const BREAK = new RegExp(`,(?![^(),]{0,60}(?:,[^(),]{0,60}){0,6}\\))|(?<=[\\p{L}\\d${FACT.slice(1, -1)}]\\)?)\\s\\/\\s(?=\\p{L}|${FACT})|\\((?=[^()]{0,80}${FACT}[^()]{0,80}\\))|(?<=\\([^()]{0,80}${FACT}[^()]{0,80})\\)|[;\\n•·|${STOP}]|:(?=\\s|$|${FACT}|\\p{L})|\\s[-–—]+(?=\\s)|[—]|[.!?…]+(?=[\\s"”]|$|${FACT})`, 'gu')
/**
 * The pieces of a text between its marks: [{ t, start, end, line, stop }]. line: which sentence it stands in; stop: the mark after it.
 * A mark inside a fact is none, since the fact is one sign.
 */
export function piecesOf(t) {
  const out = []
  let at = 0, line = 0
  const put = (end, stop) => {
    const said = t.slice(at, end), start = at + (said.length - said.trimStart().length), body = said.trim()
    if (body && /[\p{L}\p{N}\ue000-\uf8fe]/u.test(body)) out.push({ t: body, start, end: start + body.length, line, stop })
  }
  for (const match of t.matchAll(BREAK)) {
    put(match.index, match[0].trim() || match[0])
    if (/[.!?…\n;\uf8ff]/.test(match[0])) line += 1
    at = match.index + match[0].length
  }
  put(t.length, '')
  return out
}
