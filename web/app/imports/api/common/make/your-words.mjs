// Designs made of a person's own words, for what no finished design is for: a memorial, a retirement, a bake sale, a lost dog, a
// post about anything. Nothing on them is ours: the largest words are what they called it, and everything else they said is on
// it, set to its length. Five looks, each drawn here from plain shapes, at every size its kind has. Pure; the same page as they
// type, on the server and on an open slate (starters.mjs).
import { KINDS, SHAPES, along, brushes, circle, drawing, group, lineWidth, oval, overhang, page, part, path, plain, r1, rect, smooth, taper, words } from '../library-designs/kit.mjs'
import { makeOf } from './list.mjs'
import { saidOf } from './said.mjs'

// ---- setting words ------------------------------------------------------------------------------------------------------------
// a line is measured by rule here and by its letters later: what the rule leaves out for each face (its widest lines, of many)
const SPARE = Object.freeze({ Anton: 0.9, 'Space Grotesk': 1.04, Fraunces: 1.01, Inter: 0.99, Lora: 1.05 })
const wide = ({ font, size, spacing = 0, caps }, line) => (lineWidth(font, caps ? line.toUpperCase() : line) + spacing * line.length) * size * SPARE[font] * (/(?!\p{Script=Latin})\p{L}/u.test(line) ? 1.4 : 1)
/** The words of a text, each measured once: a long text is broken at many widths. [[[word, its width, whether its letters are wide ones]]] by paragraph */
const measured = ({ font, spacing = 0, caps }, text) => String(text).split('\n').map((paragraph) => paragraph.split(/\s+/).filter(Boolean).map((word) => [word, lineWidth(font, caps ? word.toUpperCase() : word) + spacing * word.length, /(?!\p{Script=Latin})\p{L}/u.test(word)]))
/** Where words break at a width, as a page breaks them. */
function broken(style, text, width, each = measured(style, text)) {
  const space = lineWidth(style.font, ' ') + (style.spacing ?? 0), by = style.size * SPARE[style.font]
  return each.flatMap((paragraph) => {
    const lines = [[]]
    let long = 0, other = false
    for (const [word, wider, foreign] of paragraph) {
      const next = lines.at(-1).length ? long + space + wider : wider
      if (lines.at(-1).length && next * by * (other || foreign ? 1.4 : 1) > width) { lines.push([word]); long = wider; other = foreign } else { lines.at(-1).push(word); long = next; other ||= foreign }
    }
    return lines.map((line) => line.join(' '))
  })
}
/** The largest size a headline has in a box, and its lines, of about one length each. */
function headlineIn(style, text, { w, h }, most, least) {
  const all = text.split(/\s+/).filter(Boolean), own = { ...style, size: 1 }, each = measured(own, text), widest = Math.max(...all.map((word) => wide(own, word))), whole = wide(own, all.join(' ')) + 0.01
  let best = { size: 0, lines: [''] }
  // (more than seven lines only for words that find no room otherwise)
  for (let n = 1; n <= Math.min(best.size < least ? 16 : 7, all.length); n += 1) {
    // the narrowest measure that still breaks into n lines
    let low = widest, high = whole
    for (let i = 0; i < 18; i += 1) { const middle = (low + high) / 2; if (broken(own, text, middle, each).length <= n) high = middle; else low = middle }
    const lines = broken(own, text, high, each)
    // (a number or a short word is not left alone at the end: "from May / 2")
    if (best.size >= least && lines.length > 2 && lines.at(-1).length < 3) continue
    const size = Math.min(most, 480, (w - 16) / Math.max(...lines.map((line) => wide({ ...style, size: 1 }, line))), (h - 18) / (lines.length * style.tall + reach(style, 1)))
    // (of two sizes nearly the same, the one with fewer lines)
    if (size > best.size * 1.06) best = { size, lines }
  }
  const size = r1(Math.max(least, best.size))
  return { size, over: best.size < least * 0.995, text: best.lines.join('\n'), h: Math.ceil(best.lines.length * style.tall * size + reach(style, size)) + 18 }
}
// (a page moves a tightly set line down by what its letters reach past it: kit.mjs onPage)
const reach = ({ font, tall }, size) => Math.max(0, overhang({ fontFamily: font, fontSize: size, lineHeight: tall }))
const highOf = (style, text, w) => Math.ceil(reach(style, style.size) + broken(style, text, w - 16).length * style.tall * style.size) + 16
const LAP = 8 // two boxes of words lap by the room each keeps round its own
/** Blocks one under the other in a column. from 'bottom', they end at y. → { notes, h } */
function stack(blocks, { x, y, w, from = 'top' }) {
  const set = blocks.filter((block) => block?.text).map((block) => ({ ...block, h: highOf(block, block.text, w) }))
  const h = set.reduce((sum, block, i) => sum + block.h + (i ? (block.gap ?? 0) - LAP : 0), 0)
  let at = from === 'bottom' ? y - h : y
  return { h: set.length ? h : 0, notes: set.map(({ id, gap = 0, h: high, ...style }, i) => { at += i ? gap - LAP : 0; const note = words(id, { x, y: at, w, h: high, ...style }); at += high; return note }) }
}

