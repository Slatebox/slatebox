// What agents suggest, live on the slate. An agent's canvas edit (slates.applyOperations, from
// Claude, ChatGPT or a command line through Slatebox's MCP server, the API or exec, and later an
// invited agent) is not saved: it becomes one suggestion action, a list of items (add a note,
// change a note, remove a note, draw a line, remove a line) that every screen on the slate draws
// in place as ghosts (the engine's createAgentSuggestions). People who may edit the slate keep or
// discard each item right on its ghost, or all of an agent's at once from its chip.
//
// Keeping saves through the same path an edit takes (applyToCanvas: the save core, a run every
// open canvas draws), as engine operations built here from the item, so a kept item lands the
// same on every screen. Each kept item carries the operations that undo it, read from the slate
// as it was just before; undoing an action undoes only its own items, and only what nobody has
// changed since, so one agent's undo never undoes another agent's work or a person's.
//
// An agent a person lets edit directly (agents.control mode "direct", behind
// settings.public.agents.editDirectly) saves at once; its save is still filed as one action here
// (items "applied"), so it is one undo in the agent's activity list.
//
// A suggested photo's file (slates.addPhoto with a personal token) is queued for removal as the
// suggestion is made, due a day after it expires, and again when a person discards it
// (deps.release, upload-removal.mjs): kept, it is a note the slate names and stays; discarded,
// withdrawn or left to expire, nothing names it by then and it goes. Nothing is removed sooner
// than the grace period, and never while any document names it. A direct edit's action (items
// "applied") holds the pictures it added, removed or replaced the same way: its undo names them
// until it expires, so the save's own release would otherwise be checked too soon and dropped.
//
// No Meteor here: the store takes a MongoDB driver collection (server/agents/suggestions-meteor.js).
import { createHash } from 'node:crypto'
import { applyPlanToJSON, notePos, readConnector, readNote } from 'slateboxjs/operations'
import { problem } from '../actions/errors.mjs'
import { NULLABLE_NOTE_KEYS, STEP_KEYS } from '../actions/note-write.mjs'
import { fieldsDiff, isMerged, mergeFields, realSizeSentence, space3dOf, stepFields } from '../common/solid-fields.mjs'
import { withWholeLook } from '../../imports/api/common/design-art/look.mjs'
import { boardGoes } from '../../imports/api/common/board-away.mjs'
import { cleanStepText } from '../../imports/api/common/agent-label.mjs'
import { COLORS_STAY, PLACE_STAYS, WORDS_STAY, wholePlace } from '../../imports/api/common/suggestion-view.mjs'
import { FILL, KEEP_OPS_PER_SAVE, PLACE, addNoteOps, agentsStanding, changedLines, isOnPage, lineOps, lineStepOps, linesById, nodesById, pendingOf, placedBefore, planKeep, removeOps, settledLines, undrawable, unlinkOps, updateOps, withWholeLines, writableNote } from '../../imports/api/common/suggestion-keep.mjs'
import { suggestedForReader } from '../common/slate-for-reader.mjs'
import { EXPIRY_SLACK_MS, uploadKeysIn } from '../common/upload-removal.mjs'
import { pictureMadeSince } from '../infographics/hero.mjs'
import { forgetsOnEnd } from '../connections/why.mjs'

export { KEEP_OPS_PER_SAVE, addNoteOps, lineOps, writableNote }

export const SUGGESTION_LIMITS = Object.freeze({
  itemsPerAction: 120,
  pendingPerSlate: 400, // waiting items on one slate, across agents
  keepDays: 7, // an action (and its undo) is kept this long, then deleted
  activity: 20, // actions per agent in its activity list
  folds: 20, // changes an agent made to its own waiting items that can be taken back one by one, on one action
  foldChars: 500000, // and the most of an action they may fill, as JSON
})
// board: a whole board to delete (suggestBoard): { boardId, title, cards }; away is its row in server/boards-away once it is off.
export const ITEM_KINDS = Object.freeze(['add', 'update', 'remove', 'link', 'unlink', 'board'])

// An agent whose answers carry another service's private text (Slack: a private channel, a direct
// message) suggests to the person who asked only (principal.onlyOwnerSees, set by the host from the
// integration's card): its action is filed with onlyFor (that person's account), every list a screen
// or an agent reads leaves it out for anyone else, and only that person keeps, discards or undoes it.
// Once kept it is an ordinary note everyone on the slate sees: keeping is that person's choice.
// principal.pendingMs shortens how long such an answer is kept (Slack: a day), never past keepDays.
/** Whether this person (account id, or null for a visitor) may see this action. */
export const visibleTo = (action, userId) => !action?.onlyFor || (typeof userId === 'string' && action.onlyFor === userId)
/** The actions this person may see. */
export const shownTo = (actions, userId) => (actions || []).filter((action) => visibleTo(action, userId))

const AS_THEY_ARE = { actions: async (docs) => docs, controls: (controls) => controls }
/** How this person reads a slate's suggestions (store.reader): as they are in its team, else with outside names. */
export const readerOf = async (store, slate, userId) => (await store.reader?.(slate, userId ?? null)) ?? AS_THEY_ARE
/** How long an action is kept, in ms: the principal's shorter life when it names one, else keepDays. */
export const keepMsOf = (principal) => {
  const most = SUGGESTION_LIMITS.keepDays * 86400000
  const asked = Number(principal?.pendingMs)
  return Number.isFinite(asked) && asked > 0 ? Math.min(asked, most) : most
}
export const ITEM_STATES = Object.freeze(['pending', 'kept', 'discarded', 'applied', 'undone', 'refused'])
export const GHOST_PREFIX = 'ghost-'
export const ghostIdOf = (nodeId) => GHOST_PREFIX + nodeId

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const nodeIdOf = (node) => node?.options?.id
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

const linesTouching = (nodes, nodeId) => [...linesById(nodes).values()].filter((line) => line.parentId === nodeId || line.childId === nodeId)

/** Whether anybody changed this added note since it was saved, or drew a line of their own to it. */
function changedSince(item, note, lines, going) {
  const was = writableNote(item.node)
  const now = writableNote(note)
  if ([...new Set([...Object.keys(was), ...Object.keys(now)])].some((key) => !same(was[key], now[key]))) return true
  for (const [id, line] of lines) if (!going.has(id) && (line.parentId === item.nodeId || line.childId === item.nodeId)) return true
  return false
}

/**
 * The note's keys that differ between two stored versions of it: { changes, previous } in engine keys. A value taken
 * off is null where an edit takes null for it; what a note is in 3D, or in a design, is the change to it, field by field.
 */
export function noteChanges(before, after) {
  const a = writableNote(before)
  const b = writableNote(after)
  const changes = {}
  const previous = {}
  for (const key of STEP_KEYS) {
    if (same(a[key], b[key])) continue
    // (undefined for a picture: one that no edit can write back)
    if (key === 'photo' && b[key] === undefined) continue
    const off = b[key] === null || b[key] === undefined
    if (off && !NULLABLE_NOTE_KEYS.has(key)) continue
    changes[key] = isMerged(key) ? fieldsDiff(a[key], b[key]) : off ? null : b[key]
    previous[key] = a[key]
  }
  // (the color under a gradient, or that there was no gradient, is part of what was read: suggestion-keep.mjs, FILL)
  if (FILL.some((key) => key in changes)) for (const key of FILL) if (!(key in previous)) previous[key] = a[key] ?? null
  // (and so is the whole place, where a note moves along one axis only: PLACE)
  if (PLACE.some((key) => key in changes)) for (const key of PLACE) if (!(key in previous)) previous[key] = a[key] ?? null
  return { changes, previous }
}

// ---- what an edit changes, as items ----------------------------------------------------------

/**
 * The items one edit makes: before and after are stored slates (or their nodes). A line that goes
 * with a removed note is not an item of its own (removing the note removes it). A line to or from
 * a note the edit adds is an item of its own, drawn dashed to the note's ghost.
 */
export function diffItems(before, after, newId) {
  const was = nodesById(before?.nodes ?? before)
  const now = nodesById(after?.nodes ?? after)
  const items = []
  for (const [id, node] of now) {
    if (was.has(id)) continue
    const stored = { options: clone(node.options), relationships: { associations: [] } }
    items.push({ id: newId(), kind: 'add', state: 'pending', nodeId: id, node: stored })
  }
  for (const [id, node] of now) {
    if (!was.has(id)) continue
    const { changes, previous } = noteChanges(was.get(id), node)
    if (Object.keys(changes).length) items.push({ id: newId(), kind: 'update', state: 'pending', nodeId: id, changes, previous })
  }
  const linesWere = linesById(before?.nodes ?? before)
  const linesNow = linesById(after?.nodes ?? after)
  for (const [id, line] of linesNow) {
    const old = linesWere.get(id)
    if (old && same(readConnector(old), readConnector(line))) continue
    if (old) items.push({ id: newId(), kind: 'unlink', state: 'pending', parentId: old.parentId, association: clone(old) })
    items.push({ id: newId(), kind: 'link', state: 'pending', parentId: line.parentId, association: clone(line) })
  }
  for (const [id, line] of linesWere) {
    if (linesNow.has(id) || !now.has(line.parentId) || !now.has(line.childId)) continue
    items.push({ id: newId(), kind: 'unlink', state: 'pending', parentId: line.parentId, association: clone(line) })
  }
  for (const [id, node] of was)
    if (!now.has(id)) items.push({ id: newId(), kind: 'remove', state: 'pending', nodeId: id, node: { options: clone(node.options), relationships: clone(node.relationships) ?? { associations: [] } } })
  return items
}

/** "3 notes, 1 change and 2 lines": what an action suggests, in plain words. */
export function summarize(items) {
  const changed = changedLines(items).length
  const count = (kind) => items.filter((item) => item.kind === kind).length - (kind === 'link' || kind === 'unlink' ? changed : 0)
  const parts = []
  if (count('add')) parts.push(plural(count('add'), 'new note'))
  if (count('update')) parts.push(plural(count('update'), 'change'))
  if (count('remove')) parts.push(plural(count('remove'), 'removal'))
  if (count('link')) parts.push(plural(count('link'), 'line'))
  if (changed) parts.push(plural(changed, 'line changed', 'lines changed'))
  if (count('unlink')) parts.push(plural(count('unlink'), 'line removed', 'lines removed'))
  for (const { kind, title } of items) if (kind === 'board') parts.push(`the removal of the board “${title}”`)
  if (!parts.length) return 'nothing'
  return parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1)
}

// Where an agent's pointer goes for these items: each new note's ghost, each changed note, and
// the first new note's centre as the spot it visits first.
export function choreography(items) {
  const targets = []
  let point = null
  for (const item of items) {
    if (item.kind === 'add') {
      targets.push(ghostIdOf(item.nodeId))
      const o = item.node?.options || {}
      if (!point && Number.isFinite(Number(o.xPos)) && Number.isFinite(Number(o.yPos)))
        point = { x: Number(o.xPos) + (Number(o.width) || 0) / 2, y: Number(o.yPos) + (Number(o.height) || 0) / 2 }
    } else if (item.kind === 'update' || item.kind === 'remove') targets.push(item.nodeId)
    else if (item.parentId) targets.push(item.parentId)
  }
  return { targets: [...new Set(targets)], point }
}

// ---- the real size held with an agent's notes --------------------------------------------------
// An agent's measured parts come with the slate's real size (update_slate space3d), which has no ghost: it is held in
// the action's settings as the change to it, said on the waiting card, and saved when a person keeps a note of the action.

