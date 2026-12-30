// One save path for a slate's content. Every writer calls it: the browser's autosave
// (slates.update), the operations action, a kept conversation turn (nativeCanvas.keep), the
// workshop saves (creativeSlates.save and play, the workshop operations core), and every way a
// slate is created (the browser's first save, creativeSlates.create, workshops.saveCanvas, the
// create action, a copy).
//
// For each save the core:
// - raises slate.revision by one: the monotonic sequence of the slate's event log;
// - diffs the stored slate against the result, on the server, and records the notes and settings
//   the save touched;
// - refuses a writer that names the revision it read (expectedRevision) only when a note or
//   setting it changes was changed after that revision (scoped conflict). Saves that add notes,
//   or change notes nobody else touched, go through, built on the slate as stored (a rebase);
// - stores colors, fonts and drawings as plain values (common/plain-stored.mjs), whoever wrote them;
// - builds the search fields from what it stores, and the mark the lists tell kinds of slates by (slate-kinds.mjs);
// - appends one row to the event log (with the board's card moves, when it moved any: the move
//   log, workshop-move-log.mjs).
//
// A workshop keeps its own counter (creative.revision): the workshop's callers pass it in
// `conditions` and `inc`, as before. slate.revision counts every save, workshop saves included.
//
// The write is one conditional update on the revision the core read, so the touch record and
// the content change together; a concurrent save makes the core read again and rebuild.
import { SAVE_KEEPS } from '../imports/api/common/save-keeps.mjs'
import { tidyTouches } from '../imports/api/common/touches.mjs'
import { createHash } from 'node:crypto'
import { SEARCH_FIELDS, searchDescription, searchFieldsOf, searchName, searchText } from './slate-search-fields.mjs'
import { moveAnnotation } from './workshop-move-log.mjs'
import { releasedUploadKeys } from './common/upload-removal.mjs'
import { drawingsLeft, newReading, plainSetInTurns } from './common/plain-stored.mjs'
import { oneAtATime } from './common/turns.mjs'
import { isCourseSlate } from './learn/course-mark.mjs'
import { keepLaterFields } from './common/solid-fields.mjs'
import { kindMark, markAfter } from '../imports/api/common/slate-kinds.mjs'

// How many saves the slate document remembers the touches of. For a caller whose revision is older,
// the event log answers (touchesSince); without it, nothing can show its notes are untouched.
export const TOUCH_WINDOW = 64
// The most note properties one remembered touch lists. A bigger save (a first save that fills in
// every note's defaults, a whole-board layout) is remembered by note, and past this many notes as
// "everything": a writer whose revision is older is then checked against the event log, as for a gap.
export const TOUCH_LIMIT = 256

function compactTouch(revision, properties, fields) {
  if (properties.length <= TOUCH_LIMIT) return { revision, properties, fields }
  const notes = [...new Set(properties.map(([id]) => id))]
  // (of which of them the words changed: whoever moved very many wrote none of theirs)
  const written = [...new Set(properties.filter(([, path]) => path === 'options.text' || path === '*').map(([id]) => id))]
  const texts = written.length <= TOUCH_LIMIT ? { texts: written } : {}
  if (notes.length <= TOUCH_LIMIT) return { revision, properties: notes.map((id) => [id, '*']), ...texts, fields }
  return { revision, all: true, properties: [], ...texts, fields }
}
/** Whether the save this touch names changed the words of a note: true, false, or null where the touch can't say. */
export function wroteWords(touch, id) {
  if (Array.isArray(touch?.texts)) return touch.texts.includes(id)
  if (touch?.all) return null
  return Boolean(touch?.properties?.some(([one, path]) => one === id && (path === '*' || path === 'options.text')))
}
// (when the words this save changes were written: common/late-words.mjs)
const wordsOf = (words, properties) => {
  const kept = (words ?? []).filter(({ id }) => properties.some(([note, path]) => note === id && path === 'options.text'))
  return kept.length ? { words: kept } : {}
}
const ATTEMPTS = 5
// How long a save waits for the one before it on its slate, at most: past any reading's own limit, so only for one that
// never ends.
const LINE_MS = 90_000
// The most save names one save records: its own, and those of the saves whose changes it holds too.
export const SAVE_NAMES = 24
// The most saves an old revision is checked across, from the event log, past the window.
export const HISTORY_LIMIT = 2000

