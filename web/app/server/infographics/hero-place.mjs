// Where a picture made afterwards goes on an infographic (hero.mjs heroBox), with one rule: it never covers a word, a number, an icon or a
// line. Here: what is free on the page, where the picture's label and credit line stand on it, and the page laid out again with a place
// for a picture, which is only done to a page nobody has changed by hand. Pure: nothing is made and nothing is saved.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { heroIdOf, plansOf, relayout } from '../../imports/api/common/infographics/compile.mjs'
import { boxOfNote, isCreditNote, linkCredit, ownNotes, recordView } from '../../imports/api/common/infographics/model.mjs'
import { readWritableNote } from '../../imports/api/common/note-write.mjs'

export const meet = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
export const boxOf = (o) => { const at = boxOfNote(o); return { x: at.x, y: at.y, w: at.width, h: at.height } }

/** A note's box as it is drawn: one that is turned takes more room than its sides say. */
function drawnBox(o) {
  const box = boxOf(o), turn = ((Number(o.rotationAngle) || 0) * Math.PI) / 180
  if (!turn) return box
  const w = Math.abs(box.w * Math.cos(turn)) + Math.abs(box.h * Math.sin(turn)), h = Math.abs(box.w * Math.sin(turn)) + Math.abs(box.h * Math.cos(turn))
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h }
}

const LINE_ROOM = 12

/** What stands on the page f and may not be covered: every note but the page itself and what lies under all of it, and every line between two notes. */
export function takenOn(slate, f, frame) {
  const nodes = slate?.nodes || [], byId = new Map(nodes.map((node) => [node?.options?.id, node?.options]).filter(([id]) => id))
  const notes = [...byId.values()].filter((o) => o !== frame).map(drawnBox).filter((box) => box.w > 0 && box.h > 0 && box.w * box.h < f.w * f.h * 0.8)
  const middle = (o) => { const box = boxOf(o); return { x: box.x + box.w / 2, y: box.y + box.h / 2 } }
  const lines = nodes.flatMap((node) => (node?.relationships?.associations || []).flatMap((line) => {
    const ends = [byId.get(line.parentId ?? node.options?.id), byId.get(line.childId)]
    if (!ends[0] || !ends[1]) return []
    const [a, b] = ends.map(middle), x = Math.min(a.x, b.x) - LINE_ROOM, y = Math.min(a.y, b.y) - LINE_ROOM
    return [{ x, y, w: Math.abs(a.x - b.x) + 2 * LINE_ROOM, h: Math.abs(a.y - b.y) + 2 * LINE_ROOM }]
  }))
  return [...notes, ...lines].filter((box) => meet(box, f))
}

/** The place the page's layout gives its own picture, where it is still free but for the callouts, which point into it: one whose picture was taken away. → box or null */
export function layoutPlace(slate, record, f) {
  if (!record?.frame?.box || !recordView(slate)?.content) return null
  const sectionId = heroIdOf(record.content), box = relayout(slate, { asItWas: true }).compiled.placed.sections[sectionId]?.box, was = record.frame.box
  if (!box || Math.abs(was.w - f.w) > 2 || Math.abs(was.h - f.h) > 2) return null
  const place = { ...box, x: box.x + f.x - was.x, y: box.y + f.y - was.y }, callouts = new Set(record.content.sections.filter((s) => s?.kind === 'callout').map((s) => s.id))
  const rest = { ...slate, nodes: slate.nodes.filter((node) => !callouts.has(node?.options?.sbPart?.section)) }
  return takenOn(rest, f, rest.nodes.map((node) => node?.options).find((o) => o?.id === record.frame.noteId)).some((one) => meet(one, place)) ? null : place
}

// A picture between a square-ish 4 to 3 and a long band; at least so wide, so high and so large beside its page
const SHAPE = { tall: 0.75, long: 3.4 }, LEAST = { w: 0.3, h: 0.14, area: 0.09 }

/** The largest free area of the page f a picture is well placed in, at `margin` from the page's edge and `gap` from what stands on it. → { x, y, w, h }, or null */
export function freeArea(f, taken, { margin, gap }) {
  const page = { x: f.x + margin, y: f.y + margin, w: f.w - 2 * margin, h: f.h - 2 * margin }
  const boxes = taken.map((box) => ({ x: box.x - gap, y: box.y - gap, w: box.w + 2 * gap, h: box.h + 2 * gap })).filter((box) => meet(box, page)).sort((a, b) => a.y - b.y)
  const inside = (x) => x > page.x && x < page.x + page.w
  const lefts = [page.x, ...new Set(boxes.map((box) => box.x + box.w).filter(inside))], rights = [page.x + page.w, ...new Set(boxes.map((box) => box.x).filter(inside))]
  let best = null
  const tried = (x, y, w, h) => {
    const at = { x, y, w: Math.min(w, h * SHAPE.long), h: Math.min(h, w * SHAPE.tall) }
    at.x += (w - at.w) / 2
    if (at.w < f.w * LEAST.w || at.h < f.h * LEAST.h || at.w * at.h < f.w * f.h * LEAST.area) return
    if (!best || at.w * at.h > best.w * best.h + 1) best = at
  }
  for (const x of lefts) for (const right of rights) {
    const w = right - x
    if (w < f.w * LEAST.w) continue
    let y = page.y
    for (const box of boxes) {
      if (box.x >= right || box.x + box.w <= x) continue
      if (box.y > y) tried(x, y, w, box.y - y)
      y = Math.max(y, box.y + box.h)
    }
    if (page.y + page.h > y) tried(x, y, w, page.y + page.h - y)
  }
  if (!best) return null
  const x = Math.ceil(best.x), y = Math.ceil(best.y)
  return { x, y, w: Math.floor(best.x + best.w) - x, h: Math.floor(best.y + best.h) - y }
}

