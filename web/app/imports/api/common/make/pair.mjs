// Two things asked for in one breath, one of them a design and the other work: "a flyer for it and a board with the jobs until
// then", "the menu and a timetable for the staff". The start conversation makes both, each as what it is; Ask Slatebox on an empty
// slate can only draw, so the board came as notes on the flyer (TEST, 2026-12-31). One it takes for a pair by mistake costs a plan
// to look at and nothing else: the agent reads the whole sentence there. Pure.
import { designNamed } from '../design/request.mjs'
import { readMake } from './read.mjs'
import { MAKE } from './list.mjs'

const DESIGNS = new Set(MAKE.filter(({ group }) => group === 'designs').map(({ id }) => id))
// English, German, Spanish and French, as people name them
const BOARD = 'boards?|kanban|trackers?|planner|to-?do lists?|task lists?|checklists?|budgets?|rotas?|rosters?|(?:sign-?up|sign-?in|guest) (?:sheets?|lists?)|spreadsheets?|\\p{L}*tafel|\\p{L}*aufgaben\\p{L}*|\\p{L}*checkliste|gästeliste|tablero|(?:lista de )?tareas|tableau|tâches'
// what may as well stand on the design itself, after "with": "a poster with the date and a list of the bands", "a map and a plan of the site"
const LIST = 'plans?|roadmaps?|agendas?|flow ?charts?|mind ?maps?|diagrams?|lists?|timetables?|schedules?|calendars?|program(?:me)?s?|\\p{L}*plan|\\p{L}*liste|\\p{L}*kalender|listas?|horarios?|calendarios?|listes?|planning|calendriers?|programa|programm|' +
  'time ?lines?|(?:org(?:ani[sz]ation(?:al)?)? ?|seating |bar |pie |line |gantt )?charts?|graphs?|maps?|matrix|scoreboards?|wireframes?|storyboards?|(?:score|tally|work)[- ]?sheets?|\\p{L}*tabellen?|\\p{L}*diagramme?|zeitstrahl|zeitleiste|mindmaps?|organigramm\\p{L}*|' +
  'tablas?|gr[áa]ficos?|gr[áa]fica|diagramas?|l[íi]nea de(?:l)? tiempo|cronolog[íi]a|mapas?(?: mental(?:es)?)?|esquemas?|organigramas?|graphiques?|diagrammes?|sch[ée]mas?|frise(?: chronologique)?|chronologie|carte mentale|' +
  'tabelas?|quadro|linha do tempo|fluxogramas?|tabell[ae]|mappa(?: mentale| concettuale)?|lavagna|elenc(?:o|hi)|diagramm[ai]|mappe|linea del tempo|scaletta|cuadros? comparativos?'
