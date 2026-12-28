// What a saved canvas edit changed (its run receipt's `undoable`), and what undoes or redoes it on the slate as it
// stands. slates.undo and slates.redo (slate-undo.mjs): the caller's own canvas edits, taken back and made again, with
// the rule a person's Undo keeps on the canvas: only the caller's own edits, and never what someone else changed since.
// A saved edit keeps, in its run receipt, each note, line and setting it changed as they were before and after. What it
// took away, and the stored values it changed, are kept exactly as they were stored: they go back by their own ids, as
// they were (slate-put-back.mjs), never through the limits an agent's plan meets, so a note no plan could write (a thin
// divider, a very wide frame, a font of the team's own) comes back too. A part someone else has changed since is left
// as it is and listed in `left`. One part that cannot go back never stops the rest. It is saved as any canvas edit is
// (the save core, a receipt, drawn live on every open canvas), so a person watching sees it happen.
import { NODE_STYLE_KEYS, CONNECTOR_STYLE_KEYS, CONNECTOR_UNSET_KEYS, SLATE_KEYS, backgroundOf, readConnector, readInkValue, readMediaValue, readPhotoValue, validatePlan } from 'slateboxjs/operations'
import { readableNote } from '../../imports/api/common/readable-slate.mjs'
import { withoutStyleMark } from '../../imports/api/common/style-mark.mjs'
import { namesOutline, NULLABLE_NOTE_KEYS, readWritableNote, STEP_KEYS, writableValue } from './note-write.mjs'
import { space3dOf } from '../common/solid-fields.mjs'
import { fieldsDiff, isMerged, stepFields } from '../common/merged-fields.mjs'
import { orderWith } from './slate-put-back.mjs'
import { storedSize } from '../common/stored-size.mjs'
import { isOnPage } from '../../imports/api/common/suggestion-keep.mjs'

/** The most a receipt may take, stored, with what undo needs: MongoDB takes 16 MB, and an undo's own receipts hold it up to three times. */
export const RECEIPT_MAX = 4 * 1024 * 1024

const same = (a, b) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const isOutline = (shape) => Boolean(shape) && typeof shape === 'object'
const outlineName = (shape) => `custom:${shape.name}`
const nodesOf = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes : [])
const idOf = (node) => node?.options?.id
const has = (object, key) => Object.hasOwn(object, key)
// Where a note stands is one thing to a person: moved since along either axis, neither goes back.
const PLACE = ['x', 'y']
const movedSince = (now, from, to) => PLACE.some((key) => Number.isFinite(from[key]) && !same(now[key], from[key]) && !same(now[key], to[key]))
const idsOf = (slate) => nodesOf(slate).map(idOf).filter((id) => typeof id === 'string')
const linesOf = (node) => node?.relationships?.associations ?? []

function notesById(slate) {
  return new Map(nodesOf(slate).filter((node) => typeof idOf(node) === 'string').map((node) => [idOf(node), node]))
}

// A line as the engine's loader takes it: one stored without its id or its starting note is given them.
const lineId = (node, link) => (link.id != null && link.id !== '' ? String(link.id) : `${link.parentId ?? idOf(node)}->${link.childId}`)

function connectorsById(slate) {
  const out = new Map()
  for (const node of nodesOf(slate)) {
    for (const link of linesOf(node)) {
      if (!link || (link.parentId ?? idOf(node)) !== idOf(node)) continue
      const id = lineId(node, link)
      if (!out.has(id)) out.set(id, { ...link, id, parentId: idOf(node) })
    }
  }
  return out
}

// Settings the contract stores but does not read back, read here: the canvas background (as
// update_slate takes it; none is unreadable), the style a slate wears and the record of the infographic
// made on it last (none is null, which update_slate takes as "take it off"). The plain ones read as they are stored; one that was
// not set reads as unchanged. (The line color and mind map mode are not read: writing one back would redraw lines and notes the edit left alone.)
const READ_HERE = {
  name: (slate) => slate?.options?.name ?? undefined,
  description: (slate) => slate?.options?.description ?? undefined,
  autoResizeNodesBasedOnText: (slate) => slate?.options?.autoResizeNodesBasedOnText ?? undefined,
  showGrid: (slate) => slate?.options?.viewPort?.showGrid ?? undefined,
  snapToObjects: (slate) => slate?.options?.viewPort?.snapToObjects ?? undefined,
  background: (slate) => backgroundOf(slate?.options?.containerStyle) ?? undefined,
  style: (slate) => withoutStyleMark(slate?.options?.style) ?? null,
  space3d: space3dOf,
  infographic: (slate) => slate?.options?.infographic ?? null,
}