// ---- colors -------------------------------------------------------------------------------------------------------------------
// each look in its own colors, and in the season's where the words name one
const COLORS = Object.freeze({
  big: { plain: ['#f6bd3d', '#1c1830', '#1c1830', '#fff2d4', '#d9472b', '#fff2d4'], festive: ['#12453a', '#fbeed3', '#a3232a', '#fff3e0', '#e9b44c', '#fbeed3'], spooky: ['#f28a1c', '#1d1226', '#1d1226', '#ffe9c9', '#6b2fa0', '#ffe9c9'], work: ['#2743c9', '#ffffff', '#111a4d', '#ffffff', '#ffc53d', '#ffffff'] },
  shapes: { plain: ['#fff6e8', '#23203a', '#e5533d', '#f4b740', '#2f7f79', '#f2a7b5', '#2c4a9a'], festive: ['#fff6e8', '#16382f', '#b3262b', '#e3ab3f', '#1f6b52', '#f0c9a8', '#0f3b31'], spooky: ['#fff3e2', '#21142c', '#ee7d15', '#f7bf4a', '#5a2a86', '#c9b3dc', '#21142c'] },
  frame: { plain: ['#f8f1e4', '#2f3a33', '#8a6d3b', '#5f7d65'], festive: ['#f8f1e4', '#5a1720', '#9c6b1f', '#2f6b4f'], somber: ['#f3f2ed', '#33393a', '#7b7f78', '#7f8f84'] },
  evening: { plain: ['#1d2a4d', '#6d4a78', '#ffe9c2', '#131b35', '#24335d', '#fff6e6'], somber: ['#28343f', '#66757c', '#f0ece0', '#1b242c', '#2f3d48', '#f7f5ee'] },
  stem: { plain: ['#eaf0e4', '#22382e', '#3f7358', '#c9573f', '#8fb296'], somber: ['#eceeea', '#2d3836', '#6b8579', '#b9a98a', '#a9bab0'] },
})
const seasonOf = (said) => { const text = `${said.what ?? ''} ${said.title ?? ''}`; return /christmas|holiday|xmas|new year|carol/i.test(text) ? 'festive' : /halloween|spooky|costume/i.test(text) ? 'spooky' : /hiring|career|job/i.test(text) ? 'work' : 'plain' }
const colorsOf = (look, said, occasion) => COLORS[look][occasion === 'memorial' ? 'somber' : seasonOf(said)] ?? COLORS[look].plain

