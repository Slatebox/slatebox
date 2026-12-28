// What a page changed since its save base, and that change laid on the slate as stored (slate-save-patch.mjs tells the whole of
// it, and has the rest). Apart from it because every page of the app loads this part first, with the list of slates kept on
// the device (offline-slates.mjs): what only an open slate needs stays over there.

export const PATCH_VERSION = 1
// What one patch may carry. A page that changed more than this sends its whole slate instead.
export const PATCH_LIMITS = Object.freeze({ notes: 5000, properties: 200, order: 20000 })

/** A name for one save, so that a server that is sent it twice takes it once (server/slate-save-core.mjs). */
export const newSaveName = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`

export const noteIdOf = note => (typeof note?.options?.id === 'string' && note.options.id ? note.options.id : null)
export const text = value => JSON.stringify(value ?? null)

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

/** A base of its own, which nothing written in `base` later changes. */
export const baseCopy = (base) => (base?.notes instanceof Map ? { ...base, notes: new Map([...base.notes].map(([id, held]) => [id, { ...held }])), order: [...base.order], options: { ...base.options } } : base)

/**
 * What the page changed since its base: { v, changed: [{ id, paths, note }], added: [note],
 * removed: [id], order: [id] | null, placed?, options: { key: value }, marker }, or null when the page's notes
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
  // `placed`: only for notes it adds that do not lie on top of all others (a Redo, or an Undo of a removal, brings them back
  // where they were): the server puts an added note last, and lines are painted over the notes at the very back only.
  const placed = !reordered && order.slice(0, is.length).some(id => !base.notes.has(id))
  const options = {}
  for (const [key, value] of Object.entries(exported.options || {})) if (base.options[key] !== text(value)) options[key] = value
  // A setting the page no longer has (a style taken off, the original it kept used up) is stored as none.
  for (const key of Object.keys(base.options)) if (!Object.hasOwn(exported.options || {}, key) && base.options[key] !== text(null)) options[key] = null
  const marker = exported.options?.collabBaseline
  const back = cameBack && Object.hasOwn(options, 'collabBaseline') && isMarker(marker) ? backOf(exported.nodes, new Set(cameBack), order) : null
  const over = back?.length ? markerOf(base) : null
  return { v: PATCH_VERSION, changed, added, removed, order: reordered || placed ? order : null, ...(placed && { placed }), options, ...(isMarker(marker) && { marker }), ...(back && { back }), ...(restoreOf(over) > 0 && { over }) }
}

export const lineId = line => (typeof line?.id === 'string' && line.id.length > 0 && line.id.length <= 200 ? line.id : null)
/**
 * The patch with the lines of each note it changes one by one (`lines`: [{ id, put, gone }], by the lines' names): those this
 * page drew or changed since `base`, and those it took away. The server lays only these on the lines it holds, so a line
 * that is gone there, or one it has and the page has not, stays so. A note with a line that has no name goes with its whole list.
 */
export function linesOneByOne(patch, base) {
  if (!patch || !base) return patch
  const lines = []
  for (const { id, paths, note } of patch.changed) {
    if (!paths.includes('relationships') || !base.notes.has(id)) continue
    const was = JSON.parse(base.notes.get(id).relationships ?? 'null')?.associations ?? []
    const now = linesOf(note)
    if (!Array.isArray(was) || [...was, ...now].some(line => lineId(line) === null)) continue
    const [before, after] = [was, now].map(all => new Map(all.map(line => [line.id, text(line)])))
    if (before.size !== was.length || after.size !== now.length) continue
    lines.push({ id, put: [...after.keys()].filter(one => before.get(one) !== after.get(one)), gone: [...before.keys()].filter(one => !after.has(one)) })
  }
  return lines.length ? { ...patch, lines } : patch
}
/** The lines a note holds (`stored`), with those of `note` that `by` names. */
function withLines(stored, note, { put, gone }) {
  const mine = new Map(linesOf(note).map(line => [line?.id, line]))
  const held = linesOf(stored)
  const here = new Set(held.map(line => line?.id))
  const drawn = new Set(put)
  const away = new Set(gone)
  return { ...note.relationships, associations: [...held.filter(line => !away.has(line?.id)).map(line => (drawn.has(line?.id) && mine.get(line.id)) || line), ...put.filter(id => !here.has(id) && mine.has(id)).map(id => mine.get(id))] }
}

export const markerOf = (base) => { try { return JSON.parse(base.options.collabBaseline ?? 'null') } catch { return null } }

export const linesOf = note => (Array.isArray(note?.relationships?.associations) ? note.relationships.associations : [])
/** The notes that came back, as the page has them: { note, after: the note before it, lines: [{ on, line }] other notes hold to it }. */
function backOf(nodes, ids, order) {
  const lines = new Map([...ids].map(id => [id, []]))
  if (ids.size) for (const note of nodes) for (const line of linesOf(note)) {
    const on = noteIdOf(note)
    for (const end of new Set([line?.childId, line?.parentId])) if (end !== on) lines.get(end)?.push({ on, line })
  }
  return nodes.flatMap((note, index) => (ids.has(noteIdOf(note)) ? [{ note, after: order[index - 1] ?? null, lines: lines.get(noteIdOf(note)) }] : []))
}
/** An undo marker as the engine writes it (slateboxjs Collab adoptBaseline): the slate, and the replacement's place in the room's order. */
export const isMarker = marker => Boolean(marker) && typeof marker === 'object' && !Array.isArray(marker) && Number.isSafeInteger(marker.t) &&
  Object.entries(marker).every(([key, value]) => ['id', 't', 'c', 'k', 'kept', 'all', 'seen'].includes(key) && (value === undefined || Number.isFinite(value) || (typeof value === 'string' && value.length <= 200)))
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

/** Whether a patch's order was only for notes it adds, of which none is left (`added`). */
export const onlyPlaces = (patch, added) => patch.placed === true && !added.length

/**
 * `notes` with those in `news` right after the nearest note before them in the page's order that is stored (or, with none
 * before, right before the nearest after them). Every other note stays where it is stored: the page only added notes, so an
 * order somebody else gave the rest since it last knew is theirs.
 */
function putInPlace(notes, order, news) {
  const placed = notes.filter(note => !news.has(noteIdOf(note)))
  const added = new Map(notes.filter(note => news.has(noteIdOf(note))).map(note => [noteIdOf(note), note]))
  const ids = placed.map(noteIdOf)
  const put = (index, id) => { placed.splice(index, 0, added.get(id)); ids.splice(index, 0, id); added.delete(id) }
  const known = new Set(ids)
  let before = null
  for (const [index, id] of order.entries()) {
    if (added.has(id)) {
      const next = before === null ? order.slice(index + 1).find(other => known.has(other)) : null
      put(before !== null ? ids.indexOf(before) + 1 : next === undefined ? ids.length : ids.indexOf(next), id)
      before = id
    } else if (known.has(id)) before = id
  }
  return [...placed, ...added.values()]
}

/**
 * The notes to store: the stored notes with the page's patch applied. A property the page changed
 * takes the page's value; every other property, and every note the page did not change, stays as
 * stored. A note the page added is stored as the page has it. A note the page removed is removed.
 * A note the page changed that is no longer stored is kept as the page has it (nothing anyone wrote
 * is lost). An order that is only for the notes it adds (`placed`) moves those alone (putInPlace). A new order puts the notes it names in its order, then the notes it does not name (added
 * by others since) as they were stored. A note that came back on the page with an undo (`back`) and is no longer stored is
 * put back first, with its lines.
 */
export function applySavePatch(stored, patch) {
  const notes = withBack(Array.isArray(stored) ? stored : [], patch.back)
  const at = new Map()
  const lines = new Map((patch.lines ?? []).map(one => [one.id, one]))
  notes.forEach((note, index) => { const id = noteIdOf(note); if (id !== null && !at.has(id)) at.set(id, index) })
  for (const { id, paths, note } of patch.changed) {
    const index = at.get(id)
    if (index === undefined) {
      at.set(id, notes.length)
      notes.push(note)
      continue
    }
    const next = { ...notes[index] }
    const by = lines.get(id)
    for (const path of paths) writePath(next, path, path === 'relationships' && by ? [true, withLines(notes[index], note, by)] : readPath(note, path))
    notes[index] = next
  }
  for (const note of patch.added) {
    const id = noteIdOf(note)
    if (at.has(id)) notes[at.get(id)] = note
    else { at.set(id, notes.length); notes.push(note) }
  }
  const gone = new Set(patch.removed)
  let result = gone.size ? notes.filter(note => !gone.has(noteIdOf(note))) : notes
  if (patch.order && patch.placed) {
    // (one an undo brought back, put in above, takes its place here too)
    const were = new Set((Array.isArray(stored) ? stored : []).map(noteIdOf))
    return putInPlace(result, patch.order, new Set(patch.added.map(noteIdOf).filter(id => !were.has(id))))
  }
  if (patch.order) {
    const rank = new Map(patch.order.map((id, index) => [id, index]))
    const named = result.filter(note => rank.has(noteIdOf(note))).sort((a, b) => rank.get(noteIdOf(a)) - rank.get(noteIdOf(b)))
    result = [...named, ...result.filter(note => !rank.has(noteIdOf(note)))]
  }
  return result
}

export const touchedBy = ({ complete, notes, removed }) => { const named = new Set([...notes, ...removed]); return (id) => !complete || named.has(id) }

/**
 * A page's save base (`base`) that says what the page holds of the notes and settings a restore changed is stored, so none of
 * it counts as the page's own change when the slate is read again (role-change.mjs, offline-slates.mjs).
 */
export function settledBase(base, page, what) {
  const held = touchedBy(what)
  const now = saveBaseOf(page)
  const notes = new Map([...base.notes].flatMap(([id, was]) => (!held(id) ? [[id, was]] : now.notes.has(id) ? [[id, now.notes.get(id)]] : [])))
  const added = [...now.notes].filter(([id]) => !base.notes.has(id) && touchedBy({ ...what, complete: true })(id))
  const options = { ...base.options }
  for (const key of what.complete ? what.settings : new Set([...Object.keys(now.options), ...Object.keys(options)])) {
    if (Object.hasOwn(now.options, key)) options[key] = now.options[key]
    else delete options[key]
  }
  return { ...base, notes: new Map([...notes, ...added]), order: [...base.order.filter((id) => notes.has(id)), ...added.map(([id]) => id)], options }
}

/** What a device kept of a slate ({ slate, saveBase }), with only what a version put back since replaced of it (`notTaken`) as its change. */
export function onlyNotTaken(entry, { notes, settings = [] }) {
  const mine = new Set(notes)
  const rest = (ids) => ids.filter((id) => !mine.has(id))
  const others = {
    complete: true, notes: rest(entry.slate.nodes.map(noteIdOf)), removed: rest([...entry.saveBase.notes.keys()]),
    settings: [...new Set([...Object.keys(entry.saveBase.options), ...Object.keys(entry.slate.options)])].filter((key) => key !== 'collabBaseline' && !settings.includes(key)),
  }
  return { ...entry, saveBase: settledBase(entry.saveBase, entry.slate, others) }
}
