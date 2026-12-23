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
import { CONNECTOR_STYLE_KEYS, NODE_KEYS, notePos, readConnector, readNote, readPhoto, readPhotoValue } from 'slateboxjs/operations'
import { problem } from '../actions/errors.mjs'
import { readWritableNote } from '../actions/note-write.mjs'
import { cleanStepText } from '../../imports/api/common/agent-label.mjs'
import { EXPIRY_SLACK_MS, uploadKeysIn } from '../common/upload-removal.mjs'

// The most operations one save takes: the engine's operationsPerPlan (slateboxjs/operations limits).
export const KEEP_OPS_PER_SAVE = 50

export const SUGGESTION_LIMITS = Object.freeze({
  itemsPerAction: 120,
  pendingPerSlate: 400, // waiting items on one slate, across agents
  keepDays: 7, // an action (and its undo) is kept this long, then deleted
  activity: 20, // actions per agent in its activity list
})
export const ITEM_KINDS = Object.freeze(['add', 'update', 'remove', 'link', 'unlink'])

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

// ---- reading a stored slate ------------------------------------------------------------------

function nodesById(nodes) {
  const map = new Map()
  for (const node of nodes || []) if (typeof nodeIdOf(node) === 'string') map.set(nodeIdOf(node), node)
  return map
}

// Every line on the slate, by id, each with the note that holds it.
function linesById(nodes) {
  const map = new Map()
  for (const node of nodes || [])
    for (const association of node?.relationships?.associations || [])
      if (association?.id) map.set(association.id, { ...association, parentId: association.parentId ?? nodeIdOf(node) })
  return map
}

const linesTouching = (nodes, nodeId) => [...linesById(nodes).values()].filter((line) => line.parentId === nodeId || line.childId === nodeId)

// ---- engine operations for an item -----------------------------------------------------------
// A kept item is saved as engine operations (slateboxjs/operations), so the save and every open
// canvas's replay of it agree. NODE_KEYS read the stored note; the rest are written as a change.

const PLACED_KEYS = new Set(['text', 'shape', 'x', 'y', 'width', 'height'])
// The fields add_nodes takes for a video note (slateboxjs/operations readMediaValue).
const MEDIA_KEYS = ['url', 'provider', 'id', 'hash', 'start', 'title', 'author', 'poster', 'posterWidth', 'posterHeight']

/**
 * A stored note read as operations write it. readNote gives a custom outline (a database's cylinder,
 * an architecture view's gateway) as "custom:<name>", which add_nodes and update_nodes refuse: they
 * take it as { name, d, fillRule } (and the shape pack's ref), so it is rebuilt from what the note
 * stores. Every other key is readNote's.
 */
export function writableNote(node) {
  // every key as an edit takes it back: artwork with its markup (note-write.mjs)
  const note = readWritableNote(node)
  if (typeof note.shape === 'string' && /^custom(:|$)/.test(note.shape)) {
    const options = node?.options || {}
    const d = String(options.vectorPath || '')
    if (/^\s*[Mm]/.test(d)) {
      const ref = options.shapeRef && typeof options.shapeRef === 'object' ? options.shapeRef : {}
      const { name: _name, ...rest } = ref
      note.shape = { name: String(ref.name || note.shape.slice(7) || 'custom'), d, fillRule: options.fillRule === 'evenodd' ? 'evenodd' : 'nonzero', ...(Object.keys(rest).length && { ref: rest }) }
    } else note.shape = null
  }
  return note
}

