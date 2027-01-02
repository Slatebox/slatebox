// A real board asked for in words, in Ask Slatebox on a slate that holds none: "Set up a smart task board for the opening day",
// "Draw how we get ready, as a board with the columns To do, Doing and Done". It is made as a board whose cards can be dragged and
// added, never as notes that look like one (TEST, 2026-12-31: both came as plain notes). The columns a person names are the
// board's, exactly those and in their order, whatever an agent drafts; the agent only writes the cards. In doubt null: the words are
// drawn as before. Pure, so the page, the server and the tests read the same.
import { createLaneWorkshop, validateWorkshop } from 'slateboxjs/workshops/model'
import { cardsKeepSteps, listHeading, namesColumns, wantsDrawingToo } from './first-slate.mjs'
import { namedKinds } from './start-kind.mjs'
import { nativeRequestKind } from './native-canvas-conversation.mjs'
import { noteRequest, noteRequestProblem } from './note-requests.mjs'
import { readMake } from './make/read.mjs'
import { MAKE } from './make/list.mjs'
import { asksPair } from './make/pair.mjs'
import { MESSAGE_MAX, fitsWords } from './words-limit.mjs'

const DESIGNS = new Set(MAKE.filter(({ group }) => group === 'designs').map(({ id }) => id))
const oneLine = (message) => (typeof message === 'string' ? message.replace(/\s+/g, ' ').trim() : '')
const B = '(?<!\\p{L})', E = '(?!\\p{L})'
const A = '(?:an?|one|another|new|our|my|eine?n?|unser(?:e|en)?|una?|nuestr[oa]|une?|notre|uma?|noss[oa]|nostr[oa])'
const FEW = "(?:[\\p{L}\\p{N}'’-]+ ){0,4}?"
// a board as each language says it; a French "tableau" or a Portuguese "quadro" is as often a table, so its columns must be a board's
const BOARD = '(?:[\\p{L}-]*boards?|kanban|[\\p{L}-]*tafel|tableros?|bacheca|lavagna)', TABLE_OR_BOARD = '(?:tableau|quadro)'
const NO_BOARD = /(?<!\p{L})(?:(?:white|chess|circuit|skate|surf|snow|key|dash|score|bill|clip|black|chalk|cork|card|mother|mood|vision|story|bulletin|notice|cutting|ironing|departure|leader)[ -]?boards?|boards? (?:of directors|games?|meetings?|members?|rooms?|decks?|papers?))(?!\p{L})/giu
const COLUMN = '(?:columns?|lanes?|spalten?|columnas?|colonnes?|colunas?|colonn[ae])'
const NAMED = new RegExp(`${B}${COLUMN}(?: (?:called|named|for|namens|llamadas|appelées|chamadas|chiamate))?(?:\\s*:\\s*|\\s+)(.+)$`, 'iu')
const BEFORE = new RegExp(`${B}(?:with|mit|con|avec|com)(?: (?:the|den|las|les|as|le))? ([^.;:!?]+?) (?:as )?${COLUMN}${E}`, 'iu')
const ASKED = new RegExp(`${B}${A} ${FEW}(?:${BOARD}|${TABLE_OR_BOARD})${E}`, 'iu'), HEADED = new RegExp(`^(?:[\\p{L}'’-]+ ){0,4}?${BOARD}${E}`, 'iu')
const DOUBTFUL = new RegExp(`${B}${TABLE_OR_BOARD}${E}`, 'iu')
const TURNED_DOWN = new RegExp(`${B}(?:not|no|never|don[’']t|instead of|rather than|without|kein(?:e|en)?|nicht|statt|sin|sans|pas|sem|não|non|senza)${E}[^.,;!?]{0,24}${BOARD}${E}`, 'iu')
const HOW = /^(?:how|what|why|which|when|who|explain|tell me|wie|was|warum|cómo|qué|comment|pourquoi|como|come|perché)(?!\p{L})/iu
const CHANGES = /^(?:please )?(?:turn|convert|change|move|rename|delete|remove|sort)(?!\p{L})/iu
// "Set up a smart task board for …", "Erstelle ein Kanban-Board für …": a board of tasks by its name, asked for as the thing to make
const MAKES = `^(?:(?:please|bitte|can you|could you|por favor|kannst du|i need|we need|i want|we want|i(?:'|’)?d like|ich brauche|wir brauchen|quiero|necesito|let(?:'|’)?s|help me|give (?:me|us))[, ]+)*(?:(?:set up|setup|make|create|build|start|add|prepare|erstelle?|mach|baue?|crea|haz|prepara|crée|créez|fais|faites|crie|faça|fai)(?: (?:me|us|mir|uns))? )?`
const TASKS = '(?:smart (?:[\\p{L}-]+ ){0,2}board|(?:smart )?(?:task|to-?do|scrum|sprint|kanban)[ -]board|kanban|aufgaben-?(?:board|tafel)|tablero (?:kanban|de tareas)|tableau (?:kanban|de tâches)|quadro (?:kanban|de tarefas))'
// (the board itself, not a picture of one, and not one that is there: "make our task board blue")
const THING = "(?:(?!(?:of|about|from|for|on|in|von|über|de|sobre|sur|di)\\s)[\\p{L}\\p{N}'’-]+ ){0,4}?"
const GOES_ON = '(?=\\s*(?:$|[.,:;!?])|\\s+(?:for|with|about|to|on|that|where|of|and|so|in|by|für|mit|zum|zur|über|para|con|sobre|pour|avec|com|per)(?!\\p{L}))'
const TASK_BOARD = new RegExp(`${MAKES}${A} ${THING}${TASKS}${E}${GOES_ON}`, 'iu')
// "Set up a board for the move with columns for each room": columns they leave to the agent to name
const WITH_COLUMNS = new RegExp(`${MAKES}${A} ${THING}${BOARD}${E}${GOES_ON}[^.!?]*${B}${COLUMN}${E}`, 'iu')
/** Whether these words leave it to the agent which columns there are: they speak of columns and name none. */
export const leavesColumns = (message) => WITH_COLUMNS.test(oneLine(message))
// "a board with To do, Doing and Done", "a board: To do, Doing, Done": columns by the names columns carry
const JUST_NAMES = new RegExp(`${B}${BOARD}${E}(?::| (?:with|mit|con|avec|com)(?!\\p{L})) *(.+)$`, 'iu')
const HAS_ALREADY = new RegExp(`${B}${BOARD} (?:has|have|had|hat|tiene|a|ha|tem)(?!\\p{L})`, 'iu')