// ---- what stands on a page ------------------------------------------------------------------------------------------------------
const CARDS = new Set(['us_front', 'us_back', 'eu_front', 'eu_back'])
/** The sizes words have on a page: small and middling, from what the page may go down to. */
const scaleOf = (shape, { by = 1 } = {}) => { const small = shape.small * (shape.print ? 1.24 : 1), base = Math.min(shape.width, shape.height * (shape.width > shape.height ? 1.2 : 1)); return { small: r1(Math.max(small, base * 0.0315)), middle: r1(Math.max(small * 1.35, base * 0.047) * by) } }
const marginOf = (shape) => r1(Math.max(shape.margin * 1.15, Math.min(shape.width, shape.height) * 0.075))
/** The room between what a phone draws over a story, and the margins of anything else. */
const roomOf = (shape) => { const m = marginOf(shape); return shape.id === 'story' ? { x: m, y: 290, w: shape.width - 2 * m, h: shape.height - 290 - 690 } : { x: m, y: m, w: shape.width - 2 * m, h: shape.height - 2 * m } }
/** The lines under a headline: the day and time, where, how to reply. */
const facts = (said, style) => [
  { id: 'day', text: said.day, ...style, weight: style.strong }, { id: 'time', text: said.time && said.time.replace(/^\p{Ll}/u, (letter) => (said.day ? letter : letter.toUpperCase())), ...style },
  { id: 'place', text: said.place, ...style, gap: style.size * 0.5 }, { id: 'reply', text: said.reply, ...style, gap: style.size * 0.5 },
]
/** A menu's rows, in one column or two, as large as they fit. */
function rows(dishes, { x, y, w, h }, style, priceColor) {
  const longest = Math.max(...dishes.map(({ name }) => wide({ ...style, size: 1 }, name)))
  const dearest = Math.max(0.1, ...dishes.map(({ price }) => (price ? wide({ ...style, size: 1.08, weight: style.strong }, price) : 0)))
  const [one, two] = [1, 2].map((columns) => { const each = Math.ceil(dishes.length / columns), column = columns > 1 ? (w - style.size * 2) / 2 : w, step = Math.min(h / each, style.size * 2.5); return { each, column, step, size: r1(Math.min(style.size * 1.15, (step - 14) / 1.32, (column * 0.8 - 16) / longest, (column * 0.2 - 16) / dearest)) } })
  const { each, column, step, size } = dishes.length > 9 && two.size > one.size ? two : one
  return dishes.flatMap(({ name, price }, i) => {
    const at = { x: x + (i >= each ? column + style.size * 2 : 0), y: y + (i % each) * step }
    return [words(`dish_${i + 1}`, { ...style, x: at.x, y: at.y, w: column * (price ? 0.8 : 1), h: step, size, text: name, valign: 'middle', align: 'left' }), ...(price ? [words(`price_${i + 1}`, { ...style, x: at.x + column * 0.8, y: at.y, w: column * 0.2, h: step, size, weight: style.strong, color: priceColor, text: price, valign: 'middle', align: 'right' })] : [])]
  })
}

/**
 * A page of any look: what is drawn, and three groups of words in the room left for them. The facts take what they need, the
 * headline the rest. said.dishes: a list between the two.
 */
function setPage(said, { fit, head, small, title: box, info, center = false, most, gap }) {
  const align = center ? 'middle' : 'left', out = []
  const under = said.dishes ? [{ id: 'place', text: said.place, ...small }, { id: 'hours', text: said.hours, ...small }, { id: 'reply', text: said.reply, ...small }] : facts(said, small)
  const about = said.about ? [{ id: 'about', text: said.about, ...small, size: r1(small.size * (said.about.length < 90 ? 1.18 : 1)), color: box.color ?? small.color }] : []
  const inBand = Boolean(info)
  const foot = stack([...(inBand ? [] : about), ...under.map((block, i) => (i || inBand || !about.length ? block : { ...block, gap: small.size * 0.8 }))].map((block) => ({ ...block, align })), { ...(info ?? { x: box.x, w: box.w, y: box.y + box.h }), from: 'bottom' })
  const room = inBand ? box.h : box.h - foot.h - (foot.h ? gap : 0)
  const kicker = said.what ? stack([{ id: 'what', text: said.what, ...small, weight: small.strong, color: box.accent ?? box.color ?? small.color, align }], { x: box.x, y: box.y, w: box.w }) : { h: 0, notes: [] }
  const aboutIn = inBand && about.length ? stack(about.map((block) => ({ ...block, align })), { x: box.x, y: box.y + room, w: box.w, from: 'bottom' }) : { h: 0, notes: [] }
  const low = aboutIn.h + (aboutIn.h ? gap / 2 : 0), list = said.dishes ? (room - low) * Math.min(0.84, 0.4 + said.dishes.length * 0.05) : 0
  const free = room - kicker.h - low - list
  const set = headlineIn(head, said.title ?? '', { w: box.w, h: Math.max(free, head.least * 1.4) }, most, head.least)
  // words that would stand on others or leave the page: said to who draws it, who sets them smaller or leaves the last ones off
  if (free < (said.title ? set.h : 0) - 1 || (said.title && set.over) || (said.dishes && list / Math.ceil(said.dishes.length / (said.dishes.length > 9 ? 2 : 1)) < fit.least * 1.32 + 14)) fit.over = true
  const slack = Math.max(0, free - set.h), top = box.y + kicker.h + slack * (box.hang ?? 0)
  if (kicker.h) out.push(...kicker.notes.map((note) => ({ ...note, y: r1(note.y + slack * (box.hang ?? 0)) })))
  if (said.title) out.push(words('title', { ...head, x: box.x, y: top, w: box.w, h: Math.max(set.h, 24), size: set.size, text: set.text, align, role: 'title' }))
  if (said.dishes) out.push(...rows(said.dishes, { x: box.x, y: box.y + room - low - list, w: box.w, h: list }, { ...small, size: r1(small.size * 1.1), color: box.color ?? small.color }, box.accent ?? box.color ?? small.color))
  return [...out, ...aboutIn.notes, ...foot.notes]
}

