// A page in another size, with everything on it laid out again: each part keeps its own proportions and its place among the
// others, so nothing that was apart ends up on top of something else, and what ran to the page's edge still does.
// Pure: boxes in, boxes out.

const tidy = (n) => Math.round(n * 100) / 100
/** Two pages of one shape: the same design, larger or smaller. */
export const sameShape = (a, b) => Math.abs(a.width / a.height / (b.width / b.height) - 1) < 0.04

/**
 * page: { x, y, width, height } as it is; to: { width, height }; parts: [{ id, box, stretch, words, art, runsOff }] (stretch: a plain shape or a
 * photo, which may take another shape; a drawing keeps its own. words: the side its lines stand on, 'left', 'right' or 'middle';
 * null for what is not words alone. art: a drawing; those that touch are one picture. runsOff: a drawing
 * with something drawn at its right edge).
 * → { boxes: [{ id, x, y, width, height, scale, crop }], scale, moved, panel } panel: the half a picture stands on when it ends in a straight line
 * inside the page, { x, y, width, height }: with a shade of its own there, the line is the panel's edge. crop: the part of a drawing that shows, [x, y, width, height] of 1,
 * when the rest would hang off the page; moved: the shape changed, so words stand somewhere else.
 */
export function refit(page, to, parts, { split: may = true } = {}) {
  const split = may ? beside(page, to, parts) : null
  if (!split?.band) return split?.laid ?? stacked(page, to, parts) ?? again(page, to, parts)
  // (a rope from side to side, with words over and under it: it stays one where they still have room there)
  const flat = again(page, to, parts)
  return clearOf(page, parts, flat) ? flat : split.laid
}
/** Whether the words of a page stand no more on its pictures than they did. */
function clearOf(page, parts, { boxes, scale }) {
  const over = (a, b) => Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)), at = (i) => ({ was: parts[i].box, now: boxes[i] })
  const drawn = parts.flatMap(({ art }, i) => (art ? [at(i)] : [])), worded = parts.flatMap(({ art, stretch }, i) => (art || stretch ? [] : [at(i)]))
  return worded.every((one) => drawn.every((other) => !meets(one.now, other.now) || over(one.now, other.now) <= over(one.was, other.was) * scale + one.now.height * 0.06))
}
const cut = (page, to, boxes, parts, right = to.width) => boxes.map((box, i) => {
  const was = parts[i], x = Math.max(box.x, page.x), y = Math.max(box.y, page.y), width = Math.min(box.x + box.width, page.x + right) - x, height = Math.min(box.y + box.height, page.y + to.height) - y
  if (!was.art || (Math.abs(width - box.width) < 1 && Math.abs(height - box.height) < 1) || width < 4 || height < 4 || !meets(was.box, page)) return box
  // what hung off the page before hangs off it still, as far
  return { ...box, x: tidy(x), y: tidy(y), width: tidy(width), height: tidy(height), crop: [(x - box.x) / box.width, (y - box.y) / box.height, width / box.width, height / box.height].map((n) => Math.round(n * 1e5) / 1e5) }
})
/**
 * An upright page turned into a wide one: the picture on one side, the words beside it, as large as they fit. Over each other, as they
 * would be from edge to edge, neither is seen. Null when the shape is not that much wider, or the page has only words or only a picture.
 */
