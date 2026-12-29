// What a browser's save must not lose, or say wrongly, of a slate (server/methods/native-slate-save.mjs). Pure.
//
// - A page opened before 3D keeps none of a note's 3D fields and draws a note under 20 units at 20. What such a page sends
//   of them says nothing about them, so the stored ones stay; and a hole it deletes and then brings back by its undo comes
//   back as a hole: the fields of the notes a save removes are kept beside the slate (solidGone) for that.
// - The undo marker (options.collabBaseline) says which of the room's whole-slate replacements the stored slate holds.
// - How far the room went (roomTime), by its own stamps, as the pages' saves say: a version put back is later than that.
import { heardOn, ownPatch, validHeard } from '../../imports/api/common/heard-changes.mjs'
import { NOTE_LEAST_OFF } from '../../imports/api/common/solids/flag.mjs'
import { SOLID_NOTE_OPTIONS } from '../../imports/api/common/solids/note-options.mjs'
import { isMarker, isRestoredMarker, isUnsureMarker, markerInReach, PAGE_FIELDS, readPath, RESTORED, restoreOf, unsureMarker } from '../../imports/api/common/slate-save-patch.mjs'

/** The most removed notes a slate remembers the fields of, the latest. */
export const SOLID_GONE_LIMIT = 200

const SIDES = ['width', 'height']
const idOf = (note) => note?.options?.id
// (a pen stroke is as small as it was drawn, and every page has its size)
const smallSides = (options) => (options?.ink ? [] : SIDES.filter((side) => options?.[side] < NOTE_LEAST_OFF))

/** What a note has that a page opened before 3D does not keep: its fields and its sides under 20; null for most notes. */
function solidPart(options) {
  const keys = [...SOLID_NOTE_OPTIONS.filter((key) => options?.[key] !== undefined && options[key] !== null), ...smallSides(options)]
  return keys.length ? Object.fromEntries(keys.map((key) => [key, options[key]])) : null
}

/** A note as a page opened before 3D sent it, with what is known of its 3D (`part`: solidPart, or null). */
function withPart(note, part) {
  const options = { ...note.options }
  for (const key of SOLID_NOTE_OPTIONS) {
    if (part && Object.hasOwn(part, key)) options[key] = part[key]
    else delete options[key]
  }
  // drawn at 20 there: not a size someone gave it
  for (const side of SIDES) if (part && Object.hasOwn(part, side) && options[side] === NOTE_LEAST_OFF) options[side] = part[side]
  return JSON.stringify(options) === JSON.stringify(note.options) ? note : { ...note, options }
}

/**
 * The notes a save stores, and what the slate remembers of those it removes. `current`: the slate as stored; `nodes`: as
 * the save would store them; `fields`: what the page says it knows (slate-save-patch.mjs PAGE_FIELDS; one opened before 3D
 * says nothing). → { nodes, solidGone? }: solidGone only when it changes, so a slate with nothing in 3D is stored as ever.
 */
export function keepSolids(current, nodes, fields) {
  const stored = new Map((current?.nodes ?? []).map((note) => [idOf(note), solidPart(note?.options)]))
  const gone = Array.isArray(current?.solidGone) ? current.solidGone : []
  if (!gone.length && ![...stored.values()].some(Boolean)) return { nodes }
  const older = !(fields >= PAGE_FIELDS)
  const back = new Map(gone.map(({ id, ...part }) => [id, part]))
  const kept = older
    ? nodes.map((note) => {
      const id = idOf(note)
      // a note the slate never had, nor lost: as the page has it
      return stored.has(id) ? withPart(note, stored.get(id)) : back.has(id) ? withPart(note, back.get(id)) : note
    })
    : nodes
  const here = new Set(nodes.map(idOf))
  const next = [
    ...gone.filter(({ id }) => !here.has(id) && !stored.get(id)),
    ...[...stored].filter(([id, part]) => part && !here.has(id)).map(([id, part]) => ({ id, ...part })),
  ].slice(-SOLID_GONE_LIMIT)
  return { nodes: kept, ...(JSON.stringify(next) !== JSON.stringify(gone) && { solidGone: next }) }
}

const ofSlate = (value, slateId) => isMarker(value) && value.id === slateId && Number.isFinite(value.c)
/** The order of two markers (slateboxjs collabShared.ts compareStamps): by time, then writer, then key. */
const order = (a, b) => a.t - b.t || a.c - b.c || (a.k === b.k || a.k === undefined || b.k === undefined ? 0 : a.k < b.k ? -1 : 1)

/**
 * The undo marker a save leaves on the slate. `stored`: the slate's; `own`: the one the page says its drawing holds.
 *
 * A patch changes only what the page changed, so the two are compared, on what is stored:
 * - The same one stays: without it the next to open the slate would draw the undo again from the room, less what an agent
 *   saved since.
 * - A later one, new since the page last saved (`changed`), is stored. Where the page does not say what the undo brought
 *   back (`back`), what is stored may lack a note of it: the marker goes with the next save (unsureMarker).
 * - One the page only repeats is not put back after another page's save took it off: that save may have undone it in part.
 * - A page that has not seen the stored undo may have changed the slate as it was before: its save takes the marker off, and
 *   the next to open the slate draws the undo again. Unless nothing of it was taken (`idle`): what is stored is as it was.
 * - What the marker says of a version put back (`all` and `seen`, restoredMarker below) stays, whatever a page says of its
 *   own: a page open since before the restore saves only what it changed, onto the version.
 *
 * A whole slate (`whole`) holds what its page's marker says and nothing else. No page makes a restored version's marker, nor
 * one with a time no clock could give, or another slate's: those are not stored.
 */
