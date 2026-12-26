// What a saved canvas plan changed (its run receipt's `undoable`), and the plan that undoes or redoes it
// on the slate as it stands (slate-undo.mjs). slates.undo and slates.redo: the caller's own canvas edits, taken back and made again, with the rule
// a person's Undo keeps on the canvas: only the caller's own edits, and never what someone else changed
// since. A saved canvas plan keeps, in its run receipt, each note, line and setting it changed as they
// were before and after (`undoable`, read through the operation contract's own keys). An undo is the
// plan that puts back the "before" of each of those that still holds the "after"; a part someone else
// has changed since is left as it is and listed in `left`. It is saved as any canvas plan is (the save
// core, a receipt, drawn live on every open canvas), so a person watching sees it happen.
import { NODE_STYLE_KEYS, CONNECTOR_STYLE_KEYS, CONNECTOR_UNSET_KEYS, SLATE_KEYS, backgroundOf, readConnector } from 'slateboxjs/operations'
import { namesOutline, NULLABLE_NOTE_KEYS, readWritableNote, STEP_KEYS, writableValue } from './note-write.mjs'
import { space3dOf } from '../common/solid-fields.mjs'
import { isMerged, stepFields } from '../common/merged-fields.mjs'

const same = (a, b) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const isOutline = (shape) => Boolean(shape) && typeof shape === 'object'
const outlineName = (shape) => `custom:${shape.name}`
const nodesOf = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes : [])
const idOf = (node) => node?.options?.id

function notesById(slate) {
  return new Map(nodesOf(slate).filter((node) => typeof idOf(node) === 'string').map((node) => [idOf(node), node]))
}

function connectorsById(slate) {
  const out = new Map()
  for (const node of nodesOf(slate)) {
    for (const link of node?.relationships?.associations ?? []) {
      if (!link || link.parentId !== idOf(node)) continue
      const id = link.id != null && link.id !== '' ? String(link.id) : `${link.parentId}->${link.childId}`
      out.set(id, { ...link, id })
    }
  }
  return out
}

// Settings the contract stores but does not read back, read here: the canvas background (as
// update_slate takes it; none is unreadable) and the style a slate wears (none is null, which
// update_slate takes as "take it off").
const READ_HERE = {
  background: (slate) => backgroundOf(slate?.options?.containerStyle) ?? undefined,
  style: (slate) => slate?.options?.style ?? null,
  space3d: space3dOf,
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

/**
 * What a saved canvas plan changed, from the slate as it found it (`before`) to the slate it stored
 * (`after`): each note, line and setting it changed, before and after, as the contract reads them.
 * Null when it changed nothing.
 */
export function undoRecord(before, after, settingKeys = []) {
  const record = { notes: {}, connectors: {}, settings: {} }
  const was = notesById(before), now = notesById(after)
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    const a = was.get(id), b = now.get(id)
    // read as an edit takes them back (artwork with its markup), so a step can write them again
    const ra = a ? readWritableNote(a) : null, rb = b ? readWritableNote(b) : null
    if (same(ra, rb)) continue
    // an outline is long: one this edit did not change is kept by its name, which no step then reads
    if (ra && rb && isOutline(ra.shape) && same(ra.shape, rb.shape)) ra.shape = rb.shape = outlineName(ra.shape)
    record.notes[id] = { before: ra, after: rb }
  }
  const linksWere = connectorsById(before), linksNow = connectorsById(after)
  for (const id of new Set([...linksWere.keys(), ...linksNow.keys()])) {
    const a = linksWere.get(id), b = linksNow.get(id)
    const ra = a ? readConnector(a) : null, rb = b ? readConnector(b) : null
    if (!same(ra, rb)) record.connectors[id] = { before: ra, after: rb }
  }
  for (const key of settingKeys) {
    const a = readSetting(before, key), b = readSetting(after, key)
    if (a !== undefined && b !== undefined && !same(a, b)) record.settings[key] = { before: a, after: b }
  }
  const empty = !Object.keys(record.notes).length && !Object.keys(record.connectors).length && !Object.keys(record.settings).length
  return empty ? null : record
}

const pick = (values, keys) => Object.fromEntries(keys.filter((key) => values[key] !== null && values[key] !== undefined).map((key) => [key, values[key]]))
const ADD_KEYS = ['text', 'shape', 'x', 'y', 'width', 'height']
const NO_OUTLINE = 'its outline cannot be put back'

// An edit saved before outlines were kept whole has their names alone: the note as it is now is then read the same way.
const readAs = (now, kept) => (now && kept && namesOutline(kept.shape) && isOutline(now.shape) ? { ...now, shape: outlineName(now.shape) } : now)

/**
 * The plan that takes the slate as it stands (`current`) from each part's `from` to its `to` (an undo:
 * after to before; a redo: before to after), only for the parts that are still as `from` has them.
 * Answers { operations, left }: `left` names each part someone else changed since, left as it is.
 */