export class SlateSaveConflict extends Error {
  constructor(message, details) {
    super(message)
    this.status = 409
    this.code = 'slate_changed'
    this.details = details
  }
}

export class SlateSaveRefused extends Error {
  constructor() {
    super('The slate was not saved: it changed in a way this save does not allow.')
    this.code = 'save_refused'
  }
}

// Key order is not content: a browser that re-exports a note in another key order changed nothing.
const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]))
  return value
}
const json = (value) => JSON.stringify(canonical(value ?? null))
// Equal content. The browser re-exports a note in the key order it was stored in, so the plain
// serialization (native, fast) settles almost every note; only a note whose plain form differs is
// compared in key order. An autosave of a large slate then costs one native pass, not a sort of
// every key of every note.
const same = (x, y) => x === y || JSON.stringify(x ?? null) === JSON.stringify(y ?? null) || json(x) === json(y)
const noteId = (node) => (typeof node?.options?.id === 'string' ? node.options.id : null)
const itemId = (item) => (typeof item?.id === 'string' ? item.id : noteId(item))

function byId(items) {
  const map = new Map()
  for (const item of Array.isArray(items) ? items : []) {
    const id = itemId(item)
    if (id !== null) map.set(id, item)
  }
  return map
}

// A change the ids cannot name: another order, another count, or a note without an id (or one
// sharing an id with another) that differs.
function unnamedChange(before, after) {
  const x = Array.isArray(before) ? before : []
  const y = Array.isArray(after) ? after : []
  if (x.length !== y.length || !Array.isArray(before) !== !Array.isArray(after)) return !same(before, after)
  const a = byId(x)
  for (let i = 0; i < x.length; i += 1) {
    const id = itemId(x[i])
    if (id !== itemId(y[i])) return true
    if ((id === null || a.get(id) !== x[i]) && !same(x[i], y[i])) return true
  }
  return false
}

// The properties of one note (or workshop item) whose value differs: each key of its options,
// and each other top-level key, as [id, "options.text"], [id, "relationships"] ...
function changedProperties(id, before, after) {
  const out = []
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})])
  for (const key of keys) {
    const x = before?.[key]
    const y = after?.[key]
    if (key === 'options' && x && y && typeof x === 'object' && typeof y === 'object') {
      for (const name of new Set([...Object.keys(x), ...Object.keys(y)]))
        if (!same(x[name], y[name])) out.push([id, `options.${name}`])
    } else if (!same(x, y)) out.push([id, key])
  }
  return out
}

// Whether the slate holds a note, or a setting's value, already and just as it is: one a save sends back unchanged is not
// that save's to change (plain-stored.mjs), whatever its id is. The stored notes are read only when one is asked about.
// was: the setting as it is stored, or the note of the same id (for one note each).
export function storedIn(current) {
  let notes
  let named
  return {
    holds(path, value) {
      if (path !== 'nodes') return same(read(current, path), value)
      notes ??= new Set((Array.isArray(current?.nodes) ? current.nodes : []).map(json))
      return notes.has(json(value))
    },
    was(path, value) {
      if (path !== 'nodes' || !Array.isArray(current?.nodes)) return read(current, path)
      const id = noteId(value)
      if (id === null) return undefined
      named ??= byId(current.nodes)
      const note = named.get(id)
      named.delete(id)
      return note
    },
  }
}