/** A setting as the contract reads it, or undefined when the key cannot be read back. */
function readSetting(slate, key) {
  const spec = SLATE_KEYS[key]
  try {
    if (typeof spec?.read === 'function') return spec.read(slate)
    if (spec && READ_HERE[key]) return READ_HERE[key](slate)
  } catch { /* unreadable: treated as unchanged */ }
  return undefined
}

// The stored values that differ between two versions of a note's options or of a line, each version's own (`was`, `now`;
// a key only one has is missing from the other), and both versions' key order when it is not the same. Null: none.
function storedChange(a, b) {
  const was = {}, now = {}
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (has(a, key) && has(b, key) && JSON.stringify(a[key]) === JSON.stringify(b[key])) continue
    if (has(a, key)) was[key] = structuredClone(a[key])
    if (has(b, key)) now[key] = structuredClone(b[key])
  }
  const order = same(Object.keys(a), Object.keys(b)) ? {} : { wasKeys: Object.keys(a), nowKeys: Object.keys(b) }
  return Object.keys(was).length || Object.keys(now).length || order.wasKeys ? { was, now, ...order } : null
}

const SIDE = { before: 'was', after: 'now' }

/** Whether every stored value the edit changed still is what that side (`from`) of it says: nobody changed one since. */
const untouched = (change, from, item) => {
  const theirs = change[SIDE[from]], other = change[SIDE[from === 'before' ? 'after' : 'before']]
  return Object.keys({ ...theirs, ...other }).every((key) => has(item, key) === has(theirs, key) && (!has(theirs, key) || JSON.stringify(item[key]) === JSON.stringify(theirs[key])))
}

/**
 * A note as it was stored, its lines aside (each line is kept on its own). One stored before a save made every value one a
 * canvas draws is kept as a save writes it now (readable-slate.mjs), so the next step finds the note this one put back.
 */
const noteAlone = (node) => {
  const kept = readableNote(node)
  return { ...structuredClone(kept), relationships: { ...structuredClone(kept.relationships ?? {}), associations: [] } }
}

/** The lines each of these notes holds, by note id, in their order. */
const lineOrderOf = (slate, noteIds) => {
  const wanted = new Set(noteIds)
  return Object.fromEntries(nodesOf(slate).filter((node) => wanted.has(idOf(node))).map((node) => [idOf(node), linesOf(node).filter(Boolean).map((link) => lineId(node, link))]))
}

/** Keeps in `record`, for one side of an edit, the notes and lines that side has and the other does not, as `slate` stored them. */
function keepStored(record, side, slate, notes, lines) {
  for (const [id, node] of notes) record.notes[id] = { ...record.notes[id], stored: { ...record.notes[id].stored, [side]: noteAlone(node) } }
  for (const [id, line] of lines) record.connectors[id] = { ...record.connectors[id], stored: { ...record.connectors[id].stored, [side]: structuredClone(line) } }
  // (what the edit took away reads from its stored copy: it is not kept twice)
  for (const [id] of notes) delete record.notes[id][side]
  for (const [id] of lines) delete record.connectors[id][side]
  if (notes.length) record.order = { ...record.order, [side]: idsOf(slate) }
  if (lines.length) record.lineOrder = { ...record.lineOrder, [side]: lineOrderOf(slate, lines.map(([, line]) => line.parentId)) }
}

const noteOn = (part, side) => part[side] ?? (part.stored?.[side] ? readWritableNote(part.stored[side]) : null)
const lineOn = (part, side) => part[side] ?? (part.stored?.[side] ? readConnector(part.stored[side]) : null)

/**
 * Whether somebody else took this note or line away: a step found it gone though the edit, or the step before, had left
 * it on the slate (restated keeps that). It is theirs then, until it is on the slate again.
 */
const takenAway = (part, from) => Boolean(part.taken || (part.there ?? from))

/**
 * Whether a note or line that the step before could not put back is still waiting (a line whose other note was gone) and
 * is still the edit's: a step that has nothing to change then keeps the edit, so it comes back once it can.
 */
export const waits = (record) =>
  [...Object.values(record?.notes ?? {}), ...Object.values(record?.connectors ?? {})].some((part) => part.there === false && !part.taken)

