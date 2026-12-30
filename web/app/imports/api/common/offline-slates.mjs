// Slates on this device (docs/offline.md). A person's recently opened slates are kept in the browser,
// so they open with no connection, and the edits made to one while offline are kept beside it until
// the server has them. The browser keeps them in IndexedDB (imports/api/client/offlineDevice.js);
// here is what is kept and when, with the storage passed in.
//
// Two lists, each keyed by the slate's address (the canvas route key):
//   slates:  { key, userId, name, access, slate, at }  the slate as the server last held it for this page
//   pending: { key, of, page, userId, access, slate, saveBase, at, saveId, refused? }  the slate as one page holds it,
//            not yet saved; saveBase is what the server held when the page last knew (slate-save-patch.mjs), so the
//            save sends only this person's changes and never writes back others' older work. `of` is the slate's
//            address. One per page: two tabs each keep their own (the first under the slate's address, another under
//            the address and the page), and each is saved. saveId names this save (slate-save-patch.mjs), so the server
//            takes it once (slate-save-core.mjs) however often it is sent; `covers`, the page's saves before it that were
//            not answered. One the server took stays, marked `sent`, until the page that sent it has seen the live room
//            keep it (stillMine, below), a day at most; it no longer waits. One marked `sent` or `refused` lies under an
//            address no earlier release reads, which would send it again.
// Only the person who kept an entry gets it back, and signing out forgets them all. `names` (own-slate-names.mjs) holds the
// names of these same slates where the next page can read them at once; it never has one that is not kept here.
//
// A copy goes, but never while changes to it wait to be saved (`dropCopies`): when someone else signs in here, when the
// server refuses the slate or it is deleted, and, where a server keeps nothing (`enabled`), at the next visit. There no
// copy is made; one whose changes still wait opens, saves them first and then goes.
//
// Changes that wait go only when the server has them. Only a clear no ends the trying (`refusalOf`: no right to edit, the
// slate is gone), and then they stay here too, marked `refused`, until their person lets them go; any other answer, or none,
// leaves them waiting.
import { isStudentAccount } from './student-account.mjs'
import { applySavePatch, baseCopy, linesOneByOne, newSaveName, onlyNotTaken, propertiesOf, readPath, saveBaseOf, savePatch, writePath } from './save-diff.mjs'
import { hasLoadGuard } from './load-guard.mjs'
import { ownPatch } from './own-patch.mjs'

export const RECENT_LIMIT = 12
/** Why something was not taken: an earlier version of the slate was put back after it was written. */
export const RESTORED = 'an earlier version was restored'
export const ACCESS = Object.freeze(['edit', 'comment', 'read'])

/**
 * Whether a slate of someone else's, where neither the person nor the slate is in a team, is kept here: not for a student,
 * nor for someone who may only view or comment (they have no changes to the slate that could wait).
 */
export const teamlessGuest = ({ user, slateBase, access }) => Boolean(user && slateBase) && !user.orgId && !slateBase.orgId &&
  slateBase.userId !== user._id && (isStudentAccount(user) || access !== 'edit') // eslint-disable-line no-underscore-dangle

/** The slates a page keeps for offline use: a person's own or their team's slates, not embeds or workshops. */
export function keepsOffline({ userId, slateBase, requiresTracking, asEmbed, access, teamless = false }) {
  if (!userId || asEmbed || requiresTracking || teamless) return false
  if (!slateBase || typeof slateBase !== 'object' || !slateBase.options) return false
  // A workshop slate's board lives with its server-side conversation; it opens online only.
  if (slateBase.creative || slateBase.options.isEmbedded) return false
  return ACCESS.includes(access)
}

/** The access a slates.open answer gives ('edit', 'comment', 'read'), or null. */
export function accessOf(level, permissions) {
  if (!level || !permissions) return null
  if (level === permissions.edit?.id) return 'edit'
  if (level === permissions.comment?.id) return 'comment'
  if (level === permissions.read?.id) return 'read'
  return null
}

/** Whether a page holds anything the server does not (a page whose notes cannot be named counts as changed). */
export function changedSince(saveBase, exported) {
  const patch = savePatch(saveBase, exported)
  if (!patch) return true
  return Boolean(patch.changed.length || patch.added.length || patch.removed.length || patch.order || Object.keys(patch.options).length)
}

// The errors that say no to this person or this slate. 'save-denied' is also what a save gets when the slate moved on
// meanwhile, so whoever sent it looks at the slate again before taking it for a no (offlineCanvas.js sendKept).
const NO = new Set([403, 404, '403', '404', 'save-denied', 'access-denied', 'not-authorized', 'forbidden', 'not-found', 'slate-not-found'])
/** The server's clear no to a save, in its words; null for everything else (a fault, a limit, a lost connection, a session that ended). */
export function refusalOf(error) {
  return error && NO.has(error.error) ? String(error.reason || error.error) : null
}

/**
 * How long to wait before try number `tries` + 1 (ms): 2 s doubling to a minute, spread over half to one and a half times
 * that (browsers that failed together do not come back together), and never sooner than the server asked.
 */
export function retryWait(tries, error = null, random = Math.random) {
  const asked = Number(error?.details?.timeToReset)
  return Math.max(Math.min(60000, 2000 * 2 ** Math.min(tries, 10)) * (0.5 + random()), Number.isFinite(asked) ? Math.min(asked, 300000) : 0)
}

// Which slate an entry waits for (entries kept before there was one per page are under the slate's address alone).
const slateOf = entry => entry.of ?? entry.key
/** Whether a waiting entry's own id is one of this slate's, and which slate an id is of. */
export const idIsOf = (id, key) => id === key || String(id).startsWith(`${key}#`)
export const slateOfId = id => String(id).split('#')[0]
const SENT_KEPT_MS = 24 * 60 * 60 * 1000
// Changes nobody came back for go after this long, whoever made them (a shared computer is not kept full of others' work).
export const UNCLAIMED_MS = 30 * 24 * 60 * 60 * 1000
const saveIdOf = entry => entry.saveId ?? `${String(entry.userId).slice(0, 4)}-${entry.at}`
// The entry marked `sent` or `refused`, and what it takes the place of.
const marked = (entry, mark) => {
  const of = slateOf(entry)
  const key = `${of}#${saveIdOf(entry)}`
  return { put: { ...entry, ...mark, of, key, saveId: saveIdOf(entry) }, drop: entry.key === key ? [] : [entry.key] }
}