export function undoMarker(stored, own, slateId, { now = Infinity, whole = false, changed = true, back = true, idle = false } = {}) {
  const was = ofSlate(stored, slateId) ? stored : null
  const restore = restoreOf(was) ? { all: restoreOf(was), ...(was.seen !== undefined && { seen: was.seen }) } : null
  const kept = idle ? was : restore && !whole ? { ...was, ...restore } : null // eslint-disable-line no-nested-ternary
  if (!ofSlate(own, slateId) || !markerInReach(own, now) || isUnsureMarker(own)) return kept
  const { all: _all, seen: _seen, ...mine } = own
  const at = was ? order(mine, was) : 1
  if (at === 0) return { ...was, ...mine, ...restore }
  if (isRestoredMarker(mine)) return kept
  if (whole) return { ...mine, ...(restoreOf(own) === restoreOf(was) && restore) }
  if (at < 0 || !changed) return kept
  return { ...(back ? mine : unsureMarker(mine)), ...restore }
}

/** Properties one change sets together: the place of a note, its size, its words. */
const TOGETHER = [['xPos', 'yPos'], ['width', 'height'], ['text', 'textLines']].map((keys) => keys.map((key) => `options.${key}`))
/**
 * What a page changed of a note, with the other half of each place, size and words: it names what differs from the slate as
 * it last knew it, and the version put back since may differ there too. Moved along a line, a note is where the page has it.
 */
const inFull = (one) => ({ ...one, paths: [...new Set([...one.paths, ...TOGETHER.filter((pair) => pair.some((path) => one.paths.includes(path))).flat().filter((path) => readPath(one.note, path)[0])])] })

/** The version put back that the slate stands on and this page does not have, as its `own` marker and what it last saved say; 0: none. */
export const behindOf = (stored, own, patch) => (restoreOf(stored) > Math.max(restoreOf(own), restoreOf(patch.over)) ? restoreOf(stored) : 0)

/**
 * What a page's patch may change. A page open since before a version was put back has what others did before it, too: left
 * to it, that would come over the version, in the store and for the next to open the slate, while those who opened it
 * since do not have it. So of such a page only what its own person changed is taken (heard-changes.mjs), their undo's own
 * step among it, and of the notes that came back those they deleted and brought back themselves. A page that doesn't say
 * whose its changes are (one of an earlier release) brings none back: it may be a note the restore took off. (`over`: a page
 * that had the version as it last saved says so there.) `known`: takes out of a patch what the page does not know yet to be
 * older than an agent's edit (replaced-values.mjs uncheckedPatch).
 */
export function patchOnto(stored, own, { patch, heard, fields }, known = (one) => one) {
  if (!behindOf(stored, own, patch)) return known(patch)
  const says = validHeard(heard, patch)
  const taken = says ? ownPatch(patch, heardOn(heard, restoreOf(stored))) : patch
  // (with nothing to say, all of it is its person's)
  const knows = says || (heard === undefined && fields >= PAGE_FIELDS)
  // (asked on both sides of inFull: the half of a place or of words it leaves out does not come back with the other half)
  const mine = known(taken)
  return known({ ...mine, changed: mine.changed.map(inFull), ...(patch.back && !knows && { back: [] }) })
}

/** A stamp some computer's clock could give: one far ahead of every clock would put all that people do next before it. */
const FAR_AHEAD_MS = 366 * 24 * 60 * 60 * 1000
export const isTime = (value, now) => Number.isSafeInteger(value) && value >= 0 && value <= now + FAR_AHEAD_MS

/**
 * What a page's save leaves the slate knowing of its room: { roomTime } where that changes, else {}. The latest stamp of
 * the room's packages, as the page that saves has them (the engine's Collab.roomTime): everything saved by then is within
 * it. A page of an earlier release says nothing, and what it wrote may be later than anyone said: not known, until the
 * next page that has the room saves.
 */
export function roomKnown(current, { fields, roomTime }, now) {
  const was = current?.roomTime ?? null
  if (!(fields >= PAGE_FIELDS)) return was === null ? {} : { roomTime: null }
  return isTime(roomTime, now) && !(was !== null && was >= roomTime) ? { roomTime } : {}
}

/**
 * The marker of a version put back at `now`. `all` names this restore: later than the one before it, than any undo the
 * slate held and than all its room held, so that none of them comes over the version. `seen`: how far the room went, when
 * that is known. With it a page that opens the slate tells what the room held before from what people did after by the
 * room's own order, not by the clocks of their computers (the engine's collabRoom.beforeRestore). A page writes later stamps
 * than the marker's `t`, so that is later than `seen` too: the relay may have forgotten the room, and with it the stamp of
 * someone whose clock runs ahead.
 */
export function restoredMarker(current, slateId, now) {
  const held = current?.options?.collabBaseline
  const seen = isTime(current?.roomTime, now) ? current.roomTime : undefined
  const at = Math.max(now, ...[held?.t, restoreOf(held), seen].filter((time) => isTime(time, now)).map((time) => time + 1))
  return { id: slateId, t: at, c: 0, k: RESTORED + at, all: at, ...(seen !== undefined && { seen }) }
}
