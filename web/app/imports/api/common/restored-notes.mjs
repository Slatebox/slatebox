// An earlier version put back on the server (server/slate-versions/core.mjs). Its record (a run, as an agent's edit is:
// slate-operation-runs.mjs) tells open pages to read the slate again, and names what the version changed. A page that did not
// have it yet writes nothing over that: its save says which restore its slate stands on (restoreOf), never what it compared.
//
// MIT, runs without Meteor (scripts/restore-told.test.mjs).
import { RESTORE } from './slate-operation-runs.mjs'
import { newer, stampsOf } from './last-said.mjs'
import { applySavePatch, readPath, saveBaseOf, savePatch } from './slate-save-patch.mjs'
import { onlyPlaces, touchedBy } from './save-diff.mjs'

export { onlyNotTaken, settledBase } from './save-diff.mjs'

const idOf = (note) => note?.options?.id
const text = (value) => JSON.stringify(value ?? null)

/** What everyone who has the slate open is sent. It names no note: a reader is told nothing of what they are not shown. */
export const RESTORE_PLAN = Object.freeze({ message: 'An earlier version was restored.', operations: [{ kind: RESTORE }] })
/** ...where only notes that had been removed came back, and the rest is as it was. */
export const NOTES_BACK_PLAN = Object.freeze({ message: 'Notes that were removed are back.', operations: [{ kind: RESTORE, notesBack: true }] })

/** What a restore changed, by name: { all: its number, seen: how far the room had gone in what was stored, notes: set or brought back, removed, settings }. */
export function whatRestored({ all, seen, before, after }) {
  const was = new Map((before?.nodes ?? []).map((note) => [idOf(note), text(note)]))
  const now = new Set((after.nodes ?? []).map(idOf))
  const settings = Object.keys(after.options ?? {}).filter((key) => text(before?.options?.[key]) !== text(after.options[key]))
  return {
    all,
    ...(Number.isFinite(seen) && { seen }),
    notes: (after.nodes ?? []).filter((note) => was.get(idOf(note)) !== text(note)).map(idOf),
    removed: [...was.keys()].filter((id) => typeof id === 'string' && !now.has(id)),
    settings,
  }
}

/**
 * Several restores as one: { complete, notes, removed, settings, last? }. `complete`: false when one of them has no record any
 * more: then nothing stored counts as untouched. `last`: { notes, settings }, by name which of them changed it last ({ all, seen }):
 * what somebody did between two of them stays where the later one changed nothing. `notesBack`: all of them only brought notes back.
 */
export function restoredTogether(list, complete = true) {
  const all = (name) => [...new Set(list.flatMap((one) => one[name] ?? []))]
  const last = { notes: {}, settings: {} }
  for (const { all: number, seen, notes = [], removed = [], settings = [] } of [...list].sort((one, other) => one.all - other.all)) {
    const mark = { all: number, seen }
    for (const id of [...notes, ...removed]) last.notes[id] = mark
    for (const key of settings) last.settings[key] = mark
  }
  return { complete, notes: all('notes'), removed: all('removed'), settings: all('settings'), ...(list.length > 1 && { last }), ...(complete && list.length > 0 && list.every((one) => one.notesBack) && { notesBack: true }) }
}

/**
 * A save patch (slate-save-patch.mjs) without what it says of the notes and settings a restore changed (`what`: restoredTogether):
 * { patch, notTaken: { notes, settings? } | null }. A note the page made itself is no older than any version, and stays in it.
 */
export function withoutRestored(patch, what) {
  const held = touchedBy(what)
  const named = touchedBy({ ...what, complete: true })
  const left = new Set()
  const keep = (list, id, not = held) => list.filter((one) => { const no = not(id(one)); if (no) left.add(id(one)); return !no })
  const changed = keep(patch.changed, (one) => one.id)
  const removed = keep(patch.removed, (id) => id)
  const back = patch.back && keep(patch.back, (one) => idOf(one.note))
  const added = keep(patch.added, idOf, named)
  const stays = (key) => key === 'collabBaseline' || (what.complete && !what.settings.includes(key))
  const unset = Object.keys(patch.options).filter((key) => !stays(key))
  return {
    patch: { ...patch, changed, removed, added, options: Object.fromEntries(Object.entries(patch.options).filter(([key]) => stays(key))), ...(back && { back }) },
    notTaken: left.size || unset.length ? { notes: [...left], ...(unset.length && { settings: unset }) } : null,
  }
}

