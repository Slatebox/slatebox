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

import { isMarker, lineId, linesOf, markerOf, noteIdOf, onlyPlaces, PATCH_LIMITS, PATCH_VERSION, propertiesOf, restoreOf, saveBaseOf, text } from './save-diff.mjs'

export { applySavePatch, baseCopy, isMarker, isRestoredMarker, linesOneByOne, newSaveName, PATCH_LIMITS, PATCH_VERSION, propertiesOf, readPath, RESTORED, restoreOf, saveBaseOf, savePatch, writePath } from './save-diff.mjs'

/** What a save says others' changes may replace (own-words.mjs onlyWhere): values each, changes, and characters of one value. */
export const WHERE_VALUES = 5
export const WHERE_MOST = 20000
// How many of the slate's last saves one of those names as known to its page (`had`): as many as the slate remembers (slate-save-core.mjs TOUCH_WINDOW).
export const HAD_MOST = 64
export const hadSome = ({ had }) => (had?.length ? { had } : {})
/** A deletion that is sent later than this after it was made had to wait: the line was down, or the right to edit gone. */
export const WAITED_MS = 5000
const WHERE_LONG = 100
const inOrder = value => (Array.isArray(value) ? value.map(inOrder) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, inOrder(value[key])])) : value)
/** A value (as text) short enough to send along to compare with: itself, or a fingerprint of a long one (a picture, a drawing). */
export function shortOf(said) {
  const all = JSON.stringify(inOrder(JSON.parse(said)))
  if (all.length <= WHERE_LONG) return all
  let [a, b] = [0xdeadbeef, 0x41c6ce57]
  for (let i = 0; i < all.length; i += 1) { const code = all.charCodeAt(i); a = Math.imul(a ^ code, 2654435761); b = Math.imul(b ^ code, 1597334677) } // eslint-disable-line no-bitwise
  return `#${all.length}:${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}` // eslint-disable-line no-bitwise
}
/** For the words this patch replaces or takes away: [[note id, what its page knew of them]] (`knew(id)`: each shortened). A few notes' worth. */
export const goesOver = (patch, knew) => [...(patch.changed ?? []).filter(({ paths }) => paths.includes('options.text')).map(({ id }) => id), ...patch.removed ?? []].slice(0, 50).map((id) => [id, knew(id)])

/**
 * Which fields of a slate this page keeps, by number, said in every save (request.fields): 1 with 3D's, the engine's
 * KNOWN_FIELDS. A page of an earlier release says nothing, and the server keeps what it could not
 * (server/common/older-page-saves.mjs).
 */
export const PAGE_FIELDS = 1

// When something was last taken into a base as the server holds it: the note ids and the settings, each with a number that
// only goes up. What a page noted of a teammate's change before that (own-words.mjs `drawn`) is no longer what is there, also
// where the value is the same again.
let steps = 0
export const nextStep = () => { steps += 1; return steps }
const folds = new WeakMap()
export const foldsOf = (base) => folds.get(base) ?? { notes: new Map(), options: new Map() }
const folded = (base, what, key) => { const all = foldsOf(base); all[what].set(key, nextStep()); folds.set(base, all) }

// What such a change of the server's changed, note id -> path -> when it was drawn here: a teammate's change from before that is
// older than what the server holds (own-words.mjs `stale`).
const drawnAt = new WeakMap()
export const drawnOf = (base) => drawnAt.get(base) ?? new Map()
function changedBy(base, id, was = {}, now) {
  const all = drawnOf(base)
  const paths = all.get(id) ?? new Map()
  for (const path of new Set([...Object.keys(was), ...Object.keys(now)])) if (was[path] !== now[path]) paths.set(path, Date.now())
  drawnAt.set(base, all.set(id, paths))
}