const sizeIn = (op) => (op?.kind === 'update_slate' && op.changes?.space3d ? op.changes.space3d : null)
/** The space3d change an action still holds (null when it holds none, or it is saved already). */
export const heldSizeOf = (action) => (Array.isArray(action?.settings) && !action.settingsApplied ? action.settings.map(sizeIn).filter(Boolean).pop() ?? null : null)
/** The settings operations with this space3d change in place of any they held; null takes it out. */
function withHeldSize(settings, change) {
  const others = (settings || []).flatMap((op) => {
    if (!sizeIn(op)) return [op]
    const { space3d: _held, ...changes } = op.changes
    return Object.keys(changes).length ? [{ ...op, changes }] : []
  })
  return change ? [...others, { kind: 'update_slate', changes: { space3d: change } }] : others
}
const waits = (action) => action.items.some((item) => item.state === 'pending')
/** What keeping it does that the canvas doesn't show, in words, or '': a board it deletes, and the real size it sets. */
const alsoWords = (doc) => [...doc.items.filter((item) => item.kind === 'board' && item.state === 'pending').map(boardGoes), ...(waits(doc) && heldSizeOf(doc) ? [realSizeSentence(heldSizeOf(doc))] : [])].join(' ')

// ---- what an action brings in front ----------------------------------------------------------
// Where a note lies among the others is no field of it, so an edit's `order` makes no item: what a server caller holds with
// an action (`front`: ids) is brought in front of everything when a person keeps it (suggestion-keep.mjs), and goes back on Undo.

/** The notes from the first of these on, as they lie: what an Undo needs. Null when these lie in front of the others already. */
function orderBefore(nodes, front) {
  const ids = (nodes || []).map(nodeIdOf), first = ids.findIndex((id) => front.includes(id))
  if (first < 0) return null
  return ids.slice(first).some((id) => !front.includes(id)) ? ids.slice(first) : null
}

/** The notes this action took off the slate as it was kept: an Undo brings them back in front, so where they lay is noted too. */
const removedBy = (action) => action.items.filter(({ kind, state }) => kind === 'remove' && state === 'kept').map(({ nodeId }) => nodeId)

/** The operations that lay these notes as they were (`was`: orderBefore's), while what was brought in front (`front`) still lies there (or all of them as in `is`); none once somebody laid them another way. `comes`: notes this Undo brings back, which land in front. */
function orderBack(nodes, was, front, is = null, comes = []) {
  const known = new Set(was), now = (nodes || []).map(nodeIdOf).filter((id) => known.has(id)), there = new Set(now)
  const came = comes.filter((id) => known.has(id) && !there.has(id))
  let then = was.filter((id) => there.has(id))
  const kept = is ? is.filter((id) => there.has(id)) : [...then.filter((id) => !front.includes(id)), ...then.filter((id) => front.includes(id))]
  if (!same(now, kept)) return []
  then = was.filter((id) => there.has(id) || came.includes(id))
  now.push(...came)
  if (same(now, then)) return []
  // (the engine keeps the order notes have among themselves: one operation for each run)
  const runs = [], lies = new Map(now.map((id, i) => [id, i]))
  for (const id of then) {
    if (!runs.length || lies.get(runs.at(-1).at(-1)) > lies.get(id)) runs.push([])
    runs.at(-1).push(id)
  }
  return runs.map((ids) => ({ kind: 'update_nodes', target: { ids }, changes: { order: 'front' } }))
}

// The record of an infographic held with an action goes back on Undo too: what it says of the facts, the page and the picture is
// of the page as it was.
/** Whether the note's outline is the one this item brought: the engine fits an outline to its note as it stores it, so what is stored is never word for word what was sent. */
function isOutlineOf(note, item) {
  if (!item.changes.shape?.d) return false
  const { slate } = applyPlanToJSON({ options: {}, nodes: [{ ...clone(note), relationships: { associations: [] } }] }, { message: 'Compare', operations: updateOps(item.nodeId, { shape: item.changes.shape, width: writableNote(note).width, height: writableNote(note).height }) }, { userMessage: '', requireMatches: true })
  return same(writableNote(slate.nodes[0]).shape, writableNote(note).shape)
}
/** Where what these operations place was before them, and is after: { id: { before, after, gone } }. */
function placedBy(operations, nodes) {
  const placed = {}, notes = nodesById(nodes)
  for (const op of operations) for (const id of op.target?.ids ?? []) {
    if (op.kind === 'delete_nodes') { placed[id] = { gone: true }; continue }
    const now = readNote(notes.get(id)), keys = ['x', 'y', 'width', 'height'].filter((key) => op.changes?.[key] !== undefined)
    if (keys.length) placed[id] = { before: Object.fromEntries(keys.map((key) => [key, now[key]])), after: Object.fromEntries(keys.map((key) => [key, op.changes[key]])) }
  }
  return placed
}
/** What was placed, put back where it is still so: the steps, and the notes as they are then. */
function placedBack(nodes, placed) {
  const ops = []
  const then = nodes.map((node) => {
    const one = placed[nodeIdOf(node)], now = one?.before && readNote(node)
    if (!now || !Object.keys(one.after).every((key) => Math.abs(now[key] - one.after[key]) <= 1)) return node
    ops.push(...updateOps(nodeIdOf(node), one.before))
    const at = { x: 'xPos', y: 'yPos', width: 'width', height: 'height' }
    return { ...node, options: { ...node.options, ...Object.fromEntries(Object.entries(one.before).map(([key, value]) => [at[key], value])) } }
  })
  return { ops, nodes: then }
}
const onlyOrder = ({ kind, changes }) => kind === 'update' && !Object.keys(changes ?? {}).length
const recordIn = (action) => (action.settings || []).map((op) => op.changes?.infographic).filter(Boolean).pop() ?? null

const NO_NOTES_FOR_SIZE = 'Send space3d in the same plan as the notes, or pass mmPerUnit to solids.*.'

// ---- applying items to a stored slate in memory (an agent building on its own suggestions) -----

/** The slate as the agent sees it: as stored, with its own waiting new notes and lines in it, and the real size it holds. */
export function withOwnGhosts(slate, actions) {
  const out = { ...slate, nodes: clone(slate.nodes || []) }
  const ids = nodesById(out.nodes)
  for (const action of actions)
    for (const item of action.items)
      if (item.state === 'pending' && item.kind === 'add' && !ids.has(item.nodeId)) {
        const node = clone(item.node)
        out.nodes.push(node)
        ids.set(item.nodeId, node)
      }
  for (const action of actions)
    for (const item of action.items) {
      if (item.state !== 'pending' || item.kind !== 'link') continue
      const holder = ids.get(item.parentId)
      if (!holder || !ids.has(item.association?.childId)) continue
      holder.relationships ??= { associations: [] }
      holder.relationships.associations ??= []
      if (!holder.relationships.associations.some((line) => line.id === item.association.id)) holder.relationships.associations.push(clone(item.association))
    }
  const held = actions.filter(waits).map(heldSizeOf).filter(Boolean)
  if (held.length) {
    const size = held.reduce(mergeFields, space3dOf(slate))
    out.options = { ...out.options, space3d: size && { v: 1, ...size } }
  }
  return out
}

// ---- taking an agent's own edit back (withdraw-suggestion.mjs) -----------------------------------
// An edit of notes that still wait makes no action: it is folded into the ones that hold them. So that it can be taken
// back by itself, each such action keeps what the edit found there:
//   folds         [{ edit, at, items: [{ id, was }], settings? }], newest last; edit: the edit's id (its own action's too,
//                 when it also made one)
//   foldsLostAt   when the newest one was made that is no longer kept (SUGGESTION_LIMITS.folds, foldChars)

/** Whether an item is still as its agent left it: waiting, or withdrawn by the agent. What a person decided is not. */
export const agentsOwn = (item) => item.state === 'pending' || (item.state === 'discarded' && item.reason === 'withdrawn')

/** An action's folds with this one added, the oldest left out past the limits: { folds, foldsLostAt? }. */
function withFold(action, fold) {
  const folds = [...(action.folds || []), fold]
  let lost = null
  while (folds.length && (folds.length > SUGGESTION_LIMITS.folds || JSON.stringify(folds).length > SUGGESTION_LIMITS.foldChars)) lost = folds.shift().at
  return { folds, ...(lost && { foldsLostAt: lost }) }
}

// ---- slates that are deleted -----------------------------------------------------------------

/**
 * The slates are being deleted (a slate, or every slate of an account that is removed): what any
 * agent suggested on them goes too, kept items and all, and so do their agent controls. Nothing is
 * left to keep or undo on a slate that is gone, and a waiting photo's address would otherwise hold
 * its file in the store until the suggestion expired (upload-removal.mjs reads suggestions).
 * suggestions, controls: MongoDB driver collections (agentSuggestions, agentSlateControls).
 * release: optional (keys) -> the upload-removal queue, told also when they name none (what was suggested there before may
 * still wait: a photo the agent replaced, a removal that stopped half way). The files the removed suggestions name are
 * released: a waiting photo was never on the slate, so the slate's own release does not name it, and
 * without this its file stays in the store with nothing pointing at it. A release that fails never
 * stops the removal (releaseUploads never throws).
 */
export async function removeSuggestionsOn(slateIds, { suggestions, controls, release = null }) {
  const ids = [...new Set(slateIds || [])].filter((id) => typeof id === 'string' && id)
  if (!ids.length) return { removed: 0 }
  const keys = new Set()
  if (typeof release === 'function') {
    const named = await suggestions.find({ slateId: { $in: ids } }, { projection: { items: 1 } }).toArray()
    for (const doc of named) for (const key of uploadKeysIn(doc.items)) keys.add(key)
  }
  const result = await suggestions.deleteMany({ slateId: { $in: ids } })
  await controls.deleteMany({ _id: { $in: ids } })
  if (typeof release === 'function') await release([...keys])
  return { removed: result?.deletedCount || 0 }
}

// ---- the store -------------------------------------------------------------------------------

// card: an outside action's card ({ id, state }): the canvas draws Approve and Decline on it, never Keep all.
const PUBLIC_ITEM_FIELDS = ['id', 'kind', 'state', 'nodeId', 'node', 'changes', 'previous', 'parentId', 'association', 'reason', 'decidedBy', 'card', 'boardId', 'title', 'cards']

/** An action as a screen and an agent receive it: no account, token or run ids. */
const sorted = (value) => (Array.isArray(value) ? value.map(sorted)
  : value && typeof value === 'object' && !(value instanceof Date) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value)
const printOf = (value) => createHash('sha256').update(JSON.stringify(sorted(value))).digest('base64url').slice(0, 12)
/**
 * What waits in an action, as marks a page sends back with its Keep ("id.mark" of each waiting item, and of the settings held
 * with it under the action's id): an agent may change what waits, and a Keep saves only what its person was shown.
 */
export const waitingPrints = (doc) => (waits(doc) ? [
  ...doc.items.filter(({ state }) => state === 'pending').map(({ id, kind, nodeId, node, changes, parentId, association, boardId }) => `${id}.${printOf({ kind, nodeId, node, changes, parentId, association, ...(boardId && { boardId }) })}`),
  ...(doc.settings?.length && !doc.settingsApplied ? [`${doc._id}.${printOf(doc.settings)}`] : []),
] : [])
/** Refuses a Keep of what these actions' items (ids) were not shown as. No list (a page from before it, a server's own call): nothing to compare. */
function refuseUnseen(actions, ids, seen) {
  if (!Array.isArray(seen)) return
  const shown = new Set(seen)
  for (const action of actions)
    for (const print of waitingPrints(action)) {
      const id = print.slice(0, print.lastIndexOf('.'))
      if ((id === action._id || ids.has(id)) && !shown.has(print)) throw problem(409, 'suggestion_changed', 'The agent changed this a moment ago. Look at it again, then keep it.')
    }
}

