// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Where the shapes and the words of a drawn design (design-draft.mjs) meet, put right by measuring: a line said twice in a row, a
// small drawing put together from shapes, words beside the middle of the oval they stand in, a line on a shape's rim, a last line
// crowded onto the foot, and a border of one thickness all round. No word is changed, and what stands well is not touched.
//
//   tidyPage({ page, ids, at, now, inked, mayGo })  moves the boxes in `at`; → { gone: ids to leave out, borders: Map of id → style }
//     page: its id; ids: the notes on it; at: Map id → { x, y, width, height, fontSize }; now: Map id → { o: options };
//     inked(id): the box of a note's letters { x, y, w, h }; mayGo(id): whether the plan can do without this note alone
//
// No Meteor, no model.
const nameOf = (o) => String(o.shape?.name ?? o.shape ?? o.shapeHint ?? 'rectangle').toLowerCase()
const round = (o) => /^(?:ellipse|circle|oval)$/.test(nameOf(o))
const said = (o) => String(o.text ?? '').trim()
const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}$€£+&]+/gu, ' ').trim()
const filled = (o) => Boolean(o.backgroundColor) && !/^(?:transparent|none)$/i.test(o.backgroundColor) && Number(o.opacity ?? 1) > 0.05
const FREE = /^(?:free|free (?:entry|admission)|gratis|kostenlos|gratuit|grátis)$/
const GAP = 0.35 // of its size: how far a line keeps from a shape's rim

/** The lines of a page from the top to the foot. */
const inOrder = (ids, inked) => ids.map((id) => ({ id, ink: inked(id) })).sort((a, b) => a.ink.y - b.ink.y)
const beside = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0
const over = (a, b, pad = 0) => beside(a, b) && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > -pad

/** One of two lines that say the same right under each other. The one on a shape of its own stays, or the shape would stand empty. */
function twice(page, words, now, at, inked) {
  const gone = new Set(), lines = inOrder(words, inked)
  const onShape = (id) => { const { ink } = lines.find((line) => line.id === id); return [...now].some(([other, { o }]) => { const b = at.get(other); return other !== page && other !== id && !said(o) && filled(o) && b && ink.x >= b.x - 2 && ink.x + ink.w <= b.x + b.width + 2 && ink.y >= b.y - 2 && ink.y + ink.h <= b.y + b.height + 2 }) }
  for (let i = 1; i < lines.length; i += 1) {
    const [a, b] = [lines[i - 1], lines[i]], [p, q] = [a, b].map(({ id }) => plain(said(now.get(id).o)))
    if (!beside(a.ink, b.ink) || b.ink.y < a.ink.y + a.ink.h * 0.5) continue
    if (p === q && p.length >= 10 && p.includes(' ')) gone.add(onShape(a.id) && !onShape(b.id) ? b.id : a.id)
    // ("Free lessons at the center", then "Free")
    else if (FREE.test(q) && p.startsWith(`${q} `) && !onShape(b.id)) gone.add(b.id)
  }
  return gone
}

/** A small thing drawn from shapes that touch (a pot, a pencil), with a cut corner in it: it seldom comes out as what it should be.
 * It goes whole or not at all. What words stand on (a badge, a ribbon) stays, and so does what the page would look bare without. */