/**
 * A base with these notes taken as the server now holds them (a run the page drew, not made), and without the notes that
 * run removed: the server holds them no longer, so an undo that brings one back is a note this page adds. Left in the
 * base, it looked stored already, was never sent, and was gone at the next load.
 * `before`: the page's notes right before that drawing, by id. Of a note among them only what the drawing changed is taken:
 * the rest may be the person's own change that is not saved yet. A note of theirs the server has not got stays one to add.
 * `lines`: false when the server may not hold the lines as drawn. `mine`: what the person did while it was drawn (saidIn),
 * which is theirs to save.
 */
export function foldIntoBase(base, notes, removed = [], before = new Map(), { lines = true, mine = new Map() } = {}) {
  if (!base) return base
  for (const note of notes) {
    const id = noteIdOf(note)
    if (id === null || mine.get(id)?.added) continue
    const held = base.notes.get(id)
    let next = propertiesOf(note)
    if (before.has(id)) {
      if (!held) continue
      const [was, now] = [propertiesOf(before.get(id)), next]
      next = { ...held }
      for (const path of broughtTo(was, now, mine.get(id))) {
        // (a line of the person's among them stays one to send)
        if (path === 'relationships') { if (lines) next[path] = linesDrawn(held[path], was[path], now[path]) } else if (path in now) next[path] = now[path]
        else delete next[path]
      }
    }
    if (!held) base.order.push(id)
    changedBy(base, id, held, next)
    base.notes.set(id, next)
    // (with what was there before it known, field by field: what a teammate changed of the rest is still theirs)
    if (before.has(id)) for (const path of new Set([...Object.keys(held), ...Object.keys(next)])) { if (held[path] !== next[path]) folded(base, 'notes', `${id} ${path}`) }
    else folded(base, 'notes', id)
  }
  removed.forEach(id => folded(base, 'notes', id))
  const gone = new Set(removed.filter(id => base.notes.delete(id)))
  if (gone.size) base.order = base.order.filter(id => !gone.has(id))
  return base
}

// Where a note is, is one thing: a move of it is never half someone's and half another's.
const PLACE = ['options.xPos', 'options.yPos']
const near = (a, b) => a === b || Math.abs(Number(a) - Number(b)) < 1
/** The properties of a note a drawing changed (`was` to `now`), without those its person set meanwhile (`mine`, one note's of saidIn). */
function broughtTo(was, now, mine = null) {
  const own = (path) => Boolean(mine) && (path === 'relationships' ? mine.lines : mine.values.some((value) => near(value, now[path] ?? 'null')))
  const paths = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((path) => was[path] !== now[path])
  const [moved, rest] = [paths.filter((path) => PLACE.includes(path)), paths.filter((path) => !PLACE.includes(path))]
  return [...rest.filter((path) => !own(path)), ...(moved.length && !moved.some(own) ? PLACE.filter((path) => path in was || path in now) : [])]
}

// The lines of a note in the base (`held`), with what a drawing changed of them (`was` to `now`); as they are where they can't be told apart.
function linesDrawn(held, was, now) {
  if (held === was) return now
  const [has, before, after] = [held, was, now].map((one) => JSON.parse(one ?? 'null')?.associations ?? [])
  if (![has, before, after].every((all) => Array.isArray(all) && all.every((line) => lineId(line) !== null))) return held
  const [old, drawn] = [before, after].map((all) => new Map(all.map((line) => [line.id, line])))
  const changed = after.filter((line) => text(old.get(line.id)) !== text(line))
  const names = new Set(changed.map((line) => line.id))
  const kept = has.filter((line) => !names.has(line.id) && (drawn.has(line.id) || !old.has(line.id)))
  return text({ ...JSON.parse(held), associations: [...kept, ...changed] })
}

// (a drag sends the whole note along with its place: the rest of it is not what the person changed)
const MOVES = ['x', 'y', 'xPos', 'yPos', 'rotationAngle', 'groupId']
/**
 * What changes this person made (`packages`, as the engine sends them) say of each note, by id: { values, the values set on it,
 * as text; lines, whether its lines changed; added, whether they added it }.
 */
