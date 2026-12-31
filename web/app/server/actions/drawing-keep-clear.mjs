// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Two passes over a canvas plan the in-app conversation's model wrote, run before the drawing is placed clear of the
// slate (beside-boards.mjs), so a kept drawing reads as drawn and the welcome page keeps working (TEST v2.12.2 c12
// chips walk, 2026-12-06, 4 runs in 10 had a kept drawing over an earlier one or over itself, and the model moved or
// resized the welcome page's own chips while drawing beside them):
//
//   - protectedPagePlan: on the launch welcome page ("Where Slatebox fits", welcome-ecosystem.mjs) the page's own
//     notes (eco-…: the page, its title, the landscape, the chips) are not the model's to change. Operations that
//     would update, delete, arrange or tidy them are stripped (the rest of the operation kept, for the other notes it
//     names); a plan left with nothing to do is refused, in words, by the caller.
//   - deOverlapPlan: notes one drawing adds do not overlap each other. A layout the model wrote with notes partly over
//     one another is spread, its order kept (who is left of, above whom): the notes' places are scaled out from the
//     drawing's top-left corner just enough on one axis per pair, and anything still over another moves down. A note
//     lying on another (an icon on its note, words on a panel) moves with the note it lies on, as it was drawn. A note
//     the plan makes a part in 3D (note key solid), and every new note over one, is where its measurements put it: it
//     does not move, and nothing is moved onto it.
//
// Pure apart from the injected `apply` (applyPlanToJSON on a copy of the slate): a plan in, a plan out.
import { labeledLines, roomForLabels } from './label-room.mjs'
import { notePos } from 'slateboxjs/operations'
import { ECOSYSTEM_PAGE_ID } from '../../imports/api/common/welcome-ecosystem.mjs'
import { solidOperations, withThoseOver } from '../common/solid-fields.mjs'

/** The space kept between two notes of one drawing that were drawn over each other. */
const GAP = 16
/** Past this, spreading the drawing would scatter it: the notes still over another move down instead. */
const MAX_SCALE = 2

const idOf = (node) => node?.options?.id ?? node?.id
const boxOf = (node) => {
  const o = node?.options || {}
  const box = { ...notePos(o), width: Number(o.width) || 0, height: Number(o.height) || 0 }
  return [box.x, box.y].every(Number.isFinite) && box.width > 0 && box.height > 0 ? box : null
}
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const contains = (outer, inner) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height
const area = (b) => b.width * b.height

// ---------------------------------------------------------------------------------------------------------------
// The welcome page's own notes

/** The operation kinds that change the notes their target names. */
const CHANGING = new Set(['update_nodes', 'delete_nodes', 'arrange_nodes', 'tidy_ink'])

/** The ids on `slate` no agent plan may change: the welcome page's notes, on the slate that holds it. */
export function protectedIds(slate) {
  const ids = (slate?.nodes || []).map(idOf).filter((id) => typeof id === 'string')
  if (!ids.includes(ECOSYSTEM_PAGE_ID)) return new Set()
  return new Set(ids.filter((id) => id.startsWith('eco-')))
}

/**
 * The plan with every change to the welcome page's notes taken out. → { plan, changes, refused }: refused when the
 * plan asked for nothing else (the caller says so, rather than saving an empty change).
 */
export function protectedPagePlan(plan, slate, { apply } = {}) {
  const same = { plan, changes: [], refused: false }
  const guarded = protectedIds(slate)
  if (!guarded.size || !plan || !Array.isArray(plan.operations)) return same
  // A selector other than ids (text, within, groupId, all) is read on a copy, to learn which notes it names.
  let report = null
  if (typeof apply === 'function' && plan.operations.some((op) => CHANGING.has(op?.kind) && op.target && !Array.isArray(op.target.ids))) {
    try { report = apply(plan)?.report } catch { report = null }
  }
  const changes = []
  const operations = []
  for (const [index, op] of plan.operations.entries()) {
    if (!CHANGING.has(op?.kind) || !op.target) { operations.push(op); continue }
    const named = Array.isArray(op.target.ids) ? op.target.ids : report?.operations?.[index]?.matched
    if (!Array.isArray(named)) {
      // The notes it names could not be read: it could reach the page, so it is left out.
      changes.push(`Operation ${index + 1} (${op.kind}) left out: it could change the welcome page.`)
      continue
    }
    const hit = named.filter((id) => guarded.has(id))
    if (!hit.length) { operations.push(op); continue }
    const rest = named.filter((id) => !guarded.has(id))
    changes.push(`Operation ${index + 1} (${op.kind}) left the welcome page's ${hit.length === 1 ? 'note' : 'notes'} ${hit.join(', ')} as they are.`)
    if (rest.length) operations.push({ ...op, target: { ids: rest } })
  }
  if (!changes.length) return same
  const doing = operations.length > 0
  return { plan: { ...plan, operations }, changes, refused: !doing }
}