export function stepPlan(record, current, direction) {
  const [fromKey, toKey] = direction === 'undo' ? ['after', 'before'] : ['before', 'after']
  const notes = notesById(current), links = connectorsById(current)
  const adds = [], connects = [], updates = [], lineUpdates = [], disconnects = [], deletes = [], left = []
  const changedSince = (kind, id, key) => left.push({ kind, id, ...(key ? { key } : {}), reason: 'changed since by someone else' })
  // A line someone else drew to a note since: one this step does not take from `from` (its own line, as
  // it left it). Removing the note would remove that line with it, so the note stays.
  const theirLineOn = (noteId) => {
    for (const [lineId, link] of links) {
      if (link.parentId !== noteId && link.childId !== noteId) continue
      const own = record?.connectors?.[lineId]?.[fromKey]
      if (!own || !same(readConnector(link), own)) return true
    }
    return false
  }

  for (const [id, part] of Object.entries(record?.notes ?? {})) {
    const from = part[fromKey], to = part[toKey]
    const node = notes.get(id)
    const now = node ? readAs(readWritableNote(node), from ?? to) : null
    if (!from && to) {
      // The step took this note away: it comes back, unless a note by this id is there again.
      if (now) { if (!same(now, to)) changedSince('note', id); continue }
      adds.push({ kind: 'add_nodes', count: 1, ids: [id], ...pick(to, ADD_KEYS.filter((key) => writableValue(key, to[key]))), style: pick(to, NODE_STYLE_KEYS.filter((key) => writableValue(key, to[key]))) })
      if (!writableValue('shape', to.shape)) left.push({ kind: 'note', id, key: 'shape', reason: NO_OUTLINE })
      // a note that showed a picture comes back with it
      if (to.photo && STEP_KEYS.includes('photo')) updates.push({ kind: 'update_nodes', target: { ids: [id] }, changes: { photo: to.photo } })
    } else if (from && !to) {
      // The step made this note: it goes, unless someone else has changed it since.
      if (!now) continue
      if (!same(now, from)) changedSince('note', id)
      else if (theirLineOn(id)) left.push({ kind: 'note', id, reason: 'connected since by someone else' })
      else {
        // A locked note the step made (a style's decoration) is unlocked first: a plan removes no locked note.
        if (now.locked === true) updates.push({ kind: 'update_nodes', target: { ids: [id] }, changes: { locked: false } })
        deletes.push(id)
      }
    } else if (from && to) {
      if (!now) { changedSince('note', id); continue }
      const changes = {}
      for (const key of STEP_KEYS) {
        if (same(from[key], to[key])) continue
        if (isMerged(key)) {
          // What the note is in 3D or in a design goes back one field at a time: another's change to one leaves the others to this step.
          const step = stepFields(from[key], to[key], now[key])
          if (step.change) changes[key] = step.change
          if (step.left.length) changedSince('note', id, key)
          continue
        }
        if (!same(now[key], from[key])) { if (!same(now[key], to[key])) changedSince('note', id, key); continue }
        // A value the note did not have before is taken off again where a plan can (null); else said, and left as it is.
        // (a picture that cannot be written back is undefined, not null: the one there now stays)
        if ((to[key] === null || (to[key] === undefined && key !== 'photo')) && NULLABLE_NOTE_KEYS.has(key)) changes[key] = null
        else if (to[key] === null || to[key] === undefined) left.push({ kind: 'note', id, key, reason: 'had no value of its own to put back' })
        // (an edit recorded before artwork was kept with its markup: it cannot be written back, so it stays)
        else if (!writableValue(key, to[key])) left.push({ kind: 'note', id, key, reason: key === 'shape' ? NO_OUTLINE : 'recorded without its artwork to put back' })
        else changes[key] = to[key]
      }
      // an outline written alone sizes its note anew: the note keeps the size it has
      if (isOutline(changes.shape)) for (const key of ['width', 'height']) if (changes[key] === undefined && Number.isFinite(now[key])) changes[key] = now[key]
      if (Object.keys(changes).length) updates.push({ kind: 'update_nodes', target: { ids: [id] }, changes })
    }
  }

  for (const [id, part] of Object.entries(record?.connectors ?? {})) {
    const from = part[fromKey], to = part[toKey]
    const link = links.get(id)
    const now = link ? readConnector(link) : null
    if (!from && to) {
      if (now) { if (!same(now, to)) changedSince('connection', id); continue }
      if (!to.to) { changedSince('connection', id); continue }
      connects.push({ kind: 'connect_nodes', from: { ids: [to.from] }, to: { ids: [to.to] }, ids: [id], style: pick(to, CONNECTOR_STYLE_KEYS) })
    } else if (from && !to) {
      if (!now) continue
      if (same(now, from)) disconnects.push(id)
      else changedSince('connection', id)
    } else if (from && to) {
      if (!now) { changedSince('connection', id); continue }
      const changes = {}
      for (const key of CONNECTOR_STYLE_KEYS) {
        if (same(from[key], to[key])) continue
        if (!same(now[key], from[key])) { if (!same(now[key], to[key])) changedSince('connection', id, key); continue }
        // A label position or size the line did not have before is taken off again (the canvas then draws its
        // default); any other key a plan cannot take away is said, and left as it is.
        if (to[key] === null || to[key] === undefined) {
          if (CONNECTOR_UNSET_KEYS.includes(key)) changes[key] = null
          else left.push({ kind: 'connection', id, key, reason: 'had no value of its own to put back' })
        } else changes[key] = to[key]
      }
      if (Object.keys(changes).length) lineUpdates.push({ kind: 'update_connections', connectionIds: [id], changes })
    }
  }

  const settings = {}
  for (const [key, part] of Object.entries(record?.settings ?? {})) {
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

  const operations = [
    ...adds,
    ...connects,
    ...updates,
    ...lineUpdates,
    ...(disconnects.length ? [{ kind: 'disconnect_nodes', connectionIds: disconnects }] : []),
    ...(deletes.length ? [{ kind: 'delete_nodes', target: { ids: deletes } }] : []),
    ...(Object.keys(settings).length ? [{ kind: 'update_slate', changes: settings }] : []),
  ]
  return { operations, left }
}