// "Make a board with the columns Ideas, Now and Later": that and nothing about its cards
const ALONE = new RegExp(`${MAKES}(?:${A} )?${BOARD}(?: (?:with|mit|con|avec|com))?(?: (?:the|den|las|les|as|le|\\p{L}+))? ${COLUMN}${E}`, 'iu')

const STOPS = /\s*(?:[.;!?\n]|(?<!\p{L})(?:with|where|so that|so|for|in which|that|which|then|please|mit|wobei|damit|für|con|donde|para|avec|où|pour|com|onde|dove|per)(?!\p{L}))/iu
const CARDS = /(?<!\p{L})(?:cards?|tasks?|karten?|aufgaben?|tarjetas?|tareas?|cartes?|tâches?|cart(?:ão|ões)|tarefas?|schede?|each|jeweils|cada|chaque|ognuna)(?!\p{L})/iu
const NO_NAME = /^(?:an?|(?:[Tt]he|two|three|four|five|\d+|zwei|drei|dos|tres|deux|trois|due|tre|duas|três))\s/u
const bare = (name) => name.replace(/^["“”„«'‘’\s]+|["“”»'‘’,\s]+$/gu, '')
/** The names in a list, up to the first part that is no name: "To do, Doing and Done and two cards in each" → To do, Doing, Done. */
function listed(text) {
  const parts = text.split(/\s*[,|]\s*|\s+\/\s+/), names = []
  const read = (one) => {
    const cut = STOPS.exec(one), name = bare(cut ? one.slice(0, cut.index) : one)
    return { cut: Boolean(cut), name: !name || CARDS.test(name) || NO_NAME.test(name) || name.split(' ').length > 4 || name.length > 40 ? null : name }
  }
  const apart = (part) => part.split(/(?:^|\s+)(?:and|und|y|e|et|&)\s+/iu).map((one) => one.trim()).filter(Boolean)
  for (const [index, part] of parts.entries()) {
    // with commas an "and" parts only the last names: "Ideas, Research and development, Sales"
    const next = parts[index + 1], last = !next || !read(apart(next)[0] ?? '').name
    for (const one of last || /^(?:and|und|y|e|et)\s/iu.test(part) ? apart(part) : [part.trim()]) {
      const { cut, name } = read(one)
      if (!name) return names
      names.push(name)
      if (cut) return names
    }
  }
  return names
}

/**
 * What board these words ask for, or null: { columns } the names they gave it (two to five), or null when they gave none; `alone` when
 * the columns are all they ask for, so it is made as written, with no agent ("Board: To do, Doing, Done").
 */
export function askedBoard(message) {
  const said = oneLine(message)
  if (!said || !fitsWords(said, MESSAGE_MAX) || /[→]|->/.test(said) || noteRequest(said) || noteRequestProblem(said)) return null
  if (nativeRequestKind(said) !== 'draw' || HOW.test(said) || CHANGES.test(said) || TURNED_DOWN.test(said)) return null
  // a board they have already, or a drawing or a design beside it: the whole sentence is the agent's
  if (HAS_ALREADY.test(said) || asksPair(said)) return null
  if (wantsDrawingToo(said) || namedKinds(said).some((kind) => kind.board !== 'component' && !kind.weak) || readMake(said).kinds.some((id) => DESIGNS.has(id))) return null
  const words = said.replace(NO_BOARD, ' ')
  const plain = namesColumns(String(message))
  if (plain) return plain.length <= 5 ? { columns: plain, alone: true } : null
  const found = ASKED.test(words) || HEADED.test(words) ? listed(NAMED.exec(words)?.[1] ?? '') : []
  const before = found.length < 2 && ASKED.test(words) ? listed(BEFORE.exec(words)?.[1] ?? '') : []
  const just = found.length < 2 && before.length < 2 ? listed(JUST_NAMES.exec(words)?.[1] ?? '') : []
  const names = found.length > 1 ? found : before.length > 1 ? before : namesColumns(just.join(', ')) ? just : []
  const own = new Set(names.map((name) => name.toLocaleLowerCase())).size === names.length
  if (names.length > 1) {
    if (!own || names.length > 5) return null
    if (DOUBTFUL.test(words) && !new RegExp(`${B}${BOARD}${E}`, 'iu').test(words) && !namesColumns(names.join(', '))) return null
    return { columns: names, ...(ALONE.test(said) && said.replace(/[\s."”]+$/u, '').endsWith(names.at(-1)) && { alone: true }) }
  }
  return TASK_BOARD.test(words) || WITH_COLUMNS.test(words) ? { columns: null } : null
}

/** Whether, on this slate, these words are made as a real board: it holds none yet, and is no smart component being built (builder-freeform.mjs). */
export const namedBoard = (board, message) => (board?.creative || board?.library?.mode === 'build' ? null : askedBoard(message))

// where a rule names a column
const IN_LANES = new Set(['from', 'to', 'lane', 'where'])
const laneId = (index) => `column-${index + 1}`
/** The board they wrote: their columns, no card, named by the words before their list. */
export function boardAsWritten(columns, message) {
  const board = createLaneWorkshop()
  return validateWorkshop({ ...board, title: (listHeading(String(message)) || columns.join(' · ')).slice(0, 80), lanes: columns.map((label, index) => ({ id: laneId(index), label })), cards: [] })
}

/** What the drafting agent is told besides their words. */
const COLUMNS_ARE = '\nThe columns, exactly these and in this order: '
export const boardBrief = (prompt, columns) => (columns ? `${prompt}${COLUMNS_ARE}${columns.join(', ')}` : prompt)
/** The same without that line of ours: what the person wrote, for whoever asks whether a card is theirs ("order" is a word of the line). */
export const withoutColumnsLine = (brief) => { const at = String(brief ?? '').lastIndexOf(COLUMNS_ARE); return at < 0 ? brief : brief.slice(0, at) }

/**
 * A drafted board as they asked for it: their columns, by name, in their order; a card drafted in a column of another name stands in the
 * one at the same place, or in the last. Cards may go to any column unless their words say one at a time; a limit stays only on a column
 * drafted for it, and with room for its cards.
 */
export function asAsked(workshop, { columns }, message) {
  let board = workshop
  if (columns) {
    const key = (label) => String(label).toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), left = new Map(workshop.lanes.map((lane, index) => [lane.id, index]))
    const lanes = columns.map((label) => {
      const same = workshop.lanes.find((lane) => left.has(lane.id) && key(lane.label) === key(label))
      if (same) left.delete(same.id)
      return { label, same }
    })
    const to = new Map(lanes.flatMap(({ same }, index) => (same ? [[same.id, laneId(index)]] : [])))
    for (const [id, index] of left) to.set(id, laneId(Math.min(index, columns.length - 1)))
    const cards = workshop.cards.map(({ allowedLaneIds, ...card }) => ({ ...card, laneId: to.get(card.laneId) }))
    const { behaviour, signals, ...rest } = workshop
    const moved = (value) => (Array.isArray(value) ? value.map(moved) : to.get(value) ?? value)
    // each of its columns became one of theirs: what it says about a column goes along
    const exact = workshop.lanes.length === columns.length && new Set(to.values()).size === columns.length
    const was = (id) => workshop.lanes.find((lane) => to.get(lane.id) === id)
    const rules = exact ? (behaviour?.rules ?? []).map((rule) => Object.fromEntries(Object.entries(rule).map(([name, value]) => [name, IN_LANES.has(name) ? moved(value) : value]))) : []
    board = { ...rest, cards, lanes: lanes.map(({ label }, index) => {
      const held = cards.filter((card) => card.laneId === laneId(index)).length, most = exact ? was(laneId(index)).capacity : undefined
      return { id: laneId(index), label, ...(most >= held && { capacity: most }) }
    }), ...(rules.length && { behaviour: { ...behaviour, rules } }) }
  }
  if (board.behaviour?.rules && !cardsKeepSteps(message)) {
    const rules = board.behaviour.rules.filter((rule) => rule.kind !== 'path')
    const { behaviour, ...rest } = board
    board = rules.length ? { ...rest, behaviour: { ...behaviour, rules } } : rest
  }
  return validateWorkshop(board)
}