// What a Keep left out because a person's newer words, place or colors stand in the note: the page offers it once more (wordsLeftOut).
const offeredAgain = ({ kind, state, reason, changes, previous }) => (kind !== 'update' || state !== 'refused' || !changes ? null
  : reason === WORDS_STAY ? typeof changes.text === 'string' && { text: changes.text } : [PLACE_STAYS, COLORS_STAY].includes(reason) && wholePlace({ changes, previous }))

/**
 * What a waiting change says of the note or the line it changes, for a reader who may not edit: as much of it as the slate shows
 * them now. shown: that slate's notes, as they read it. A value that no longer stands is `false` (what plans a Keep on the page
 * then knows that somebody changed it, suggestion-keep.mjs); of a note or a line that is gone nothing is said but its id.
 */
export function asShown(items, shown) {
  const notes = nodesById(shown), lines = linesById(shown)
  const was = new Map(changedLines(items).map((pair) => [pair.now, pair.was]))
  const ends = ({ id, parentId, childId }) => ({ id, parentId, childId })
  return items.map((item) => {
    if (item.state !== 'pending') return item
    if (item.kind === 'update' || item.kind === 'remove') {
      const note = notes.get(item.nodeId)
      if (item.kind === 'update') {
        const now = note && writableNote(note)
        return { ...item, ...(!note && { changes: {} }), previous: note ? Object.fromEntries(Object.entries(item.previous ?? {}).map(([key, value]) => [key, same(value, now[key]) ? value : false])) : {} }
      }
      const read = item.node?.options ?? {}, now = note?.options ?? {}
      const options = Object.fromEntries(Object.entries(read).filter(([key, value]) => key in now && same(value, now[key])))
      return { ...item, node: { options: { ...options, ...(note && !('text' in options) && 'text' in read && { text: false }) }, relationships: { associations: [] } } }
    }
    // (of a changed line, what the agent left as it was is what it read)
    const read = item.kind === 'unlink' ? item.association : was.get(item)?.association
    if (!read) return item
    const now = lines.get(read.id)
    if (!now) return { ...item, association: ends(item.association) }
    const stands = ([key, value]) => (item.kind === 'link' && !same(value, read[key])) || same(value, now[key])
    return { ...item, association: { ...Object.fromEntries(Object.entries(item.association).filter(stands)), ...ends(item.association) } }
  })
}

/**
 * forEditor: read by the page of somebody who may edit the slate (suggestions-publication.js); every other reader leaves it out.
 * shown: the slate's notes as a reader has them who may not edit it (asShown); none for one who may.
 */
export function publicAction(doc, { forEditor = false, shown = null } = {}) {
  return {
    actionId: doc._id,
    agentId: doc.agentId,
    label: doc.label,
    initial: doc.initial,
    colorIndex: doc.colorIndex,
    origin: doc.origin ?? null,
    via: doc.via ?? null,
    invitedBy: doc.invitedBy ?? null,
    iconUrl: doc.iconUrl ?? null,
    message: doc.message || null,
    summary: doc.summary,
    mode: doc.mode,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    undoable: doc.items.some((item) => (item.state === 'kept' || item.state === 'applied') && (item.undo?.length || (onlyOrder(item) && doc.settingsUndo?.order))),
    undone: Boolean(doc.undoneAt),
    // its agent was removed from the slate (the roster drops it)
    ...(doc.agentRemovedAt && { agentRemoved: true }),
    // What keeping it also does, in words: a board it deletes, the slate's real size ("Also sets the real size: 0.1 mm per unit.").
    // space3d: the change itself, for a page that shows the slate as it would be kept (3D).
    ...(alsoWords(doc) && { alsoSets: alsoWords(doc) }),
    ...(waits(doc) && heldSizeOf(doc) && { space3d: heldSizeOf(doc) }),
    // Shown only to the person who asked (onlyFor): their screen can say so.
    ...(doc.onlyFor && { onlyAsker: true }),
    items: (shown ? asShown(doc.items, shown) : doc.items).map((item) => {
      const out = {}
      for (const field of PUBLIC_ITEM_FIELDS) if (item[field] !== undefined) out[field] = item[field]
      // What a note or a line holds, held or would hold is only needed while the item waits. All of it stays stored, for Undo.
      if (item.state !== 'pending') {
        delete out.node
        delete out.changes
        delete out.previous
        if (out.association) out.association = { id: out.association.id, parentId: out.association.parentId, childId: out.association.childId }
        const offered = forEditor && offeredAgain(item)
        if (offered) out.changes = offered
      }
      return out
    }),
  }
}

/**
 * The actions as a slate's page has them. A page plans a Keep itself to show it (3D), and what a finished change held is not sent;
 * so a waiting item says in `stands` which of its note's present words, place and colors an agent left there (agentsStanding).
 * slate: as this reader has it (slateForReader), so nothing is said that it doesn't show them; all: every action, stored.
 */
export function pageActions(actions, { canEdit, slate, all }) {
  const { nodes } = slate ?? {}
  const standing = agentsStanding(nodes ?? [], all), notes = nodesById(nodes ?? [])
  return actions.map((doc) => {
    const action = publicAction(doc, canEdit ? { forEditor: true } : { shown: nodes ?? [] }), stored = new Map(doc.items.map((item) => [item.id, item]))
    const items = action.items.map((item) => {
      const stands = standing(stored.get(item.id)), placed = item.state === 'pending' ? placedBefore(item, doc.items, notes) : []
      return stands || placed.length ? { ...item, ...(stands && { stands }), ...(placed.length && { placed }) } : item
    })
    // (last: what was read of a changed line is known by both its halves, and one of them may be about a note that is held back)
    return suggestedForReader(slate, { ...action, items })
  })
}

/**
 * The actions with something still waiting, as an invited agent's next answer needs them: whose
 * they are, the words they were asked with, and the boxes of their waiting new notes (so the next
 * answer lands beside them, never on them). → [{ actionId, agentId, message, boxes: [{ x, y, width, height }] }]
 */
export function waitingActions(actions = []) {
  return actions.filter((action) => action.items?.some((item) => item.state === 'pending')).map((action) => ({
    actionId: action._id,
    agentId: action.agentId,
    message: action.message || null,
    boxes: action.items.filter((item) => item.state === 'pending' && item.kind === 'add' && item.node?.options).map(({ node: { options: o } }) => ({
      ...notePos(o, 0), width: Number(o.width) || 200, height: Number(o.height) || 80,
    })),
  }))
}

