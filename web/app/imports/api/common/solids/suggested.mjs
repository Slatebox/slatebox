// What agents suggest, as 3D shows and says it. Apart from page.mjs, which comes with every slate: this comes with 3D.
import { changedLines, keptSlate, pendingOf, planKeep } from '../suggestion-keep.mjs'
import { plain } from './page.mjs'
import { keepWord, removeSays } from '../note-suggestions.mjs'

/** The answers with something waiting that a person keeps or discards on the slate: an action card (a change outside Slatebox) stays in its own card. */
const waitingOf = (actions) => actions.filter(({ items = [] }) => items.some((item) => item.state === 'pending') && !items.some((item) => item.state === 'pending' && item.card))

/**
 * What an agent suggests, as 3D shows it: one answer at a time, the oldest first, as the slate it would leave if a person
 * kept it (suggestion-keep.mjs: the operations the server saves). slate: the stored slate; actions: useAgentSuggestions'.
 * → { id, label, sets: what keeping it does to the real size, in words, yes: the word on the button that keeps it, says: the same for a screen reader
 *     where it takes something away, more: how many others wait,
 *     slate, noteIds: the notes it adds or changes, removed: those it takes away }, or null
 */
export function suggestionOf(slate, actions = []) {
  const lands = waitingOf(actions).filter((action) => planKeep(slate.nodes ?? [], actions, pendingOf([action])).landing.length)
  for (const action of lands) {
    const kept = keptSlate(slate, actions, action)
    if (kept) return { id: action.actionId, label: suggestsWords(action.label, kept.landing), sets: action.alsoSets ?? '', ...words(kept.landing, action.label), more: lands.length - 1, slate: kept.slate, noteIds: kept.noteIds, removed: kept.removed }
  }
  return null
}
const words = (landing, name) => { const items = landing.map(({ item }) => item); return { yes: keepWord(items), says: removeSays(items, plain(name) || 'your agent') } }
const SUGGESTS = [['add', 'a new note', 'new notes'], ['update', 'a change to one note', 'notes', 'changes to'], ['remove', 'removing one note', 'notes', 'removing'], ['link', 'a line', 'lines'], ['line', 'a change to one line', 'lines', 'changes to'], ['unlink', 'removing a line', 'lines', 'removing']]
/** "Codex suggests changes to 2 notes": what keeping it does, counted. landing: keptSlate's. */
export function suggestsWords(label, landing) {
  const changed = changedLines(landing.map(({ item }) => item)).length
  const said = SUGGESTS.flatMap(([kind, one, many, does]) => {
    const count = kind === 'line' ? changed : landing.filter(({ item }) => item.kind === kind).length - (kind === 'link' || kind === 'unlink' ? changed : 0)
    return count ? [count === 1 ? one : `${does ? `${does} ` : ''}${count} ${many}`] : []
  })
  return `${plain(label) || 'Your agent'} suggests ${said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0]}`
}

/** The notes whose solids a suggestion adds or changes: its own, and those its holes cut or no longer cut. shown and known: learn()'s, of the slate if kept and of the slate now. */
export function touchedBy({ noteIds, removed }, shown, known) {
  const own = new Set([...noteIds, ...removed]), found = new Set(noteIds)
  for (const { noteId, solidIds } of [...(shown?.cuts ?? []), ...(known?.cuts ?? [])]) if (own.has(noteId)) for (const id of solidIds) for (const note of shown?.parts.get(id)?.noteIds ?? []) found.add(note)
  return [...found]
}