/** The operations that put this stored note on a slate, as it is (with its own id). */
export function addNoteOps(node) {
  const note = writableNote(node)
  const add = { kind: 'add_nodes', count: 1, ids: [note.id], text: note.text ?? '' }
  for (const key of ['shape', 'x', 'y', 'width', 'height']) if (note[key] !== null && note[key] !== undefined) add[key] = note[key]
  // A video note is added as its video (add_nodes media), which draws its poster and play button.
  const media = node?.options?.media
  if (media && typeof media === 'object' && typeof media.url === 'string') {
    add.media = Object.fromEntries(Object.entries(media).filter(([key, value]) => MEDIA_KEYS.includes(key) && value !== null && value !== undefined))
    // its caption is the video's title and its shape the player's frame: add_nodes takes neither
    delete add.text
    delete add.shape
  }
  // A photo note is added as its photo (add_nodes photo), which sets the picture, its size and its
  // fit. Without it the note lands as a plain rectangle and the stored photo is pointed at by nothing.
  // Only a photo add_nodes takes (an https address or the app's own stored copy): another picture
  // address would refuse the whole plan, so that note lands as it did before, without its picture.
  const photo = add.media ? null : readPhoto(node?.options)
  if (photo && readPhotoValue(photo).ok) {
    add.photo = photo
    // the picture is the whole note: add_nodes takes no words or shape with it
    delete add.text
    delete add.shape
  }
  const changes = {}
  for (const key of Object.keys(NODE_KEYS)) {
    if (PLACED_KEYS.has(key)) continue
    const value = note[key]
    if (value !== null && value !== undefined && value !== '') changes[key] = value
  }
  // A note whose picture is its whole face (a photo, or a video's poster): the add stores the fill the
  // picture sits on, and an open canvas draws a fill change by painting the note over its picture
  // (onNodeColorChanged: setColors fills the shape with the color, and the image pattern is gone), so a
  // kept photo note showed as a plain blue box until a reload drew it from the saved slate. The fill is
  // never seen under the picture: it is left out, and so is an opacity that is the default one (the
  // same package carries it).
  if (add.photo || add.media) {
    delete changes.backgroundColor
    if (changes.opacity === 1) delete changes.opacity
  }
  return Object.keys(changes).length ? [add, { kind: 'update_nodes', target: { ids: [note.id] }, changes }] : [add]
}

/** The note's keys that differ between two stored versions of it: { changes, previous } in engine keys. */
export function noteChanges(before, after) {
  const a = writableNote(before)
  const b = writableNote(after)
  const changes = {}
  const previous = {}
  for (const key of Object.keys(NODE_KEYS)) {
    if (same(a[key], b[key]) || b[key] === null || b[key] === undefined) continue
    changes[key] = b[key]
    previous[key] = a[key]
  }
  return { changes, previous }
}

const updateOps = (nodeId, changes) => (Object.keys(changes).length ? [{ kind: 'update_nodes', target: { ids: [nodeId] }, changes }] : [])

/** The operation that draws this stored line, with its own id and style. */
export function lineOps(line) {
  const read = readConnector(line)
  const style = {}
  for (const key of CONNECTOR_STYLE_KEYS) if (read[key] !== null && read[key] !== undefined) style[key] = read[key]
  return [{ kind: 'connect_nodes', from: { ids: [line.parentId] }, to: { ids: [line.childId] }, ids: [line.id], ...(Object.keys(style).length && { style }) }]
}
const unlinkOps = (lineId) => [{ kind: 'disconnect_nodes', connectionIds: [lineId] }]
const removeOps = (nodeId) => [{ kind: 'delete_nodes', target: { ids: [nodeId] } }]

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
  const count = (kind) => items.filter((item) => item.kind === kind).length
  const parts = []
  if (count('add')) parts.push(plural(count('add'), 'new note'))
  if (count('update')) parts.push(plural(count('update'), 'change'))
  if (count('remove')) parts.push(plural(count('remove'), 'removal'))
  if (count('link')) parts.push(plural(count('link'), 'line'))
  if (count('unlink')) parts.push(plural(count('unlink'), 'line removed', 'lines removed'))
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

// ---- applying items to a stored slate in memory (an agent building on its own suggestions) -----

/** The slate as the agent sees it: as stored, with its own waiting new notes and lines in it. */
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
  return out
}

// ---- slates that are deleted -----------------------------------------------------------------