/** Why an undo leaves this note, in a sentence: somebody has an open comment on it, or on a note on it when it is a page (which takes along what is on it). Or null. */
function talkedAbout(id, notes, commented) {
  const options = notes.get(id)?.options
  const on = commented.has(id) ? id : options?.page ? [...commented.keys()].find((one) => isOnPage(notes.get(one)?.options ?? {}, id)) : undefined
  if (on === undefined) return null
  const words = String(notes.get(on)?.options.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
  return `${words || 'The note'} stays${on === id ? '' : ', and the page it is on'}: ${commented.get(on)}.`
}

/**
 * The suggestion store. collection: actions (MongoDB driver). controls: one row per slate
 * ({ paused, modes: { agentId: 'direct' } }). identify(principal, slate): the agent's name on the
 * slate (presence.identify). applyPlan(principal, slate, plan, message, attribution): saves engine
 * operations through the edit path and answers { revision }. findName(userId): a person's first name.
 * presenceOwners(slateId): [{ agentId, ownerId }] of the agents working on the slate now (presence),
 * so an agent that has not suggested anything yet still has a known owner. release(keys, { notBefore, suggestedOn }):
 * the files the store stops naming, removed once the grace period and notBefore have passed and
 * nothing names them (upload-removal.mjs released); it never fails a suggestion.
 */
export function createSuggestionStore({
  collection,
  controls,
  identify,
  reader = async () => null, // async (slate, userId) -> { actions(docs), controls(row) } for someone outside the slate's team (common/outside-names.mjs), null in it
  applyPlan,
  findName = async () => 'Someone',
  presenceOwners = async () => [],
  release = async () => {},
  boards = () => null, // () -> the deleted boards' store (boards-away/core.mjs)
  now = () => new Date(),
  newId = () => createHash('sha256').update(String(Math.random()) + String(process.hrtime.bigint())).digest('hex').slice(0, 17),
}) {
  const at = () => now()
  // Actions are listed in the order they were made: two in one millisecond still get two times.
  let last = 0
  const stamp = () => {
    const t = Math.max(at().getTime(), last + 1)
    last = t
    return new Date(t)
  }
  const expiry = (principal = null) => new Date(at().getTime() + keepMsOf(principal))

  // The files these items name anywhere (the note, the changes, what they replaced, their undo) are
  // queued, due once the action has expired: it names them till then, so a check run sooner would
  // find them in use and drop them from the queue for good. A failure is the release's to log: the
  // suggestion, the direct edit, the keep or the discard goes on.
  async function holdFiles(action, items) {
    const keys = uploadKeysIn(items)
    if (!keys.size) return
    const expires = new Date(action.expiresAt ?? at()).getTime()
    try {
      await release([...keys], { notBefore: (Number.isFinite(expires) ? expires : at().getTime()) + EXPIRY_SLACK_MS, suggestedOn: action.slateId })
    } catch {
      // never fails the caller
    }
  }

  const forSlate = (slateId) => collection.find({ slateId }, { sort: { createdAt: 1 } }).toArray()

  async function controlsOf(slateId) {
    const row = await controls.findOne({ _id: slateId })
    return { paused: Boolean(row?.paused), pausedBy: row?.pausedBy ?? null, modes: { ...(row?.modes || {}) }, modeBy: { ...(row?.modeBy || {}) }, suggestOnly: { ...(row?.suggestOnly || {}) } }
  }

  /**
   * The agents on this slate a person brought (their own token's agent, or an outside agent they
   * invited): the account each agent's work runs as, from its actions and its live presence.
   */
  async function agentsOf(slateId, userId) {
    if (!userId) return []
    const [fromActions, fromPresence] = await Promise.all([
      collection.distinct ? collection.distinct('agentId', { slateId, ownerId: userId }) : forSlate(slateId).then((all) => all.filter((a) => a.ownerId === userId).map((a) => a.agentId)),
      presenceOwners(slateId).catch(() => []),
    ])
    return [...new Set([...fromActions, ...fromPresence.filter((row) => row.ownerId === userId).map((row) => row.agentId)])].filter(Boolean)
  }

  /**
   * Who may let an agent edit directly: the person who brought it, or the slate's owner. Never
   * another editor: letting an agent save without review is its owner's choice (owner decision 2).
   */
  async function maySetDirect(slate, agentId, userId) {
    if (!userId) return false
    if (slate.userId && slate.userId === userId) return true
    return (await agentsOf(slate._id, userId)).includes(agentId)
  }

  /** How this agent's edits land on this slate: 'suggest' (ghosts) or 'direct' (saved at once). */
  async function modeOf(slateId, agentId, editDirectly) {
    if (!editDirectly) return 'suggest'
    return (await controlsOf(slateId)).modes[agentId] === 'direct' ? 'direct' : 'suggest'
  }

  /**
   * An agent's edit, as suggestions. base: the slate the plan was applied to (the stored slate with
   * the agent's own waiting notes, withOwnGhosts); after: the slate as the plan leaves it.
   * A change to one of the agent's own waiting notes changes that suggestion; removing one takes it back.
   * settings: update_slate operations held with it. space3d: the change to the slate's real size held with it (null:
   * the plan sets what is there already, so none is held; undefined: the plan says nothing of it). A plan with only
   * that is held with the agent's latest waiting action. front: notes to bring in front of everything when it is kept. asked: what was asked for, kept with the action and shown to nobody.
   */
  async function suggest(principal, slate, { base, after, message, identity, settings = null, front = null, space3d = undefined, asked = null }) {
    const who = identity || (await identify(principal, slate))
    const actions = await forSlate(slate._id)
    const own = actions.filter((action) => action.agentId === who.agentId)
    const ownAdds = new Map(pendingOf(own).filter(({ item }) => item.kind === 'add').map((entry) => [entry.item.nodeId, entry]))
    const touched = new Map() // action id -> action, the agent's earlier actions this edit changed
    const replaced = [] // { action, item }: what the agent's changes to its own waiting notes replaced
    const found = new Map() // action id -> [{ id, was }]: those items as this edit found them (folds)
    const touch = ({ action, item }) => {
      touched.set(action._id, action)
      found.set(action._id, [...(found.get(action._id) || []), { id: item.id, was: clone(item) }])
    }
    let changedLast = null // the action whose waiting note this edit changed last
    const items = []
    for (const item of diffItems(base, after, newId)) {
      const earlier = item.nodeId && ownAdds.get(item.nodeId)
      if (earlier) changedLast = earlier.action
      if (earlier && item.kind === 'update') {
        const node = (after.nodes || []).find((n) => nodeIdOf(n) === item.nodeId)
        touch(earlier)
        // the picture it replaces is named by nothing once the action goes
        replaced.push({ action: earlier.action, item: { node: earlier.item.node } })
        earlier.item.node = { options: clone(node.options), relationships: { associations: [] } }
        continue
      }
      if (earlier && item.kind === 'remove') {
        const lines = pendingOf(own).filter(({ item: line }) => line.kind === 'link' && (line.parentId === item.nodeId || line.association?.childId === item.nodeId))
        for (const entry of [earlier, ...lines]) {
          touch(entry)
          Object.assign(entry.item, { state: 'discarded', reason: 'withdrawn', decidedAt: at() })
        }
        continue
      }
      items.push(item)
    }
    // (nothing changes but what lies in front: the first of those is the change that waits)
    if (!items.length && !touched.size && front?.length && orderBefore(base.nodes, front)) items.push({ id: newId(), kind: 'update', state: 'pending', nodeId: front.find((id) => nodesById(base.nodes).has(id)), changes: {}, previous: {} })
    if (items.length > SUGGESTION_LIMITS.itemsPerAction)
      throw problem(413, 'too_many_suggestions', `One edit suggests at most ${SUGGESTION_LIMITS.itemsPerAction} changes. Split it into smaller edits.`)
    if (pendingOf(actions).length + items.length > SUGGESTION_LIMITS.pendingPerSlate)
      throw problem(429, 'suggestions_waiting', 'This slate has too many suggestions waiting. Ask someone on it to keep or discard some first.')
    // Held settings that come with changes to the agent's own waiting notes only replace that action's (its real size
    // stays unless this edit gives one).
    const withSettings = Array.isArray(settings) && settings.length > 0
    const heldOn = !items.length && (withSettings || space3d !== undefined) ? changedLast : null
    const edit = touched.size || items.length ? newId() : null
    const madeAt = edit ? stamp() : null
    const heldFor = (action) => {
      const waiting = action.settingsApplied ? [] : action.settings || []
      return withHeldSize(withSettings ? settings : waiting, space3d === undefined ? heldSizeOf(action) : space3d)
    }
    if (!items.length && !touched.size && space3d !== undefined) return holdSize(own, space3d)
    for (const action of touched.values()) action.items = settledLines(action.items)
    await Promise.all([...touched.values()].map(async (action) => {
      const held = action === heldOn ? { settings: heldFor(action), settingsApplied: false } : {}
      const fold = { edit, at: madeAt, items: found.get(action._id), ...(action === heldOn && { settings: { settings: action.settings ?? null, settingsApplied: action.settingsApplied ?? null } }) }
      const written = await collection.updateOne({ _id: action._id, rev: action.rev ?? null }, { $set: { items: action.items, ...held, ...withFold(action, fold), updatedAt: at(), rev: (action.rev ?? 0) + 1 } })
      // (a person kept or discarded in it since this edit read it: written now, a note that is kept would wait once more)
      if (written?.matchedCount === 0) throw problem(409, 'slate_changed', 'Someone decided about your suggestions while you changed them. Read the slate again and retry.')
      await holdFiles(action, [...action.items, ...replaced.filter((entry) => entry.action === action).map((entry) => entry.item)])
    }))
    if (!items.length) return { action: null, items: [], changedEarlier: touched.size > 0, heldSize: heldOn ? space3d ?? null : null }
    const holds = withHeldSize(settings, space3d ?? null)
    const doc = {
      _id: edit,
      slateId: slate._id,
      shareId: slate.shareId,
      agentId: who.agentId,
      ownerId: principal.userId,
      runId: principal.runId || null,
      label: who.label,
      initial: who.initial,
      colorIndex: who.colorIndex,
      origin: who.origin ?? null,
      via: who.via ?? null,
      invitedBy: who.invitedBy ?? null,
      iconUrl: who.iconUrl ?? null,
      message: cleanStepText(message) || null,
      summary: summarize(items),
      mode: 'suggest',
      items,
      folds: [],
      // Slate settings held with the suggestion (an infographic's record, a person's propose of a background):
      // saved only when a person keeps a note of it, never on discard (docs/infographics-contract.md §5.2).
      ...(holds.length && { settings: holds, settingsApplied: false }),
      ...(front?.length && { front }),
      ...(typeof asked === 'string' && asked && { asked }),
      ...(principal.onlyOwnerSees === true && typeof principal.userId === 'string' && { onlyFor: principal.userId }),
      createdAt: madeAt,
      updatedAt: at(),
      expiresAt: expiry(principal),
    }
    await collection.insertOne(doc)
    await holdFiles(doc, items)
    return { action: doc, items, changedEarlier: touched.size > 0, heldSize: space3d ?? null }
  }

  // A real size on its own: held with the agent's latest waiting action (never a board's: its Keep saves no settings), in
  // place of the one that action held. Written only on the action as it was read, so a Keep at the same moment is never left
  // with a size nobody was shown. How it was is not kept: an undo of the agent's own says so (foldsLostAt).
  async function holdSize(own, change) {
    const holds = (action) => action.items.some((item) => item.state === 'pending' && item.kind !== 'board')
    let action = own.filter(holds).pop()
    for (let attempt = 0; attempt < 8 && action; attempt++) {
      if (!holds(action)) break
      if (!change && !heldSizeOf(action)) return { action: null, items: [], changedEarlier: false, heldSize: null }
      const settings = withHeldSize(action.settingsApplied ? [] : action.settings, change)
      const result = await collection.updateOne({ _id: action._id, rev: action.rev ?? null }, { $set: { settings, settingsApplied: false, foldsLostAt: stamp(), updatedAt: at(), rev: (action.rev ?? 0) + 1 } })
      if (result?.matchedCount !== 0) return { action: null, items: [], changedEarlier: true, heldSize: change }
      action = await collection.findOne({ _id: action._id })
    }
    if (!change) return { action: null, items: [], changedEarlier: false, heldSize: null }
    throw problem(409, 'needs_direct_edit', NO_NOTES_FOR_SIZE)
  }

  // A whole board an agent would delete, as an action of its own: nothing is taken off until a person keeps it. One waits per board.
  async function suggestBoard(principal, slate, { board, message, identity }) {
    const actions = await forSlate(slate._id)
    const waiting = pendingOf(actions.filter(({ agentId }) => agentId === identity.agentId)).find(({ item }) => item.kind === 'board' && item.boardId === board.boardId)
    const doc = waiting?.action ?? await fileBoard(principal, slate, { item: { state: 'pending', ...board }, message, identity, mode: 'suggest' })
    return { summary: doc.summary, suggestion: publicAction(doc) }
  }
  /** One deleted by an agent let to edit directly: filed as its one undoable action. */
  const boardApplied = (principal, slate, { board, away, revision, message, identity }) =>
    fileBoard(principal, slate, { item: { state: 'applied', ...board, away, revision, undo: [{ kind: 'board' }], decidedAt: at() }, message, identity, mode: 'direct' })
  async function fileBoard(principal, slate, { item, message, identity: who, mode }) {
    const items = [{ id: newId(), kind: 'board', ...item }]
    const doc = {
      _id: newId(), slateId: slate._id, shareId: slate.shareId, agentId: who.agentId, ownerId: principal.userId, runId: principal.runId || null,
      label: who.label, initial: who.initial, colorIndex: who.colorIndex, origin: who.origin ?? null, via: who.via ?? null,
      invitedBy: who.invitedBy ?? null, iconUrl: who.iconUrl ?? null, message: cleanStepText(message) || null, summary: summarize(items), mode, items,
      ...(principal.onlyOwnerSees === true && typeof principal.userId === 'string' && { onlyFor: principal.userId }),
      createdAt: stamp(), updatedAt: at(), expiresAt: expiry(principal),
    }
    await collection.insertOne(doc)
    return doc
  }

  /** An agent allowed to edit directly saved: its save, filed as one action (one undo). */
  async function applied(principal, slate, { before, after, message, revision, identity }) {
    const who = identity || (await identify(principal, slate))
    const items = diffItems(before, after, newId).map((item) => ({
      ...item,
      state: 'applied',
      decidedAt: at(),
      revision,
      undo: undoOps(item, before.nodes || []),
    }))
    if (!items.length) return null
    const doc = {
      _id: newId(), slateId: slate._id, shareId: slate.shareId, agentId: who.agentId, ownerId: principal.userId, runId: principal.runId || null,
      label: who.label, initial: who.initial, colorIndex: who.colorIndex, origin: who.origin ?? null, via: who.via ?? null,
      invitedBy: who.invitedBy ?? null, iconUrl: who.iconUrl ?? null,
      message: cleanStepText(message) || null, summary: summarize(items), mode: 'direct', items,
      ...sizeUndo(null, { before: space3dOf(before), after: space3dOf(after) }),
      createdAt: stamp(), updatedAt: at(), expiresAt: expiry(),
    }
    await collection.insertOne(doc)
    // A picture this edit removed or replaced (its undo names it) or added is held past the action.
    await holdFiles(doc, items)
    return doc
  }

  // What the undo of an action puts the slate's real size back to: as it was before the action's first save of it, unless
  // someone changed it between two of its saves. Nothing when the save did not change it.
  function sizeUndo(action, { before, after }) {
    if (!fieldsDiff(before, after)) return {}
    const earlier = action?.settingsUndo?.space3d
    return { settingsUndo: { space3d: { before: earlier && !fieldsDiff(earlier.after, before) ? earlier.before : before, after } } }
  }

  // The operations that undo an item, read from the slate as it is just before the item lands.
  function undoOps(item, nodes) {
    const notes = nodesById(nodes)
    switch (item.kind) {
      case 'add':
        return removeOps(item.nodeId)
      case 'update': {
        const note = notes.get(item.nodeId)
        if (!note) return []
        const current = writableNote(note)
        // A value the note did not have goes back to none (null) where an edit takes null for it.
        const keys = [...new Set([...Object.keys(item.changes), ...(item.changes.shape?.d ? ['width', 'height'] : [])])]
        return updateOps(item.nodeId, Object.fromEntries(keys.map((key) => {
          if (isMerged(key)) return [key, fieldsDiff(mergeFields(current[key], item.changes[key]), current[key])]
          if (key === 'photo') return [key, current[key]] // (undefined: a picture no edit can write back)
          return [key, current[key] ?? (NULLABLE_NOTE_KEYS.has(key) ? null : undefined)]
        }).filter(([key, value]) => value !== undefined && (value !== null || (!isMerged(key) && NULLABLE_NOTE_KEYS.has(key))))))
      }
      case 'remove': {
        const note = notes.get(item.nodeId)
        if (!note) return []
        return [...addNoteOps(note), ...linesTouching(nodes, item.nodeId).flatMap(lineOps)]
      }
      case 'link':
        return unlinkOps(item.association.id)
      case 'unlink': {
        const line = linesById(nodes).get(item.association.id)
        return line ? lineOps(line) : []
      }
      default:
        return []
    }
  }

  // The waiting items a choice names: one action's (or some of its items), or every waiting item of
  // one agent. A line also takes the waiting new notes at its ends.
  function chosen(actions, { actionId, itemIds, agentId }) {
    let picked
    if (agentId) picked = pendingOf(actions.filter((action) => action.agentId === agentId))
    else {
      const action = actions.find((a) => a._id === actionId)
      if (!action) throw problem(404, 'not_found', 'There is no such suggestion on this slate.')
      picked = pendingOf([action]).filter(({ item }) => !itemIds?.length || itemIds.includes(item.id))
    }
    return picked
  }

  // A design's new look and what it changes with it (the notes that wear it, its drawings: design-art/look.mjs) are one
  // choice: kept or discarded one by one, a Keep of the look would save them all and leave them waiting with nothing in them.
  function withItsLook(picked, nodes) {
    const ids = new Set(picked.map(({ item }) => item.id))
    const more = []
    for (const { action, item } of picked) {
      if (item.kind !== 'update' || !item.changes.page?.look) continue
      const brings = new Set(withWholeLook(nodes, { operations: updateOps(item.nodeId, item.changes) }).operations.slice(1).flatMap((op) => op.target.ids.flatMap((id) => Object.keys(op.changes).map((key) => `${id} ${key}`))))
      for (const entry of pendingOf([action])) {
        if (entry.item.kind !== 'update' || ids.has(entry.item.id) || !Object.keys(entry.item.changes).every((key) => brings.has(`${entry.item.nodeId} ${key}`))) continue
        ids.add(entry.item.id)
        more.push(entry)
      }
    }
    return [...picked, ...more]
  }

  // A page's removal takes the notes on it with it (slateboxjs operations/apply-json.ts), so its removal and theirs are one
  // choice: the page's kept on its own took them all and left their removals waiting, and an Undo brought back a bare page.
  function withRemovedPage(picked, nodes) {
    const notes = nodesById(nodes), ids = new Set(picked.map(({ item }) => item.id)), more = []
    for (const action of new Set(picked.map((entry) => entry.action))) {
      const removals = pendingOf([action]).filter(({ item }) => item.kind === 'remove').map((entry) => ({ entry, options: notes.get(entry.item.nodeId)?.options })).filter(({ options }) => options)
      for (const page of removals) {
        if (!page.options.page) continue
        const all = [page, ...removals.filter(({ options }) => isOnPage(options, page.options.id))]
        if (!all.some(({ entry }) => ids.has(entry.item.id))) continue
        for (const { entry } of all) {
          if (ids.has(entry.item.id)) continue
          ids.add(entry.item.id)
          more.push(entry)
        }
      }
    }
    return [...picked, ...more]
  }

  // A page takes the notes on it along (slateboxjs design/along.ts), so its move and theirs are one choice too: a note's
  // move kept on its own, then the page's, would carry that note twice as far.
  function withItsPage(picked, nodes) {
    const notes = nodesById(nodes), ids = new Set(picked.map(({ item }) => item.id)), more = []
    const stepOf = ({ kind, changes, previous }) => (kind === 'update' && (changes.x !== undefined || changes.y !== undefined) ? ['x', 'y'].map((key) => (changes[key] === undefined ? 0 : changes[key] - previous[key])) : null)
    for (const action of new Set(picked.map((entry) => entry.action))) {
      const moves = pendingOf([action]).map((entry) => ({ entry, options: notes.get(entry.item.nodeId)?.options, step: stepOf(entry.item) })).filter(({ options, step }) => options && step)
      for (const page of moves) {
        if (!page.options.page) continue
        const along = moves.filter(({ options, step }) => !options.page && options.pageId === page.options.id && step.every((n, i) => Math.abs(n - page.step[i]) < 0.01))
        if (![page, ...along].some(({ entry }) => ids.has(entry.item.id))) continue
        for (const { entry } of [page, ...along]) {
          if (ids.has(entry.item.id) || (entry !== page.entry && !Object.keys(entry.item.changes).every((key) => key === 'x' || key === 'y'))) continue
          ids.add(entry.item.id)
          more.push(entry)
        }
      }
    }
    return [...picked, ...more]
  }
  const withItsDesign = (picked, nodes) => withRemovedPage(withItsPage(withItsLook(picked, nodes), nodes), nodes)

  const decider = async (principal) => ({ userId: principal.userId, name: await findName(principal.userId).catch(() => 'Someone'), kind: principal.kind })

  /**
   * Keep waiting items: saved through the edit path as one change by whoever keeps them. Items that
   * can no longer land (their note is gone) are refused and say why; the rest are kept.
   */
  async function keep(principal, slate, choice, apply = applyPlan) {
    const actions = shownTo(await forSlate(slate._id), principal.userId)
    const nodes = slate.nodes || []
    // What comes along with what was picked, what can no longer land, and the saves it takes (suggestion-keep.mjs: a page
    // that shows a suggestion before it is kept works it out with the same code).
    const every = withItsDesign(chosen(actions, choice), nodes)
    const boardsPicked = every.filter(({ item }) => item.kind === 'board'), picked = every.filter(({ item }) => item.kind !== 'board')
    // A person approves on the slate: no agent keeps suggestions, its own or another agent's
    // (otherwise one token, or a prompt-injected client, could save another agent's work unreviewed).
    if (principal.kind === 'agent')
      throw problem(403, 'people_only', 'Only a person on the slate keeps what agents suggest (or lets an agent edit directly).')
    if (boardsPicked.length) {
      const boardsDone = await keepBoards(principal, slate, boardsPicked, choice)
      if (!picked.length) return boardsDone
      const notes = await keep(principal, { ...slate, revision: boardsDone.revision }, { ...choice, itemIds: picked.map(({ item }) => item.id) }, apply)
      return { ...notes, kept: [...boardsDone.kept, ...notes.kept], refused: [...boardsDone.refused, ...notes.refused] }
    }
    if (!picked.length) return { kept: [], refused: [], revision: slate.revision ?? 0, revisions: [] }
    const { landing, refused, batches, onSlate, pagesGoing } = planKeep(nodes, actions, picked)
    // (a card was compared before its change outside Slatebox was approved, which writes on it: asShown)
    refuseUnseen(new Set([...landing, ...refused].map(({ action }) => action)), new Set([...landing, ...refused].filter(({ item }) => !item.card).map(({ item }) => item.id)), choice.seen)
    for (const { item, why } of refused) Object.assign(item, { state: 'refused', reason: why, decidedAt: at() })
    let revision = slate.revision ?? 0
    const slateWas = { options: clone(slate.options) ?? {}, nodes }, recordWas = slateWas.options.infographic ?? null
    // Every revision this Keep was stored at: the page that asked draws each of them as its person's own step, and
    // any between them (a teammate's save) as someone else's.
    const revisions = []
    const by = await decider(principal)
    // The app that suggested it may be disconnected at this very moment (connections/forget.mjs): said before anything is
    // saved, so a suggestion on its way to the slate is not removed as one nobody kept.
    if (landing.length && forgetsOnEnd()) {
      for (const action of new Set(landing.map((entry) => entry.action))) {
        const keepingAt = at()
        const marked = await collection.updateOne({ _id: action._id }, { $set: { keepingAt }, $inc: { rev: 1 } })
        if (marked?.matchedCount === 0) throw problem(409, 'suggestion_gone', 'This suggestion is gone: the app that made it was disconnected.')
        Object.assign(action, { keepingAt, rev: (action.rev ?? 0) + 1 })
      }
    }
    // What this Keep saved before a later save of it failed: still settled below, then the error is thrown.
    let failed = null
    if (landing.length) {
      for (const { item } of landing) item.undo = undoOps(item, nodes)
      // A changed line's Undo goes back to the line as it is just before this Keep (another agent's change may be in it).
      const linesNow = linesById(nodes)
      for (const { was } of changedLines(landing.map(({ item }) => item))) was.association = clone(linesNow.get(was.association.id))
      // What someone put on a removed page since the agent suggested it goes with the page, and comes back with it on an Undo.
      const named = new Set(landing.filter(({ item }) => item.kind === 'remove').map(({ item }) => item.nodeId))
      for (const { item } of landing) {
        if (item.kind !== 'remove' || !pagesGoing.has(item.nodeId)) continue
        for (const node of nodes) if (isOnPage(node?.options, item.nodeId) && !named.has(nodeIdOf(node))) item.undo.push(...undoOps({ kind: 'remove', nodeId: nodeIdOf(node) }, nodes))
      }
      const first = landing[0].action
      for (const part of batches) {
        try {
          const items = part.filter(({ entry }) => entry).map(({ entry }) => entry.item)
          const orders = part.flatMap(({ operations }) => operations).map(({ changes }) => changes?.order)
          const message = items.length ? `Kept ${summarize(items)} from ${first.label}`
            : `${orders.includes('front') ? 'Brought the framed notes in front' : orders.includes('back') ? 'Put the page under its lines' : 'Kept the notes of a page in their places'}, from ${first.label}`
          const saved = await apply(principal, { ...slate, revision }, { message, operations: part.flatMap(({ operations }) => operations) }, {
            agentId: first.agentId, label: first.label, origin: first.origin, via: first.via, invitedBy: first.invitedBy, kept: true,
          })
          revision = saved.revision
          revisions.push(revision)
        } catch (error) {
          const since = revisions.length ? null : await decidedMeanwhile(landing, error)
          if (since === 'all') return { kept: [], refused: [], revision: slate.revision ?? 0, revisions: [] }
          failed = since ? problem(409, 'slate_changed', 'Somebody decided about some of this at the same moment. Look at what still waits, and press again.')
            : error?.code === 'slate_changed' ? problem(409, 'slate_changed', 'Somebody changed the slate at the same moment. Nothing is lost: press again.', { details: error.details }) : error
          break
        }
        for (const { entry } of part) if (entry) Object.assign(entry.item, { state: 'kept', decidedAt: at(), decidedBy: by.name, revision })
      }
    }
    // Only what was saved landed (a later save that failed leaves its items waiting).
    const savedLanding = landing.filter(({ item }) => item.state === 'kept')
    for (const action of new Set(failed ? [] : savedLanding.map((entry) => entry.action))) {
      const order = (action.front?.length || recordIn(action)) && !action.settingsUndo?.order ? orderBefore(nodes, [...(action.front ?? []), ...removedBy(action)]) : null
      if (!order) continue
      action.settingsUndo = { ...action.settingsUndo, order }
      await collection.updateOne({ _id: action._id }, { $set: { settingsUndo: action.settingsUndo } })
    }
    // Settings held with a kept action are saved now, once (claimed first, so two Keeps never save them twice).
    if (!failed) {
      for (const action of new Set(savedLanding.map(({ action }) => action))) {
        if (!Array.isArray(action.settings) || !action.settings.length || action.settingsApplied) continue
        const claimed = await collection.updateOne({ _id: action._id, settingsApplied: false }, { $set: { settingsApplied: true, updatedAt: at() }, $inc: { rev: 1 } })
        if (claimed?.matchedCount === 0) continue
        action.rev = (action.rev ?? 0) + 1
        try {
          // (a picture made since this was suggested goes along: infographics/hero.mjs)
          const then = recordIn(action) && recordWas ? batches.reduce((made, part) => applyPlanToJSON(made, { message: 'Kept', operations: part.flatMap(({ operations }) => operations) }, { userMessage: '', requireMatches: true }).slate, slateWas) : null
          const since = then && pictureMadeSince(slateWas, then, recordIn(action))
          const settings = since ? [...since.operations, ...action.settings.map((op) => (op.changes?.infographic ? { ...op, changes: { ...op.changes, infographic: since.record } } : op))] : action.settings
          const saved = await apply(principal, { ...slate, revision }, { message: `Kept the settings from ${action.label}`, operations: settings }, {
            agentId: action.agentId, label: action.label, origin: action.origin, via: action.via, invitedBy: action.invitedBy, kept: true,
          })
          revision = saved.revision
          revisions.push(revision)
          const held = action.settings.map(sizeIn).filter(Boolean).pop()
          // (an apply that does not say what it changed: from the slate as this Keep read it)
          const undone = held && sizeUndo(action, saved.space3d ?? { before: space3dOf(slate), after: mergeFields(space3dOf(slate), held) })
          const record = since?.record ?? recordIn(action)
          const lifts = (since?.operations ?? []).filter(({ changes }) => changes?.order === 'front').flatMap(({ target }) => target.ids)
          const was = lifts.length ? orderBefore(nodes, [...lifts, ...(action.front ?? []), ...removedBy(action)]) : null
          const now = was && applyPlanToJSON(then, { message: 'Kept', operations: since.operations }, { userMessage: '', requireMatches: true }).slate.nodes.map(nodeIdOf).filter((id) => was.includes(id))
          const back = { ...action.settingsUndo, ...(was && { order: was, orderIs: now }), ...undone?.settingsUndo, ...(record && { infographic: { before: recordWas, after: record } }), ...(since?.operations.length && { placed: placedBy(since.operations, then.nodes) }) }
          if (Object.keys(back).length) await collection.updateOne({ _id: action._id }, { $set: { settingsUndo: back } })
        } catch (error) {
          await collection.updateOne({ _id: action._id }, { $set: { settingsApplied: false, updatedAt: at() }, $inc: { rev: 1 } })
          action.rev += 1
          failed = error
          break
        }
      }
    }
    // What is on the slate after this save: a waiting line whose end is on neither it nor a waiting
    // new note can never land, so it is refused (instead of waiting, unseen, for ever).
    const after = new Set(onSlate)
    for (const { item } of savedLanding) if (item.kind === 'add') after.add(item.nodeId)
    for (const { item } of savedLanding) if (item.kind === 'remove') after.delete(item.nodeId)
    // (new notes still waiting in this agent's other answers count: a line may join one)
    for (const { item } of pendingOf(actions)) if (item.kind === 'add' && item.state === 'pending') after.add(item.nodeId)
    // Written over what is stored now (another person may have discarded meanwhile): what this Keep
    // saved is kept whatever the stored state, since it is on the slate.
    const decided = new Map([...savedLanding, ...refused].map(({ item }) => [item.id, item]))
    await settle(new Set([...savedLanding, ...refused].map(({ action }) => action)), (item) => {
      const mine = decided.get(item.id)
      if (mine?.state === 'kept') return keptAndLater(item, mine)
      if (mine && item.state === 'pending') return { ...item, ...pickDecision(mine) }
      return item
    }, after)
    // What was saved before the failure is this person's own all the same: the error names it too.
    if (failed && revisions.length) failed.details = { ...failed.details, revisions }
    if (failed) throw failed
    return { kept: savedLanding.map(({ action, item }) => ({ actionId: action._id, itemId: item.id })), refused: refused.map(({ action, item }) => ({ actionId: action._id, itemId: item.id, reason: item.reason })), revision, revisions }
  }

  // Boards a person agreed to delete: each taken off as their own delete would (boards-away), kept there for Undo.
  async function keepBoards(principal, slate, picked, choice) {
    refuseUnseen(new Set(picked.map(({ action }) => action)), new Set(picked.map(({ item }) => item.id)), choice.seen)
    const by = await decider(principal)
    let revision = slate.revision ?? 0
    for (const { item } of picked) {
      try {
        const gone = await boards().take({ slate, boardId: item.boardId, actor: principal, sure: true })
        revision = gone.revision
        Object.assign(item, { state: 'kept', away: gone.id, undo: [{ kind: 'board' }], decidedAt: at(), decidedBy: by.name, revision })
      } catch (error) {
        if (typeof error?.reason !== 'string') throw error
        Object.assign(item, { state: 'refused', reason: error.reason, decidedAt: at() })
      }
    }
    // Written over what is stored now: the one who deleted it keeps it whatever is stored; the board gone for somebody who
    // answered second is written only while it still waits, or Undo would have nothing to bring back.
    const mine = new Map(picked.map(({ item }) => [item.id, item]))
    await settle(new Set(picked.map(({ action }) => action)), (item) => {
      const own = mine.get(item.id)
      return own && (own.state === 'kept' || item.state === 'pending') ? { ...item, ...pickDecision(own) } : item
    })
    const stored = ({ action, item }) => action.items.find(({ id }) => id === item.id)?.state
    const named = (state) => picked.filter((entry) => entry.item.state === state && stored(entry) === state).map(({ action, item }) => ({ actionId: action._id, itemId: item.id, ...(item.reason && { reason: item.reason }) }))
    return { kept: named('kept'), refused: named('refused'), revision, revisions: [] }
  }

  /**
   * After a save that was refused: whether somebody else decided about these items while it ran ('all' of them, 'some'), or null.
   * Their Keep stands on the slate a moment before it is written on the actions, so it is looked for a few times.
   */
  async function decidedMeanwhile(landing, error) {
    if (!(error?.status < 500)) return null
    for (let look = 0; look < 6; look += 1) {
      if (look) await new Promise((resolve) => { setTimeout(resolve, 150) })
      const stored = await Promise.all([...new Set(landing.map(({ action }) => action._id))].map((_id) => collection.findOne({ _id })))
      const waiting = new Set(stored.flatMap((action) => action?.items ?? []).filter(({ state }) => state === 'pending').map(({ id }) => id))
      const left = landing.filter(({ item }) => waiting.has(item.id)).length
      if (left < landing.length) return left ? 'some' : 'all'
    }
    return null
  }

  /**
   * A kept item as it is written over what is stored now. A new note its agent changed while this Keep was saved is on the slate as
   * the person saw it: what the agent made of it since waits on as a change to that note.
   */
  function keptAndLater(item, mine) {
    const kept = { ...item, ...pickDecision(mine) }
    if (item.kind !== 'add' || item.state !== 'pending' || item.card || same(item.node, mine.node)) return kept
    const { changes, previous } = noteChanges(mine.node, item.node)
    return [{ ...kept, node: mine.node }, ...(Object.keys(changes).length ? [{ id: newId(), kind: 'update', state: 'pending', nodeId: item.nodeId, changes, previous }] : [])]
  }

  const pickDecision = (item) => Object.fromEntries(['association', 'state', 'reason', 'decidedAt', 'decidedBy', 'revision', 'undo', 'undoneBy', 'away'].filter((key) => item[key] !== undefined).map((key) => [key, item[key]]))

  /**
   * Writes decisions on actions without losing another person's: each action is written only if
   * nobody wrote it since it was read (its rev); otherwise it is read again and the decision made on
   * what is there now. decide(item) → the item as it should be (or several in its place). With `onSlate` (note ids on the
   * slate after this change), a waiting line whose end is neither there nor a waiting new note can
   * never land and is refused. more(action): other fields to write with it, from the action as it is now.
   */
  async function settle(actions, decide, onSlate = null, more = null) {
    for (const action of actions) {
      let current = action
      for (let attempt = 0; attempt < 8 && current; attempt++) {
        let items = current.items.flatMap((item) => decide(item))
        if (onSlate) {
          const waitingAdds = new Set(items.filter((item) => item.state === 'pending' && item.kind === 'add').map((item) => item.nodeId))
          items = items.map((item) => {
            if (item.state !== 'pending' || item.kind !== 'link') return item
            const ends = [item.association?.parentId ?? item.parentId, item.association?.childId]
            return ends.every((end) => onSlate.has(end) || waitingAdds.has(end)) ? item : { ...item, state: 'refused', reason: 'A note at its end is gone.', decidedAt: at() }
          })
        }
        items = settledLines(items)
        const result = await collection.updateOne({ _id: current._id, rev: current.rev ?? null }, { $set: { items, ...more?.(current), updatedAt: at(), rev: (current.rev ?? 0) + 1 }, ...(current.keepingAt && { $unset: { keepingAt: '' } }) })
        if (result?.matchedCount !== 0) {
          action.items = items
          break
        }
        current = await collection.findOne({ _id: action._id })
      }
    }
  }

  /**
   * Discard waiting items: nothing is saved; their ghosts go. A line to a discarded new note goes too.
   * withdraw: the agent is being removed from the slate (by its inviter or the slate's owner), so what
   * it has waiting goes, even an answer shown only to the person who asked (discarding shows nothing).
   */
  async function discard(principal, slate, choice, { withdraw = false } = {}) {
    const all = await forSlate(slate._id)
    const actions = withdraw && choice?.agentId ? all : shownTo(all, principal.userId)
    const picked = withWholeLines(withItsDesign(chosen(actions, choice), slate.nodes))
    const gone = new Set(picked.filter(({ item }) => item.kind === 'add').map(({ item }) => item.nodeId))
    const ids = new Set(picked.map(({ item }) => item.id))
    for (const entry of pendingOf(actions))
      if (entry.item.kind === 'link' && !ids.has(entry.item.id) && (gone.has(entry.item.association.parentId ?? entry.item.parentId) || gone.has(entry.item.association.childId))) {
        picked.push(entry)
        ids.add(entry.item.id)
      }
    const by = await decider(principal)
    // Only what still waits when written is discarded (a Keep at the same moment wins its notes).
    const done = new Set() // decided again on each attempt: only what the written attempt discarded
    const onSlate = new Set((slate.nodes || []).map((node) => node?.options?.id).filter(Boolean))
    for (const { item } of pendingOf(actions)) if (item.kind === 'add' && !ids.has(item.id)) onSlate.add(item.nodeId)
    await settle(new Set(picked.map(({ action }) => action)), (item) => {
      done.delete(item.id)
      if (!ids.has(item.id) || item.state !== 'pending') return item
      done.add(item.id)
      return { ...item, state: 'discarded', decidedAt: at(), decidedBy: by.name }
    }, onSlate)
    // A discarded photo is named by nothing once its action goes (a Keep that won it keeps it).
    await Promise.all([...new Set(picked.map((entry) => entry.action))].map((action) => holdFiles(action, action.items.filter((item) => done.has(item.id)))))
    // The agent is off the slate: its actions say so, and the roster drops it at once (edges A5, 2026-12-13: it stayed an
    // hour on its recent activity, so Remove looked like it did nothing). What it kept stays on the slate.
    if (withdraw && choice?.agentId) {
      for (const action of all.filter((doc) => doc.agentId === choice.agentId && !doc.agentRemovedAt))
        await collection.updateOne({ _id: action._id, slateId: slate._id }, { $set: { agentRemovedAt: at(), updatedAt: at() } })
    }
    return { discarded: picked.filter(({ item }) => done.has(item.id)).map(({ action, item }) => ({ actionId: action._id, itemId: item.id })) }
  }

  /** Every suggestion this agent made here that is still stored, oldest first, decided or not. */
  const suggestedBy = async (slateId, agentId) => (await forSlate(slateId)).filter((action) => action.agentId === agentId && action.mode === 'suggest')

  /**
   * Takes back one edit of an agent's own suggestions (its id: a fold's edit, or the action it made): the waiting items it
   * changed or withdrew are as they were before it, and what it newly suggested is discarded. Nothing is saved, and what a
   * person decided meanwhile stays. → how many items went back.
   */
  async function takeBack(principal, slate, { agentId, edit }) {
    const own = await suggestedBy(slate._id, agentId)
    const foldOf = (action) => (action.folds || []).find((fold) => fold.edit === edit)
    // a line that comes back needs a note at both ends: on the slate, waiting, or coming back with it
    const notes = new Set((slate.nodes || []).map(nodeIdOf))
    for (const { item } of pendingOf(own)) if (item.kind === 'add') notes.add(item.nodeId)
    for (const action of own) for (const { was } of foldOf(action)?.items || []) if (was.kind === 'add') notes.add(was.nodeId)
    let back = 0
    for (const action of own.filter(foldOf)) {
      const fold = foldOf(action)
      const was = new Map(fold.items.map((entry) => [entry.id, entry.was]))
      const gone = new Map() // decided again on each attempt, as in discard
      await settle([action], (item) => {
        gone.delete(item.id)
        if (!was.has(item.id) || !agentsOwn(item)) return item
        gone.set(item.id, item)
        return clone(was.get(item.id))
      }, notes, (current) => ({
        folds: (current.folds || []).filter((kept) => kept.edit !== edit),
        ...(fold.settings && current.settingsApplied === false && { settings: fold.settings.settings, settingsApplied: fold.settings.settingsApplied }),
      }))
      back += gone.size
      await holdFiles(action, [...gone.values()])
    }
    if (own.some((action) => action._id === edit)) {
      back += (await discard(principal, slate, { actionId: edit })).discarded.length
      await collection.updateOne({ _id: edit }, { $set: { takenBackAt: at() } })
    }
    return back
  }

  /**
   * Undo one action: its kept (or directly applied) items, each only as far as nobody changed it
   * since. Saved as one change. Answers what was undone and what was left, and why.
   * keepChanged: a note the action added stays too once anybody changed it or drew a line to it, and so
   * does a line somebody changed. A recipe's Undo this run (enterprise/server/recipes/run-undo.mjs) asks for it.
   * keepNotes: ids of notes to leave where they are (they carry comments, which would go with them).
   * commented: noteId → why it is not taken away (slate-access.mjs commentedNotes). It stays, with its page and its lines to
   * notes that are still there.
   * leave: ids of notes to leave exactly as they are, added or changed (somebody made them theirs).
   * dry: nothing is saved; answers the operations it would save, and which items.
   */
  async function undo(principal, slate, { actionId, skip = [], keepChanged = false, keepNotes = null, commented = null, leave = null, forPerson = false, dry = false }, apply = applyPlan) {
    const action = await collection.findOne({ _id: actionId, slateId: slate._id })
    if (!action || !visibleTo(action, principal.userId)) throw problem(404, 'not_found', 'There is no such agent action on this slate.')
    // An agent may take back its own work only, never another agent's or what a person kept of another's.
    // (forPerson: a host asked for its person, by that person's right: agent-suggestions.mjs undoAgentWork)
    if (principal.kind === 'agent' && !forPerson && action.agentId !== (await identify(principal, slate)).agentId)
      throw problem(403, 'people_only', 'Only a person on the slate undoes another agent\'s work.')
    // skip: items a host keeps as they are (an outside action's card: what it did elsewhere stays, so its record does too).
    const skipped = new Set(Array.isArray(skip) ? skip : [])
    const undoable = action.items.filter((item) => (item.state === 'kept' || item.state === 'applied') && Array.isArray(item.undo))
    const items = undoable.filter((item) => !skipped.has(item.id))
    if (!items.length && undoable.length) return { actionId, undone: [], left: [], revision: slate.revision ?? 0 }
    if (!items.length) throw problem(409, 'nothing_to_undo', 'Nothing of this action is on the slate to undo.')
    // (an action that deletes a board holds nothing else)
    if (items.every(({ kind }) => kind === 'board')) {
      if (dry) return { actionId, undone: items.map(({ id }) => id), kinds: items.map(({ kind }) => kind), left: [], operations: [], revision: slate.revision ?? 0 }
      const { name } = await decider(principal), undone = [], left = []
      let revision = slate.revision ?? 0
      for (const item of items) {
        try { revision = (await boards().back({ slate, id: item.away, actor: principal, anyone: true })).revision; undone.push(item.id) } catch (error) {
          if (typeof error?.reason !== 'string') throw error
          left.push({ itemId: item.id, reason: error.reason })
        }
      }
      if (undone.length) {
        await settle([action], (item) => (undone.includes(item.id) ? { ...item, state: 'undone', undoneBy: name, revision } : item))
        await collection.updateOne({ _id: action._id }, { $set: { undoneAt: at(), undoneBy: name } })
      }
      return { actionId, undone, left, revision }
    }
    const placed = action.settingsUndo?.placed ?? {}, { ops: placedOps, nodes } = placedBack(slate.nodes || [], placed)
    const notes = nodesById(nodes)
    const lines = linesById(nodes)
    const steps = placedOps.length ? [{ item: null, ops: placedOps }] : []
    const left = []
    // Last kept first: a line goes before the note it ends at. Removed notes come back first, in the order they were drawn, so
    // that words stay over their picture, and a page before the notes on it; an added page goes after them, since it takes
    // along what is still on it. A removed note's line waits for the note at its other end.
    const pageLast = ({ node }) => (node?.options?.page ? 1 : 0)
    const removed = items.filter(({ kind }) => kind === 'remove').sort((a, b) => pageLast(b) - pageLast(a))
    // A changed line goes back as one (its first half stands for both), as far as nobody changed it since.
    const changed = new Map(changedLines(items).flatMap((pair) => [[pair.was.id, pair], [pair.now.id, pair]]))
    // An added line goes first, then a changed one goes back, then a removed one comes back: the engine joins the same two
    // notes once, so a line whose place another took waits until that one is gone.
    const lineTurn = ({ id, kind }) => (changed.has(id) ? 1 : kind === 'link' ? 0 : kind === 'unlink' ? 2 : 3)
    const rest = items.filter(({ kind }) => kind !== 'remove').reverse().sort((a, b) => lineTurn(a) - lineTurn(b) || (a.kind === 'add' ? pageLast(a) : 0) - (b.kind === 'add' ? pageLast(b) : 0))
    const joined = ({ association, parentId }) => [association.parentId ?? parentId, association.childId].sort().join(' ')
    const added = new Set(items.filter(({ kind, nodeId }) => kind === 'add' && notes.has(nodeId)).map(({ nodeId }) => nodeId))
    const staying = new Map([...added].flatMap((id) => { const why = commented?.size ? talkedAbout(id, notes, commented) : null; return why ? [[id, why]] : [] }))
    const staysAt = (id) => notes.has(id) && (!added.has(id) || staying.has(id))
    // Which two notes each line joins, as this undo goes on: where one line is, another the same way is not drawn.
    const way = (line) => `${line.parentId} ${line.childId}`
    const joins = new Map([...lines].map(([id, line]) => [id, way(line)]))
    const linesBack = new Map()
    const there = new Set(notes.keys())
    for (const item of [...removed, ...rest]) {
      let ops = item.undo
      let why = null
      const line = changed.get(item.id)
      if (line) {
        if (item === line.was) continue
        const current = lines.get(item.association.id)
        const back = current ? lineStepOps(line.now.association, line.was.association, current) : []
        // (it can't go back to a note that is gone: the line stays as it is, and the rest of the answer is undone)
        const endGone = back.some(({ changes }) => [changes.fromNote, changes.toNote].some((id) => id && !there.has(id)))
        if (back.length && !endGone) {
          steps.push({ item: line.was, ops: back }, { item, ops: [] })
          for (const { changes } of back) joins.set(current.id, way({ parentId: changes.fromNote ?? current.parentId, childId: changes.toNote ?? current.childId }))
        }
        else for (const half of [line.now, line.was]) left.push({ itemId: half.id, reason: endGone ? 'The note the line went to before is no longer on the slate.' : current ? 'Someone changed the line since.' : 'The line is no longer on the slate.' })
        continue
      }
      // (a line that can't come back now: neither does the one that took its place go)
      const comesBack = item.kind === 'link' ? rest.find((one) => one.kind === 'unlink' && !changed.has(one.id) && joined(one) === joined(item) && !lines.has(one.association.id)) : null
      const stuck = item.kind === 'unlink' || comesBack ? undrawable((comesBack ?? item).undo, notes) : null
      if (stuck) {
        left.push({ itemId: item.id, reason: stuck })
        continue
      }
      if (item.kind === 'add' && placed[item.nodeId]?.gone && !notes.has(item.nodeId)) { steps.push({ item, ops: [] }); continue }
      if (item.kind === 'add' && !notes.has(item.nodeId)) why = 'The note is no longer on the slate.'
      else if (item.kind === 'add' && keepChanged && changedSince(item, notes.get(item.nodeId), lines, new Set(steps.map((done) => done.item?.association?.id))))
        why = 'Someone changed the note since.'
      else if (item.kind === 'add' && staying.has(item.nodeId)) why = staying.get(item.nodeId)
      else if (item.kind === 'add' && keepNotes?.includes(item.nodeId)) why = 'The note has comments.'
      const isLocked = notes.get(item.nodeId)?.options?.isLocked === true
      if (item.kind === 'add' && isLocked) why = 'The note is locked. Unlock it first.'
      if (onlyOrder(item)) continue // (below, with what lay in front of what)
      if (item.kind === 'update') {
        const note = notes.get(item.nodeId)
        if (!note) why = 'The note is no longer on the slate.'
        else {
          // Only the keys still as the agent left them go back; a key someone changed since stays.
          const current = writableNote(note)
          const back = { ...(ops[0]?.changes || {}) }
          // (kept after its page: it goes back to where it stood before the page took it along, as the page goes back too)
          const pageNow = notes.get(note.options.pageId), goes = pageNow && pageNow.options.isLocked !== true && !leave?.includes(note.options.pageId)
          const page = goes ? items.find((one) => one.kind === 'update' && one.nodeId === note.options.pageId && one.undo[0]?.changes) : null
          for (const key of page ? ['x', 'y'] : []) {
            const [from, to, read] = [page.undo[0].changes[key], page.changes[key], item.previous?.[key]]
            if (![from, to, read, back[key]].every(Number.isFinite) || !same(writableNote(pageNow)[key], to)) continue
            if (Math.abs(back[key] - read) >= 1 && Math.abs(back[key] - (read + to - from)) < 1) back[key] = read
          }
          for (const key of Object.keys(back)) {
            if (!Object.hasOwn(item.changes, key)) { // (a size its outline came with: undoOps)
              if (!back.shape || Math.abs(current[key] - back[key]) > 3) delete back[key]
            } else if (isMerged(key)) {
              // one field at a time: another's change to one leaves the others to this undo
              const { change } = stepFields(item.changes[key], back[key], current[key])
              if (change) back[key] = change
              else delete back[key]
            } else if (!same(current[key], item.changes[key]) && !(key === 'shape' && isOutlineOf(note, item))) delete back[key]
          }
          // (an outline sizes its note anew, by a unit or two: the size goes back after it)
          const size = back.shape?.d ? { width: back.width ?? current.width, height: back.height ?? current.height } : {}
          ops = Object.keys(back).length ? [...updateOps(item.nodeId, back), ...updateOps(item.nodeId, size)] : []
          if (!ops.length) why = 'Someone changed the note since.'
          else if (isLocked && back.locked !== false) why = 'The note is locked. Unlock it first.'
        }
      }
      if ((item.kind === 'add' || item.kind === 'update') && leave?.includes(item.nodeId)) why = 'Someone keeps the note as it is.'
      if (item.kind === 'remove' && notes.has(item.nodeId)) why = 'A note with this id is on the slate again.'
      if (item.kind === 'link' && !lines.has(item.association.id)) why = 'The line is no longer on the slate.'
      else if (item.kind === 'link' && [item.association.parentId ?? item.parentId, item.association.childId].some((id) => staying.has(id)) && [item.association.parentId ?? item.parentId, item.association.childId].every(staysAt)) why = 'A note at its end stays.'
      else if (item.kind === 'link' && keepChanged && !same(readConnector(lines.get(item.association.id)), readConnector(item.association))) why = 'Someone changed the line since.'
      if (item.kind === 'unlink' && (lines.has(item.association.id) || !notes.has(item.association.parentId ?? item.parentId) || !notes.has(item.association.childId)))
        why = 'The line or a note at its end changed since.'
      else if (item.kind === 'unlink' && [...joins.values()].includes(way({ ...item.association, parentId: item.association.parentId ?? item.parentId })))
        why = 'Another line joins these two notes now.'
      if (why || !ops.length) {
        left.push({ itemId: item.id, reason: why || 'Nothing to undo.' })
        continue
      }
      if (item.kind === 'remove') {
        // each line once, with the note that completes it
        const own = ops.filter((op) => op.kind !== 'connect_nodes')
        for (const op of ops) if (op.kind === 'connect_nodes' && !lines.has(op.ids[0])) linesBack.set(op.ids[0], op)
        for (const op of own) if (op.kind === 'add_nodes') op.ids.forEach((id) => there.add(id))
        const whole = [...linesBack.values()].filter((op) => there.has(op.from.ids[0]) && there.has(op.to.ids[0]))
        for (const op of whole) { linesBack.delete(op.ids[0]); lines.set(op.ids[0], op) }
        ops = [...own, ...whole]
      }
      if (item.kind === 'link') joins.delete(item.association.id)
      if (item.kind === 'unlink') joins.set(item.association.id, way({ ...item.association, parentId: item.association.parentId ?? item.parentId }))
      steps.push({ item, ops })
    }
    // The real size it brought goes back too, as far as nobody changed it since.
    const size = action.settingsUndo?.space3d
    const step = size ? stepFields(size.after, size.before, space3dOf(slate)) : null
    if (step?.change) steps.push({ item: null, ops: [{ kind: 'update_slate', changes: { space3d: step.change } }] })
    if (step?.left.length) left.push({ setting: 'space3d', reason: 'Someone changed the real size since.' })
    // So do the infographic's record, while it is the one this action brought, and what lay in front of what.
    const { infographic: record, order, orderIs } = action.settingsUndo ?? {}
    if (steps.length && record && same(slate.options?.infographic, record.after)) steps.push({ item: null, ops: [{ kind: 'update_slate', changes: { infographic: record.before } }] })
    const goes = new Set(steps.filter(({ item }) => item?.kind === 'add').map(({ item }) => item.nodeId))
    const laid = order ? orderBack(nodes.filter((node) => !goes.has(nodeIdOf(node))), order.filter((id) => !goes.has(id)), action.front ?? [], orderIs ?? null, steps.filter(({ item }) => item?.kind === 'remove').map(({ item }) => item.nodeId)) : []
    if (laid.length) steps.push({ item: items.find(onlyOrder) ?? null, ops: laid })
    let revision = slate.revision ?? 0
    if (dry) {
      const items = steps.map(({ item }) => item).filter(Boolean)
      return { actionId, undone: items.map((item) => item.id), kinds: items.map((item) => item.kind), left, operations: steps.flatMap(({ ops }) => ops), revision }
    }
    const undone = []
    if (steps.length) {
      // As a Keep is, in as few saves as the engine's most operations in one plan allow: a page comes back with all that was on it.
      const parts = [[]]
      const sizeOf = (part) => part.reduce((sum, { ops }) => sum + ops.length, 0)
      for (const { item, ops } of steps) {
        const last = parts.at(-1)
        if (last.length && sizeOf(last) + ops.length > KEEP_OPS_PER_SAVE) parts.push([])
        for (let from = 0; from === 0 || from < ops.length; from += KEEP_OPS_PER_SAVE) {
          if (from) parts.push([])
          const rest = from + KEEP_OPS_PER_SAVE < ops.length
          parts.at(-1).push({ item: rest ? null : item, ops: ops.slice(from, from + KEEP_OPS_PER_SAVE) })
        }
      }
      const by = await decider(principal)
      if (principal.kind === 'agent' && forPerson) by.name = `${(await identify(principal, slate)).label}, for ${by.name}`
      let failed = null
      for (const part of parts) {
        const saving = part.map(({ item }) => item).filter(Boolean)
        const whole = saving.length ? saving : steps.map(({ item }) => item).filter(Boolean)
        const sized = part.some(({ ops }) => ops.some(({ kind, changes }) => kind === 'update_slate' && changes?.space3d !== undefined))
        const what = [whole.length && (saving.length || !sized) && summarize(whole), sized && 'the real size'].filter(Boolean).join(' and ')
        try {
          const saved = await apply(principal, { ...slate, revision }, { message: `Undid ${action.label}: ${what}`, operations: part.flatMap(({ ops }) => ops) }, {
            agentId: action.agentId, label: action.label, origin: action.origin, undo: true,
          })
          revision = saved.revision
        } catch (error) {
          failed = error
          break
        }
        for (const item of saving) { Object.assign(item, { state: 'undone', undoneBy: by.name, revision }); undone.push(item) }
      }
      if (undone.length) {
        const back = new Map(undone.map((item) => [item.id, item.revision]))
        await settle([action], (item) => (back.has(item.id) ? { ...item, state: 'undone', undoneBy: by.name, revision: back.get(item.id) } : item))
      }
      // What was not saved is still kept, so Undo can be pressed again for the rest of it.
      if (failed) throw failed
      await collection.updateOne({ _id: action._id }, { $set: { undoneAt: at(), undoneBy: by.name, ...((step?.change || record || order) && { settingsUndo: null }) } })
    }
    return { actionId, undone: undone.map((item) => item.id), left, revision }
  }

  /**
   * New words (and a link) for a waiting new note, written by the host that made it: an outside
   * action's card says it was approved, done (with its link) or failed. card ({ id, state }) marks
   * the note as that card, so every screen draws Approve and Decline on it (Try again anyway when
   * its change may have been made). Only a note still waiting changes; every screen redraws its
   * ghost. → true when it changed.
   */
  async function retext(slate, { actionId, nodeId, text, link = null, card = null }) {
    const action = await collection.findOne({ _id: actionId, slateId: slate._id })
    if (!action) return false
    let changed = false
    await settle([action], (item) => {
      if (item.kind !== 'add' || item.nodeId !== nodeId || item.state !== 'pending' || !item.node?.options) return item
      changed = true
      const options = { ...item.node.options, text: String(text ?? '').slice(0, 2000) }
      if (link) options.link = { show: true, type: 'url', data: link }
      const mark = card && typeof card.id === 'string' && typeof card.state === 'string' ? { card: { id: card.id.slice(0, 64), state: card.state.slice(0, 16) } } : {}
      return { ...item, node: { ...item.node, options }, ...mark }
    })
    return changed
  }

  /** The actions on a slate, newest last: everything waiting, and each agent's recent activity. */
  async function list(slateId) {
    const actions = await forSlate(slateId)
    const perAgent = new Map()
    const shown = new Set()
    for (const action of [...actions].reverse()) {
      const n = perAgent.get(action.agentId) || 0
      const waiting = action.items.some((item) => item.state === 'pending')
      if (n >= SUGGESTION_LIMITS.activity && !waiting) continue
      perAgent.set(action.agentId, n + 1)
      shown.add(action._id)
    }
    return actions.filter((action) => shown.has(action._id))
  }

  /** Refuses (409) a Keep of what an agent has changed since its person's page showed it (choice.seen: waitingPrints). */
  async function asShown(slate, choice, userId) {
    const picked = chosen(shownTo(await forSlate(slate._id), userId), choice)
    refuseUnseen(new Set(picked.map(({ action }) => action)), new Set(picked.map(({ item }) => item.id)), choice.seen)
  }
  /** Whether this action is on the slate and shown only to someone else (onlyFor): to this person it is not there. */
  async function hiddenFrom(slateId, actionId, userId) {
    const action = typeof actionId === 'string' ? await collection.findOne({ _id: actionId, slateId }) : null
    return Boolean(action) && !visibleTo(action, userId)
  }

  /** The ghost ids an agent's pointer may point at on this slate (its waiting new notes). */
  async function ghostIds(slateId) {
    return pendingOf(await forSlate(slateId)).filter(({ item }) => item.kind === 'add').map(({ item }) => ghostIdOf(item.nodeId))
  }

  async function pause(slateId, paused, principal) {
    const by = await decider(principal)
    await controls.findOneAndUpdate({ _id: slateId }, { $set: { paused: Boolean(paused), pausedBy: paused ? by.name : null, pausedAt: paused ? at() : null } }, { upsert: true })
    return controlsOf(slateId)
  }

  // suggestOnly: a person put this agent back to suggesting. A missing entry is only the default, which nobody chose.
  async function setMode(slateId, agentId, mode, principal = null) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(agentId))) throw problem(400, 'invalid_request', 'agentId is the id list_suggestions gives.')
    const by = mode === 'direct' && principal ? (await decider(principal)).name : null
    await controls.findOneAndUpdate({ _id: slateId }, mode === 'direct'
      ? { $set: { ['modes.' + agentId]: 'direct', ['modeBy.' + agentId]: by }, $unset: { ['suggestOnly.' + agentId]: '' } }
      : { $set: { ['suggestOnly.' + agentId]: true }, $unset: { ['modes.' + agentId]: '', ['modeBy.' + agentId]: '' } }, { upsert: true })
    return controlsOf(slateId)
  }

  async function ensureIndexes() {
    await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 60 })
    await collection.createIndex({ slateId: 1, createdAt: 1 })
  }

  return { suggest, suggestBoard, boardApplied, applied, keep, discard, suggestedBy, takeBack, undo, retext, list, reader, hiddenFrom, asShown, ghostIds, controlsOf, modeOf, pause, setMode, agentsOf, maySetDirect, ensureIndexes, withOwnGhosts }
}