// Ids present before and after that differ, ids only on one side, and the properties touched:
// [id, "*"] for a note added or removed, [id, property] for each property changed.
function diffItems(before, after) {
  const a = byId(before)
  const b = byId(after)
  const changed = []
  const added = []
  const properties = []
  for (const [id, item] of b) {
    if (!a.has(id)) {
      added.push(id)
      properties.push([id, '*'])
      continue
    }
    if (same(a.get(id), item)) continue
    const touched = changedProperties(id, a.get(id), item)
    if (touched.length) {
      changed.push(id)
      properties.push(...touched)
    }
  }
  const removed = [...a.keys()].filter((id) => !b.has(id))
  properties.push(...removed.map((id) => [id, '*']))
  return { changed, added, removed, properties }
}

function read(doc, path) {
  return path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), doc)
}

// The workshop's lanes, cards and signals are its notes; its other keys are settings.
function workshopOf(model) {
  return model && typeof model === 'object' && model.workshop && typeof model.workshop === 'object' ? model.workshop : null
}

/**
 * What a change does to a slate: the note (and workshop item) ids it adds, changes and removes,
 * and the settings paths whose value it changes. `set` is the update's $set; `nodes` and
 * `creative.model` / `creative.model.workshop` are compared item by item, anything else by value.
 */
export function diffSlate(current, set) {
  const added = []
  const changed = []
  const removed = []
  const properties = []
  const fields = []
  const take = (diff) => {
    added.push(...diff.added)
    changed.push(...diff.changed)
    removed.push(...diff.removed)
    properties.push(...diff.properties)
  }
  for (const [path, value] of Object.entries(set)) {
    if (SAVE_KEEPS.has(path)) continue
    if (path === 'nodes') {
      const diff = diffItems(current?.nodes, value)
      take(diff)
      // A change the ids cannot name (notes without an id, a new order) still changes the notes.
      if (!diff.added.length && !diff.changed.length && !diff.removed.length && unnamedChange(current?.nodes, value))
        fields.push('nodes')
      continue
    }
    const modelPath = path === 'creative.model' || path === 'creative.model.workshop'
    const beforeWorkshop = modelPath ? workshopOf(current?.creative?.model) : undefined
    let afterWorkshop
    if (path === 'creative.model') afterWorkshop = workshopOf(value)
    else if (path === 'creative.model.workshop') afterWorkshop = value
    if (afterWorkshop && beforeWorkshop !== undefined) {
      const before = beforeWorkshop || {}
      for (const key of ['lanes', 'cards', 'signals']) take(diffItems(before[key], afterWorkshop[key]))
      const keys = new Set([...Object.keys(before), ...Object.keys(afterWorkshop)])
      for (const key of keys) {
        if (['lanes', 'cards', 'signals'].includes(key)) continue
        if (!same(before[key], afterWorkshop[key])) fields.push(`workshop.${key}`)
      }
      if (path === 'creative.model') {
        const { workshop: _a, ...restBefore } = current?.creative?.model || {}
        const { workshop: _b, ...restAfter } = value || {}
        if (!same(restBefore, restAfter)) fields.push('creative.model')
      }
      continue
    }
    if (!same(read(current, path), value)) fields.push(path)
  }
  return { added, changed, removed, properties, fields }
}

// The search fields a change needs, from what will be stored.
function searchFieldsFor(current, set) {
  const out = {}
  if ('nodes' in set) out['options.searchText'] = searchText(set.nodes)
  if ('options.name' in set) out['options.searchName'] = searchName(set['options.name'])
  if ('options.description' in set) out['options.searchDescription'] = searchDescription(set['options.description'])
  // A slate saved before the server built them gets each one it lacks.
  if (current) {
    const missing = (field) => read(current, `options.${field}`) === undefined && !(`options.${field}` in out)
    if (missing('searchText')) out['options.searchText'] = searchText(current.nodes)
    if (missing('searchName')) out['options.searchName'] = searchName(current.options?.name)
    if (missing('searchDescription')) out['options.searchDescription'] = searchDescription(current.options?.description)
  }
  return out
}

const stripSearch = (set) =>
  Object.fromEntries(Object.entries(set).filter(([path]) => !SEARCH_FIELDS.some((f) => path === `options.${f}`)))

