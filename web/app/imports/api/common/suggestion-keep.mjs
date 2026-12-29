// What keeping an agent's suggestion does to a slate, worked out in one place: the operations a waiting item is saved as,
// what comes with the items a person picked, what can no longer land and why, and the saves it takes, in order. The
// server's Keep (server/agents/suggestions.mjs) saves what planKeep gives, and a page that shows a suggestion before it
// is kept (3D: solids/suggested.mjs) applies the same operations to its own copy (keptSlate), so what a person is shown is
// what Keep stores. Pure: no Meteor, no database.
import { CONNECTOR_STYLE_KEYS, NODE_KEYS, applyPlanToJSON, readConnector, readNote, readPhoto, readPhotoValue } from 'slateboxjs/operations'
import { INFOGRAPHIC_PREFIX } from './infographics/prefix.mjs'
import { readWritableNote } from './note-write.mjs'
import { COLORS_STAY, PLACE_STAYS, WORDS_STAY } from './suggestion-view.mjs'

// The most operations one save takes: the engine's operationsPerPlan (slateboxjs/operations limits).
export const KEEP_OPS_PER_SAVE = 50

const nodeIdOf = (node) => node?.options?.id

// ---- reading a stored slate ------------------------------------------------------------------

export function nodesById(nodes) {
  const map = new Map()
  for (const node of nodes || []) if (typeof nodeIdOf(node) === 'string') map.set(nodeIdOf(node), node)
  return map
}

// Every line on the slate, by id, each with the note that holds it.
export function linesById(nodes) {
  const map = new Map()
  for (const node of nodes || [])
    for (const association of node?.relationships?.associations || [])
      if (association?.id) map.set(association.id, { ...association, parentId: association.parentId ?? nodeIdOf(node) })
  return map
}

// ---- engine operations for an item -----------------------------------------------------------
// A kept item is saved as engine operations (slateboxjs/operations), so the save and every open
// canvas's replay of it agree. NODE_KEYS read the stored note; the rest are written as a change.

const PLACED_KEYS = new Set(['text', 'shape', 'x', 'y', 'width', 'height'])
// The fields add_nodes takes for a video note (slateboxjs/operations readMediaValue).
const MEDIA_KEYS = ['url', 'provider', 'id', 'hash', 'start', 'title', 'author', 'poster', 'posterWidth', 'posterHeight']

/** A stored note read as operations write it: its own outline and its artwork's markup with it (note-write.mjs). */
export const writableNote = readWritableNote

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
  // (a new note is not locked: said all the same, the canvas unlocks it, which selects a note nobody picked)
  if (changes.locked === false) delete changes.locked
  // Any other note that shows a picture gets it back with its words and shape.
  if (!add.photo && !add.media && note.photo) changes.photo = note.photo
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

export const updateOps = (nodeId, changes) => (Object.keys(changes).length ? [{ kind: 'update_nodes', target: { ids: [nodeId] }, changes }] : [])

/** The operation that draws this stored line, with its own id and style. */
export function lineOps(line) {
  const read = readConnector(line)
  const style = {}
  for (const key of CONNECTOR_STYLE_KEYS) if (read[key] !== null && read[key] !== undefined) style[key] = read[key]
  return [{ kind: 'connect_nodes', from: { ids: [line.parentId] }, to: { ids: [line.childId] }, ids: [line.id], ...(Object.keys(style).length && { style }) }]
}
/** Why these operations can't draw their lines, or null: the engine passes over a line that starts at a locked note, without a word. */
export const undrawable = (ops, notes) => (ops.some((op) => op.kind === 'connect_nodes' && op.from.ids.some((id) => notes.get(id)?.options?.isLocked === true)) ? 'The note the line starts from is locked. Unlock it first.' : null)
export const unlinkOps = (lineId) => [{ kind: 'disconnect_nodes', connectionIds: [lineId] }]

// A line an agent changes waits as two items under the line's one id: the line as it was (unlink) and, right after it, as
// it becomes (link). They are one choice and one change of the line, never a removal and a new line.

