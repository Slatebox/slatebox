// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What somebody takes back while they write: "spring concert may 7, no wait may 8". Only the last word of theirs counts. The old day, hour,
// price, number or place is no fact of the page: it is not printed, and nobody says it is missing.
//
//   standing(text, { agent })     the text as it stands once what was taken back is out: "spring concert may 8"
//                                 (a misspelled weekday is put right: "wendsday" is Wednesday)
//   withoutToldOff(words)         "$8. Forget the price" without either: { words, off }
//   standsNow(design, options)    a design with such words, turns and dates; the design itself when nothing was taken back
//
// agent: true for what an agent's page owes them. "March 6, not March 13" may leave the 13th off, while a page set by rule keeps such a
// sentence as they wrote it, since "open Saturday, not Sunday" tells its readers something.
//
// A pair has to be of the same sort and stand side by side, with nothing between but words that take something back.
//
// It is shy: to lose a day that holds is worse than to print one too many. "Friday, sorry, no Saturday", "wait at the gate", "May 7, actually
// May 8 is full", "$40, now $30" and "May 7 or maybe May 8" stay as they are, and so does everything else that can be read in two ways. Pure.
import { monthsIn, nearWeekday, weekdaysIn } from '../given.mjs'
import { AMOUNT as MUCH, SPACED } from './marks.mjs'

const MONTH = '(?:jan(?:uary|uar|vier)?|feb(?:ruary|ruar)?|mar(?:ch|zo|ço|s)?|märz|apr(?:il)?|may|mai|june?i?|july?i?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember|embre)?|de[cz](?:ember)?|enero|febrero|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|janeiro|fevereiro|março|maio|junho|julho|setembro|outubro|novembro|dezembro|février|avril|juin|juillet|août|septembre|octobre|décembre)'
const WEEKDAY = '(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|(?:segunda|ter[cç]a|quarta|quinta|sexta)(?:-feira)?|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)'
const NTH = '\\d{1,2}(?:st|nd|rd|th|\\.|er)?', DATE = `(?:${MONTH}\\.? ${NTH}(?![\\d:])|(?:the |el |le |den |am |dia )?${NTH} (?:of |de |do )?${MONTH})`
export const DAY = `(?:(?:this |next |on |am |el |le )?(?:${WEEKDAY},? (?:the )?${DATE}|${DATE}|${WEEKDAY}(?:,? the ${NTH}(?: of ${MONTH})?)?)(?:,? 20\\d\\d)?)`
const CLOCK = '(?:\\d{1,2}(?:[:.]\\d\\d)?(?: ?[ap]\\.?m\\b\\.?| ?uhr| ?h\\b)?|noon|midnight)'
export const HOUR = `(?:${CLOCK}(?: ?(?:to|until|till|-|–|bis|a|à|às) ?${CLOCK})?)`
const AMOUNT = `(?:[$€£] ?${MUCH}|(?<![\\d.,'’]|\\d[ \\u00a0\\u202f])${SPACED} ?[€£])`, PHONE = '(?:\\(?\\d{3}\\)?[-. ]?)?\\d{3}[-. ]\\d{4}', NUMBER = '\\d{1,4}(?:[.,]\\d\\d)?'
const PLACE = "(?:at|in|en|em|no|na|dans|à|im|in der) [^,.;:!?\\n]{2,40}?"