// What says a note that came back is the one that was deleted: not its place in the list or what the engine fills in.
const CONTENT = ['options.text', 'options.xPos', 'options.yPos', 'options.backgroundColor', 'options.link', 'options.image']
const SHARING = ['id', 'shareId', 'userId', 'orgId', 'isPrivate', 'isUnlisted', 'isPublic', 'allowCollaboration', 'isSharing', 'accessKey', 'url_name']
/**
 * The slate as the server holds it now with one entry's changes on it, as a save of them would store it. Null when its
 * notes cannot be named one by one (savePatch).
 */
export function withWaiting(slate, entry) {
  const patch = savePatch(entry.saveBase, entry.slate)
  if (!patch) return null
  const options = { ...slate.options, ...Object.fromEntries(Object.entries(patch.options).filter(([key]) => !SHARING.includes(key))) }
  return { ...slate, nodes: applySavePatch(slate.nodes, patch), options }
}

/**
 * The base of a page that draws `server` with `entries` on it (withWaiting, one after the other): `drawn` is the page's
 * own base, taken from what it drew, and whatever the entries changed is put back to what the server holds. The page's
 * next save then sends exactly those changes. (`server` may be a base already.)
 */
export function baseBefore(drawn, server, entries) {
  const held = server.notes instanceof Map ? server : saveBaseOf(server)
  const notes = new Map(drawn.notes)
  const options = { ...drawn.options }
  let { order } = drawn
  const takeHeld = id => { if (held.notes.has(id)) notes.set(id, held.notes.get(id)); else notes.delete(id) }
  for (const entry of entries) {
    const patch = savePatch(entry.saveBase, entry.slate)
    for (const { id, paths } of patch.changed) {
      if (!held.notes.has(id) || !notes.has(id)) { takeHeld(id); continue }
      const note = { ...notes.get(id) }
      for (const path of paths) if (Object.hasOwn(held.notes.get(id), path)) note[path] = held.notes.get(id)[path]; else delete note[path]
      notes.set(id, note)
    }
    patch.added.forEach(note => takeHeld(note.options.id))
    patch.removed.forEach(takeHeld)
    if (patch.order) ({ order } = held)
    for (const key of Object.keys(patch.options)) if (Object.hasOwn(held.options, key)) options[key] = held.options[key]; else delete options[key]
  }
  const left = [...new Set([...order, ...notes.keys()])].filter(id => notes.has(id))
  return { notes, order: left, options }
}

/**
 * The same for a page that opened offline: `held`, the base what waited here was made on. The copy on the device has not
 * what the page fills in as it draws a note (its settings by default): measured from the copy alone, a page whose person
 * changed nothing had changed every note. `held` as it is for changes that cannot be named one by one, or when nothing was drawn.
 */
const baseOfDrawn = (drawn, held, entries) => (drawn && entries.every(entry => savePatch(entry.saveBase, entry.slate)) ? baseBefore(drawn, held, entries) : held)

// Whose the changes in what waits are (own-words.mjs), loaded when something waits: this file is in the app's first load. The
// canvas loads it with itself, so a slate opened without a connection has it.
const wordsOf = () => import('./own-words.mjs')

/**
 * Whether this person had these words of this note before changing them in one of `entries`: the server has the change before
 * the room does, so a page that joins meets the old ones there. What the engine asks (onWordsSeen) about a note changed
 * again before the page has its room; stillMine goes by the same value for everything else. Never a yes for someone whose
 * changes are not kept here (a visitor, another team's slate, a class: keepsOffline), nor by another person's changes.
 */
export const hadWords = (entries, userId, id, words) => Boolean(userId) &&
  entries.some(entry => entry.userId === userId && entry.saveBase?.notes?.get?.(id)?.['options.text'] === JSON.stringify(words))

/**
 * Whether the room (its packages) says that a note was deleted: by the deletion itself, or, once someone's undo took the
 * place of all that, in the list the whole slate carries.
 */
export const goneFrom = (packages) => {
  const gone = new Set()
  for (const pkg of packages) {
    // (an empty entry is passed over)
    const { type, data } = pkg ?? {}
    if (type === 'onNodeDeleted') gone.add(data?.id)
    else if (type === 'onSlateReplaced' && Array.isArray(data?.removed)) data.removed.forEach(id => gone.add(id))
  }
  return id => gone.has(id)
}

/**
 * Of the notes a saved run took away (`ids`), those this page (`clientID`) put back into the room (its entries, by key) as it
 * joined, before it had heard of the run: the engine writes them as `kept:<id>`. Not one that someone took away or added there
 * since. And no other page's: one that slept may draw a run long after a later one added the note again.
 */
export const putBackOf = (entries, ids, clientID) => {
  const room = [...entries], gone = goneFrom(room.map(([, pkg]) => pkg))
  const kept = new Set(room.flatMap(([key, pkg]) => (pkg && pkg.clientID === clientID ? [key] : [])))
  const added = new Set(room.flatMap(([key, pkg]) => (pkg?.type === 'onNodeAdded' && !String(key).startsWith('kept:')
    ? [pkg.data?.nodeOptions].flat().map(note => note?.id) : [])))
  return ids.filter(id => kept.has(`kept:${id}`) && !gone(id) && !added.has(id))
}

/**
 * A run this page's person caused (a Keep) reworded notes: { id, was, now }, their words before and after. The server has the
 * new ones; the live room still says the old where someone typed them, and lays them over the slate for whoever opens it next.
 * Those of `reworded` that `room`, a Map-like of its entries, still has exactly as they were (`whole`: the latest whole slate
 * in it, for a note it has no words of since). Other words there are someone's later ones, and stay.
 */
export const stillOld = (room, reworded, whole = null) => {
  let notes = null
  const inWhole = (id) => {
    if (!notes) {
      notes = new Map()
      try { for (const { options } of JSON.parse(whole).nodes) notes.set(options.id, options.text) } catch { /* none to read */ }
    }
    return notes.get(id)
  }
  return reworded.filter(({ id, was }) => {
    const said = room.get(`node-text:${id}`)
    const words = said ? said.data?.text : inWhole(id)
    return typeof words === 'string' && words === was
  })
}