/** The changed lines among these items: [{ was: the unlink item, now: the link item }]. */
export const changedLines = (items) => items.flatMap((was, i) => {
  const now = items[i + 1]
  return was.kind === 'unlink' && now?.kind === 'link' && was.association?.id && was.association.id === now.association?.id ? [{ was, now }] : []
})

/** What was picked, with the other half of each changed line that waits. picked: [{ action, item }] */
export function withWholeLines(picked) {
  const ids = new Set(picked.map(({ item }) => item.id)), more = []
  for (const action of new Set(picked.map((entry) => entry.action)))
    for (const { was, now } of changedLines(action.items)) {
      if (was.state !== 'pending' || now.state !== 'pending' || ids.has(was.id) === ids.has(now.id)) continue
      more.push({ action, item: ids.has(was.id) ? now : was })
    }
  return [...picked, ...more]
}

/** These items with each changed line settled as one: where one half is decided (the note at its new end was discarded), so is the other. */
export function settledLines(items) {
  const done = new Map()
  for (const { was, now } of changedLines(items)) {
    if ((was.state === 'pending') === (now.state === 'pending')) continue
    const [waits, by] = was.state === 'pending' ? [was, now] : [now, was]
    done.set(waits.id, { ...waits, state: by.state === 'discarded' ? 'discarded' : 'refused', reason: by.reason ?? LINE_STAYS, decidedAt: by.decidedAt, ...(by.decidedBy && { decidedBy: by.decidedBy }) })
  }
  return done.size ? items.map((item) => done.get(item.id) ?? item) : items
}
const LINE_STAYS = 'The change to this line was not kept, so the line stays.'

// What the canvas draws where a line has no value of its own (slateboxjs core/Connector.ts). No edit gives a line "none"
// back, and drawing it anew would lose its pinned ends and what else it holds: an Undo writes what it was drawn with.
const LINE_DRAWN = { label: '', lineColor: '#333333', lineWidth: 3, lineOpacity: 1, lineType: 'bezier', lineCurveType: 'cubic', lineCurviness: 0.3, lineDash: 'solid', labelPosition: 0.5, labelFontSize: 13, showParentArrow: false, showChildArrow: true }

/**
 * The operations that take a line from one reading of it to another: only what differs, so what somebody else changed on
 * the line stays. current: the line as it is on the slate; with it, only what is still as `from` has it goes.
 */
export function lineStepOps(from, to, current = null) {
  const a = readConnector(from), b = readConnector(to), c = current && readConnector(current)
  const same = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null)
  const steps = (key) => !same(a[key], b[key]) && (!c || same(c[key], a[key]))
  const changes = {}
  for (const key of CONNECTOR_STYLE_KEYS) if (steps(key)) changes[key] = b[key] ?? LINE_DRAWN[key]
  if (steps('from') && b.from) changes.fromNote = b.from
  if (steps('to') && b.to) changes.toNote = b.to
  if (steps('toPoint') && b.toPoint) changes.toPoint = b.toPoint
  // (an end left at a point is neither pinned nor following)
  const follows = (read, end) => read[end] ?? 'follow'
  for (const end of ['fromEnd', 'toEnd']) {
    if (same(follows(a, end), follows(b, end)) || (c && !same(follows(c, end), follows(a, end))) || (end === 'toEnd' && changes.toPoint)) continue
    changes[end] = follows(b, end)
  }
  if (!Object.keys(changes).length) return []
  return [{ kind: 'update_connections', connectionIds: [from.id], changes }]
}
export const removeOps = (nodeId) => [{ kind: 'delete_nodes', target: { ids: [nodeId] } }]

/** Whether a note (its stored options) is part of this page of a design. */
export const isOnPage = (options, pageId) => !options?.page && options?.pageId === pageId