function drawings(page, ids, now, at, inked, mayGo) {
  const p = at.get(page), small = ids.filter((id) => { const { o } = now.get(id), b = at.get(id); return !said(o) && !o.image && !o.svgContent && o.slot !== 'picture' && b.width * b.height < p.width * p.height * 0.12 && b.width < p.width * 0.6 })
  const gone = new Set(), seen = new Set(), near = Math.min(p.width, p.height) * 0.012
  const touch = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > -near && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > -near
  const letters = ids.filter((id) => said(now.get(id).o)).map((id) => { const { x, y, w, h } = inked(id); return { x, y, width: w, height: h } })
  // (a shape with words in it is a ground of its own: what touches it belongs to it)
  const worded = [...letters, ...ids.filter((id) => said(now.get(id).o) && filled(now.get(id).o)).map((id) => at.get(id))]
  const area = (boxes) => boxes.reduce((sum, b) => sum + b.width * b.height, 0)
  const spread = (boxes) => { const [x, y] = ['x', 'y'].map((k) => Math.min(...boxes.map((b) => b[k]))); return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y } }
  const shown = (group) => area(letters) + area(ids.filter((id) => !group.includes(id) && !said(now.get(id).o) && (filled(now.get(id).o) || now.get(id).o.image || now.get(id).o.svgContent)).map((id) => at.get(id)).filter((b) => b.width * b.height < p.width * p.height * 0.9))
  const goes = (group) => {
    const boxes = group.map((id) => at.get(id)), all = area([spread(boxes)])
    return group.every(mayGo) && !boxes.some((box) => worded.some((one) => touch(box, one))) && all < p.width * p.height * 0.12 && all < shown(group) * 0.5
  }
  for (const id of small) {
    if (seen.has(id)) continue
    const group = [id]; seen.add(id)
    for (const each of group) for (const other of small) if (!seen.has(other) && touch(at.get(each), at.get(other))) { seen.add(other); group.push(other) }
    if (group.length > 1 && group.some((each) => /^(?:triangle|trapezium|parallelogram|pentagon|hexagon)$/.test(nameOf(now.get(each).o))) && goes(group)) group.forEach((each) => gone.add(each))
  }
  return gone
}