/** The notes these changes took away. */
export const takenBy = entries => entries.flatMap((entry) => {
  const stays = new Set((entry.slate?.nodes ?? []).map(note => note?.options?.id))
  entry.stayed?.forEach(id => stays.add(id)) // (its deletion gave way: own-words.mjs withUndone)
  return [...(entry.saveBase?.notes?.keys?.() ?? [])].filter(id => !stays.has(id))
})

/**
 * What the engine asks as a page joins its room (onStoredNotes): the notes `slateBase` had as the server handed it over, or
 * null once that is a while ago (a computer that slept in between). A copy kept on this device is never the answer: someone
 * may have deleted a note days ago that it still has. (Nor is the page's save base: with changes that waited here, it may be
 * the one they were made on.) `ran` tells it what a run drawn since put into the store, and what it took out: a note an
 * agent added while the page waited for its room is stored too, or the page would let it go, and its next save delete it.
 */
const HANDED_OVER_MS = 120000
export const handedOver = (slateBase, now = Date.now) => {
  const at = now()
  const ids = new Set((slateBase?.nodes ?? []).map(note => note?.options?.id).filter(Boolean))
  const asked = () => { const since = now() - at; return since >= 0 && since <= HANDED_OVER_MS ? [...ids] : null }
  asked.ran = (added, removed) => { added.forEach(id => ids.add(id)); removed.forEach(id => ids.delete(id)) }
  return asked
}

/**
 * The live room is replayed on a page that joins it, over the slate it drew. The room never heard of changes made
 * offline in a page that has closed, so it puts back what it held before them, and the page's next save would store that.
 * `page` is the slate as the page holds it once the room has been replayed: wherever it again has exactly the value from
 * before the person's change, their change goes back. A value that is neither is someone else's later work, and stays.
 * So does one that was gone before the room was joined: `entry.drawn` is the slate as the page drew it from the server, and
 * a change it no longer has was undone by someone since (changes the server took are looked at for up to a day). A note the
 * person added goes too when the room is rebuilt from a whole slate written before it (someone's undo): it goes back as it
 * was drawn, unless the room says someone deleted it (`deleted(id)`).
 * Answers the slate to draw, or null when nothing was put back.
 */
export function stillMine(page, entries, { deleted = () => false } = {}) {
  let notes = page.nodes
  const options = { ...page.options }
  let undone = false
  for (const entry of entries) {
    const all = savePatch(entry.saveBase, entry.slate)
    if (!all) continue
    // (what the page had only heard is not this person's to put back)
    const patch = entry.heard ? ownPatch(all, entry.heard) : all
    const before = entry.saveBase.notes
    const drew = entry.drawn && new Map((entry.drawn.nodes ?? []).map(note => [note?.options?.id, note]))
    const drewAs = new Map()
    const drewMine = (id, path, value) => {
      if (!drew) return true
      if (!drewAs.has(id)) drewAs.set(id, drew.has(id) ? propertiesOf(drew.get(id)) : null)
      return Boolean(drewAs.get(id)) && drewAs.get(id)[path] === value
    }
    notes = notes.map((note) => {
      const change = patch.changed.find(one => one.id === note?.options?.id)
      if (!change) return note
      const is = propertiesOf(note)
      const mine = propertiesOf(change.note)
      const back = change.paths.filter(path => is[path] !== mine[path] && is[path] === before.get(change.id)[path] && drewMine(change.id, path, mine[path]))
      if (!back.length) return note
      undone = true
      const next = { ...note }
      for (const path of back) writePath(next, path, readPath(change.note, path))
      return next
    })
    const again = new Set(notes.filter((note) => {
      const id = note?.options?.id
      if (!patch.removed.includes(id) || drew?.has(id)) return false
      const is = propertiesOf(note)
      const was = before.get(id)
      return CONTENT.every(path => is[path] === was[path])
    }).map(note => note.options.id))
    if (again.size) { undone = true; notes = notes.filter(note => !again.has(note?.options?.id)) }
    if (drew) {
      const here = new Set(notes.map(note => note?.options?.id))
      const lost = patch.added.map(note => note.options.id).filter(id => drew.has(id) && !here.has(id) && !deleted(id))
      if (lost.length) { undone = true; notes = [...notes, ...lost.map(id => drew.get(id))] }
    }
    if (patch.order) {
      const known = new Set(patch.order)
      const is = notes.map(note => note?.options?.id).filter(id => known.has(id))
      const was = entry.saveBase.order.filter(id => is.includes(id))
      const mine = patch.order.filter(id => is.includes(id))
      const same = (a, b) => a.length === b.length && a.every((id, i) => id === b[i])
      const drewOrder = !drew || same([...drew.keys()].filter(id => mine.includes(id)), mine.filter(id => drew.has(id)))
      if (drewOrder && !same(is, mine) && same(is.filter(id => was.includes(id)), was)) {
        undone = true
        // (one that only says where the notes it adds lie moves those alone: a teammate's note is not lifted over them)
        const placed = patch.placed ? new Set(patch.added.map(note => note.options.id)) : null
        const own = note => Boolean(placed?.has(note?.options?.id))
        notes = applySavePatch(notes.filter(note => !own(note)), { changed: [], added: notes.filter(own), removed: [], order: patch.order, ...(placed && { placed: true }) })
      }
    }
    for (const [key, value] of Object.entries(patch.options)) {
      const is = JSON.stringify(options[key] ?? null)
      if (SHARING.includes(key) || is === JSON.stringify(value ?? null) || is !== (entry.saveBase.options[key] ?? 'null') ||
        (entry.drawn && JSON.stringify(entry.drawn.options?.[key] ?? null) !== JSON.stringify(value ?? null))) continue
      undone = true
      options[key] = value
    }
  }
  return undone ? { ...page, nodes: notes, options } : null
}

/**
 * What an entry changes, note by note: as its save names it (savePatch), and also when a save cannot (more than
 * PATCH_LIMITS.notes at once): `unnamed` then. One that holds only some of the slate's notes (`partial`) says nothing of the
 * others: they were not deleted.
 */