// The words a refused writer reads: which notes and settings, and what to do (an agent reads them as
// its next step). A note is named by its words and its id, as get_slate shows it.
const REREAD = 'Read the slate again with get_slate (slates.get) and retry.'
const NAMED = 5
function noteLabel(current, id) {
  const workshop = workshopOf(current?.creative?.model)
  const item = byId(current?.nodes).get(id) ?? (workshop ? ['lanes', 'cards', 'signals'].map((key) => byId(workshop[key]).get(id)).find(Boolean) : undefined)
  if (!item) return null
  const words = `${item.options?.text ?? item.label ?? item.name ?? ''}`.replace(/\s+/g, ' ').trim()
  return words ? `note "${words.length > 40 ? `${words.slice(0, 39)}…` : words}" (${id})` : `note ${id}`
}
const listed = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0])
const capped = (items, more) => (items.length > NAMED ? [...items.slice(0, NAMED), `${items.length - NAMED} more ${more}`] : items)
/** The refusal a writer reads: since `expected`, which notes someone else changed or deleted and which settings. */
export function conflictWords(current, { expected, notes = [], fields = [] }) {
  const labels = notes.map((id) => [id, noteLabel(current, id)])
  const changed = capped(labels.filter(([, label]) => label).map(([, label]) => label), 'notes')
  changed.push(...fields.map((path) => `the slate setting ${path}`))
  const deleted = capped(labels.filter(([, label]) => !label).map(([id]) => `note ${id}`), 'notes')
  const what = [changed.length && `changed ${listed(changed)}`, deleted.length && `deleted ${listed(deleted)}`].filter(Boolean).join(' and ')
  return `Nothing was saved: since revision ${expected}, someone else ${what}, which this edit changes too. ${REREAD}`
}

// The touches after `expected`, from the slate's own window, or null when the window cannot show
// them all (an older revision, or a save remembered as "everything").
function windowTouches(current, expected) {
  const revision = current.revision ?? 0
  const later = (current.recentTouches || []).filter((touch) => touch.revision > expected)
  if (later.length !== revision - expected || later.some((touch) => touch.all)) return null
  return later
}

// What this save changes or removes of what was there (an added note never conflicts), and the
// settings it changes.
function claimed(diff) {
  const added = new Set(diff.added)
  return { mine: diff.properties.filter(([id]) => !added.has(id)), fields: diff.fields }
}

function checkConflict(current, expected, diff, later) {
  const revision = current.revision ?? 0
  if (expected > revision)
    throw new SlateSaveConflict(`Nothing was saved: revision ${expected} is newer than the slate's (${revision}). ${REREAD}`, { revision })
  if (expected === revision) return
  const { mine, fields } = claimed(diff)
  // A save that only adds notes is built on the slate as stored, so it never conflicts, however old
  // its revision.
  if (!mine.length && !fields.length) return
  const details = (notes, settings) => ({ revision, notes, fields: settings })
  if (!later)
    throw new SlateSaveConflict(`Nothing was saved: the slate changed too much since revision ${expected} to check this edit against. ${REREAD}`, details([], []))
  // A property conflicts with a later change of the same property of the same note, or with that
  // note being added or removed; removing a note conflicts with any later change to it.
  const theirs = later.flatMap((touch) => touch.properties || [])
  const clash = ([id, a], [other, b]) => id === other && (a === b || a === '*' || b === '*')
  const notes = [...new Set(mine.filter((p) => theirs.some((t) => clash(p, t))).map(([id]) => id))]
  const mineFields = new Set(fields)
  const settings = [...new Set(later.flatMap((touch) => touch.fields || []).filter((path) => mineFields.has(path)))]
  if (notes.length || settings.length)
    throw new SlateSaveConflict(conflictWords(current, { expected, notes, fields: settings }), details(notes, settings))
}

// Whose reading of drawings it is (common/turns.mjs oneAtATime): a person's, a visitor's, else the slate's.
const readerOf = (actor, slateId) => (actor?.userId ? `person ${actor.userId}` : actor?.visitor ? `visitor ${json(actor.visitor)}` : `slate ${slateId}`)