// ---- the looks -------------------------------------------------------------------------------------------------------------------
/** Large letters on one color, an awning of stripes, and the facts on a band of their own under it. */
function bigWords(shape, said, occasion, fit) {
  const [ground, ink, band, bandInk, stripe, other] = colorsOf('big', said, occasion), palette = { band, stripe, other }, { fill } = brushes(palette)
  const { width: W, height: H } = shape, m = marginOf(shape), room = roomOf(shape), { small, middle } = scaleOf(shape, fit), card = CARDS.has(shape.id), tall = shape.id === 'story'
  // (a phone draws over the foot of a story: its facts stand above the stripes)
  const text = { font: 'Inter', size: card ? small : middle * 0.86, weight: 500, strong: 800, tall: 1.28, color: tall ? ink : bandInk }
  const under = said.dishes ? [said.place, said.hours, said.reply] : [said.day, said.time, said.place, said.reply], has = under.some(Boolean)
  const info = stack(said.dishes ? [{ id: 'a', text: said.place, ...text }, { id: 'b', text: said.hours, ...text }, { id: 'c', text: said.reply, ...text }] : facts(said, text), { x: room.x, y: 0, w: room.w })
  const foot = tall ? H * 0.26 : has ? Math.max(info.h + m * 1.6, H * 0.12) : H * (card ? 0.16 : 0.1), y = H - foot, teeth = r1(Math.max(W * 0.028, 8)), n = Math.round(W / (teeth * 2.2)), step = W / n
  const awning = Array.from({ length: n }, (_, i) => rect(i * step, y - teeth * 2, step + 0.6, teeth * 2, fill(i % 2 ? 'other' : 'stripe')) + `<path d="M${r1(i * step)} ${r1(y - 0.5)}h${r1(step)}a${r1(step / 2)} ${r1(step / 2)} 0 0 1 ${r1(-step)} 0Z" ${fill(i % 2 ? 'other' : 'stripe')}/>`).join('')
  return [
    page(shape, ground), plain('band', { x: 0, y, w: W, h: H - y, fill: band }),
    drawing('awning', { x: 0, y: y - teeth * 2, w: W, h: teeth * 2 + step / 2 + 1, marks: awning, palette, says: 'A row of awning stripes' }),
    ...setPage(said, { fit, head: { font: 'Anton', caps: true, tall: 1.08, color: ink, least: small * 1.3 }, small: text, title: { x: room.x, y: room.y, w: room.w, h: tall ? room.h : y - teeth * 2 - room.y - m * 0.6, color: ink },
      ...(!tall && { info: { x: room.x, w: room.w, y: y + foot - (foot - info.h) / 2 + step * 0.16 } }), most: Math.min(W, H) * 0.4, gap: small }),
  ]
}

