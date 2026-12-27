// A canvas save says what this page changed, not what it holds.
//
// A page keeps the slate as the server held it when the page last knew (its save base: what it
// loaded, then what each save it made stored). Its autosave sends the difference between that base
// and the page now: the note properties it changed, the notes it added and removed, a new order of
// its notes, and the settings it changed. The server applies that patch to the slate as stored now
// (server/methods/native-slate-save.mjs), so a page that is behind (its relay connection dropped,
// or it never had one) changes only what its person changed and never writes back the older words,
// places or notes of everyone else.
//
// The properties are those the save core records and scopes conflicts by (slate-save-core.mjs):
// each key of a note's options ("options.text") and each other key of the note ("relationships").

export const PATCH_VERSION = 1
// What one patch may carry. A page that changed more than this sends its whole slate instead.
export const PATCH_LIMITS = Object.freeze({ notes: 5000, properties: 200, order: 20000 })

/**
 * Which fields of a slate this page keeps, by number, said in every save (request.fields): 1 with 3D's, the engine's
 * KNOWN_FIELDS. A page of an earlier release says nothing, and the server keeps what it could not
 * (server/common/older-page-saves.mjs).
 */
export const PAGE_FIELDS = 1

/** A name for one save, so that a server that is sent it twice takes it once (server/slate-save-core.mjs). */
export const newSaveName = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`

const noteIdOf = note => (typeof note?.options?.id === 'string' && note.options.id ? note.options.id : null)
const text = value => JSON.stringify(value ?? null)

/** A note's properties, each as text: "options.text", "relationships" ... */
export function propertiesOf(note) {
  const out = {}
  for (const [key, value] of Object.entries(note || {})) {
    if (key === 'options' && value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [name, inner] of Object.entries(value)) out[`options.${name}`] = text(inner)
    } else out[key] = text(value)
  }
  return out
}

/**
 * The base a page keeps: each note's properties as text, the order of its notes and its settings.
 * `exported` is the slate as the page exports it (slate.exportJSON()).
 */
export function saveBaseOf(exported) {
  const notes = new Map()
  const order = []
  for (const note of Array.isArray(exported?.nodes) ? exported.nodes : []) {
    const id = noteIdOf(note)
    if (id === null || notes.has(id)) continue
    notes.set(id, propertiesOf(note))
    order.push(id)
  }
  const options = {}
  for (const [key, value] of Object.entries(exported?.options || {})) options[key] = text(value)
  return { notes, order, options }
}

/**
 * A base with these notes taken as the server now holds them (a run the page drew, not made), and without the notes that
 * run removed: the server holds them no longer, so an undo that brings one back is a note this page adds. Left in the
 * base, it looked stored already, was never sent, and was gone at the next load.
 */
export function foldIntoBase(base, notes, removed = []) {
  if (!base) return base
  for (const note of notes) {
    const id = noteIdOf(note)
    if (id === null) continue
    if (!base.notes.has(id)) base.order.push(id)
    base.notes.set(id, propertiesOf(note))
  }
  const gone = new Set(removed.filter(id => base.notes.delete(id)))
  if (gone.size) base.order = base.order.filter(id => !gone.has(id))
  return base
}

/**
 * The notes a run's plan removed, of those the page held before it and holds no longer: the ones it names, what sat on a
 * page it names, or all of them when it picks its notes another way. A note the page's person took away meanwhile is not
 * among them: their save still has to say so.
 */
export function removedByRun(plan, before, after) {
  // (tidy_ink puts shapes in the place of the strokes it names)
  const deletes = (plan?.operations || []).filter(operation => ['delete_nodes', 'tidy_ink'].includes(operation?.kind))
  if (!deletes.length) return []
  const named = new Set(deletes.flatMap(operation => operation.target?.ids || []))
  const any = deletes.some(operation => !Array.isArray(operation.target?.ids))
  const here = new Set(after.map(noteIdOf))
  return before.filter(note => !here.has(noteIdOf(note)) && (any || named.has(noteIdOf(note)) || named.has(note?.options?.pageId))).map(noteIdOf)
}

// The slate's options each update_slate change writes (the engine's SLATE_KEYS: a background is the container's style, and
// the worn style's record of it; the grid and snapping live in the view port); the other changes keep their names.
const OPTIONS_OF_CHANGE = { background: ['containerStyle', 'style'], showGrid: ['viewPort'], snapToObjects: ['viewPort'] }
/** The slate's options a run's plan changes (its update_slate changes), as a set; empty when it changes none. */
export function optionsOfPlan(plan) {
  const keys = new Set()
  for (const operation of plan?.operations || []) {
    if (operation?.kind !== 'update_slate') continue
    for (const change of Object.keys(operation.changes || {})) for (const key of OPTIONS_OF_CHANGE[change] ?? [change]) keys.add(key)
  }
  return keys
}

/**
 * A base with the slate's settings a run changed taken as the server now holds them: those that differ between `before`
 * and `after` (the page's settings around drawing the run), set or, when the run took one away, gone. Its other settings
 * stay as the base had them, so a setting the person changed and has not saved yet is still sent; with `only`, just
 * those settings are taken (the ones the run's plan names), so one the person changed while it was drawn is too. An Undo of that run
 * then puts the old settings back on the page, and its save sends them (an infographic's record, a background).
 */
export function foldOptionsIntoBase(base, before = {}, after = {}, only = null) {
  if (!base) return base
  for (const key of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) {
    if (only && !only.has(key)) continue
    const was = Object.hasOwn(before || {}, key) ? text(before[key]) : undefined
    const now = Object.hasOwn(after || {}, key) ? text(after[key]) : undefined
    if (was === now) continue
    if (now === undefined) delete base.options[key]
    else base.options[key] = now
  }
  return base
}

/**
 * What the page changed since its base: { v, changed: [{ id, paths, note }], added: [note],
 * removed: [id], order: [id] | null, options: { key: value }, marker }, or null when the page's notes
 * cannot be named one by one (a note without an id, two notes with one id), so the caller sends
 * its whole slate as before. `marker` is the undo marker the page's drawing holds (collabBaseline), changed or not: the
 * server takes the stored one off when a page does not say it holds it (native-slate-save.mjs). `changed[].note` is the whole note, kept by the server only when the
 * note is no longer stored (someone removed it after the page last knew).
 *
 * `cameBack`: the ids of the notes this page saw go and come back since its base (came-back.mjs), given by a page that
 * follows them. A patch that brings a new undo marker then holds them whole (`back`): the base has them, so nothing else
 * in the patch would say that they are there, and a teammate's save may have taken them off meanwhile. `over`: the marker of
 * the restored version the page's base holds, if any: a page open since before a restore must not put back what it removed.
 */
export function savePatch(base, exported, cameBack = null) {
  if (!base || !Array.isArray(exported?.nodes)) return null
  const changed = []
  const added = []
  const seen = new Set()
  const order = []
  for (const note of exported.nodes) {
    const id = noteIdOf(note)
    if (id === null || seen.has(id)) return null
    seen.add(id)
    order.push(id)
    const before = base.notes.get(id)
    if (!before) {
      added.push(note)
      continue
    }
    const now = propertiesOf(note)
    const paths = []
    for (const path of new Set([...Object.keys(before), ...Object.keys(now)])) if (before[path] !== now[path]) paths.push(path)
    if (paths.length) {
      if (paths.length > PATCH_LIMITS.properties) return null
      changed.push({ id, paths, note })
    }
  }
  const removed = base.order.filter(id => !seen.has(id))
  if (changed.length + added.length + removed.length > PATCH_LIMITS.notes || order.length > PATCH_LIMITS.order) return null
  // A new order of the notes both hold (brought to front, sent back) is sent as the page's order.
  const kept = new Set(order)
  const was = base.order.filter(id => kept.has(id))
  const is = order.filter(id => base.notes.has(id))
  const reordered = was.length !== is.length || was.some((id, index) => id !== is[index])
  const options = {}
  for (const [key, value] of Object.entries(exported.options || {})) if (base.options[key] !== text(value)) options[key] = value
  // A setting the page no longer has (a style taken off, the original it kept used up) is stored as none.
  for (const key of Object.keys(base.options)) if (!Object.hasOwn(exported.options || {}, key) && base.options[key] !== text(null)) options[key] = null
  const marker = exported.options?.collabBaseline
  const back = cameBack && Object.hasOwn(options, 'collabBaseline') && isMarker(marker) ? backOf(exported.nodes, new Set(cameBack), order) : null
  const over = back?.length ? markerOf(base) : null
  return { v: PATCH_VERSION, changed, added, removed, order: reordered ? order : null, options, ...(isMarker(marker) && { marker }), ...(back && { back }), ...(restoreOf(over) > 0 && { over }) }
}

/** The patch, saying nothing of the notes that went from the page though nobody took them away (`lost`: came-back.mjs), nor of the lines to them. */
export function withoutLost(patch, base, lost) {
  if (!patch || !lost.length) return patch
  const ids = new Set(lost)
  const changed = patch.changed.flatMap((one) => {
    if (!one.paths.includes('relationships')) return [one]
    const { associations: was = [] } = JSON.parse(base.notes.get(one.id).relationships) ?? {}
    const theirs = was.filter((line) => ids.has(line?.childId) || ids.has(line?.parentId))
    if (!theirs.length) return [one]
    const note = { ...one.note, relationships: { ...one.note.relationships, associations: [...linesOf(one.note), ...theirs] } }
    const same = text([...linesOf(note)].map(text).sort()) === text(was.map(text).sort())
    const paths = same ? one.paths.filter((path) => path !== 'relationships') : one.paths
    return paths.length ? [{ ...one, paths, note }] : []
  })
  return { ...patch, changed, removed: patch.removed.filter((id) => !ids.has(id)) }
}

const markerOf = (base) => { try { return JSON.parse(base.options.collabBaseline ?? 'null') } catch { return null } }

const linesOf = note => (Array.isArray(note?.relationships?.associations) ? note.relationships.associations : [])
/** The notes that came back, as the page has them: { note, after: the note before it, lines: [{ on, line }] other notes hold to it }. */
function backOf(nodes, ids, order) {
  const lines = new Map([...ids].map(id => [id, []]))
  if (ids.size) for (const note of nodes) for (const line of linesOf(note)) {
    const on = noteIdOf(note)
    for (const end of new Set([line?.childId, line?.parentId])) if (end !== on) lines.get(end)?.push({ on, line })
  }
  return nodes.flatMap((note, index) => (ids.has(noteIdOf(note)) ? [{ note, after: order[index - 1] ?? null, lines: lines.get(noteIdOf(note)) }] : []))
}

/** `patch` without the notes `ids` (a Set) and without the lines that touch them: a trade the server may still refuse is not in it. */
export function withoutNotes(patch, base, ids) {
  if (!patch || !ids.size) return patch
  const touched = lines => [...ids].some(id => lines.includes(JSON.stringify(id)))
  const changed = patch.changed.filter(({ id }) => !ids.has(id))
    .map(({ id, paths, note }) => ({ id, note, paths: touched(text(note.relationships) + base.notes.get(id)?.relationships) ? paths.filter(path => path !== 'relationships') : paths }))
    .filter(({ paths }) => paths.length)
  // (nor among what an undo brought back)
  const back = patch.back?.filter(({ note }) => !ids.has(noteIdOf(note))).map(one => ({ ...one, lines: one.lines.filter(({ on, line }) => !ids.has(on) && !touched(text(line))) }))
  return { ...patch, changed, added: patch.added.filter(note => !ids.has(noteIdOf(note))), removed: patch.removed.filter(id => !ids.has(id)), order: patch.order && patch.order.filter(id => !ids.has(id)), ...(back && { back }) }
}

const SAFE_KEY = key => typeof key === 'string' && key.length > 0 && key.length <= 200 && !key.includes('.') &&
  !key.startsWith('$') && !key.includes('\0') && !['__proto__', 'constructor', 'prototype'].includes(key)
const SAFE_PATH = path => typeof path === 'string' &&
  (path.startsWith('options.') ? SAFE_KEY(path.slice('options.'.length)) : SAFE_KEY(path))
const isNote = note => note && typeof note === 'object' && !Array.isArray(note) && noteIdOf(note) !== null
/** An undo marker as the engine writes it (slateboxjs Collab adoptBaseline): the slate, and the replacement's place in the room's order. */
export const isMarker = marker => Boolean(marker) && typeof marker === 'object' && !Array.isArray(marker) && Number.isSafeInteger(marker.t) &&
  Object.entries(marker).every(([key, value]) => ['id', 't', 'c', 'k', 'kept', 'all', 'seen'].includes(key) && (value === undefined || Number.isFinite(value) || (typeof value === 'string' && value.length <= 200)))
/**
 * Whether a marker's time could come from a page. It is the writer's own clock, and one that runs ahead moves everyone's in
 * that room, so only a time no real clock has is turned away: no later undo or restore could take such a marker's place.
 */
const AHEAD_MAX_MS = 366 * 24 * 60 * 60 * 1000
export const markerInReach = (marker, now) => marker.t >= 0 && marker.t <= now + AHEAD_MAX_MS
/**
 * A new marker from a page that does not say what came back (an older page, changes kept offline): the stored slate may
 * lack a note the undo put back. It is stored so that no save repeats it: it goes with the next one, as it always did.
 */
const UNSURE = '?'
export const unsureMarker = marker => ({ ...marker, k: `${marker.k ?? ''}${UNSURE}` })
export const isUnsureMarker = marker => typeof marker?.k === 'string' && marker.k.endsWith(UNSURE)
const isPlain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const isBack = list => Array.isArray(list) && list.length <= PATCH_LIMITS.notes && list.every(one => isPlain(one) && isNote(one.note) &&
  (one.after === null || (typeof one.after === 'string' && one.after.length <= 200)) && Array.isArray(one.lines) &&
  one.lines.length <= PATCH_LIMITS.notes && one.lines.every(held => isPlain(held) && typeof held.on === 'string' && isPlain(held.line)))
/**
 * The marker of a slate the server put an earlier version back on (server/common/older-page-saves.mjs restoredMarker) has a
 * key of the server's own, `restored_` and its time. `all` names the restore, and stays on the markers of later undos; a
 * marker with the key alone, as an earlier release stored it, names its restore by its time. `seen`: how far the slate's
 * room had gone. The engine reads the same (slateboxjs collabShared.ts RESTORED, Restored).
 */
export const RESTORED = 'restored_'
export const isRestoredMarker = marker => isMarker(marker) && typeof marker.k === 'string' && marker.k.startsWith(RESTORED)
/** Which restore a marker's slate is built on: a later one is higher, 0 is none. */
export const restoreOf = marker => (Number.isFinite(marker?.all) ? marker.all : isRestoredMarker(marker) ? marker.t : 0)
const ids = list => Array.isArray(list) && list.every(id => typeof id === 'string' && id.length > 0 && id.length <= 200)

/** Whether a patch from a browser has the shape savePatch makes, within its limits. */
export function validSavePatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch) || patch.v !== PATCH_VERSION) return false
  const { changed, added, removed, order, options, marker, back, over } = patch
  if (marker !== undefined && !isMarker(marker)) return false
  if (back !== undefined && !isBack(back)) return false
  if (over !== undefined && !isMarker(over)) return false
  if (!Array.isArray(changed) || !Array.isArray(added) || !ids(removed)) return false
  if (changed.length + added.length + removed.length > PATCH_LIMITS.notes) return false
  if (order !== null && (!ids(order) || order.length > PATCH_LIMITS.order)) return false
  if (!options || typeof options !== 'object' || Array.isArray(options) || !Object.keys(options).every(SAFE_KEY)) return false
  if (!added.every(isNote)) return false
  return changed.every(entry => entry && typeof entry === 'object' && typeof entry.id === 'string' && isNote(entry.note) &&
    noteIdOf(entry.note) === entry.id && Array.isArray(entry.paths) && entry.paths.length > 0 &&
    entry.paths.length <= PATCH_LIMITS.properties && entry.paths.every(SAFE_PATH))
}

export function readPath(note, path) {
  if (path.startsWith('options.')) return [note.options && Object.hasOwn(note.options, path.slice(8)), note.options?.[path.slice(8)]]
  return [Object.hasOwn(note, path), note[path]]
}

export function writePath(note, path, [present, value]) {
  if (path.startsWith('options.')) {
    const key = path.slice(8)
    note.options = { ...(note.options || {}) }
    if (present) note.options[key] = value
    else delete note.options[key]
    return
  }
  if (present) note[path] = value
  else delete note[path]
}

const sameLine = (a, b) => (a?.id || b?.id ? a?.id === b?.id : a?.parentId === b?.parentId && a?.childId === b?.childId)
/** The stored notes with those that came back on the page (`back`) and are no longer stored, where the page has them, and the lines to them. */
export function withBack(stored, back) {
  const notes = stored.map(note => note)
  const held = new Set(stored.map(noteIdOf))
  const missing = (back ?? []).filter(({ note }) => { const id = noteIdOf(note); const lacks = !held.has(id); held.add(id); return lacks })
  if (!missing.length) return notes
  for (const { note, after } of missing) {
    const before = after === null ? -1 : notes.findIndex(one => noteIdOf(one) === after)
    notes.splice(after !== null && before < 0 ? notes.length : before + 1, 0, note)
  }
  const at = new Map(notes.map((note, index) => [noteIdOf(note), index]))
  for (const { on, line } of missing.flatMap(one => one.lines)) {
    const index = at.get(on)
    if (index === undefined || linesOf(notes[index]).some(one => sameLine(one, line))) continue
    notes[index] = { ...notes[index], relationships: { ...(notes[index].relationships ?? {}), associations: [...linesOf(notes[index]), line] } }
  }
  return notes
}

/**
 * The notes to store: the stored notes with the page's patch applied. A property the page changed
 * takes the page's value; every other property, and every note the page did not change, stays as
 * stored. A note the page added is stored as the page has it. A note the page removed is removed.
 * A note the page changed that is no longer stored is kept as the page has it (nothing anyone wrote
 * is lost). A new order puts the notes it names in its order, then the notes it does not name (added
 * by others since) as they were stored. A note that came back on the page with an undo (`back`) and is no longer stored is
 * put back first, with its lines.
 */
export function applySavePatch(stored, patch) {
  const notes = withBack(Array.isArray(stored) ? stored : [], patch.back)
  const at = new Map()
  notes.forEach((note, index) => { const id = noteIdOf(note); if (id !== null && !at.has(id)) at.set(id, index) })
  for (const { id, paths, note } of patch.changed) {
    const index = at.get(id)
    if (index === undefined) {
      at.set(id, notes.length)
      notes.push(note)
      continue
    }
    const next = { ...notes[index] }
    for (const path of paths) writePath(next, path, readPath(note, path))
    notes[index] = next
  }
  for (const note of patch.added) {
    const id = noteIdOf(note)
    if (at.has(id)) notes[at.get(id)] = note
    else { at.set(id, notes.length); notes.push(note) }
  }
  const gone = new Set(patch.removed)
  let result = gone.size ? notes.filter(note => !gone.has(noteIdOf(note))) : notes
  if (patch.order) {
    const rank = new Map(patch.order.map((id, index) => [id, index]))
    const named = result.filter(note => rank.has(noteIdOf(note))).sort((a, b) => rank.get(noteIdOf(a)) - rank.get(noteIdOf(b)))
    result = [...named, ...result.filter(note => !rank.has(noteIdOf(note)))]
  }
  return result
}