// A note's drawing can be most of a slate, so a note that stays keeps it only where the edit changed it: a step never
// touches one it left alone, and the note has it as it stands. A stroke and a picture are read here as they lie on the
// canvas (a move changes every point), and no step reads them there: as stored, they are in `change` when they changed.
const lean = (was, now) => {
  const before = { ...was }, after = { ...now }
  for (const key of ['shape', 'artwork', 'ink', 'media', 'photo', 'image']) if (!STEP_KEYS.includes(key) || same(before[key], after[key])) { delete before[key]; delete after[key] }
  return { before, after }
}

// A server from before `stored` finds no note where the edit took one away, would take the edit for one somebody already
// took back, and go on to an older one. These two settings, one for its undo and one for its redo, are no setting a plan
// may write: it refuses the step whole, and changes nothing. This server reads past them.
const FOR_OLDER = { needsANewerServer: { before: true, after: null }, needsANewerServerToRedo: { before: null, after: true } }
function forOlder(record) {
  const newer = [...Object.values(record.notes), ...Object.values(record.connectors)].some((part) => part.stored)
  return newer ? { ...record, settings: { ...record.settings, ...structuredClone(FOR_OLDER) } } : record
}

/**
 * A receipt with what its edit changed (undoRecord), or null when that is nothing, so slates.undo can take it back. One
 * past RECEIPT_MAX is saved without that, and says so (tooLarge): the edit counts and is drawn, and undo names it.
 */
export function receiptWith(receipt, record, extra = {}) {
  if (!record) return receipt
  const whole = { ...receipt, undoable: record, undoneBy: null, ...extra }
  return storedSize(whole) <= RECEIPT_MAX ? whole : { ...whole, undoable: { notes: {}, connectors: {}, settings: structuredClone(FOR_OLDER), tooLarge: true } }
}

/**
 * What a saved canvas edit changed, from the slate as it found it (`before`) to the slate it stored (`after`): each
 * note, line and setting it changed, before and after, as the contract reads them, with the stored values it changed
 * (`change`). A note or line it took away is kept as it was stored (`stored.before`), with its place among the others
 * (`order`, `lineOrder`), so it comes back whole. Null when it changed nothing.
 */
export function undoRecord(before, after, settingKeys = []) {
  const record = { notes: {}, connectors: {}, settings: {} }
  const was = notesById(before), now = notesById(after)
  const goneNotes = [], goneLines = []
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    const a = was.get(id), b = now.get(id)
    if (a && !b) { record.notes[id] = { after: null }; goneNotes.push([id, a]); continue }
    // read as an edit takes them back (artwork with its markup), so a step can write them again
    if (!a) { record.notes[id] = { before: null, after: readWritableNote(b) }; continue }
    const change = storedChange(a.options, b.options)
    if (change) record.notes[id] = { ...lean(readWritableNote(a), readWritableNote(b)), change }
  }
  const linksWere = connectorsById(before), linksNow = connectorsById(after)
  for (const id of new Set([...linksWere.keys(), ...linksNow.keys()])) {
    const a = linksWere.get(id), b = linksNow.get(id)
    if (a && !b) { record.connectors[id] = { after: null }; goneLines.push([id, a]); continue }
    if (!a) { record.connectors[id] = { before: null, after: readConnector(b) }; continue }
    const change = storedChange(a, b)
    if (!change || (!Object.keys(change.was).length && !Object.keys(change.now).length)) continue
    record.connectors[id] = { before: readConnector(a), after: readConnector(b), change }
    // a line the edit moved to another starting note goes back to its place among that note's lines
    if (a.parentId !== b.parentId) for (const [side, slate, line] of [['before', before, a], ['after', after, b]]) record.lineOrder = { ...record.lineOrder, [side]: { ...record.lineOrder?.[side], ...lineOrderOf(slate, [line.parentId]) } }
  }
  const moved = record.lineOrder
  keepStored(record, 'before', before, goneNotes, goneLines)
  if (moved) for (const side of Object.keys(moved)) record.lineOrder[side] = { ...moved[side], ...record.lineOrder[side] }
  for (const key of settingKeys) {
    const a = readSetting(before, key), b = readSetting(after, key)
    if (a !== undefined && b !== undefined && !same(a, b)) record.settings[key] = { before: a, after: b }
  }
  const empty = !Object.keys(record.notes).length && !Object.keys(record.connectors).length && !Object.keys(record.settings).length
  return empty ? null : forOlder(record)
}