const WROTE_IN = 'Someone changed the words in a note since, so it stays.'
const WROTE_ON = 'Someone changed words on this page since, so the page stays.'
// Whether what stands in this note now (now: as writableNote reads it) is what an agent left there, kept by a person or written directly.
// (words when they are the very same, a place or a color when it looks the same)
const leftIn = (key, nodeId, now, actions) => actions.some(({ items }) => items.some((one) => {
  if (one.nodeId !== nodeId || !['kept', 'applied'].includes(one.state)) return false
  if (key === 'text') return (one.changes ?? one.node?.options)?.text === now.text
  const left = one.changes ?? (one.node ? writableNote(one.node) : {})
  return key in left && alike(left[key], now[key])
}))
/**
 * Whether the words of this item's note are someone's own, written since the agent read it (`was`: the words it read): no
 * Keep takes those away. Words a person kept from an agent, or an agent wrote directly, are nobody's of that kind, and
 * neither are the very words this item brings.
 */
const wroteSince = (item, was, note, actions) => {
  const now = note.options.text ?? ''
  if (was === undefined || now === (was ?? '') || now === item.changes?.text) return false
  return item.stands?.text !== now && !leftIn('text', item.nodeId, { text: now }, actions)
}

/**
 * Whether this note only went along with its page, moved by an agent since the item was read: the page stands where an agent left it,
 * and the note as far from it as it did then (or as an agent put it since). Moved by hand, the note or its page stands elsewhere.
 */
function carriedAlong(key, { nodeId, previous }, { options }, actions, notes) {
  const page = PLACE.includes(key) && !options.page && notes.get(options.pageId)
  if (!page || !page.options.page) return false
  const [now, at] = [notes.get(nodeId), page].map((node) => writableNote(node)[key]), landed = actions.flatMap(({ items }) => items.filter(({ state }) => state === 'kept' || state === 'applied'))
  if (!leftIn(key, options.pageId, { [key]: at }, actions)) return false
  const was = [previous?.[key], ...landed.filter((one) => one.nodeId === nodeId).map(({ changes }) => changes?.[key])].filter(Number.isFinite)
  const pageWas = landed.filter((one) => one.nodeId === options.pageId).map((one) => one.previous?.[key]).filter(Number.isFinite)
  return was.some((mine) => pageWas.some((its) => alike(now - at, mine - its)))
}

/** Where a note stands: one thing to a person, so a move along one axis is compared with both. */
export const PLACE = ['x', 'y']
const COLORS = ['backgroundColor', 'foregroundColor', 'borderColor', 'fillGradient']
/** What fills a note, a plain color or a gradient over it: one thing to a person, so a change of either is compared with both. */
export const FILL = ['backgroundColor', 'fillGradient']
const touches = (changes, key) => changes?.[key] !== undefined || [FILL, PLACE].some((whole) => whole.includes(key) && whole.some((one) => changes?.[one] !== undefined))
// (a color by hand may be written another way than an agent's: #ABC, #aabbcc)
const plainColor = (value) => (typeof value === 'string' ? value.trim().toLowerCase().replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/, '#$1$1$2$2$3$3') : value)
const alike = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1 : JSON.stringify(plainColor(a) ?? null) === JSON.stringify(plainColor(b) ?? null))
/**
 * Whether where this item's note stands, or a color of it, is a person's own choice since the agent read it, as wroteSince says it
 * of words. What the item doesn't change is nobody's business here. (A note that went along with its page when the agent moved it has
 * a change of its own in that answer, unless the answer puts it elsewhere on the page too: carriedAlong.)
 */
function changedSince(item, keys, note, actions, notes) {
  const named = keys.filter((key) => touches(item.changes, key) && item.previous && key in item.previous)
  if (!named.length) return false
  const now = writableNote(note)
  const byAgent = (key) => (item.stands && key in item.stands && alike(item.stands[key], now[key])) || leftIn(key, item.nodeId, now, actions) || carriedAlong(key, item, note, actions, notes)
  return named.some((key) => !alike(now[key], item.previous[key]) && !(item.changes[key] !== undefined && alike(now[key], item.changes[key])) && !byAgent(key))
}