export function saidIn(packages) {
  const said = new Map()
  const of = (id) => { if (!said.has(id)) said.set(id, { values: [], lines: false, added: false }); return said.get(id) }
  const walk = (data, on, type, depth = 0) => {
    if (!data || typeof data !== 'object' || depth > 6) return
    if (Array.isArray(data)) { data.forEach((one) => (typeof one === 'string' && !on.length ? of(one) : walk(one, on, type, depth + 1))); return }
    const ids = [data.id, data.nodeId, ...(Array.isArray(data.nodeIds) ? data.nodeIds : [])].filter((id) => typeof id === 'string' && id)
    const ends = [data.parentId, data.childId].filter((id) => typeof id === 'string' && id)
    ends.forEach((id) => { of(id).lines = true })
    const here = ids.length && !ends.length ? ids : on
    here.forEach((id) => { if (type === 'onNodeAdded') of(id).added = true; if (/relationship|line/i.test(type)) of(id).lines = true })
    for (const [key, value] of Object.entries(data)) {
      if (['id', 'nodeId', 'nodeIds', 'dur'].includes(key) || value === undefined) continue
      if (type !== 'onNodesMove' || MOVES.includes(key)) here.forEach((id) => of(id).values.push(JSON.stringify(value)))
      walk(value, here, type, depth + 1)
    }
  }
  for (const one of packages.flat()) if (one?.type) walk(one.data, [], one.type)
  return said
}

/**
 * A run the server holds was drawn on this page: what it brought joins the page's save base (foldIntoBase), and what its
 * person changed and has not saved yet stays theirs to save. `before`, the notes right before the drawing (id -> note as text),
 * `after`, those it holds now, `mine`, what the person did meanwhile (packages), `only`, the one note it is about.
 * Answers the notes drawn, `were` (before, read), the ids it added and removed, and `placed`: the notes it moved whose place
 * here was not saved yet ({ id, x, y }, where they are now). The live room still has them at the other place.
 */
export function foldRun(base, { plan, before, after, mine = [], lines = true, only = null, fold = null }) {
  const were = new Map([...before].map(([id, note]) => [id, JSON.parse(note)]))
  const removed = removedByRun(plan, [...were.values()], after)
  const drawn = after.filter((note) => before.get(noteIdOf(note)) !== JSON.stringify(note) && (!only || noteIdOf(note) === only))
  // A note this page did not know as stored, but the run names, is stored: a teammate's, come through the room.
  const words = JSON.stringify(plan ?? null)
  const theirs = new Map([...were].filter(([id]) => base.notes.has(id) || !words.includes(JSON.stringify(id))))
  const said = saidIn(mine)
  const added = drawn.map(noteIdOf).filter((id) => id && !base.notes.has(id) && !theirs.has(id) && !said.get(id)?.added)
  const placed = drawn.flatMap((note) => {
    const id = noteIdOf(note)
    const held = base.notes.get(id)
    if (!held || !were.has(id)) return []
    const [was, now] = [propertiesOf(were.get(id)), propertiesOf(note)]
    return PLACE.some((path) => held[path] !== was[path]) && PLACE.some((path) => was[path] !== now[path]) && broughtTo(was, now, said.get(id)).includes(PLACE[0])
      ? [{ id, x: note.options.xPos, y: note.options.yPos }] : []
  })
  if (fold) fold(drawn, removed)
  else foldIntoBase(base, drawn, removed, theirs, { lines, mine: said })
  return { drawn, were, added, removed, placed }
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
    folded(base, 'options', key)
  }
  return base
}

/** The patch, saying nothing of the notes that went from the page though nobody took them away (`lost`: came-back.mjs), nor of the lines to them. */
export function withoutLost(patch, base, lost) {
  if (!patch || !lost.length) return patch
  const ids = new Set(lost)
  const changed = patch.changed.flatMap((one) => {
    if (!one.paths.includes('relationships')) return [one]
    // (a note may be stored without any)
    const { associations: was = [] } = JSON.parse(base.notes.get(one.id)?.relationships ?? 'null') ?? {}
    const theirs = was.filter((line) => ids.has(line?.childId) || ids.has(line?.parentId))
    if (!theirs.length) return [one]
    const note = { ...one.note, relationships: { ...one.note.relationships, associations: [...linesOf(one.note), ...theirs] } }
    const same = text([...linesOf(note)].map(text).sort()) === text(was.map(text).sort())
    const paths = same ? one.paths.filter((path) => path !== 'relationships') : one.paths
    return paths.length ? [{ ...one, paths, note }] : []
  })
  return { ...patch, changed, removed: patch.removed.filter((id) => !ids.has(id)) }
}

