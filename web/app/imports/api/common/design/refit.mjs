// A page in another size, with everything on it laid out again. The page is scaled as one piece, and the room a new shape has more (or
// less) goes where nothing is cut by it: between two lines, over a picture, inside a band of color. So what stood on something stands on
// it still, and what ran to the page's edge still does. Where a page turned on its side has a picture and words, they may stand beside
// each other instead. Each way is judged, and the first with nothing wrong is taken. Pure: boxes in, boxes out.

const tidy = (n) => Math.round(n * 100) / 100
const within = (n, low, high) => Math.min(high, Math.max(low, n))
/** Two pages of one shape: the same design, larger or smaller. */
export const sameShape = (a, b) => Math.abs(a.width / a.height / (b.width / b.height) - 1) < 0.04

const around = (boxes) => {
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y))
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y }
}
const meets = (a, b, by = 0) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > by && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > by
const shared = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
const holds = (a, b, share = 0.9) => shared(a, b) > b.width * b.height * share
// the two directions of a page, by the names each has there
const SIDE = { x: { at: 'x', long: 'width', near: 'left', far: 'right' }, y: { at: 'y', long: 'height', near: 'top', far: 'bottom' } }

/**
 * page: { x, y, width, height } as it is; to: { width, height }; parts: [{ id, box, stretch, keeps, words, art, runsOff, ink, size, set, grid, fill, color, elastic }], the last on top.
 *   stretch: a plain shape or a photo, which may take another shape; a drawing keeps its own. fill: its color
 *   keeps: a logo, which keeps its shape as a drawing does
 *   words: the side its lines stand on, 'left', 'right' or 'middle'; null for what is not words alone. size, color: of its letters
 *   ink: where the letters are, or what a drawing paints; its box when it is not said
 *   print: the least size its letters may have on paper
 *   set(scale, width, least): the same words, larger or smaller, in lines no wider than width → { scale, width, height, at(x, y) → box }
 *   art: a drawing; those that touch are one picture. runsOff: a drawing with something drawn at its right edge, or { left, right, top, bottom }
 *   grid: what a drawing paints, { n, at: [row by row: a color, '?' or null] }. elastic: a drawing that may be stretched (a frame)
 * → { boxes: [{ id, x, y, width, height, scale, crop, stretched, ink }], scale, moved, huddled, panel } huddled: no way fills this shape. panel: the part of the page a picture stands on when it ends in a
 * straight line inside the page, { x, y, width, height }: with a shade of its own there, the line is the panel's edge. crop: the part of a drawing that
 * shows, [x, y, width, height] of 1, when the rest would hang off the page; moved: the shape changed, so words stand somewhere else.
 */
export function refit(page, to, parts, { split = true, paper = null, least = null } = {}) {
  const model = modelOf(page, parts), by = Math.min(to.width / page.width, to.height / page.height), moved = !sameShape(page, to)
  if (!parts.length) return { boxes: [], scale: by, moved, faults: 0, wrong: 0, over: [] }
  const judge = judgeOf(model, to, paper), floor = least ?? 0, turn = to.width / to.height / (page.width / page.height)
  const done = (laid) => ({ boxes: laid.boxes.map((box, i) => finished(page, to, box, box.flush ? { ...model.parts[i], words: 'left' } : model.parts[i])), scale: laid.scale, moved, faults: best.faults, wrong: best.wrong, over: best.over, ...(held && !inside && { strays: true }), ...(huddled(model, to, laid) && { huddled: true }), ...(laid.panel && { panel: { x: tidy(page.x + laid.panel.x), y: tidy(page.y + laid.panel.y), width: tidy(laid.panel.width), height: tidy(laid.panel.height) } }) })
  // (a slant of color under it all: words stand in what is left over it)
  const slant = model.parts.some(({ art, elastic }) => art && elastic)
  let best = null, held = false, inside = false
  const take = (drawn, worse = 0) => { if (!drawn) return false; const laid = stickersOf(model, to, drawn), said = judge(laid), faults = said.reduce((sum, [cost]) => sum + cost, worse); if (!best || faults < best.faults) best = { laid, faults, wrong: faults - worse, over: [...new Set(said.filter(([, what]) => what === 'on words').flatMap(([, , ...of]) => of))] }; return faults === 0 }
  const ways = split ? [turn >= 1.25 && to.width >= to.height * 0.95 && beside, turn <= 0.9 && (page.width >= page.height * 1.05 || parts.some(({ cutAt }) => cutAt?.right)) && stacked] : []
  // a drawing with the headline inside it, a zipper open around its words, holds them in a wide shape too; hills run on from side to side
  held = Boolean(ways[0] && carries(model))
  // (a headline built of several words, each larger than the last, stays the one piece it is)
  if ((moved || model.words.some(({ print }) => print)) && take(asBlock(model, to))) return done(best.laid)
  // (on a strip the name stands beside its list, not over it)
  if (to.width >= to.height * 2.2 && plainWords(model)) for (const sink of model.pictures.some(({ longX }) => longX) ? [0.62, 0.5, ...model.sinks] : [0]) for (const share of [1, 0.8, 0.6]) for (const small of [1, 0.85, 0.7]) if (take(apart(model, to, asRows(model, to, { by: by * share, sink, follow: true }), floor * small))) return done(best.laid)
  best = null
  // (words with no picture beside them fill the height of a wide page, as far as their margins let them: larger, and in fewer, longer lines)
  if (ways[0] && !held && plainWords(model)) {
    const head = model.words.filter(({ size }) => size === model.largest), longer = [null, ...(head.length === 1 && !model.cover.length ? (head[0].folds?.() ?? []).filter(({ text }) => even(text)) : [])], most = model.cover.length ? Math.max(to.width / page.width, to.height / page.height) / by : 3
    for (const share of [3, 2.7, 2.4, 2.2, 2, 1.85, 1.7, 1.55, 1.42, 1.3, 1.2, 1.1].filter((n) => n <= most * 1.02)) for (const fold of longer) for (const small of [1, 0.85]) for (const sink of model.pictures.some(({ longX }) => longX) ? [...model.sinks, 0.5, 0.62] : [0]) {
      const top = fold && { ...head[0], set: fold.set }, joinedUp = (one) => (top && one === head[0] ? top : one), rows = asRows({ ...model, parts: model.parts.map(joinedUp), words: model.words.map(joinedUp) }, to, { by: by * share, floor: floor * small, follow: true, sink })
      const laid = rows && midway(model, to, rows)
      if (!laid || !fills(model, to, laid) || (fold && laid.boxes.find(({ id }) => id === head[0].id).scale < by * share * 0.97)) continue
      if (fold) laid.boxes.find(({ id }) => id === head[0].id).text = fold.text
      if (take(laid)) return done(best.laid)
    }
    best = null
  }
  const hills = ways[0] && to.width <= to.height * 2.2 && band(model)
  // (words on a plate: the plate is as high as the new page, and what lay over and under it lies at its sides)
  if (ways[0]) for (const high of [0.92, 0.86, 0.8]) if (take(tableOf(model, to, high))) return done(best.laid)
  if (held) for (const small of [1, 0.85, 0.7]) for (const from of [0, 0.12, 0.25, 0.4]) for (const single of model.words.some(({ print }) => print) ? [false, 'middle'] : [false]) if (take(heldBy(model, to, floor * small, from, single))) { inside = true; return done(best.laid) }
  // (on a small card its lines stand closer before any of them would have to leave the open room)
  if (held && model.words.some(({ print }) => print)) for (const from of [0, 0.12, 0.25, 0.4]) if (take(heldBy(model, to, floor * 0.75, from, 'middle', true))) { inside = true; return done(best.laid) }
  // (where every picture runs from side to side a headline of short lines gets longer ones: as large as it can be, with the lines nearest to what they were)
  const tops = ways[0] && !held && !model.cover.length && model.pictures.length > 0 && model.pictures.every(({ longX }) => longX) ? model.words.filter(({ size }) => size === model.largest) : [], folds = tops.length === 1 ? (tops[0].folds?.() ?? []).filter(({ text }) => even(text)) : []
  if (folds.length) for (const share of [2.6, 2.3, 2, 1.8, 1.6, 1.45, 1.3, 1.15, 1]) for (const fold of folds) for (const small of [1, 0.85, 0.7]) for (const sink of [...model.sinks, 0.5, 0.62]) {
    const longer = { ...tops[0], set: fold.set }, joined = (one) => (one === tops[0] ? longer : one), laid = asRows({ ...model, parts: model.parts.map(joined), words: model.words.map(joined) }, to, { by: by * share, floor: floor * small, sink }), top = laid?.boxes.find(({ id }) => id === tops[0].id)
    if (!laid || top.scale < by * share * 0.97 || top.ink.x + top.ink.width > to.width * 0.955) continue
    top.text = fold.text
    if (take(laid)) return done(best.laid)
  }
  if (best?.laid.boxes.some(({ text }) => text)) best = null
  if (held || hills) for (const small of [1, 0.85, 0.7]) for (const share of [1.9, 1.6, 1.35, 1.15, ...SHARES.slice(0, 6)]) for (const sink of held ? model.sinks : [...model.sinks, 0.5, 0.62]) for (const lean of model.leans) if (take(asRows(model, to, { by: by * share, floor: floor * small, sink, lean }))) return done(best.laid)
  // (a square keeps the arrangement of its upright page where that has room: beside the words its picture would be small, in a corner)
  if (ways[0] && !held && to.width < to.height * 1.2 && model.pictures.length + model.cover.length) for (const small of [1, 0.85, 0.7]) for (const share of SHARES.slice(0, 7)) for (const sink of model.sinks) for (const lean of model.leans) {
    const laid = asRows(model, to, { by: by * share, floor: floor * small, sink, lean }), at = laid && inkAt(model, laid.boxes)
    if (laid && model.words.every((word) => { const ink = at(word); return Math.min(ink.x, ink.y, to.width - ink.x - ink.width, to.height - ink.y - ink.height) >= Math.min(to.width, to.height) * 0.038 }) && take(laid)) return done(best.laid)
  }
  for (const way of ways) if (way) for (const small of [1, 0.85, 0.7, 0.55]) for (const last of way === beside ? sidesOf(model) : [false]) for (const high of way === beside && slant ? [1, 0.75, 0.6, 0.48] : [1]) if (take(way(model, to, floor * small, { last, high }))) return done(best.laid)
  // (a small card has no room for two columns beside its picture: one list then)
  if (ways[0] && model.words.some(({ print }) => print)) for (const small of [1, 0.85, 0.75]) for (const last of sidesOf(model)) for (const high of slant ? [1, 0.75, 0.6, 0.48] : [1]) if (take(beside(model, to, floor * small, { last, high, single: true }))) return done(best.laid)
  for (const small of floor ? [1, 0.85, 0.7, 0.5, 0] : [0]) for (const share of SHARES) for (const sink of model.sinks) for (const lean of model.leans) for (const follow of model.cover.length ? [true, false] : [false]) {
    if (take(asRows(model, to, { by: by * share, floor: floor * small, sink, lean, follow }))) return done(best.laid)
  }
  for (const way of ways) if (way) for (const small of [1, 0.7, 0.4, 0]) for (const last of way === beside ? sidesOf(model) : [false]) for (const single of way === beside && model.words.some(({ print }) => print) ? [false, true] : [false]) take(way(model, to, floor * small, { always: true, last, single }), single ? 0.3 : 0.25)
  // (every line somebody gave stays on a small card: its picture gets less room, and the lines stand closer)
  if (best?.wrong !== 0 && model.words.some(({ print }) => print)) {
    if (!held && carries(model)) for (const from of [0, 0.12, 0.25, 0.4]) if (take(heldBy(model, to, floor * 0.75, from, 'middle', true))) return done(best.laid)
    const bands = [false, true].flatMap((high) => [0.55, 0.45, 0.36, 0.28].map((share) => () => banded(model, to, floor * 0.75, share, high))), sides = [0.45, 0.38, 0.32, 0.26].flatMap((narrow) => sidesOf(model).map((last) => () => beside(model, to, floor * 0.75, { last, single: true, narrow })))
    // (a bookmark is filled from its top to its foot: side by side there both would be tiny, in the middle of nothing)
    for (const way of to.height > to.width * 2.2 ? [...bands, ...sides] : [...sides, ...bands]) if (take(way())) return done(best.laid)
  }
  // (on a bookmark, too, a zipper holds its words in one list)
  if (!held && model.words.some(({ print }) => print) && carries(model)) for (const from of [0, 0.12, 0.25, 0.4]) take(heldBy(model, to, floor * 0.75, from, 'middle'), 0.1)
  // (a cloth under it all lies under the whole new page, whatever stands on it)
  if (model.cover.length) take(asCard(model, to, true), 0.4)
  take(asCard(model, to), 0.5)
  return done(best.laid)
}
// (no letters are drawn smaller)
const SMALLEST = 4
// (nor larger: one word held at it while the others grow would no longer be the large one)
const LARGEST = 500
const SHARES = [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58, 0.52]