/** One tile of cut paper, s wide: a quarter, a half, a ring, a dot or a leaf. */
const TILES = [
  (s, a, b) => path(`M0 0A${s} ${s} 0 0 1 ${s} ${s}H0Z`, a) + circle(s * 0.24, s * 0.76, s * 0.12, b), (s, a, b) => path(`M0 ${s / 2}A${s / 2} ${s / 2} 0 0 1 ${s} ${s / 2}Z`, a) + path(`M0 ${s}A${s / 2} ${s / 2} 0 0 1 ${s} ${s}Z`, b),
  (s, a, b) => circle(s / 2, s / 2, s * 0.42, a) + circle(s / 2, s / 2, s * 0.2, b), (s, a, b) => path(`M${s} 0A${s} ${s} 0 0 0 0 ${s}A${s} ${s} 0 0 0 ${s} 0Z`, a) + circle(s * 0.8, s * 0.8, s * 0.11, b),
  (s, a) => path(`M0 0H${s}L0 ${s}Z`, a), (s, a, b) => path(`M0 0A${s} ${s} 0 0 0 ${s} ${s}V0Z`, a) + circle(s * 0.76, s * 0.24, s * 0.12, b),
]
const PATTERN = [0, 2, 5, 1, 3, 4, 2, 0, 1, 5, 3, 2, 4, 0, 5, 1, 2, 3, 0, 4, 1, 5, 2, 0]
/** Cut paper: shapes in a row or two, and the words under them. */
function paperShapes(shape, said, occasion, fit) {
  const [ground, ink, ...paint] = colorsOf('shapes', said, occasion), names = ['one', 'two', 'three', 'four', 'five'], palette = Object.fromEntries(names.map((name, i) => [name, paint[i]])), { fill } = brushes(palette)
  const { width: W, height: H } = shape, m = marginOf(shape), room = roomOf(shape), { small, middle } = scaleOf(shape, fit), side = W > H
  const heavy = said.dishes || (said.about ?? '').length > 70
  const across = side ? (/back/.test(shape.id) ? 1 : 2) : 5, s = side ? H / (CARDS.has(shape.id) ? 3 : 4) : W / across, down = side ? Math.round(H / s) : shape.id === 'story' ? (heavy ? 2 : 3) : heavy ? 1 : 2
  const x0 = side ? W - across * s : 0
  let marks = ''
  for (let i = 0; i < across * down; i += 1) {
    const [x, y] = [x0 + (i % across) * s, Math.floor(i / across) * s], k = PATTERN[i % PATTERN.length], a = names[(i * 2 + Math.floor(i / across)) % 5], b = names[(i * 2 + 3 + Math.floor(i / across)) % 5]
    marks += group(rect(0, 0, s + 0.5, s + 0.5, fill(names[(i + 1 + Math.floor(i / across) * 2) % 5], 0.16)) + TILES[k](s, fill(a), fill(a === b ? names[(names.indexOf(b) + 1) % 5] : b)), `translate(${r1(x)} ${r1(y)})`)
  }
  const top = side ? room.y : Math.max(room.y, down * s + m * 0.75), text = { font: 'Inter', size: CARDS.has(shape.id) ? small : middle * 0.8, weight: 500, strong: 800, tall: 1.3, color: ink }
  return [
    page(shape, ground), drawing('shapes', { x: x0, y: 0, w: across * s, h: Math.min(H, down * s), marks, palette, says: 'Shapes cut from colored paper' }),
    ...setPage(said, { fit, head: { font: 'Space Grotesk', weight: 700, spacing: -0.035, tall: 1.02, color: ink, least: CARDS.has(shape.id) ? small : small * 1.25 }, small: text, title: { x: room.x, y: top, w: side ? x0 - room.x - m * 0.6 : room.w, h: room.y + room.h - top, color: ink, accent: paint[0] === '#e5533d' ? '#b93a26' : paint[0] }, most: Math.min(W, H) * (side ? 0.2 : 0.26), gap: small }),
  ]
}