function actorRow(actor = {}) {
  // (passedOn: their page says that it is a teammate's change, which it can't prove. So they are who saved it, for a sign-off and for every
  // rule about students, and whose words they are nobody knows)
  const row = { kind: actor.kind ?? 'person', userId: actor.userId ?? null, ...(actor.passesOn && { passedOn: true }) }
  if (actor.tokenId) row.tokenId = actor.tokenId
  if (actor.tokenName) row.tokenName = actor.tokenName
  if (actor.visitor) row.visitor = actor.visitor
  return row
}

/**
 * @param {object} stores
 * @param stores.slates  the slates collection (findOne, updateOne, insertOne; MongoDB driver API)
 * @param stores.events  the event log collection (insertOne)
 * @param stores.now     the clock
 * @param stores.onEventError  told when an event row could not be written (the content is saved)
 * @param stores.onWrite  told of every create and every save that changed something (the activity
 *   log, server/audit/slate-entries.mjs): { kind: 'created' | 'saved', slate, set, actor, source,
 *   notes, fields, session, and a save's revision, at and made (what build said of how the change came) }, slate being the stored slate before the save. Its failure never fails the save.
 * @param stores.onReleased  told the upload keys a save stopped using (a deleted photo note), after
 *   the save is written: (keys, { slateId }). Its failure never fails the save
 *   (common/upload-removal.mjs removes them later, only when nothing names them).
 * @param stores.readingMs  how long one save's drawings may take to read (plain-stored.mjs has its own)
 */