/** Which restore a slate, or the page it is open on, stands on: its number, 0 for none. (While one is being drawn the page has its number already: baseStandsOn says what its base is.) */
export const standsOn = (slate) => restoreOf(slate?.options?.collabBaseline) // eslint-disable-line no-use-before-define
/** Which restore the slate a base describes stands on. */
export const baseStandsOn = (base) => restoreOf(base ? markerOf(base) : null) // eslint-disable-line no-use-before-define

/**
 * The base after a save of `exported` was answered, where not all of it was written. `was`: the base it was sent against.
 * `notTaken` (server: restored-notes.mjs) and `heard` (heard-changes.mjs, of a page that was behind): the server left these
 * out, so they are as they were to this page, and its next save says them again. `now`: the page's base, when a restored
 * version was drawn while the save was on its way: then only what that save changed of the other notes (not in `drawn`) joins it.
 */
export function baseAfter({ was, now, exported, patch, notTaken = null, heard = null, drawn = null }) {
  const joins = Boolean(now && drawn)
  const before = joins ? { notes: new Map(now.notes), options: { ...now.options }, order: now.order } : was
  let base
  if (joins) {
    const said = new Set([...patch.changed.map(({ id }) => id), ...patch.added.map(noteIdOf)].filter(id => !drawn.has(id)))
    base = foldIntoBase(now, exported.nodes.filter(note => said.has(noteIdOf(note))), patch.removed.filter(id => !drawn.has(id)))
  } else base = saveBaseOf(exported)
  if ((!notTaken && !heard) || !was) return base
  const asBefore = (id) => {
    if (before.notes.has(id)) { if (!base.notes.has(id)) base.order.push(id); base.notes.set(id, before.notes.get(id)) }
    else { base.notes.delete(id); base.order = base.order.filter(one => one !== id) }
  }
  for (const id of [...(joins ? [] : notTaken?.notes ?? []), ...(heard?.notes ?? [])]) if (!joins || !drawn.has(id)) asBefore(id)
  for (const { id, paths } of heard?.paths ?? []) {
    const [note, had] = [base.notes.get(id), before.notes.get(id)]
    if (!note || !had || (joins && drawn.has(id))) continue
    const next = { ...note }
    for (const path of paths) { if (Object.hasOwn(had, path)) next[path] = had[path]; else delete next[path] }
    base.notes.set(id, next)
  }
  if (joins) return base
  if (heard?.order) base.order = [...before.order.filter(id => base.notes.has(id)), ...base.order.filter(id => !before.notes.has(id))]
  for (const key of [...(notTaken?.settings ?? []), ...(heard?.settings ?? []), ...(notTaken ? ['collabBaseline'] : [])]) {
    if (Object.hasOwn(was.options, key)) base.options[key] = was.options[key]
    else delete base.options[key]
  }
  return base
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
  const added = patch.added.filter(note => !ids.has(noteIdOf(note)))
  return { ...patch, changed, added, removed: patch.removed.filter(id => !ids.has(id)), order: patch.order && !onlyPlaces(patch, added) ? patch.order.filter(id => !ids.has(id)) : null, ...(back && { back }) }
}

const SAFE_KEY = key => typeof key === 'string' && key.length > 0 && key.length <= 200 && !key.includes('.') &&
  !key.startsWith('$') && !key.includes('\0') && !['__proto__', 'constructor', 'prototype'].includes(key)