/** A sprig: a bent stem with pairs of leaves, `long` from its foot at (0, 0) up. */
function sprig(long, leaf, pairs, line, fills) {
  const stem = Array.from({ length: 7 }, (_, i) => [Math.sin(i * 0.62) * long * 0.07, (-i / 6) * long])
  const at = along(stem, 60), blade = (l) => path(`M0 0C${r1(l * 0.28)} ${r1(-l * 0.34)} ${r1(l * 0.76)} ${r1(-l * 0.3)} ${r1(l)} 0C${r1(l * 0.7)} ${r1(l * 0.16)} ${r1(l * 0.28)} ${r1(l * 0.2)} 0 0Z`, fills[0])
  let marks = path(smooth(stem), line)
  for (let i = 0; i < pairs; i += 1) {
    const [x, y] = at[Math.round(8 + (i / pairs) * 48)], l = leaf * (1 - (i / pairs) * 0.55)
    marks += group(blade(l), `translate(${r1(x)} ${r1(y)}) rotate(-34)`) + group(blade(l * 0.94), `translate(${r1(x)} ${r1(y + leaf * 0.16)}) rotate(-146) scale(1 -1)`)
  }
  const [x, y] = stem.at(-1)
  return marks + group(blade(leaf * 0.5), `translate(${r1(x)} ${r1(y)}) rotate(-86)`) + (fills[1] ? at.filter((_, i) => i === 22 || i === 38 || i === 52).map(([bx, by], i) => circle(bx + (i % 2 ? 1 : -1) * leaf * 0.34, by - leaf * 0.44, leaf * 0.1, fills[1])).join('') : '')
}
/** Quiet: a frame of two fine lines, two sprigs that meet, and the words between, in the middle. */
function quietFrame(shape, said, occasion, fit) {
  const [paper, ink, gold, leaf] = colorsOf('frame', said, occasion), palette = { gold, leaf }, { fill, line } = brushes(palette)
  const { width: W, height: H } = shape, room = roomOf(shape), { small, middle } = scaleOf(shape, fit), card = CARDS.has(shape.id), unit = Math.min(W, H), edge = r1(Math.max(shape.margin * 0.7, unit * 0.035)), inner = edge + unit * 0.018
  const long = card ? 0 : unit * (said.dishes ? 0.13 : W > H ? 0.15 : 0.19), text = { font: 'Lora', size: card ? small : middle * 0.78, weight: 400, strong: 700, tall: 1.34, color: ink }
  const top = Math.max(room.y, inner + unit * 0.06), in_ = card ? unit * 0.16 : unit * 0.11
  const marks = rect(edge, edge, W - 2 * edge, H - 2 * edge, line('gold', Math.max(1.4, unit * 0.0036))) + rect(inner, inner, W - 2 * inner, H - 2 * inner, line('gold', Math.max(0.7, unit * 0.0015)))
  const pair = [-1, 1].map((way) => group(sprig(long, long * 0.3, 5, line('leaf', Math.max(1.2, unit * 0.004)), [fill('leaf')]), `translate(${r1(W / 2 + way * unit * 0.012)} ${r1(top + long * 0.62)}) rotate(${way * 68})`)).join('')
  return [
    page(shape, paper), drawing('frame', { x: 0, y: 0, w: W, h: H, marks, palette, says: 'A frame of two fine lines' }),
    ...(long ? [drawing('sprigs', { x: W / 2 - long * 1.2, y: top - unit * 0.01, w: long * 2.4, h: long * 0.9, marks: pair, palette, says: 'Two green sprigs, their stems crossed' })] : []),
    ...setPage(said, { fit, center: true, head: { font: 'Fraunces', weight: 600, tall: 1.08, color: ink, least: CARDS.has(shape.id) ? small : small * 1.25 }, small: text, most: unit * (card ? 0.17 : 0.18), gap: small,
      title: { x: in_, y: top + long * 0.95, w: W - 2 * in_, h: room.y + room.h - top - long * 0.95 - (shape.id === 'story' ? 0 : unit * 0.035), color: ink, accent: gold === '#8a6d3b' ? '#7a5e2e' : gold === '#7b7f78' ? '#5d625c' : '#855812', hang: 0.42 } }),
  ]
}

/** Evening: a low sun or a full moon over still hills, light words above. */
function evening(shape, said, occasion, fit) {
  const [sky, dusk, moon, near, far, ink] = colorsOf('evening', said, occasion), palette = { moon, near, far }, { fill } = brushes(palette)
  const { width: W, height: H } = shape, m = marginOf(shape), room = roomOf(shape), { small, middle } = scaleOf(shape, fit), unit = Math.min(W, H), high = H * (W > H ? 0.3 : 0.26)
  const y = H - high, hill = (lift, seed) => `${smooth(Array.from({ length: 8 }, (_, i) => [(i / 7) * (W + 80) - 40, y + lift + Math.sin(i * 1.7 + seed) * high * 0.13]))}V${H + 10}H-40Z`
  const r = unit * 0.13, mx = W * 0.76, my = y + high * 0.02
  const marks = circle(mx, my, r * 1.5, fill('moon', 0.14)) + circle(mx, my, r, fill('moon')) + path(hill(high * 0.16, 0.4), fill('far')) + path(hill(high * 0.44, 2.6), fill('near')) + Array.from({ length: 5 }, (_, i) => oval(mx + (i % 2 ? 1 : -1) * r * 0.14 * i, y + high * (0.66 + i * 0.06), r * (0.62 - i * 0.09), Math.max(1.2, high * 0.008), fill('moon', 0.5 - i * 0.07))).join('')
  const text = { font: 'Lora', size: middle * 0.8, weight: 400, strong: 700, tall: 1.34, color: ink }, bottom = shape.id === 'story' ? room.y + room.h : my - r * 1.7
  return [
    page(shape, sky, { gradient: { type: 'linear', angle: 90, stops: [{ offset: 0, color: sky }, { offset: 1, color: dusk }] } }),
    drawing('hills', { x: 0, y: my - r * 1.6, w: W, h: H - my + r * 1.6, marks, palette, says: 'A pale moon over dark hills' }),
    ...setPage(said, { fit, head: { font: 'Fraunces', weight: 600, tall: 1.08, color: ink, least: CARDS.has(shape.id) ? small : small * 1.25 }, small: text, most: unit * 0.2, gap: small * 1.2, title: { x: room.x, y: room.y, w: room.w, h: bottom - room.y - (shape.id === 'story' ? m : 0), color: ink } }),
  ]
}