const pick = (values, keys) => Object.fromEntries(keys.filter((key) => values[key] !== null && values[key] !== undefined).map((key) => [key, values[key]]))
const ADD_KEYS = ['text', 'shape', 'x', 'y', 'width', 'height']
const NO_OUTLINE = 'its outline cannot be put back'

// An edit saved before outlines were kept whole has their names alone: the note as it is now is then read the same way.
const readAs = (now, kept) => (now && kept && namesOutline(kept.shape) && isOutline(now.shape) ? { ...now, shape: outlineName(now.shape) } : now)

/**
 * The operations that put a note back as it read (`to`), and what they cannot put back. A pen stroke and a video are added
 * as what they are, so each comes with its points or its player; the rest of the look follows (its fill is never seen).
 * A picture is put on its note, words and outline and all.
 */
function putBack(id, to) {
  const look = pick(to, NODE_STYLE_KEYS.filter((key) => writableValue(key, to[key])))
  const face = [['ink', readInkValue], ['media', readMediaValue]].find(([key, check]) => to[key] && check(to[key]).ok)?.[0]
  if (!face) {
    const picture = to.photo && STEP_KEYS.includes('photo')
    const lost = !picture && ['ink', 'media', 'photo', 'image'].some((key) => to[key])
    return {
      operations: [
        { kind: 'add_nodes', count: 1, ids: [id], ...pick(to, ADD_KEYS.filter((key) => writableValue(key, to[key]))), style: look },
        ...(picture ? [{ kind: 'update_nodes', target: { ids: [id] }, changes: { photo: to.photo } }] : []),
      ],
      left: [
        ...(writableValue('shape', to.shape) ? [] : [{ kind: 'note', id, key: 'shape', reason: NO_OUTLINE }]),
        ...(lost ? [{ kind: 'note', id, key: 'image', reason: 'its picture could not be put back' }] : []),
      ],
    }
  }
  const { backgroundColor: _fill, ...rest } = look
  return {
    operations: [
      { kind: 'add_nodes', count: 1, ids: [id], ...(face !== 'ink' && pick(to, ['x', 'y', 'width', 'height'])), [face]: to[face] },
      ...(Object.keys(rest).length ? [{ kind: 'update_nodes', target: { ids: [id] }, changes: rest }] : []),
    ],
    left: [],
  }
}

const REFUSED = 'could not be put back'
/** Whether a plan may hold this operation: its values are within the contract's limits. */
const writable = (operation) => validatePlan({ message: 'Check', operations: [operation] }, { unset: true, userMessage: 'Undo background' }).valid
const clamp = (value, low, high) => Math.min(high, Math.max(low, value))

/**
 * An operation that only draws what is stored exactly beside it (slate-put-back.mjs), made one every canvas takes: a
 * value past the contract's limits is brought within them, or left out. Null when nothing of it can be drawn.
 */
function drawable(operation) {
  if (writable(operation)) return operation
  const op = { ...operation }
  for (const [key, low, high] of [['width', 20, 5000], ['height', 20, 5000], ['x', -1000000, 1000000], ['y', -1000000, 1000000]]) if (typeof op[key] === 'number') op[key] = clamp(op[key], low, high)
  if (typeof op.text === 'string') op.text = op.text.slice(0, 10000)
  const within = (values, on) => Object.fromEntries(Object.entries(values).filter(([key, value]) => writable(on(key, value))))
  const onNote = (key, value) => ({ kind: 'update_nodes', target: { ids: ['a'] }, changes: { [key]: value } })
  const onLine = (key, value) => ({ kind: 'update_connections', connectionIds: ['a'], changes: { [key]: value } })
  if (op.style) op.style = within(op.style, op.kind === 'connect_nodes' ? onLine : onNote)
  if (op.changes) op.changes = within(op.changes, op.kind === 'update_connections' ? onLine : onNote)
  if (writable(op)) return op
  // (a stored note may have no outline a plan names: a rectangle then, so what is joined to it has its note)
  const plain = op.kind === 'add_nodes' && [{ ...op, shape: 'rectangle' }, { ...pick(op, ['kind', 'count', 'ids', 'x', 'y', 'width', 'height']), text: '', shape: 'rectangle' }]
  return (plain && plain.find(writable)) || null
}

/**
 * The drawing of the notes put back, each where it lay among the others: a plan adds a note on top of every other, so
 * the notes that lie over it are brought over it again, their own order kept. A locked note stays where it is on a
 * canvas that draws the plan (no plan moves one); what is stored has every note in its place.
 */