function beside(page, to, parts) {
  if (to.width / to.height < (page.width / page.height) * 1.25 || to.width < to.height * 0.95) return null
  const edge = Math.min(page.width, page.height) * 0.012, reaches = ({ x, width }) => x - page.x <= edge && page.x + page.width - x - width <= edge
  const floors = parts.filter(({ stretch, art, box }) => stretch && !art && reaches(box)), art = parts.filter((one) => one.art), rest = parts.filter((one) => !floors.includes(one) && !art.includes(one))
  if (!art.length || !rest.length) return null
  const scene = around(art.map(({ box }) => box))
  if (scene.width * scene.height < page.width * page.height * 0.15) return null
  // (a picture that fills the page may lose a little at its sides; one that stands on it is shown whole)
  const band = reaches(scene) && scene.height < page.height * 0.8
  const half = to.width * (to.width < to.height * 1.25 ? 0.45 : 0.5), room = to.width - half, may = scene.height > page.height * 0.9 ? 1.65 : 1, fits = Math.min(half / scene.width, to.height / scene.height), most = Math.min(Math.max(half / scene.width, to.height / scene.height), fits * may)
  // (at its sides, never a whole thing of it: a knife beside a plate stays in the picture)
  const kept = (k) => art.every(({ box }) => { const x = (half - scene.width * k) / 2 + (box.x - scene.x) * k, shown = Math.min(half, x + box.width * k) - Math.max(0, x); return shown >= box.width * k * 0.3 })
  const by = [1, 0.75, 0.5, 0.25].map((share) => fits + (most - fits) * share).find(kept) ?? fits
  const wide = scene.width * by, tall = scene.height * by, atTop = scene.y - page.y <= edge, atFoot = page.y + page.height - scene.y - scene.height <= edge
  // (what runs off the right edge of its page ends at the edge of its half)
  const off = !reaches(scene) && page.x + page.width - scene.x - scene.width <= edge && art.some(({ runsOff }) => runsOff), left = page.x + (off && wide < half ? half - wide : (half - wide) / 2), top = page.y + (atTop && !atFoot ? 0 : atFoot && !atTop ? to.height - tall : (to.height - tall) / 2)
  const at = new Map(again(page, to, floors).boxes.map((box) => [box.id, box]))
  for (const { id, box } of art) at.set(id, { id, x: tidy(left + (box.x - scene.x) * by), y: tidy(top + (box.y - scene.y) * by), width: tidy(box.width * by), height: tidy(box.height * by), scale: by })
  // the words, row by row, without the room the picture had between them
  const rows = []
  for (const one of [...rest].sort((a, b) => a.box.y - b.box.y)) {
    const row = rows.at(-1)
    if (row && one.box.y < row.foot - one.box.height * 0.35) { row.of.push(one); row.foot = Math.max(row.foot, one.box.y + one.box.height) } else rows.push({ of: [one], head: one.box.y, foot: one.box.y + one.box.height })
  }
  let y = 0
  rows.forEach((row, i) => { if (i) y += Math.min(row.head - rows[i - 1].foot, page.height * 0.045); row.y = y; y += row.foot - row.head })
  const block = around(rest.map(({ box }) => box)), pad = Math.min(to.width, to.height) * 0.055
  const scale = Math.min((room - pad * 2) / block.width, (to.height - pad * 2) / y)
  const x0 = page.x + half + (room - block.width * scale) / 2, y0 = page.y + (to.height - y * scale) / 2
  for (const row of rows) for (const { id, box } of row.of) at.set(id, { id, x: tidy(x0 + (box.x - block.x) * scale), y: tidy(y0 + (row.y + box.y - row.head) * scale), width: tidy(box.width * scale), height: tidy(box.height * scale), scale })
  const boxes = cut(page, to, parts.map(({ id }) => at.get(id)), parts, half), ends = page.x + half
  const line = parts.some(({ art, box, runsOff }, i) => art && runsOff !== false && (boxes[i].crop?.[0] + boxes[i].crop?.[2] < 1 || (page.x + page.width - box.x - box.width <= edge && Math.abs(boxes[i].x + boxes[i].width - ends) < to.width * 0.02)))
  return { band, laid: { boxes, scale, moved: true, ...(line && { panel: { x: page.x, y: page.y, width: tidy(half), height: to.height } }) } }
}
/** A wide page turned upright: the picture that stood beside the words stands under them, or over them when it hung from the top. */
function stacked(page, to, parts) {
  if (page.width < page.height * 1.05 || to.width / to.height > (page.width / page.height) * 0.8) return null
  const edge = Math.min(page.width, page.height) * 0.012, drawn = parts.filter((one) => one.art), art = drawn.filter(({ box }) => box.width < page.width * 0.75), floors = parts.filter((one) => drawn.includes(one) && !art.includes(one) || (one.stretch && !one.art && one.box.width >= page.width - 2 * edge)), rest = parts.filter((one) => !art.includes(one) && !floors.includes(one))
  if (!art.length || !rest.length) return null
  const scene = around(art.map(({ box }) => box)), block = around(rest.map(({ box }) => box))
  if (scene.width > page.width * 0.75 || scene.width * scene.height < page.width * page.height * 0.15) return null
  const by = Math.min(to.width / scene.width, (to.height * 0.56) / scene.height), tall = scene.height * by, wide = scene.width * by
  const over = scene.y - page.y <= edge && page.y + page.height - scene.y - scene.height > edge, foot = page.y + page.height - scene.y - scene.height <= edge
  const left = page.x + (page.x + page.width - scene.x - scene.width <= edge ? to.width - wide : scene.x - page.x <= edge ? 0 : (to.width - wide) / 2), pad = Math.min(to.width, to.height) * 0.055
  const top = page.y + (over ? 0 : to.height - tall - (foot ? 0 : pad))
  const scale = Math.min((to.width - pad * 2) / block.width, (to.height - tall - pad * (foot || over ? 2 : 3)) / block.height)
  const x0 = page.x + (block.x - page.x < page.width * 0.2 ? pad : (to.width - block.width * scale) / 2), y0 = page.y + (over ? tall : 0) + (to.height - tall - (foot || over ? 0 : pad) - block.height * scale) / 2
  const at = new Map(again(page, to, floors).boxes.map((box) => [box.id, box]))
  const put = (list, x, y, from, k) => { for (const { id, box } of list) at.set(id, { id, x: tidy(x + (box.x - from.x) * k), y: tidy(y + (box.y - from.y) * k), width: tidy(box.width * k), height: tidy(box.height * k), scale: k }) }
  put(art, left, top, scene, by); put(rest, x0, y0, block, scale)
  return { boxes: cut(page, to, parts.map(({ id }) => at.get(id)), parts), scale, moved: true }
}
function again(page, to, parts) {
  const across = to.width / page.width, down = to.height / page.height
  const scale = Math.min(across, down), cover = Math.max(across, down)
  const edge = Math.min(page.width, page.height) * 0.012
  const scenes = scenesOf(parts), line = lines(page, parts)
  const words = parts.filter(({ art, stretch }) => !art && !stretch)
  const place = ({ id, box, stretch = false, words: on = null }, art = false, smaller = false) => {
    const left = box.x - page.x, top = box.y - page.y, right = page.width - left - box.width, bottom = page.height - top - box.height
    const reach = { left: left <= edge, right: right <= edge, top: top <= edge, bottom: bottom <= edge }
    const wide = reach.left && reach.right, tall = reach.top && reach.bottom
    // what runs off or fills the page keeps covering as much of it
    const by = !stretch && !on && !smaller && (wide || tall) ? (wide && tall ? cover : wide ? across : down) : scale
    let width = box.width * by, height = box.height * by
    if (stretch && wide) width = box.width * across
    if (stretch && tall) height = box.height * down
    const cx = (left + box.width / 2) / page.width, cy = (top + box.height / 2) / page.height
    let x = cx * to.width - width / 2, y = cy * to.height - height / 2
    // lines that began (or ended) one under the other do so still, wherever their middles are
    const side = line.get(id)
    if (side !== undefined) x = side * across + (on === 'right' ? left + box.width - side : left - side) * by - (on === 'right' ? width : 0)
    // what stood on one edge stands on it still
    else if (!wide && reach.left) x = left * by
    else if (!wide && reach.right) x = to.width - width - right * by
    if (!tall && reach.top) y = top * by
    else if (!tall && reach.bottom) y = to.height - height - bottom * by
    if (art && wide && tall) [x, y] = under(box, { width, height, by })
    return { x: page.x + x, y: page.y + y, width, height, scale: by, free: !wide && !tall && !stretch, wide: wide && !tall && !stretch && !on }
  }
  /** A drawing that covers the page and is larger than the new shape: which part of it shows is the part the words stood on. */
  function under(box, { width, height, by }) {
    const middle = (b) => [b.x + b.width / 2, b.y + b.height / 2]
    const on = words.map((one) => ({ was: middle(one.box), now: place(one) })).filter(({ was: [x, y] }) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height)
    const mean = (axis, side, start) => (on.length ? on.reduce((sum, { was, now }) => sum + middle({ ...now })[axis] - page[start] - (was[axis] - box[start]) * by, 0) / on.length : (to[side] - box[side] * by) / 2)
    return [Math.min(0, Math.max(to.width - width, mean(0, 'width', 'x'))), Math.min(0, Math.max(to.height - height, mean(1, 'height', 'y')))]
  }
  // each picture: a drawing by itself, or the ones that touch; and what is neither words nor a plain shape
  const pictures = [...scenes.map((one) => ({ ...one, art: true })), ...parts.filter(({ id, art, stretch, words: on }) => (art || (!stretch && !on)) && !scenes.some(({ ids }) => ids.includes(id))).map(({ id, box, art }) => ({ ids: [id], box, art }))]
  const lay = (smaller) => {
    const placed = new Map(pictures.map((one) => [one, place({ box: one.box }, one.art, smaller.has(one))]))
    const boxes = parts.map((part) => {
      const one = pictures.find(({ ids }) => ids.includes(part.id)), whole = one && placed.get(one), by = whole?.scale
      const at = whole ? { x: whole.x + (part.box.x - one.box.x) * by, y: whole.y + (part.box.y - one.box.y) * by, width: part.box.width * by, height: part.box.height * by, scale: by, free: one.ids.length === 1 && whole.free } : place(part)
      return { id: part.id, ...at, x: tidy(at.x), y: tidy(at.y), width: tidy(at.width), height: tidy(at.height) }
    })
    for (const [one, whole] of placed) if (whole.wide && whole.scale > scale) apart(boxes, one, whole)
    return { boxes, placed }
  }
  let { boxes, placed } = lay(new Set())
  // a drawing across the page gets no larger than the rest when it would still lie over words it stood clear of; never one that
  // runs off the page: it would end in a straight line inside it
  const text = parts.flatMap(({ words }, i) => (words ? [i] : [])), over = (box, all) => text.reduce((sum, i) => sum + shared(box, all[i]), 0)
  const tooBig = pictures.filter((one) => { const whole = placed.get(one); return whole.wide && whole.scale > scale * 1.01 && over(whole, boxes) > 1.2 * over(one.box, parts.map(({ box }) => box)) * whole.scale ** 2 + 1 })
  const offPage = ({ ids }) => ids.some((id) => parts.find((part) => part.id === id).runsOff)
  if (tooBig.some((one) => !offPage(one))) ({ boxes, placed } = lay(new Set(tooBig.filter((one) => !offPage(one)))))
  // one that stands on the foot of the page goes down behind it instead, as far as the words over it need, up to a third
  for (const one of tooBig.filter(offPage)) {
    const big = placed.get(one)
    if (page.y + page.height - one.box.y - one.box.height > page.height * 0.012) continue
    const need = Math.max(0, ...text.filter((i) => parts[i].box.y + parts[i].box.height / 2 < one.box.y + one.box.height / 2 && meets(big, boxes[i])).map((i) => boxes[i].y + boxes[i].height - big.y - Math.max(0, parts[i].box.y + parts[i].box.height - one.box.y) * scale))
    const by = Math.min(need, big.height / 3)
    for (const box of boxes) if (one.ids.includes(box.id)) box.y = tidy(box.y + by)
  }
  /** A drawing from edge to edge grows more than the words around it: those above it go up, and those below go down. */
  function apart(boxes, { ids, box: was }, big) {
    const side = (above) => {
      const near = parts.map(({ box }, i) => ({ box, now: boxes[i], gap: above ? was.y - box.y - box.height : box.y - was.y - was.height }))
        .filter(({ box, now, gap }) => now.free && !ids.includes(now.id) && gap > box.height * -0.35)
      const short = Math.max(0, ...near.map(({ now, gap }) => gap * scale - (above ? big.y - now.y - now.height : now.y - big.y - big.height)))
      const room = Math.min(...near.map(({ box, now }) => (above ? now.y - page.y - (box.y - page.y) * scale * 0.5
        : page.y + to.height - now.y - now.height - (page.y + page.height - box.y - box.height) * scale * 0.5)))
      const by = Math.min(short, Math.max(0, room))
      if (by > 0) for (const { now } of near) now.y = tidy(now.y + (above ? -by : by))
      return { left: short - by, room: near.length ? room - by : 0 }
    }
    const above = side(true), below = side(false)
    // no room left on one side: the drawing itself gives way to the other
    const down = above.left ? Math.min(above.left, below.room) : below.left ? -Math.min(below.left, above.room) : 0
    if (!down) return
    big.y += down
    for (const one of boxes) if (ids.includes(one.id)) one.y = tidy(one.y + down)
    side(down < 0)
  }
  return { boxes: cut(page, to, boxes.map(({ free, wide, ...box }) => box), parts), scale, moved: !sameShape(page, to) }
}