// ---------------------------------------------------------------------------------------------------------------
// One drawing's notes, clear of each other

/**
 * The notes of one drawing that lie on another of its notes (wholly inside it, or a small badge whose middle is on
 * it): note id → the id of the note it lies on (the smallest such). They move with that note.
 */
function lyingOn(notes) {
  const on = new Map()
  const smallest = (hosts) => hosts.reduce((best, b) => (!best || area(b.box) < area(best.box) ? b : best), null)
  for (const a of notes) {
    const bigger = notes.filter((b) => b !== a && area(b.box) > area(a.box))
    const middle = { x: a.box.x + a.box.width / 2, y: a.box.y + a.box.height / 2 }
    // Wholly inside a note first; else a badge (a sixth of its size or less) whose middle is on one.
    const host = smallest(bigger.filter((b) => contains(b.box, a.box))) ||
      smallest(bigger.filter((b) => area(a.box) * 6 <= area(b.box) && middle.x >= b.box.x && middle.x <= b.box.x + b.box.width && middle.y >= b.box.y && middle.y <= b.box.y + b.box.height))
    if (host) on.set(a.id, host.id)
  }
  // A note on a note on a note moves with the outermost.
  const root = (id) => { let seen = 0; while (on.has(id) && seen++ < notes.length) id = on.get(id); return id }
  return new Map([...on.keys()].map((id) => [id, root(id)]))
}

/** The pairs of `notes` drawn partly over each other. */
const clashes = (notes) => {
  const pairs = []
  for (let i = 0; i < notes.length; i++) for (let j = i + 1; j < notes.length; j++) if (overlaps(notes[i].box, notes[j].box)) pairs.push([notes[i], notes[j]])
  return pairs
}

/**
 * Where each of `notes` ({ id, box }, none lying on another) goes so none overlaps another: id → { x, y }, only for
 * the notes that move. Their order on the slate is kept.
 */
export function spreadNotes(notes) {
  const pairs = clashes(notes)
  if (!pairs.length) return new Map()
  const mid = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
  const ox = Math.min(...notes.map((n) => mid(n.box).x))
  const oy = Math.min(...notes.map((n) => mid(n.box).y))
  let sx = 1, sy = 1
  for (const [a, b] of pairs) {
    const ca = mid(a.box), cb = mid(b.box)
    const ddx = Math.abs(ca.x - cb.x), ddy = Math.abs(ca.y - cb.y)
    const fx = ddx >= 1 ? ((a.box.width + b.box.width) / 2 + GAP) / ddx : Infinity
    const fy = ddy >= 1 ? ((a.box.height + b.box.height) / 2 + GAP) / ddy : Infinity
    if (Math.min(fx, fy) > MAX_SCALE) continue // left for the pass down below
    if (fx <= fy) sx = Math.max(sx, fx)
    else sy = Math.max(sy, fy)
  }
  const placed = notes.map((n) => {
    const c = mid(n.box)
    return { id: n.id, box: { ...n.box, x: Math.round(ox + (c.x - ox) * sx - n.box.width / 2), y: Math.round(oy + (c.y - oy) * sy - n.box.height / 2) } }
  })
  // Anything still over another moves down, a row at a time (notes drawn level move together), top to bottom by
  // where they were drawn; a row never ends above one drawn above it, so the order is kept. Notes of one row drawn
  // on the same spot go down below it as a row of their own.
  const drawnMid = new Map(notes.map((n) => [n.id, mid(n.box).y]))
  const rows = new Map()
  for (const note of placed) rows.set(drawnMid.get(note.id), [...(rows.get(drawnMid.get(note.id)) || []), note])
  const queue = [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, row]) => row)
  const settled = []
  for (let guard = 0; queue.length && guard < placed.length * 4; guard++) {
    const row = queue.shift().sort((a, b) => a.box.x - b.box.x)
    const keep = [], spill = []
    for (const note of row) (keep.some((k) => overlaps(k.box, note.box)) ? spill : keep).push(note)
    if (spill.length) queue.unshift(spill)
    const level = drawnMid.get(keep[0].id)
    const above = settled.filter((o) => drawnMid.get(o.id) < level)
    let d = above.length ? Math.max(0, Math.max(...above.map((o) => mid(o.box).y)) - Math.min(...keep.map((n) => mid(n.box).y))) : 0
    for (let step = 0; step <= settled.length; step++) {
      const pushes = []
      for (const n of keep) for (const o of settled) if (overlaps({ ...n.box, y: n.box.y + d }, o.box)) pushes.push(o.box.y + o.box.height + GAP - n.box.y)
      if (!pushes.length) break
      d = Math.max(d, ...pushes)
    }
    for (const n of keep) n.box.y = Math.round(n.box.y + d)
    settled.push(...keep)
  }
  const at = new Map()
  for (const note of placed) {
    const was = notes.find((n) => n.id === note.id).box
    if (note.box.x !== was.x || note.box.y !== was.y) at.set(note.id, { x: note.box.x, y: note.box.y })
  }
  return at
}