export function changesOf({ slate, saveBase, partial = false }) {
  const patch = partial || !saveBase ? null : savePatch(saveBase, slate)
  if (patch || !saveBase) return patch
  const changed = []
  const added = []
  const here = new Set()
  for (const note of slate.nodes ?? []) {
    const id = note?.options?.id
    if (typeof id !== 'string' || !id) continue
    here.add(id)
    const before = saveBase.notes.get(id)
    if (!before) { added.push(note); continue }
    const is = propertiesOf(note)
    const paths = [...new Set([...Object.keys(before), ...Object.keys(is)])].filter(path => before[path] !== is[path])
    if (paths.length) changed.push({ id, paths, note })
  }
  const options = partial ? {} : savePatch({ ...saveBase, notes: new Map(), order: [] }, { options: slate.options, nodes: [] }).options
  return { unnamed: true, changed, added, removed: partial ? [] : saveBase.order.filter(id => !here.has(id)), order: null, options }
}

// Whether an entry holds only some of the slate's notes: a page of 2.70.16 or before kept such ones as its person's session or right
// to edit ended. Those it kept whole have `edits`, and a newer page's say `whole`; of the others it is one whose notes cannot be
// named one by one and leave out some the server had, or one that leaves out the note such a page kept a card's words in
// ("<card>-words"): it did so when it was to keep them again.
function isPart(entry) {
  if (entry.whole || entry.edits) return false
  const patch = savePatch(entry.saveBase, entry.slate)
  if (patch) return patch.removed.some(id => id.endsWith('-words'))
  const here = new Set((entry.slate?.nodes ?? []).map(note => note?.options?.id))
  return Boolean(entry.saveBase?.order?.some(id => !here.has(id)))
}
// (some of a slate's notes are never saved as the slate, nor drawn as it: they are only offered, like changes the server refused)
const asKept = entry => (!entry.sent && isPart(entry) ? { ...entry, partial: true, refused: entry.refused ?? { reason: 'part', at: entry.at } } : entry)

/** What waits for a slate in words, for a person to keep when it cannot be saved: the notes they wrote, changed and deleted. */
export function waitingAsText(entries) {
  const lines = []
  let named = null
  for (const entry of entries) {
    const patch = changesOf(entry) ?? { changed: [], added: entry.slate.nodes ?? [], removed: [] }
    const words = note => String(note?.options?.text ?? '').trim() || '(a note with no words)'
    const was = id => { try { return String(JSON.parse(entry.saveBase.notes.get(id)?.['options.text'] ?? '""') ?? '').trim() } catch { return '' } }
    const reworded = patch.changed.filter(one => one.paths.includes('options.text'))
    const moved = patch.changed.length - reworded.length
    const part = (title, list) => { if (list.length) lines.push(title, ...list.map(text => `- ${text.replace(/\n/g, '\n  ')}`), '') }
    // (a slate's name once, for what was kept of it at one time)
    const name = `${entry.slate.options?.name || 'Untitled slate'}, ${new Date(entry.at).toISOString().slice(0, 16).replace('T', ' ')} UTC`
    if (name !== named) lines.push(name, '')
    named = name
    part('Notes you added', patch.added.map(words))
    part('Notes you reworded', reworded.map(one => `${words(one.note)}\n(before: ${was(one.id) || 'no words'})`))
    part('Notes you deleted', patch.removed.map(id => was(id) || '(a note with no words)'))
    if (moved) lines.push(`Notes you moved or restyled: ${moved}`, '')
  }
  return lines.join('\n')
}

/** Whether an entry changes the slate's notes or name, not only what a page keeps about itself. */
export function changesContent(entry) {
  const patch = changesOf(entry)
  return !patch || Boolean(patch.changed.length || patch.added.length || patch.removed.length || patch.order || ['name', 'description', 'containerStyle'].some(key => Object.hasOwn(patch.options, key)))
}

/** An in-memory store with the same shape as the browser's (for tests, and a browser with no IndexedDB). */
export function memoryBackend() {
  const stores = { slates: new Map(), pending: new Map() }
  const copy = value => (value === undefined ? undefined : structuredClone(value))
  return {
    get: async (store, key) => copy(stores[store].get(key)),
    put: async (store, value) => { stores[store].set(value.key, copy(value)) },
    delete: async (store, key) => { stores[store].delete(key) },
    all: async store => [...stores[store].values()].map(copy),
    dropCopies: async (test) => {
      const waiting = new Set([...stores.pending.values()].map(slateOf))
      for (const [key, entry] of stores.slates) if (test(entry) && !waiting.has(key)) stores.slates.delete(key)
    },
    changePending: async (key, change) => {
      const entries = [...stores.pending.values()].filter(entry => idIsOf(entry.key, key)).map(copy)
      const { put = null, drop = [] } = change(entries) ?? {}
      drop.forEach(id => stores.pending.delete(id))
      if (put) stores.pending.set(put.key, copy(put))
    },
    dropPending: async (test) => { for (const [key, entry] of stores.pending) if (test(entry)) stores.pending.delete(key) },
    clearAll: async () => { stores.pending.clear(); stores.slates.clear() },
  }
}

const plain = value => JSON.parse(JSON.stringify(value ?? null))

/**
 * @param {{ backend: object, names?: object, enabled?: () => boolean, now?: () => number }} options
 *   backend.dropCopies(test): deletes the kept slates `test(entry)` picks, except those with changes waiting, in one step
 *   backend.changePending(key, change): reads the entries that wait for one slate and writes what `change(entries)`
 *     answers ({ put, drop: [ids] }), in one step, so two tabs never overwrite each other's
 *   backend.dropPending(test): deletes the waiting entries `test(entry)` picks
 *   enabled: whether this server keeps slates on the device (settings.public.offline)
 *   left(userId): whether this person signed out here (left-here.mjs): nothing more of theirs is kept
 */
/** A base's notes, as notes again (each property as the page last knew the server held it). */
function notesOfBase(base) {
  return base.order.map((id) => {
    const note = {}
    for (const [path, value] of Object.entries(base.notes.get(id) ?? {})) {
      try { writePath(note, path, [true, JSON.parse(value)]) } catch { /* (a value the base can't give back) */ }
    }
    return note
  })
}

