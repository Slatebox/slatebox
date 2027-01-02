// Which day, hour, place and price are surely the page's own. "A flyer for our fall fair on May 9 at Oak Park. The planning meeting is on
// April 2" holds two days, and only one is the fair's. A fact is sure when nothing else is told in its piece of the sentence but what the
// request itself is about: no list of what an event is called, and none of what else there may be. What is not sure is asked about
// (ask.mjs askCheck), and without an agent it stays in their own sentence, whole, while its place on the page stays open. Pure.
//
//   isSure(text, words)            whether this day, hour or place can only be the one of the page
//   surely(words)                  { day, time, place, address, price } the sure ones, for a page no agent wrote
//   inDoubt(words, on)             { key, text } the one day or hour that may be the page's own, or null
//   isOver(text, words, now)      whether it is a day of something that has been: "we played there on May 2"
//   isNews(text, words)           whether it is of what the page tells: "our shop. We moved on May 1"
//   isMixed(text, words)           whether one place holds the days or hours of two matters: "Tuesdays and Sundays"
//   withLimit(text, words)        a last day with the word that makes it one: "By December 15"
//   newOf(text)                    the day that counts now: "not on May 9 but on May 16" → "May 16"
//   besides(words, on)            the same of every sentence whose day, hour and street have no place on the page
//   ofNamed(text, words, page, title)  whether the page itself gives that day another name: "Auction" under "Toy sale"
//   seasonsOff(words, page)       "for the summer", when the page says no summer
//   strays(from, words)            the words of another matter that say nothing of the page's own
//   nowhereOn(words, on)          what stands nowhere yet: { print, gone }
//   ownSentences(words, on, off)   what they wrote that the page does not say yet, sentence by sentence
import { daysIn } from '../../../imports/api/common/make/days.mjs'
import { exactIn } from '../../exec/design-words.mjs'
import { plain } from './kinds.mjs'
import { AMOUNT, SPACED, STOP } from './marks.mjs'
import { sentencesOf } from './claims.mjs'
import { weekdaysIn } from '../given.mjs'
import { strangers, tokensOf } from '../words.mjs'

