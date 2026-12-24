// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A drawing the in-app conversation adds to a slate that holds boards lands beside them, never on them
// (launch check 2026-12-05: on the ?ref=hn launch plan, "Architecture diagram of our SaaS ..." and "Compare
// Postgres vs Mongo ..." were previewed, dashed, on top of the plan's timeline). A board's lanes, their headers
// and its title row are drawn by the page from its model, not stored as notes, so the engine's own placement
// (which keeps new notes clear of notes) never saw them. Each board's room is read as the rooms' poll cards and
// Slatebox Live read it (boardBoxes + boardRoom, grown up by the board's title row: fix/live-placement), and a
// drawing whose new notes reach into one is moved as a whole, its own layout kept, to free space to the right of
// every board, level with the top of the boards, and past any note there. The preview and Keep run the same
// input through this, so what is kept is what was previewed.
//
// The launch welcome page ("Where Slatebox fits", welcome-ecosystem.mjs) is kept clear the same way (TEST v2.12.0,
// 2026-12-06: the first chip's drawing, placed by the model, was kept over the next chips 2 runs in 4, so the next
// click landed on a kept note and that chip did not draw). Its page note holds the chips and the landscape; a
// drawing that reaches onto it lands right of the page, past anything drawn there before (pageAreas).
//
// Pure apart from the injected `apply` (applyPlanToJSON on a copy of the slate): a plan in, a plan out.
import { notePos } from 'slateboxjs/operations'
import { BOARD_GAP, boardBoxes, slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { boardRoom } from '../board-room.mjs'
import { boardChromeBox } from 'slateboxjs/workshops/model'
import { ECOSYSTEM_PAGE_ID } from '../../imports/api/common/welcome-ecosystem.mjs'
import { measuredIn, onPageOf } from './drawing-keep-clear.mjs'

/** The space kept between the moved drawing and a note or board it passes. */
const GAP = 48

const finite = (value) => typeof value === 'number' && Number.isFinite(value)
const overlaps = (a, b, gap = 0) =>
  a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap
const idOf = (node) => node?.options?.id ?? node?.id
const boxOf = (node) => {
  const o = node?.options || {}
  const box = { ...notePos(o), width: Number(o.width) || 0, height: Number(o.height) || 0 }
  return [box.x, box.y].every(Number.isFinite) ? box : null
}

/**
 * The room each board on `slate` keeps (boardBoxes + boardRoom), grown up by its title row (the board's chrome,
 * drawn above its place). [] for a slate with no boards, or whose boards cannot be read.
 */
export function boardAreas(slate, room = boardRoom) {
  try {
    const models = new Map(slateBoards(slate).map((board) => [board.id, board.model?.workshop]))
    return boardBoxes(slate, room).map((box) => {
      let above = 0
      try { above = Math.max(0, -boardChromeBox(models.get(box.id), { width: box.width, height: box.height }, { room: box.width }).y) } catch { /* no title row read */ }
      return { id: box.id, x: box.x, y: box.y - above, width: box.width, height: box.height + above }
    })
  } catch {
    return []
  }
}

/** Page notes a drawing keeps clear of, as boards are: the launch welcome page, which holds the chips. */
const KEEP_CLEAR_PAGES = new Set([ECOSYSTEM_PAGE_ID])

/** The box of each keep-clear page note on `slate` ({ id, x, y, width, height }); [] when it has none. */
export function pageAreas(slate) {
  const areas = []
  for (const node of slate?.nodes || []) {
    const id = idOf(node)
    const box = KEEP_CLEAR_PAGES.has(id) ? boxOf(node) : null
    if (box && box.width > 0 && box.height > 0) areas.push({ id, ...box })
  }
  return areas
}

/** Everything a drawing keeps clear of on `slate`: its boards' areas and its keep-clear pages. */
export function keepClearAreas(slate) {
  return [...boardAreas(slate), ...pageAreas(slate)]
}

const contains = (outer, inner) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height

/**
 * The offset that moves `boxes` clear of every obstacle (GAP kept), shifting one way only: right ('x') or down
 * ('y'), from `start`, each step past the obstacles still hit. → { dx, dy, distance }
 */
function slide(boxes, obstacles, axis, start = { dx: 0, dy: 0 }) {
  const left = Math.min(...boxes.map((b) => b.x))
  const top = Math.min(...boxes.map((b) => b.y))
  let { dx, dy } = start
  for (let guard = 0; guard <= obstacles.length; guard++) {
    const moved = boxes.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy }))
    const hits = obstacles.filter((o) => moved.some((b) => overlaps(b, o, GAP)))
    if (!hits.length) break
    if (axis === 'x') dx = Math.max(dx, Math.max(...hits.map((o) => o.x + o.width)) + GAP - left)
    else dy = Math.max(dy, Math.max(...hits.map((o) => o.y + o.height)) + GAP - top)
  }
  return { dx, dy, distance: Math.hypot(dx - start.dx, dy - start.dy) + Math.hypot(start.dx, start.dy) }
}

/**
 * Where the drawing `group` (its new notes' boxes) goes so it is clear of every board area and every note:
 * null when it already is clear (it stays where it was drawn), else { dx, dy } to move it by.
 *
 * A drawing on a board or keep-clear page goes right of them all, level with their top, past any note there. A
 * drawing that lands on notes already on the slate (an earlier kept drawing: TEST v2.12.2 c12 chips walk, 4 runs
 * in 10, the second or third chip's drawing was kept over the first's, right of the welcome page where nothing
 * checked it) goes to the nearest free spot right of or below where it was drawn, so the camera finds it near
 * where the model put it. A new note lying wholly inside a note already there (a card put on a panel) is placed
 * there on purpose: that panel neither moves the drawing nor is passed.
 */