function stackedAdds(current, returning, wanted) {
  if (!returning.length) return []
  const back = new Map(returning.map(({ id, operations }) => [id, operations]))
  const order = orderWith(idsOf(current), returning.map(({ id }) => id), wanted ?? [])
  const locked = new Set(nodesOf(current).filter((node) => node.options?.isLocked === true).map(idOf))
  const operations = []
  let over = []
  const lift = () => {
    if (over.length) operations.push({ kind: 'update_nodes', target: { ids: over }, changes: { order: 'front' } })
    over = []
  }
  for (const id of order.slice(order.findIndex((item) => back.has(item)))) {
    if (!back.has(id)) { if (!locked.has(id)) over.push(id); continue }
    lift()
    operations.push(...back.get(id))
  }
  lift()
  return operations
}

// What a plan writes for a key of a note that nobody changed since: its value, the fields of it that differ, null where the
// note had none and an edit can take it off; undefined when no plan can say it (what is stored goes back all the same).
function wanted(key, from, to) {
  if (isMerged(key)) return fieldsDiff(from, to) ?? undefined
  if (to !== null && to !== undefined) return to
  return NULLABLE_NOTE_KEYS.has(key) && !(key === 'photo' && to === undefined) ? null : undefined
}

/** An outline written alone sizes its note anew: the note keeps the size it has (`note`). */
function keepSize(changes, note) {
  if (isOutline(changes.shape)) for (const key of ['width', 'height']) if (changes[key] === undefined && Number.isFinite(note[key])) changes[key] = note[key]
}

// What an open canvas is told of a changed note beside the plan, when no plan can hold the value (slate-put-back.mjs).
const TOLD = ['text', 'shape', 'width', 'height']

/**
 * What takes the slate as it stands (`current`) from each part's `from` to its `to` (an undo: after to before; a redo:
 * before to after), only for the parts that are still as `from` has them. commented: noteId → why it is not taken
 * away (slate-access.mjs commentedNotes: somebody has an open comment on it), so nothing people wrote goes in silence. Answers
 *   left     each part that does not go back, and why
 *   exact    what goes back as it was stored: { notes, lines, changedNotes, changedLines, order, lineOrder }
 *            (slate-put-back.mjs writes it; it holds nothing the caller's own receipt does not)
 *   drawing  the operations that draw the notes and lines of `exact` on a canvas that is open
 *   redrawn  the operations that draw the values of `exact` that go back on notes and lines that stayed. Drawn only: the
 *            engine's own applier writes more than the edit changed (a shape brings its outline)
 *   rest     the operations that make every other change, by the engine's own applier
 *   operations  drawing, redrawn and rest: the whole step, as one plan would say it
 */