export function createSlateSaveCore({ slates, events, now = Date.now, onEventError = () => {}, onWrite = null, onReleased = null, readingMs }) {
  async function told(change) {
    if (!onWrite) return
    try {
      await onWrite(change)
    } catch {
      // The activity log reports its own failures; the save stands.
    }
  }

  async function release(current, set, diff, slateId) {
    if (!onReleased || (!diff.removed.length && !diff.changed.length && !diff.fields.length)) return
    try {
      const keys = releasedUploadKeys(current, set)
      if (keys.length) await onReleased(keys, { slateId })
    } catch (error) {
      onEventError(error, { slateId, revision: (current.revision ?? 0) + 1 })
    }
  }

  // The touches after `expected`. Past the slate's window (a busy slate: every autosave is a save)
  // they are read from the event log, one row per revision; a row it lacks (a save whose row was not
  // written), or a gap past HISTORY_LIMIT, leaves null: nothing shows what changed, so a save that
  // changes notes is refused. Read only when this save changes something that was there.
  async function touchesSince(current, expected, diff, slateId, options) {
    const revision = current.revision ?? 0
    if (expected >= revision) return []
    const inWindow = windowTouches(current, expected)
    if (inWindow) return inWindow
    const { mine, fields } = claimed(diff)
    if ((!mine.length && !fields.length) || revision - expected > HISTORY_LIMIT || typeof events.find !== 'function') return null
    const ids = Array.from({ length: revision - expected }, (_, i) => `${slateId}:${expected + 1 + i}`)
    let rows
    try {
      rows = await events.find({ _id: { $in: ids } }, { ...options, projection: { revision: 1, notes: 1, properties: 1, fields: 1 } }).toArray()
    } catch {
      return null
    }
    if (rows.length !== ids.length) return null
    // A row that names its notes only (a slate's creation) touched every property of each.
    return rows.map((row) => ({
      revision: row.revision,
      properties: Array.isArray(row.properties) ? row.properties : (row.notes || []).map((id) => [id, '*']),
      fields: row.fields || [],
    }))
  }

  // Who a save name belongs to, on one slate: a name counts for the person who gave it alone. A hash, as everyone who
  // may open the slate is sent its touches.
  const nameOwner = (slateId, actor) =>
    createHash('sha256').update(JSON.stringify([slateId, actor?.userId ?? null, actor?.userId ? null : actor?.visitor ?? null])).digest('base64url').slice(0, 16)

  // Whether the slate has taken this person's save by this name: among the touches and the empty saves it remembers and, for a save that
  // may come long after the first (`kept`), in its event log. The log is read by its index, one slate, HISTORY_LIMIT
  // revisions back at most; no other save reads it.
  async function taken(current, slateId, actor, saveId, kept, options) {
    const by = nameOwner(slateId, actor)
    if ([...current.recentTouches || [], ...current.emptySaves || []].some((one) => one.savesBy === by && one.saves?.includes(saveId))) return true
    const revision = current.revision ?? 0
    if (!kept || revision <= TOUCH_WINDOW || typeof events.findOne !== 'function') return false
    const row = { slateId, revision: { $gt: revision - HISTORY_LIMIT }, saves: saveId, 'actor.userId': actor?.userId ?? null }
    return Boolean(await events.findOne(row, { ...options, projection: { _id: 1 } }))
  }

  async function append(row, session) {
    try {
      await events.insertOne(row, session ? { session } : undefined)
    } catch (error) {
      if (session) throw error
      // The slate's own write just took this revision (a conditional update, or the insert of a new slate), so a row
      // already under `${slateId}:${revision}` belongs to an earlier slate with the same id that was removed and made
      // again (a course's slates have fixed ids: course-publish.mjs). The slate that is there now owns the row.
      if (error?.code === 11000 && typeof events.replaceOne === 'function') {
        try {
          await events.replaceOne({ _id: row._id }, row)
          return
        } catch (replaceError) {
          onEventError(replaceError, row)
          return
        }
      }
      onEventError(error, row)
    }
  }

  /**
   * Save a change to an existing slate.
   *
   * @param {object} request
   * @param request.slateId
   * @param request.actor   who saves: { kind: person | guest | agent, userId, tokenId?, tokenName?, visitor? }
   * @param request.source  which writer: autosave, operations, conversation, workshop, settings ...
   * @param request.conditions  selector fields the caller's authorization depends on
   * @param request.build   (current) => { set, inc, words?, stood? } | null. Called on each attempt with the stored slate.
   *   stood: nothing of it was taken, for something else stands there: its name is not used up (another save under it may hold more)
   * @param request.expectedRevision  the slate.revision the caller read, when it names one
   * @param request.session  a MongoDB session when the caller writes other rows in one transaction
   * @param request.saveId  the caller's own name for this save, when it may arrive more than once (a browser's: its
   *   connection sends one again after a drop, the page sends one more as it closes, and keeps it on the device until it
   *   is answered). One this slate has already taken from this person changes nothing: taken again it would put its
   *   older values over what others saved since.
   * @param request.covers  the names of earlier saves of the same person whose changes this one holds: they are taken
   *   with it, whenever they arrive
   * @param request.classChecked  true from a writer that asked what it puts here for its class mark (classroom/class-mark.mjs)
   * @param request.kept  this save waited on a device: its first arrival may be long ago (the event log is asked too)
   * @returns {{ revision, saved, notes, fields, slate, refused }} `saved` is false when nothing changed; `refused`
   *   ({ message, notes }) names the drawings that can't be read, which were left out of it
   * @throws SlateSaveConflict (409 slate_changed) and SlateSaveRefused (conditions no longer hold)
   */
  // One slate's saves are made one after another, each from its read to its write, in the order they came: one that has
  // much to read is not passed by a later one. (A save in a caller's transaction stands in no line: its transaction
  // may hold what the line waits for. The slate's revision keeps it whole.)
  const save = (request) => (request.session ? saveNow(request) : oneAtATime(`save ${request.slateId}`, () => saveNow(request), { patience: LINE_MS }))

  async function saveNow({ slateId, actor, source, conditions = {}, build, expectedRevision, session, saveId = null, covers = [], kept = false, classChecked = false, stored = null }) {
    const options = session ? { session } : undefined
    if (expectedRevision !== undefined && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0))
      throw new TypeError('expectedRevision must be a whole number of 0 or more')
    const saves = saveId ? [...new Set([saveId, ...covers])].slice(0, SAVE_NAMES) : []
    const named = saves.length ? { saves, savesBy: nameOwner(slateId, actor) } : {}
    // Its drawings are read in turns, so other requests are answered meanwhile; when the slate changed under it, the next
    // attempt reads only what is new. One reading at a time for a person (in a transaction it waits for no other).
    const read = newReading({ most: readingMs })
    const answer = (result) => {
      const refused = drawingsLeft(read)
      return refused ? { ...result, refused } : result
    }
    const who = session ? null : readerOf(actor, slateId)
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const current = await slates.findOne({ _id: slateId, ...conditions }, options)
      if (!current) throw new SlateSaveRefused()
      // a published course's slate (server/learn/course-publish.mjs) takes writes from its owner only, by any door
      if (isCourseSlate(current) && !(actor?.userId && current.userId && actor.userId === current.userId)) throw new SlateSaveRefused()
      const revision = current.revision ?? 0
      if (saveId && await taken(current, slateId, actor, saveId, kept, options)) return { revision, saved: false, repeated: true, notes: [], fields: [], slate: current }
      const change = await build(current)
      if (!change) return { revision, saved: false, notes: [], fields: [], slate: current }
      const touches = tidyTouches(current.recentTouches, now())
      const sent = stripSearch(change.set || {})
      // (a version put back is as it was)
      if (sent['options.space3d'] && source !== 'restore') sent['options.space3d'] = keepLaterFields(current.options?.space3d, sent['options.space3d'])
      const set = await plainSetInTurns(sent, { stored: storedIn(current), read, who })
      const inc = change.inc || {}
      const diff = diffSlate(current, set)
      const notes = [...diff.added, ...diff.changed, ...diff.removed]
      const touchedSomething = notes.length > 0 || diff.fields.length > 0
      // (a save that may come again is recorded even when the slate already held its changes: else, sent again after
      // someone else's later change, it would be taken for a new one)
      const mayComeAgain = saveId && !change.stood && (kept || saves.length > 1)
      if (!touchedSomething && !Object.keys(inc).length && !mayComeAgain) {
        // Nothing to log or count. The caller's conditions are still checked, atomically, by the
        // one field such a save has always written: it is refused if they stopped holding. Its name goes along: a page whose
        // line went down before the answer sends it again, and its values are by then what an agent or a teammate has changed.
        const held = await slates.updateOne({ _id: slateId, ...conditions }, { $set: { lastSaved: now(), ...('roomTime' in set && { roomTime: set.roomTime }) },
          ...(saves.length && !change.stood && { $push: { emptySaves: { $each: [named], $slice: -TOUCH_WINDOW } } }) }, options)
        if (!held.matchedCount) throw new SlateSaveRefused()
        if (touches !== current.recentTouches) await slates.updateOne({ _id: slateId, ...conditions, revision: current.revision ?? null }, { $set: { recentTouches: touches } }, options)
        return answer({ revision, saved: false, notes: [], fields: [], slate: current })
      }

      if (expectedRevision !== undefined)
        checkConflict(current, expectedRevision, diff, await touchesSince(current, expectedRevision, diff, slateId, options))

      const next = revision + 1
      const at = now()
      const touch = { ...compactTouch(next, diff.properties, diff.fields), ...wordsOf(change.words, diff.properties), ...named }
      const mark = markAfter(current, set)
      // (the revision it is written on is the one read: the list may be written whole)
      const update = {
        $set: { ...set, ...searchFieldsFor(current, set), ...(mark && { kindMark: mark }), lastSaved: at, ...(touches !== current.recentTouches && { recentTouches: [...touches, touch].slice(-TOUCH_WINDOW) }) },
        $inc: { ...inc, revision: 1 },
        ...(touches === current.recentTouches && { $push: { recentTouches: { $each: [touch], $slice: -TOUCH_WINDOW } } }),
      }
      const written = await slates.updateOne(
        { _id: slateId, ...conditions, revision: current.revision ?? null },
        update,
        options
      )
      if (written.matchedCount) {
        // The cards this save moved between lanes, with the row's time and who moved them. A board it can't read logs none.
        let moved = {}
        try { moved = moveAnnotation(current, set, actor?.userId ?? null) } catch { /* Not a board the log can read. */ }
        // (`stored(properties, nodes)`: what the log keeps of the values this save wrote, replaced-values.mjs; null: nothing)
        let wrote = null
        try { wrote = stored?.(diff.properties, set.nodes ?? []) } catch { /* The save stands. */ }
        await append(
          { _id: `${slateId}:${next}`, slateId, revision: next, at, source, ...(classChecked === true && { classChecked }), actor: actorRow(actor), notes, properties: diff.properties, fields: diff.fields, ...(saves.length && { saves }), ...moved, ...(wrote && { stored: wrote }) },
          session
        )
        if (touchedSomething || Object.keys(inc).length) await told({ kind: 'saved', slate: current, set, actor, source, notes, fields: diff.fields, session, revision: next, at, made: change.made })
        await release(current, set, diff, slateId)
        return answer({ revision: next, saved: true, notes, fields: diff.fields, slate: current })
      }
      // Either another save landed (the revision moved: build again on it), or the caller's
      // conditions no longer hold.
      const latest = await slates.findOne({ _id: slateId }, { ...options, projection: { revision: 1 } })
      if (!latest || (latest.revision ?? 0) === revision) throw new SlateSaveRefused()
    }
    throw new SlateSaveConflict('The slate is changing too quickly to save. Retry.', {})
  }

  /**
   * Store a new slate at revision 1, with its search fields, and log its creation. Returns
   * { created: false } when a slate with that id already exists (a retried create), except
   * inside a caller's transaction, where the duplicate error is the caller's to handle.
   */
  async function create({ row: sent, actor, source, session, classChecked = false }) {
    const read = newReading({ most: readingMs })
    const row = await plainSetInTurns(sent, { read, who: session ? null : readerOf(actor, sent._id) })
    const refused = drawingsLeft(read)
    const at = row.lastSaved ?? now()
    const doc = {
      ...row,
      // When it was made, as a number like lastSaved (slates.list sorts on it).
      created: typeof row.created === 'number' ? row.created : row.created ? new Date(row.created).getTime() : at,
      revision: 1,
      recentTouches: [],
      options: { ...row.options, ...searchFieldsOf(row) },
      kindMark: kindMark(row),
    }
    try {
      await slates.insertOne(doc, session ? { session } : undefined)
    } catch (error) {
      if (error?.code === 11000 && !session) return { created: false, revision: null, slate: null }
      throw error
    }
    await append(
      {
        _id: `${doc._id}:1`, slateId: doc._id, revision: 1, at, source, ...(classChecked === true && { classChecked }), actor: actorRow(actor),
        notes: [...byId(doc.nodes).keys()], fields: [],
      },
      session
    )
    await told({ kind: 'created', slate: doc, set: {}, actor, source, notes: [], fields: [], session })
    return { created: true, revision: 1, slate: doc, ...(refused && { refused }) }
  }

  /**
   * The conflict a save of `set` on `current` would meet with expectedRevision, without saving:
   * a preview reports what its save would be told. Rejects with SlateSaveConflict. → { refused }: as save's, or null.
   */
  async function check({ current, set, expectedRevision }) {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
      throw new TypeError('expectedRevision must be a whole number of 0 or more')
    const read = newReading({ most: readingMs })
    const diff = diffSlate(current, await plainSetInTurns(stripSearch(set), { stored: storedIn(current), read, who: `slate ${current._id}` }))
    checkConflict(current, expectedRevision, diff, await touchesSince(current, expectedRevision, diff, current._id, undefined))
    return { refused: drawingsLeft(read) }
  }

  return { save, create, check, nameOwner }
}
