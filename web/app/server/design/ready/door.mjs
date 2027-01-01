// Which pages are made by rule when no agent answers: a flyer, a poster, an invitation or a sale sign for something people come to, with a
// day, an hour or a place. This is a list of what is let in, never of what is kept out: a kind, a headline or a language that is not
// recognized here goes the way it goes without these templates (the drawn starters in their words). With an agent nothing asks here. Pure.
//
//   ruleMakes({ kind, words, title, lang, design })   whether a page may be made by rule. title: the headline by rule (complete.mjs byRule)
//   timesSaid(words)                                  [days, hours] they name, in five languages
//   tellsChange(words)                                whether they tell of a change: "moved from 5 pm to 6 pm"
import { tokensOf } from '../words.mjs'
import { unasked } from './kinds.mjs'
import { withoutOpening } from './opening.mjs'
import { saysOf } from './sure.mjs'
import { monthsIn, weekdaysIn } from '../given.mjs'

const PAPERS = new Set(['event-flyer', 'poster', 'fundraiser-flyer', 'tournament-poster', 'garage-sale-sign', 'party-invitation', 'birthday-invitation', 'wedding-invitation', 'baby-shower-invitation'])
// (these say by their own name what people come to, so their headline may be who it is for: "Priya & Tom")
const FOR_SOMEBODY = new Set(['birthday-invitation', 'wedding-invitation', 'baby-shower-invitation'])
const NAMES = /^(?:von |de |para |pour |für |for )?\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’.-]*){0,2}(?: ?(?:&|and|und|et|y|e) \p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’.-]*){0,2})?$/u