export function stepPlan(record, current, direction, { commented = null } = {}) {
  const [fromKey, toKey] = direction === 'undo' ? ['after', 'before'] : ['before', 'after']
  const notes = notesById(current), links = connectorsById(current)
  const connects = [], adds = [], joins = [], updates = [], lineUpdates = [], disconnects = [], deletes = [], left = []
  const returning = [], redrawn = []
  // The notes that stay because of their comments, and with them their lines to notes that are still there.
  const stayed = new Set()
  const exact = { notes: [], lines: [], changedNotes: [], changedLines: [], order: record?.order?.[toKey] ?? null, lineOrder: record?.lineOrder?.[toKey] ?? {} }
  const changedSince = (kind, id, key) => left.push({ kind, id, ...(key ? { key } : {}), reason: 'changed since by someone else' })
  const refused = (kind, id, key) => left.push({ kind, id, ...(key ? { key } : {}), reason: REFUSED })
  // A line someone else drew to a note since: one this step does not take from `from` (its own line, as
  // it left it). Removing the note would remove that line with it, so the note stays.
  const theirLineOn = (noteId) => {
    for (const [id, link] of links) {
      if (link.parentId !== noteId && link.childId !== noteId) continue
      const own = record?.connectors?.[id] && lineOn(record.connectors[id], fromKey)
      if (!own || !same(readConnector(link), own)) return true
    }
    return false
  }

  for (const [id, part] of Object.entries(record?.notes ?? {})) {
    const from = noteOn(part, fromKey), to = noteOn(part, toKey)
    const node = notes.get(id)
    const now = node ? readAs(readWritableNote(node), from ?? to) : null
    if (!from && to) {
      // The step took this note away: it comes back, unless a note by this id is there again.
      if (now) { if (!same(now, to)) changedSince('note', id); continue }
      if (takenAway(part, from)) { changedSince('note', id); continue }
      const back = putBack(id, to)
      if (part.stored?.[toKey]) {
        exact.notes.push([id, part.stored[toKey]])
        returning.push({ id, operations: back.operations.map(drawable).filter(Boolean) })
      } else if (back.operations.every(writable)) {
        // (an edit recorded before what it took away was kept as it was stored)
        returning.push({ id })
        adds.push(...back.operations)
        left.push(...back.left)
      } else refused('note', id)
    } else if (from && !to) {
      // The step made this note: it goes, unless someone else has changed it since.
      if (!now) continue
      if (!same(now, from)) changedSince('note', id)
      else if (theirLineOn(id)) left.push({ kind: 'note', id, reason: 'connected since by someone else' })
      else if (commented?.has(id)) { stayed.add(id); left.push({ kind: 'note', id, reason: commented.get(id) }) }
      // (a page takes along what is on it)
      else if (commented?.size && node.options.page && [...commented.keys()].some((one) => isOnPage(notes.get(one)?.options ?? {}, id))) { stayed.add(id); left.push({ kind: 'note', id, reason: 'a note on it has comments' }) }
      else {
        // A locked note the step made (a style's decoration) is unlocked first: a plan removes no locked note.
        if (now.locked === true) updates.push({ kind: 'update_nodes', target: { ids: [id] }, changes: { locked: false } })
        deletes.push(id)
      }
    } else if (from && to) {
      if (!now) { changedSince('note', id); continue }
      const changes = {}
      if (part.change && untouched(part.change, toKey, node.options)) continue
      const moved = PLACE.some((key) => !same(from[key], to[key])) && movedSince(now, from, to)
      if (part.change && !moved && untouched(part.change, fromKey, node.options)) {
        // Nobody changed what the edit changed: its stored values go back as they were.
        if (now.locked === true && from.locked !== true) { left.push({ kind: 'note', id, reason: 'locked since' }); continue }
        const told = []
        for (const key of STEP_KEYS) {
          if (same(from[key], to[key])) continue
          const value = wanted(key, from[key], to[key])
          if (value === undefined) continue
          if (writableValue(key, value) && writable({ kind: 'update_nodes', target: { ids: [id] }, changes: { [key]: value } })) changes[key] = value
          else if (TOLD.includes(key)) told.push(key)
        }
        keepSize(changes, to)
        exact.changedNotes.push([id, part.change, told])
        if (Object.keys(changes).length) redrawn.push({ kind: 'update_nodes', target: { ids: [id] }, changes })
        continue
      }
      for (const key of STEP_KEYS) {
        if (same(from[key], to[key])) continue
        if (isMerged(key)) {
          // What the note is in 3D or in a design goes back one field at a time: another's change to one leaves the others to this step.
          const step = stepFields(from[key], to[key], now[key])
          if (step.change) changes[key] = step.change
          if (step.left.length) changedSince('note', id, key)
          continue
        }
        if (moved && PLACE.includes(key)) { if (!same(now[key], to[key])) changedSince('note', id, key); continue }
        if (!same(now[key], from[key])) { if (!same(now[key], to[key])) changedSince('note', id, key); continue }
        // A value the note did not have before is taken off again where a plan can (null); else said, and left as it is.
        // (a picture that cannot be written back is undefined, not null: the one there now stays)
        if ((to[key] === null || (to[key] === undefined && key !== 'photo')) && NULLABLE_NOTE_KEYS.has(key)) changes[key] = null
        else if (to[key] === null || to[key] === undefined) left.push({ kind: 'note', id, key, reason: 'had no value of its own to put back' })
        // (an edit recorded before artwork was kept with its markup: it cannot be written back, so it stays)
        else if (!writableValue(key, to[key])) left.push({ kind: 'note', id, key, reason: key === 'shape' ? NO_OUTLINE : 'recorded without its artwork to put back' })
        else if (!writable({ kind: 'update_nodes', target: { ids: [id] }, changes: { [key]: to[key] } })) refused('note', id, key)
        else changes[key] = to[key]
      }
      keepSize(changes, now)
      // (a plan changes no locked note, unless it unlocks it)
      if (Object.keys(changes).length && now.locked === true && changes.locked !== false) left.push({ kind: 'note', id, reason: 'locked since' })
      else if (Object.keys(changes).length) updates.push({ kind: 'update_nodes', target: { ids: [id] }, changes })
    }
  }

  // The notes on the slate once this step's own are back: a line needs one at each end.
  const there = new Set([...notes.keys(), ...returning.map(({ id }) => id)])
  // `to.to` is null on a line whose far end is on no note, only at a point.
  const endsThere = (line) => there.has(line.from) && (!line.to || there.has(line.to))
  const NO_END = 'a note at its end was removed since'
  for (const [id, part] of Object.entries(record?.connectors ?? {})) {
    const from = lineOn(part, fromKey), to = lineOn(part, toKey)
    const link = links.get(id)
    const now = link ? readConnector(link) : null
    if (!from && to) {
      if (now) { if (!same(now, to)) changedSince('connection', id); continue }
      const stored = part.stored?.[toKey]
      if (!endsThere(to) || (!stored && !to.to && !to.toPoint)) { left.push({ kind: 'connection', id, reason: NO_END }); continue }
      if (takenAway(part, from)) { changedSince('connection', id); continue }
      const line = [{ kind: 'connect_nodes', from: { ids: [to.from] }, to: to.to ? { ids: [to.to] } : { point: to.toPoint }, ids: [id], style: pick(to, CONNECTOR_STYLE_KEYS) }]
      const pinned = Object.fromEntries(['fromEnd', 'toEnd'].filter((key) => to[key] === 'pinned').map((key) => [key, 'pinned']))
      if (Object.keys(pinned).length) line.push({ kind: 'update_connections', connectionIds: [id], changes: pinned })
      // a plan joins two notes once: a second line between them is in what is stored, not in the drawing
      const joined = to.to && ([...links.values()].some((other) => other.parentId === to.from && other.childId === to.to) || joins.includes(`${to.from}\n${to.to}`))
      if (stored) {
        exact.lines.push([id, stored])
        const drawn = joined ? null : drawable(line[0])
        if (drawn) connects.push(drawn, ...line.slice(1))
        if (drawn && to.to) joins.push(`${to.from}\n${to.to}`)
        continue
      }
      // (an edit recorded before the lines it took away were kept as they were stored)
      if (notes.get(to.from)?.options.isLocked === true) { left.push({ kind: 'connection', id, reason: 'the note it starts at is locked' }); continue }
      if (joined) { left.push({ kind: 'connection', id, reason: 'its notes were connected again since' }); continue }
      if (!line.every(writable)) { refused('connection', id); continue }
      adds.push(...line)
      if (to.to) joins.push(`${to.from}\n${to.to}`)
      if (line.length > 1) left.push({ kind: 'connection', id, key: 'ends', reason: 'pinned where it faces its other end: the spot it was pinned at is not kept' })
    } else if (from && !to) {
      if (!now) continue
      if (!deletes.includes(now.from) && !deletes.includes(now.to) && (stayed.has(now.from) || stayed.has(now.to))) left.push({ kind: 'connection', id, reason: 'a note at its end stays' })
      else if (same(now, from)) disconnects.push(id)
      else changedSince('connection', id)
    } else if (from && to) {
      if (!now) { changedSince('connection', id); continue }
      if (part.change && untouched(part.change, toKey, link)) continue
      const changes = {}
      if (part.change && untouched(part.change, fromKey, link)) {
        if (!endsThere(to)) { left.push({ kind: 'connection', id, reason: NO_END }); continue }
        const moved = from.from !== to.from || from.to !== to.to || !same(from.toPoint, to.toPoint)
        const told = []
        for (const key of CONNECTOR_STYLE_KEYS) {
          if (same(from[key], to[key])) continue
          const value = to[key] ?? null
          if (writable({ kind: 'update_connections', connectionIds: [id], changes: { [key]: value } })) changes[key] = value
          else told.push(key)
        }
        exact.changedLines.push([id, part.change, moved ? null : told])
        if (Object.keys(changes).length) redrawn.push({ kind: 'update_connections', connectionIds: [id], changes })
        continue
      }
      for (const key of CONNECTOR_STYLE_KEYS) {
        if (same(from[key], to[key])) continue
        if (!same(now[key], from[key])) { if (!same(now[key], to[key])) changedSince('connection', id, key); continue }
        // A label position or size the line did not have before is taken off again (the canvas then draws its
        // default); any other key a plan cannot take away is said, and left as it is.
        if (to[key] === null || to[key] === undefined) {
          if (CONNECTOR_UNSET_KEYS.includes(key)) changes[key] = null
          else left.push({ kind: 'connection', id, key, reason: 'had no value of its own to put back' })
        } else if (!writable({ kind: 'update_connections', connectionIds: [id], changes: { [key]: to[key] } })) refused('connection', id, key)
        else changes[key] = to[key]
      }
      if (Object.keys(changes).length) lineUpdates.push({ kind: 'update_connections', connectionIds: [id], changes })
    }
  }

  const settings = {}
  for (const [key, part] of Object.entries(record?.settings ?? {})) {
    if (has(FOR_OLDER, key)) continue
    const now = readSetting(current, key)
    if (isMerged(key)) {
      const step = stepFields(part[fromKey], part[toKey], now)
      if (step.change) settings[key] = step.change
      if (step.left.length) changedSince('setting', key)
      continue
    }
    if (same(now, part[fromKey])) settings[key] = part[toKey]
    else if (!same(now, part[toKey])) changedSince('setting', key)
  }

  const drawing = [...stackedAdds(current, returning.filter((note) => note.operations), exact.order), ...connects]
  const rest = [
    ...adds,
    ...updates,
    ...lineUpdates,
    ...(disconnects.length ? [{ kind: 'disconnect_nodes', connectionIds: disconnects }] : []),
    ...(deletes.length ? [{ kind: 'delete_nodes', target: { ids: deletes } }] : []),
    ...(Object.keys(settings).length ? [{ kind: 'update_slate', changes: settings }] : []),
  ]
  return { operations: [...drawing, ...redrawn, ...rest], drawing, redrawn, rest, exact, left }
}