/** The page read once: what is words, what is a picture, what runs off which edge, what is only ground. All from the page's own corner. */
function modelOf(page, all) {
  const { width: W, height: H } = page, edge = Math.min(W, H) * 0.012, here = (b) => ({ x: b.x - page.x, y: b.y - page.y, width: b.width, height: b.height })
  const parts = all.map((one) => {
    const box = here(one.box), ink = one.ink ? here(one.ink) : box, off = typeof one.runsOff === 'object' && one.runsOff ? one.runsOff : null
    const reach = { left: ink.x <= edge, right: W - ink.x - ink.width <= edge, top: ink.y <= edge, bottom: H - ink.y - ink.height <= edge, ...one.cutAt }
    // (a whole thing that only touches the edge may stand anywhere; one that is cut there belongs there)
    const ends = Object.fromEntries(Object.entries(reach).map(([side, at]) => [side, at && !one.words && (off ? off[side] : side !== 'right' || one.runsOff !== false)]))
    // (a band from side to side is one, however little of it is drawn at the one end)
    if (off && one.art) for (const [near, far] of [['left', 'right'], ['top', 'bottom']]) if (reach[near] && reach[far] && (ends[near] || ends[far])) ends[near] = ends[far] = true
    return { ...one, box, ink, reach, ends, letters: Boolean(one.words || one.set), longX: ends.left && ends.right, longY: ends.top && ends.bottom }
  })
  const shapes = parts.filter((one) => one.stretch || one.elastic)
  // a plain shape that is ground: at an edge, or against another one; the rest are things, a button or a rule
  for (const one of shapes) one.ground = one.elastic || Object.values(one.reach).some(Boolean) || shapes.some((other) => other !== one && !other.elastic && meets(one.box, other.box, -0.5))
  const cover = parts.filter((one) => one.art && !one.elastic && one.longX && one.longY)
  // a drawing on a piece of ground of its own: it stays in the middle of it
  for (const one of parts) if ((one.art || one.keeps) && !one.elastic && !cover.includes(one)) one.on = shapes.find((shape) => shape.ground && !shape.elastic && !(shape.longX && shape.longY) && holds(shape.box, one.box, 0.97) && shape.box.width * shape.box.height < one.box.width * one.box.height * 3)
  const loose = parts.filter((one) => !one.letters && !one.ground && !cover.includes(one) && !one.on), pictures = []
  for (const one of loose) {
    const near = pictures.filter(({ of }) => of.some((other) => (one.art && other.art ? meets(one.box, other.box) : meets(one.ink, other.ink))))
    pictures.push({ of: [...near.flatMap(({ of }) => of), one] })
    for (const was of near) pictures.splice(pictures.indexOf(was), 1)
  }
  for (const one of pictures) {
    one.ink = around(one.of.map(({ ink }) => ink))
    one.ends = Object.fromEntries(['left', 'right', 'top', 'bottom'].map((side) => [side, one.of.some(({ ends }) => ends[side])]))
    one.longX = one.ends.left && one.ends.right; one.longY = one.ends.top && one.ends.bottom
  }
  const words = parts.filter(({ letters }) => letters), largest = Math.max(0, ...words.map(({ size }) => size ?? 0))
  const sinks = pictures.some(({ ends }) => Object.values(ends).some(Boolean)) ? [0, 0.2, 0.35] : [0]
  return { page, W, H, edge, parts, shapes, cover, pictures, words, largest, sinks, leans: cover.length || pictures.some(({ longX, longY }) => longX || longY) ? [null, 0, 1] : [null] }
}

/** Whether a drawing over the whole page has its headline inside: something of it on both sides of the words, nothing of it behind them. */
function carries({ cover, words, largest }) {
  const head = words.find(({ size }) => size === largest), grids = cover.filter(({ grid }) => grid)
  if (!head || !grids.length || lies(head, { of: grids }, 0.1)) return false
  const rows = [0.1, 0.5, 0.9].map((n) => head.ink.y + head.ink.height * n), at = (from, to, y) => Array.from({ length: 24 }, (_, i) => from + ((to - from) * (i + 0.5)) / 24).some((x) => grids.some((one) => paintAt(one, one.box, [x, y]) !== null))
  return rows.some((y) => at(0, head.ink.x, y) && at(head.ink.x + head.ink.width, grids[0].box.x + grids[0].box.width, y))
}
/** Whether its picture is a low band along the top or the foot, cut at both sides: hills, a row of flags. */
const band = ({ W, H, cover, pictures }) => !cover.length && pictures.length > 0 && pictures.some(({ longX, ends, ink }) => longX && ends.top !== ends.bottom && ink.height < H * 0.42 && ink.width > W * 0.97)

/** Words at a size: as they were set, or a plain box when nobody can say. */
const setAt = (one, scale, most = Infinity, least = 0, loose = false) => one.set?.(scale, most, least, loose) ?? { scale, width: one.ink.width * scale, height: one.ink.height * scale, at: (x, y) => ({ x: x - (one.ink.x - one.box.x) * scale, y: y - (one.ink.y - one.box.y) * scale, width: one.box.width * scale, height: one.box.height * scale }) }
/** How much larger or smaller these words get: with the page, and small ones never under what can be read while there is room. */
const sizeFor = (one, by, floor, largest) => (one.size ? Math.max(by, (one.print ?? SMALLEST) / one.size, Math.min(floor / one.size, (largest * by * 0.6) / one.size, 2.6 * by)) : by)

/**
 * One direction of the page: what stands in it from one side to the other, in blocks nothing may cut, and the gaps between them.
 * things: [{ from, to, long (its new length), near, far (belongs at that edge), tight }]. → { at(n): where a place of the old page is now, over } or null: no room
 */