/** Of `notTaken`, what the stored slate really has otherwise than `patch` says: a save of the page's that nobody waited for (as it closed) may have stored it. null: nothing. */
export function stillOther(notTaken, patch, stored) {
  if (!notTaken) return null
  const [now, changed, added] = [stored?.nodes ?? [], patch.changed, patch.added].map((list) => new Map(list.map((one) => [one.id ?? idOf(one), one])))
  const same = (id) => {
    const note = now.get(id)
    if (changed.has(id)) return Boolean(note) && changed.get(id).paths.every((path) => text(readPath(note, path)) === text(readPath(changed.get(id).note, path)))
    if (added.has(id)) return Boolean(note) && text(note) === text(added.get(id))
    return patch.removed.includes(id) && !note
  }
  const notes = notTaken.notes.filter((id) => !same(id))
  const settings = (notTaken.settings ?? []).filter((key) => text(stored?.options?.[key]) !== text(patch.options[key]))
  return notes.length || settings.length ? { notes, ...(settings.length && { settings }) } : null
}

/** Of what others changed on the page (`kept`: own-words.mjs heardSince), what a restore (`what`) has not replaced: that is the version's now. */
export function notRestored({ drawn, options, order }, what) {
  const held = touchedBy(what)
  const settings = new Set(what.settings)
  return { drawn: new Map([...drawn].filter(([id]) => !held(id))), options: new Map([...options].filter(([key]) => what.complete && !settings.has(key))), order }
}

/** The page's slate (`now`) with what a restore changed (`what`: restoredTogether; null: all there is) as it is stored now. What the page has of other notes stays. */
export function withRestored(now, stored, what) {
  const held = what ? touchedBy(what) : () => true
  const removed = new Set(what?.removed)
  const page = new Map(now.nodes.map((note) => [idOf(note), note]))
  const nodes = []
  for (const note of stored.nodes ?? []) {
    const id = idOf(note)
    if (held(id)) nodes.push(note)
    else if (page.has(id)) nodes.push(page.get(id))
    page.delete(id)
  }
  const options = { ...now.options }
  for (const key of what?.complete ? what.settings : Object.keys(stored.options ?? {})) {
    if (stored.options?.[key] === undefined || stored.options[key] === null) delete options[key]
    else options[key] = stored.options[key]
  }
  // (which version the page now stands on: its saves and its room go by this)
  options.collabBaseline = stored.options?.collabBaseline
  return { ...now, options, nodes: [...nodes, ...[...page.values()].filter((note) => what && !removed.has(idOf(note)))] }
}

/** Of a patch, what it says of the notes and settings a restore changed: what its person had there. null: nothing. */
export function onlyRestored(patch, what) {
  const { notTaken } = withoutRestored(patch, what)
  if (!notTaken) return null
  const notes = new Set(notTaken.notes)
  return {
    ...patch,
    changed: patch.changed.filter(({ id }) => notes.has(id)),
    added: patch.added.filter((note) => notes.has(idOf(note))),
    removed: patch.removed.filter((id) => notes.has(id)),
    ...(patch.back && { back: patch.back.filter(({ note }) => notes.has(idOf(note))) }),
    order: null,
    options: Object.fromEntries((notTaken.settings ?? []).map((key) => [key, patch.options[key]])),
  }
}

// A patch with only what is this person's: what no save had taken of it (`unsaved`, a patch or null), or what `own` says
// (heard-changes.mjs theirOwn). What isn't surely theirs is left out; null: nothing.
function onlyOwn(patch, { unsaved = null, own = null }) {
  const paths = new Map((unsaved?.changed ?? []).map((one) => [one.id, new Set(one.paths)]))
  const came = new Set([...(unsaved?.added ?? []), ...(unsaved?.back ?? []).map(({ note }) => note)].map(idOf))
  const gone = new Set(unsaved?.removed)
  const mine = {
    ...patch,
    order: null,
    changed: patch.changed.map((one) => ({ ...one, paths: one.paths.filter((path) => paths.get(one.id)?.has(path) || own?.note(one.id, path)) })).filter((one) => one.paths.length),
    added: patch.added.filter((note) => came.has(idOf(note)) || paths.has(idOf(note)) || own?.any(idOf(note))),
    removed: patch.removed.filter((id) => gone.has(id) || own?.note(id)),
    options: Object.fromEntries(Object.entries(patch.options).filter(([key]) => key !== 'collabBaseline' && (Object.hasOwn(unsaved?.options ?? {}, key) || own?.setting(key)))),
  }
  return mine.changed.length || mine.added.length || mine.removed.length || Object.keys(mine.options).length ? mine : null
}