/**
 * The slates are being deleted (a slate, or every slate of an account that is removed): what any
 * agent suggested on them goes too, kept items and all, and so do their agent controls. Nothing is
 * left to keep or undo on a slate that is gone, and a waiting photo's address would otherwise hold
 * its file in the store until the suggestion expired (upload-removal.mjs reads suggestions).
 * suggestions, controls: MongoDB driver collections (agentSuggestions, agentSlateControls).
 * release: optional (keys) -> the upload-removal queue. The files the removed suggestions name are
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
  if (keys.size) await release([...keys])
  return { removed: result?.deletedCount || 0 }
}

// ---- the store -------------------------------------------------------------------------------

// card: an outside action's card ({ id, state }): the canvas draws Approve and Decline on it, never Keep all.
const PUBLIC_ITEM_FIELDS = ['id', 'kind', 'state', 'nodeId', 'node', 'changes', 'previous', 'parentId', 'association', 'reason', 'decidedBy', 'card']

/** An action as a screen and an agent receive it: no account, token or run ids. */
export function publicAction(doc) {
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
    undoable: doc.items.some((item) => (item.state === 'kept' || item.state === 'applied') && item.undo?.length),
    undone: Boolean(doc.undoneAt),
    // its agent was removed from the slate (the roster drops it)
    ...(doc.agentRemovedAt && { agentRemoved: true }),
    // Shown only to the person who asked (onlyFor): their screen can say so.
    ...(doc.onlyFor && { onlyAsker: true }),
    items: doc.items.map((item) => {
      const out = {}
      for (const field of PUBLIC_ITEM_FIELDS) if (item[field] !== undefined) out[field] = item[field]
      // A note's full stored form is only needed while its ghost is drawn (or to show what went).
      if (item.state !== 'pending' && item.kind === 'add') delete out.node
      return out
    }),
  }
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