// what people come to, as the last word of its name: "Spring concert", "Hill School bake sale", "Tuesday trivia night"
const EN = '(?:(?:bake|yard|garage|book|plant|rummage|tag|estate|toy|craft|jumble) sales?|(?:food|coat|blood|toy|book|clothing) drives?|fairs?|fundraisers?|part(?:y|ies)|concerts?|recitals?|shows?|festivals?|fest|carnivals?|parades?|picnics?|potlucks?|dinners?|suppers?|lunch(?:es|eon)?|breakfasts?|brunch|barbecues?|bbq|cookouts?|fish fry|(?:movie|game|trivia|quiz|craft|family|parents|open mic|karaoke|poker|bingo|pottery|reggae|question|poetry|music|art) night|gala|ball|dances?|prom|disco|karaoke|bingo|trivia|quiz|spelling bee|open mic|auctions?|raffles?|car wash|races?|fun run|5k|hikes?|tournaments?|contests?|competitions?|swim meet|swap(?: meet)?|markets?|bazaars?|workshops?|class|seminars?|lectures?|talks?|readings?|screenings?|meetings?|meetups?|reunions?|vigils?|memorial|ceremony|graduation|wedding|shower|anniversary|birthday|vow renewal|housewarming|open (?:house|day)|story (?:time|hour)|tastings?|tryouts|cleanup|clean-up|celebrations?|plays?|musical|yoga|zumba)'
// ("Bake sale at Hill School" goes on with where, when or for whom; "Party supplies", "Meeting room", "Dance shoes for sale" are other things)
const GOES_ON = '(?=\\s*(?:$|[.,:;!?()\\d–—"“-]|(?:at|in|on|by|with|and|to benefit|this (?=(?:mon|tues|wednes|thurs|fri|satur|sun|week|month|spring|summer|fall|winter|coming|year)\\p{L}*)|every|from|near|behind|under|mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\\p{L}*(?!\\p{L})|for (?!sale|rent|hire|lease)))'
// (before it, nothing that makes it a part of something else: "Parking for the festival", "Soup kitchen needs a dinner")
const HEAD = "(?:come to |join us for |you are invited to |you're invited to )?(?:(?!(?:for|to|of|at|in|on|from|by|with|without|about|after|before|during|is|are|was|were|be|will|has|have|we|they|i|need|needs|wanted|no|not|and|or|if|when|sell|sells|this|that|moved|closed|cancell?ed)(?!\\p{L}))[\\p{L}\\d][\\p{L}\\d'’.&-]* ){0,5}?"
const OURS = new Set('sign signs about their your this that with some another unser unsere unseren unserem eine einen nuestro nuestra nosso nossa notre para pour sobre need want please would like invite inviting invited come join advertising announcing announce promote promoting'.split(' '))
const BY_NAME = [
  [['en'], new RegExp(`^${HEAD}${EN}${GOES_ON}`, 'iu')],
  // the languages that say it first: "Concierto de primavera", "Le vide-grenier du quartier"
  [['es', 'pt', 'fr'], /^(?:(?:el|la|los|las|un|una|nuestr[oa]|o|a|um|uma|nosso|nossa|le|les|une|notre|invitaci[oó]n (?:a|al)|convite para (?:o|a)|invitation (?:à|au)) )?(?:(?:gran|grande|grand|1er|petit|petite) )?(?:concierto|kermés|kermes|kermesse|baile|cena|torneo|taller|mercadillo|boda|bautizo|fiesta|cine|feria|concerto|festa|bazar|jantar|torneio|oficina|palestra|casamento|feira|concert|vide-grenier|loto|bal|repas|fête|brocante|tournoi|atelier|mariage|marché|pique-nique)(?=\s*(?:$|[.,:;!?()\d–—"“-]|(?:de|del|da|do|das|dos|du|des|d['’]|en|em|para|pour|con|com|avec|al?|au|à|el|le|la|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|segunda|ter[cç]a|quarta|quinta|sexta|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|junina|solidari[oa])(?!\p{L})|d['’]))/iu],
  // and the one that joins it: "Das Herbstkonzert", "Flohmarkt"
  [['de'], /^(?:(?:das|der|die|den|unser|unsere|unseren|ein|eine|großes|großer) )?(?:\p{L}+\. )?\p{L}*(?:fest|konzert|flohmarkt|weihnachtsmarkt|basar|geburtstag|party|feier|hochzeit|turnier|lauf|elternabend|versammlung|töpferkurs|vortrag)(?=\s*(?:$|[.,:;!?()\d–—"“-]|(?:am|im|in|an|auf|um|von|vom|mit|bei|für|der|des|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)(?!\p{L})))/iu],
]
// (what is told of a change has an old day and a new one, and only their own sentence says which is which)
const CHANGE = /(?<!\p{L})(?:mov(?:ed|es|ing)|chang(?:ed|es|ing)|shifted|switch(?:ed|es|ing)|bumped|pushed|postponed|delayed|rescheduled|relocated|cancell?ed|cancell?ation|instead|no longer|not anymore|new (?:date|day|time|hours?|place|venue|location|address)|(?:now|from) \d{1,2}(?::\d\d)? ?(?:[ap]\.?m\.?)? (?:not|instead)|was (?:at|on)|cambi(?:ad[oa]|a|ó|amos)|aplazad[oa]|pospuest[oa]|trasladad[oa]|en vez de|en lugar de|cancelad[oa]|mud(?:ou|ado|ada|amos|ança)|adiad[oa]|em vez de|déplacée?|reportée?|décalée?|annulée?|au lieu|changement|verschoben|verlegt|geändert|abgesagt|statt|anstatt|statt dessen|fällt aus|ziehen um)(?!\p{L})/iu

const UNIT = "(?: ?(?:[ap]\\.?m\\b\\.?|uhr|h(?:rs?|oras?|eures?)?|o['’]clock)(?!\\p{L})|h[0-5]\\d(?!\\d))", CLOCK = '\\d{1,2}(?:[:.][0-5]\\d)?', WORD = '(?:noon|midnight|mittags?|mitternacht|mediod[ií]a|meio-dia|midi|minuit)', TO = ' ?(?:to|until|till|bis|a(?: las?)?|às|até(?: às)?|à|[-–—]) ?'
const ONE_HOUR = `(?:${CLOCK}${UNIT}|(?:[01]?\\d|2[0-3]):[0-5]\\d|${WORD})`
// ("at 7", "from 9 to 3", "a las 8": a number alone is an hour behind these words, and no street, "at 12 Oak St")
const BARE = new RegExp(`(?<=(?<!\\p{L})(?:[Aa]t|[Ff]rom|[Uu]m|[Aa]b|[Vv]on|[Gg]egen|[Aa] las?|[Dd]esde las?|[ÀàÁá]s?|[Dd]as|[Dd]e) )${CLOCK}(?:${TO}${CLOCK})?(?![\\d%/]|\\.\\d| ?[€$£]| \\p{Lu}| (?:de|of|kids|people|years|a[nñ]os|jahre|ans)(?!\\p{L}))`, 'gu')
const HOURS = new RegExp(`(?<![\\d$€£:.,/-])(?:(?:${ONE_HOUR}|${CLOCK})${TO}${ONE_HOUR}|${ONE_HOUR}(?:${TO}${CLOCK}(?![\\d.:/%]))?)`, 'giu')
const MONTH = '((?:jan|ene|feb|f[eé]v|mar|mär|apr|abr|avr|may|mai|jun|jui|jul|aug|ago|ao[uû]|sep|set|oct|okt|out|nov|dec|dez|dic|déc)\\p{L}*)'
const DATED = new RegExp(`(?:(\\p{L}+)\\.?,? (?:the |den |dem |el |le |o )?)?(?:(?<![\\d:.])(\\d{1,2})(?:\\.|st|nd|rd|th|er|º)? (?:of |de )?${MONTH}|(?<!\\p{L})${MONTH}\\.? (\\d{1,2})(?![\\d:]|h| ?(?:[ap]\\.?m|uhr)))`, 'giu'), NUMBERED = /(?<![\d./$€£:-])\d{1,2}(?:\/\d{1,2}|\.\d{1,2}\.)(?:\d{2,4})?(?!\d)/g
const aMonth = (word) => /^(?:may|mar|mars)$/iu.test(word) || monthsIn(word).size > 0
// ("Friday 9 to 3 and Saturday 10 to 1")
const FROM_TO = new RegExp(`(?<![\\d$€£.:/-])${CLOCK}${TO}${CLOCK}(?![\\d.:/%])`, 'giu')
/** How many days and how many hours they name, in five languages: "Samstag, 6. März, 9 bis 12 Uhr" is one of each. */
export function timesSaid(words) {
  const days = new Set()
  let rest = words.replace(NUMBERED, (said) => { days.add(said); return ' ; ' }).replace(DATED, (said, before, day, month, first, second) => {
    if (!aMonth(month ?? first)) return said
    days.add(`${day ?? second} ${(month ?? first).slice(0, 3).toLowerCase()}`)
    return before && !weekdaysIn(before).size ? `${before} ; ` : ' ; '
  })
  const named = weekdaysIn(rest).size
  let hours = 0
  for (const one of [HOURS, FROM_TO, BARE]) rest = rest.replace(one, () => { hours += 1; return ' ; ' })
  return { days: days.size + named, hours }
}

export const tellsChange = (words) => CHANGE.test(words)

/** Whether nothing stands between the asking and the event: "with the rules for the swim meet" is about rules. */
function asksForIt(words, title) {
  // (the headline may be written a little better than they typed it: then its last word is looked for)
  const said = withoutOpening(words).words, find = (text) => said.toLowerCase().indexOf(text.toLowerCase()), at = find(title) < 0 ? find(title.split(' ').at(-1)) : find(title)
  if (at < 0) return false
  const before = said.slice(0, at).split(/[.!?:\n]+(?=\s|$)/).at(-1)
  return tokensOf(unasked(before)).every((word) => word.length < 4 || OURS.has(word))
}

/** Whether a kind is ever made by rule, whatever they wrote. */
export const ruleKind = (kind, design = null) => PAPERS.has(kind?.id) && !design?.pieces
export function ruleMakes({ kind, words, title, lang = null, design = null }) {
  // (a poster and a story out of one request are two papers)
  if (!ruleKind(kind, design) || tellsChange(words)) return false
  // (two days and two hours: which hour is of which day, and of which event, is said by the order of their own words alone)
  const { days, hours } = timesSaid(words)
  if (days > 1 && hours > 1) return false
  const own = String(title ?? '').trim(), said = saysOf(words)
  if (!own || !['day', 'time', 'place'].some((one) => said.has(one)) || !asksForIt(words, own)) return false
  // (a headline of one language in a request read as another: what is said beside it would be in the wrong one)
  return BY_NAME.some(([langs, name]) => (!lang || langs.includes(lang)) && name.test(own)) || (FOR_SOMEBODY.has(kind.id) && NAMES.test(own))
}