// the words that take something back for sure, those that do so only between two facts that match well, and the small ones that may stand among them
const TELLS = "scratch that|strike that|correction|i mean|i meant|make that|oops|whoops|quiero decir|quer dizer|je veux dire|ich meine|quatsch", SURELY = `(?:oh )?(?:no|nope)[\\s,.!…–—-]+wait|wait[\\s,.!…–—-]+(?:no|nope|sorry|i mean)|${TELLS}`
const MAYBE = "sorry|actually|wait|make it|rather|hold on|hang on|perdón|perdon|mejor|digo|espera|en realidad|desculpa|desculpe|melhor|na verdade|pardon|plutôt|attends|en fait|nein|doch|lieber|besser|halt|moment|entschuldigung"
const BACK = `${SURELY}|${MAYBE}|no|nope|não|nao|non`
const SMALL = "oh|ah|um|uh|it'?s|it is|that'?s|should be|is|to|on|at|do|ok|okay|or|better|now|let'?s|we mean|es|el|é|c'est|le|am|es ist"
// (each word here is read in one way only: "no wait" is its two words, one after the other)
const LINK = `((?:[\\s,.;:!…–—-]+(?:${TELLS}|${MAYBE}|no|nope|não|nao|non|${SMALL})(?![\\p{L}'’]))+)[\\s,.;:!…–—-]+`, whole_ = (words) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, 'iu')
const SURE = whole_(SURELY), LIKELY = whole_(MAYBE)
// ("friday, no, saturday": a "no" by itself takes back only between two marks)
const NO_ALONE = /[,.;:!…–—-]\s*(?:no|não|nao|non)\s*[,.;:!…–—-]/iu
// ("meet at the school, wait at the gate", "make it at the lake": these words have a sense of their own before a place)
const PLACED = whole_('sorry|actually|perdón|perdon|mejor|digo|en realidad|desculpa|desculpe|melhor|na verdade|pardon|plutôt|en fait|nein|doch|lieber|besser|entschuldigung')
// ("sorry, no Saturday" and "sorry, no $50 bills" say no to the second)
const DENIES = /(?<!\p{L})(?:no|não|nao|non)[\s]*$/iu
// ("May 7 or actually May 8?" is not decided yet)
const OR = /(?<!\p{L})or(?!\p{L})(?! rather)/iu
// what makes the second one a matter of its own: "May 8 is full", "May 8 too", "7 if you can", "May 8?"
const OWN_MATTER = /^,? ?(?:\?|(?:is|are|was|were|has|have|had|will|we|you|too|also|as well|if|works?|might|maybe|only|es|está|sind|ist|war|est|também|también|aussi|auch)(?!\p{L}))/iu
// a number that says nothing of what it is: "room 12, sorry 14 steps"
const BARE = /^(?!\d{3}-\d{4}$)\d{1,4}(?:[.,]\d\d)?(?: ?(?:to|-|–|a|à|às|bis) ?\d{1,4})?$/u, COUNTS_THINGS = /^ (?!(?:at|in|on|to|till|until|and|for|with|from|sharp|en|em|im|am|dans|per|each|a|an|the|no|not)(?!\p{L}))\p{L}/iu
/** Whether the words between two facts take the first back. rest: what stands behind the second. */
function takes(old, link, next, rest) {
  if (OR.test(link) || OWN_MATTER.test(rest)) return false
  if (SURE.test(link)) return true
  if (BARE.test(old) && BARE.test(next)) return false
  return (LIKELY.test(link) && !DENIES.test(link)) || NO_ALONE.test(link)
}
// what no name of a place has in it
const SAYS_MORE = /(?<!\p{L})(?:is|are|was|were|has|have|had|will|we|you|they|there|there['’]s|can|cannot|can['’]t|won['’]t|isn['’]t|aren['’]t|don['’]t|not?|only|full|closed|hay|está|están|tem|es|ist|sind)(?!\p{L})/iu
// (the new day has an hour of its own: "friday 3 pm, no wait, saturday 4 pm")
const OWN_HOUR = new RegExp(`^,? (?:(?:at|from|um|à|às|a las) ${HOUR}(?![\\p{L}\\d])|\\d{1,2}(?::\\d\\d| ?[ap]\\.?m| ?[-–] ?\\d|(?::\\d\\d)? ?uhr)|noon|midnight)`, 'iu')
// "May 7 (sorry, May 8)"
const ASIDE = new RegExp(` ?\\( ?((?:${BACK})(?!\\p{L})[^()\\n]{1,60})\\)`, 'giu')
// (the "Fri" of "Mon-Fri" and the "12" of "9-12" are no facts by themselves)
const at = (source) => new RegExp(`(?<![\\p{L}\\d$€£]|[\\p{L}\\d] ?[-–] ?)${source}(?![\\p{L}\\d])`, 'giu')
const DAYS = at(`(${DAY})((?:,? (?:at |from |um |à |às |a las )?${HOUR})?)${LINK}(${DAY}|the \\d{1,2}(?:st|nd|rd|th))`)
const PAIRS = [at(`(${HOUR})${LINK}(${HOUR})`), new RegExp(`(${AMOUNT})${LINK}(${AMOUNT}|${NUMBER})(?![\\p{L}\\d])`, 'giu'), at(`(${PHONE})${LINK}(${PHONE})`), at(`(${NUMBER})${LINK}(${NUMBER})`)]
const PLACES = new RegExp(`(?<!\\p{L})(${PLACE})(?=[\\s,.;:!…–—-]+(?:${BACK})(?!\\p{L}))${LINK}((?:${PLACE}|the [^,.;:!?\\n]{2,40}?))(?=\\s*(?:[,.;:!?\\n]|$))`, 'giu')
// "was gonna be friday but now its saturday"
// ("was 40, now 30" is a price with its old one, and both are wanted)
const TOLD = '(?:\\d{1,2}(?::\\d\\d(?: ?[ap]\\.?m\\b\\.?)?| ?[ap]\\.?m\\b\\.?| ?uhr)|noon|midnight)'
const WAS = new RegExp(`(?<!\\p{L})(?:it |this |that )?(?:was|were|used to be|had been)(?: (?:originally|first|going to be|gonna be|supposed to be|meant to be|planned for|scheduled for|set for|to be))*(?:(?: (?:on|for|at))? (?:${DAY}|${TOLD})| at \\d{1,2})[\\s,.;–—-]+(?:(?:but|and|then|we|had|have|has|been|it|is|it'?s|got|moved|changed|to|on|for|at)[\\s,]+)*?(?:now|moved to|changed to)(?!\\p{L})[\\s,:]*(?:(?:it|is|it'?s|on|at|to|be|will|for)\\s+)*(?=${DAY}|${CLOCK})`, 'giu')
// "march 6 not march 13 like i said on facebook"
const SAID = "(?:like|as) (?:i|we) (?:said|told|wrote|posted|put|had|announced)[^,.;:!?\\n]*"
const NOT_AS_SAID = new RegExp(`(?<=(?:${DAY}|${HOUR}))[\\s,(–—-]+(?:and )?not (?:on |at )?(?:${DAY}|${HOUR}) ${SAID}\\)?`, 'giu')
// (of days by their date and hours by the clock: "open Saturday, not Sunday" tells something)
const NOT = new RegExp(`(?<=${DATE})[\\s,(–—-]+(?:and )?not (?:on )?(?:${WEEKDAY},? )?${DATE}\\)?|(?<=${TOLD})[\\s,(–—-]+(?:and )?not (?:at )?${CLOCK}\\)?(?![\\d:]| ?[ap]m)|(?<!\\p{L})not (?:on |at )?(?:${DAY}|${TOLD}),? but (?=(?:on |at )?(?:${DAY}|${CLOCK}))|(?<!\\p{L})instead of (?:on |at |the )?(?:${DAY}|${TOLD})`, 'giu')