/** A short, stable tag for a plan (its operations as written), for the ids a spread drawing's notes are given. */
const tagOf = (value) => {
  let h = 2166136261
  const text = JSON.stringify(value)
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

/** Which of the notes a plan made (as `apply` answered) are parts in 3D, or lie over one. */
export function measuredIn(plan, result, made) {
  const { adds, updates } = solidOperations(plan)
  const ids = new Set([...adds, ...updates].flatMap((index) => {
    const { changed = [], matched = [] } = result?.report?.operations?.[index] || {}
    const named = plan.operations[index]
    return [...(changed || []), ...(matched || []), ...(named.ids || []), ...(named.target?.ids || [])]
  }))
  return ids.size ? withThoseOver(made, (note) => ids.has(note.id)) : new Set()
}

/** Whether a new note is a part of a page that `slate` has already: it was put where it is on that page. */
export const onPageOf = (slate, node) => {
  const id = node?.options?.pageId
  return typeof id === 'string' && (slate?.nodes || []).some((one) => idOf(one) === id && one.options?.page)
}

/**
 * A piece of a design whose box reaches past its page (long names, a drawing that runs off the edge) is on that page all
 * the same: it names that page (pageId), or is in the group of the page's background. Without this the page was moved out from under its headline.
 */
function onItsPage(on, notes, nodes) {
  const options = new Map(nodes.map((node) => [idOf(node), node.options ?? node])), pages = new Map()
  for (const { id } of notes) { const o = options.get(id); if (o?.sbRole === 'background' && o.groupId && !pages.has(o.groupId)) pages.set(o.groupId, id) }
  const here = new Set(notes.map(({ id }) => id)), pageOf = (o) => (o?.pageId !== o?.id && here.has(o?.pageId) ? o.pageId : pages.get(o?.groupId))
  if (!pages.size && !notes.some(({ id }) => pageOf(options.get(id)))) return on
  const out = new Map(on)
  for (const { id } of notes) { const page = pageOf(options.get(id)); if (page && page !== id) out.set(id, page) }
  // what lies on such a piece goes with the page too
  for (const [id, host] of out) if (out.has(host)) out.set(id, out.get(host))
  return out
}

/**
 * The plan with its new notes spread so none overlaps another. Each note that moves is placed where its own
 * add_nodes puts it, when that operation made it alone at a given x and y, else by an update_nodes at the end of the
 * plan; an add_nodes that names no ids is given ids (from the plan's own words, so the preview
 * and Keep give the same ones). `changes` says what was done. labels: whether its gaps may grow for the words on its lines (never
 * where the gaps are measures).
 */
export function deOverlapPlan(plan, slate, { apply, labels = true } = {}) {
  const same = { plan, changes: [] }
  if (!plan || !Array.isArray(plan.operations) || typeof apply !== 'function') return same
  let result
  try { result = apply(plan) } catch { return same }
  const before = new Set((slate?.nodes || []).map(idOf))
  const made = (result?.slate?.nodes || []).filter((node) => !before.has(idOf(node)) && !onPageOf(slate, node)).map((node) => ({ id: idOf(node), box: boxOf(node) })).filter((n) => n.box)
  if (made.length < 2) return same
  const measured = new Set([...measuredIn(plan, result, made)].map((n) => n.id))
  const loose = made.filter((n) => !measured.has(n.id))
  const on = onItsPage(lyingOn(loose), loose, result.slate.nodes)
  const free = loose.filter((n) => !on.has(n.id))
  const apart = spreadNotes(free)
  // (then room for the words on the lines between them: label-room.mjs)
  // (a new note that stands in a frame of the slate stays in it)
  const frames = (result.slate.nodes || []).filter((node) => before.has(idOf(node))).map(boxOf).filter(Boolean).sort((a, b) => area(a) - area(b))
  const wider = !labels ? [] : roomForLabels(free.map((n) => { const box = { ...n.box, ...apart.get(n.id) }; return { ...n, box, frame: frames.find((one) => contains(one, box)) } }), labeledLines(result.slate.nodes))
  const at = new Map([...apart, ...wider])
  if (!at.size) return same

  // Ids for the notes add_nodes made without naming them, so an update_nodes can place them.
  const taken = new Set([...before, ...made.map((n) => n.id)])
  const tag = tagOf(plan.operations)
  const renamed = new Map()
  const operations = plan.operations.map((op, index) => {
    const ids = (op?.kind === 'add_nodes' && !Array.isArray(op.ids) && result.report?.operations?.[index]?.changed) || []
    if (!ids.length || !ids.some((id) => at.has(id) || at.has(on.get(id)))) return op
    if (op.ink !== undefined) return null
    const fresh = ids.map((_, n) => {
      let id = `kc-${tag}-${index + 1}-${n + 1}`
      for (let k = 2; taken.has(id); k++) id = `kc-${tag}-${index + 1}-${n + 1}-${k}`
      taken.add(id)
      return id
    })
    ids.forEach((id, n) => renamed.set(id, fresh[n]))
    return { ...op, ids: fresh }
  })
  if (operations.includes(null)) return same
  const name = (id) => renamed.get(id) ?? id
  // A note an add_nodes made on its own, at an x and y the plan gives, is moved in that operation; the others by an
  // update_nodes at the end. A big drawing the model writes one note per operation would otherwise go past the
  // engine's 50 operations a plan (TEST v2.12.3 kc3 walk, 2026-12-06: an 18-note mind map, 36 operations + 16
  // moves, was refused and kept as drawn, its notes over each other).
  // A note a later operation of the plan moves or arranges again is placed by an update_nodes, which comes last.
  const placedAgain = new Set(plan.operations.flatMap((op, index) => {
    if (op?.kind === 'add_nodes' || op?.kind === 'connect_nodes') return []
    const report = result.report?.operations?.[index] || {}
    return [...(report.matched || []), ...(report.changed || []), ...(Array.isArray(op?.target?.ids) ? op.target.ids : [])]
  }))
  const alone = new Map()
  plan.operations.forEach((op, index) => {
    const changed = result.report?.operations?.[index]?.changed
    if (op?.kind === 'add_nodes' && op.ink === undefined && Array.isArray(changed) && changed.length === 1 && !placedAgain.has(changed[0]) &&
      Number.isFinite(Number(op.x)) && Number.isFinite(Number(op.y)))
      alone.set(changed[0], index)
  })
  const moves = []
  for (const note of loose) {
    const host = on.get(note.id) ?? note.id
    const to = at.get(host)
    if (!to) continue
    const hostBox = made.find((n) => n.id === host).box
    const grown = host === note.id && to.width > hostBox.width ? to.width : null
    // (what stands in the middle of a heading that grew stays in its middle)
    const middle = Math.abs(note.box.x + note.box.width / 2 - hostBox.x - hostBox.width / 2) < hostBox.width / 10
    const dx = to.x - hostBox.x + (host !== note.id && to.width > hostBox.width && middle ? Math.round((to.width - hostBox.width) / 2) : 0), dy = to.y - hostBox.y
    const index = alone.get(note.id)
    if (index !== undefined) operations[index] = { ...operations[index], x: Number(operations[index].x) + dx, y: Number(operations[index].y) + dy, ...(grown && { width: grown }) }
    else moves.push({ kind: 'update_nodes', target: { ids: [name(note.id)] }, changes: { x: note.box.x + dx, y: note.box.y + dy, ...(grown && { width: grown }) } })
  }
  const next = { ...plan, operations: [...operations, ...moves] }
  // What the spread plan draws has no two of its notes over each other, the same notes: else it is left as drawn.
  let check
  try { check = apply(next) } catch { return same }
  const after = (check?.slate?.nodes || []).filter((node) => !before.has(idOf(node))).map((node) => ({ id: idOf(node), box: boxOf(node) })).filter((n) => n.box)
  if (after.length !== made.length) return same
  const still = new Set([...measured].map(name))
  const looseAfter = after.filter((n) => !still.has(n.id))
  const onAfter = lyingOn(looseAfter)
  if (clashes(looseAfter.filter((n) => !onAfter.has(n.id))).length) return same
  if (looseAfter.some((n) => after.some((part) => still.has(part.id) && overlaps(n.box, part.box)))) return same
  return { plan: next, changes: [`Spread ${at.size} of the drawing's ${made.length} notes so none overlaps another.`] }
}