/**
 * What of its person's a restore replaced on a page, saved or not, as a patch that puts it back; null: nothing. `before`: the
 * page's slate until then, `after`: with the version drawn, `what`: restoredTogether; `unsaved`, `own`: whose it was (onlyOwn).
 */
export function replacedOf({ before, after, what, unsaved = null, own = null }) {
  const patch = savePatch(saveBaseOf(after), before)
  const all = patch && onlyRestored(patch, what)
  return all && onlyOwn(all, { unsaved, own })
}

/**
 * A teammate's page that has the version tells the room its whole slate (`told`), with when each thing in it was last changed
 * (`theirs`, last-said.mjs). A page that has the version too (`now`, `mine`) takes what is newer there, and nothing else: the
 * rest may be older than what it shows. { slate, or null where nothing changes; more: whether this page holds something newer,
 * which that slate has taken out of the room: 'own' (`own`: its number there), 'others', or null }. The very same change
 * there and here, and yet another value: a whole slate went over it here, and theirs is what it was.
 */
export function newerOnto(now, told, theirs, mine, own) {
  const patch = savePatch(saveBaseOf(now), told)
  if (!patch) return { slate: null, more: null }
  const [said, has] = [stampsOf(theirs), stampsOf(mine)]
  let more = null
  const same = (stamp, here) => Boolean(stamp && here) && String(stamp) === String(here)
  const takes = (stamp, here) => { if (newer(stamp, here) || same(stamp, here)) return true; if (newer(here, stamp)) more = here[1] === own ? 'own' : more ?? 'others'; return false }
  const changed = patch.changed.map((one) => ({ ...one, paths: one.paths.filter((path) => takes(said.note(one.id, path), has.note(one.id, path))) })).filter((one) => one.paths.length)
  const added = patch.added.filter((note) => takes(said.there(idOf(note)), has.there(idOf(note))))
  const removed = patch.removed.filter((id) => takes(said.there(id), has.there(id)))
  const options = Object.fromEntries(Object.entries(patch.options).filter(([key]) => key !== 'collabBaseline' && takes(said.setting(key), has.setting(key))))
  const order = (theirs?.order && !onlyPlaces(patch, added) && patch.order) || null
  if (!order && !changed.length && !added.length && !removed.length && !Object.keys(options).length) return { slate: null, more }
  const all = { ...now.options, ...options }
  for (const [key, value] of Object.entries(options)) if (value === null) delete all[key]
  return { slate: { ...now, options: all, nodes: applySavePatch(now.nodes, { ...patch, order, back: [], changed, added, removed, options }) }, more }
}
/**
 * A teammate's whole slate crossed what this page's person (`own`) changed after `since`: that page doesn't know of it (`theirs`,
 * what it says), and the room has only the later of the two. The time of the last such change, or 0. The two may have the same
 * value, for an undo goes back to one, so this is not seen by what they show (newerOnto): the other page may show another by now.
 */
export function crossedBy(theirs, mine, own, since) {
  const said = stampsOf(theirs)
  let last = 0
  const look = (map, of) => { for (const [key, stamp] of Object.entries(map ?? {})) if (stamp[1] === own && stamp[0] > Math.max(since, last) && newer(stamp, of(key))) [last] = stamp }
  look(mine?.settings, said.setting)
  for (const [id, map] of Object.entries(mine?.notes ?? {})) look(map, (path) => said.note(id, path))
  return last
}
/** The slate with what was not kept put back on it, for its person's own step (replaceSlate.mjs). */
export const withMine = (now, patch) => ({ ...now, options: { ...now.options, ...patch.options }, nodes: applySavePatch(now.nodes, patch) })