function mapped(length, now, things, { by, sink = 0, spread = true, lean = [1, 1], keep }) {
  const blocks = []
  for (const one of [...things].sort((a, b) => a.from - b.from)) {
    const last = blocks.at(-1)
    if (last && one.from < last.to - Math.min(1, length * 0.002)) { last.of.push(one); last.to = Math.max(last.to, one.to) } else blocks.push({ of: [one], from: one.from, to: one.to })
  }
  if (!blocks.length) return { at: (n) => (n / length) * now, blocks }
  for (const block of blocks) {
    const scale = Math.max(...block.of.map((one) => one.scale ?? by))
    // each about its own middle, so a larger line in a row stays in its row
    const spans = block.of.map((one) => { const middle = ((one.from + one.to) / 2 - block.from) * scale; return [middle - one.long / 2, middle + one.long / 2] })
    block.scale = scale; block.start = Math.min(...spans.map(([a]) => a)); block.long = Math.max(...spans.map(([, b]) => b)) - block.start
    block.near = block.of.some(({ near }) => near); block.far = block.of.some(({ far }) => far)
  }
  const first = blocks[0], last = blocks.at(-1)
  const gaps = [{ was: Math.max(0, first.from), end: true, shut: first.near }, ...blocks.slice(1).map((block, i) => ({ was: block.from - blocks[i].to, line: Math.min(...[blocks[i], block].flatMap(({ of }) => of.map((one) => one.line ?? Infinity))) })), { was: Math.max(0, length - last.to), end: true, shut: last.far }]
  const over = [first.near ? first.long * sink : 0, last.far && last !== first ? last.long * sink : last.far && !first.near ? last.long * sink : 0]
  for (const [i, gap] of gaps.entries()) {
    const side = i === 0 ? 0 : 1, natural = gap.was * by
    // lines that stand together do so still; what lets go of an edge is a fault, so a shut gap stays shut
    gap.together = !gap.end && gap.was < gap.line * 0.9
    gap.hangs = !gap.end && [blocks[i - 1], blocks[i]].some(({ of }) => of.some((one) => one.hangs))
    gap.long = gap.shut ? -over[side] : natural
    gap.least = gap.shut ? gap.long : gap.end ? Math.min(natural, Math.max(natural * 0.55, keep)) : natural * (gap.hangs ? 1 : gap.together ? 0.85 : 0.35)
    if (gap.end && !gap.shut) { gap.long = Math.max(gap.long, keep); gap.least = Math.max(gap.least, Math.min(keep, gap.was * by * 1.2)) }
    gap.gives = gap.shut ? 0 : gap.end ? (spread ? (natural + 1) * lean[side] : 1e4 * lean[side]) : gap.together && !gap.hangs ? natural * 0.12 : spread ? Math.max(natural, gap.hangs ? now * 0.03 : 0) + 1 : natural * 0.05
  }
  const solid = blocks.reduce((sum, { long }) => sum + long, 0), room = now - solid, wants = gaps.reduce((sum, { long }) => sum + long, 0), can = gaps.reduce((sum, { least }) => sum + least, 0)
  if (room < can - 0.5) return null
  if (room < wants) { const share = wants - can > 0 ? (room - can) / (wants - can) : 0; for (const gap of gaps) gap.long = gap.least + (gap.long - gap.least) * share } else {
    const gives = gaps.reduce((sum, { gives: g }) => sum + g, 0), more = room - wants
    if (gives) for (const gap of gaps) gap.long += (more * gap.gives) / gives
    else if (more > now * 0.01) return null // nowhere to put it: everything belongs to an edge
  }
  const points = [[0, 0]]
  let at = gaps[0].long
  blocks.forEach((block, i) => { block.at = at - block.start; points.push([block.from, at], [block.to, at + block.long]); at += block.long + gaps[i + 1].long })
  points.push([length, now])
  const place = (n) => {
    if (n <= 0) return n * by
    if (n >= length) return now + (n - length) * by
    for (let i = 1; i < points.length; i += 1) if (n <= points[i][0]) { const [[a, b], [c, d]] = [points[i - 1], points[i]]; if (c - a > 1e-6) return b + ((n - a) / (c - a)) * (d - b) }
    return now
  }
  return { at: place, blocks, middle: (one) => { const block = blocks.find(({ of }) => of.includes(one)); return block.at + ((one.from + one.to) / 2 - block.from) * block.scale } }
}