const around = (boxes) => {
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y))
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y }
}
const meets = (a, b) => Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) && Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y)
/** Drawings that touch are one picture, a tree and the hill it stands on: they are laid out as one thing. [{ ids, box }], two or more in each. */
function scenesOf(parts) {
  const scenes = []
  for (const { id, box } of parts.filter(({ art }) => art)) {
    const near = scenes.filter(({ boxes }) => boxes.some((one) => meets(one, box)))
    scenes.push({ ids: [...near.flatMap(({ ids }) => ids), id], boxes: [...near.flatMap(({ boxes }) => boxes), box] })
    for (const one of near) scenes.splice(scenes.indexOf(one), 1)
  }
  return scenes.filter(({ ids }) => ids.length > 1).map(({ ids, boxes }) => {
    return { ids, box: around(boxes) }
  })
}

/** The line each piece of words stands on, from the page's left: pieces that begin (or end) at nearly one place share it. */
function lines(page, parts) {
  const on = new Map(), near = page.width * 0.045
  for (const side of ['left', 'right']) {
    const ends = parts.filter(({ words }) => words === side).map(({ id, box }) => ({ id, at: box.x - page.x + (side === 'right' ? box.width : 0) })).sort((a, b) => a.at - b.at)
    let first = null
    for (const { id, at } of ends) { if (first === null || at - first > near) first = at; on.set(id, first) }
  }
  return on
}
const shared = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