/**
 * Which of its note's present words, place and colors an agent left there, for each waiting item: { text, x, … }, only what is there
 * now, or null. For a page, which is not sent what finished changes held (server/agents/suggestions.mjs, pageActions). actions: stored.
 */
export function agentsStanding(nodes, actions) {
  const notes = nodesById(nodes)
  return ({ kind, state, nodeId, changes, previous }) => {
    const note = state === 'pending' && (kind === 'update' || kind === 'remove') && notes.get(nodeId)
    if (!note) return null
    const now = { ...writableNote(note), text: note.options.text ?? '' }
    const stands = (kind === 'remove' ? ['text'] : ['text', ...PLACE, ...COLORS].filter((key) => touches(changes, key))).filter((key) => leftIn(key, nodeId, now, actions) || carriedAlong(key, { nodeId, previous }, note, actions, notes))
    return stands.length ? Object.fromEntries(stands.map((key) => [key, now[key] ?? null])) : null
  }
}

/**
 * The notes on a page that already stand where this very answer puts them, kept before the page's own move: that move takes along
 * what is on the page, and these are where they belong. item: the page's; items: its answer's. A page is told of them (`placed`),
 * since what finished changes held is not sent to it.
 */
export function placedBefore(item, items, notes) {
  const moves = ({ kind, changes }) => kind === 'update' && PLACE.some((key) => Number.isFinite(changes?.[key]))
  if (!moves(item) || !notes.get(item.nodeId)?.options.page) return []
  const stands = (id, changes) => { const now = writableNote(notes.get(id)); return PLACE.every((key) => changes[key] === undefined || alike(changes[key], now[key])) }
  const ids = items.filter((one) => ['kept', 'applied'].includes(one.state) && moves(one) && notes.has(one.nodeId) && stands(one.nodeId, one.changes)).map(({ nodeId }) => nodeId)
  return [...new Set([...ids, ...(item.placed ?? [])])].filter((id) => notes.has(id) && isOnPage(notes.get(id).options, item.nodeId))
}

// Whether an item can still land on the slate as it is now, and why not.
function refusal(item, nodes, adding, pagesGoing, changes, actions, pagesStay) {
  const notes = nodesById(nodes)
  const locked = (id) => notes.get(id)?.options?.isLocked === true
  const has = (id) => notes.has(id) || adding.has(id)
  switch (item.kind) {
    case 'add':
      return notes.has(item.nodeId) ? 'A note with this id is already on the slate.' : null
    case 'update':
      if (!notes.has(item.nodeId)) return 'The note is no longer on the slate.'
      if (locked(item.nodeId) && item.changes?.locked !== false) return 'The note is locked. Unlock it first.'
      if (item.changes && 'text' in item.changes && wroteSince(item, item.previous?.text, notes.get(item.nodeId), actions)) return WORDS_STAY
      if (changedSince(item, PLACE, notes.get(item.nodeId), actions, notes)) return PLACE_STAYS
      return changedSince(item, COLORS, notes.get(item.nodeId), actions, notes) ? COLORS_STAY : null
    case 'remove': {
      const note = notes.get(item.nodeId)
      if (!note) return 'The note is no longer on the slate.'
      // the engine passes over what is locked, unless its page goes; a page that is locked keeps what is on it
      const page = [...pagesGoing].find((id) => isOnPage(note.options, id))
      // (a page goes with all that is on it or not at all)
      if (pagesStay.has(item.nodeId) || pagesStay.has(page)) return WROTE_ON
      if (page !== undefined) return locked(page) ? 'Its page is locked. Unlock the page first.' : null
      if (!locked(item.nodeId)) return wroteSince(item, item.node?.options?.text, note, actions) ? WROTE_IN : null
      return note.options.page ? 'The page is locked. Unlock it first.' : 'The note is locked. Unlock it first.'
    }
    case 'link':
      if (changes) { if (!linesById(nodes).has(item.association.id)) return 'The line is no longer on the slate.' }
      else if (linesById(nodes).has(item.association.id)) return 'The line is already on the slate.'
      if (!has(item.association.parentId ?? item.parentId) || !has(item.association.childId)) return 'A note at one end of the line is no longer on the slate.'
      return changes ? null : undrawable(lineOps(item.association), notes)
    case 'unlink':
      return linesById(nodes).has(item.association.id) ? null : 'The line is no longer on the slate.'
    default:
      return 'Unknown suggestion.'
  }
}