const SAFE_PATH = path => typeof path === 'string' &&
  (path.startsWith('options.') ? SAFE_KEY(path.slice('options.'.length)) : SAFE_KEY(path))
const isNote = note => note && typeof note === 'object' && !Array.isArray(note) && noteIdOf(note) !== null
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
// (own-words.mjs onlyWhere)
const isWhere = list => Array.isArray(list) && list.length <= WHERE_MOST && list.every(one => isPlain(one) && (one.id === null || (typeof one.id === 'string' && one.id.length > 0 && one.id.length <= 200)) &&
  (one.path === '*' ? one.id !== null : one.id === null ? SAFE_KEY(one.path) : SAFE_PATH(one.path)) && (one.unnamed === undefined || one.unnamed === true) && (one.own === undefined || one.own === true) && (one.again === undefined || one.again === true) && (one.waited === undefined || typeof one.waited === 'boolean') && (one.since === undefined || (Number.isSafeInteger(one.since) && one.since >= 0)) &&
  (one.had === undefined || (Array.isArray(one.had) && one.had.length <= HAD_MOST && one.had.every(number => Number.isSafeInteger(number) && number >= 0))) &&
  Array.isArray(one.was) && one.was.length <= WHERE_VALUES && one.was.every(value => typeof value === 'string' && value.length <= WHERE_LONG))
const isBack = list => Array.isArray(list) && list.length <= PATCH_LIMITS.notes && list.every(one => isPlain(one) && isNote(one.note) &&
  (one.after === null || (typeof one.after === 'string' && one.after.length <= 200)) && Array.isArray(one.lines) &&
  one.lines.length <= PATCH_LIMITS.notes && one.lines.every(held => isPlain(held) && typeof held.on === 'string' && isPlain(held.line)))
const ids = list => Array.isArray(list) && list.every(id => typeof id === 'string' && id.length > 0 && id.length <= 200)

/** Whether a patch from a browser has the shape savePatch makes, within its limits. */
export function validSavePatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch) || patch.v !== PATCH_VERSION) return false
  const { changed, added, removed, order, options, marker, back, over, where, lines, theirs } = patch
  if (theirs !== undefined && theirs !== true) return false
  if (where !== undefined && !isWhere(where)) return false
  if (lines !== undefined && !(Array.isArray(lines) && lines.length <= PATCH_LIMITS.notes && lines.every(one => isPlain(one) && typeof one.id === 'string' && ids(one.put) && ids(one.gone)))) return false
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

/** Whether a patch holds only what the page saw a teammate change, each thing with what was there before (own-words.mjs passedOn). */
export function isPassedOn(patch) {
  if (patch?.theirs !== true || patch.removed.length || patch.order || Object.keys(patch.options).length || patch.back || patch.over || patch.lines) return false
  const says = new Set((patch.where ?? []).filter(one => !one.own).map(({ id, path }) => `${id} ${path}`))
  return patch.changed.every(({ id, paths }) => paths.every(path => says.has(`${id} ${path}`))) && patch.added.every(note => says.has(`${noteIdOf(note)} *`))
}

/**
 * The save base of a page while saves of it (`sent`, their patches, oldest first) have no answer yet: the server may hold what
 * they say already, or never get it. Where the page went back to what the base has, an undo for one, the base with what they
 * say in its place, so that the next save says that too. Everywhere else the base as it is: that save says it once more.
 */