const A = '(?:an?|the|our|one|another|some|eine?n?|die|den|das|una?|uno|la|el|une?|le|uma?)'
// what joins a second thing to the first: the one list for what is cut out of the page's words (besideOf) and for what is named (askedOf)
const JOINED = 'and|plus|also|as well as|along with|together with|besides|next to it|und|sowie|dazu|außerdem|zusätzlich|daneben|y|además(?: de)?|junto con|aparte|et|ainsi (?:que|qu[\'’])|en plus|e|além de|junto com|mais|ed|oltre a|insieme a|&'
const AND = `(?:${JOINED}|,|;)`
const second = (words) => new RegExp(`(?<!\\p{L})${AND}\\s*(?:also\\s+|auch\\s+|también\\s+|aussi\\s+)?${A}\\s+(?:(?!${A}\\s|for\\s|of\\s|with\\s|für\\s|para\\s|pour\\s)[\\p{L}'’-]+\\s+){0,3}?(?:${words})(?![\\p{L}-])`, 'iu')
const JOINS = new RegExp(`(?<!\\p{L})${AND}(?!\\p{L})`, 'iu')
const BOARD_TOO = second(BOARD), LIST_TOO = second(LIST)
const FIRST = new RegExp(`(?<!\\p{L})${A}\\s+(?:(?!${A}\\s)[\\p{L}'’-]+\\s+){0,3}?(?:${BOARD}|${LIST})(?![\\p{L}-])[^.!?]*?(?<!\\p{L})${AND}\\s*${A}\\s+(?:[\\p{L}'’-]+\\s+){0,3}?`, 'iu')
const WITH = /(?<!\p{L})(?:with|showing|listing|mit|con|avec)(?!\p{L})[^.!?;]*$/iu
const WORK = new RegExp(`(?<!\\p{L})(?:${BOARD}|${LIST}|tasks?|jobs|to-?dos?|sheet)(?!\\p{L})`, 'iu')
// what stands in quotation marks is theirs to print
const plain = (text) => String(text ?? '').replace(/["“”„«»][^"“”„«»]*["“”«»]/g, ' ').replace(/\s+/g, ' ').trim()

/** Whether a name says that it is something to work with: "Opening Task Board", "Staff timetable"; never "Summer party". */
export const namesWork = (name) => WORK.test(String(name ?? ''))

/** Whether words that ask for a design ask for something to work with as well: a board, a plan, a list. */
export function workToo(text) {
  const words = plain(text)
  if (BOARD_TOO.test(words)) return true
  const list = LIST_TOO.exec(words)
  if (list && !WITH.test(words.slice(0, list.index))) return true
  // the work first: "a task board for our open day and a flyer"
  const first = FIRST.exec(words)
  return Boolean(first) && designNamed(words.slice(first.index + first[0].length))
}

/** Whether the words ask for both. tag: the choice pressed with them. */
export function asksPair(text, { tag = null } = {}) {
  const words = plain(text), { kinds } = readMake(words, { tag }), designs = kinds.filter((id) => DESIGNS.has(id))
  return (designs.length > 0 && kinds.length > designs.length) || ((designs.length > 0 || words.split(JOINS).some(designNamed)) && workToo(words))
}

const LEAD = new RegExp(`^${AND}\\s*(?:also\\s+|auch\\s+|también\\s+|aussi\\s+)?`, 'iu')
const NEXT = new RegExp(`(?<!\\p{L})${AND}\\s*(?=${A}\\s)`, 'giu')
/**
 * The half of their own words that asks for the thing to work with: "a board with the jobs until then" of "Make a flyer for our
 * opening and a board with the jobs until then". Null where it cannot be cut out surely; nothing is ever made up.
 */
export function workPart(text) {
  const said = String(text ?? '').replace(/\s+/g, ' ').trim()
  // (what stands in quotation marks is hidden, every other letter stays in its place)
  const words = said.replace(/["“”„«»][^"“”„«»]*["“”«»]/g, (quoted) => '_'.repeat(quoted.length))
  if (!workToo(said)) return null
  const list = LIST_TOO.exec(words), found = BOARD_TOO.exec(words) ?? (list && !WITH.test(words.slice(0, list.index)) ? list : null)
  let from, to
  if (found) {
    from = found.index + LEAD.exec(found[0])[0].length
    const end = /[.!?](?=\s|$)|;/.exec(words.slice(from))
    to = end ? from + end.index : words.length
  } else {
    // the work first: up to the word that joins the design to it
    const first = FIRST.exec(words), joins = [...words.matchAll(NEXT)].filter(({ index }) => index > first.index && index < first.index + first[0].length)
    from = first.index + first[0].search(new RegExp(`${A}\\s`, 'iu')); to = joins.at(-1)?.index ?? 0
  }
  const part = said.slice(from, to).replace(/[\s,:]+$/, '')
  // another design in it, or something else asked for behind it: not cut
  const rest = words.slice(from, to)
  return part.split(' ').length > 1 && part.length < 240 && !designNamed(rest) && ![...rest.matchAll(NEXT)].some(({ index }) => designNamed(rest.slice(index))) ? part : null
}

// a meeting of the board, a board of directors and a board game are none to work on
const NO_BOARD = /^\s+(?:meetings?|members?|games?|rooms?|elections?|retreats?|chairs?|nights?|of (?:directors|trustees|education|governors))(?!\p{L})/iu
// a thing to sell or to stand on: "we sell a sofa and a planner", "a lamp and a white board"
const A_THING = /(?<!\p{L})(?:white|dry[- ]?erase|chalk|cutting|ironing|surf|skate|paddle|bulletin|circuit|cork|cheese|charcuterie|chess|snow|key)[- ]?boards?$/iu, SELLS = /(?<!\p{L})(?:sell(?:s|ing)?|sale of|for sale|verkaufen|vend(?:o|emos|re|ons))(?!\p{L})[^.!?]*$/iu
const SOME = /^(?:an?|another|one|some|eine?n?|una?|uno|une?|uma?)\s/iu
const NOUN = new RegExp(`^${A}\\s+(?:(?!${A}\\s)[\\p{L}'’-]+\\s+){0,3}?(?:${BOARD}|${LIST})(?![\\p{L}-])`, 'iu')
const END = new RegExp(`(?<=^|[\\s,;])${AND}\\s*(?:also|auch|también|aussi)?\\s*$`, 'iu'), BEGIN = new RegExp(`^[\\s,;]*${AND}\\s+`, 'iu')
const ABOUT = /^\s+(?:for|about|on|für|zum|zur|am|para|sobre|pour|sur)(?!\p{L})/iu, ABOUT_IT = /(?<!\p{L})(?:for|about|to|für|zum|zur|para|sobre|pour|sur)(?!\p{L})/iu
// ("for the team" says who works with it, not what the two are about)
const WHO = /^\s+\p{L}+\s+(?:(?:the|our|my|all|das|die|den|unser\p{L}*|el|la|los|las|nuestr\p{L}+|l[’']|les?|nos|notre)\s*)?(?:teams?|staff|crew|helpers?|volunteers?|(?:two|three|four|five|six|all|both) of us|us|me|everyone|committee|helfer\p{L}*|mitarbeiter\p{L}*|uns|equipo|voluntari\p{L}+|personal|équipe|bénévoles|nous)(?!\p{L})/iu
// "for the team please", "for the team too", "for the team with the jobs until then": no word of the design's
const ONLY_MANNERS = /^\s+(?:(?:please|too|also|as well|thanks|thank you|bitte|auch|danke|por favor|también|gracias|s[’']il (?:vous|te) pla[iî]t|aussi|merci)(?:\s+(?:please|thanks|bitte|danke|gracias|merci))?|with (?:the|all the|their|our) (?:jobs|tasks|chores|to-dos|steps)(?: until then)?|(?:for|on|until|before) (?:it|then|that day|the day))[.!]?$/iu
// a number, a day, a place, an address or a price; and what is in it or free: words that may be the design's though no comma parts them
const FACT = /[\d@$€£"“”„«»]|\p{L}\.\p{L}|(?<!\p{L})(?:at|in|im|bei|en|à)(?!\p{L})|(?<!\p{L})(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch|lunes|martes|miércoles|jueves|viernes|sábado|domingo|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|tomorrow|tonight|morgen|mañana|demain)s?(?!\p{L})/iu
const SAYS = /(?<!\p{L})(?:contain|allerg|traces?|warn|enth[aä]lt|spuren|contien|trazas|free|gratis|gratuit|kostenlos|(?:that|is|are|was|has|have|says?|notes?|notices?|reading|dass|ist|sind|hat|hinweis|que|es|son|hay|nota|est|sont)(?!\p{L}))/iu
// what is eaten and who may not: the design's, and nobody has to put a comma before it
const FOOD = /(?<!\p{L})(?:(?:pea|wal|hazel)?nuts?|almonds?|milk|dairy|eggs?|wheat|soy|sesame|gluten\p{L}*|la[ck]tos\p{L}*|vegan\p{L}*|vegetari\p{L}*|végan\p{L}*|végétari\p{L}*|halal|kosher|koscher|\p{L}*n(?:uss|üsse|üssen)|mandeln?|milch|eier|nuez|nueces|cacahuetes?|almendras?|leche|huevos?|noix|noisettes?|arachides?|amandes?|lait|œufs?)(?!\p{L})/iu
const HOLDS = /(?<!\p{L})(?:with|mit|con|avec)(?!\p{L})/iu, STOP = /\s*[\n\r]|[,;:(]|\s*[-–—](?=\s)/u
// any other mark: a stroke, a bullet, a small picture. What it parts nobody can say
const MARK = /[^\p{L}\p{M}\p{N}\s'’./-]|(?<!\p{L})\/|\/(?!\p{L})/u, MORE = new RegExp(`(?<!\\p{L})${AND.replace('|,|;', '')}(?!\\p{L})`, 'iu')
// the columns a board of work has: two of them on a flyer are that board, drawn on it
const COLUMNS = 'to[ -]?do|doing|in progress|done|backlog|blocked|zu tun|offen|in arbeit|erledigt|fertig|por hacer|pendientes?|en (?:curso|proceso)|haciendo|hecho|à faire|en cours|terminé|fait|a fazer|em (?:andamento|curso)|fazendo|feito|concluído|da fare|in corso|fatto|te doen|mee bezig|bezig|klaar'
export const COLUMN = new RegExp(`^(?:${COLUMNS})$`, 'iu')
// what surely belongs to the thing to work with, and is no word of the page: its columns ("with To do, Doing and Done"), its jobs
// ("with bake, sell and clean up"), what stands behind its colon ("for the staff: Ana mornings, Ben Monday 9 to 12")
const COLUMN_NEXT = new RegExp(`^(?:${COLUMNS})(?!\\p{L})`, 'iu'), BETWEEN = /^(?:\s*,\s*(?:(?:and|und|y|et|e|&)\s+)?|\s+(?:(?:and|und|y|et|e)|&)\s+)/iu, WITH_IT = /^\s*,?\s+(?:with|mit|con|avec)\s+/iu
const FOR_IT = /^\s+(?:(?:for|about) (?:it|this|that)|dafür|para (?:ello|eso)|pour (?:ça|cela))(?!\p{L})/iu, BUDGET = /budgets?$/iu
const OPENS = /(?<!\p{L})(?:open\p{L}*|entry|admission|welcome|bring|cash|rain|offen|geöffnet|eintritt|willkommen|abiert\p{L}*|entrada|bienvenid\p{L}*|ouvert\p{L}*|entrée|bienvenue)(?!\p{L})/iu
// a name and when that person works; never a price, a way to reach somebody, a date or a day that begins the line
const WORKS = /^(?!(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch|lunes|martes|miércoles|jueves|viernes|sábado|domingo|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(\p{Lu}\p{L}+)\s+[^$€£@"“”„«»]+$/iu, PAID = /[$€£@"“”„«»]|(?<!\p{L})(?:euros?|dollars?|pounds?)(?!\p{L})|\d{3}|\p{L}\.\p{L}/iu
const TIMES = /\d{1,2}(?::\d\d)?\s?(?:am|pm|uhr|h|to|bis|-|–|a)(?!\p{L})|(?:day|tag|mittwoch|lunes|martes|miércoles|jueves|viernes|sábado|domingo|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)s?(?!\p{L})/iu
// ("Ana morgens": when in the day)
const PARTS = /(?<!\p{L})(?:mornings?|afternoons?|evenings?|nights?|weekends?|morgens?|vormittags?|mittags?|nachmittags?|abends?|mañanas?|tardes?|noches?|matins?|soirs?|après-midi)(?!\p{L})/iu
const MONTH_DAY = /(?<!\p{L})(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mai|juni|juli|okt|dez|ene|abr|mayo|ago|dic|juin|juillet|août)\p{L}*\.?\s+\d|\d{1,2}\.?\s+(?:de\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mai|okt|dez|ene|abr|ago|dic|juin|août)/iu
// ("a cheese board $12": it has a price of its own, so it is sold on the page; "a sign-up list $5 entry" has none)
const PRICED = /^\s+(?:for |für |por |à |a )?(?:[$€£]\s?\d+(?:[.,]\d+)*|\d[\d.,]*\s?(?:[$€£]|dollars?|euros?|pounds?)(?!\p{L}))(?=\s*(?:$|[.,;:)\n]|(?:and|or|und|oder|y|et|ou|e)(?!\p{L})))/iu
const WORKED_ON = new RegExp(`(?:${BOARD})$`, 'iu')
// ("a flyer, a timetable and a list of jobs": what stands before the last one, behind a comma)
const BEFORE_IT = new RegExp(`,\\s*((?:an?|another|one|some|eine?n?|una?|une?)\\s+(?:(?!${A}\\s)[\\p{L}'’-]+\\s+){0,3}?(?:${BOARD}|${LIST})\\s*${AND}\\s*)$`, 'iu')
/** Two such things or more in a row, "a timetable for the staff and a list of jobs": up to the name of the last, where nothing but who works with it stands between. */
function chained(noun, tail) {
  const who = WHO.exec(tail)?.[0] ?? '', joined = new RegExp(`^\\s*${AND}\\s*`, 'iu').exec(tail.slice(who.length))?.[0], next = joined && NOUN.exec(tail.slice(who.length + joined.length))?.[0]
  if (!next || !SOME.test(next) || A_THING.test(next)) return noun
  const all = `${noun}${who}${joined}${next}`
  return chained(all, tail.slice(all.length - noun.length))
}
const REACH = /@|\d{3}[\s.-]\d{3,}|\d{7,}|\+\d|(?<!\p{L})(?:www\.|https?:)|\p{L}\.\p{L}{2,}/iu
/** How much of what stands behind the name of the thing is surely its own: up to there, or 0. */
function ownUntil(noun, tail) {
  const who = WHO.exec(tail)?.[0].length ?? 0, said = (text) => SAYS.test(text) || FOOD.test(text) || OPENS.test(text)
  const colon = /^\s*:\s*/.exec(tail.slice(who || (FOR_IT.exec(tail)?.[0].length ?? 0)))
  if (colon) {
    const from = (who || (FOR_IT.exec(tail)?.[0].length ?? 0)) + colon[0].length, end = from + (/[.!?](?=\s|$)|[;\n\r]/.exec(tail.slice(from))?.index ?? tail.length - from), held = tail.slice(from, end)
    // (up to the first item that is a reader's to know: a way to reach somebody, what is in it, what is free)
    const sums = BUDGET.test(noun)
    let at = 0
    for (const step of [...held.matchAll(/\s*,\s*(?!\d{3}(?!\d))(?:(?:and|und|y|et)\s+)?|\s+(?:and|und|y|et)\s+/giu), { index: held.length, 0: '' }]) {
      const from = at ? at + (/^(?:\s*,\s*(?:(?:and|und|y|et)\s+)?|\s+(?:and|und|y|et)\s+)/iu.exec(held.slice(at))?.[0].length ?? 0) : 0, item = held.slice(from, step.index)
      if (said(item) || FOR_READERS.test(item) || REACH.test(item)) break
      if (MONTH_DAY.test(item) || !(sums ? !/["“”„«»]/.test(item) : !FACT.test(item) || (who > 0 && WORKS.test(item) && (TIMES.test(item) || PARTS.test(item)) && !PAID.test(item)))) return 0
      at = step.index
    }
    return at ? from + at : 0
  }
  const holds = WITH_IT.exec(tail.slice(who))
  if (!holds) return 0
  const from = who + holds[0].length
  let at = from, columns = 0
  for (let next = from; ;) {
    const column = COLUMN_NEXT.exec(tail.slice(next))
    if (!column) break
    columns += 1; at = next + column[0].length
    const step = BETWEEN.exec(tail.slice(at))
    if (!step) break
    next = at + step[0].length
  }
  if (columns > 1) return at
  // (three jobs or more, the last behind "and": where it ends is plain. "The jobs, food and music" is not)
  const list = tail.slice(from), items = list.split(/\s*,\s*|\s+(?:and|und|y|et)\s+/iu)
  return /^[^,]+(?:,[^,]+)+?,?\s+(?:and|und|y|et)\s+[^,]+$/iu.test(list) && items.length > 2 && !new RegExp(`^${A}\\s`, 'iu').test(list) && !said(list) && !MARK.test(list.replace(/,/g, ' ')) && items.every((one) => one.trim().split(/\s+/).length < 4 && !FACT.test(one)) ? tail.length : 0
}
// what a reader of the page has to know, though it stands behind the other thing: what is in it, what is free, who may come, how to pay
const FOR_READERS = /(?<!\p{L})(?:contain\p{L}*|traces?|warn\p{L}*|enth[aä]lt|enthalten|spuren|contien\p{L}*|cont[eéê]m|conter|contengono|contenere|trazas|traços|tracce|free|gratis|gratuit\p{L}*|kostenlos|says?|mentions?|notes?|notices?|hinweis|nota|allowed|only|no|nur|keine?|solo|sólo|só|sin|sans|ohne|sem|senza|libre|livre|liber[oa])(?!\p{L})/iu
const TOLD_IT = /(?<!\p{L})(?:says?|mentions?|notes?|notices?|hinweis|nota)(?!\p{L})/iu, LED = /^\s*(?:with|mit|con|avec|by|at|in|on|for|of|to|until|from|that|which|who|bis|für|von|am|im|bei|para|de|en|pour|à|du)(?!\p{L})/iu
const ITS_JOBS = /^\s+with (?:the|all the|their|our) (?:jobs|tasks|chores|to-dos|steps)(?: until then)?(?!\p{L})/iu, PARTED = new RegExp(`\\s*(?:[,;:(•|]|\\s[-–—/]\\s|(?<!\\p{L})(?:${AND.slice(3, -1).replace('|,|;', '')})(?!\\p{L}))\\s*|\\s+(?=(?:(?:please )?(?:call|text|phone|ring|e-?mail|write|contact|tel\\.?|ruf\\p{L}*|llam\\p{L}*|appele[rz]?)\\s+[^,;]*[\\d@]|(?:everything|all|alles|alle|todos?|todas?|tout|tous|toutes)\\s))`, 'iu')
const PLAIN_FACT = /\d+\s+\p{Lu}\p{L}+/u
/**
 * Where nobody can say surely where the other thing ends: how much of what stands behind its name leaves the page with it. All of it, up
 * to the first words that are a reader's to know, and it is named whole (the lead, 2026-12-31: a budget stood on an invitation).
 */
function doubtUntil(noun, tail) {
  const who = WHO.exec(tail)?.[0].length ?? 0, from = who + (ITS_JOBS.exec(tail.slice(who))?.[0].length ?? 0), sums = BUDGET.test(noun)
  const theirs = (text) => (/^\s*(?:with|mit|con|avec)(?!\p{L})/iu.test(text) ? TOLD_IT.test(text) || FOOD.test(text.replace(/\p{L}*allerg\p{L}*/giu, '')) : FOR_READERS.test(text) || FOOD.test(text) || OPENS.test(text) || REACH.test(text))
  // ("for the team dogs welcome", as one dictates it)
  if (from && /^\s+\p{L}/u.test(tail.slice(from)) && !LED.test(tail.slice(from)) && PARTED.exec(tail.slice(from))?.index !== 0) return from
  let colon = false
  for (let at = from; at < tail.length;) {
    const sign = PARTED.exec(tail.slice(at)), begins = sign?.index === 0 ? sign[0].length : 0, next = PARTED.exec(tail.slice(at + begins)), end = next ? at + begins + next.index : tail.length, text = tail.slice(at + begins, end)
    if (theirs(text) || (at > from && begins && !(colon && who) && !sums && (MONTH_DAY.test(text) || PAID.test(text) || PLAIN_FACT.test(text)))) return at
    colon ||= Boolean(begins) && sign[0].includes(':')
    if (colon && !who && !sums && begins && (MONTH_DAY.test(text) || PLAIN_FACT.test(text))) return at
    at = Math.max(end, at + 1)
  }
  return tail.length
}
/** Where the nth letter of a text stands, spaces not counted: the same place in their text as typed and with its spaces made one. */
function placeOf(text, nth) {
  let at = 0
  for (let n = 0; at < text.length; at += 1) if (/\S/.test(text[at]) && (n += 1) > nth) break
  return at
}
// where a sentence ends: not at "am 8. Mai", "9 a.m. on", "St. Mary"
const ENDS = /(?<!(?<!\p{L})(?:\p{L}|\p{L}\.\p{L}|st|dr|mr|mrs|ms|no|nr))\.(?=\s+\S)(?!(?<=\d\.)\s+(?:jan|feb|mär|apr|mai|jun|jul|aug|sep|okt|nov|dez))|[!?](?=\s|$)|\.(?=\s*$)|\s*[\n\r]/iu
const letters = (text) => text.replace(/\s+/g, '').length

/**
 * A design and something to work with in one request, for whatever makes the design alone: { part, text }. part is the other thing in
 * their own words, for the reply to name. text is what they typed, line for line, without the clause that plainly names it, so that "a
 * board with the jobs until then" is no line on the flyer. What belongs to that thing goes, its columns, its jobs, its sum, and in doubt as
 * well (a budget stood on a wedding invitation, TEST 2026-12-31); part then holds every word that went. What a reader of the page has to know stays, wherever
 * it stands: what is in the food, what is free, how to pay, a phone number, a day, a place, a price. What says what both are about stays
 * too: "a task board for our open day, and a flyer" is a flyer for the open day. Null where nothing else is asked for,
 * where it may as well stand on the design, and where the words left name no design in an English request (design: one is being made, so
 * nothing has to name it).
 */
export function besideOf(text, { design = false } = {}) {
  const last = workPart(text)
  if (!last) return null
  const said = String(text).trim(), flat = said.replace(/\s+/g, ' '), whole = `${BEFORE_IT.exec(flat.slice(0, flat.indexOf(last)))?.[1] ?? ''}${last}`, from = letters(flat.slice(0, flat.indexOf(whole)))
  const at = placeOf(said, from), to = placeOf(said, from + letters(whole) - 1) + 1, before = said.slice(0, at), after = said.slice(to), part = said.slice(at, to)
  const [one] = NOUN.exec(part) ?? [], noun = one && chained(one, part.slice(one.length)), tail = noun && part.slice(noun.length), surely = noun && ownUntil(noun, tail)
  if (!noun || !SOME.test(noun) || (/^\s*[:(]/.test(tail) && !surely && !WORKED_ON.test(noun)) || NO_BOARD.test(tail) || A_THING.test(noun) || SELLS.test(before) || (!BUDGET.test(noun) && PRICED.test(tail)) || designNamed(noun)) return null
  let own = surely, cut = own || (STOP.exec(tail)?.index ?? tail.length), clause = tail.slice(0, cut), beyond = tail.slice(cut), about = !own && ABOUT.test(clause) && !WHO.test(clause)
  // "with To do, Doing and Done" is what the board holds, and nobody can say where it ends
  const [line] = /^,[^\n\r]*/.exec(beyond) ?? [''], list = (HOLDS.test(clause) || /^,\s+(?:with|mit|con|avec)\s/i.test(line)) && (MORE.test(line) || line.split(',').length > 2)
  const first = END.test(before) || /[,;]\s*$/.test(before), head = before.replace(first ? END : /$^/, '').trimEnd().replace(/[,;]$/, '')
  let carried = about && !(first && (ABOUT_IT.test(head) || FACT.test(head)))
  // ("a budget of $200": the amount is the budget's)
  // ("to fill in" is no place)
  const facts = /budgets?$/i.test(noun) ? clause.replace(/^\s+(?:of|von|de)\s+[$€£]?\s?\d[\d.,]*\s?(?:[$€£]|dollars?|euros?|pounds?)?/iu, ' ') : clause.replace(/(?<!\p{L})to (?:fill|sign) (?:in|out|up)(?!\p{L})/iu, ' ')
  // (words right behind "for the team" with no mark between, as one dictates: nobody can say whose they are)
  const behind = WHO.test(clause) && clause.replace(WHO, '').replace(ONLY_MANNERS, '').trim()
  const doubt = !own && (list || Boolean(behind) || /^[:(]/.test(beyond) || (!carried && behind !== '' && (MORE.test(clause) || SAYS.test(clause) || FOOD.test(clause) || FACT.test(facts) || MARK.test(facts) || clause.trim().split(/\s+/).length > 9)))
  // ("a sign-up sheet at the town hall": where to sign up is a guest's to know)
  if (doubt && /sign-?(?:up|in) (?:sheet|list)s?$/iu.test(noun) && /^\s+(?:at|on)\s/iu.test(tail)) return { part: `${noun}${clause}`.replace(/\s+/g, ' ').trim(), text: said }
  if (doubt) { own = doubtUntil(noun, tail); clause = tail.slice(0, own); beyond = tail.slice(own); carried = false }
  const name = clause.replace(/[\s,;:(•|–—-]+$/u, '')
  // (designNamed knows a design by its English name)
  const answer = (words) => (design || designNamed(words) || !/^(?:an?|another|one|some)\s/i.test(noun) ? { part: `${noun}${name}`.replace(/\s+/g, ' '), text: words.trim() } : null)
  // ("June 12 and call Rosa": the words left never grow together)
  const kept = `${carried ? clause : ''}${beyond}`.replace(/^(?=[\p{L}\d])/u, ' ')
  // ("..., apple pie $4. And a timetable for the staff.": one full stop is enough)
  if (first) return answer(`${head}${kept}${/[.!?]$/.test(head) && !kept ? after.replace(/^\s*[.!?]+/, '') : after}`)
  // the work first: what it is for goes behind the design
  const rest = after.replace(BEGIN, ''), end = ENDS.exec(rest)?.index ?? rest.length
  return answer(`${before}${rest.slice(0, end)}${kept}${rest.slice(end)}`)
}

// ---- which kinds of drawing their words ask for -------------------------------------------------------------------------

// a design as six languages name one, and what is only described by what is done with it: "something to hang on the door"
const PRINTED = '(?:fl[iy]ers?|leaflets?|brochures?|posters?|invitations?|invites?|menus?(?: boards?)?|(?:sandwich|welcome) boards?|(?:price|wine|drinks?) lists?|badges?|name ?tags?|labels?|stickers?|banners?|logos?|bookmarks?|postcards?|(?:[\\p{L}’\'-]+ )?cards?|ads?|tickets?|newsletters?|resumes?|certificates?|signs?|door hangers?|announcements?|thumbnails?|(?:book|album) covers?|story|stories|posts?|program(?:me)?s?|handouts?|' +
  '(?<!(?:web|landing|home)[ -]?)pages?|flugbl[aä]tt(?:er)?|plakate?|einladung(?:en)?|speisekarten?|preislisten?|schild(?:er)?|aush[aä]ng|urkunden?|etikett(?:en)?|visitenkarten?|geburtstagskarten?|postkarten?|gutscheine?|aufkleber|seite|' +
  'volantes?|folletos?|carteles|cartel|p[óo]ster(?:es)?|invitaci(?:ón|on|ones)|men[úu]s?|letreros?|tarjetas?|etiquetas?|certificados?|pancartas?|p[áa]gina|affiches?|d[ée]pliants?|prospectus|faire-part|pancartes?|[ée]tiquettes?|certificats?|' +
  'cartaz(?:es)?|panfletos?|folhetos?|convites?|card[áa]pios?|cart(?:ão|ões)|placas?|volantin[oi]|locandin[ae]|manifest[oi]|invit[oi]|cartell[oi]|bigliett[oi]|etichett[ae]|certificat[oi]|pagina)'
const TO_USE = '(?:(?:something|anything|a thing|one|etwas|was|algo|quelque chose|qualcosa)(?: \\p{L}+)? (?:(?:we|i|they|people) can |to |zum |para |pra |à |da |per )(?:hang|hand|put|give|stick|print|send|post|pin|tape|aush[aä]ngen|aufh[aä]ngen|austeilen|verteilen|ausdrucken|drucken|colgar|repartir|imprimir|pegar|entregar|accrocher|afficher|distribuer|imprimer|pendurar|distribuir|appendere|stampare|distribuire|affiggere)|(?:something|etwas|algo|quelque chose|qualcosa) (?:nice )?(?:for|für|para|pour|per) (?:the |our |das |die |unser |el |la |le |o |a |il )?(?:notice ?board|bulletin board|door|window|wall|fridge|front desk|counter|schwarze brett|t[üu]r|fenster|puerta|ventana|porte|vitrine|porta|janela|mural|finestra))'
// (a week, a timetable and a program may be either: a finished page is one, and so is a drawing of the hours)
const HOURS = /(?:timetable|schedule|calendar|program(?:me)?|agenda|planning|horario|calendario|calendrier|programa|programm|kalender|(?:wochen|stunden|kurs|trainings)plan)s?$/iu
const MAKES = "(?:make|create|design|draw|build|do|show|need|want|like|give|get|have|print|write|sketch|mach|mache|macht|erstell\\p{L}*|zeichne\\p{L}*|gestalte\\p{L}*|brauche\\p{L}*|möchte\\p{L}*|hätte\\p{L}*|haz(?:me|nos)?|hacer(?:me|nos)?|crea(?:me|nos)?|dibuja(?:me|nos)?|diseña(?:me|nos)?|necesit\\p{L}+|quier\\p{L}+|queremos|faire|fazer|fais|faites|faut|crée[rz]?|dessine[rz]?|veux|voudrais|voulons|faça|faz|crie|desenhe|preciso(?: de)?|precisamos(?: de)?|quero|fammi|fai|crea|disegna(?:mi)?|voglio|vorrei|serve|abbiamo bisogno di)"
const ART = "(?:an?|the|our|my|this|one|another|some|two|three|eine?[nmr]?|die|den|das|der|unser\\p{L}*|mein\\p{L}*|una?|uno|un['’]|el|la|los|las|nuestr\\p{L}+|mi|une|le|les|notre|mon|ma|uma?|os?|nossa?|il|lo|gli|nostr\\p{L}|mio|mia)"
const TOLD = "(?:for|of|with|on|in|at|to|from|about|that|which|who|where|when|we|i|saying|says|showing|comparing|and|or|plus|please|too|as|by|für|von|vom|mit|über|zu|zum|zur|der|des|die|das|dass|am|im|bis|und|oder|bitte|mit|aus|para|de|del|con|sobre|que|y|o|en|por|do|da|dos|das|com|e|du|des|d['’]\\p{L}+|pour|avec|sur|et|ou|qui|di|dei|delle|degli|della|per|su|che|ed?|con)"
const STANDS = `(?=\\s*(?:$|[.,;:!?()\\n–—])|\\s+(?:${TOLD}|comparati(?:f|ve|vo|va)s?|zeigen|anzeigen|darstellen|machen)(?!\\p{L})|\\s+-\\s)`
const TABLE = 'tables?'
const WORDS = `(?:(?!(?:${ART}|${TOLD}|and|und|y|et|e|into|like|als|como|en|comme|sous|come|em)(?!\\p{L}))[\\p{L}\\d’'-]+\\s+){0,3}?`
const LIKE = '(?:as|into|like|als|in form|como|en forma de|comme|sous forme de|come|sotto forma di|em forma de|in eine[nr]?|zu eine[mr])'
const ASKS = new RegExp(`(?:(?<head>(?:^|(?<=[.!?:;\\n])\\s*|(?<!\\p{L})${MAKES}\\s+)(?:(?:please|just|only|now|then|me|us|mir|uns|ich|wir|bitte|also|auch|noch|außerdem|zusätzlich|dazu|también|además|aussi|également|também|anche|here is|plan)[\\s,:]+){0,3})|(?<like>(?<!\\p{L})${LIKE}\\s+)|(?<held>(?<!\\p{L})(?:(?:in|on|to|auf|en|dans|sur|em|su|em)\\s+(?=(?:an?|eine[rmn]?|una?|une|uma?|uno)\\s)|numa?\\s+))|(?<more>(?:(?<!\\p{L})(?:${JOINED})|,|;)\\s*(?:(?:and|und|y|et|e|also|auch|dazu|außerdem|zusätzlich|noch|también|además|aussi|également|também|anche|then|dann|danach|luego|después|ensuite|depois|on the other \\p{L}+)\\s+){0,2}))` +
  `(?:${ART}\\s*)?(?:(?<use>${TO_USE})|${WORDS}(?:(?<printed>${PRINTED})|(?<work>${BOARD}|${LIST}|${TABLE}))${STANDS})`, 'giu')
const ONE_OF = /^(?:an?|another|one|some|two|three|eine?[nmr]?|una?|uno|un['’]|une|uma?)\s/iu, OURS = /^(?:the|this|die|den|das|der|el|la|los|las|le|les|os?|a|as|il|lo|gli)\s/iu
// ("we would love a flyer", "mach aus der Liste einen Flyer": a page asked for in any other place of the sentence)
const A_PAGE = new RegExp(`(?<!\\p{L})(?:an?|eine?[nmr]?|una?|une|uma?|uno)\\s+${WORDS}(?:${PRINTED})${STANDS}`, 'iu')
const PLACED = /^\s+(?:by|at|near|in|on|next|outside|beside|from|am|im|bei|vor|en|junto|cerca|près|devant|à|perto|vicino|presso)(?!\p{L})/iu, TAKES = /(?<!\p{L})(?:bring|carry|pack|mitbringen|trae[rnd]?\p{L}*|apporte[rz]?|traga\p{L}*|porta(?:te|re))(?!\p{L})[^.!?]*$/iu
const ON_IT = new RegExp(`^(?:${LIST})$`, 'iu'), SEATS = /(?<!\p{L})tables?$/iu, TABLE_OF = /^\s+(?:of|with|showing|comparing|that|for comparing)(?!\p{L})/iu
const IN_IT = new RegExp(`\\s*(?:[,;:.!?()\\n–—]|(?<!\\p{L})(?:and|plus|und|y|et|e|ed)(?!\\p{L})|\\s-\\s)`, 'iu')

/**
 * Which kinds of drawing their words ask for, the one place that says so: { drawing, printed, things }. printed: a design, or something to
 * hang up or hand out. drawing: only another kind is asked for, a table, a mind map, a board, a list, and then no finished page takes its
 * place. things: what is asked for beside a design, each in their own words ("a timeline", "a list of jobs"), for the reply to name where
 * only the design is made. design: a design is asked for whatever the words say (a choice pressed, a name the agent gave). In every doubt
 * neither: then the agent says. English, German, Spanish, French, Portuguese and Italian.
 */
export function askedOf(text, { design = false } = {}) {
  // (what stands in quotation marks is theirs to print: hidden, every other letter stays in its place)
  const said = String(text ?? '').replace(/[ \t]+/g, ' ').trim().slice(0, 4000), words = said.replace(/["“”„«»][^"“”„«»]*["“”«»]/g, (quoted) => '_'.repeat(quoted.length))
  const found = []
  ASKS.lastIndex = 0
  for (let match = ASKS.exec(words); match; match = ASKS.exec(words)) {
    const { head, like, held, more, use, printed, work } = match.groups, lead = (head ?? like ?? held ?? more).length, from = match.index + lead + (/^\s*/.exec(match[0].slice(lead))[0].length), to = match.index + match[0].length
    const how = head !== undefined ? 'head' : like !== undefined ? 'like' : held !== undefined ? 'held' : 'more', name = words.slice(from, to), before = words.slice(0, from), tail = words.slice(to)
    // (what is passed over may hold the next one: ", como gráfico")
    const end = ASKS.lastIndex
    ASKS.lastIndex = Math.max(from, match.index + 1)
    if (how === 'more' && !use && !ONE_OF.test(name)) continue
    if (work && (NO_BOARD.test(tail) || A_THING.test(name) || /(?<!\p{L})(?:notice|pin|key|white|black)[- ]?boards?$/iu.test(name))) continue
    // ("a table by the entrance", "bring a laptop and a checklist", "and a schedule: 9 am swimming": where to find them, what to take along, what stands on the page)
    if (work && SEATS.test(name) && PLACED.test(tail)) continue
    if (work && how === 'more' && (TAKES.test(before) || (ON_IT.test(work) && /^\s*[:(]/.test(tail)))) continue
    if (work && how === 'more' && (SELLS.test(before) || (SEATS.test(name) && !TABLE_OF.test(tail)) || (ON_IT.test(work) && WITH.test(before.split(/[.!?\n]/).at(-1))))) continue
    ASKS.lastIndex = end
    found.push({ how, name, from, to, tail, kind: use || printed ? 'printed' : how !== 'more' && HOURS.test(name) ? 'either' : 'work' })
  }
  // "make the table into a poster": what it is made of is not asked for. "on a map", beside a design, is on the design
  const turned = found.some(({ how }) => how === 'like'), asked = found.filter(({ how, name }) => !(turned && how === 'head' && OURS.test(name)))
  const printed = design || asked.some(({ kind }) => kind === 'printed') || (!asked.some(({ kind, how }) => kind === 'work' && how !== 'more') && A_PAGE.test(words)), work = asked.filter(({ kind, how }) => kind === 'work' && !(printed && how === 'held'))
  const things = !printed ? [] : work.map(({ from, to, tail, name }) => {
    // ("with To do, Doing and Done" goes on behind its comma: the board is named without it)
    const end = IN_IT.exec(tail)?.index ?? tail.length, clause = /^\s*,/.test(tail.slice(end)) ? tail.slice(0, end).replace(new RegExp(`\\s*${HOLDS.source}.*$`, 'iu'), '') : tail.slice(0, end)
    return clause.trim().split(/\s+/).length > 8 || clause.includes('_') ? name : said.slice(from, to + clause.length).trim()
  })
  return { printed, drawing: !printed && work.length > 0, things: [...new Set(things)] }
}
const SAME = /(?<!\p{L})(?:same|again|another one|likewise|(?:das|den|die) ?(?:gleiche|selbe)|dasselbe|noch ?mal|noch eine[ns]?|lo mismo|igual|otra vez|otro|la même|le même|pareil|encore|o mesmo|a mesma|de novo|lo stesso|la stessa|ancora)(?!\p{L})/iu
/** askedOf the newest words, or, where they name nothing and ask for the same again, of the last words before them that did. earlier: oldest first. */
export function askedNow(text, earlier = []) {
  const now = askedOf(text), named = (one) => one.printed || one.drawing
  return named(now) || !SAME.test(String(text ?? '')) ? now : earlier.toReversed().map((one) => askedOf(one)).find(named) ?? now
}

const ALLERGY = /(?<!\p{L})\p{L}*al+erg/iu
const TO_CALL = /(?<!\p{L})(?:call|text|phone|ring|write|e-?mail|contact|reach|rsvp|tel|anruf\p{L}*|ruft?|meldet|melden|schreib\p{L}*|zusagen?|llam\p{L}*|escrib\p{L}*|confirm\p{L}*|appele[rz]?|téléphone\p{L}*|écri\p{L}*|lig(?:ue|ar|uem)|chiam\p{L}*|scriv\p{L}*)(?!\p{L})/iu
const TO_COME = /(?<!\p{L})(?:entry|admission|tickets?|(?:per|a) (?:person|head|child|adult)|adults?|eintritt|pro (?:person|kopf|kind)|entrada|por persona|entrée|par personne|ingresso|a persona|entradas|por pessoa)(?!\p{L})/iu
const WHO_COMES = /(?<!\p{L})(?:welcome|allowed|adults only|members only|ages? \d+|willkommen|erlaubt|bienvenid\p{L}*|permitid\p{L}*|bienvenue?s?|admis\p{L}*|benvenut\p{L}*|ammess\p{L}*|bem-vind\p{L}*)(?!\p{L})/iu
const bare = (piece) => piece.replace(new RegExp(`^(?:[\\s,;:–—-]|(?:${JOINED})(?!\\p{L}))+`, 'iu'), '').replace(/[\s.!?;,]+$/, ''), opens = (re, text) => re.exec(text)?.index === 0, closes = (re, text) => { const found = re.exec(text); return Boolean(found) && found.index + found[0].length === text.length }
/** What is in the food, whoever it was said to. */
const WHAT_IS_IN = /(?<!\p{L})(?:contain(?:s|ing)?|enth(?:ält|aelt|alten)|contienen?|contient|contiennent|cont[ée]m|contêm|contengono|contenente)\s+\p{L}/iu, NONE_OF = /(?<!\p{L})(?:glut|la[ck]tos|lattos)/iu
export const inTheFood = (piece) => ALLERGY.test(piece) || WHAT_IS_IN.test(piece) || NONE_OF.test(piece) || (FOOD.test(piece) && SAYS.test(piece))
/** What a reader of the page has to know: what is in the food, how to reach the host, what a guest pays, who may come. Said to readers, "call 555-0142", "entry $5": "Ann sells entry tickets, $5" is somebody's job. */
export const forGuests = (piece) => { const text = bare(piece); return inTheFood(piece) || (REACH.test(text) && opens(TO_CALL, text)) || (PAID.test(text) && /\d/.test(text) && (opens(TO_COME, text) || closes(TO_COME, text))) || closes(WHO_COMES, text) }
/** A text in its pieces, each with where it begins and ends: cut at a comma, a colon, a full stop, "and". */
export function piecesAt(text) {
  const out = []
  for (let at = 0; at < text.length;) {
    const sign = PARTED.exec(text.slice(at)), begins = sign?.index === 0 ? sign[0].length : 0, next = PARTED.exec(text.slice(at + begins)), stop = /[.!?](?=\s)/.exec(text.slice(at + begins))
    const end = Math.min(next ? at + begins + next.index : text.length, stop ? at + begins + stop.index + 1 : text.length)
    if (text.slice(at + begins, end).trim()) out.push({ from: at + begins, to: end, text: text.slice(at + begins, end) })
    at = Math.max(end, at + 1)
  }
  return out
}
export { JOINED as AND_MORE, PAID, REACH }

const PLEASE = /[,;]\s*(?:please|pls|bitte|por favor|s['’]il (?:vous|te) pla[iî]t|merci)\s*(?=[.!]?\s*$)/iu
const REQUESTS = /^\s*(?:(?:hi|hello|hey|hallo|hola|bonjour|salut)[\s,!]+)?(?:make|create|design|draw|print|build|(?:can|could|would) you|(?:i|we) (?:need|want)|i['’]d like|mach\p{L}*|erstell\p{L}*|gestalt\p{L}*|(?:ich|wir) (?:brauche|brauchen|möchte|möchten)|haz(?:me|nos)?|crea(?:me|nos)?|diseña\p{L}*|necesit\p{L}+|quier\p{L}+|fais|faites|crée[rz]?|je (?:veux|voudrais)|nous voulons)(?!\p{L})/iu
const TO_PRINT = /[:"“”„«»]|(?<!\p{L})(?:says?|saying|reads?|reading|words?|text|sagt|steht|dass|dice|diga|que|dit|disant)(?!\p{L})/iu
const BRIEF = /^Draw an? [^:\n]{1,80}: /, TURN = '\nThen: '
/** "Make a flyer for our bake sale, please": the last word is said to us, no line of the page. On "a sign that says no shoes, please" it is theirs to print. */
export function withoutPlease(text) {
  const said = String(text ?? ''), [start] = BRIEF.exec(said) ?? ['']
  // (the start page sends "Draw a flyer: " and their own words, turn by turn)
  if (start) return start + said.slice(start.length).split(TURN).map(withoutPlease).join(TURN)
  const at = PLEASE.exec(said)?.index
  if (at === undefined) return said
  const last = said.slice(0, at).split(ENDS).at(-1)
  return REQUESTS.test(last) && !TO_PRINT.test(last) ? said.replace(PLEASE, '') : said
}