/** The page as one piece at one size, with the room left over put where nothing is cut by it. */
function asRows(model, to, { by, floor = 0, sink = 0, lean = null, spread = true, follow = false }) {
  const { W, H, parts, pictures, cover, words, largest } = model, across = to.width / W, down = to.height / H, keep = Math.min(to.width, to.height) * 0.036
  const scaleOf = ({ longX, longY }) => (longX && longY ? Math.max(across, down) : longX ? across : longY ? down : by)
  const drawn = pictures.map((one) => ({ one, scale: scaleOf(one) }))
  // words that lie on a picture go with it
  const under = new Map(words.map((word) => [word, drawn.find(({ one }) => holds(one.ink, word.ink, 0.8) && lies(word, one))]))
  const sizes = new Map(words.map((word) => [word, under.get(word) ? Math.max(by, (word.print ?? 0) / (word.size ?? 14), Math.min(under.get(word).scale, by * 1.3)) : sizeFor(word, by, floor, largest)]))
  const widest = (word) => {
    const side = word.words === 'right' ? word.ink.x + word.ink.width : word.words === 'left' ? W - word.ink.x : 2 * Math.min(word.ink.x + word.ink.width / 2, W - word.ink.x - word.ink.width / 2)
    const mates = words.filter((other) => other !== word && other.ink.y < word.ink.y + word.ink.height && other.ink.y + other.ink.height > word.ink.y).map(({ ink }) => (word.words === 'right' ? word.ink.x + word.ink.width - ink.x - ink.width : ink.x - word.ink.x)).filter((n) => n > word.ink.width)
    return Math.max(word.ink.width * by * 1.02, Math.min((mates.length ? Math.min(...mates) * 0.96 * across : (word.words === 'middle' ? side * across - 2 * keep : side * across - keep)), to.width - 2 * keep))
  }
  const sets = new Map(words.map((word) => [word, setAt(word, sizes.get(word), sizes.get(word) > by * 1.01 && !under.get(word) ? widest(word) : Infinity, Math.max(by, (word.print ?? 0) / (word.size ?? 14)))]))
  // lines of one size stay lines of one size, and none gets larger than one that was larger
  for (const word of words) {
    const alike = words.filter((other) => !under.get(other) && (other.size ?? 0) > word.size * 0.88), least = Math.min(...alike.map((other) => ((sets.get(other).scale ?? by) * Math.max(other.size, word.size)) / word.size))
    if (word.size && !under.get(word) && sets.get(word).scale > least * 1.02) sets.set(word, setAt(word, Math.max(least, (word.print ?? 0) / word.size), widest(word), Math.max(by, (word.print ?? 0) / word.size)))
  }
  // (words that print keeps larger than their page stand further apart, too, so two columns stay two)
  const large = Math.max(...words.filter((word) => word.print && !under.get(word)).map((word) => sets.get(word).scale * (word.size >= largest * 0.9 ? 0 : 1)), 0), apart = large > by * 1.15 ? Math.max(by, Math.min(across, large)) : by
  const thing = (axis) => (item, ink, scale, long, more = {}) => { const { at, long: size } = SIDE[axis]; return { item, from: ink[at], to: ink[at] + ink[size], long, scale, ...more } }
  const line = (axis) => {
    const { long, near, far } = SIDE[axis], make = thing(axis), flag = axis === 'x' ? 'longX' : 'longY'
    const things = [
      ...drawn.filter(({ one }) => !one[flag]).map(({ one, scale }) => make(one, one.ink, scale, one.ink[long] * scale, { near: one.ends[near], far: one.ends[far] })),
      // (across a page words keep the place they begin at, however wide they get)
      ...words.map((word) => make(word, word.ink, apart, axis === 'x' ? word.ink.width * apart : sets.get(word).height, { line: axis === 'y' ? word.size ?? word.ink.height : undefined })),
    ]
    // words that stand in an empty corner of a picture's box, over it or under it, are not held by it: they may go further off
    if (axis === 'y') for (const thing of things.filter(({ item }) => item.of)) {
      const beside = things.filter(({ item, from, to }) => !item.of && !under.get(item) && from < thing.to && to > thing.from), middleOf = (thing.from + thing.to) / 2
      if (!beside.length || beside.some(({ item }) => item.ink && lies(item, thing.item, 0.02))) continue
      const above = beside.filter(({ from, to }) => (from + to) / 2 < middleOf), below = beside.filter((one) => !above.includes(one)), scale = thing.scale
      const from = Math.max(thing.from, ...above.map(({ to }) => to)), to = Math.min(thing.to, ...below.map(({ from: n }) => n))
      if (to - from < (thing.to - thing.from) * 0.25 || (thing.near && from > thing.from) || (thing.far && to < thing.to)) continue
      Object.assign(thing, { was: [thing.from, thing.to], from, to, long: (to - from) * scale, hangs: true })
    }
    const side = axis === 'x' && words.length ? (words.every((one) => one.words === 'left') ? [0.12, 1] : words.every((one) => one.words === 'right') ? [1, 0.12] : [1, 1]) : [1, 1]
    return { things, map: mapped(axis === 'x' ? W : H, axis === 'x' ? to.width : to.height, things, { by, sink, spread: spread || axis === 'x', lean: side, keep }) }
  }
  const x = line('x'), y = line('y')
  if (!x.map || !y.map) return null
  const now = new Map()
  const middle = (item) => [x, y].map(({ things, map }) => { const one = things.find((each) => each.item === item); return one ? map.middle(one) + (one.was ? ((one.was[0] + one.was[1]) / 2 - (one.from + one.to) / 2) * one.scale : 0) : null })
  for (const { one, scale } of drawn) {
    const [cx, cy] = middle(one), wide = one.ink.width * scale, tall = one.ink.height * scale
    const left = cx === null ? (to.width - wide) * (lean ?? 0.5) : cx - wide / 2, top = cy === null ? (to.height - tall) * 0.5 : cy - tall / 2
    now.set(one, { left, top, scale })
    for (const part of one.of) now.set(part, scaled(part, one.ink, left, top, scale))
  }
  // (words on a picture that covers the page stay across from the same part of it)
  const all = follow && cover[0], grown = all && Math.max(to.width / all.ink.width, to.height / all.ink.height)
  const followed = (x) => (to.width - all.ink.width * grown) * (lean ?? 0.5) + (x - all.ink.x) * grown
  for (const word of words) {
    const set = sets.get(word), [mx, cy] = middle(word), side = (word.ink.width * apart) / 2, cx = !all ? mx : word.words === 'left' ? followed(word.ink.x) + side : word.words === 'right' ? followed(word.ink.x + word.ink.width) - side : followed(word.ink.x + word.ink.width / 2), on = under.get(word)
    const half = side, left = on ? now.get(on.one).left + (word.ink.x + word.ink.width / 2 - on.one.ink.x) * on.scale - set.width / 2 : word.words === 'left' ? cx - half : word.words === 'right' ? cx + half - set.width : cx - set.width / 2
    const top = on ? now.get(on.one).top + (word.ink.y + word.ink.height / 2 - on.one.ink.y) * on.scale - set.height / 2 : cy - set.height / 2
    now.set(word, { ...set.at(left, top), scale: set.scale, ink: { x: left, y: top, width: set.width, height: set.height } })
  }
  for (const one of parts.filter(({ ground }) => ground)) {
    const [x0, x1] = [x.map.at(one.box.x), x.map.at(one.box.x + one.box.width)], [y0, y1] = [y.map.at(one.box.y), y.map.at(one.box.y + one.box.height)]
    const box = one.elastic ? { x: one.box.x * across, y: one.box.y * down, width: one.box.width * across, height: one.box.height * down } : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
    now.set(one, { ...box, scale: by, ...(one.elastic && { stretched: by }) })
  }
  for (const one of parts.filter(({ on }) => on)) {
    const [was, is] = [one.on.box, now.get(one.on)], scale = Math.min(is.width / was.width, is.height / was.height)
    const cx = is.x + is.width / 2 + (one.box.x + one.box.width / 2 - was.x - was.width / 2) * scale, cy = is.y + is.height / 2 + (one.box.y + one.box.height / 2 - was.y - was.height / 2) * scale
    now.set(one, { x: cx - (one.box.width * scale) / 2, y: cy - (one.box.height * scale) / 2, width: one.box.width * scale, height: one.box.height * scale, scale })
  }
  for (const one of cover) {
    // the part of it that shows is the part the words stood on, or one of its sides
    const scale = Math.max(to.width / one.ink.width, to.height / one.ink.height), wide = one.ink.width * scale, tall = one.ink.height * scale
    now.set(one, scaled(one, one.ink, (to.width - wide) * (lean ?? 0.5), (to.height - tall) * (lean ?? 0.5), scale))
  }
  return { boxes: parts.map((one) => ({ id: one.id, ...now.get(one) })), scale: by }
}
/** A part of a picture, where its picture is now. */
const scaled = ({ box, ink }, from, left, top, scale) => ({ x: left + (box.x - from.x) * scale, y: top + (box.y - from.y) * scale, width: box.width * scale, height: box.height * scale, scale, ink: { x: left + (ink.x - from.x) * scale, y: top + (ink.y - from.y) * scale, width: ink.width * scale, height: ink.height * scale } })
/** Whether words stand on what a picture paints, and not only in a corner of its box. */
const lies = (word, { of }, share = 0.7) => {
  const spots = SPOTS.map(([x, y]) => [word.ink.x + word.ink.width * x, word.ink.y + word.ink.height * y])
  return spots.filter((spot) => of.some((one) => (one.art ? paintAt(one, one.box, spot) !== null : inside(one.box, spot)))).length > spots.length * share
}
const inside = (box, [x, y]) => x >= box.x && y >= box.y && x <= box.x + box.width && y <= box.y + box.height
const SPOTS = [0.08, 0.5, 0.92].flatMap((y) => [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((x) => [x, y]))
/** What a drawing paints at a place, its box being there: a color, '?' or null for nothing. */
function paintAt({ grid }, box, [x, y]) {
  if (!inside(box, [x, y])) return null
  if (!grid) return '?'
  const { n, at } = grid, col = within(Math.floor(((x - box.x) / box.width) * n), 0, n - 1), row = within(Math.floor(((y - box.y) / box.height) * n), 0, n - 1)
  return at[row * n + col] ?? null
}

/** Only the words, as large as they fit in a place, in the middle of it. The room a picture had between them is not kept. */
function column(model, room, floor, { middle = true, most = Infinity, single = false, dense = false } = {}) {
  if (single) return listOf(model, room, floor, { middle: single === 'middle', dense })
  // (lines set in the middle of a picture begin under a headline that begins at the left, now that they stand under it)
  const head = model.words.find(({ size }) => size === model.largest), alone = (word) => head?.words === 'left' && word.words === 'middle' && model.words.every((other) => other === word || other.words === 'middle' || other.ink.y > word.ink.y + word.ink.height || other.ink.y + other.ink.height < word.ink.y)
  const words = model.words.map((word) => (alone(word) ? { ...word, words: 'left', ink: { ...word.ink, x: head.ink.x }, box: { ...word.box, x: word.box.x + head.ink.x - word.ink.x } } : word)).sort((a, b) => a.ink.y - b.ink.y), block = around(words.map(({ ink }) => ink)), rows = []
  for (const word of words) { const row = rows.at(-1); if (row && word.ink.y < row.foot - Math.min(word.ink.height, row.foot - row.head) * 0.2) { row.of.push(word); row.foot = Math.max(row.foot, word.ink.y + word.ink.height) } else rows.push({ of: [word], head: word.ink.y, foot: word.ink.y + word.ink.height }) }
  const near = Math.max(model.H * 0.045, 0), close = new Map()
  let y = 0
  rows.forEach((row, i) => { if (i) y += Math.min(row.head - rows[i - 1].foot, near); for (const word of row.of) close.set(word, { ...word, ink: { ...word.ink, x: word.ink.x - block.x, y: y + word.ink.y - row.head }, box: { ...word.box, x: word.box.x - block.x, y: y + word.box.y - row.head } }); y += row.foot - row.head })
  const own = { ...model, W: block.width, H: y, parts: [...close.values()], words: [...close.values()], pictures: [], cover: [] }
  for (const share of SHARES.concat([0.46, 0.4])) {
    const by = Math.min((room.width * 0.95) / block.width, room.height / y, most) * share, wide = block.width * by, tall = room.height
    const laid = asRows({ ...own }, { width: Math.max(wide, room.width * 0.999), height: tall }, { by, floor, spread: false })
    if (!laid) continue
    const inks = laid.boxes.map(({ ink }) => ink), all = around(inks), dx = room.x + (middle ? (room.width - all.width) / 2 - all.x : -all.x)
    if (all.width > room.width + 1 || all.height > room.height + 1) continue
    const dy = room.y + (room.height - all.height) / 2 - all.y
    const boxes = new Map(laid.boxes.map((box) => [box.id, { ...box, x: box.x + dx, y: box.y + dy, ink: { ...box.ink, x: box.ink.x + dx, y: box.ink.y + dy } }]))
    return { boxes, scale: by }
  }
  return null
}

/**
 * An upright page turned into a wide one: the picture on one side, the words beside it, as large as they fit. Over each other, as they
 * would be from edge to edge, neither is seen. Null when the page has only words or only a picture, or words that belong on it.
 */
function beside(model, to, floor, { always = false, last = false, high = 1, single = false, narrow = 0 } = {}) {
  const { W, H, parts, cover, pictures, words, edge } = model
  if (parts.some(({ on, elastic, ground, reach }) => on || (ground && !elastic && !(reach.left && reach.right)))) return null
  // (a slant of color over the whole page is its ground, and is stretched to the new one)
  const art = [...cover, ...pictures.flatMap(({ of }) => of)].filter(({ elastic }) => !elastic), floors = parts.filter(({ ground, elastic }) => ground && !elastic)
  if (!art.length || !words.length || floors.length) return null
  const scene = around(art.map(({ ink }) => ink)), reach = { left: scene.x <= edge, right: W - scene.x - scene.width <= edge, top: scene.y <= edge, bottom: H - scene.y - scene.height <= edge }
  if (scene.width * scene.height < W * H * 0.15) return null
  // (words written on it: a plate, a bowl; without them it is an empty plate)
  // (small print on a night sky is no headline on a plate)
  if (model.largest > H * 0.04 && words.some((word) => word.size >= model.largest * 0.9 && art.some((one) => one.grid && lies(word, { of: [one] })))) return null
  // (a pattern at the top of its page, or all over it, covers its side of the page, too)
  const solid = Object.values(reach).filter(Boolean).length > 2 && art.some((one) => one.grid && one.grid.ends.top && one.grid.ends.bottom && (one.grid.ends.left || one.grid.ends.right) && one.grid.at.filter(Boolean).length > one.grid.at.length * 0.6 && holds(one.ink, scene, 0.95))
  // (a band from side to side with words over and under it stays one)
  if (!always && !narrow && reach.left && reach.right && !reach.top && !reach.bottom && scene.height < H * 0.8 && words.some(({ ink }) => ink.y < scene.y + scene.height * 0.2) && words.some(({ ink }) => ink.y > scene.y + scene.height * 0.8)) return null
  const cut = Object.fromEntries(['left', 'right', 'top', 'bottom'].map((side) => [side, art.some(({ ends }) => ends[side])]))
  // (what runs from top to bottom does so still, and is not cut at its sides for it)
  const plain = to.width * (narrow || (to.width < to.height * 1.25 || single ? 0.45 : 0.5)), stands = cut.top && cut.bottom && !cut.left && !cut.right ? (scene.width * to.height) / scene.height : 0, side = !narrow && stands > plain && stands < to.width * 0.6 ? stands : plain, air = art.some(({ said }) => said) ? Math.min(to.width, to.height) * 0.05 : 0
  const fits = Math.min((side - air) / scene.width, (to.height - (cut.top && cut.bottom ? 0 : air)) / scene.height), full = Math.max(side / scene.width, to.height / scene.height), most = solid ? full : Math.min(full, fits * (scene.height > H * 0.9 ? 1.65 : 1))
  const placed = (by) => {
    const wide = scene.width * by, tall = scene.height * by
    // (cut at both sides, it is as wide as its side of the page, or that side is as wide as it)
    const half = cut.left && cut.right && wide < side && wide > to.width * 0.12 ? wide : side
    const left = wide >= half ? (half - wide) / 2 : cut.right ? half - wide : cut.left ? 0 : (half - wide) / 2
    const top = (cut.top && !cut.bottom) || (reach.top && !reach.bottom) ? 0 : (cut.bottom && !cut.top) || (reach.bottom && !reach.top) ? to.height - tall : (to.height - tall) / 2
    return { half, left, top, wide, tall }
  }
  // at its sides it may lose a little, never a whole thing of it: a knife beside a plate stays in the picture, a bee over a flower too, and so do words
  const kept = (by) => {
    const { half, left, top } = placed(by), room = { x: 0, y: 0, width: half, height: to.height }
    return solid || art.every(({ ink, said }) => { const now = { x: left + (ink.x - scene.x) * by, y: top + (ink.y - scene.y) * by, width: ink.width * by, height: ink.height * by }; const clear = Math.min(to.width, to.height) * 0.036; return (!said || (now.x >= clear && now.y >= clear && now.y + now.height <= to.height - clear)) && shared(now, room) >= now.width * now.height * (said ? 0.999 : stands ? 0.98 : ink.width * ink.height < scene.width * scene.height * 0.2 ? 0.92 : 0.8) })
  }
  const by = [1, 0.75, 0.5, 0.25].map((share) => fits + (most - fits) * share).find(kept) ?? fits, { half, left, top, wide, tall } = placed(by), room = to.width - half
  // (what runs from the top to the foot is not made shorter to get narrower)
  if (narrow && cut.top && cut.bottom && tall < to.height - 1) return null
  const pad = Math.min(to.width, to.height) * 0.055, set = (gap) => column(model, { x: last ? pad : half + gap, y: pad, width: room - gap - pad, height: (to.height - pad * 2) * high }, floor, { single, dense: narrow > 0 })
  let laid = set(pad)
  // (large words want more air between them and the picture)
  const wants = laid && Math.max(...words.map((word) => (word.size ?? 0) * (laid.boxes.get(word.id)?.scale ?? 0))) * 0.36
  if (wants > pad) laid = set(wants) ?? (single ? laid : null)
  if (!laid) return null
  const boxes = parts.map((one) => ({ id: one.id, ...(laid.boxes.get(one.id) ?? (one.elastic ? { x: (one.box.x * to.width) / W, y: (one.box.y * to.height) / H, width: (one.box.width * to.width) / W, height: (one.box.height * to.height) / H, scale: laid.scale, stretched: Math.min(to.width / W, to.height / H) } : last ? { ...scaled(one, scene, room + left, top, by), card: { x: room, y: 0, width: half, height: to.height } } : { ...scaled(one, scene, left, top, by), right: half })) }))
  const line = art.some((one) => { const x = left + (one.ink.x + one.ink.width - scene.x) * by; return x > half + 1 || (one.ends.right && Math.abs(x - half) < to.width * 0.02) || (one.ends.top && top > 1) || (one.ends.bottom && top + tall < to.height - 1) || (one.ends.left && left > 1) })
  // (one ground runs through under both: what would end in a straight line beside the words grows faint there instead)
  if (last) {
    let open = false
    for (const box of boxes) if (box.card) { const one = art.find(({ id }) => id === box.id), x = left + (one.ink.x - scene.x) * by; if (x < -1 || (one.ends.left && x < to.width * 0.02)) { open = true; const from = Math.max(0, left + (one.box.x - scene.x) * by); box.soft = { left: Math.min(1, (to.width * 0.085) / Math.max(1, Math.min(one.box.width * by, half - from))) } } }
    return { boxes, scale: laid.scale, ...(open && { panel: { x: room, y: 0, width: half, height: to.height } }) }
  }
  if (line) for (const box of boxes) if (box.right) { const one = art.find(({ id }) => id === box.id), x = left + (one.ink.x + one.ink.width - scene.x) * by; if (x > half + 1 || (one.ends.right && x > half - to.width * 0.02)) box.soft = { right: Math.min(1, (to.width * 0.085) / Math.min(one.box.width * by, half - Math.max(0, box.x))) } }
  return { boxes, scale: laid.scale, ...(line && { panel: { x: 0, y: 0, width: half, height: to.height } }) }
}
/** The drawing over the whole new page, from some way down it, and all the words in the open room it leaves in its middle. */
function heldBy(model, to, floor, from, single = false, dense = false) {
  const { parts, cover, words } = model, now = new Map(), pad = Math.min(to.width, to.height) * 0.055
  if (parts.some((one) => !cover.includes(one) && !words.includes(one))) return null
  for (const one of cover) { const scale = Math.max(to.width / one.ink.width, to.height / one.ink.height); now.set(one, scaled(one, one.ink, (to.width - one.ink.width * scale) / 2, (to.height - one.ink.height * scale) * from, scale)) }
  const clear = (x, y) => cover.every((one) => paintAt(one, now.get(one), [x, y]) === null), COLS = 60, ROWS = 24
  // each row's open room about the middle; then the box in it that is largest for words
  const open = Array.from({ length: ROWS }, (_, r) => { const y = (to.height * (r + 0.5)) / ROWS; let half = 0; while (half < COLS / 2 && clear(to.width / 2 + (to.width * (half + 0.5)) / COLS, y) && clear(to.width / 2 - (to.width * (half + 0.5)) / COLS, y)) half += 1; return (half / COLS) * to.width })
  let room = null
  for (let a = 0; a < ROWS; a += 1) { let half = Infinity; for (let b = a; b < ROWS; b += 1) { half = Math.min(half, open[b]); const y = Math.max(pad, (to.height * a) / ROWS + pad * 0.6), one = { x: to.width / 2 - half + pad * 0.8, y, width: half * 2 - pad * 1.6, height: Math.min(to.height - pad, (to.height * (b + 1)) / ROWS - pad * 0.6) - y }; if (one.width > 0 && one.height > 0 && (!room || one.width * one.height > room.width * room.height)) room = one } }
  if (!room || room.width * room.height < to.width * to.height * 0.2) return null
  const laid = column(model, room, floor, { single, dense })
  return laid && { boxes: parts.map((one) => ({ id: one.id, ...(laid.boxes.get(one.id) ?? now.get(one)) })), scale: laid.scale }
}
/** The words as one list, a line under a line, in the largest size there is room for; its small letters no larger than need be. */
function listOf(model, room, floor, { middle = false, dense = false } = {}) {
  const rows = rowsOf(model), head = headOf(model)
  // (in a drawing's open room the headline keeps a little air: letters may be wider than thought)
  for (const share of (middle ? SHARES.slice(3) : SHARES).concat([0.46, 0.4, 0.34], dense ? [0.29, 0.25, 0.21] : [])) {
    const by = (room.width / head) * share, list = setRows(model, rows, room.width, by, floor, dense)
    if (list.tall > room.height + 1 || list.most > room.width + 1) continue
    return { boxes: list.at(room.x + (middle ? (room.width - list.most) / 2 : 0), room.y + (room.height - list.tall) / 2, room.x + room.width), scale: by }
  }
  return null
}
const headOf = (model) => Math.max(...model.words.filter(({ size }) => size === model.largest).map(({ ink }) => ink.width))
/** Which lines of a page stand in one row of a list, and in what order they are read. */
function rowsOf(model) {
  const across = (a, b) => a.ink.x < b.ink.x + b.ink.width && b.ink.x < a.ink.x + a.ink.width, bands = []
  for (const word of [...model.words].sort((a, b) => a.ink.y - b.ink.y)) { const last = bands.at(-1); if (last && word.ink.y < last.foot - Math.min(word.ink.height, last.foot - last.head) * 0.2) { last.of.push(word); last.foot = Math.max(last.foot, word.ink.y + word.ink.height) } else bands.push({ of: [word], foot: word.ink.y + word.ink.height, head: word.ink.y }) }
  const columnsOf = (of) => { const columns = []; for (const word of of) { const own = columns.filter((column) => column.some((other) => across(word, other))); if (own.length > 1) return null; if (own.length) own[0].push(word); else columns.push([word]) } return columns.sort((a, b) => a[0].ink.x - b[0].ink.x) }
  // (dishes and what they cost stay on one line; other columns are read one after the other: the day, its hours, then the place)
  const priced = bands.filter(({ of }) => of.length > 1).length > 2, rows = []
  // (a price stands at the right of its line, or is much shorter than its dish: "Lamb" and "22" are nearly as wide)
  const pair = ([a, b]) => (b.words === 'right' && a.words === 'left' && b.ink.width < b.ink.height * 4.5) || b.ink.width < a.ink.width * 0.5
  if (priced) for (const { of } of bands) { const [a, b] = [...of].sort((p, q) => p.ink.x - q.ink.x); rows.push(...(of.length === 2 && pair([a, b]) ? [[a, b]] : of.map((word) => [word]))) }
  else {
    const merged = []
    for (const { of } of bands) { const last = merged.at(-1), both = last && last.length > 1 && (columnsOf(last)?.length ?? 0) > 1 && columnsOf([...last, ...of]); if (both && both.length === columnsOf(last).length) last.push(...of); else merged.push([...of]) }
    // (the hours under the day come before what stands beside them)
    for (const of of merged) {
      const over = rows.at(-1)?.[0], columns = columnsOf(of), next = over && over.size !== model.largest && columns?.find((column) => across(over, column[0]))
      for (const word of (next ? [next, ...columns.filter((column) => column !== next)] : columns)?.flat() ?? of) rows.push([word])
    }
  }
  return rows
}
/** Rows set at a size, in no more than a width: how high and how wide they get, and their boxes at a place. dense: as near to each other as they can be read. */
function setRows(model, rows, width, by, floor, dense = false) {
  // (every line of the list begins at one edge, so that is how it is set)
  const flush = new Set(rows.map(([word]) => word).filter(({ left }) => left)), listed = (word) => (flush.has(word) ? { ...word, set: word.left } : word)
  const set = new Map(rows.flat().map((word) => [word, setAt(listed(word), sizeFor(word, word.size === model.largest ? by : by * 0.6, floor, model.largest), dense ? width * 0.91 : width, (word.print ?? SMALLEST) / (word.size ?? 14), dense && word.size < model.largest * 0.9)]))
  const letters = (word) => word.size * set.get(word).scale, high = (row) => Math.max(...row.map((word) => set.get(word).height)), wide = (row) => row.reduce((sum, word) => sum + set.get(word).width, 0) + (row.length - 1) * 12
  const gaps = rows.map((row, i) => {
    if (!i) return 0
    const [now, was] = [row[0], rows[i - 1][0]], apart = now.ink.y - was.ink.y - was.ink.height, far = apart > now.size * 1.2 || apart < 0
    return (dense && letters(was) > letters(now) * 1.3 ? letters(was) * 0.12 : 0) + Math.min(letters(now), letters(was)) * (dense ? (far ? 0.5 : apart > now.size * 0.2 ? 0.32 : 0.12) : far ? 0.75 : 0.4)
  })
  return {
    tall: rows.reduce((sum, row, i) => sum + high(row) + gaps[i], 0), most: Math.max(0, ...rows.map(wide)),
    at(left, top, right) {
      const boxes = new Map()
      let y = top
      rows.forEach((row, i) => { y += gaps[i]; row.forEach((word, n) => { const one = set.get(word), x = n ? right - one.width : left; boxes.set(word.id, { id: word.id, ...one.at(x, y), scale: one.scale, ...(flush.has(word) && { flush: true }), ink: { x, y, width: one.width, height: one.height } }) }); y += high(row) })
      return boxes
    },
  }
}
/**
 * A narrow page (a bookmark, a sticker) with its picture as a band across it, no higher than a share of the page, and the words as lists over
 * it and under it: what stood over the picture still does. high: the words over it begin at the head of the page. Null when words belong on
 * the picture.
 */
function banded(model, to, floor, share, high = false) {
  const { H, W, parts, cover, pictures, words, edge } = model, art = [...cover, ...pictures.flatMap(({ of }) => of)].filter(({ elastic }) => !elastic)
  if (!art.length || !words.length || parts.some(({ on, ground, elastic }) => on || (ground && !elastic))) return null
  // (several lines of about one size are no headline inside a drawing, whatever faint glow of it reaches them)
  const titled = words.length < 3 || model.largest > Math.min(...words.map(({ size }) => size)) * 1.8
  if (titled && words.some((word) => word.size >= model.largest * 0.9 && art.some((one) => one.grid && lies(word, { of: [one] })))) return null
  const scene = around(art.map(({ ink }) => ink)), cut = Object.fromEntries(['left', 'right', 'top', 'bottom'].map((side) => [side, art.some(({ ends }) => ends[side])])), pad = Math.min(to.width, to.height) * 0.055
  if (cut.top && cut.bottom) return null
  const across = to.width / scene.width, by = cut.left && cut.right ? across : Math.min(across * (cut.left || cut.right ? 1 : 0.86), (to.height * share) / scene.height), wide = scene.width * by, tall = scene.height * by
  if (tall > to.height * share + 1) return null
  const left = cut.right && !cut.left ? to.width - wide : cut.left ? 0 : (to.width - wide) / 2, middle = scene.y + scene.height / 2, along = words.filter(({ ink }) => ink.y > scene.y && ink.y + ink.height < scene.y + scene.height).length > 2
  const over = cut.top || (along && !cut.bottom) ? [] : words.filter(({ ink }) => cut.bottom || ink.y + ink.height / 2 < middle), under = words.filter((word) => !over.includes(word)), rows = rowsOf(model), of = (some) => rows.map((row) => row.filter((word) => some.includes(word))).filter((row) => row.length)
  const [above, below] = [of(over), of(under)], width = to.width - pad * 2
  for (const part of SHARES.concat([0.46, 0.4, 0.34, 0.29, 0.25])) {
    const size = (width / headOf(model)) * part, [first, last] = [above, below].map((some) => setRows(model, some, width, size, floor, part < 0.7)), air = Math.max(pad, model.largest * size * 0.3)
    const room = to.height - tall - first.tall - last.tall - (above.length ? air : 0) - (below.length ? air : 0) - (cut.top && !above.length ? 0 : pad) - (cut.bottom && !below.length ? 0 : pad)
    if (room < 0 || Math.max(first.most, last.most) > width + 1) continue
    // (what is left over goes between the picture and its words, and to the ends of the page)
    const more = room / 4, top = cut.top ? 0 : cut.bottom ? to.height - tall : pad + (above.length ? more + first.tall + air + more : more * 2), boxes = new Map([...first.at(pad, high ? pad * 1.4 : cut.bottom ? pad + more * 2 : pad + more, to.width - pad), ...last.at(pad, top + tall + air + (cut.top ? more * 2 : more), to.width - pad)])
    return { boxes: parts.map((one) => ({ id: one.id, ...(boxes.get(one.id) ?? (one.elastic ? { x: (one.box.x * to.width) / W, y: (one.box.y * to.height) / H, width: (one.box.width * to.width) / W, height: (one.box.height * to.height) / H, scale: size, stretched: Math.min(to.width / W, to.height / H) } : scaled(one, scene, left, top, by))) })), scale: size }
  }
  return null
}
/** Which side of a wide page its picture gets: the one it ran off, so that nothing is cut in the middle of the page. */
function sidesOf({ cover, pictures }) {
  const art = [...cover, ...pictures.flatMap(({ of }) => of)].filter(({ elastic }) => !elastic), off = (side) => art.some(({ ends }) => ends[side])
  return off('right') && !off('left') ? [true, false] : [false, true]
}
/** A wide page turned upright: the picture that stood beside the words stands under them, or over them when it hung from the top. */
function stacked(model, to, floor) {
  const { W, H, parts, cover, pictures, words, edge } = model, art = pictures.flatMap(({ of }) => of)
  if (cover.length || !art.length || !words.length || parts.some(({ on, ground }) => on || ground)) return null
  const scene = around(art.map(({ ink }) => ink)), block = around(words.map(({ ink }) => ink))
  if (scene.width > W * 0.75 || scene.width * scene.height < W * H * (parts.some(({ cutAt }) => cutAt?.right) ? 0.02 : 0.15) || words.some((word) => art.some((one) => one.grid && lies(word, { of: [one] })))) return null
  const cut = ['left', 'right'].every((side) => art.some(({ ends }) => ends[side])), by = Math.min(to.width / scene.width, (to.height * (cut ? 0.62 : 0.56)) / scene.height), tall = scene.height * by, wide = scene.width * by, pad = Math.min(to.width, to.height) * 0.055
  const foot = H - scene.y - scene.height <= edge, over = scene.y <= edge && !foot, at = (over || foot ? 0 : pad)
  const left = W - scene.x - scene.width <= edge ? to.width - wide : scene.x <= edge ? 0 : (to.width - wide) / 2, top = over ? 0 : to.height - tall - at
  const laid = column(model, { x: pad, y: (over ? tall : 0) + pad, width: to.width - pad * 2, height: to.height - tall - at - pad * 2 }, floor, { middle: block.x >= W * 0.2 })
  return laid && { boxes: parts.map((one) => ({ id: one.id, ...(laid.boxes.get(one.id) ?? scaled(one, scene, left, top, by)) })), scale: laid.scale }
}
/**
 * A sticker with words of its own ("half price" in a red circle) that got too small to print with the picture it is on: it stays as large as
 * print needs, on its picture still, in the nearest place that is clear of the other words.
 */
function stickersOf(model, to, laid) {
  const small = model.parts.filter((one, i) => one.said && !one.letters && !one.art && one.print && one.letter * laid.boxes[i].scale < one.print - 0.05)
  if (!small.length) return laid
  const boxes = [...laid.boxes], short = Math.min(to.width, to.height), pad = short * 0.036, inks = model.words.map(inkAt(model, boxes))
  for (const one of small) {
    const i = model.parts.indexOf(one), box = boxes[i], grow = one.print / one.letter / box.scale, width = box.width * grow, height = box.height * grow, cx = box.x + box.width / 2, cy = box.y + box.height / 2
    const on = model.parts.map((other, n) => (other !== one && !other.letters && !model.cover.includes(other) && meets(other.box, one.box, -0.5) ? boxes[n] : null)).filter(Boolean)
    const stands = (x, y) => x >= pad && y >= pad && x + width <= to.width - pad && y + height <= to.height - pad && !inks.some((ink) => meets({ x: x - pad / 2, y: y - pad / 2, width: width + pad, height: height + pad }, ink)) && on.every((other) => meets(other, { x, y, width, height }, -2))
    const spots = Array.from({ length: 25 }, (_, a) => Array.from({ length: 25 }, (__, b) => [cx - width / 2 + ((a - 12) / 12) * short * 0.5, cy - height / 2 + ((b - 12) / 12) * short * 0.5])).flat().sort(([a, b], [c, d]) => Math.hypot(a - cx + width / 2, b - cy + height / 2) - Math.hypot(c - cx + width / 2, d - cy + height / 2))
    const place = spots.find(([x, y]) => stands(x, y))
    if (!place) return laid
    boxes[i] = { ...box, x: place[0], y: place[1], width, height, scale: box.scale * grow, ink: undefined }
  }
  return { ...laid, boxes }
}
/** Whether a page is words and no more than an ornament, a frame, a band from side to side or a ground of one drawing under them. */
const plainWords = ({ W, H, cover, words, shapes, pictures }) => words.length > 0 && !shapes.some(({ ground, elastic, longX }) => ground && !elastic && !longX) && (cover.length < 1 || pictures.length < 1) && pictures.every(({ ink, ends, longX }) => (longX && ink.height < H * 0.3) || (!Object.values(ends).some(Boolean) && ink.width * ink.height < W * H * 0.05))
/** Whether no line but the last is much shorter than the longest. */
const even = (text) => { const long = String(text).split('\n').map((line) => line.trim().length); return long.slice(0, -1).every((n) => n >= Math.max(...long) * 0.6) }
/** Words alone whose headline is several parts of several sizes: the whole block, as large as the page lets it be. Bars along the foot stay there. Null for any other page. */
function asBlock({ W, H, parts, words, cover, pictures, largest }, to) {
  const bars = parts.filter((one) => !words.includes(one)), foot = Math.min(H, ...bars.map(({ box }) => box.y)), block = around(words.map(({ ink }) => ink))
  if (cover.length || pictures.length || words.filter(({ size }) => size > largest * 0.4).length < 2 || new Set(words.map(({ size }) => size)).size < 3) return null
  if (bars.some(({ ground, elastic, reach }) => !ground || elastic || !reach.left || !reach.right) || (bars.length && block.y + block.height > foot)) return null
  const low = bars.length ? to.height * Math.min(0.24, (H - foot) / H) : 0, room = to.height - low, pad = Math.min(room, to.width) * 0.085
  const by = Math.min((room - pad * 2) / block.height, (to.width - pad * 2) / block.width), left = words.every((one) => one.words === 'left') ? pad : (to.width - block.width * by) / 2, top = (room - block.height * by) / 2
  return { scale: by, boxes: parts.map((one) => {
    if (bars.includes(one)) return { id: one.id, x: 0, y: room + ((one.box.y - foot) / (H - foot)) * low, width: to.width, height: (one.box.height / (H - foot)) * low, scale: by }
    const scale = Math.max(by, (one.print ?? SMALLEST) / one.size), set = setAt(one, scale), at = (n) => left + (n - block.x) * by, x = one.words === 'right' ? at(one.ink.x + one.ink.width) - set.width : one.words === 'left' ? at(one.ink.x) : at(one.ink.x + one.ink.width / 2) - set.width / 2, y = top + (one.ink.y + one.ink.height / 2 - block.y) * by - set.height / 2
    return { id: one.id, ...set.at(x, y), scale, ink: { x, y, width: set.width, height: set.height } }
  }) }
}
/** Whether words in the middle of one drawing (a number on a house) are small on a strip, wide or tall, that shows only a slice of it, with a third of the page empty on both sides. */
function huddled(model, to, { boxes }) {
  const tall = to.height > to.width * 2.2
  if (!model.cover.length || !model.words.length || (!tall && to.width < to.height * 2.2)) return false
  const all = around(free(model).map(inkAt(model, boxes)))
  if (tall) return all.width < to.width * 0.4 && Math.min(all.y, to.height - all.y - all.height) > to.height / 3
  return all.height < to.height * 0.6 && Math.min(all.x, to.width - all.x - all.width) > to.width / 3
}
/** A name and its list (a menu) on a strip: the name at the left, the list at its right, in the room a band along an edge leaves. */
function apart(model, to, laid, floor) {
  const heads = model.words.filter(({ size }) => size === model.largest), rows = rowsOf(model), rest = rows.map((row) => row.filter((word) => !heads.includes(word))).filter((row) => row.length)
  if (!laid || heads.length !== 1 || rest.filter((row) => row.length > 1).length < 3) return null
  const at = inkAt(model, laid.boxes), bands = model.parts.filter((one) => !one.letters && !(one.elastic && !one.longX)).map(at), over = bands.filter(({ y }) => y <= 1).map(({ y, height }) => y + height), under = bands.filter(({ y }) => y > 1).map(({ y }) => y)
  const y0 = Math.max(0, ...over), y1 = Math.min(to.height, ...under), room = y1 - y0, [head] = heads
  if (room < to.height * 0.4) return null
  for (const share of [0.74, 0.68, 0.62, 0.55]) for (const part of [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4]) {
    const by = Math.min((to.width * 0.4) / head.ink.width, (room * share * 0.95) / head.ink.height), wide = to.width * 0.3, list = setRows(model, rest, wide, by * part, floor)
    if (list.tall > room * share || list.most > wide) continue
    const name = setAt(head, by), gap = to.width * 0.07, left = (to.width - name.width - gap - wide) / 2, y = y0 + (room - name.height) / 2, boxes = list.at(left + name.width + gap, y0 + (room - list.tall) / 2, left + name.width + gap + wide)
    boxes.set(head.id, { ...name.at(left, y), scale: name.scale, ink: { x: left, y, width: name.width, height: name.height } })
    return { ...laid, boxes: laid.boxes.map((box) => ({ ...box, ...boxes.get(box.id), id: box.id })) }
  }
  return null
}
/** What of a page of words stands free on it: the words and their ornaments. */
const free = ({ words, pictures }) => [...words, ...pictures.filter(({ longX }) => !longX).flatMap(({ of }) => of)]
const inkAt = ({ parts }, boxes) => (one) => { const box = boxes[parts.findIndex(({ id }) => id === one.id)]; return box.ink ?? box }
/** Whether words that got larger with their page keep a margin like the one they had, and do not fill it to the brim. */
function fills(model, to, { boxes }) {
  const { W, H } = model, was = around(free(model).map(({ ink }) => ink)), now = around(free(model).map(inkAt(model, boxes))), short = Math.min(to.width, to.height)
  const gap = (box, wide, high) => Math.min(box.x, box.y, wide - box.x - box.width, high - box.y - box.height)
  // (beside a frame there is air between its line and the words)
  if (model.shapes.some(({ art, elastic }) => art && elastic) && Math.min(now.x, to.width - now.x - now.width) < short * 0.16) return false
  return now.height <= to.height * 0.8 && gap(now, to.width, to.height) / short >= Math.min(0.1, Math.max(0.06, (gap(was, W, H) / Math.min(W, H)) * 0.8)) - 1e-6
}
/** The same words in the middle of the height, where nothing but a frame is around them: high up on a tall page is only off center on a wide one. */
function midway(model, to, laid) {
  if (model.cover.length || model.pictures.some(({ longX }) => longX) || model.shapes.some(({ ground, elastic }) => ground && !elastic)) return laid
  const ones = free(model), all = around(ones.map(inkAt(model, laid.boxes))), down = (to.height - all.height) / 2 - all.y, moves = new Set(ones.map(({ id }) => id))
  return { ...laid, boxes: laid.boxes.map((box) => (moves.has(box.id) ? { ...box, y: box.y + down, ...(box.ink && { ink: { ...box.ink, y: box.ink.y + down } }) } : box)) }
}
/**
 * A cloth over the whole page, one thing on it with every word on it (a plate), and loose things around: in a wide shape that one thing
 * stands in the middle, as high as the page, with what lies at its sides (a fork, a knife), and what was over and under it is laid left and
 * right of it. Null for any other page.
 */
function tableOf(model, to, high) {
  const { parts, cover, pictures, words } = model, things = pictures.flatMap(({ of }) => of), { width, height } = to
  if (!cover.length || !words.length || parts.some((one) => !cover.includes(one) && !words.includes(one) && !things.includes(one))) return null
  const main = things.find((one) => one.art && one.grid && words.every((word) => lies(word, { of: [one] }, 0.95)))
  if (!main) return null
  const middleOf = ({ y, height: tall }) => (y + tall / 2 - main.ink.y) / main.ink.height, groups = []
  for (const one of things.filter((other) => other !== main)) {
    const near = groups.filter((of) => of.some((other) => joined(one, other, model)))
    groups.push([...near.flat(), one])
    for (const was of near) groups.splice(groups.indexOf(was), 1)
  }
  const all = groups.map((of) => ({ of, ink: around(of.map(({ ink }) => ink)), held: of.some(({ box }) => meets(box, main.box, -0.5)) })), beside = all.filter(({ ink, held }) => held && Math.abs(middleOf(ink) - 0.5) < 0.25), rest = all.filter((one) => !beside.includes(one))
  const set = around([main.ink, ...beside.map(({ ink }) => ink)]), by = Math.min((height * high) / set.height, (width * 0.7) / set.width), left = (width - main.ink.width * by) / 2, top = (height - main.ink.height * by) / 2, now = new Map()
  for (const one of [main, ...beside.flatMap(({ of }) => of)]) now.set(one, scaled(one, main.ink, left, top, by))
  for (const word of words) {
    const scale = Math.max(by, (word.print ?? SMALLEST) / (word.size || 1)), at = setAt(word, scale), x = left + (word.ink.x + word.ink.width / 2 - main.ink.x) * by - at.width / 2, y = top + (word.ink.y + word.ink.height / 2 - main.ink.y) * by - at.height / 2
    now.set(word, { ...at.at(x, y), scale, ink: { x, y, width: at.width, height: at.height } })
  }
  for (const one of cover) { const scale = Math.max(width / one.ink.width, height / one.ink.height); now.set(one, scaled(one, one.ink, (width - one.ink.width * scale) / 2, (height - one.ink.height * scale) / 2, scale)) }
  // each thing goes to the side it was on; one that was in the middle to the side with less on it
  const sides = [[], []], full = (side) => side.reduce((sum, { ink }) => sum + ink.height, 0), off = ({ ink }) => (ink.x + ink.width / 2 - main.ink.x - main.ink.width / 2) / main.ink.width
  for (const one of [...rest].sort((a, b) => Math.abs(off(b)) - Math.abs(off(a)))) (Math.abs(off(one)) < 0.12 ? (full(sides[0]) <= full(sides[1]) ? sides[0] : sides[1]) : off(one) < 0 ? sides[0] : sides[1]).push(one)
  const pad = Math.min(width, height) * 0.055, tall = height - pad * 2, outer = left + (set.x - main.ink.x) * by - pad * 2
  if (rest.length && outer < height * 0.12) return null
  for (const [i, side] of sides.entries()) {
    if (!side.length) continue
    // (what overlapped the plate's box keeps to its corner, clear of the fork beside it; the others lie further out)
    const order = (one) => (one.held ? (middleOf(one.ink) < 0.5 ? -1 : 1) : 0), knives = beside.filter((one) => off(one) < 0 === (i === 0)).flatMap(({ of }) => of.map((part) => now.get(part).ink))
    side.sort((a, b) => order(a) - order(b) || a.ink.y - b.ink.y)
    const free = (over) => (knives.length ? (over ? Math.min(...knives.map(({ y }) => y)) : height - Math.max(...knives.map(({ y, height: long }) => y + long))) - pad * 1.5 : tall), corner = (one, over) => Math.min(by, (left - pad) / one.ink.width, free(over) / one.ink.height)
    // (the last one may lie under the knife instead, in the corner of the page, where it is larger there)
    const most = side.map((one, n) => (order(one) ? corner(one, order(one) < 0) : Math.max(Math.min(by, outer / one.ink.width, tall / one.ink.height), n && n === side.length - 1 ? corner(one, false) : 0))), sum = side.reduce((all, { ink }, n) => all + ink.height * most[n], 0), less = Math.min(1, (tall - pad * (side.length - 1)) / sum), air = (tall - sum * less) / (side.length > 1 ? side.length - 1 : 2)
    if (!(less > 0) || most.some((one) => one <= 0)) return null
    let y = pad + (side.length > 1 ? 0 : order(side[0]) < 0 ? 0 : order(side[0]) > 0 ? air * 2 : air)
    side.forEach((one, n) => {
      const scale = most[n] * less, wide = one.ink.width * scale, touch = pad * 0.2, x = order(one) ? (i ? width - left - touch : left + touch - wide) : wide > outer ? (i ? width - pad - wide : pad) : (i ? width - pad - outer / 2 : pad + outer / 2) - wide / 2
      for (const part of one.of) now.set(part, scaled(part, one.ink, x, y, scale))
      y += one.ink.height * scale + air
    })
  }
  return { boxes: parts.map((one) => ({ id: one.id, ...now.get(one) })), scale: by, table: true }
}
/** Whether two things touch as they are drawn. The boxes of two round ones may lie over each other at a corner where neither paints. */
function joined(a, b, { W, H }) {
  if (!meets(a.box, b.box, -0.5)) return false
  if (!a.art || !b.art || !a.grid || !b.grid) return true
  const air = Math.min(W, H) * 0.008, { n, at } = a.grid
  return at.some((paint, i) => paint !== null && [[0, 0], [air, 0], [-air, 0], [0, air], [0, -air]].some(([dx, dy]) => paintAt(b, b.box, [a.box.x + (((i % n) + 0.5) / n) * a.box.width + dx, a.box.y + ((Math.floor(i / n) + 0.5) / n) * a.box.height + dy]) !== null))
}
/** The whole page as one card on the new one: for a shape so unlike it that nothing else is clean. */
function asCard({ W, H, parts, words, cover }, to, spread = false) {
  const by = Math.min(to.width / W, to.height / H), left = (to.width - W * by) / 2, top = (to.height - H * by) / 2, from = { x: 0, y: 0 }
  const boxes = parts.map((one) => {
    if (spread && cover.includes(one)) { const wide = Math.max(to.width / one.ink.width, to.height / one.ink.height); return { id: one.id, ...scaled(one, one.ink, (to.width - one.ink.width * wide) / 2, (to.height - one.ink.height * wide) / 2, wide) } }
    // (what is cut at the card's side grows faint there: the page is one ground)
    const soft = one.art && Object.fromEntries((left > 2 ? ['left', 'right'] : top > 2 ? ['top', 'bottom'] : []).filter((side) => one.ends[side]).map((side) => [side, 0.12]))
    if (!words.includes(one)) return { id: one.id, ...scaled(one, from, left, top, by), card: { x: left, y: top, width: W * by, height: H * by }, ...(soft && Object.keys(soft).length > 0 && { soft }) }
    const scale = one.size ? Math.max(by, (one.print ?? SMALLEST) / one.size) : by, set = setAt(one, scale), x = left + (one.words === 'right' ? (one.ink.x + one.ink.width) * by - set.width : one.words === 'middle' ? (one.ink.x + one.ink.width / 2) * by - set.width / 2 : one.ink.x * by), y = top + (one.ink.y + one.ink.height / 2) * by - set.height / 2
    return { id: one.id, ...set.at(x, y), scale, ink: { x, y, width: set.width, height: set.height } }
  })
  return { boxes, scale: by, panel: { x: left, y: top, width: W * by, height: H * by } }
}

/** A box as it is written: what hangs off the page or its panel is cut away, unless it hung off before. */
function finished(page, to, { ink, right = to.width, card = null, stretched, ...box }, part) {
  const edge = card ?? { x: 0, y: 0, width: right, height: to.height }, out = (b) => ({ id: b.id, x: tidy(page.x + b.x), y: tidy(page.y + b.y), width: tidy(Math.max(2, b.width)), height: tidy(Math.max(2, b.height)), scale: b.scale, ...(b.crop && { crop: b.crop }), ...(b.soft && { soft: b.soft }), ...(b.flush && { flush: true }), ...(b.text && { text: b.text }), ...(stretched && { stretched }), ...(part.letters && part.set && ink && { ink: { x: page.x + ink.x, y: page.y + ink.y, width: ink.width, height: ink.height } }) })
  const x = Math.max(box.x, edge.x), y = Math.max(box.y, edge.y), width = Math.min(box.x + box.width, edge.x + edge.width) - x, height = Math.min(box.y + box.height, edge.y + edge.height) - y
  // (the empty sides of a line's box stay on the page too, while its letters keep their place)
  if (part.trims && ink && width < box.width - 1) {
    const cut = part.words === 'middle' ? Math.max(x - box.x, box.x + box.width - x - width) : box.width - width, less = part.words === 'middle' ? { x: box.x + cut, width: box.width - cut * 2 } : { x: part.words === 'right' ? x : box.x, width: box.width - cut }
    if (ink.x >= less.x + 7 && ink.x + ink.width <= less.x + less.width - 7 && ink.width * 1.06 + 14 <= less.width && less.width >= (box.wraps ?? 0) && (part.words === 'middle' || (part.words === 'right' ? x > box.x : x === box.x))) return out({ ...box, ...less })
  }
  if (!part.art || part.elastic || (Math.abs(width - box.width) < 1 && Math.abs(height - box.height) < 1) || width < 4 || height < 4) return out(box)
  return out({ ...box, x, y, width, height, crop: [(x - box.x) / box.width, (y - box.y) / box.height, width / box.width, height / box.height].map((n) => Math.round(n * 1e5) / 1e5) })
}

const light = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const HEX = /^#[0-9a-f]{6}$/i
const contrast = (a, b) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
/** What is wrong with a page laid out again that was not wrong with the page it was: [[how bad, what, of which parts]], none when it is clean. */
function judgeOf(model, to, paper) {
  const { W, H, parts, words, cover } = model, shapes = parts.filter((one) => !one.letters), index = new Map(parts.map((one, i) => [one, i]))
  // (with a little air at both ends: words that only just clear a picture look as if they touch it)
  const under = (word, boxes, ink) => SPOTS.map(([x, y]) => {
    const air = Math.min(ink.height, (word.size ?? 0) * (ink.width / word.ink.width)) * 0.3, spot = [ink.x - air + (ink.width + air * 2) * x, ink.y + ink.height * y]
    for (let i = index.get(word) - 1; i >= 0; i -= 1) {
      const one = parts[i], box = boxes[i]
      if (one.letters) continue
      if (one.art) { const paint = paintAt(one, box, spot); if (paint && (!box.right || spot[0] <= box.right) && (!box.card || inside(box.card, spot))) return { paint, art: true } } else if (inside(box, spot)) return { paint: one.fill ?? '?', art: false }
    }
    return { paint: paper ?? 'paper', art: false }
  })
  const read = (spots, word) => {
    const n = SPOTS.length / 3, known = spots.map(({ paint }) => paint)
    const each = [...new Set(known)], reads = (color) => each.every((one) => !HEX.test(one) || !HEX.test(color ?? '') || contrast(one, color) >= 3)
    return {
      art: spots.filter(({ art }) => art).length / spots.length, crossed: Array.from({ length: n }, (_, i) => known[i] !== known[2 * n + i] || known[i] !== known[n + i]).filter(Boolean).length / n,
      // (how much of them lies on another color than most of them)
      odd: 1 - Math.max(...each.map((one) => known.filter((other) => other === one).length)) / known.length,
      // (words on one color that is not theirs get another color of the page; on two there may be none)
      lost: !reads(word.color) && each.length > 1 ? known.filter((one) => HEX.test(one) && HEX.test(word.color ?? '') && contrast(one, word.color) < 3).length / known.length : 0,
    }
  }
  const gapOf = (ink, w, h) => Math.min(ink.x, ink.y, w - ink.x - ink.width, h - ink.y - ink.height) / Math.min(w, h)
  const was = new Map(words.map((word) => [word, read(under(word, parts.map(({ box }) => box), word.ink), word)]))
  const crossing = words.flatMap((a, i) => words.slice(i + 1).map((b) => [a, b])).map(([a, b]) => [a, b, meets(a.ink, b.ink, 1)])
  const solid = shapes.filter((one) => !one.elastic && !cover.includes(one)), touching = solid.flatMap((a, i) => solid.slice(i + 1).filter((b) => meets(a.box, b.box, -0.5)).map((b) => [a, b]))
  const sheet = { x: 0, y: 0, width: to.width, height: to.height }, seenOf = (ink, on) => shared(ink, on) / (ink.width * ink.height)
  const drawnOn = touching.filter(([a, b]) => joined(a, b, model))
  return ({ boxes, panel, table }) => {
    const at = (one) => boxes[index.get(one)], inkOf = (one) => at(one).ink ?? at(one), ground = panel ?? { x: 0, y: 0, width: to.width, height: to.height }
    // words beside each other as one line would be read as one
    const close = (a, b) => { const [p, q] = [inkOf(a), inkOf(b)], air = Math.min(p.height, q.height, (a.size ?? 14) * at(a).scale, (b.size ?? 14) * at(b).scale) * 0.6, was = Math.max(a.ink.x - b.ink.x - b.ink.width, b.ink.x - a.ink.x - a.ink.width); return meets({ ...p, x: p.x - air, width: p.width + air * 2 }, q, 0.5) && was * at(a).scale > air }
    const tight = (a, b) => { const [p, q] = [inkOf(a), inkOf(b)], air = Math.min((a.size ?? 14) * at(a).scale, (b.size ?? 14) * at(b).scale) * 0.28, was = Math.max(a.ink.y - b.ink.y - b.ink.height, b.ink.y - a.ink.y - a.ink.height); return meets({ ...p, y: p.y - air, height: p.height + air * 2 }, q, 0.5) && was * at(a).scale > air }
    const said = [], wrong = (cost, what, ...of) => said.push([cost, what, ...of.map(({ id }) => id)])
    for (const [a, b, before] of crossing) { if (!before && meets(inkOf(a), inkOf(b), 0.5)) wrong(3, 'on words', a, b); else if (!before && (close(a, b) || tight(a, b))) wrong(1, 'close', a, b) }
    for (const word of words) {
      const ink = inkOf(word), gap = gapOf(ink, to.width, to.height), before = gapOf(word.ink, W, H), now = read(under(word, boxes, ink), word), old = was.get(word)
      if ((word.size ?? 0) * at(word).scale > LARGEST) wrong(0.5, 'larger than letters get', word)
      if (word.print && word.size * at(word).scale < word.print - 0.05) wrong(2, 'too small to print', word)
      if (gap < Math.min(0.034, before * 0.95)) wrong(gap < 0 ? 4 : 1, 'at the edge', word)
      if (now.lost > Math.max(0.03, old.lost)) wrong(3, 'cannot be read', word)
      if (now.crossed > Math.max(0.12, old.crossed + 0.08)) wrong(2, 'across an edge', word)
      else if (now.odd > old.odd + 0.02) wrong(1, 'partly on another color', word)
      if (now.art > old.art + 0.05) wrong(2, 'on a picture', word)
    }
    for (const one of parts) {
      if (one.said && !one.letters && one.print && one.letter * at(one).scale < one.print - 0.05) wrong(2, 'too small to print', one)
      if (one.said && !one.letters) { const gap = gapOf(at(one), to.width, to.height); if (gap < Math.min(0.034, gapOf(one.box, W, H) * 0.95)) wrong(1, 'at the edge', one) }
      // (a thing that showed whole, half of it gone: a loaf at the edge of its panel)
      // (hills along the foot of a wide page may sink into it)
      const low = one.art && to.width > to.height && band({ W, H, cover, pictures: [one] })
      if (one.art && !one.elastic && !cover.includes(one)) { const now = seenOf(inkOf(one), at(one).card ?? { ...sheet, width: at(one).right ?? to.width }); if (now < Math.min(low ? 0.36 : 0.62, seenOf(one.ink, { x: 0, y: 0, width: W, height: H }) * 0.8)) wrong(1, 'half gone', one) }
    }
    for (const [a, b] of table ? drawnOn : touching) if (!meets(at(a), at(b), -1)) wrong(1, 'came loose', a, b)
    // a drawing cut by the edge of its page, away from every edge now: a straight line in the middle of nothing
    for (const one of shapes) for (const [side, ends] of Object.entries(one.ends)) if (ends && !at(one).stretched && !one.cutAt?.[side]) {
      const ink = inkOf(one), away = side === 'left' ? ink.x - ground.x : side === 'top' ? ink.y - ground.y : side === 'right' ? ground.x + ground.width - ink.x - ink.width : ground.y + ground.height - ink.y - ink.height
      if (away > Math.min(to.width, to.height) * 0.012) wrong(1, 'ends in a line', one)
    }
    return said
  }
}