/** Whether a step (stepPlan) would change the slate. */
export const changesSlate = ({ operations, exact }) => Boolean(operations.length || exact.notes.length || exact.lines.length || exact.changedNotes.length || exact.changedLines.length)

/** The parts an operation of a step is about, for `left` when the engine refuses it. */
export function partsOf(operation) {
  const reason = REFUSED
  if (operation.kind === 'update_slate') return Object.keys(operation.changes ?? {}).map((id) => ({ kind: 'setting', id, reason }))
  const lines = operation.kind === 'connect_nodes' ? operation.ids : operation.connectionIds
  if (lines) return lines.map((id) => ({ kind: 'connection', id, reason }))
  return (operation.ids ?? operation.target?.ids ?? []).map((id) => ({ kind: 'note', id, reason }))
}

/**
 * The record once a step is saved, from the slate it found (`before`) to the one it left (`after`), for the next step
 * the other way. What this step took away is kept as it was stored, so that comes back whole too. A note or line put
 * back by a plan (an edit recorded before stored copies were kept) reads with the engine's own values for the ones it
 * lacked, and the next step must know it as this one left it, not as changed by someone else. A note or line the edit
 * made or removed that this step found gone is marked as taken away by someone (`taken`), so no later step brings it
 * back; one this step left otherwise than it would have (`there`) is not mistaken for that.
 */