export function besideBoardsOffset(group, areas, notes = []) {
  const boxes = group.filter(Boolean)
  if (!boxes.length) return null
  const others = notes.filter(Boolean)
  if (boxes.some((box) => areas.some((area) => overlaps(box, area)))) {
    const left = Math.min(...boxes.map((b) => b.x))
    const top = Math.min(...boxes.map((b) => b.y))
    const start = { dx: Math.max(...areas.map((a) => a.x + a.width)) + BOARD_GAP - left, dy: Math.min(...areas.map((a) => a.y)) - top }
    const { dx, dy } = slide(boxes, [...areas, ...others], 'x', start)
    return { dx: Math.round(dx), dy: Math.round(dy) }
  }
  const panels = others.filter((note) => boxes.some((box) => contains(note, box)))
  const obstacles = [...areas, ...others.filter((note) => !panels.includes(note))]
  if (!boxes.some((box) => obstacles.some((o) => overlaps(box, o)))) return null
  const right = slide(boxes, obstacles, 'x')
  const down = slide(boxes, obstacles, 'y')
  const { dx, dy } = down.distance < right.distance ? down : right
  return { dx: Math.round(dx), dy: Math.round(dy) }
}

/**
 * The plan with its new notes moved beside the slate's boards when they would land on one. `apply(plan)` answers
 * applyPlanToJSON's result on a copy of the slate ({ slate, materializedPlan, report }). Each add_nodes operation
 * that made notes is given the place they were drawn at, moved: its x and y, and the arrangement and gap it was
 * laid out with, so the notes it makes keep their layout; a connected note keeps the note it grows from. A plan
 * whose new notes come from anything else (a stroke, a copy) is left as it is, and so is one that says what its notes
 * are in 3D (note key solid): a part stays where its measurements put it. A drawing made for a page of a design (its
 * notes name the page) stays on that page, over what stands there. `changes` says what was done.
 */
export function besideBoardsPlan(plan, slate, { apply, areas = keepClearAreas(slate) } = {}) {
  const same = { plan, changes: [] }
  if (!plan || !Array.isArray(plan.operations) || typeof apply !== 'function') return same
  if (!areas.length && !(slate?.nodes || []).length) return same
  let result
  try { result = apply(plan) } catch { return same } // the plan is checked, and refused, where it is saved
  const before = new Set((slate?.nodes || []).map(idOf))
  const made = (result?.slate?.nodes || []).filter((node) => !before.has(idOf(node)))
  if (!made.length || made.every((node) => onPageOf(slate, node))) return same
  if (measuredIn(plan, result, made.map((node) => ({ id: idOf(node), box: boxOf(node) })).filter((note) => note.box)).size) return same
  const offset = besideBoardsOffset(made.map(boxOf), areas, (slate?.nodes || []).map(boxOf))
  if (!offset) return same

  const at = new Map((result.slate.nodes || []).map((node) => [idOf(node), boxOf(node)]))
  const laid = new Map()
  for (const op of result.materializedPlan?.operations || []) if (op?.kind === 'add_nodes' && Array.isArray(op.ids) && op.ids.length) laid.set(op.ids[0], op)
  const moved = new Set()
  const operations = []
  for (const [index, op] of plan.operations.entries()) {
    // A note the plan adds and then places itself (update_nodes giving it x or y: TEST v2.12.1 run k390-3, a
    // two-column layout written as add_nodes then one update_nodes per note) is moved by the same offset there.
    const targets = op?.kind === 'update_nodes' && Array.isArray(op.target?.ids) ? op.target.ids : []
    if (targets.length && targets.every((id) => moved.has(id)) && (finite(op.changes?.x) || finite(op.changes?.y))) {
      const changes = { ...op.changes }
      if (finite(changes.x)) changes.x = changes.x + offset.dx
      if (finite(changes.y)) changes.y = changes.y + offset.dy
      operations.push({ ...op, changes })
      continue
    }
    const ids = (op?.kind === 'add_nodes' && result.report?.operations?.[index]?.changed) || []
    if (!ids.length) { operations.push(op); continue }
    const first = at.get(ids[0])
    const done = laid.get(ids[0])
    if (op.ink !== undefined || !first || !done || !finite(done.x) || !finite(done.y)) return same
    const connected = op.placement?.connect === true
    operations.push({
      ...op,
      x: done.x + offset.dx,
      y: done.y + offset.dy,
      placement: { arrangement: done.placement?.arrangement, gap: done.placement?.gap, ...(connected && { relativeTo: op.placement.relativeTo, connect: true }) },
    })
    ids.forEach((id) => moved.add(id))
  }
  // Every new note is one these operations place, or the drawing is left as it was drawn.
  if (made.some((node) => !moved.has(idOf(node)))) return same
  const next = { ...plan, operations }
  // What the moved plan draws is the drawing, moved: else it is left as it was drawn.
  let check
  try { check = apply(next) } catch { return same }
  const after = (check?.slate?.nodes || []).filter((node) => !before.has(idOf(node))).map(boxOf)
  const want = made.map(boxOf).map((b) => ({ ...b, x: b.x + offset.dx, y: b.y + offset.dy }))
  const key = (b) => `${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)},${Math.round(b.height)}`
  if (after.length !== want.length || after.map(key).sort().join('|') !== want.map(key).sort().join('|')) return same
  const onArea = made.map(boxOf).some((box) => box && areas.some((area) => overlaps(box, area)))
  const where = onArea ? `beside the slate's ${areas.some((a) => KEEP_CLEAR_PAGES.has(a.id)) ? 'page' : 'boards'}` : 'clear of the notes already on the slate'
  return { plan: next, changes: [`Moved the ${made.length} new ${made.length === 1 ? 'note' : 'notes'} by ${offset.dx}, ${offset.dy}, ${where}.`] }
}
