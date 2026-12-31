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
const LIST = 'plans?|roadmaps?|agendas?|flow ?charts?|mind ?maps?|diagrams?|lists?|timetables?|schedules?|calendars?|programs?|programmes?|\\p{L}*plan|\\p{L}*liste|\\p{L}*kalender|listas?|horarios?|calendarios?|listes?|planning|calendriers?|programa|programm'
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