// The rule for those lines (keep-lines.mjs keepLines) comes with the canvas, which alone opens and sends what waits
// (offlineCanvas.js): every page's first load has this file, and none needs that one.
let keepLines = null
export const linesKeptBy = (rule) => { keepLines = rule }
const hadLines = (base) => [...base.notes.values()].some(note => /"associations":\[[^\]]/.test(note.relationships ?? ''))

/**
 * Changes kept by a page whose engine had no load guard (no `loadGuard` with them) may have lost every line of a slate it
 * could not draw: they go on, sent or drawn, with the lines the page last knew the server held (keep-lines.mjs).
 * Without the rule here they can be neither: this throws, and the changes stay kept as they are.
 */
export function withKeptLines(entry) {
  if (!entry?.slate || !entry.saveBase || hasLoadGuard(entry.loadGuard) || !Array.isArray(entry.slate.nodes) || (!keepLines && !hadLines(entry.saveBase))) return entry
  if (!keepLines) throw new Error('These changes wait for the canvas: their lines are kept there (keep-lines.mjs).')
  const nodes = keepLines(notesOfBase(entry.saveBase), entry.slate.nodes, entry.loadGuard)
  return nodes ? { ...entry, slate: { ...entry.slate, nodes } } : entry
}

export function offlineSlates({ backend, names = null, enabled = () => true, left = () => false, now = () => Date.now() }) {
  const mine = (entry, userId) => (entry && userId && entry.userId === userId ? entry : null)
  const pageOf = entry => entry.page ?? ''
  const read = async (key, pick = () => true) => {
    let found = []
    await backend.changePending(key, (entries) => { found = entries.filter(pick); return null })
    return found.sort((a, b) => a.at - b.at)
  }
  // What waits counts only when it was kept after the last save its own page made and the server took (a copy kept just
  // as the connection came back must not send older values again later).
  const waiting = async (key, userId, { refused = false, sent = false } = {}) => {
    const kept = mine(await backend.get('slates', key), userId)
    let entries = []
    await backend.changePending(key, (all) => {
      const own = all.filter(entry => mine(entry, userId)).map(asKept)
      const late = own.filter(entry => (entry.sent ? now() - entry.sent > SENT_KEPT_MS
        : !entry.refused && kept?.savedAt && entry.at <= kept.savedAt && pageOf(entry) === (kept.savedPage ?? '')))
      entries = own.filter(entry => !late.includes(entry) && (refused || !entry.refused) && (sent || !entry.sent)).sort((a, b) => a.at - b.at).map(withKeptLines)
      return { drop: late.map(entry => entry.key) }
    })
    return { kept, entries }
  }

  async function forgetPerson(userId) {
    if (!userId) return
    await backend.dropPending(entry => entry.userId === userId)
    // (their copy goes even when someone else's changes to that slate wait: a copy opens only for its own person)
    for (const entry of (await backend.all('slates')).filter(one => one.userId === userId)) { // eslint-disable-line no-restricted-syntax
      names?.drop(entry.key)
      await backend.delete('slates', entry.key) // eslint-disable-line no-await-in-loop
    }
  }
  // Something of this person's was just written. They may have signed out in another tab since the look before it, and the
  // clearing was over first: then it goes again. Answers whether it stays.
  const stays = async (userId) => {
    if (!left(userId)) return true
    await forgetPerson(userId)
    return false
  }

  const dropCopy = (key) => backend.dropCopies(entry => entry.key === key)
  // an entry goes or is marked only as it was read: the page may have kept newer changes in its place meanwhile
  const asRead = (entry, then) => backend.changePending(slateOf(entry), all => (all.some(one => one.key === entry.key && saveIdOf(one) === saveIdOf(entry)) ? then : null))

  async function trim() {
    const pending = new Set((await backend.all('pending')).map(slateOf))
    const slates = (await backend.all('slates')).sort((a, b) => b.at - a.at)
    await Promise.all(slates.slice(RECENT_LIMIT).filter(entry => !pending.has(entry.key)).map((entry) => { names?.drop(entry.key); return backend.delete('slates', entry.key) }))
  }

  // The base a page is measured from when it draws a later tab's changes too: what they changed, as the server held it.
  function withBase(base, entry, patch) {
    for (const id of [...patch.changed.map(one => one.id), ...patch.removed]) {
      if (base.notes.has(id) || !entry.saveBase.notes.has(id)) continue
      base.notes.set(id, entry.saveBase.notes.get(id))
      base.order.push(id)
    }
    for (const key of Object.keys(patch.options)) if (!Object.hasOwn(base.options, key) && Object.hasOwn(entry.saveBase.options, key)) base.options[key] = entry.saveBase.options[key]
  }

  return {
    /** Keep a slate as the server holds it (after it loads). `named`: its name too, for the next page's first paint. */
    async remember({ key, userId, slate, access, named = false }) {
      if (!key || !userId || !slate || !ACCESS.includes(access) || left(userId)) return false
      if (!enabled()) { await dropCopy(key); return false }
      const before = mine(await backend.get('slates', key), userId)
      // another person's changes to this slate still wait here: their copy stays beside them
      if (!before && (await read(key, entry => !mine(entry, userId) && !entry.sent)).length) return false
      const kept = plain(slate)
      await backend.put('slates', { key, userId, access, name: kept.options?.name || 'Untitled slate', slate: kept, at: now(),
        ...(before?.savedAt && { savedAt: before.savedAt, savedPage: before.savedPage ?? '' }) })
      if (named) names?.put({ key, userId, options: kept.options })
      await trim()
      return stays(userId)
    },
    /** The slates kept for this person, the most recently opened first. */
    async recent(userId) {
      const pending = new Map()
      for (const entry of await backend.all('pending')) if (mine(entry, userId) && !entry.sent) pending.set(slateOf(entry), entry)
      const kept = (await backend.all('slates')).filter(entry => mine(entry, userId) && (enabled() || pending.has(entry.key)))
      const has = new Set(kept.map(entry => entry.key))
      const alone = [...pending].filter(([key]) => !has.has(key))
        .map(([key, entry]) => ({ key, name: entry.slate.options?.name || 'Untitled slate', access: entry.access ?? 'edit', at: entry.at }))
      return [...kept, ...alone].sort((a, b) => b.at - a.at).map(({ key, name, access, at }) => ({ key, name, access, at, unsent: pending.has(key) }))
    },
    /**
     * What opens a slate offline: the slate with what waits for it, else as the server last held it, with the base its
     * next save is measured from: `saveBase`, or `base(drawn)` once the page has drawn it, from the page's own base. `takes`
     * names what waited: the page has it now (keepPending, saved). Null when this person has none.
     */
    async open(key, userId) {
      const { kept, entries } = await waiting(key, userId)
      const { ownOf } = entries.length ? await wordsOf() : {}
      const [first, ...later] = entries.map(entry => ownOf(entry))
      const on = first ? [first] : []
      if (!first && (!kept || !enabled())) return null
      const base = kept?.slate ?? first.slate
      const opened = {
        access: kept?.access ?? first.access ?? 'edit',
        slateBase: first ? { ...base, ...first.slate, options: { ...base.options, ...first.slate.options } } : base,
        saveBase: first ? baseCopy(first.saveBase) : saveBaseOf(base),
        unsent: Boolean(first),
        takes: first ? [saveIdOf(first)] : [],
        base: drawn => baseOfDrawn(drawn, opened.saveBase, on),
      }
      for (const entry of later) {
        const patch = savePatch(entry.saveBase, entry.slate)
        const next = patch && withWaiting(opened.slateBase, entry)
        // (one whose notes cannot be named stays as it is, and is sent whole when the slate opens online)
        if (!next) continue
        withBase(opened.saveBase, entry, patch)
        opened.slateBase = next
        opened.takes.push(saveIdOf(entry))
        on.push(entry)
      }
      return opened
    },
    /**
     * Keep what the page holds now, until the server has it. `page` names the page (a tab keeps its own), `takes` what
     * it opened with (open, above), which this replaces. `access`: what the page may do there, for a slate with no kept copy.
     * `saveId` and `covers`: the names the page's own saves of the same go by (saveSlateLite.js). `edits`: who changed what
     * on it (own-words.mjs), for when it is offered to its person rather than saved. `unchecked`: what its live room had drawn
     * may be out of date still (room-check.mjs), so the server looks as it is saved. `fields`: the page's list of fields
     * (PAGE_FIELDS), and `roomTime`, the room's changes it had: both are the page's that keeps it, not of the one that sends it.
     */
    async keepPending({ key, userId, slate, saveBase, page = '', takes = [], access = null, saveId = newSaveName(), covers = [], edits = null, heard = null, loadGuard = undefined, unchecked = null, fields = undefined, roomTime = undefined }) {
      if (!key || !userId || !slate || !saveBase || left(userId)) return false
      const at = now()
      const copy = plain(slate)
      // (the page goes on writing in its own while this waits: an agent's note drawn meanwhile, beside the slate from before it)
      const base = baseCopy(saveBase)
      const kept = mine(await backend.get('slates', key), userId)
      if (!kept && !access) return false
      // (a server that keeps nothing: only what already waits here is followed, so that it is not saved as it was before)
      if (!enabled() && !(await read(key, entry => mine(entry, userId) && !entry.sent)).length) return false
      const put = () => backend.changePending(key, (all) => {
        const own = all.find(entry => mine(entry, userId) && pageOf(entry) === page && !entry.refused && !entry.sent)
        const drop = all.filter(entry => entry !== own && !entry.sent && mine(entry, userId) && takes.includes(saveIdOf(entry))).map(entry => entry.key)
        const free = !all.some(entry => entry.key === key && entry !== own && !drop.includes(key))
        const id = own?.key ?? (free ? key : `${key}#${page}`)
        return { put: { key: id, of: key, page, userId, access: kept?.access ?? access, slate: copy, saveBase: base, at, saveId, whole: true, ...(covers.length && { covers }), ...(edits && { edits: structuredClone(edits) }), ...(heard && { heard }), ...(hasLoadGuard(loadGuard) && { loadGuard }), ...(unchecked && { unchecked }), ...(fields && { fields, roomTime }) }, drop: drop.filter(one => one !== id) }
      })
      try { await put() } catch {
        // No room left: the copies that can be loaded again make way for changes that cannot.
        await backend.dropCopies(() => true)
        await put()
      }
      return stays(userId)
    },
    /**
     * What a version put back replaced of this person's: kept until they have it back or let it go (letGo), offered when the slate
     * opens, and never sent by itself (flush). `id` names it; one with that name before goes. `early`: the page had not drawn
     * that version yet, so whatever else it kept as it went holds the same and more.
     */
    async offer({ key, userId, id, page = '', slate, saveBase, access = null, edits = null, early = false }) {
      if (!key || !userId || !slate || !saveBase || left(userId) || !enabled()) return false
      const kept = mine(await backend.get('slates', key), userId)
      if (!kept && !access) return false
      const at = now()
      const put = { key: `${key}#${id}`, of: key, page, userId, access: kept?.access ?? access, slate: plain(slate), saveBase, at, saveId: id, whole: true, ...(edits && { edits: structuredClone(edits) }), ...(early && { early }), refused: { reason: RESTORED, at } }
      await backend.changePending(key, () => ({ put }))
      return stays(userId)
    },
    /** ... they have it back, or closed the offer. */
    async letGo(key, userId, id) {
      await backend.changePending(key, all => ({ drop: all.filter(entry => mine(entry, userId) && entry.refused && saveIdOf(entry) === id).map(entry => entry.key) }))
    },
    /** What waits for this slate, the newest of it. */
    async pending(key, userId) {
      return (await waiting(key, userId)).entries.at(-1) ?? null
    },
    /**
     * The server has this page's slate as it was at `at` (when the save was made): it is the kept copy now, and what this
     * page kept before then, or that this save holds, no longer waits. Another tab's changes still do.
     */
    async saved({ key, userId, slate, at = now(), page = '', takes = [] }) {
      const kept = mine(await backend.get('slates', key), userId)
      const base = slate ? saveBaseOf(slate) : null
      await backend.changePending(key, all => ({
        drop: all.filter(entry => mine(entry, userId) && !entry.refused && ((pageOf(entry) === page && !entry.sent) || takes.includes(saveIdOf(entry))) &&
          (entry.at <= at || (base && !changedSince(base, entry.slate)))).map(entry => entry.key),
      }))
      if (!enabled()) { await dropCopy(key); return false }
      if (!kept || !slate || left(userId)) return false
      const next = plain(slate)
      await backend.put('slates', { ...kept, name: next.options?.name || kept.name, slate: { ...kept.slate, ...next, options: { ...kept.slate.options, ...next.options } }, at: Math.max(kept.at, at),
        ...(at >= (kept.savedAt ?? 0) && { savedAt: at, savedPage: page }) })
      names?.update({ key, userId, options: { ...kept.slate.options, ...next.options } })
      return stays(userId)
    },
    /**
     * Send what waits for this slate, before the page loads it from the server: each save carries only this person's
     * changes since the server last held it (a patch), so others' work made meanwhile stays.
     * `send(args)` saves (slates.update); `extra` joins its arguments (the slate's revision as the server
     * holds it now, read just before). A clear no (refusalOf) is not tried again by itself: the changes stay here, marked,
     * and `onRefused(entry)` is told, also of one that holds only some of the notes (isPart): that is never sent. Anything else
     * rejects, and what waits goes on waiting. What others left on the page is theirs and goes along only where their own save never arrived
     * (onlyWhere), and one with nothing else in it goes. `stored`: the slate as the server holds it now: what an older page kept never goes over what was
     * changed there since; that part stays here for its person, as an entry of its own (notOver).
     * One whose changes cannot be named one by one (more than PATCH_LIMITS.notes at once) is sent whole, like the page's own save
     * of that many: what others added meanwhile can go with it.
     * Resolves { sent, refused? }.
     */
    async flush(key, userId, send, extra = {}, { onRefused = null, onPassedOver = null, onWentOver = null, onUndoLeft = null, onStayed = null, stored = null } = {}) {
      const { entries } = await waiting(key, userId, { refused: true })
      const { besidesUndone, knewSaved, leftToThem, notOver, onlyWhere, passedOn, passedOver, storedOf, undoStood, withUndone, wordsLeft } = entries.length ? await wordsOf() : {}
      let sent = false
      let refused = null
      for (const waits of entries) {
        // (what a version replaced is its person's to put back, whole, and never goes by itself)
        if (waits.refused?.reason === RESTORED && !waits.partial) {
          refused = RESTORED
          onRefused?.(waits)
          if (!enabled()) await asRead(waits, { drop: [waits.key] }) // eslint-disable-line no-await-in-loop
          continue
        }
        const { entry: sure, kept } = notOver(waits, stored)
        const entry = leftToThem(sure)
        if (entry.partial) {
          onRefused?.(entry)
          // (with nothing in it to offer it goes)
          if (!enabled() || !changesContent(entry)) await asRead(entry, { drop: [entry.key] }) // eslint-disable-line no-await-in-loop
          continue
        }
        if (kept) {
          const part = { ...kept, of: slateOf(entry), key: `${slateOf(entry)}#${saveIdOf(entry)}-part`, saveId: `${saveIdOf(entry)}-part`, refused: { reason: 'part', at: entry.at } }
          if (enabled() && kept.slate.nodes.length) await asRead(entry, { put: part }) // eslint-disable-line no-await-in-loop
          onRefused?.(part)
        }
        // (with nothing of this person's own in it, what a teammate changed may still go, as theirs: their page may be gone)
        const left = entry !== waits && !changedSince(entry.saveBase, entry.slate) ? passedOn(sure) : null
        if (entry !== waits && !left && !changedSince(entry.saveBase, entry.slate)) { await asRead(entry, { drop: [entry.key] }); continue } // eslint-disable-line no-await-in-loop
        // (what others changed goes along where their own save never arrived: own-words.mjs onlyWhere)
        const along = leftToThem(sure, { along: true }).saveBase
        const own = linesOneByOne(savePatch(along, entry.slate), along)
        const where = own ? onlyWhere(own, sure.edits, { unnamed: true }) : []
        // (and what an undo of theirs took back only where nobody else has saved the same since: withUndone)
        const patch = left?.patch ?? withUndone(where.length ? own : linesOneByOne(savePatch(entry.saveBase, entry.slate), entry.saveBase), sure.edits, where)
        const knew = patch ? knewSaved(patch, entry.saveBase) : []
        let answer = null
        try {
          // eslint-disable-next-line no-await-in-loop
          answer = await send({ ...extra, slate: entry.slate, knowsRestores: true, ...(patch && { patch }), ...(knew.length && { knew }), routeKey: key, hasLocalEdit: true, saveId: saveIdOf(entry), ...(entry.covers && { covers: entry.covers }), ...(patch && entry.unchecked && { unchecked: entry.unchecked }), kept: true,
            // (the page that kept it says whether its engine had the load guard, not the page that sends it: keep-lines.mjs)
            ...(hasLoadGuard(entry.loadGuard) && { loadGuard: entry.loadGuard }),
            // (one an older release kept has no list, and goes as an older page's save: the 3D it could not read stays as it is)
            ...(entry.fields && { fields: entry.fields, roomTime: entry.roomTime }) })
        } catch (error) {
          refused = refusalOf(error)
          if (!refused) throw error
          onRefused?.(entry)
          // (a server that keeps nothing: nor what it refused)
          // eslint-disable-next-line no-await-in-loop
          await asRead(entry, enabled() ? marked(entry, { refused: { ...entry.refused, reason: refused, at: now() } }) : { drop: [entry.key] })
          continue
        }
        sent = true
        // (what a teammate changed that may be saved or not: its person is asked, once)
        const over = left && Array.isArray(answer?.stood) ? passedOver(patch, answer.stood, sure.edits) : []
        if (over.length) onPassedOver?.(over)
        if (Array.isArray(answer?.over) && answer.over.length) onWentOver?.(answer.over, answer.overKept)
        // (words of theirs in a note that was deleted meanwhile: kept here for them, and told, once)
        const words = Array.isArray(answer?.stood) ? wordsLeft(besidesUndone(patch), answer.stood) : []
        if (Array.isArray(answer?.stood) && undoStood(patch, answer.stood).length) onUndoLeft?.()
        const stayed = Array.isArray(answer?.stood) ? answer.stood.filter(({ id, path }) => path === '*' && patch?.removed.includes(id)).map(({ id }) => id) : []
        if (stayed.length) onStayed?.()
        if (words.length) {
          const { name } = entry.slate.options ?? {}
          const part = { ...entry, slate: { options: name ? { name } : {}, nodes: words }, partial: true, of: slateOf(entry), key: `${slateOf(entry)}#${saveIdOf(entry)}-left`, saveId: `${saveIdOf(entry)}-left`, refused: { reason: 'part', at: entry.at } }
          if (enabled()) await asRead(entry, { put: part }) // eslint-disable-line no-await-in-loop
          onRefused?.(part)
        }
        // An earlier version was put back since: what it replaced of this stays here for its person, and is
        // theirs to have back; the rest was taken (restored-notes.mjs).
        if (answer?.notTaken) {
          const rest = { ...onlyNotTaken(entry, answer.notTaken), key: `${slateOf(entry)}#${saveIdOf(entry)}`, saveId: saveIdOf(entry), of: slateOf(entry), refused: { ...entry.refused, reason: RESTORED, at: now() } }
          refused = RESTORED
          onRefused?.(rest)
          await asRead(entry, enabled() ? { put: rest, drop: entry.key === rest.key ? [] : [entry.key] } : { drop: [entry.key] }) // eslint-disable-line no-await-in-loop
          continue
        }
        // eslint-disable-next-line no-await-in-loop
        await asRead(entry, enabled() ? marked(entry, { sent: now(), refused: undefined, ...(stayed.length && { stayed }), ...(patch && { stored: storedOf(patch, answer?.stood) }) }) : { drop: [entry.key] })
      }
      if (!enabled() && entries.length) await dropCopy(key)
      return { sent, ...(refused && { refused }) }
    },
    /** This person may not change this slate any more, or it is gone: what waits stays here, marked. Resolves it, oldest first.
     * `downloaded`: they have a copy of it, and are not told again (`ids`: which these were: what a version replaced is offered on its own). */
    async refuse(key, userId, reason, { downloaded = false, ids = [] } = {}) {
      const { entries } = await waiting(key, userId, { refused: true })
      if (!enabled()) { await backend.changePending(key, all => ({ drop: all.filter(entry => mine(entry, userId)).map(entry => entry.key) })); await dropCopy(key); return entries }
      for (const entry of entries) if (!entry.refused || (downloaded && (entry.refused.reason !== RESTORED || ids.includes(saveIdOf(entry))))) await asRead(entry, marked(entry, { refused: { reason, at: now(), ...entry.refused, ...(downloaded && { downloaded }) } })) // eslint-disable-line no-await-in-loop
      return entries
    },
    /** What waits for this slate, oldest first, with what the server took a moment ago (`sent`) and refused (`refused`). */
    async waits(key, userId) {
      return (await waiting(key, userId, { refused: true, sent: true })).entries.map(entry => ({ ...entry, saveId: saveIdOf(entry) }))
    },
    /** The addresses of the slates this person has changes waiting for, refused ones they did not download included. */
    async waitingFor(userId) {
      const all = (await backend.all('pending')).map(asKept).filter(entry => mine(entry, userId) && !entry.sent && !entry.refused?.downloaded && changesContent(entry))
      return [...new Set(all.map(slateOf))]
    },
    /** The server took this save after all (its answer was lost). */
    async taken(entry) {
      await asRead(entry, enabled() ? marked(entry, { sent: now(), refused: undefined }) : { drop: [entry.key] })
      if (!enabled()) await dropCopy(slateOf(entry))
    },
    /** A guest signed in to an account and their slates went with them: so do the changes that wait. */
    async handOver(fromId, toId) {
      if (!fromId || !toId || fromId === toId) return
      const theirs = (await backend.all('pending')).filter(entry => mine(entry, fromId))
      for (const entry of theirs) await asRead(entry, { put: { ...entry, userId: toId } }) // eslint-disable-line no-await-in-loop
      for (const key of new Set(theirs.map(slateOf))) { // eslint-disable-next-line no-await-in-loop
        const kept = mine(await backend.get('slates', key), fromId)
        if (kept) await backend.put('slates', { ...kept, userId: toId }) // eslint-disable-line no-await-in-loop
      }
    },
    /** The server refused this person this slate, or it was deleted: its copy goes, unless their changes to it wait. */
    async forget(key, userId) {
      await backend.dropCopies(entry => entry.key === key && entry.userId === userId)
    },
    /**
     * Who is signed in here (null: nobody, also when the server ended the session): the copies of anyone else go, and all
     * of them on a server that keeps none. One with changes waiting stays, and only its own person can open it.
     * member: whether `userId` is a signed-in member (not a guest); only then do changes nobody came back for in
     * UNCLAIMED_MS go. With nobody here (a session that ended, a page opened signed out) they wait for their person.
     */
    async keepOnlyFor(userId, { member = Boolean(userId) } = {}) {
      // (the person signed in here now has come back for theirs; someone else on this computer, a member, is the sign
      // that it is shared and the 30 days count)
      const sweeps = Boolean(userId) && member
      await backend.dropPending(entry => (entry.sent ? !userId || entry.userId !== userId || now() - entry.sent > SENT_KEPT_MS
        : sweeps && entry.userId !== userId && now() - (entry.at ?? 0) > UNCLAIMED_MS))
      await backend.dropCopies(entry => !enabled() || !userId || entry.userId !== userId)
    },
    /** Whether anything of this person is kept here: changes that wait (sent, refused or not), or a copy. */
    async holds(userId) {
      if (!userId) return false
      return (await backend.all('pending')).some(entry => entry.userId === userId) || (await backend.all('slates')).some(entry => entry.userId === userId)
    },
    /** Everyone something is kept here for (changes that wait, or a copy): their account ids. */
    async people() {
      const ids = new Set()
      ;[...(await backend.all('pending')), ...(await backend.all('slates'))].forEach(entry => { if (typeof entry.userId === 'string' && entry.userId) ids.add(entry.userId) })
      return [...ids]
    },
    /** This person's account is gone (deleted, or being deleted by their school): everything of theirs goes, changes that wait included. */
    forgetPerson,
    /** Signing out, and only that: everything goes, changes that wait included. */
    async forgetAll() {
      names?.clear()
      await backend.clearAll()
    },
  }
}