/** One tall stem beside the words, with a few berries. */
function oneStem(shape, said, occasion, fit) {
  const [paper, ink, green, berry, pale] = colorsOf('stem', said, occasion), palette = { green, berry, pale }, { fill, line } = brushes(palette)
  const { width: W, height: H } = shape, m = marginOf(shape), room = roomOf(shape), { small, middle } = scaleOf(shape, fit), unit = Math.min(W, H), side = r1(W * (W > H ? 0.2 : 0.27))
  const foot = H + unit * 0.02, long = H * 0.84, marks = path(taper([[side * 0.2, H + 10], [side * 0.34, H * 0.62], [side * 0.24, H * 0.3]], [unit * 0.02, unit * 0.012, unit * 0.003]), fill('pale')) + group(sprig(long, side * 0.5, 8, line('green', Math.max(2, unit * 0.008)), [fill('green'), fill('berry')]), `translate(${r1(side * 0.44)} ${r1(foot)})`)
  const text = { font: 'Lora', size: middle * 0.8, weight: 400, strong: 700, tall: 1.34, color: ink }
  return [
    page(shape, paper), drawing('stem', { x: 0, y: H * 0.08, w: side * 1.2, h: H * 0.92, marks, palette, says: 'A tall green stem with leaves and berries' }),
    ...setPage(said, { fit, head: { font: 'Fraunces', weight: 600, tall: 1.06, color: ink, least: CARDS.has(shape.id) ? small : small * 1.25 }, small: text, most: unit * 0.17, gap: small * 1.2, title: { x: side + m * 0.5, y: room.y, w: W - side - m * 1.5, h: room.h, color: ink, accent: green === '#3f7358' ? '#2f5c45' : '#4e6a5e', hang: 0.12 } }),
  ]
}

const LOOKS = Object.freeze({ 'big-words': ['Big words', bigWords], 'paper-shapes': ['Paper shapes', paperShapes], 'quiet-frame': ['Quiet', quietFrame], evening: ['Evening', evening], 'one-stem': ['One stem', oneStem] })
export const LOOK_NAMES = Object.freeze(Object.keys(LOOKS))
const PAGES = Object.freeze({ invitation: 'invitation', flyer: 'flyer', poster: 'poster', menu: 'menu', card: 'card', 'business-card': 'business', post: 'social', story: 'social' })
/** The looks a kind may have. */
export const looksOf = (kind) => (!PAGES[kind] ? [] : ['menu', 'business-card'].includes(kind) ? ['big-words', 'paper-shapes', 'quiet-frame'] : LOOK_NAMES)
/** The looks for what is being made, best first: a memorial has the quiet ones only. */
export function looksFor(kind, occasion, said) {
  if (!PAGES[kind]) return []
  if (kind === 'menu') return ['quiet-frame', 'big-words', 'paper-shapes']
  if (kind === 'business-card') return ['paper-shapes', 'big-words', 'quiet-frame']
  if (occasion === 'memorial') return ['one-stem', 'evening', 'quiet-frame']
  if (kind === 'card') return ['paper-shapes', 'quiet-frame', 'one-stem']
  if (kind === 'invitation') return ['wedding', 'shower', 'dinner'].includes(occasion) ? ['quiet-frame', 'one-stem', 'evening'] : seasonOf(said ?? {}) === 'plain' ? ['paper-shapes', 'quiet-frame', 'big-words'] : ['paper-shapes', 'big-words', 'evening']
  return kind === 'post' || kind === 'story' ? ['big-words', 'paper-shapes', 'evening'] : ['big-words', 'paper-shapes', 'quiet-frame']
}