export function overSent(base, exported, sent) {
  if (!base || !sent.length) return base
  const next = { ...base, notes: new Map(base.notes), order: [...base.order], options: { ...base.options } }
  const page = saveBaseOf(exported)
  const lay = (held, now, said, path) => {
    if (held[path] !== now[path] || said === held[path]) return
    if (said === undefined) delete held[path]; else held[path] = said // eslint-disable-line no-param-reassign
  }
  for (const patch of sent) {
    for (const { id, paths, note } of patch.changed) {
      const now = page.notes.get(id)
      if (!now || !next.notes.has(id)) continue
      const held = { ...next.notes.get(id) }
      const said = propertiesOf(note)
      for (const path of paths) lay(held, now, said[path], path)
      next.notes.set(id, held)
    }
    for (const note of patch.added) {
      const id = noteIdOf(note)
      if (page.notes.has(id) || next.notes.has(id)) continue
      next.notes.set(id, propertiesOf(note))
      next.order.push(id)
    }
    for (const id of patch.removed) if (page.notes.has(id)) { next.notes.delete(id); next.order = next.order.filter(one => one !== id) }
    for (const [key, value] of Object.entries(patch.options)) if (key !== 'collabBaseline') lay(next.options, page.options, value === null ? undefined : text(value), key)
    if (patch.order) next.order = [...patch.order.filter(id => next.notes.has(id)), ...next.order.filter(id => !patch.order.includes(id))]
  }
  return next
}
const nameOf = (id, path) => JSON.stringify([id, path])
// What each of those saves says, of a note's field or a setting: its name -> [value, ...], as text
function sentSays(sent) {
  const said = new Map()
  const say = (id, path, value) => said.set(nameOf(id, path), [...said.get(nameOf(id, path)) ?? [], value ?? 'null'])
  for (const one of sent) {
    for (const { id, paths, note } of one.changed) { const holds = propertiesOf(note); for (const path of paths) say(id, path, holds[path]) }
    for (const [key, value] of Object.entries(one.options)) say(null, key, text(value))
  }
  return said
}
/**
 * What others changed (`where`, own-words.mjs onlyWhere), over what this page's saves on their way say of the same as well: they are stored
 * before this one, and the page has gone on from them to what it shows.
 */
export function overOwn(where, sent) {
  if (!where.length || !sent.length) return where
  const said = sentSays(sent)
  return where.map((one) => {
    const values = one.path === '*' ? null : said.get(nameOf(one.id, one.path))
    const was = values && [...new Set([...one.was, ...values.map(shortOf)])]
    return was ? { ...one, was: [...was.slice(0, 1), ...was.slice(1).slice(1 - WHERE_VALUES)] } : one
  })
}
/**
 * ...and what such a save goes over: where the page went back to what `base` has, each value those saves say, and the base's own.
 * Anything else there came from someone after them, and stays (replaced-values.mjs whereStands). A redo, or any value those
 * saves said before, the same: what this person saw of others there before is in `base` (own-words.mjs leftToThem). `where`:
 * what others' changes go over already. Lines are not among it: they go one by one (linesOneByOne).
 * What the last of those saves says already, and as this person's writing, is no going back but the same sent once more (a page that
 * closes): `again`. Words then go over those their writer had read as well (replaced-values.mjs): they are in no save of this page.
 */
export function ownWhere(patch, base, sent, where = []) {
  if (!base || !sent.length) return []
  const name = nameOf
  const said = sentSays(sent)
  const has = new Set(where.map(({ id, path }) => name(id, path)))
  const own = []
  const again = (id, path, now) => {
    const last = id !== null && said.get(name(id, path)).at(-1) === now && sent.findLast((one) => one.changed.some((note) => note.id === id && note.paths.includes(path)))
    return Boolean(last) && !last.where?.some((one) => one.id === id && one.path === path)
  }
  const over = (id, path, now, before) => {
    const values = said.get(name(id, path))
    if (!values || (now !== before && !values.includes(now)) || path === 'relationships' || has.has(name(id, path))) return
    own.push({ id, path, was: [...new Set([before, ...values.slice(1 - WHERE_VALUES)].map(shortOf))], own: true, ...(again(id, path, now) && { again: true }) })
  }
  for (const { id, paths, note } of patch.changed) {
    const now = propertiesOf(note)
    for (const path of paths) over(id, path, now[path] ?? 'null', base.notes.get(id)?.[path] ?? 'null')
  }
  for (const [key, value] of Object.entries(patch.options)) if (key !== 'collabBaseline') over(null, key, text(value), base.options[key] ?? 'null')
  return own.slice(0, WHERE_MOST - where.length)
}