export function tidyPage({ page, ids, at, now, inked, mayGo = () => true }) {
  const borders = new Map(), sheet = at.get(page)
  const gone = drawings(page, ids, now, at, inked, mayGo)
  const all = ids.filter((id) => said(now.get(id).o))
  for (const id of twice(page, all, now, at, inked)) if (mayGo(id)) gone.add(id)
  const words = all.filter((id) => !gone.has(id)), shapes = ids.filter((id) => !gone.has(id) && !said(now.get(id).o) && filled(now.get(id).o))
  const centered = (id) => !/^(?:left|right|start|end)$/.test(String(now.get(id).o.textXAlign ?? 'middle'))
  const shift = (id, dx, dy) => at.set(id, { ...at.get(id), x: at.get(id).x + dx, y: at.get(id).y + dy })
  const others = (id) => words.filter((other) => other !== id)
  const onPage = (ink) => ink.x >= sheet.x && ink.x + ink.w <= sheet.x + sheet.width && ink.y >= sheet.y + sheet.height * 0.03 && ink.y + ink.h <= sheet.y + sheet.height * 0.97

  for (const shape of shapes.filter((id) => round(now.get(id).o))) {
    const b = at.get(shape), cx = b.x + b.width / 2, cy = b.y + b.height / 2
    // words that stand in it: on its middle, across
    for (const id of words.filter(centered)) {
      const ink = inked(id), off = cx - ink.x - ink.w / 2
      if (ink.x >= b.x && ink.x + ink.w <= b.x + b.width && ink.y >= b.y && ink.y + ink.h <= b.y + b.height && Math.abs(off) > b.width * 0.008 && Math.abs(off) < b.width * 0.12) shift(id, off, 0)
    }
    // a line on its rim goes off it: out when there is room, else in
    for (const id of words) {
      const ink = inked(id), gap = at.get(id).fontSize * GAP, x = Math.abs(ink.x + ink.w / 2 - cx) / (b.width / 2)
      if (x > 0.85) continue
      const half = (b.height / 2) * Math.sqrt(1 - x * x), above = ink.y + ink.h / 2 < cy, rim = above ? cy - half : cy + half
      if (rim < ink.y - gap || rim > ink.y + ink.h + gap || Math.min(Math.abs(rim - ink.y), Math.abs(rim - ink.y - ink.h)) > gap && (rim < ink.y || rim > ink.y + ink.h)) continue
      const inside = above ? ink.y - rim >= gap : rim - ink.y - ink.h >= gap
      if (inside) continue
      const out = above ? rim - gap - ink.y - ink.h : rim + gap - ink.y, back = above ? rim + gap - ink.y : rim - gap - ink.y - ink.h
      const free = (dy) => { const next = { ...ink, y: ink.y + dy }; return onPage(next) && !others(id).some((other) => over(next, inked(other), at.get(id).fontSize * 0.3)) && !shapes.some((other) => { const s = at.get(other); return other !== shape && over(next, { x: s.x, y: s.y, w: s.width, h: s.height }) && !over(ink, { x: s.x, y: s.y, w: s.width, h: s.height }) }) }
      const move = [out, back].find(free)
      if (move !== undefined) { shift(id, 0, move); continue }
      // no room for the line: the shape ends before it, as long as what stands on it stays on it
      const height = above ? b.y + b.height - (ink.y + ink.h + gap) : ink.y - gap - b.y, y = above ? ink.y + ink.h + gap : b.y
      const holds = others(id).filter((other) => { const i = inked(other); return i.y + i.h / 2 > b.y && i.y + i.h / 2 < b.y + b.height && beside(i, { x: b.x, w: b.width }) }).every((other) => { const i = inked(other); return i.y >= y + gap && i.y + i.h <= y + height - gap })
      if (height > b.height * 0.7 && holds) at.set(shape, { ...at.get(shape), y, height })
    }
  }

  // the last line keeps away from the foot of what it stands on: the lines over it share what it needs
  const feet = shapes.filter((id) => !round(now.get(id).o) && nameOf(now.get(id).o) !== 'triangle').map((id) => at.get(id))
  const lines = inOrder(words, inked)
  for (const [i, { id }] of lines.entries()) {
    const ink = inked(id), size = at.get(id).fontSize, foot = ink.y + ink.h, middle = ink.x + ink.w / 2
    const bands = feet.filter((b) => b.width > sheet.width * 0.6 && b.x <= middle && b.x + b.width >= middle)
    // (a line on a band of its own is where it belongs)
    if (bands.some((b) => b.height <= size * 4 && b.y <= ink.y + ink.h / 2 && b.y + b.height >= ink.y + ink.h / 2)) continue
    const ends = [sheet.y + sheet.height, ...bands.filter((b) => b.y >= ink.y + ink.h / 2).map((b) => b.y), ...bands.filter((b) => b.height > size * 4 && b.y <= ink.y && b.y + b.height >= ink.y + ink.h / 2).map((b) => b.y + b.height)]
    const end = Math.min(...ends), need = foot + size * 1.1 - end
    if (need <= size * 0.15 || lines.slice(i + 1).some((next) => inked(next.id).y + inked(next.id).h / 2 < end)) continue
    const start = Math.max(sheet.y, ...bands.filter((b) => b.y + b.height <= ink.y).map((b) => b.y + b.height), ...bands.filter((b) => b.height > size * 4 && b.y <= ink.y && b.y + b.height >= ink.y).map((b) => b.y))
    const column = lines.slice(0, i + 1).filter((line) => inked(line.id).y >= start), first = column[0]
    if (column.length < 3 || column.some((line, k) => k && !beside(inked(line.id), inked(column[k - 1].id)))) continue
    const was = column.map((line) => inked(line.id)), gaps = was.slice(1).map((one, k) => one.y - was[k].y - was[k].h), least = column.slice(1).map((line, k) => Math.min(at.get(line.id).fontSize, at.get(column[k].id).fontSize) * 0.45)
    const spare = gaps.map((gap, k) => Math.max(0, gap - least[k])), sum = spare.reduce((a, b) => a + b, 0), take = Math.min(need, sum * 0.6)
    if (!first || take < size * 0.15) continue
    let up = 0
    column.slice(1).forEach((line, k) => { up += (spare[k] / sum) * take; shift(line.id, 0, -up) })
  }

  // The canvas draws a rectangle's border in the measures of a small one (100 x 60) and stretches it with the note: 3 round a page's
  // frame came out 11 thick at the sides and 24 at the top. A rounded rectangle's is as thick as it says on every side: the thinner of the two.
  for (const id of ids) {
    const { o } = now.get(id), b = at.get(id), width = Number(o.borderWidth)
    if (gone.has(id) || !(width > 0) || o.fillGradient || !/^(?:rectangle|rect|square)$/.test(nameOf(o)) || /^(?:transparent|none)$/i.test(o.borderColor ?? '')) continue
    const [side, top] = [(width / 2) * (b.width / 100), (width / 2) * (b.height / 60)]
    if (Math.abs(side - top) < 1.5) continue
    const thick = Math.max(width, Math.round(Math.min(side, top) * 10) / 10)
    borders.set(id, { shape: 'roundedrectangle', borderWidth: thick })
    // (it is drawn half outside its box: the frame stays inside the place it had)
    if (!said(o)) at.set(id, { ...b, x: b.x + thick / 2, y: b.y + thick / 2, width: b.width - thick, height: b.height - thick })
  }
  return { gone, borders }
}