// The label sits in the picture's top right corner and the credit in its bottom left, inside the picture, so neither reaches what is
// beside it. (about 6 units a character at 11: the credit's chip fits its words)
export const labelBox = (box) => ({ x: Math.round(box.x + box.w - 162), y: Math.round(box.y + 12), width: 150, height: 30 })
const creditBox = (box, line) => ({ x: Math.round(box.x + 12), y: Math.round(box.y + box.h - 34), width: Math.round(Math.min(box.w - 24, 24 + line.length * 6)), height: 22 })

/** Where the label and the credit line stand on a picture (box) that something of the page stands on (`over`: boxes): beside it, never on it. */
export function chipBoxes(box, line, over = []) {
  const put = (first, taken) => {
    const at = (x, y) => ({ ...first, x: Math.round(x), y: Math.round(y) }), sides = [first.x, box.x + box.w - 12 - first.width, box.x + 12, box.x + (box.w - first.width) / 2]
    const ups = [first.y, ...(first.y > box.y + box.h / 2 ? [box.y + 12] : [box.y + box.h - 12 - first.height])]
    for (let y = box.y + 12; y + first.height + 12 <= box.y + box.h; y += first.height / 2) ups.push(y)
    const covers = (one) => taken.reduce((sum, b) => sum + Math.max(0, Math.min(one.x + one.width, b.x + b.w) - Math.max(one.x, b.x)) * Math.max(0, Math.min(one.y + one.height, b.y + b.h) - Math.max(one.y, b.y)), 0)
    let best = first, least = covers(first)
    for (const y of ups) for (const x of sides) { if (!least) return best; const one = at(x, y), n = covers(one); if (n < least) { best = one; least = n } }
    return best
  }
  const label = put(labelBox(box), over)
  return { label, credit: put(creditBox(box, line), [...over, { x: label.x, y: label.y, w: label.width, h: label.height }]) }
}

const applied = (slate, operations) => plansOf(operations, 'The page with a place for a picture').reduce((now, plan) => applyPlanToJSON(now, plan, { userMessage: '', requireMatches: false }).slate, structuredClone(slate))
const linesOf = (nodes, ids) => nodes.flatMap((node) => (node?.relationships?.associations || []).map((line) => [String(line.parentId ?? node.options.id), String(line.childId)])).filter((ends) => ends.some((id) => ids.has(id))).map((ends) => ends.join(' > ')).sort()

/** Operations that no longer draw these notes. gone: a Set of ids */
export const undrawn = (operations, gone) => operations.filter((op) => op.kind !== 'add_nodes' || !op.ids?.some((id) => gone.has(id)))
  .map((op) => (op.kind === 'update_nodes' && op.target.ids ? { ...op, target: { ids: op.target.ids.filter((id) => !gone.has(id)) } } : op)).filter((op) => op.kind !== 'update_nodes' || !op.target.ids || op.target.ids.length)

/** The operations without the page's glows, for a slate that has those on its background. */
const onIts = (slate, operations) => (slate.nodes.some((node) => node?.options?.sbPart?.slot === 'glow') ? operations
  : undrawn(operations, new Set(operations.filter((op) => op.kind === 'add_nodes' && op.style?.part?.slot === 'glow').flatMap((op) => op.ids))))

/** Whether the page is as Slatebox laid it out: no note of it moved, reworded, restyled, added or taken out, nothing of anybody else's on it and no line of theirs to it. */
function isAsLaid(slate, view, operations) {
  const own = ownNotes(slate, view), nodes = (slate.nodes || []).filter((node) => node?.options?.id), mine = nodes.filter(({ options: o }) => o.sbPart?.section && own(o))
  const page = mine.find(({ options: o }) => o.id === view.frame?.noteId)
  if (!page) return false
  const f = boxOf(page.options), ids = new Set(mine.map(({ options: o }) => String(o.id)))
  if (nodes.some(({ options: o }) => !ids.has(String(o.id)) && meet(boxOf(o), f))) return false
  const link = mine.map(({ options: o }) => o).find((o) => isCreditNote(o) && o.link?.data)?.link.data
  const laid = linkCredit(applied({ options: {}, nodes: [] }, onIts(slate, operations).filter(({ kind }) => kind !== 'delete_nodes' && kind !== 'update_slate')), link).nodes
  if (laid.length !== mine.length || linesOf(laid, ids).join() !== linesOf(nodes, ids).join()) return false
  const read = (node) => JSON.stringify(readWritableNote(node), (_key, value) => (typeof value === 'number' ? Math.round(value * 2) / 2 : value))
  const by = new Map(laid.map((node) => [String(node.options.id), read(node)]))
  return mine.every((node) => by.get(String(node.options.id)) === read(node))
}

/**
 * The page laid out again with a place for a picture, or null: when somebody changed it by hand (their changes would be lost), or when
 * its words leave no room for one. → { operations, slate: as it is then, record: its view }
 */
export function laidWithPlace(slate, record) {
  try {
    if (!record?.content) return null
    // (the credit of a page made as its own slate is linked after it is laid out: actions/infographics/create.mjs)
    const now = [false, true].map((linkedAfter) => relayout(slate, { asItWas: true, linkedAfter })).find(({ operations }) => isAsLaid(slate, record, operations))
    if (!now) return null
    const again = relayout(slate, { asItWas: true, picture: true }), operations = onIts(slate, again.operations)
    if (again.compiled.problems.length > now.compiled.problems.length) return null
    const then = applied(slate, operations), { hero: _empty, ...view } = recordView(then)
    return { operations, slate: then, record: view }
  } catch (error) {
    console.warn('[infographics] no new layout for a picture:', error?.message)
    return null
  }
}
