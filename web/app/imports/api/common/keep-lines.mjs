// Saves keep a slate's lines.
//
// An engine without the load guard (slateboxjs before `loadGuard`) that meets a note it can't draw opens the slate
// without any of its lines, and its next save would remove them for everyone. So a save from a page that does not say
// it has the guard (`loadGuard`, read from the engine the page runs) may not remove every line at once from a slate
// that holds such a note: the lines stay as stored, and everything else in the save is taken.
//
// It acts only when all of these hold:
// - the save has no loadGuard, or one that is not a number of at least LOAD_GUARD;
// - at least two stored lines could stay (both their notes are still there; a line with a free end needs only its own
//   note), and the save removes every one of them. A save of changes decides only the lines of the notes whose lines it
//   changes (`decided`): the others stay as stored whatever it holds, a line a teammate drew since included, so they
//   are not counted. (So on such a page a save that removes two or more lines of the notes it changes, and every line
//   those notes held, gets them back even where other notes keep theirs: accepted, as nothing is lost.)
// - a note as stored, as sent, or as the page holds it is one that engine can't draw (readable-slate.mjs undrawable),
//   looked at before the save cleans anything. A leave save has no notes: it says whether its page holds such a one
//   (`undrawn`), and one that says nothing (from a page of an earlier release) keeps the lines too.
// Someone on such a page who really deletes every line of such a slate gets them back: accepted.
//
// Known limit: on a page that has already lost the lines, adding a line to a note sends that note's lines anew, so its
// other lines go (only every line at once is held back).
//
// The same rule serves changes kept on a device (offline-slates.mjs): an old page kept them without the marker, and the
// page that sends or draws them later keeps the lines the same way.
//
// When it can go: once no page without the guard can save any more, that is when every engine a page may still run
// exports loadGuard and pages kept offline by an older one have been sent (a day, offline-slates.mjs), and the kept
// entries of such pages are gone. Remove this file and its three callers then.
//
// MIT, runs without Meteor, on the server and in the browser (scripts/keep-lines.test.mjs).
import { undrawable } from './readable-slate.mjs'

export const LOAD_GUARD = 1

/** The notes whose lines a save of changes (slate-save-patch.mjs) changes. */
export const linesDecided = (patch) => new Set((patch?.changed ?? []).filter((change) => change.paths?.includes('relationships')).map((change) => change.id))

/** Whether a page says its engine has the load guard. */
export const hasLoadGuard = (value) => typeof value === 'number' && Number.isFinite(value) && value >= LOAD_GUARD

const idOf = (note) => (typeof note?.options?.id === 'string' && note.options.id ? note.options.id : null)
const linesOf = (note) => (Array.isArray(note?.relationships?.associations) ? note.relationships.associations : [])
const FREE_PREFIX = '__free_' // (line-requests.mjs)
const isFree = (line) => Boolean(line.targetPoint) || String(line.childId || '').startsWith(FREE_PREFIX)
const lineKey = (holder, line) => (typeof line.id === 'string' && line.id ? `#${line.id}` : `${line.parentId || holder}>${line.childId ?? ''}`)

/**
 * The notes to store instead of `result`, with the stored lines put back, or null when the save may remove what it
 * removes. `stored` is the slate's notes as the server holds them, `result` the notes the save would store, `guard` the
 * page's loadGuard, `decided` the ids of the notes whose lines a save of changes changes (null: a whole slate, all), `page`
 * the notes as the page holds them (the store may have cleaned since what it can't draw), or null when it may
 * hold one it can't draw and the save has no notes (a leave save): then the lines stay.
 */
export function keepLines(stored, result, guard, decided = null, page = []) {
  if (hasLoadGuard(guard) || !Array.isArray(stored) || !Array.isArray(result)) return null
  const here = new Set(result.map(idOf).filter(Boolean))
  const was = new Set(stored.map(idOf).filter(Boolean))
  const gone = (id) => was.has(id) && !here.has(id)
  // the stored lines that could stay, by the note that holds them (the first note of an id)
  const could = new Map()
  let count = 0
  for (const note of stored) {
    const id = idOf(note)
    if (!id || !here.has(id) || could.has(id) || (decided && !decided.has(id))) continue
    const lines = linesOf(note).filter((line) => line && typeof line === 'object' &&
      !gone(line.parentId || id) && (isFree(line) || !gone(line.childId)))
    could.set(id, lines)
    count += lines.length
  }
  if (count < 2) return null
  const sent = new Set()
  for (const note of result) for (const line of linesOf(note)) if (line && typeof line === 'object') sent.add(lineKey(idOf(note), line))
  for (const [id, lines] of could) if (lines.some((line) => sent.has(lineKey(id, line)))) return null
  if (page && ![stored, result, page].some((nodes) => undrawable({ nodes }).length)) return null
  const done = new Set()
  return result.map((note) => {
    const id = idOf(note)
    if (!id || !could.has(id) || done.has(id)) return note
    done.add(id)
    const back = could.get(id)
    const keys = new Set(back.map((line) => lineKey(id, line)))
    // (a line the page drew in this save stays too)
    const own = linesOf(note).filter((line) => !(line && typeof line === 'object' && keys.has(lineKey(id, line))))
    return { ...note, relationships: { ...(note.relationships ?? {}), associations: [...back, ...own] } }
  })
}