/**
 * The suggestion store. collection: actions (MongoDB driver). controls: one row per slate
 * ({ paused, modes: { agentId: 'direct' } }). identify(principal, slate): the agent's name on the
 * slate (presence.identify). applyPlan(principal, slate, plan, message, attribution): saves engine
 * operations through the edit path and answers { revision }. findName(userId): a person's first name.
 * presenceOwners(slateId): [{ agentId, ownerId }] of the agents working on the slate now (presence),
 * so an agent that has not suggested anything yet still has a known owner. release(keys, { notBefore }):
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
      await release([...keys], { notBefore: (Number.isFinite(expires) ? expires : at().getTime()) + EXPIRY_SLACK_MS })
    } catch {
      // never fails the caller
    }
  }

  const forSlate = (slateId) => collection.find({ slateId }, { sort: { createdAt: 1 } }).toArray()
  const pendingOf = (actions) => actions.flatMap((action) => action.items.filter((item) => item.state === 'pending').map((item) => ({ action, item })))

  async function controlsOf(slateId) {
    const row = await controls.findOne({ _id: slateId })
    return { paused: Boolean(row?.paused), pausedBy: row?.pausedBy ?? null, modes: { ...(row?.modes || {}) }, modeBy: { ...(row?.modeBy || {}) } }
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
   */
  async function suggest(principal, slate, { base, after, message, identity, settings = null }) {
    const who = identity || (await identify(principal, slate))
    const actions = await forSlate(slate._id)
    const own = actions.filter((action) => action.agentId === who.agentId)
    const ownAdds = new Map(pendingOf(own).filter(({ item }) => item.kind === 'add').map((entry) => [entry.item.nodeId, entry]))
    const touched = new Map() // action id -> action, the agent's earlier actions this edit changed
    const replaced = [] // { action, item }: what the agent's changes to its own waiting notes replaced
    const items = []
    for (const item of diffItems(base, after, newId)) {
      const earlier = item.nodeId && ownAdds.get(item.nodeId)
      if (earlier && item.kind === 'update') {
        const node = (after.nodes || []).find((n) => nodeIdOf(n) === item.nodeId)
        // the picture it replaces is named by nothing once the action goes
        replaced.push({ action: earlier.action, item: { node: earlier.item.node } })
        earlier.item.node = { options: clone(node.options), relationships: { associations: [] } }
        touched.set(earlier.action._id, earlier.action)
        continue
      }
      if (earlier && item.kind === 'remove') {
        Object.assign(earlier.item, { state: 'discarded', reason: 'withdrawn', decidedAt: at() })
        for (const { item: line } of pendingOf(own))
          if (line.kind === 'link' && (line.parentId === item.nodeId || line.association?.childId === item.nodeId))
            Object.assign(line, { state: 'discarded', reason: 'withdrawn', decidedAt: at() })
        touched.set(earlier.action._id, earlier.action)
        continue
      }
      items.push(item)
    }
    if (items.length > SUGGESTION_LIMITS.itemsPerAction)
      throw problem(413, 'too_many_suggestions', `One edit suggests at most ${SUGGESTION_LIMITS.itemsPerAction} changes. Split it into smaller edits.`)
    if (pendingOf(actions).length + items.length > SUGGESTION_LIMITS.pendingPerSlate)
      throw problem(429, 'suggestions_waiting', 'This slate has too many suggestions waiting. Ask someone on it to keep or discard some first.')
    // Held settings that come with changes to the agent's own waiting notes only replace that action's.
    const heldOn = !items.length && Array.isArray(settings) && settings.length ? [...touched.values()].pop() : null
    await Promise.all([...touched.values()].map(async (action) => {
      const held = action === heldOn ? { settings, settingsApplied: false } : {}
      await collection.updateOne({ _id: action._id }, { $set: { items: action.items, ...held, updatedAt: at() }, $inc: { rev: 1 } })
      await holdFiles(action, [...action.items, ...replaced.filter((entry) => entry.action === action).map((entry) => entry.item)])
    }))
    if (!items.length) return { action: null, items: [], changedEarlier: touched.size > 0 }
    const doc = {
      _id: newId(),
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
      // Slate settings held with the suggestion (an infographic's record, a person's propose of a background):
      // saved only when a person keeps a note of it, never on discard (docs/infographics-contract.md §5.2).
      ...(Array.isArray(settings) && settings.length && { settings, settingsApplied: false }),
      ...(principal.onlyOwnerSees === true && typeof principal.userId === 'string' && { onlyFor: principal.userId }),
      createdAt: stamp(),
      updatedAt: at(),
      expiresAt: expiry(principal),
    }
    await collection.insertOne(doc)
    await holdFiles(doc, items)
    return { action: doc, items, changedEarlier: touched.size > 0 }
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
      createdAt: stamp(), updatedAt: at(), expiresAt: expiry(),
    }
    await collection.insertOne(doc)
    // A picture this edit removed or replaced (its undo names it) or added is held past the action.
    await holdFiles(doc, items)
    return doc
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
        return updateOps(item.nodeId, Object.fromEntries(Object.keys(item.changes).map((key) => [key, current[key]]).filter(([, value]) => value !== null && value !== undefined)))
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

  // Whether an item can still land on the slate as it is now, and why not.
  function refusal(item, nodes, adding) {
    const notes = nodesById(nodes)
    const has = (id) => notes.has(id) || adding.has(id)
    switch (item.kind) {
      case 'add':
        return notes.has(item.nodeId) ? 'A note with this id is already on the slate.' : null
      case 'update':
      case 'remove':
        return notes.has(item.nodeId) ? null : 'The note is no longer on the slate.'
      case 'link':
        if (linesById(nodes).has(item.association.id)) return 'The line is already on the slate.'
        return has(item.association.parentId ?? item.parentId) && has(item.association.childId) ? null : 'A note at one end of the line is no longer on the slate.'
      case 'unlink':
        return linesById(nodes).has(item.association.id) ? null : 'The line is no longer on the slate.'
      default:
        return 'Unknown suggestion.'
    }
  }

  const ORDER = { add: 0, update: 1, link: 2, unlink: 3, remove: 4 }
  function forwardOps(item) {
    switch (item.kind) {
      case 'add': return addNoteOps(item.node)
      case 'update': return updateOps(item.nodeId, item.changes)
      case 'remove': return removeOps(item.nodeId)
      case 'link': return lineOps(item.association)
      case 'unlink': return unlinkOps(item.association.id)
      default: return []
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

  const decider = async (principal) => ({ userId: principal.userId, name: await findName(principal.userId).catch(() => 'Someone'), kind: principal.kind })

  /**
   * Keep waiting items: saved through the edit path as one change by whoever keeps them. Items that
   * can no longer land (their note is gone) are refused and say why; the rest are kept.
   */
  async function keep(principal, slate, choice, apply = applyPlan) {
    const actions = shownTo(await forSlate(slate._id), principal.userId)
    let picked = chosen(actions, choice)
    // A kept line brings the waiting new notes at its ends (of any action of the same agent).
    const pendingAdds = new Map(pendingOf(actions).filter(({ item }) => item.kind === 'add').map((entry) => [entry.item.nodeId, entry]))
    const ids = new Set(picked.map(({ item }) => item.id))
    for (const { action, item } of [...picked]) {
      if (item.kind !== 'link') continue
      for (const end of [item.association.parentId ?? item.parentId, item.association.childId]) {
        const add = pendingAdds.get(end)
        if (add && add.action.agentId === action.agentId && !ids.has(add.item.id)) {
          picked.push(add)
          ids.add(add.item.id)
        }
      }
    }
    // A kept note brings the waiting lines of the same agent whose both ends are then on the slate
    // (a line is kept when both its ends are kept; it goes with either end when one is discarded).
    const onSlate = new Set((slate.nodes || []).map((node) => node?.options?.id).filter(Boolean))
    const keptAdds = new Set(picked.filter(({ item }) => item.kind === 'add').map(({ item }) => item.nodeId))
    if (keptAdds.size) {
      const agents = new Set(picked.map(({ action }) => action.agentId))
      for (const entry of pendingOf(actions)) {
        const { action, item } = entry
        if (item.kind !== 'link' || ids.has(item.id) || !agents.has(action.agentId)) continue
        const ends = [item.association.parentId ?? item.parentId, item.association.childId]
        if (!ends.some((end) => keptAdds.has(end))) continue
        if (ends.every((end) => keptAdds.has(end) || onSlate.has(end))) {
          picked.push(entry)
          ids.add(item.id)
        }
      }
    }
    // A kept note brings the waiting note of the same agent drawn around it (a frame, such as a
    // recipe's "In this project"), so the frame lands first and is drawn behind the notes inside it,
    // however the notes are kept (one by one, or with Keep all).
    const boxOf = (node) => {
      const n = readNote(node)
      return [n.x, n.y, n.width, n.height].every(Number.isFinite) ? n : null
    }
    const around = (outer, inner) => outer && inner && outer.width * outer.height > inner.width * inner.height &&
      outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height
    for (const kept of picked.filter(({ item }) => item.kind === 'add')) {
      const inner = boxOf(kept.item.node)
      for (const entry of pendingOf(actions)) {
        if (entry.item.kind !== 'add' || ids.has(entry.item.id) || entry.action.agentId !== kept.action.agentId) continue
        if (around(boxOf(entry.item.node), inner)) {
          picked.push(entry)
          ids.add(entry.item.id)
        }
      }
    }
    // A person approves on the slate: no agent keeps suggestions, its own or another agent's
    // (otherwise one token, or a prompt-injected client, could save another agent's work unreviewed).
    if (principal.kind === 'agent')
      throw problem(403, 'people_only', 'Only a person on the slate keeps what agents suggest (or lets an agent edit directly).')
    if (!picked.length) return { kept: [], refused: [], revision: slate.revision ?? 0, revisions: [] }
    // new notes largest first: a frame is added (and drawn) before the notes it holds
    const area = ({ item }) => {
      const b = item.kind === 'add' ? boxOf(item.node) : null
      return b ? b.width * b.height : 0
    }
    picked = picked.sort((a, b) => ORDER[a.item.kind] - ORDER[b.item.kind] || area(b) - area(a))
    const nodes = slate.nodes || []
    const adding = new Set(picked.filter(({ item }) => item.kind === 'add').map(({ item }) => item.nodeId))
    const refused = []
    const landing = []
    for (const entry of picked) {
      const why = refusal(entry.item, nodes, adding)
      if (why) {
        refused.push(entry)
        if (entry.item.kind === 'add') adding.delete(entry.item.nodeId)
        Object.assign(entry.item, { state: 'refused', reason: why, decidedAt: at() })
      } else landing.push(entry)
    }
    let revision = slate.revision ?? 0
    // Every revision this Keep was stored at: the page that asked draws each of them as its person's own step, and
    // any between them (a teammate's save) as someone else's.
    const revisions = []
    const by = await decider(principal)
    // What this Keep saved before a later save of it failed: still settled below, then the error is thrown.
    let failed = null
    if (landing.length) {
      for (const { item } of landing) item.undo = undoOps(item, nodes)
      // A new note kept around notes already on the slate (a frame kept on its own, after the notes it
      // holds): those notes come in front of it, in their own order, so the frame is drawn behind them.
      const landingIds = new Set(landing.filter(({ item }) => item.kind === 'add' || item.kind === 'remove').map(({ item }) => item.nodeId))
      const enclosed = new Set()
      for (const { item } of landing) {
        if (item.kind !== 'add') continue
        const outer = boxOf(item.node)
        for (const node of nodes) {
          const id = node?.options?.id
          if (!id || landingIds.has(id) || enclosed.has(id)) continue
          const inner = boxOf(node)
          if (inner && !inner.locked && around(outer, inner)) enclosed.add(id)
        }
      }
      const first = landing[0].action
      // The engine takes at most KEEP_OPS_PER_SAVE operations in one plan, and an agent's answer (a
      // recipe's first diagram: 31 notes and 19 lines) can hold more: it is saved in as few saves as
      // that allows, in order (new notes before the lines that join them), never splitting an item.
      const batches = []
      let batch = []
      let size = 0
      for (const entry of landing) {
        const operations = forwardOps(entry.item)
        if (batch.length && size + operations.length > KEEP_OPS_PER_SAVE) {
          batches.push(batch)
          batch = []
          size = 0
        }
        batch.push({ entry, operations })
        size += operations.length
      }
      if (batch.length) batches.push(batch)
      // The enclosed notes come in front after the last save that adds a note (in it when it has room).
      if (enclosed.size) {
        const front = { kind: 'update_nodes', target: { ids: [...enclosed] }, changes: { order: 'front' } }
        const last = batches[batches.length - 1]
        if (size + 1 <= KEEP_OPS_PER_SAVE) last.push({ entry: null, operations: [front] })
        else batches.push([{ entry: null, operations: [front] }])
      }
      for (const part of batches) {
        try {
          const items = part.filter(({ entry }) => entry).map(({ entry }) => entry.item)
          const message = items.length ? `Kept ${summarize(items)} from ${first.label}` : `Brought the framed notes in front, from ${first.label}`
          const saved = await apply(principal, { ...slate, revision }, { message, operations: part.flatMap(({ operations }) => operations) }, {
            agentId: first.agentId, label: first.label, origin: first.origin, via: first.via, invitedBy: first.invitedBy, kept: true,
          })
          revision = saved.revision
          revisions.push(revision)
        } catch (error) {
          failed = error
          break
        }
        for (const { entry } of part) if (entry) Object.assign(entry.item, { state: 'kept', decidedAt: at(), decidedBy: by.name, revision })
      }
    }
    // Only what was saved landed (a later save that failed leaves its items waiting).
    const savedLanding = landing.filter(({ item }) => item.state === 'kept')
    // Settings held with a kept action are saved now, once (claimed first, so two Keeps never save them twice).
    if (!failed) {
      for (const action of new Set(savedLanding.map(({ action }) => action))) {
        if (!Array.isArray(action.settings) || !action.settings.length || action.settingsApplied) continue
        const claimed = await collection.updateOne({ _id: action._id, settingsApplied: false }, { $set: { settingsApplied: true, updatedAt: at() }, $inc: { rev: 1 } })
        if (claimed?.matchedCount === 0) continue
        action.rev = (action.rev ?? 0) + 1
        try {
          const saved = await apply(principal, { ...slate, revision }, { message: `Kept the settings from ${action.label}`, operations: action.settings }, {
            agentId: action.agentId, label: action.label, origin: action.origin, via: action.via, invitedBy: action.invitedBy, kept: true,
          })
          revision = saved.revision
          revisions.push(revision)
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
      if (mine?.state === 'kept') return { ...item, ...pickDecision(mine) }
      if (mine && item.state === 'pending') return { ...item, ...pickDecision(mine) }
      return item
    }, after)
    // What was saved before the failure is this person's own all the same: the error names it too.
    if (failed && revisions.length) failed.details = { ...failed.details, revisions }
    if (failed) throw failed
    return { kept: savedLanding.map(({ action, item }) => ({ actionId: action._id, itemId: item.id })), refused: refused.map(({ action, item }) => ({ actionId: action._id, itemId: item.id, reason: item.reason })), revision, revisions }
  }

  const pickDecision = (item) => Object.fromEntries(['state', 'reason', 'decidedAt', 'decidedBy', 'revision', 'undo', 'undoneBy'].filter((key) => item[key] !== undefined).map((key) => [key, item[key]]))

  /**
   * Writes decisions on actions without losing another person's: each action is written only if
   * nobody wrote it since it was read (its rev); otherwise it is read again and the decision made on
   * what is there now. decide(item) → the item as it should be. With `onSlate` (note ids on the
   * slate after this change), a waiting line whose end is neither there nor a waiting new note can
   * never land and is refused.
   */
  async function settle(actions, decide, onSlate = null) {
    for (const action of actions) {
      let current = action
      for (let attempt = 0; attempt < 8 && current; attempt++) {
        let items = current.items.map((item) => decide(item))
        if (onSlate) {
          const waitingAdds = new Set(items.filter((item) => item.state === 'pending' && item.kind === 'add').map((item) => item.nodeId))
          items = items.map((item) => {
            if (item.state !== 'pending' || item.kind !== 'link') return item
            const ends = [item.association?.parentId ?? item.parentId, item.association?.childId]
            return ends.every((end) => onSlate.has(end) || waitingAdds.has(end)) ? item : { ...item, state: 'refused', reason: 'A note at its end is gone.', decidedAt: at() }
          })
        }
        const result = await collection.updateOne({ _id: current._id, rev: current.rev ?? null }, { $set: { items, updatedAt: at(), rev: (current.rev ?? 0) + 1 } })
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
    const picked = chosen(actions, choice)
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

  /**
   * Undo one action: its kept (or directly applied) items, each only as far as nobody changed it
   * since. Saved as one change. Answers what was undone and what was left, and why.
   */
  async function undo(principal, slate, { actionId, skip = [] }, apply = applyPlan) {
    const action = await collection.findOne({ _id: actionId, slateId: slate._id })
    if (!action || !visibleTo(action, principal.userId)) throw problem(404, 'not_found', 'There is no such agent action on this slate.')
    // An agent may take back its own work only, never another agent's or what a person kept of another's.
    if (principal.kind === 'agent' && action.agentId !== (await identify(principal, slate)).agentId)
      throw problem(403, 'people_only', 'Only a person on the slate undoes another agent\'s work.')
    // skip: items a host keeps as they are (an outside action's card: what it did elsewhere stays, so its record does too).
    const skipped = new Set(Array.isArray(skip) ? skip : [])
    const undoable = action.items.filter((item) => (item.state === 'kept' || item.state === 'applied') && Array.isArray(item.undo))
    const items = undoable.filter((item) => !skipped.has(item.id))
    if (!items.length && undoable.length) return { actionId, undone: [], left: [], revision: slate.revision ?? 0 }
    if (!items.length) throw problem(409, 'nothing_to_undo', 'Nothing of this action is on the slate to undo.')
    const nodes = slate.nodes || []
    const notes = nodesById(nodes)
    const lines = linesById(nodes)
    const operations = []
    const undone = []
    const left = []
    // Last kept first: a line goes before the note it ends at.
    for (const item of [...items].reverse()) {
      let ops = item.undo
      let why = null
      if (item.kind === 'add' && !notes.has(item.nodeId)) why = 'The note is no longer on the slate.'
      if (item.kind === 'update') {
        const note = notes.get(item.nodeId)
        if (!note) why = 'The note is no longer on the slate.'
        else {
          // Only the keys still as the agent left them go back; a key someone changed since stays.
          const current = writableNote(note)
          const back = { ...(ops[0]?.changes || {}) }
          for (const key of Object.keys(back)) if (!same(current[key], item.changes[key])) delete back[key]
          ops = updateOps(item.nodeId, back)
          if (!ops.length) why = 'Someone changed the note since.'
        }
      }
      if (item.kind === 'remove' && notes.has(item.nodeId)) why = 'A note with this id is on the slate again.'
      if (item.kind === 'link' && !lines.has(item.association.id)) why = 'The line is no longer on the slate.'
      if (item.kind === 'unlink' && (lines.has(item.association.id) || !notes.has(item.association.parentId ?? item.parentId) || !notes.has(item.association.childId)))
        why = 'The line or a note at its end changed since.'
      if (why || !ops.length) {
        left.push({ itemId: item.id, reason: why || 'Nothing to undo.' })
        continue
      }
      operations.push(...ops)
      undone.push(item)
    }
    let revision = slate.revision ?? 0
    if (operations.length) {
      const saved = await apply(principal, slate, { message: `Undid ${action.label}: ${summarize(undone)}`, operations }, {
        agentId: action.agentId, label: action.label, origin: action.origin, undo: true,
      })
      revision = saved.revision
      const by = await decider(principal)
      const back = new Set(undone.map((item) => item.id))
      for (const item of undone) Object.assign(item, { state: 'undone', undoneBy: by.name, revision })
      await settle([action], (item) => (back.has(item.id) ? { ...item, state: 'undone', undoneBy: by.name, revision } : item))
      await collection.updateOne({ _id: action._id }, { $set: { undoneAt: at(), undoneBy: by.name } })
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

  async function setMode(slateId, agentId, mode, principal = null) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(agentId))) throw problem(400, 'invalid_request', 'agentId is the id list_suggestions gives.')
    const by = mode === 'direct' && principal ? (await decider(principal)).name : null
    await controls.findOneAndUpdate({ _id: slateId }, mode === 'direct'
      ? { $set: { ['modes.' + agentId]: 'direct', ['modeBy.' + agentId]: by } }
      : { $unset: { ['modes.' + agentId]: '', ['modeBy.' + agentId]: '' } }, { upsert: true })
    return controlsOf(slateId)
  }

  async function ensureIndexes() {
    await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 60 })
    await collection.createIndex({ slateId: 1, createdAt: 1 })
  }

  return { suggest, applied, keep, discard, undo, retext, list, reader, hiddenFrom, ghostIds, controlsOf, modeOf, pause, setMode, agentsOf, maySetDirect, ensureIndexes, withOwnGhosts }
}