/** What such a page is made of, by kind: `is` says it to a person. */
const PARTS = Object.freeze({
  event: [part('title', 'what it is', { needed: true }), part('what', 'what kind of thing it is'), part('about', 'more about it'), part('day', 'the day'), part('time', 'what time it starts'), part('place', 'where it is'), part('reply', 'who to reply to')],
  menu: [part('title', 'the name of the place', { needed: true }), part('dishes', 'the dishes, each with a price', { needed: true }), part('about', 'more about it'), part('hours', 'when it is open'), part('place', 'where it is')],
  card: [part('title', 'what the front says', { needed: true }), part('about', 'what the inside says'), part('from', 'who it is from')],
  'business-card': [part('name', 'the name', { needed: true }), part('work', 'what they do'), part('phone', 'the phone number'), part('place', 'where they work')],
  post: [part('title', 'what it says', { needed: true }), part('about', 'more about it')],
})
const partsOf = (kind) => PARTS[kind === 'story' ? 'post' : kind] ?? PARTS.event

/** What each page of a card or a business card says; every other page says it all. */
function onShape(kind, id, said) {
  if (kind === 'business-card') return /front/.test(id) ? { title: said.name ?? said.title, about: said.work ? said.work.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()) : null } : { title: said.name ?? said.title, place: said.place, reply: said.phone }
  if (kind !== 'card') return said
  if (id === 'front') return { title: said.title }
  if (id === 'right') return { title: said.about, ...(said.from && { reply: said.sign ?? said.from }) }
  return {}
}
/** A page of a card with nothing to say keeps its paper and, on the back, nothing at all. */
const bare = (notes) => [notes[0]]
/**
 * A page with its words on it whole: as large as the look sets them; smaller where they need it, down to what can still be read on
 * paper; and when even that is not enough, without the last lines of what else they said. → { notes, short }: short, whether lines are missing
 */
function fitted(look, shape, said, occasion) {
  const lines = String(said.about ?? '').split(/(?<=[.!?])\s+(?=\S)/u).filter(Boolean), least = scaleOf(shape).small * (shape.id === 'story' || shape.id === 'post' ? 0.8 : 0.9)
  let last = null
  for (let much = lines.length; much >= 0; much -= much > 8 ? 3 : 1) {
    const about = lines.slice(0, much).join(' ') || null
    for (const by of much === lines.length ? [1, 0.88, 0.76, 0.66] : [0.66]) {
      const fit = { by, least, over: false }, notes = look(shape, { ...said, about }, occasion, fit)
      last = { notes, short: much < lines.length }
      if (!fit.over) return last
    }
  }
  // (a card with a dozen lines of address: how to reach them stays, the last of the others go)
  for (const place = String(said.place ?? '').split('\n'); place.length > 1;) {
    const go = place.findLastIndex((line, i) => i > 0 && !/@|\d{3}|\.\p{L}{2}/u.test(line))
    place.splice(go < 0 ? place.length - 1 : go, 1)
    const fit = { by: 0.66, least, over: false }, notes = look(shape, { ...said, about: null, place: place.join('\n') }, occasion, fit)
    last = { notes, short: true }
    if (!fit.over) return last
  }
  return last
}

/** A look as a design a pick opens (starters.mjs wordStarter): `draw` makes it in the words given. */
export function yourWords(name) {
  const [title, look] = LOOKS[name]
  const draw = (kind, said, occasion = null) => {
    const kindOf = PAGES[kind], pages = KINDS[kindOf].pages.map((id) => {
      const shape = SHAPES[id], says = onShape(kind, id, said), { notes, short } = fitted(look, shape, says, occasion)
      return { shape, ...(short && { short }), notes: Object.values(says).some((words_) => String(words_ ?? '').trim()) || kind !== 'card' ? notes : bare(notes) }
    })
    return { slug: `words-${name}`, title, kind: kindOf, parts: partsOf(kind), pages }
  }
  // what it shows before anything is said: the list's own example (list.mjs `hint`)
  const example = (kind) => { const { parts, occasion } = saidOf(makeOf(kind).hint, new Date(2026, 11, 1), kind); return draw(kind, parts, occasion) }
  return Object.freeze({ slug: `words-${name}`, title, plain: true, draw, example, partsOf })
}
