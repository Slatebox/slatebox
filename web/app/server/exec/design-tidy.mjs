// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Where the shapes and the words of a drawn design (design-draft.mjs) meet, put right by measuring: words beside the middle of
// the oval they stand in, a line on a shape's rim, a last line crowded onto the foot, and a border of one thickness all round; a wide
// band with nothing on it, lines to write on that run into words, and a circle for looks over the end of a line.
// Each of these acts only on the case it was made for: where anything on the page speaks against it, the page stays as it was drawn.
// Nothing is left out, no words (a coupon's line, a refrain and a price stand there more than once on purpose) and no drawing
// (an arrow, a house, a pot): one too many is a blemish, one that was asked for and is missing is a fault.
//
//   tidyPage({ page, ids, at, now, inked, laid, reads, roomKept })  moves the boxes in `at`; → { styles: Map of id → style }
//     page: its id; ids: the notes on it; at: Map id → { x, y, width, height, fontSize }; now: Map id → { o: options };
//     inked(id): the box of a note's letters { x, y, w, h }, in the middle of the note, rather too wide than too narrow; laid(id): how
//     wide its longest line is by its own font, and how high its note has to be { width, height }; reads(id, color): whether its words can be read on
//     this color, or in that one: reads(id, color, paint); roomKept: they asked for room for a picture or a stamp, so a band may be meant to stay empty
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