export const MONTH_IS = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const DAY_IS = '(?:mon|tues|wednes|thurs|fri|satur|sun)day', NTH = '\\d{1,2}(?:st|nd|rd|th)?', NEXT = '(?=\\s*(?:[.,;!?)]|$)| (?:at|in|from|on)\\b)'
// "May 9", "May 9 and 10", "May 6, 7, 8", "6 March", "the 14th of March"
const DATE = `(?:${MONTH_IS}\\.? ${NTH}(?:(?:, ?\\d{1,2}){2,}${NEXT}| ?(?:-|–|to|and|&) ?${NTH}${NEXT})?|(?:the )?${NTH} (?:of )?${MONTH_IS})`
export const WHEN_IS = new RegExp(`\\b(?:${DAY_IS},? ${DATE}|${DATE}|(?:every )?${DAY_IS}s?)(?:,? 20\\d\\d)?\\b`, 'i')
// (a day with another number right behind it is only the beginning of what they wrote: "Sunday 1/17", "May 6, 7 at the gym")
const GOES_ON = /^(?:\s*(?:-|–|\/|&)\s*\d|\s+(?:the )?\d{1,2}(?:\/|(?:st|nd|rd|th)\b)|\s*,\s*(?:1[3-9]|2\d|3[01])\s*[-–]\s*\d|\s*,\s*\d{1,2}\s*(?:[,;.]|$|(?:at|in|from|on|and)\s))/iu
const HOUR = '(?:\\d{1,2}(?::\\d\\d)?(?: ?[ap]\\.?m\\b\\.?)?|noon|midnight)'
// ("13.30" and "19:30" by themselves are an hour too, "£13.30", "13.30 €" and "Psalm 19:14" are not)
const HALF_PAST = '(?<![€£] ?|[.,:]|psalms? |ps |proverbs |isaiah |genesis |exodus |matthew |luke |john |acts |romans |jeremiah |salmos? |psaume |jesaja )(?:1[3-9]|2[0-3])[:.][0-5]\\d(?! ?(?:[€%]|euros?|dollars|kg|km|miles|m\\b)|[.,:]\\d)'
export const TIME_IS = new RegExp(`(?<![\\d$-])(?:${HOUR} ?(?:to|until|-|–) ?${HOUR}|${HALF_PAST}|\\d{1,2}(?::\\d\\d)? ?[ap]\\.?m\\b\\.?|\\bnoon\\b)(?![\\d-])`, 'i')
export const STREET = /\b\d{1,5} (?:\p{Lu}[\p{L}'’.]* ){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Boulevard|Blvd|Way|Court|Ct|Place|Square)(?![\p{L}\d])/u
const AT_IS = /\bat (?:the )?(?!(?:Noon|Midnight|Night|Dawn|Dusk|Sunset|Sunrise|Home|Work|Christmas|Easter|Last|Least|First|Once)(?!\p{L}))(\p{Lu}[\p{L}'’]*(?: \p{Lu}[\p{L}'’]*)*)/u
// ("in German", "Men in Black", "Mass in Latin" are no places: behind "in" a name counts with a word of a place in it, and "in the Park" is not the name of one)
const A_PLACE = /(?<!\p{L})(?:hall|park|school|street|st|avenue|ave|road|rd|lane|library|inn|hotel|church|chapel|cathedral|temple|synagogue|mosque|cent(?:er|re)|gym|gymnasium|room|theat(?:er|re)|museum|plaza|square|gardens?|barn|house|club|clubhouse|caf[eé]|restaurant|bar|pub|court|stadium|arena|auditorium|cafeteria|pavilion|building|college|university|hospital|clinic|farm|beach|lake|campus|office|studio|gallery|market|mall|station|tower|lodge|city|town|village)(?!\p{L})/iu
const IN_IS = /\bin (?:the )?(\p{Lu}[\p{L}'’]*(?: (?:\p{Lu}[\p{L}'’]*|\d+[A-Z]?(?![\p{L}\d:])))+)/u
// ("in the school gym": a room is one by its last word, and nothing else in small letters is read as a place)
const ROOM_IS = /\b(?:at|in|on) ((?:the|our) (?:\p{Ll}+ ){0,3}(?:hall|gym|gymnasium|library|cafeteria|park|church|school|chapel|theater|theatre|auditorium|playground|garden|basement|courtyard|parking lot|community center|town square|beach|barn|clubhouse))(?!\p{L}| \p{Ll}*(?:er|ers|ing)\b)/u
// ("our fair, Saturday May 9, Town Hall, 5 pm": a place by its own name, between two marks. A Hall, a Park and a House are names of people too)
const VENUE = /[,;\n](?:(?<!\n)\s*|[^\S\n]*)(?:the )?((?:(?:Town|City|Village|Parish|Church|School|Music|Concert|Community|Memorial) Hall)|(?:\p{Lu}[\p{L}'’.]*\s+){1,4}(?:Center|School|Library|Gym|Theat(?:er|re)|Museum|Plaza|Hotel|Arena|Stadium|Auditorium|Cafeteria|Pavilion))(?=\s*(?:[,;.\n]|$))/u
// ("Where: Lincoln School")
const PLACE_SAID = /(?:^\s*|\n[^\S\n]*)(?:where|place|location|venue|d[oó]nde|lugar|onde|local|où|lieu|wo|ort)\s*:\s*([^\s,;][^\n,;]{1,59}?|[^\S\n][^\s,;])(?=\s*(?:[,;\n]|\.\s*$|$))/iu
// ("$2 each", "$20 an hour", "5 € per person": what it is for belongs to it)
const PRICE = new RegExp(`(?:(?:[$€£]|R\\$|CHF) ?${AMOUNT}|(?<![\\d.,'’]|\\d[ \\u00a0\\u202f])${SPACED} ?(?:€|CHF|dollars|euros?))(?: (?:each|apiece|a head)(?!\\p{L})| per \\p{L}+| ?/ ?\\p{L}+| an? \\p{Ll}+(?=\\s*(?:[,;.]|$)))?`, 'iu')

const everyOf = (pattern, words, at = 0) => [...String(words).matchAll(new RegExp(pattern.source, `${pattern.flags}g`))].map((found) => found[at])
const once = (all) => { const seen = new Set(); return all.filter((one) => { const own = plain(one), first = !seen.has(own); seen.add(own); return one && first }) }
// ("at St. Rita's every Thursday": the period of a short form ends no name)
const whole = (words, name) => { const at = words.indexOf(name) + name.length, stop = new RegExp(STOP, 'iuy'); stop.lastIndex = at; return words[at] === '.' && !stop.test(words) ? name + (/^\.\s*\p{Lu}[\p{L}'’]*(?: \p{Lu}[\p{L}'’]*)*/u.exec(words.slice(at))?.[0] ?? '') : name }
const placesIn = (words) => once([...everyOf(PLACE_SAID, words, 1), ...everyOf(AT_IS, words, 1).map((one) => whole(String(words), one)), ...everyOf(IN_IS, words, 1).filter((one) => A_PLACE.test(one)), ...everyOf(ROOM_IS, words, 1), ...everyOf(VENUE, words, 1), ...everyOf(STREET, words)].filter((one) => one && !WHEN_IS.test(one) && !new RegExp(`^${MONTH_IS}$`, 'i').test(one)))

// Words that say nothing of what a day is of: "It is on", "Doors open at", "When:". Never "by", "until", "since", "before", "not": those say
// that it is another sort of day.
const AROUND = new Set(('it its is it\'s s be will held holds happens takes take place at on in from to the a an and of our we us you your this there here when where day date time hours hour location venue open opens start starts starting begin begins beginning come join meet meets see save year year\'s annual '
  + 'el la los las en a de del al es sera son empieza abre cuando donde fecha hora lugar y o os as na em ao as e do da comeca onde data local quando le les l au aux du est sera commence ouvre quand ou date heure lieu et der die das den dem ist sind am um im ab von findet statt beginnt wann wo datum uhrzeit ort und uhr h pm am p m every').split(' '))
const PAID = new Set('ticket tickets entry entrance admission cost costs price each per person only just are entrada entradas ingresso ingressos entree eintritt'.split(' '))
// (in front of a day or an hour in the request itself)
const OTHER_DAY = /(?<!\p{L})(?:by|until|till|before|after|since|deadline|due|not|hasta|antes|desde|ate|avant|apres|jusqu'au|bis|vor|nach|seit)(?: \p{L}+)? ?$/u

const LAST_DAY = new RegExp(`(?<!\\p{L})(?:due(?: by| on)?|by|until|till|before|after|since)(?: the)? (?:${WHEN_IS.source}|${TIME_IS.source})`, 'iu')

// how a page is asked for, and the paper it is on: what is left of "Make me a nice flyer" is nothing
// ("a newspaper for our camp" is a paper to make, "bring your old newspapers" is what they collect)
const ORDER = /(?<!\p{L})(?:flyers?|posters?|invitations?|invites?|signs?|leaflets?|handouts?|pages?|cards?|(?:social |instagram |facebook )?posts?|newsletters?|(?:newspaper|bulletin|brochure|magazine)(?= (?:for|about|of) )|announcements?|notices?|resumes?|cvs?|menus?|certificates?|volantes?|carteles?|cartel|invitacion(?:es)?|cartaz(?:es)?|panfletos?|convites?|affiches?|invitations?|flugblatt|plakat|einladung(?:en)?|aushang)(?!\p{L})/gu
/** Whether some words name the paper at all: "a staff notice" does, "Pop-up shop" is what it is about. */
export const namesPaper = (text) => plain(text).replace(ORDER, '') !== plain(text)
/** "until Sunday", "before February 28": a last day with the word that makes it one, as they wrote it, or null. */
export const lastDayIn = (text) => LAST_DAY.exec(String(text ?? ''))?.[0] ?? null
const SMALL = new Set(('please pls hi hello hey can could would will i im need want like make create design draw do write build me for about with new nice simple quick one my some help let lets thanks '
  + 'hola haz hazme necesito quiero crea un una para sobre con mi ola faca crie preciso quero um uma meu minha bonjour fais cree besoin je veux pour sur avec mon ma hallo mach erstelle ich brauche mochte ein eine einen fur uber mit mein meine bitte unser unsere unseren nuestro nuestra nosso nossa notre').split(' '))
// (the dash of a list is no part of what stands behind it)
const ASKS = new Set('make create design draw write build need want like haz hazme crea necesito quiero faca crie preciso quero fais cree besoin veux mach erstelle brauche mochte'.split(' '))
const linesOf = (words) => String(words ?? '').split(/\n+/).flatMap((line) => sentencesOf(line.trim().replace(/^[-–—•*]\s+/, ''))).filter((one) => /[\p{L}\d]/u.test(one))
const PIECES = /(?:(?<!\s)\s+)?[,;:](?=\s|$)\s*|(?:(?<!\s)\s+)?[()]\s*|(?<!\s)\s+[–—-]\s+|(?<![.!?…])[.!?…]+(?=\s|$)|(?<!\s)\s+(?=(?:and|but|then|y|pero|e|mas|et|mais|und|aber) (?:the|our|my|we|i|you|they|there|el|la|nuestr\p{L}*|o|a|noss\p{L}*|le|notre|nos|der|die|das|unser\p{L}*) )/iu
const MARK = '\u0001'
/** A sentence with the facts of the page taken out, piece by piece. */
const piecesOf = (sentence, facts) => { let text = sentence; for (const fact of [...facts].sort((a, b) => b.length - a.length)) text = text.split(fact).join(` ${MARK} `); return text.replace(/(?<!\p{L})(?:at|a las|as|um) \d{1,2}(?::\d\d)?(?=\s*(?:[,;.]|$))/giu, ` ${MARK} `).split(PIECES).filter((piece) => piece?.trim()) }
const factsIn = (words) => once([...everyOf(WHEN_IS, words), ...everyOf(TIME_IS, words), ...placesIn(words), ...everyOf(PRICE, words)])
/** What the request is about: the words of the piece that asks for the page, or of the first one after "Make me a flyer." */
function subjectIn(words) {
  const facts = factsIn(words)
  for (const [i, sentence] of linesOf(words).entries()) for (const [j, piece] of piecesOf(sentence, facts).entries()) {
    // ("Garage sale May 15" and "our lost dog" are what the page is about, and names of a kind of page as well)
    const own = tokensOf(plain(piece).replace(ORDER, ' ')).filter((word) => !AROUND.has(word) && !SMALL.has(word))
    if (own.length) return { i, j, own: new Set(tokensOf(piece)) }
  }
  return { i: 0, j: 0, own: new Set() }
}
/** The sentence that says what the page is about, when the request names only the paper before it: "Make a poster. Our band plays ...", or null. */
export function aboutIn(words) {
  const { i, own } = subjectIn(words), sentence = linesOf(words)[i]
  return i > 0 && own.size && !namesPaper(sentence) ? sentence.replace(/[.!\s]+$/, '') : null
}
function tells(text, words, free = new Set()) {
  const about = subjectIn(words), facts = once([text, ...factsIn(words)])
  return linesOf(words).flatMap((sentence, i) => {
    if (!sentence.includes(text)) return []
    const marked = sentence.split(text).join('\u0002')
    // ("We sat in the sun, May 9": in a sentence of its own what stands before the day says what it is of)
    const pieces = piecesOf(marked, facts.filter((fact) => fact !== text)), news = (piece) => tokensOf(piece).some((word) => !AROUND.has(word) && !free.has(word) && !about.own.has(word))
    return pieces.flatMap((piece, j) => {
      if (!piece.includes('\u0002')) return []
      if (/\p{L}{3}/u.test(text) && /\d|day/i.test(text) && sentence.split(text).slice(1).every((after) => GOES_ON.test(after))) return [false]
      const before = plain(piece.split('\u0002')[0].replaceAll(MARK, ' '))
      return [!OTHER_DAY.test(before) && ((i === about.i && j === about.j) || !(i === about.i ? [piece] : pieces.slice(0, j + 1)).some(news))]
    })
  })
}
// (the agent's "The library, room 2" is their "the library" and "room 2": each piece is looked for as they wrote it)
export function isSure(text, words, free) {
  const own = String(text).trim(), at = String(words).toLowerCase().indexOf(own.toLowerCase()), pieces = own.split(/\s*,\s+/)
  if (at < 0) return pieces.length > 1 && pieces.every((piece) => isSure(piece, words, free))
  return tells(String(words).slice(at, at + own.length), words, free).some(Boolean)
}

const MONTH_SAID = /(?<!\p{L})(?:January|February|March|April|May|June|July|August|September|October|November|December)(?!\p{L})/u
/**
 * What some sentences of the page say already, so that nothing beside them asks for it: 'day', 'time', 'place', 'reach'. Read widely:
 * "at the fire station" may be no place to come to, but a page that asks for what stands on it is worse than one that does not ask.
 * ("booked the Elks Lodge", "plays The Rex": a name with its own "the" may be the place)
 */
export function saysOf(text) {
  const own = String(text ?? ''), rest = own.replace(new RegExp(WHEN_IS.source, 'giu'), ' ').replace(new RegExp(TIME_IS.source, 'giu'), ' ')
  return new Set([
    // ("until the end of March" is a day of theirs as well; "may" and "march" in small letters are words)
    ...(WHEN_IS.test(own) || daysIn(own).length || MONTH_SAID.test(own) ? ['day'] : []),
    ...(TIME_IS.test(own) || /(?<!\p{L})(?:at|from|um|às|a las|à) \d{1,2}(?!\d| ?\p{Lu})/iu.test(own) ? ['time'] : []),
    ...(STREET.test(own) || placesIn(own).length || /(?<!\p{L})(?:at|in|on|near|by|outside|behind|inside) (?:the |our |my )?\p{L}{3,}/iu.test(rest) || /(?<=\p{L} )[Tt]he \p{Lu}\p{L}+/u.test(rest) ? ['place'] : []),
    ...(STREET.test(own) || exactIn(own).found.some(({ kind }) => kind !== 'price') ? ['reach'] : []),
  ])
}

/** Whether the place of the request stands on the page in other words: "on Zoom" under "Zoom workshop". */
export function placeNamed(words, page) {
  const there = new Set(tokensOf(plain(page))), rest = String(words).replace(new RegExp(WHEN_IS.source, 'giu'), ' ').replace(new RegExp(TIME_IS.source, 'giu'), ' ')
  return [...rest.matchAll(/(?<!\p{L})(?:at|in|on) (?:the |our |my )?(\p{L}{3,})/giu)].some(([, name]) => there.has(plain(name)))
}

/** Whether a line of the page is a place by its last word and nothing more: "Mill Park", "Hall 2", "school gym". Read widely, as saysOf is: such a page does not say that nobody told the place. */
const IS_PLACE = new RegExp(`^(?:[\\p{L}'’.&]+ ){0,3}(?:${A_PLACE.source}|cafeteria|basement|playground|courtyard|parking lot)(?: \\d{1,3}[A-Za-z]?)?$`, 'iu')
export const placeStands = (page) => String(page).split(/\n|, /).some((line) => IS_PLACE.test(line.trim()))

// ("We played there on May 2", "It was on May 9": it has been, so nobody comes to it. "It was moved to June 6" is a day to come)
const OVER = /(?<!\p{L})(?:was|were|met|played|performed|sang|danced|visited|founded|started|began|married|went|won|fue|era|fuimos|tocamos|conocimos|foi|tocamos|conhecemos|etait|avons|war|waren|spielten)(?!\p{L})/gu
const COMES_NOW = /(?<!\p{L})(?:now|is|are|will|ahora|es|agora|sera|est|ist)(?!\p{L})|(?<!\p{L})(?:moved|changed|rescheduled|postponed|switched|shifted|pushed|bumped|set|planned)(?: (?:us|it|them|this|that|everything))? (?:back )?(?:to|for)(?: the)? ?$/u
/** Whether a day, an hour or a place is only of something that has been. now: of the request, for a year long gone. */
export function isOver(text, words, now = null) {
  const own = String(text).trim().toLowerCase(), year = /(?<!\d)(?:19|20)\d\d(?!\d)/.exec(own)?.[0]
  if (now && year && Number(year) < now.getUTCFullYear()) return true
  const all = linesOf(words).filter((one) => one.toLowerCase().includes(own))
  return all.length > 0 && all.every((one) => {
    // ("The school was founded in 2010, open house May 9": what stands right before the day says it, from the last mark on)
    // ("movie night invite, were showing The Paper Comet" is "we're showing")
    const front = one.slice(0, one.toLowerCase().indexOf(own)).replace(/(^|[,.;:!?]\s*)were (?=\p{L}+ing(?!\p{L}))/giu, '$1we are '), tail = front.split(/[,;:]\s/).at(-1), before = plain(tokensOf(plain(tail)).some((word) => !AROUND.has(word)) ? tail : front), last = [...before.matchAll(OVER)].at(-1)
    return Boolean(last) && !COMES_NOW.test(before.slice(last.index))
  })
}
const NEWS = /(?<!\p{L})we(?:'ve|’ve| have)? (?:just |now |recently )?(?:moved|relocated|opened|reopened)(?= (?:to (?:\d|\p{Lu})|on|in|into|at|our doors))/iu
/** Whether a day or a street is of the very thing they make the page for: "our shop. We moved to 40 Oak Avenue on May 1". */
export const isNews = (text, words) => { const own = String(text).toLowerCase(), all = linesOf(words).filter((one) => one.toLowerCase().includes(own)); return all.length > 0 && all.every((one) => NEWS.test(one)) }
/** Whether one place of the page holds days or hours that stand in two sentences and are not all its own. */
export function isMixed(text, words) {
  const all = once([...everyOf(WHEN_IS, text), ...everyOf(TIME_IS, text)])
  // ("Monday to Friday" stands in "Mon-Fri", "Wednesdays" in "wed, starts jan 13")
  const stands = (one, line) => line.toLowerCase().includes(one.toLowerCase()) || (/^(?:every )?\p{L}+days?$/iu.test(one) && weekdaysIn(line).has([...weekdaysIn(one)][0]))
  return all.length > 1 && !linesOf(words).some((line) => all.every((one) => stands(one, line))) && !all.every((one) => isSure(one, words))
}
const UNTIL = /(?<!\p{L})(by|due by|due|until|till|before|after|since|hasta|antes del?|até|avant(?: le)?|jusqu'au|bis(?: zum)?|vor dem) (?:the )?$/iu
/** "December 15" of "bring them by December 15" → "By December 15": a last day never stands as the day itself. */
export function withLimit(text, words) {
  const own = String(text ?? '').trim(), low = own.toLowerCase(), all = String(words ?? '').split(/(?<=[.!?])\s+|\n/).flatMap((line) => { const at = line.toLowerCase().indexOf(low); return at < 0 || !own ? [] : [UNTIL.exec(line.slice(0, at))?.[1] ?? null] })
  return all.length && all.every(Boolean) && WHEN_IS.exec(own)?.index === 0 ? up(`${all[0].toLowerCase()} ${own}`) : text
}
const OLD = /(?<!\p{L})(?:not|no longer|was|were|instead of|(?:moved|changed|rescheduled|postponed) from|nicht|nao|pas|fue|era|foi|etait|war)(?: (?:it|on|the|el|le|am|em|no))* ?$/u
const changed = (text) => {
  const days = [...String(text ?? '').matchAll(new RegExp(WHEN_IS.source, 'gi'))]
  if (days.length !== 2) return null
  const [a, b] = days, end = a.index + a[0].length, old = [OLD.test(plain(text.slice(0, a.index)).replace(/ ?$/, ' ')), OLD.test(plain(text.slice(end, b.index)).replace(/ ?$/, ' '))]
  if (old[0] === old[1]) return null
  // (what stands before the old day says what it is a day of: "The meeting is not on May 9 but on May 16")
  return old[0] ? { day: text.slice(b.index), line: `${text.slice(0, a.index).replace(/(?<!\p{L})(?:not|no longer|instead of|was|were|nicht|não|pas|fue|era|foi|war)(?: \p{L}{1,3})* $/iu, 'is on ')}${text.slice(b.index)}` } : { day: text.slice(0, end), line: text.slice(0, end) }
}
/** "Wednesdays" where they said "wed at 3" is the Wednesday they gave: once is not every week. */
export const onceOnly = (day, design) => String(day).replace(/(?<!\p{L})(?:mon|tues|wednes|thurs|fri|satur|sun)days(?!\p{L})/giu, (word) => (strangers(word, design).length && !strangers(word.slice(0, -1), design).length ? word.slice(0, -1) : word))
/** Of a day that was changed only the new one: nobody comes on the old. */
export const newOf = (text) => { const day = changed(text)?.day.trim(); return day ? up(day) : text }
/** The kinds of facts that are all of something that has been: "Our last show was on May 2 at the Rex" → day, place. */
export const overIn = (words, now) => new Set([['day', everyOf(WHEN_IS, words)], ['time', everyOf(TIME_IS, words)], ['place', placesIn(words)]].filter(([, all]) => all.length && all.every((one) => isOver(one, words, now))).map(([key]) => key))
/** How many days they wrote that are still to come. ("from July 1 to August 31" is one stretch) */
export const daysToCome = (words, now) => once(everyOf(WHEN_IS, String(words).replace(new RegExp(`(${WHEN_IS.source}) ?(?:to|until|till|through|and|&|-|–|,) ?(?:${WHEN_IS.source})`, 'giu'), '$1'))).filter((one) => !isOver(one, words, now)).length
/** from: the words another matter's day stands in. → what they say of it that nothing else in the request says. */
export function strays(from, words) {
  const about = subjectIn(words).own, own = plain(from), rest = new Set(linesOf(words).filter((one) => !plain(one).includes(own) && !own.includes(plain(one).replace(/[.!?]+$/, ''))).flatMap((one) => tokensOf(plain(one))))
  return [...new Set(piecesOf(from, factsIn(from)).flatMap((piece) => tokensOf(plain(piece.replaceAll(MARK, ' ')))))].filter((word) => word.length > 3 && !AROUND.has(word) && !SMALL.has(word) && !about.has(word) && !rest.has(word))
}
/**
 * The words of what they tell beside it: a sentence with a day, an hour or a street of which none has a place of its own on the page
 * and which never names what the page is about. "The planning meeting is on April 2" beside a spring fair → planning, meeting.
 * on: what stands in those places. A last day to answer by is no other matter.
 */
export function besides(words, on) {
  const about = [...subjectIn(words).own].filter((word) => word.length > 3 && !AROUND.has(word) && !SMALL.has(word)), held = plain(on.filter(Boolean).join('\n'))
  return linesOf(words).slice(1).filter((line) => {
    const facts = [...everyOf(WHEN_IS, line), ...everyOf(TIME_IS, line), ...placesIn(line)]
    return facts.length > 0 && !LAST_DAY.test(line) && !tokensOf(plain(line)).some((word) => about.includes(word)) && !facts.some((one) => held.includes(plain(one)))
  }).flatMap((line) => strays(line, words))
}
const NAMED = /^(?:the|our|an?) (.+?) (?:is|are|starts?|begins?|runs|opens|takes place|will be)(?!\p{L})/iu
/** Whether the page itself calls that day another matter's: "Auction" under "Toy sale", and they wrote "the auction is on May 30". */
export function ofNamed(text, words, page, title) {
  const about = subjectIn(words).own, all = linesOf(words).filter((one) => one.toLowerCase().includes(String(text).toLowerCase()))
  return all.length > 0 && all.every((one) => {
    const name = tokensOf(plain(NAMED.exec(one)?.[1] ?? '')).filter((word) => !SMALL.has(word) && !AROUND.has(word))
    if (!name.length || name.some((word) => about.has(word)) || name.some((word) => tokensOf(plain(title)).includes(word))) return false
    return page.some((line) => { const own = tokensOf(plain(line)); return own.length <= name.length + 1 && name.every((word) => own.includes(word)) })
  })
}
const SEASON = /(?<!\p{L})(?:for|in|this|next|over|all) (?:the )?(?:spring|summer|autumn|winter)(?: (?:19|20)\d\d)?(?!\p{L}| \p{L}{4,})/giu
/** The seasons they gave as a time ("for the summer") that no line of the page says. */
export const seasonsOff = (words, page) => once([...String(words ?? '').matchAll(SEASON)].map(([one]) => one)).filter((one) => !plain(page).includes(plain(one).match(/spring|summer|autumn|winter/)[0]))
const alike = (a, b) => { const least = Math.min(a.length, b.length); let same = 0; while (same < least && a[same] === b[same]) same += 1; return least > 3 && same >= Math.max(4, least - 1) }
/** Whether a line of the page speaks of that other matter ("Come and rehearse") and holds no fact of it. */
export const strayed = (text, words) => !/\d/.test(text) && tokensOf(plain(text)).some((word) => !AROUND.has(word) && words.some((one) => alike(word, one)))

/** One fact of a kind, and no second one that is as sure. */
const only = (all, words, free) => { const sure = once(all).filter((one) => isSure(one, words, free)); return sure.length === 1 ? sure[0] : null }
const up = (text) => text[0].toUpperCase() + text.slice(1)
// The sentence that asks, when they told something before it.
const askedFor = (words) => linesOf(words).find((one, i) => { const said = new RegExp(`^(?<before>[^]*?)${ORDER.source}\\s+(?:for|about|announcing|para|sobre|pour|für|über|zum|zur|per|su)\\s+(?<what>[^]+)$`, 'iu').exec(one)?.groups; return i && said && (!/\p{L}/u.test(said.before) || asks(one)) && WHEN_IS.exec(said.what)?.index !== 0 }) ?? null
export function surely(words) {
  // ("It is not on May 9 but on May 16": the new day, when the sentence tells of nothing else)
  const line = linesOf(words).find(changed), now = line && words.replace(line, changed(line).line), order = askedFor(words)
  // ("The museum closes early Friday. Please create a poster for the night tour, March 6": two days that compete get no line of their own, both sentences stand as they wrote them)
  const one = (all) => { const whole = only(all(words), words), own = order && only(all(order), order); return own && whole && own !== whole ? null : whole }
  const day = one((text) => everyOf(WHEN_IS, text)) ?? (now ? only(everyOf(WHEN_IS, now), now) : null), time = one((text) => everyOf(TIME_IS, text)), street = everyOf(STREET, words)[0] ?? null
  // ("Breakfast at Tiffany's movie night, Friday 8 pm, gym": a name with more words behind it, up to the day or the mark, is no place for sure)
  const venues = (text) => { const first = text.split(/[,;\n]|\.\s|\.$/)[0], begins = first.slice(0, Math.min(...[WHEN_IS, TIME_IS].map((one) => one.exec(first)?.index ?? first.length))).trim(); return placesIn(text).filter((place) => !STREET.test(place) && (A_PLACE.test(place) || !begins.includes(place) || begins.endsWith(place))) }
  const named = venues(words), place = one(venues) ?? (named.length ? null : street && only([street], words)), prices = once(everyOf(PRICE, words)), price = prices.length === 1 ? only(prices, words, PAID) : null
  return { ...(day && { day: up(day) }), ...(time && { time: time.replace(/(?<=[ap]m)\.$/i, '') }), ...(place && { place: up(place) }), ...(place && street && street !== place && isSure(street, words) && { address: street }), ...(price && { price }) }
}
/** on: { day, time } what the page has already. A last day to answer by is no day to ask about, and none that has been. */
export function inDoubt(words, on = {}, now = null) {
  for (const [key, pattern] of [['day', WHEN_IS], ['time', TIME_IS]]) {
    const all = once(everyOf(pattern, words))
    if (on[key] || all.length !== 1 || isOver(all[0], words, now) || isNews(all[0], words)) continue
    const from = String(words).indexOf(all[0]), before = plain(String(words).slice(0, from))
    if (!OTHER_DAY.test(before) && !GOES_ON.test(String(words).slice(from + all[0].length))) return { key, text: all[0].replace(/(?<=[ap]m)\.$/i, '') }
  }
  return null
}

/** A sentence from one mark to the next, and no mark inside a day, a price or an address cuts it. */
const partsOf = (sentence, facts = []) => {
  const kept = [...facts].filter((fact) => /[,;:]/.test(fact)).sort((a, b) => b.length - a.length)
  let text = sentence; for (const [i, fact] of kept.entries()) text = text.split(fact).join(String.fromCharCode(0xe000 + i))
  return text.split(/\s*[,;](?=\s+(?!\d{1,2}(?:\s*[,;.]|\s*$|\s*[-–]\s*\d|\s(?:at|in|from|on|and)\s)))\s*/).map((part) => part.replace(/[\ue000-\ue0ff]/g, (mark) => kept[mark.charCodeAt(0) - 0xe000]))
}
// ("waitress at Lou's Diner, 2019 to 2023, and hostess at The Rex": the years belong to the job before them)
const YEARS = /^(?:since |from )?(?:19|20)\d\d(?: ?(?:to|until|-|–) ?(?:(?:19|20)\d\d|now|today|present))?\.?$/i
const withYears = (parts) => parts.reduce((all, text) => { if (all.length && YEARS.test(text)) all.push(`${all.pop()}, ${text}`); else all.push(text); return all }, [])
const LAST_FACT = new RegExp(`^[^]*(?:${WHEN_IS.source}|${TIME_IS.source}|(?<![\\d$€£.,:-])\\d{1,2}(?::\\d\\d)? ?(?:to|until|till|-|–|bis|a|à|às) ?\\d{1,2}(?::\\d\\d)?(?![\\d:%]|[.,]\\d)|(?<!\\d)\\d{1,2}(?:[:.]\\d\\d)? ?(?:uhr|h)(?!\\p{L}))`, 'iu')
/**
 * What stands behind the last day or hour of the asking sentence and nowhere on the page yet: "a flyer for the bake sale Saturday 9 to 2
 * cash only" → "cash only", or null. on: the texts of the page, and what the reply names.
 */
export function toldBehind(words, on) {
  const about = subjectIn(words), sentence = linesOf(words)[about.i] ?? '', [head = ''] = partsOf(sentence, factsIn(words)), last = LAST_FACT.exec(head)?.[0]
  const rest = last === undefined ? '' : head.slice(last.length).replace(/^[\s.)–-]+/u, '').replace(/^(?:sharp|prompt|o['’]clock|in the (?:morning|afternoon|evening))(?!\p{L})[\s.]*/iu, '')
  const there = new Set(tokensOf(plain(on.join('\n')))), known = (word) => there.has(word) || AROUND.has(word) || SMALL.has(word)
  return /\p{L}{3}/u.test(rest) && !toUs(rest) && !tokensOf(rest).every(known) ? rest : null
}
// ("Make a flyer please" behind the rest is the request, and no line)
const asks = (text) => { const [before = ''] = plain(text).split(new RegExp(ORDER.source, 'u')), first = tokensOf(before); return namesPaper(text) && first.some((word) => ASKS.has(word)) && first.every((word) => AROUND.has(word) || SMALL.has(word)) }
// (said to us behind the hour: "7pm make it fun", "asap please"; "please rsvp" and "thanks to our sponsors" are for the reader)
const REMARK = /^(?:(?:many |much |mille |muchas |vielen |tausend )?(?:thanks?|thx|danke?|gracias|merci|obrigad[oa]|grazie)(?: (?:you|so|very|much|a|lot|ton|million|again|in|advance|dir|euch|sehr|mille|beaucoup|por|todo|tanto))*|(?:asap|urgent)(?: (?:please|pls|bitte|thanks?))?|(?:please|pls|bitte|por favor|s['’]il vous plaît)(?: (?:asap|hurry|thanks?|danke))?|(?:please )?make it (?:look )?(?:really |very |super )?(?:fun|nice|pretty|pop|cute|bright|bold|simple|funny|cool|festive|colorful|classy|elegant)|(?:i|we) need (?:it|this) (?:by |before )?(?:tonight|today|tomorrow|asap|soon|now|noon|(?:mon|tues|wednes|thurs|fri|satur|sun)day))(?:[\s.!,]+|$)/iu
// (one remark after the other, and never back: "much" may end one and begin the next, and "thanks so much" thirty times over must not be tried in every way)
function toUs(text) {
  let rest = text
  for (let said; rest && (said = REMARK.exec(rest)?.[0]);) rest = rest.slice(said.length)
  return Boolean(text) && !rest
}
// (what the paper is asked for: "yo, need a poster for open mic night, Friday")
const IS_FOR = new RegExp(`${ORDER.source}\\s+(?:for|about|announcing|para|sobre|pour|für|über|zum|zur|per|su)\\s+((?:[^,;:.!?\\n]|:(?=\\d))+)`, 'giu')
// ("Flyer for the bake sale" and "make us a flyer" ask, "We paint signs for shops" tells)
const TELLS = /^(?:we|they|he|she|i|wir|sie|nous|ils|nosotros|nós|noi) /
const isOrder = (text) => namesPaper(text) && !(TELLS.test(plain(text)) && !tokensOf(plain(text).split(new RegExp(ORDER.source, 'u'))[0]).some((word) => ASKS.has(word)))
const ORDERED = new RegExp(`^.*?${ORDER.source}\\s*(?:(?:for|about|announcing|para|sobre|pour|für|über|per|su)\\s+)?`, 'iu')
// ("sons" and "son's", "libary" and "library": one letter more or less, or an ending, and never "painter" for "painted")
const sameWord = (a, b) => { const [least, most] = a.length < b.length ? [a, b] : [b, a]; if (least.length < 3 || most.length - least.length > 3) return false; if (most.startsWith(least)) return most.length - least.length < 2 || least.length > 4; if (most.length - least.length !== 1 || least.length < 5) return false; let i = 0; while (least[i] === most[i]) i += 1; return least.slice(i) === most.slice(i + 1) }
/**
 * What they wrote that stands nowhere yet, as they wrote it: nothing of theirs is lost without a word. on: the texts of the page and what the
 * reply names. paper: the names of this kind of page. → { print, gone }: for the page a sentence of which no word stands, what a paper is
 * asked for, and a piece of a sentence of which half its words or more are missing; for the reply the missing words alone, never one that stands.
 */
export function nowhereOn(words, on, paper = []) {
  const there = new Set(tokensOf(plain(on.join('\n')))), names = new Set(tokensOf(plain(paper.join(' '))))
  const asked = new Map(), missing = (word) => { if (!asked.has(word)) asked.set(word, isMissing(word)); return asked.get(word) }
  const isMissing = (word) => word.length > 2 && !namesPaper(word) && !/\d/.test(word) && !AROUND.has(word) && !SMALL.has(word) && !PAID.has(word) && !names.has(word) && !there.has(word) && ![...there].some((other) => sameWord(word, other))
  const bare = (text) => text.replace(new RegExp(WHEN_IS.source, 'giu'), ' \u0001 ').replace(new RegExp(TIME_IS.source, 'giu'), ' \u0001 ').replace(new RegExp(ORDER.source, 'giu'), ' \u0001 ')
  const ownOf = (text) => tokensOf(plain(bare(text))).filter((word) => word.length > 2 && !/\d/.test(word) && !AROUND.has(word) && !SMALL.has(word) && !PAID.has(word)), lost = (text) => ownOf(text).filter(missing)
  // ("20 € la hora": what a price is for belongs to it)
  const unpaid = (text) => { const after = text.split(new RegExp(PRICE.source, 'iu'))[1]; return after !== undefined && tokensOf(plain(after)).some((word) => word.length > 2 && !PAID.has(word) && !there.has(word)) }
  // (the words that are missing and follow each other: "nail salon")
  const runs = (text) => bare(text).split('\u0001').filter((part) => !toUs(part.trim())).flatMap((part) => { const all = part.trim().split(/\s+/), sure = all.map((word) => tokensOf(plain(word)).some(missing)), also = all.map((word, i) => sure[i] || (word.length > 2 && !SMALL.has(plain(word)) && !tokensOf(plain(word)).some((one) => there.has(one) || PAID.has(one)))), off = all.map((_, i) => { let a = i, b = i; while (also[a - 1]) a -= 1; while (also[b + 1]) b += 1; return also[i] && sure.slice(a, b + 1).some(Boolean) }), out = []; let from = -1; for (let i = 0; i <= all.length; i += 1) { if (off[i] && from < 0) from = i; if (from >= 0 && !off[i]) { out.push(all.slice(from, i).join(' ').replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '')); from = -1 } } return out }).filter((one) => one.length > 3)
  const print = [...String(words).matchAll(IS_FOR)].map(([, text]) => text.trim()).filter((text) => lost(bare(text).split('\u0001')[0]).length && WHEN_IS.exec(text)?.index !== 0), gone = []
  const facts = factsIn(words)
  for (const sentence of linesOf(words)) {
    const own = ownOf(sentence)
    if (own.length && !own.some((word) => there.has(word)) && !asks(sentence) && own.some(missing)) { print.push(sentence); gone.push(sentence); continue }
    for (const piece of partsOf(sentence, facts)) {
      if (!lost(piece).length && !unpaid(piece)) continue
      if (!namesPaper(piece) && lost(piece).length * 2 >= ownOf(piece).length) print.push(piece.replace(/[.\s]+$/, ''))
      // ("Coffee cart menu", "a flyer to find a painter": what stands before the paper and behind it; "make us a" is said to us)
      const at = asks(piece) ? new RegExp(ORDER.source, 'iu').exec(piece) : null
      gone.push(...runs(at ? piece.slice(at.index + at[0].length) : piece))
    }
  }
  return { print: once(print), gone: once(gone) }
}
/** on: the texts of the page. off: (text) => whether it was only said to us. The request itself is no line, what stands behind its first piece is. */
export function ownSentences(words, on, off = () => false) {
  const about = subjectIn(words), page = plain(on.join('\n')), facts = factsIn(words), said = (text) => page.includes(plain(text).replace(/[.!?;,:]+$/, ''))
  const there = new Set(tokensOf(page)), has = (text) => tokensOf(text).every((word) => there.has(word) || AROUND.has(word) || SMALL.has(word))
  const told = (piece) => { const own = facts.filter((fact) => piece.includes(fact)); return own.length > 0 && own.every(said) && piecesOf(piece, facts).every((one) => tokensOf(one).every((word) => AROUND.has(word) || PAID.has(word) || about.own.has(word))) }
  return linesOf(words).flatMap((sentence, i) => {
    if (i < about.i) return []
    // (of the asking sentence what stands behind the subject; a sentence of its own stays whole)
    // ("Lost dog: Biscuit, brown beagle": what stands behind the colon is told as well)
    const [head, ...parts] = partsOf(sentence, facts), texts = i > about.i || (!isOrder(sentence) && !has(plain(head).replace(ORDER, ' '))) ? [sentence] : [...head.split(/:\s+/).slice(1), lastDayIn(head) ?? '', ...parts]
    // ("Please make a poster for the rebuild concert, May 7, 7 pm": the request is no line, a fact in it is)
    return withYears(texts.map((text) => (asks(text) && facts.some((fact) => text.includes(fact) && !said(fact)) ? text.replace(ORDERED, '') : text).trim()).filter((text) => /\p{L}/u.test(text))).map((text) => { const last = lastDayIn(text); return last && said(text.replace(last, '').replace(/ (?:is|are|will be)[\s.!]*$/i, '').trim()) ? last : text })
      .filter((text, j, all) => all.indexOf(text) === j && !said(text) && !told(text) && !asks(text) && !off(text))
  })
}

// (names as they wrote them, one behind the other: "Ben and Sue", "Mom, Dad & the kids" ends at Dad)
const NAME = "\\p{Lu}[\\p{L}'’.-]*(?: \\p{Lu}[\\p{L}'’-]*)*", NAMES = `${NAME}(?:(?:, | (?:and|&|y|e|et|und) )${NAME})*`
/** Whom a card is for and who signs it: only names the asking sentence puts behind "for" and "from". */
export function cardOf(words) {
  const [asks = ''] = linesOf(words), from = new RegExp(`(?<!\\p{L})(?:from|de parte de|von) ((?:the |our |la |el |die )?${NAMES}(?: family| team| class)?)`, 'u').exec(asks)?.[1], to = new RegExp(`(?<!\\p{L})(?:for|to|para|pour|für) (?:(?:my|our|mi|meu|minha|mon|ma|meine?n?) (?:\\p{Ll}+ ){1,2})?(${NAME})`, 'u').exec(asks)?.[1]
  return { ...(to && { name: to.replace(/['’]s$/, '') }), ...(from && { from: from.replace(/\.$/, '') }) }
}

const MONTHS = `${MONTH_IS}|januar|februar|märz|mai|juni|juli|oktober|dezember|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|janeiro|fevereiro|março|maio|junho|julho|setembro|outubro|novembro|dezembro|janvier|février|mars|avril|juin|juillet|août|septembre|octobre|novembre|décembre`
const ISSUE = '(?:issue|edition|newsletter|bulletin|bolet[ií]n|boletim|edición|edição|número|numéro|lettre|ausgabe|rundbrief|infobrief)'
const ISSUES = [new RegExp(`(?<!\\p{L})((?:${MONTHS})(?: (?:de )?20\\d\\d)?) (?:\\p{L}+ )?${ISSUE}(?!\\p{L})`, 'iu'), new RegExp(`(?<!\\p{L})${ISSUE}(?: (?:for|of|de|du|d['’]|do|vom|für))?(?: the month of)? ((?:${MONTHS})(?: (?:de )?20\\d\\d)?)(?!\\p{L}|\\.? \\d)`, 'iu'), /(?<!\p{L})((?:issue|no\.?|number|vol(?:ume|\.)?|ausgabe|número|numéro) ?\d{1,4}(?:, (?:issue|no\.?) ?\d{1,4})?)(?![\d-])/iu]
/** The month or the number they gave a newsletter's issue, as they typed it: "our June newsletter" → "June", or null. */
export function issueIn(words) {
  const one = ISSUES.map((each) => each.exec(String(words ?? ''))?.[1]).find(Boolean)
  return one ? one[0].toUpperCase() + one.slice(1) : null
}

/** A bare day, hour or number of theirs with the words it stands in: "April 2" is "We have a planning meeting on April 2". */
export function among(said, words) {
  if (!/\d/.test(said) && tokensOf(said).length > 1) return said
  const own = plain(said), about = subjectIn(words)
  for (const [i, sentence] of linesOf(words).entries()) {
    if (!plain(sentence).includes(own)) continue
    const piece = partsOf(sentence, factsIn(words)).slice(i > about.i ? 0 : 1).find((one) => plain(one).includes(own))
    return i > about.i && sentence.length <= 66 ? sentence.replace(/[.\s]+$/, '') : piece ?? said
  }
  return said
}

// where their sentences go on a page no agent wrote, and how long one may be there
const ROOM = { resume: ['', 0, 'more', 124, 6, 'text'], event: ['line', 120, 'what', 66, 10, 'text'], invite: ['line', 120, 'notes', 70, 3, 'text'], post: ['line', 120, 'facts', 46, 3, 'value'] }
/** Their own sentences on a page by rule, whole and in their order. → { content, left } left: what has no room, for the reply to name. */
export function withOwn(content, sentences, family) {
  const out = structuredClone(content), left = [], [one, most, many, each, count, field] = ROOM[family] ?? []
  if (family === 'news' || family === 'card') {
    const most = family === 'news' ? 600 : 220
    let body = ''
    for (const text of sentences) { const own = `${up(text)}${/[.!?…]$/.test(text) ? '' : '.'}`; if (body.length + own.length < most) body = body ? `${body} ${own}` : own; else left.push(text) }
    if (body && family === 'news') out.lead = { ...out.lead, body }; else if (body) out.inside = body
  } else if (many) for (const text of sentences) {
    const own = up(family === 'resume' ? text.replace(/^(?:and|then) /i, '') : text).replace(/(?<!\.\p{L}?\p{L})\.$/u, ''), reach = { event: 'reach', invite: 'rsvp' }[family]
    // (whom to call has a place of its own, on every template)
    if (reach && !out[reach] && own.length <= 74 && exactIn(own).found.some(({ kind }) => kind !== 'price')) { out[reach] = own; continue }
    if (own.length <= each && (out[many]?.length ?? 0) < count) (out[many] ??= []).push({ [field]: own }); else if (one && !out[one] && own.length <= most) out[one] = own; else left.push(text)
  }
  // (a menu, a cover: no place for a sentence, so what is not on it in other words is named)
  return { content: out, left, loose: many || ['news', 'card'].includes(family) ? [] : sentences }
}