export function restated(record, before, after, direction) {
  const [fromKey, toKey] = direction === 'undo' ? ['after', 'before'] : ['before', 'after']
  const out = { ...record, notes: { ...record.notes }, connectors: { ...record.connectors } }
  const kinds = [[out.notes, notesById(before), notesById(after), noteOn, readWritableNote], [out.connectors, connectorsById(before), connectorsById(after), lineOn, readConnector]]
  const [goneNotes, goneLines] = kinds.map(([parts, was, now, on, read]) => {
    const gone = []
    for (const [id, part] of Object.entries(parts)) {
      const from = on(part, fromKey), to = on(part, toKey)
      if (from && !to && was.has(id) && !now.has(id)) gone.push([id, was.get(id)])
      else if (!from && to && !part.stored?.[toKey] && !was.has(id) && now.has(id)) parts[id] = { ...part, [toKey]: read(now.get(id)) }
      if (Boolean(from) === Boolean(to)) continue
      const { taken: _taken, there: _there, ...rest } = parts[id]
      parts[id] = { ...rest, ...(!was.has(id) && !now.has(id) && takenAway(part, from) && { taken: true }), ...(now.has(id) !== Boolean(to) && { there: now.has(id) }) }
    }
    return gone
  })
  keepStored(out, fromKey, before, goneNotes, goneLines)
  return forOlder(out)
}
