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
const LIST = 'plans?|roadmaps?|agendas?|flow ?charts?|mind ?maps?|diagrams?|lists?|timetables?|schedules?|calendars?|program(?:me)?s?|\\p{L}*plan|\\p{L}*liste|\\p{L}*kalender|listas?|horarios?|calendarios?|listes?|planning|calendriers?|programa|programm'
const A = '(?:an?|the|our|one|another|some|eine?n?|die|den|das|una?|la|el|une?|le)'
const AND = '(?:and|plus|also|as well as|und|sowie|dazu|y|et|&|,|;)'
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
const A_THING = /(?<!\p{L})(?:white|dry[- ]?erase|chalk|cutting|ironing|surf|skate|paddle|bulletin|circuit)[- ]?boards?$/iu, SELLS = /(?<!\p{L})(?:sell(?:s|ing)?|sale of|for sale|verkaufen|vend(?:o|emos|re|ons))(?!\p{L})[^.!?]*$/iu
const SOME = /^(?:an?|another|one|some|eine?n?|una?|une?)\s/iu
const NOUN = new RegExp(`^${A}\\s+(?:(?!${A}\\s)[\\p{L}'’-]+\\s+){0,3}?(?:${BOARD}|${LIST})(?![\\p{L}-])`, 'iu')
const END = new RegExp(`(?<=^|[\\s,;])${AND}\\s*(?:also|auch|también|aussi)?\\s*$`, 'iu'), BEGIN = new RegExp(`^[\\s,;]*${AND}\\s+`, 'iu')
const ABOUT = /^\s+(?:for|about|on|für|zum|zur|am|para|sobre|pour|sur)(?!\p{L})/iu, ABOUT_IT = /(?<!\p{L})(?:for|about|to|für|zum|zur|para|sobre|pour|sur)(?!\p{L})/iu
// ("for the team" says who works with it, not what the two are about)
const WHO = /^\s+\p{L}+\s+(?:(?:the|our|my|all|das|die|den|unser\p{L}*|el|la|los|las|nuestr\p{L}+|l[’']|les?|nos|notre)\s*)?(?:teams?|staff|crew|helpers?|volunteers?|us|me|everyone|committee|helfer\p{L}*|mitarbeiter\p{L}*|uns|equipo|voluntari\p{L}+|personal|équipe|bénévoles|nous)(?!\p{L})/iu
// "for the team please", "for the team too", "for the team with the jobs until then": no word of the design's
const ONLY_MANNERS = /^\s+(?:(?:please|too|also|as well|thanks|thank you|bitte|auch|danke|por favor|también|gracias|s[’']il (?:vous|te) pla[iî]t|aussi|merci)(?:\s+(?:please|thanks|bitte|danke|gracias|merci))?|with (?:the|all the|their|our) (?:jobs|tasks|chores|to-dos|steps)(?: until then)?)[.!]?$/iu
// a number, a day, a place, an address or a price; and what is in it or free: words that may be the design's though no comma parts them
const FACT = /[\d@$€£"“”„«»]|\p{L}\.\p{L}|(?<!\p{L})(?:at|in|im|bei|en|à)(?!\p{L})|(?<!\p{L})(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch|lunes|martes|miércoles|jueves|viernes|sábado|domingo|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|tomorrow|tonight|morgen|mañana|demain)s?(?!\p{L})/iu
const SAYS = /(?<!\p{L})(?:contain|allerg|traces?|warn|enth[aä]lt|spuren|contien|trazas|free|gratis|gratuit|kostenlos|(?:that|is|are|was|has|have|says?|notes?|notices?|reading|dass|ist|sind|hat|hinweis|que|es|son|hay|nota|est|sont)(?!\p{L}))/iu
// what is eaten and who may not: the design's, and nobody has to put a comma before it
const FOOD = /(?<!\p{L})(?:(?:pea|wal|hazel)?nuts?|almonds?|milk|dairy|eggs?|wheat|soy|sesame|gluten\p{L}*|la[ck]tos\p{L}*|vegan\p{L}*|vegetari\p{L}*|végan\p{L}*|végétari\p{L}*|halal|kosher|koscher|\p{L}*n(?:uss|üsse|üssen)|mandeln?|milch|eier|nuez|nueces|cacahuetes?|almendras?|leche|huevos?|noix|noisettes?|arachides?|amandes?|lait|œufs?)(?!\p{L})/iu
const HOLDS = /(?<!\p{L})(?:with|mit|con|avec)(?!\p{L})/iu, STOP = /\s*[\n\r]|[,;:(]|\s*[-–—](?=\s)/u
// any other mark: a stroke, a bullet, a small picture. What it parts nobody can say
const MARK = /[^\p{L}\p{M}\p{N}\s'’./-]|(?<!\p{L})\/|\/(?!\p{L})/u, MORE = new RegExp(`(?<!\\p{L})${AND.replace('|,|;', '')}(?!\\p{L})`, 'iu')
/** Where the nth letter of a text stands, spaces not counted: the same place in their text as typed and with its spaces made one. */
function placeOf(text, nth) {
  let at = 0
  for (let n = 0; at < text.length; at += 1) if (/\S/.test(text[at]) && (n += 1) > nth) break
  return at
}
const letters = (text) => text.replace(/\s+/g, '').length

/**
 * A design and something to work with in one request, for whatever makes the design alone: { part, text }. part is the other thing in
 * their own words, for the reply to name. text is what they typed, line for line, without the clause that plainly names it, so that "a
 * board with the jobs until then" is no line on the flyer. Only that clause ever goes, nothing behind a comma, a dash or the end of its
 * line ("..., everything contains nuts"), and in every doubt text is the whole: a number, a day, a place, a price, a second "and", what
 * something contains or says, a list that runs over commas. A line too many can be seen; one that is gone can't. What says what both
 * are about stays: "a task board for our open day, and a flyer" is a flyer for the open day. Null where nothing else is asked for,
 * where it may as well stand on the design, and where the words left name no design in an English request.
 */
export function besideOf(text) {
  const whole = workPart(text)
  if (!whole) return null
  const said = String(text).trim(), flat = said.replace(/\s+/g, ' '), from = letters(flat.slice(0, flat.indexOf(whole)))
  const at = placeOf(said, from), to = placeOf(said, from + letters(whole) - 1) + 1, before = said.slice(0, at), after = said.slice(to), part = said.slice(at, to)
  const [noun] = NOUN.exec(part) ?? [], tail = noun && part.slice(noun.length)
  if (!noun || !SOME.test(noun) || /^\s*[:(]/.test(tail) || NO_BOARD.test(tail) || A_THING.test(noun) || SELLS.test(before) || designNamed(noun)) return null
  const cut = STOP.exec(tail)?.index ?? tail.length, clause = tail.slice(0, cut), beyond = tail.slice(cut), about = ABOUT.test(clause) && !WHO.test(clause)
  // "with To do, Doing and Done" is what the board holds, and nobody can say where it ends
  const [line] = /^,[^\n\r]*/.exec(beyond) ?? [''], list = (HOLDS.test(clause) || /^,\s+(?:with|mit|con|avec)\s/i.test(line)) && (MORE.test(line) || line.split(',').length > 2)
  const first = END.test(before), head = before.replace(first ? END : /$^/, '').trimEnd().replace(/[,;]$/, ''), carried = about && !(first && (ABOUT_IT.test(head) || FACT.test(head)))
  // ("a budget of $200": the amount is the budget's)
  const facts = /budgets?$/i.test(noun) ? clause.replace(/^\s+(?:of|von|de)\s+[$€£]?\s?\d[\d.,]*\s?(?:[$€£]|dollars?|euros?|pounds?)?/iu, ' ') : clause
  // (words right behind "for the team" with no mark between, as one dictates: nobody can say whose they are)
  const behind = WHO.test(clause) && clause.replace(WHO, '').replace(ONLY_MANNERS, '').trim()
  const doubt = list || Boolean(behind) || /^[:(]/.test(beyond) || (!carried && (MORE.test(clause) || SAYS.test(clause) || FOOD.test(clause) || FACT.test(facts) || MARK.test(facts) || clause.trim().split(/\s+/).length > 9))
  const name = !doubt ? clause : SAYS.test(clause) || FOOD.test(clause) || MARK.test(facts) ? '' : clause.slice(0, Math.min(...[HOLDS, MORE].map((sign) => sign.exec(clause)?.index ?? clause.length))).trimEnd()
  // (designNamed knows a design by its English name)
  const answer = (words) => (designNamed(words) || !/^(?:an?|another|one|some)\s/i.test(noun) ? { part: `${noun}${name}`.replace(/\s+/g, ' '), text: words.trim() } : null)
  if (doubt) return answer(said)
  const kept = `${carried ? clause : ''}${beyond}`
  if (first) return answer(`${head}${kept}${after}`)
  // the work first: what it is for goes behind the design
  const rest = after.replace(BEGIN, ''), end = /[.!?](?=\s|$)|\s*[\n\r]/.exec(rest)?.index ?? rest.length
  return answer(`${before}${rest.slice(0, end)}${kept}${rest.slice(end)}`)
}

const PLEASE = /[,;]\s*(?:please|pls|bitte|por favor|s['’]il (?:vous|te) pla[iî]t|merci)\s*(?=[.!]?\s*$)/iu
const REQUESTS = /^\s*(?:(?:hi|hello|hey|hallo|hola|bonjour|salut)[\s,!]+)?(?:make|create|design|draw|print|build|(?:can|could|would) you|(?:i|we) (?:need|want)|i['’]d like|mach\p{L}*|erstell\p{L}*|gestalt\p{L}*|(?:ich|wir) (?:brauche|brauchen|möchte|möchten)|haz(?:me|nos)?|crea(?:me|nos)?|diseña\p{L}*|necesit\p{L}+|quier\p{L}+|fais|faites|crée[rz]?|je (?:veux|voudrais)|nous voulons)(?!\p{L})/iu
const TO_PRINT = /[:"“”„«»]|(?<!\p{L})(?:says?|saying|reads?|reading|words?|text|sagt|steht|dass|dice|diga|que|dit|disant)(?!\p{L})/iu
/** "Make a flyer for our bake sale, please": the last word is said to us, no line of the page. On "a sign that says no shoes, please" it is theirs to print. */
export function withoutPlease(text) {
  const said = String(text ?? ''), at = PLEASE.exec(said)?.index
  if (at === undefined) return said
  const last = said.slice(0, at).split(/[.!?](?=\s)|[\n\r]/).at(-1)
  return REQUESTS.test(last) && !TO_PRINT.test(last) ? said.replace(PLEASE, '') : said
}