// A line goes before one that takes its place: the engine joins the same two notes once.
const ORDER = { add: 0, update: 1, unlink: 2, changed: 3, link: 4, remove: 5 }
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

/** Every item that waits, with its action. actions: as stored, or as a page has them (publicAction). */
export const pendingOf = (actions) => actions.flatMap((action) => action.items.filter((item) => item.state === 'pending').map((item) => ({ action, item })))

const boxOf = (node) => {
  const n = readNote(node)
  return [n.x, n.y, n.width, n.height].every(Number.isFinite) ? n : null
}
const around = (outer, inner) => outer && inner && outer.width * outer.height > inner.width * inner.height &&
  outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height

/**
 * What keeping these waiting items does to these stored notes. picked: [{ action, item }] of `actions`, all this person
 * may see. Changes none of them. → {
 *   landing: [{ action, item }] what lands, in the order it lands, with what comes along;
 *   refused: [{ action, item, why }];
 *   batches: [[{ entry (null for the order of framed notes, of a page under its lines and of what is brought in front, and for a note put back where it stands), operations }]] the saves, one after the other;
 *   onSlate: the ids of the notes there now;
 *   pagesGoing: the ids of the pages of a design that are taken away }
 */
export function planKeep(nodes, actions, picked) {
  picked = withWholeLines(picked)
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
  const onSlate = new Set(nodes.map(nodeIdOf).filter(Boolean))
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
  // (a line picked with the note at its end is a changed line's half too)
  picked = withWholeLines(picked)
  // New notes largest first: a frame is added (and drawn) before the notes it holds. An infographic's notes stand in the
  // order it was painted in, its page first: they land together, where the largest of them would.
  const place = new Map(pendingOf(actions).map(({ item }, i) => [item.id, i]))
  const pageOf = ({ action, item }) => {
    const prefix = item.kind === 'add' ? INFOGRAPHIC_PREFIX.exec(item.nodeId ?? '')?.[0] : null
    return prefix ? `${action._id ?? action.id} ${prefix}` : null
  }
  const own = (entry) => {
    const b = entry.item.kind === 'add' ? boxOf(entry.item.node) : null
    return b ? b.width * b.height : 0
  }
  const largest = new Map()
  for (const entry of picked) {
    const page = pageOf(entry)
    if (page) largest.set(page, Math.max(largest.get(page) ?? 0, own(entry)))
  }
  const area = (entry) => largest.get(pageOf(entry)) ?? own(entry)
  // (and a page of a design moves before the notes on it: each save puts a note where it was suggested, and a page after it would carry it on)
  const pagesOnSlate = new Set(nodes.filter((node) => node?.options?.page).map(nodeIdOf))
  const pageFirst = ({ item }) => (['update', 'remove'].includes(item.kind) && pagesOnSlate.has(item.nodeId) ? 0 : 1)
  // (a changed line lands, or is refused, as one: its two halves side by side)
  const waits = new Map(picked.map((entry) => [entry.item.id, entry])), wasOf = new Map(), halves = new Set(), left = new Set()
  for (const action of new Set(picked.map((entry) => entry.action)))
    for (const { was, now } of changedLines(action.items)) {
      if (waits.has(was.id) && waits.has(now.id)) { wasOf.set(now.id, waits.get(was.id)); halves.add(was.id) }
      else left.add(was.id) // its new half will not land any more: the line is never taken away for it
    }
  const order = ({ item }) => ORDER[wasOf.has(item.id) ? 'changed' : item.kind]
  picked.sort((a, b) => order(a) - order(b) || pageFirst(a) - pageFirst(b) || area(b) - area(a) || place.get(a.item.id) - place.get(b.item.id))
  const adding = new Set(picked.filter(({ item }) => item.kind === 'add').map(({ item }) => item.nodeId))
  const pagesOf = (entries) => new Set(entries.filter(({ item }) => item.kind === 'remove' && pagesOnSlate.has(item.nodeId)).map(({ item }) => item.nodeId))
  const removing = pagesOf(picked)
  // a page somebody has written on since the agent read it stays, with what is on it
  const stored = nodesById(nodes)
  const staying = new Set([...removing].filter((id) => picked.some(({ item }) => {
    const note = item.kind === 'remove' && stored.get(item.nodeId)
    return note && isOnPage(note.options, id) && wroteSince(item, item.node?.options?.text, note, actions)
  })))
  // A page whose own move can't land holds back the notes the same answer moves on it: they were placed for where the page would be.
  // (A new note is not held back: a Keep offers a left-out change once more, never a left-out note.)
  const moves = ({ item }) => item.kind === 'update' && PLACE.some((key) => item.changes?.[key] !== undefined)
  const held = picked.filter((entry) => moves(entry) && pagesOnSlate.has(entry.item.nodeId)).map(({ action, item }) => ({ action, page: item.nodeId, why: refusal(item, nodes, adding, removing, false, actions, staying) })).filter(({ why }) => why)
  const heldWith = (entry) => (held.length && moves(entry) ? held.find(({ action, page }) => action === entry.action && isOnPage(stored.get(entry.item.nodeId)?.options, page))?.why : undefined)
  const refused = []
  const landing = []
  for (const entry of picked) {
    if (halves.has(entry.item.id)) continue
    const was = wasOf.get(entry.item.id)
    const why = left.has(entry.item.id) ? LINE_STAYS : refusal(entry.item, nodes, adding, removing, Boolean(was), actions, staying) ?? heldWith(entry)
    if (was) (why ? refused : landing).push({ ...was, ...(why && { why }) })
    if (why) {
      refused.push({ ...entry, why })
      if (entry.item.kind === 'add') adding.delete(entry.item.nodeId)
    } else landing.push(entry)
  }
  // A line whose place another was to take stays when that one can't land: nothing is taken away for what never comes.
  const joins = ({ association: line, parentId }) => [line.parentId ?? parentId, line.childId].sort().join(' ')
  for (const { action, item, why } of refused.filter((entry) => entry.item.kind === 'link' && !wasOf.has(entry.item.id))) {
    const at = landing.findIndex((entry) => entry.action === action && entry.item.kind === 'unlink' && !halves.has(entry.item.id) && joins(entry.item) === joins(item))
    if (at >= 0) refused.push({ ...landing.splice(at, 1)[0], why })
  }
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
  // An infographic's page, and the cards of its sections whose notes are joined by lines, go to the very back: lines
  // are painted over the run of notes there only (infographics/compile.mjs says it for a page that is saved at once).
  const joined = new Set(landing.filter(({ item }) => item.kind === 'link').flatMap(({ item }) => [item.association.parentId ?? item.parentId, item.association.childId]))
  const adds = landing.filter(({ item }) => item.kind === 'add').map(({ item }) => item.node?.options ?? {})
  const joinedGroups = new Set(adds.filter((o) => o.groupId && joined.has(o.id)).map((o) => o.groupId))
  const underLines = adds.filter((o) => (o.sbPart?.section === 'page' ? ['backdrop', 'glow'] : joinedGroups.has(o.groupId) ? ['card'] : []).includes(o.sbPart?.slot)).map((o) => o.id)
  // The engine takes at most KEEP_OPS_PER_SAVE operations in one plan, and an agent's answer (a
  // recipe's first diagram: 31 notes and 19 lines) can hold more: it is saved in as few saves as
  // that allows, in order (new notes before the lines that join them), never splitting an item.
  // Removed pages take what is on them: the notes suggested with them need no operation of their own (a note already gone
  // would refuse the whole save).
  const pagesGoing = pagesOf(landing), notes = nodesById(nodes)
  const goesAlong = (item) => item.kind === 'remove' && [...pagesGoing].some((id) => isOnPage(notes.get(item.nodeId)?.options, id))
  const batches = []
  let batch = []
  let size = 0
  for (const entry of landing) {
    // (a changed line is saved with its second half: the first has nothing of its own, and waits for it in one save)
    const was = wasOf.get(entry.item.id)?.item
    const operations = goesAlong(entry.item) || halves.has(entry.item.id) ? [] : was ? lineStepOps(was.association, entry.item.association) : forwardOps(entry.item)
    if (was) batch.pop()
    if (batch.length && size + operations.length > KEEP_OPS_PER_SAVE) {
      batches.push(batch)
      batch = []
      size = 0
    }
    if (was) batch.push({ entry: wasOf.get(entry.item.id), operations: [] })
    batch.push({ entry, operations })
    size += operations.length
    // (the page takes them along, and each goes back to where it stands, in this save or, past what one takes, the next)
    for (const id of placedBefore(entry.item, entry.action.items, notes)) {
      if (size + 1 > KEEP_OPS_PER_SAVE) {
        batches.push(batch)
        batch = []
        size = 0
      }
      const { x, y } = writableNote(notes.get(id))
      batch.push({ entry: null, operations: updateOps(id, { x, y }) })
      size += 1
    }
  }
  if (batch.length) batches.push(batch)
  // The enclosed notes come in front, and a page under its lines, after the last save that adds a note (in it when it has room).
  // What an action holds to bring in front of everything comes last (the picture of an infographic whose page is drawn again).
  const fronts = [...new Set(landing.flatMap(({ action }) => action.front ?? []))].filter((id) => (stored.has(id) || landingIds.has(id)) && !landing.some(({ item }) => item.kind === 'remove' && item.nodeId === id))
  const orders = [[[...enclosed], 'front'], [underLines, 'back'], [fronts, 'front']].filter(([ids]) => ids.length)
    .map(([ids, order]) => ({ kind: 'update_nodes', target: { ids }, changes: { order } }))
  if (orders.length && batches.length) {
    const last = batches[batches.length - 1]
    if (size + orders.length <= KEEP_OPS_PER_SAVE) last.push({ entry: null, operations: orders })
    else batches.push([{ entry: null, operations: orders }])
  }
  return { landing, refused, batches, onSlate, pagesGoing }
}