export function tidyPage({ page, ids, at, now, inked: mid, laid = (id) => ({ width: Infinity, height: at.get(id).height }), reads, roomKept = false }) {
  const styles = new Map(), sheet = at.get(page)
  const words = ids.filter((id) => said(now.get(id).o)), shapes = ids.filter((id) => !said(now.get(id).o) && filled(now.get(id).o))
  const centered = (id) => !/^(?:left|right|start|end)$/.test(String(now.get(id).o.textXAlign ?? 'middle'))
  // where the letters are when they are set against a side of their note (note-words.mjs keeps them this far from it)
  const inked = (id) => {
    const ink = mid(id), b = at.get(id), { textXAlign, textYAlign } = now.get(id).o, side = (value, start, end, from, size, length, mid) => (start.test(value) ? from + EDGE : end.test(value) ? from + size - EDGE - length : mid)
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

  const boxOf = (id) => { const b = at.get(id); return { x: b.x, y: b.y, w: b.width, h: b.height } }, middleOf = (id) => at.get(id).y + at.get(id).height / 2
  /** A line's letters as its font has them: what may stand right beside them is measured by these. */
  const letters = (id) => {
    const ink = inked(id), w = Math.min(ink.w, laid(id).width), side = String(now.get(id).o.textXAlign ?? 'middle')
    return { ...ink, w, x: /^(?:left|start)$/.test(side) ? ink.x : /^(?:right|end)$/.test(side) ? ink.x + ink.w - w : ink.x + (ink.w - w) / 2 }
  }
  const thin = (id) => at.get(id).height <= 6 && at.get(id).width >= sheet.width * 0.2
  /** How far a circle or an oval is from a line's letters: 0 where it lies on them. */
  const apart = (b, ink) => {
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2, dx = Math.max(ink.x - cx, 0, cx - ink.x - ink.w), dy = Math.max(ink.y - cy, 0, cy - ink.y - ink.h), far = Math.hypot(dx, dy)
    return far ? Math.max(0, far - far / Math.hypot(dx / (b.width / 2), dy / (b.height / 2))) : 0
  }
  /** A plain box, standing straight: no picture, no drawing, no other shape. */
  const plain = (id) => { const { o } = now.get(id); return /^(?:rectangle|rect|square|roundedrectangle)$/.test(nameOf(o)) && !o.image && !o.photo && !o.svgContent && !o.svgString && !o.backgroundImage && !o.fillGradient && !(Number(o.rotate?.rotationAngle) || Number(o.rotation)) }
  /** Something to see besides its words. */
  const bodied = (id) => { const { o } = now.get(id); return !said(o) || filled(o) || !plain(id) || (Number(o.borderWidth) > 0 && !/^(?:transparent|none)$/i.test(o.borderColor ?? '')) }
  const meets = (a, b, pad = 0) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > -pad && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > -pad
  /** The lines whose end a circle for looks lies over: a small one, with nothing standing on it. */
  const cutBy = (id) => {
    if (!round(now.get(id).o)) return []
    const b = at.get(id), cut = words.filter((one) => apart(b, letters(one)) === 0), middle = (ink) => ink.x + ink.w / 2
    if (!cut.length || b.width > sheet.width * 0.35 || cut.some((one) => middle(inked(one)) > b.x && middle(inked(one)) < b.x + b.width)) return []
    // (part of a drawing, and one of several alike, stay: only a wide sheet may lie under it)
    const sheetUnder = (other) => plain(other) && at.get(other).width >= sheet.width * 0.6 && order.indexOf(other) < order.indexOf(id)
    return ids.some((other) => other !== id && bodied(other) && ((round(now.get(other).o) && Math.abs(at.get(other).width - b.width) <= b.width * 0.1) || (!thin(other) && meets(boxOf(other), boxOf(id)) && !sheetUnder(other)))) ? [] : cut
  }

  // a wide band at the top with nothing on it takes the headline that stands under it, and what is below shares the room that leaves
  // (one with its like at the foot is a frame). Only over plain words, lines to write on and boxes that stand apart: each of them moves by
  // its own middle, so what touches, crosses or holds another, or stands beside one of another height, would come apart
  const across = (id) => plain(id) && filled(now.get(id).o) && Number(now.get(id).o.opacity ?? 1) >= 0.6 && at.get(id).width >= sheet.width * 0.6
  const band = roomKept ? undefined : shapes.find((id) => {
    const b = at.get(id)
    return across(id) && b.height > sheet.height * 0.07 && b.height < sheet.height * 0.25 && b.y - sheet.y < sheet.height * 0.08
      && !shapes.some((other) => other !== id && at.get(other).width >= sheet.width * 0.6 && at.get(other).height > sheet.height * 0.03 && at.get(other).y > sheet.y + sheet.height * 0.7 && now.get(other).o.backgroundColor === now.get(id).o.backgroundColor)
      && !ids.some((other) => other !== id && other !== page && meets(bodied(other) ? boxOf(other) : inked(other), boxOf(id)))
  })
  if (band) {
    const b = at.get(band), foot = b.y + b.height, below = ids.filter((id) => ![page, band].includes(id)), extent = (id) => (bodied(id) ? boxOf(id) : inked(id)), top = (id) => extent(id).y
    const [title, next] = inOrder(words, inked).map(({ id }) => id), rest = below.filter((id) => id !== title), size = title && at.get(title).fontSize
    const paint = title && [undefined, now.get(page)?.o.backgroundColor, '#ffffff', '#1b1b1b'].find((color) => reads(title, now.get(band).o.backgroundColor, color)), ink = title && inked(title)
    const column = rest.filter((id) => !cutBy(id).length), from = Math.min(...column.map(top)), first = Math.min(...column.map(middleOf)), last = Math.max(...column.map(middleOf)), up = ink ? from - foot - Math.max(ink.y - foot, size * 0.5) : 0
    // (what belongs to the headline would be torn off it: its second half in a note of its own, or a rule under it; and a page set to one side
    // has no place in the middle of a band)
    const nearest = title && column.toSorted((a, c) => top(a) - top(c))[0], close = (id) => top(id) - ink.y - ink.h < size
    const torn = title && ((nearest && bodied(nearest) && at.get(nearest).height < size * 0.5) || rest.some((id) => said(now.get(id).o) && at.get(id).fontSize >= size * 0.5 && close(id)))
    const middled = title && centered(title) && Math.abs(ink.x + ink.w / 2 - b.x - b.width / 2) <= sheet.width * 0.03
    const rise = (id) => up * Math.min(1, Math.max(0, last - middleOf(id)) / (last - first))
    const together = (one, other) => {
      const [a, c] = [extent(one), extent(other)], both = bodied(one) && bodied(other)
      if (both ? meets(a, c, EDGE) : meets(a, c) && !thin(one) && !thin(other)) return true
      return Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y) > 0 && Math.abs(rise(one) - rise(other)) > 4
    }
    const loose = column.every((id, i) => plain(id) && top(id) >= (ink?.y ?? 0) && !column.slice(i + 1).some((other) => together(id, other)))
    if (next && loose && !torn && middled && !bodied(title) && size >= Math.max(...rest.map((id) => (said(now.get(id).o) ? at.get(id).fontSize : 0))) && reads(title, now.get(band).o.backgroundColor, paint)
      && ink.w <= b.width - size * 0.4 && ink.h <= b.height * 0.9 && ids.every((id) => id === page || id === band || top(id) >= foot) && !words.some((id) => id !== title && over(inked(id), ink))
      && !column.some((id) => bodied(id) && meets(boxOf(id), ink)) && up > 0 && last > first) {
      for (const [id, dy] of rest.map((one) => [one, rise(one)])) shift(id, 0, Math.min(0, Math.max(-dy, foot + size * GAP - top(id))))
      const { height } = laid(title), was = at.get(title)
      at.set(title, { ...was, height, x: was.x + b.x + b.width / 2 - ink.x - ink.w / 2, y: b.y + (b.height - height) / 2 })
      if (!/^(?:middle|center)?$/.test(String(now.get(title).o.textYAlign ?? ''))) styles.set(title, { textYAlign: 'middle' })
      if (paint) styles.set(title, { ...styles.get(title), foregroundColor: paint })
    }
  }

  // a form's lines to fill in and boxes to tick, one under the other and each in the middle by itself, begin at one left edge, with what is
  // asked between them: where the boxes beside them begin, else so that they stand in the middle together. Only a whole form, three or more:
  // not on a card, not with dots that lead to a price, not a bare line over the name of who signs, not where a line of another kind belongs to one,
  // nor in a language that reads from the right
  const text = (id) => said(now.get(id).o), ticked = (id) => /^\s*(?:[\u2610\u25a1\u25a2\u25fb\u2751]|\[ ?\])\s*\S/.test(text(id)), blank = (id) => /_{4,}|\.{8,}/.test(text(id))
  const field = (id) => ticked(id) || /[\p{L}\p{N}:)?]\s*(?:_{4,}|\.{8,})\s*$/u.test(text(id))
  const fields = words.filter((id) => ticked(id) || blank(id)).sort((a, b) => middleOf(a) - middleOf(b))
  const dots = words.some((id) => /(?:\.{4,}|\u2026{2,}|(?:\. ){4,}|\u00b7{4,})\s*[^\s.\u2026\u00b7]/.test(text(id)))
  if (fields.length >= 3 && !dots && fields.every((id) => field(id) && !bodied(id) && centered(id) && Math.abs(at.get(id).x - at.get(fields[0]).x) <= 2 && Math.abs(at.get(id).width - at.get(fields[0]).width) <= 2)) {
    const own = at.get(fields[0]), low = middleOf(fields[0]), foot = middleOf(fields.at(-1)), size = Math.max(...fields.map((id) => at.get(id).fontSize)), things = ids.filter((id) => id !== page && bodied(id))
    const column = (id) => !bodied(id) && centered(id) && !styles.has(id) && Math.abs(at.get(id).x - own.x) <= 2 && Math.abs(at.get(id).width - own.width) <= 2
    // (what is asked right over a box at the end belongs to them)
    const asked = (id) => column(id) && at.get(id).fontSize <= size * 1.2 && !/\n/.test(text(id)) && /[?:\uff1f\uff1a](?:\s*\([^)]*\))?$/.test(text(id))
    const overBox = (id) => things.some((box) => at.get(box).y >= middleOf(id) && at.get(box).y - middleOf(id) < at.get(id).fontSize * 4)
    const between = words.filter((id) => !bodied(id) && !fields.includes(id) && middleOf(id) >= low && middleOf(id) <= foot), tail = words.filter((id) => middleOf(id) > foot && asked(id) && overBox(id)), group = [...fields, ...between, ...tail]
    const end = Math.max(...group.map(middleOf)), pitch = Math.max(...fields.slice(1).map((id, i) => middleOf(id) - middleOf(fields[i])))
    // the shapes among them stand in rows that begin where the lines' own notes do
    const among = things.filter((id) => boxOf(id).y + boxOf(id).h > low && boxOf(id).y < end + size * 4)
    const rows = among.every((id) => !thin(id) && plain(id) && Math.min(...among.filter((other) => Math.min(boxOf(id).y + boxOf(id).h, boxOf(other).y + boxOf(other).h) > Math.max(boxOf(id).y, boxOf(other).y)).map((other) => at.get(other).x)) - own.x <= 4 && at.get(id).x >= own.x - 4)
    const follows = words.some((id) => !group.includes(id) && !bodied(id) && middleOf(id) > foot && middleOf(id) - end <= pitch && beside(inked(id), boxOf(fields[0])))
    const wide = Math.max(...group.map((id) => laid(id).width)), left = among.length ? Math.min(...among.map((id) => at.get(id).x)) : own.x + (own.width - wide) / 2
    const spot = (id) => ({ ...letters(id), x: left })
    const clear = group.every((id) => [letters(id), spot(id)].every((ink) => !things.some((thing) => meets(boxOf(thing), ink)) && !words.some((other) => !group.includes(other) && meets(letters(other), ink))))
    // (nothing beside a line, whose place it would take)
    const alone = group.every((id) => !words.some((other) => !group.includes(other) && !bodied(other) && Math.min(inked(id).y + inked(id).h, inked(other).y + inked(other).h) - Math.max(inked(id).y, inked(other).y) > 0))
    if (between.every(asked) && !group.some((id) => /[\p{Script=Hebrew}\p{Script=Arabic}]/u.test(text(id))) && rows && !follows && clear && alone && left >= sheet.x + sheet.width * 0.04 && left + wide <= sheet.x + sheet.width * 0.96) {
      for (const id of group) { const b = at.get(id), x = left - EDGE; at.set(id, { ...b, x, width: b.x + b.width - x }); styles.set(id, { textXAlign: 'left' }); now.get(id).o = { ...now.get(id).o, textXAlign: 'left' } }
    }
  }

  // lines to write on, one under the other, whose last ones run into the words that follow: they stand a little closer
  for (const id of words) {
    const ink = inked(id), gap = at.get(id).fontSize * GAP
    for (const hit of shapes.filter((one) => thin(one) && beside(boxOf(one), ink))) {
      const row = shapes.filter((one) => thin(one) && Math.abs(at.get(one).x - at.get(hit).x) < 2 && Math.abs(at.get(one).width - at.get(hit).width) < 2).sort((a, b) => at.get(a).y - at.get(b).y)
      const steps = row.slice(1).map((one, i) => at.get(one).y - at.get(row[i]).y), even = steps.at(-1)
      let start = row.length - 1
      while (start > 0 && Math.abs(steps[start - 1] - even) < even * 0.15) start -= 1
      const run = row.slice(start), lowest = run.at(-1), to = ink.y - gap - at.get(lowest)?.height, head = at.get(run[0]).y, full = at.get(lowest).y - head
      // (no more than the last two, and none of them under the words: a number on each line is no such thing)
      if (run.length < 4 || !run.slice(-2).includes(hit) || at.get(hit).y < ink.y || at.get(hit).y > ink.y + ink.h || at.get(run.at(-3)).y > ink.y || to - head < full * 0.7) continue
      const on = words.filter((one) => one !== id && middleOf(one) > head && middleOf(one) < ink.y), part = (to - head) / full
      // (part of a table, with a line down it or a box beside it: it stays whole)
      const rows = { ...boxOf(run[0]), h: full + at.get(lowest).height }
      if (!run.every(plain) || ids.some((one) => one !== page && !run.includes(one) && bodied(one) && meets(boxOf(one), rows, EDGE) && !(plain(one) && order.indexOf(one) < order.indexOf(run[0]) && at.get(one).x <= rows.x && at.get(one).x + at.get(one).width >= rows.x + rows.w && at.get(one).y <= rows.y && at.get(one).y + at.get(one).height >= rows.y + rows.h))) continue
      if (words.some((one) => one !== id && over(inked(one), { ...boxOf(lowest), y: at.get(run.at(-2)).y, h: at.get(lowest).y - at.get(run.at(-2)).y }) && middleOf(one) > at.get(run.at(-2)).y)) continue
      for (const one of [...run, ...on]) { const y = said(now.get(one).o) ? middleOf(one) : at.get(one).y; shift(one, 0, (y - head) * (part - 1)) }
      break
    }
  }

  // a circle for looks over the end of a small line keeps its place at the side and gets as small as it has to, down to half (a large
  // headline over a circle is a picture, and reads well)
  for (const id of shapes.filter((one) => round(now.get(one).o))) {
    const b = at.get(id), cut = cutBy(id), left = cut.map((one) => inked(one).x + inked(one).w / 2 < b.x)
    if (!cut.some((one) => b.width >= at.get(one).fontSize * 4) || new Set(left).size > 1) continue
    for (let part = 0.95; part >= 0.5; part -= 0.05) {
      const width = b.width * part, height = b.height * part, next = { ...b, width, height, x: left[0] ? b.x + b.width - width : b.x, y: b.y + (b.height - height) / 2 }
      if (words.some((one) => apart(next, letters(one)) < at.get(one).fontSize * GAP) || shapes.some((one) => thin(one) && apart(next, boxOf(one)) < EDGE)) continue
      at.set(id, next)
      break
    }
  }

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
    styles.set(id, { ...styles.get(id), shape: 'roundedrectangle', borderWidth: thick })
    // (it is drawn half outside its box: the frame stays inside the place it had)
    if (!said(o)) at.set(id, { ...b, x: b.x + thick / 2, y: b.y + thick / 2, width: b.width - thick, height: b.height - thick })
  }
  return { styles }
}
