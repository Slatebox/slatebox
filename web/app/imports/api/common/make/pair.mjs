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
// a day, an hour, a price or a street: the design's own half says what it is about
const DAY = String.raw`(?<!\p{L})(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch|lunes|martes|miércoles|jueves|viernes|sábado|domingo|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|tomorrow|tonight|morgen|mañana|demain)s?(?!\p{L})`, FACT = new RegExp(`\\d|${DAY}`, 'iu')

// a day of a month, a weekday, an hour or a phone number behind a comma: "a sign-up sheet, May 3 at 7 pm, Hill Hall" tells of the
// design as much, so it stays on it. In a list of what the board holds ("with Week 1, Week 2") only from the first of these on
const DATED = new RegExp(`(?<!\\d)\\d{1,2}(?::\\d\\d|\\s*(?:[ap]\\.?m\\b|uhr|h\\b))|(?:\\d[\\s().-]*){7,}|(?<!\\p{L})(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mai|juni?|okt|dez|märz|ene|abr|ago|dic|janv|févr|avr|juil|août|déc)\\p{L}*\\.?\\s+\\d|\\d{1,2}\\.?\\s+(?:de\\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mai|juin|juil|août|okt|dez|märz|ene|abr|ago|dic|févr|avr|déc)|${DAY}`, 'iu')
const HOLDS = /^\s+(?:\p{L}+\s+){0,4}?(?:with|mit|con|avec)(?!\p{L})/iu
// ("Friday, March 12" is one day)
const WEEKDAY = new RegExp(`${DAY}$`, 'iu')
/** Where, in what follows the board's name, words begin that tell of the design as well; its length where none do. */
function sharedFrom(tail) {
  const starts = [...tail.matchAll(/[,;](?=\s)/g)].map(({ index }) => index).filter((at) => !WEEKDAY.test(tail.slice(0, at))), first = starts.find((at, i) => DATED.test(HOLDS.test(tail) ? tail.slice(at, starts[i + 1]) : tail.slice(at)))
  return first ?? tail.length
}

/**
 * A design and something to work with in one request, for whatever makes the design alone: { part, text }, the other thing in their
 * own words, and what they said without it, so that "a board with the jobs until then" is no line on the flyer. What says what both
 * are about stays: "a task board for our open day on May 8, and a flyer" is a flyer for the open day on May 8. Whoever uses text names
 * part, so nothing of theirs is lost without a word. Null where nothing else is asked for, where it may as well stand on the design,
 * and where the words left name no design in an English request.
 */
export function besideOf(text) {
  const part = workPart(text)
  if (!part) return null
  const said = String(text).replace(/\s+/g, ' ').trim(), at = said.indexOf(part), before = said.slice(0, at), after = said.slice(at + part.length)
  const [noun] = NOUN.exec(part) ?? [], tail = noun && part.slice(noun.length), about = noun && ABOUT.test(tail) && !WHO.test(tail)
  if (!noun || !SOME.test(noun) || /^\s*[:(]/.test(tail) || NO_BOARD.test(tail) || A_THING.test(noun) || SELLS.test(before) || designNamed(noun)) return null
  const cut = sharedFrom(tail), shared = tail.slice(cut), own = noun + tail.slice(0, cut)
  // (designNamed knows a design by its English name)
  const answer = (words) => (designNamed(words) || !/^(?:an?|another|one|some)\s/i.test(noun) ? { part: own, text: words.trim() } : null)
  if (END.test(before)) {
    const head = before.replace(END, '').trimEnd().replace(/[,;]$/, '')
    return answer(`${head}${about && !ABOUT_IT.test(head) && !FACT.test(head) ? tail : shared}${after}`)
  }
  // the work first: what it is for goes behind the design
  const rest = after.replace(BEGIN, ''), end = /[.!?](?=\s|$)/.exec(rest)?.index ?? rest.length
  return answer(`${before}${rest.slice(0, end)}${about ? tail : shared}${rest.slice(end)}`)
}