/**
 * The slate as it is once a person keeps this action: the very saves the server makes, applied to this copy, and the real
 * size held with it (`space3d` of a public action). actions: all this person may see, `action` among them.
 * → { slate, landing: [{ action, item }], noteIds: the notes it adds or changes, removed: those it takes away }, or null
 *   when nothing of it can land any more.
 */
export function keptSlate(slate, actions, action) {
  const { landing, batches } = planKeep(slate.nodes ?? [], actions, pendingOf([action]))
  let kept = null
  const save = (operations) => {
    const { options, nodes } = kept ?? { options: slate.options ?? {}, nodes: slate.nodes ?? [] }
    kept = applyPlanToJSON({ options, nodes }, { message: 'Kept', operations }, { userMessage: '', requireMatches: true }).slate
  }
  // As on the server: a save that is refused ends it there, and what landed before it stays.
  try {
    for (const part of batches) save(part.flatMap(({ operations }) => operations))
    for (const { space3d } of new Set(landing.map((entry) => entry.action))) if (space3d) save([{ kind: 'update_slate', changes: { space3d } }])
  } catch { /* what landed is in kept */ }
  if (!kept) return null
  const of = (...kinds) => [...new Set(landing.filter(({ item }) => kinds.includes(item.kind)).map(({ item }) => item.nodeId))]
  return { slate: { ...slate, options: kept.options, nodes: kept.nodes }, landing, noteIds: of('add', 'update'), removed: of('remove') }
}