const monthOf = (text) => new RegExp(MONTH, 'iu').exec(text)?.[0] ?? null
/** The new one with what only the old one says: "6 pm, no wait 7" is 7 pm, "$5, sorry, 6" is $6. */
function carried(old, next) {
  const half = / ?[ap]\.?m\b\.?$/iu.exec(old)?.[0], mark = /^[$€£] ?/u.exec(old)?.[0] ?? '', behind = / ?[€£]$/u.exec(old)?.[0] ?? ''
  return `${mark && !/[$€£]/u.test(next) ? mark : ''}${next}${half && !/[ap]\.?m|noon|midnight/iu.test(next) && !/^(?:1[3-9]|2\d)/.test(next) ? half : ''}${behind && !/[$€£]/u.test(next) ? behind : ''}`
}
const RIGHT = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], RIGHTLY = /^(?:(?:sun|mon|tues|wednes|thurs|fri|satur)days?)$/i
function righted(word) {
  const day = RIGHTLY.test(word) ? null : nearWeekday(word.toLowerCase())
  if (day === null) return word
  const right = `${RIGHT[day]}${/days$/i.test(word) ? 's' : ''}`
  return /^\p{Lu}/u.test(word) ? `${right[0].toUpperCase()}${right.slice(1)}` : right
}
export function standing(text, { agent = false } = {}) {
  const whole = String(text ?? '').replace(/(?<![\p{L}\d@./-])\p{L}{6,10}(?![\p{L}\d@/-]|\.\p{L})/gu, righted), begun = whole.replace(ASIDE, ', $1')
  let out = begun
  // (twice at the most: "friday, no saturday, no wait sunday")
  for (let turn = 0; turn < 2; turn += 1) {
    out = out.replace(DAYS, (all, old, hour, link, next, from, text) => {
      if (!takes(old, all.slice(old.length + hour.length, all.length - next.length), next, text.slice(from + all.length))) return all
      const month = /^the \d/iu.test(next) ? monthOf(old) : null
      return `${month ? `${month} ${next.replace(/^the /iu, '')}` : next}${OWN_HOUR.test(text.slice(from + all.length)) ? '' : hour}`
    })
    for (const pattern of PAIRS) out = out.replace(pattern, (all, old, link, next, from, text) => {
      const rest = text.slice(from + all.length), range = / ?(?:to|until|till|-|–|bis) ?/iu
      // ("9-12, sorry, 2": which of the two is it)
      if (!takes(old, all.slice(old.length, all.length - next.length), next, rest) || (range.test(old) && !range.test(next)) || (BARE.test(next) && !SURE.test(link) && COUNTS_THINGS.test(rest))) return all
      return carried(old, next)
    })
    out = out.replace(PLACES, (all, old, link, next, from, text) => {
      // ("no dogs, sorry, no kids" holds no place, "no salão, desculpa, no ginásio" does; "meet at the school, wait at the gate" are two)
      if ([old, next].some((one) => (/^(?:na|em|en) /iu.test(one) && !/perd|digo|mejor|quiero|realidad|desculp|melhor|quer|verdade|n[ãa]o/iu.test(link)) || (/^no /iu.test(one) && !/desculp|melhor|quer dizer|verdade|n[ãa]o/iu.test(link)))) return all
      // ("at the hall, sorry, no parking at the school", "at the hall, sorry the school is full": the second says something of its own)
      if (SAYS_MORE.test(next.replace(/^\S+ /u, ''))) return all
      if (!takes(old, all.slice(old.length, all.length - next.length), next, text.slice(from + all.length)) || !(SURE.test(link) || PLACED.test(link) || NO_ALONE.test(`${link},`))) return all
      return /^the /iu.test(next) ? `${old.split(' ')[0]} ${next}` : next
    })
  }
  out = out.replace(WAS, '').replace(NOT_AS_SAID, '')
  if (agent) out = out.replace(NOT, '')
  return out === begun ? whole : out.replace(/ {2,}/g, ' ').replace(/ +([,.;!?])/g, '$1')
}
// What sounds like a change of mind, wherever it is said, and what does so only right beside the fact
const TOLD_OFF = /(?<!\p{L})(?:no,? wait|scratch (?:that|the)|strike that|delete that|disregard|correction|i meant?|make (?:that|the date|the time)|oops|whoops|typo|nvm|never ?mind|my bad|(?:is|was|got it|that'?s) wrong|should be|(?:change|switch|move) (?:it|that|the)|(?:on )?second thought|you know what|forget|drop the|leave (?:off|out)|take (?:off|out)|cancell?ed|after all|just (?:checked|counted|heard)|old (?:number|address|date|price)|earlier i|i told you|let'?s (?:do|say|go with|make)|lets (?:do|say|go with|make)|quiero decir|en realidad|me equivoqué|quer dizer|na verdade|errei|aliás|je veux dire|en fait|erreur|euh|ich meine|quatsch|korrektur|falsch|stimmt nicht|nicht mehr|vergiss|au temps pour moi|autant pour moi|oublie[zs]?|olvida|esquece|corrijo)(?!\p{L})|(?:^|[\n/])\s*\*/iu
const NEARBY = /(?<!\p{L})(?:so+rry|srry|actually|wait|hold on|hang on|rather|instead|better|make it|not|n['’]t|nope|perdón|perdon|mejor|digo|espera|desculpa|desculpe|melhor|opa|pardon|plutôt|enfin|attends|nein|lieber|doch|besser|moment|statt|sondern|sino)(?!\p{L})|(?<!\p{L})(?:no|não|nao|non)[,.;:!…–—-]*\s+(?:sorry|it|at|on|the|el|la|a las|às|le|à|am|um|\d|\p{L}+day|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*)(?!\p{L})/iu
/**
 * Whether a fact of theirs that an agent left off the page may be one they took back: their words correct something there. It is then named
 * in the reply and not set on the page by us ("make it the 13th" may be of the day, or of something else: they are the ones who know).
 */
export function mayBeTakenBack(said, words) {
  const text = String(words ?? ''), low = text.toLowerCase(), at = low.indexOf(String(said).toLowerCase().trim())
  if (TOLD_OFF.test(text)) return true
  return NEARBY.test(at < 0 ? text : text.slice(Math.max(0, at - 24), at + String(said).length + 32))
}
const SORTS = [['phone', at(PHONE)], ['price', new RegExp(`${AMOUNT}|(?<!\\p{L})(?:[\\p{L}\\d]+ (?:dollars?|bucks|cents|euros?|pesos|reais|pounds)|free|gratis|gratuit|kostenlos)(?!\\p{L})`, 'giu')], ['share', /\d+(?:[.,]\d+)? ?%/gu], ['hour', new RegExp(`(?<![\\p{L}\\d$€£.,/-])(?:${TOLD}|\\p{L}+ o['’]?clock|${CLOCK} ?(?:to|until|till|-|–|bis) ?${CLOCK})(?![\\p{L}\\d])`, 'giu')], ['day', new RegExp(`${at(DAY).source}|(?<!\\p{L})(?:today|tonight|tomorrow|(?:this|next) (?:week|weekend|month)|hoy|mañana|amanhã|demain|morgen)(?!\\p{L})`, 'giu')]]
// "32 players", "3rd floor" and "Studio B": what is counted, and which one of them
const COUNTED = /(?<![\d$€£.,:/-])(\d{1,4})(?:st|nd|rd|th|e|er|[ºª.])? (\p{L}{4,})/gu, NAMED = /(?<!\p{L})(\p{L}{4,}) (\d{1,4}|\p{Lu})(?![\p{L}\d]|[.,:]\d)/gu
const pairs = (text) => [...[...text.matchAll(COUNTED)].map(([, one, thing]) => [`# ${thing.toLowerCase()}`, one]), ...[...text.matchAll(NAMED)].map(([, thing, one]) => [thing.toLowerCase(), one])]
/** Whether another fact of the same sort as this one stands in some texts: another day for a day, another price for a price. */
export function anotherOf(said, texts) {
  const own = String(said).toLowerCase(), page = texts.join('\n'), there = pairs(page)
  if (pairs(String(said)).some(([thing, one]) => there.some(([same, other]) => same === thing && other !== one))) return true
  // ("Friday at 6, let's say 7:30": their bare 6 is an hour)
  return SORTS.some(([sort, pattern]) => (own.match(pattern) || (sort === 'hour' && /(?<!\p{L})(?:at|um|à|às|a las) \d{1,2}(?![\d.,:/%])/u.test(own))) && (page.match(pattern) ?? []).some((one) => !own.includes(one.toLowerCase())))
}
// "forget the price", "dont put the phone number actually", "never mind the date": one matter told off by its name, with nothing said of how it is
// set ("don't put the price at the top") and no "don't forget the price"
const MATTERS = { price: "price|cost|fee|precio|coste?|preço|preco|prix|tarif|preis|eintritt", phone: "(?:phone|telephone|cell)(?: number)?|number|(?:número de |numero de )?tel[eé]fono|telefone|(?:numéro de )?téléphone|telefon(?:nummer)?|nummer", day: "date|day|fecha|día|data|dia|jour|datum|tag", hour: "time|hour|hora|heure|uhrzeit" }
const ITS = "(?:the |my |our |that |any |el |la |lo del? |o |a |le |l['’]|den |das |die |der )?", OFF_NOW = "forget(?: about)?|never ?mind|nvm|skip|scratch|leave (?:off|out)|take (?:off|out)|(?:don['’]?t|do not) (?:put|print|show|include|mention|add|list|write)(?: down)?|olvida(?:te de)?|olvide|no (?:pongas|ponga|incluyas)|esquece|esqueça|não (?:coloque|coloca|ponha|inclua)|oublie[z]?|ne (?:mets|mettez) pas|vergiss|vergessen sie"
const HOW = "(?! ?(?:in|so|too|at|on (?:the )?(?:top|bottom|left|right|back|front|side)|under|over|above|below|next|before|after|first|last|twice|big|small|as|until|yet|of|for|and|night|en|arriba|abajo|muy|em|tão|si|trop|zu|so)(?!\\p{L}))"
const NAMED_OFF = Object.entries(MATTERS).map(([sort, names]) => [sort, new RegExp(`(?<!(?:don['’]?t|not|never|no|não|n['’]|nicht) )(?<!\\p{L})(?:(?:${OFF_NOW}) ${ITS}(?:${names})|(?:leave${sort === 'day' ? '' : '|take'}) ${ITS}(?:${names}) (?:off|out|away)|lass ${ITS}(?:${names}) weg)(?!\\p{L})${HOW}`, 'iu')])
const CLOCKS = at(`(?:${TOLD}|\\d{1,2} ?h(?:\\d\\d)?)`)
/** Whether they told a matter off by its name after they gave this one, the only one of its sort they had given till then. */
export function toldOff(said, words) {
  const text = String(words ?? ''), own = String(said ?? '')
  return NAMED_OFF.some(([sort, pattern]) => {
    const off = pattern.exec(text)
    if (!off) return false
    const kind = sort === 'hour' ? CLOCKS : SORTS.find(([name]) => name === sort)[1], given = new Set((text.slice(0, off.index).match(kind) ?? []).map((one) => one.toLowerCase().trim())), mine = (own.match(kind) ?? []).map((one) => one.toLowerCase().trim())
    return mine.length > 0 && given.size === 1 && mine.every((one) => given.has(one))
  })
}
// what is told off with its little words: "call 612-555-0177", "$35 a lesson", "at 7pm"; and what is only said to us about it: "todavía no lo sé"
const BEFORE_IT = "(?:(?:please |just )?(?:call|text|phone|tel\\.?|telephone|cost|price|entry|admission|tickets?|for|at|on|from|to|um|am|ab|für|à|le|a las|el|em|no|na|por|llama(?: al)?|ligue|appelez(?: le)?|entrada|eintritt|entrée|precio|preço|prix|preis):? ){0,2}", BEHIND_IT = "(?: ?(?:a|an|per|each|pro|por|par|the|/) ?\\p{L}+| each| (?:entry|admission|eintritt|entrada))?"
const TO_US = /^(?:(?:i|we)(?:['’](?:ll|m|re|ve)| )|it['’]?s? |still |not |for now|actually|please|sorry|tbd|to be|todav[ií]a|a[uú]n |ainda|noch |pas encore|on ne|je |ich |wir |no lo |não |bitte|that['’]?s? )/iu
/** The words without what they told off by its name, and without the telling: { words, off: ['$8'] }. The same words when nothing is sure. */
export function withoutToldOff(words) {
  let text = String(words ?? '')
  const off = []
  for (const [sort, pattern] of NAMED_OFF) {
    const told = pattern.exec(text)
    if (!told) continue
    const kind = sort === 'hour' ? CLOCKS : SORTS.find(([name]) => name === sort)[1], given = [...new Set((text.slice(0, told.index).match(kind) ?? []).map((one) => one.trim()))]
    // (told once and once only, before it is told off, and nothing of its sort after: "forget the date, it is May 8")
    if (given.length !== 1 || !toldOff(given[0], text) || kind.test(text.slice(told.index + told[0].length))) { kind.lastIndex = 0; continue }
    kind.lastIndex = 0
    // the telling, to the next mark, and behind it what is said to us alone
    const from = Math.max(...['. ', '! ', '? ', '\n', ', ', '; '].map((mark) => { const at = text.lastIndexOf(mark, told.index); return at < 0 ? 0 : at + mark.length })), rest = text.slice(from), end = /[.!?\n]|,(?=\s)|;/u.exec(rest)
    let after = end ? rest.slice(end.index) : ''
    for (let next = /^[,;]\s*([^,;.!?\n]+)/u.exec(after); next && TO_US.test(next[1]) && !/\d|@/u.test(next[1]); next = /^[,;]\s*([^,;.!?\n]+)/u.exec(after)) after = after.slice(next[0].length)
    const before = text.slice(0, from).replace(new RegExp(`(?:[,;]\\s*|\\s+|^)${BEFORE_IT}${given[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${BEHIND_IT}`, 'iu'), '')
    if (before === text.slice(0, from)) continue
    off.push(given[0])
    text = `${before.trimEnd()}${after ? (/[.!?;,]$/u.test(before.trimEnd()) ? ` ${after.replace(/^[,;.!?\s]+/u, '')}` : after) : ''}`.replace(/ +([,.;!?])/g, '$1').replace(/([.!?,;])[,;]/g, '$1').trim()
  }
  return { words: off.length ? text.replace(/(?<=^|[,.;!?]\s)(?:just |then )?say (?=\p{L}[^,;.!?\n]*$)/iu, '') : String(words ?? ''), off }
}
/**
 * Whether what an agent left off may be taken back, seen from its page: their words correct something, and where it is a day, an hour, a
 * price or a phone number, another one stands there in its place. "Friday" that nothing replaced still holds. around: their words around it.
 */
export function isReplaced(said, words, texts, around = said) {
  return toldOff(said, words) || mayBeTakenBack(around, words) && (!SORTS.some(([, pattern]) => String(said).match(pattern)) || anotherOf(said, texts))
}
const datesIn = (dates, words) => { const numbers = new Set((words.match(/\d+/g) ?? []).map(Number)), days = weekdaysIn(words), months = monthsIn(words); return (dates ?? []).filter(({ weekday, month, day }) => days.has(weekday) || (months.has(month) && numbers.has(day))) }
/** A design for the page set by rule: what was told off by its name is out of its words. off: what that was, to be named in the reply. */
export function ruledOff(design) {
  const { words, off } = withoutToldOff(design?.words)
  return { design: off.length ? { ...design, words, ...(design.turns && { turns: [words] }), dates: datesIn(design.dates, words) } : design, off }
}
const known = new WeakMap()
export function standsNow(design, { agent = false } = {}) {
  if (!design?.words) return design
  const held = known.get(design)?.[agent]
  if (held) return held
  const words = standing(design.words, { agent })
  const out = words === design.words ? design : { ...design, words, ...(design.turns && { turns: design.turns.map((turn) => standing(turn, { agent })) }), dates: datesIn(design.dates, words) }
  known.set(design, { ...known.get(design), [agent]: out })
  return out
}
