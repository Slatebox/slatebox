// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Where the shapes and the words of a drawn design (design-draft.mjs) meet, put right by measuring: words beside the middle of
// the oval they stand in, a line on a shape's rim, a last line crowded onto the foot, and a border of one thickness all round.
// Nothing is left out, no words (a coupon's line, a refrain and a price stand there more than once on purpose) and no drawing
// (an arrow, a house, a pot): one too many is a blemish, one that was asked for and is missing is a fault.
//
//   tidyPage({ page, ids, at, now, inked, reads })  moves the boxes in `at`; → { borders: Map of id → style }
//     page: its id; ids: the notes on it; at: Map id → { x, y, width, height, fontSize }; now: Map id → { o: options };
//     inked(id): the box of a note's letters { x, y, w, h }, in the middle of the note; reads(id, color): whether its words can be read on
//     this color
//
// No Meteor, no model.
const nameOf = (o) => String(o.shape?.name ?? o.shape ?? o.shapeHint ?? 'rectangle').toLowerCase()
const round = (o) => /^(?:ellipse|circle|oval)$/.test(nameOf(o))
const said = (o) => String(o.text ?? '').trim()
const filled = (o) => Boolean(o.backgroundColor) && !/^(?:transparent|none)$/i.test(o.backgroundColor) && Number(o.opacity ?? 1) > 0.05
const EDGE = 5
const GAP = 0.35 // of its size: how far a line keeps from a shape's rim

/** The lines of a page from the top to the foot. */
const inOrder = (ids, inked) => ids.map((id) => ({ id, ink: inked(id) })).sort((a, b) => a.ink.y - b.ink.y)
const beside = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0
const over = (a, b, pad = 0) => beside(a, b) && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > -pad

export function tidyPage({ page, ids, at, now, inked: middled, reads }) {
  const borders = new Map(), sheet = at.get(page)
  const words = ids.filter((id) => said(now.get(id).o)), shapes = ids.filter((id) => !said(now.get(id).o) && filled(now.get(id).o))
  const centered = (id) => !/^(?:left|right|start|end)$/.test(String(now.get(id).o.textXAlign ?? 'middle'))
  // where the letters are when they are set against a side of their note (note-words.mjs keeps them this far from it)
  const inked = (id) => {
    const ink = middled(id), b = at.get(id), { textXAlign, textYAlign } = now.get(id).o, side = (value, start, end, from, size, length, mid) => (start.test(value) ? from + EDGE : end.test(value) ? from + size - EDGE - length : mid)
    return { ...ink, x: side(textXAlign, /^(?:left|start)$/, /^(?:right|end)$/, b.x, b.width, ink.w, ink.x), y: side(textYAlign, /^(?:top|start)$/, /^(?:bottom|end)$/, b.y, b.height, ink.h, ink.y) }
  }
  const shift = (id, dx, dy) => at.set(id, { ...at.get(id), x: at.get(id).x + dx, y: at.get(id).y + dy })
  // which of nine places in a line's letters can be read, the middle one first: under each is the last filled note there
  const order = [...now.keys()], PLACES = [[0.5, 0.5], ...[0.03, 0.5, 0.97].flatMap((i) => [0.15, 0.5, 0.85].map((j) => [i, j])).filter(([i, j]) => i !== 0.5 || j !== 0.5)]
  const covers = (one, x, y) => {
    const b = at.get(one), u = (x - b.x) / b.width, v = (y - b.y) / b.height
    return round(now.get(one).o) ? (u - 0.5) ** 2 + (v - 0.5) ** 2 <= 0.25 : u >= 0 && u <= 1 && v >= 0 && v <= 1
  }
  const seen = (id) => {
    if (filled(now.get(id).o)) return PLACES.map(() => true)
    const ink = inked(id), under = order.slice(0, order.indexOf(id)).filter((one) => filled(now.get(one).o) && Number(now.get(one).o.opacity ?? 1) >= 0.6).reverse()
    return PLACES.map(([i, j]) => { const one = under.find((each) => covers(each, ink.x + ink.w * i, ink.y + ink.h * j)); return reads(id, one ? now.get(one).o.backgroundColor : '#ffffff') })
  }
  // makes a change unless less of a line can be read after it, as its color is that of what it comes to stand on: then all stays as it was
  const unlessLost = (lines, change) => {
    const was = new Map(at), count = (places) => places.filter(Boolean).length, before = lines.map(seen)
    change()
    if (lines.map(seen).every((after, i) => (after[0] || !before[i][0]) && count(after) >= count(before[i]))) return true
    for (const [id, box] of was) at.set(id, box)
    return false
  }
  const others = (id) => words.filter((other) => other !== id)
  const onPage = (ink) => ink.x >= sheet.x && ink.x + ink.w <= sheet.x + sheet.width && ink.y >= sheet.y + sheet.height * 0.03 && ink.y + ink.h <= sheet.y + sheet.height * 0.97

  for (const shape of shapes.filter((id) => round(now.get(id).o))) {
    const b = at.get(shape), cx = b.x + b.width / 2, cy = b.y + b.height / 2
    // words that stand in it: on its middle, across
    for (const id of words.filter(centered)) {
      const ink = inked(id), off = cx - ink.x - ink.w / 2
      if (ink.x >= b.x && ink.x + ink.w <= b.x + b.width && ink.y >= b.y && ink.y + ink.h <= b.y + b.height && Math.abs(off) > b.width * 0.008 && Math.abs(off) < b.width * 0.12) unlessLost([id], () => shift(id, off, 0))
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
      if ([out, back].some((dy) => free(dy) && unlessLost([id], () => shift(id, 0, dy)))) continue
      // no room for the line: the shape ends before it, as long as what stands on it stays on it
      const height = above ? b.y + b.height - (ink.y + ink.h + gap) : ink.y - gap - b.y, y = above ? ink.y + ink.h + gap : b.y
      const holds = others(id).filter((other) => { const i = inked(other); return i.y + i.h / 2 > b.y && i.y + i.h / 2 < b.y + b.height && beside(i, { x: b.x, w: b.width }) }).every((other) => { const i = inked(other); return i.y >= y + gap && i.y + i.h <= y + height - gap })
      if (height > b.height * 0.7 && holds) unlessLost(words, () => at.set(shape, { ...at.get(shape), y, height }))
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
    unlessLost(column.map((line) => line.id), () => { let up = 0; column.slice(1).forEach((line, k) => { up += (spare[k] / sum) * take; shift(line.id, 0, -up) }) })
  }

  // The canvas draws a rectangle's border in the measures of a small one (100 x 60) and stretches it with the note: 3 round a page's
  // frame came out 11 thick at the sides and 24 at the top. A rounded rectangle's is as thick as it says on every side: the thinner of the two.
  for (const id of ids) {
    const { o } = now.get(id), b = at.get(id), width = Number(o.borderWidth)
    if (!(width > 0) || o.fillGradient || !/^(?:rectangle|rect|square)$/.test(nameOf(o)) || /^(?:transparent|none)$/i.test(o.borderColor ?? '')) continue
    const [side, top] = [(width / 2) * (b.width / 100), (width / 2) * (b.height / 60)]
    if (Math.abs(side - top) < 1.5) continue
    const thick = Math.max(width, Math.round(Math.min(side, top) * 10) / 10)
    borders.set(id, { shape: 'roundedrectangle', borderWidth: thick })
    // (it is drawn half outside its box: the frame stays inside the place it had)
    if (!said(o)) at.set(id, { ...b, x: b.x + thick / 2, y: b.y + thick / 2, width: b.width - thick, height: b.height - thick })
  }
  return { borders }
}
