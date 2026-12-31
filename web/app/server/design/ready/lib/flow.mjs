// A template's page as a tree of blocks, each with a tight, a right and a loose measure, solved by one number so that
// the page is always exactly full. Text is measured with the served fonts, set by its letters (capital height to last
// baseline), and comes out as plain page notes. Pure but for the font files. (From leap-inside's prototype; Frame is new.)
import { noteFont } from '../../../common/note-fonts.mjs'
import { pathPoints } from '../../drawing.mjs'
import { inkOf as inkOfLine, reachOf, tallFor } from './letters.mjs'

export const at = (v, t) => (Array.isArray(v) ? (t < 0.5 ? v[0] + (v[1] - v[0]) * t * 2 : v[1] + (v[2] - v[1]) * (t - 0.5) * 2) : v)
const r = (n) => Math.round(n * 10) / 10
const half = (n) => Math.round(n * 4) / 4

const fontOf = (f) => noteFont({ family: f.family, weight: f.weight, italic: Boolean(f.italic) })
const caps = new Map()
const capOf = (f) => { const k = `${f.family}/${f.weight}/${Boolean(f.italic)}`; if (!caps.has(k)) caps.set(k, -Math.min(...pathPoints(fontOf(f).draw('HE', 0, 0, 100, 0).d).map(([, y]) => y / 100))); return caps.get(k) }
const shown = (f, text) => (f.caps ? text.toUpperCase() : text)
const widths = new Map()
export const wide = (f, line) => {
  const k = `${f.family}/${f.weight}/${f.italic}/${f.caps}/${f.spacing}|${line}`
  if (widths.size > 20_000) widths.clear() // (words of many people pass here: neither this nor the lines below may grow for ever)
  if (!widths.has(k)) { const font = fontOf(f), words = shown(f, line).split(' ').filter(Boolean); widths.set(k, words.reduce((s, w) => s + font.width(w, Boolean(f.spacing)), 0) + Math.max(0, words.length - 1) * font.space + [...words.join(' ')].length * (f.spacing || 0)) }
  return widths.get(k)
}
const wraps = new Map()
/** Greedy lines, as the canvas breaks them. */
function wrap(f, text, em) {
  const k = `${f.family}/${f.weight}/${f.italic}/${f.caps}/${f.spacing}/${Math.round(em * 100)}|${text}`
  if (wraps.has(k)) return wraps.get(k)
  const out = []
  for (const para of String(text).split('\n')) { let line = ''; for (const word of para.split(/\s+/).filter(Boolean)) { const next = line ? `${line} ${word}` : word; if (line && wide(f, next) > em) { out.push(line); line = word } else line = next } out.push(line) }
  if (wraps.size > 6000) wraps.clear()
  wraps.set(k, out)
  return out
}
// "No. 3", "Op. 27", "Room 4", "Act II": the number stands on the line of its word
const COUNTED = /^(?:no|nos|nr|n[ºo°]|n\.[ºo°]|núm|op|opus|vol|bwv|kv?|act|acte|acto|ato|akt|part|parte|partie|teil|room|sala|salle|raum|hall|aula|lot|gate)\.?$/iu, NUMBER = /^(?:\d|[IVX]+(?:$|[.,;:)]))/
const counts = (one, next) => COUNTED.test(one) && NUMBER.test(next ?? '')
const parted = (lines) => lines.some((line, i) => i < lines.length - 1 && counts(line.split(' ').at(-1), lines[i + 1].split(' ')[0]))
/** The same lines, or the lines broken anew with a counted thing kept whole, when one of them parts it. */
function whole(f, text, em, lines) {
  // (such a thing in it: its lines are given to the canvas as they are, which has a hair more room and would break them its own way)
  const all = String(text).split(/\s+/)
  if (lines.length < 2 || !all.some((word, i) => counts(word, all[i + 1]))) return lines
  if (!parted(lines)) return [...lines]
  const words = String(text).split('\n').map((para) => para.split(/\s+/).filter(Boolean).reduce((all, word) => { const last = all.at(-1); if (last !== undefined && counts(last.split(' ').at(-1), word) && wide(f, `${last} ${word}`) <= em) all[all.length - 1] = `${last} ${word}`; else all.push(word); return all }, [])), out = []
  for (const para of words) { let line = ''; for (const word of para) { const next = line ? `${line} ${word}` : word; if (line && wide(f, next) > em) { out.push(line); line = word } else line = next } out.push(line) }
  return out
}
/** The fewest lines that fit, as even as they can be (no last word alone), and not broken inside "10 am". */
function balanced(f, text, em) {
  const n = wrap(f, text, em).length, words = text.trim().split(/\s+/)
  if (n === 1 || text.includes('\n')) return wrap(f, text, em)
  const even = broken(f, words, em, n)?.out ?? wrap(f, text, em), more = parted(even) ? broken(f, words, em, n + 1)?.out : null
  // (a line more, rather than "No." on one and "3" on the next)
  return more && !parted(more) ? more : even
}
const LINKS = /^(?:and|&|\+|und|y|e|et)$/i, NAMED = /^\p{Lu}/u
/** Where the "and" of a couple stands ("Maya Quigley and Theo Hill"), or -1: their names are parted there and nowhere else. */
const coupled = (words) => { const at = words.findIndex((one) => LINKS.test(one)); return at > 0 && at < words.length - 1 && words.length < 10 && words.filter((one) => LINKS.test(one)).length === 1 && words.every((one, i) => i === at || NAMED.test(one)) ? at : -1 }
/** words over n lines → { cost, out }, or null when they do not go. A line that ends on "the", or between a month and its day, costs. */
const breaks = new Map()
// (a heading, not a text of hundreds of words: that would try every way to break it, and is set as the canvas breaks it)
const EVEN_MOST = 80
function broken(f, words, em, n) {
  if (words.length > EVEN_MOST) return null
  const k = `${f.family}/${f.weight}/${f.italic}/${f.caps}/${f.spacing}/${em}/${n}|${words.join(' ')}`
  if (!breaks.has(k)) { if (breaks.size > 6000) breaks.clear(); breaks.set(k, breaking(f, words, em, n)) }
  return breaks.get(k)
}
function breaking(f, words, em, n) {
  const N = words.length, memo = new Map(), pair = coupled(words)
  const best = (from, lines) => {
    if (lines === 0) return from === N ? { cost: 0, torn: 0, out: [] } : null
    const k = `${from}/${lines}`
    if (memo.has(k)) return memo.get(k)
    let found = null
    for (let to = from + 1; to <= N; to++) {
      const line = words.slice(from, to).join(' '), w = wide(f, line)
      if (w > em) break
      const rest = best(to, lines - 1)
      if (!rest) continue
      // ("Maya and" over "Theo": the two names of a couple are parted before the "and", never after it)
      const alone = pair > 0 && from === pair && to === pair + 1
      const torn = to < N && pair > 0 && !alone ? (to === pair ? 0 : to === pair + 1 ? 0.45 : 0.16) : to < N && !alone && LINKS.test(words[to - 1]) ? 0.45 : to < N && counts(words[to - 1], words[to]) ? 0.6 : to < N && !alone && (/^\d[\d:.]*$/.test(words[to - 1]) || /^(a|an|the|of|to|in|on|at|for|and|or|der|die|das|und|im|am|vom|von|zum|zur|mit|de|del|la|el|los|las|y|en|con|do|da|dos|das|e|o|em|com|du|des|le|les|et|au|à|&|\+|(?:mrs?|ms|dr|st|sra?|srta|fr|mme|prof|rev)\.|thank)$/i.test(words[to - 1]) || (/^\d/.test(words[to]) && !/[,.;:·|/]$/.test(words[to - 1]))) ? 0.2 : 0
      // ("Day" by itself under three full lines)
      const last = to === N && from === N - 1 && N > 3 && n > 2 && words[from].length < 5 ? (n > 3 && N < 7 ? 0.45 : 0.2) : 0
      const cost = last + (alone ? 0.12 : ((em - w) / em) ** 2) + torn + rest.cost
      if (!found || cost < found.cost) found = { cost, torn: torn + (last > 0.2 ? last : 0) + rest.torn, out: [line, ...rest.out] }
    }
    memo.set(k, found)
    return found
  }
  return best(0, n)
}

/** Words. role: a type role of the theme { family, weight, size: [tight, right, loose], tall, lines? }. sample: ours to be replaced. */
export function T(id, text, role, o = {}) {
  // (a page is tried at many sizes, and its height, what hangs under it and the notes themselves ask for the same lines each time)
  const lately = new Map(); let types = null
  const set = (w, c) => {
    if (types !== c.type) { types = c.type; lately.clear() }
    const key = `${w}|${c.t}|${c.u}|${c.floor}`; if (lately.has(key)) return lately.get(key)
    if (lately.size > 40) lately.clear()
    const made = lines(w, c); lately.set(key, made); return made
  }
  const lines = (w, c) => {
    const f = o.lines ? { ...c.type[role], lines: o.lines } : c.type[role], em = (size) => (w - 0.5) / size
    let size = Math.min(500, half(Math.max(at(f.size, c.t) * c.u, c.floor ? f.least ?? 0 : 0))) // (the canvas sets nothing larger: a word over a whole wall poster)
    if (c.prices && /_price$/.test(id)) size = Math.min(size, c.prices)
    const longest = Math.max(...String(text).split(/\s+/).map((word) => wide(f, word)))
    if (longest * size > w - 0.5) size = Math.floor(((w - 1) / longest) * 4) / 4
    if (f.lines) { const least = f.size[0] * c.u * (f.give ?? 0.55); while (size > least && wrap(f, text, em(size)).length > f.lines) size -= Math.max(0.25, half(size * 0.03)) }
    // a line less, when an eighth smaller is all it takes
    if (f.balance && o.balance !== false) { // and a better break for a little less size
      const words = String(text).trim().split(/\s+/), n = wrap(f, text, em(size)).length
      if (n > 1 && !f.keep && !String(text).includes('\n')) { const few = words.length < 7; let best = null; const low = Math.max(c.floor ? f.least ?? 0 : 0, c.page?.unit === 'px' ? 24 : 0, Math.min(size, f.size[0] * c.u)) // (never under what can be read, nor under the least of its own sizes)
        for (const k of [1, 0.97, 0.94, 0.91, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58]) if (k === 1 || size * k >= low) if (k > 0.87 || ((best?.torn ?? 1) > 0 && few && size * k >= Math.max(f.least ?? 0, 30 * c.u))) for (const m of k > 0.87 || n < 4 ? [n, n - 1] : [n, n - 1, n - 2]) { const s = half(size * k), one = broken(f, words, em(s), m); if (one && (!best || one.cost + (few ? one.torn * 0.5 : 0) + (1 - k) * 1.2 + (m - n) * 0.1 < best.cost)) best = { cost: one.cost + (few ? one.torn * 0.5 : 0) + (1 - k) * 1.2 + (m - n) * 0.1, s, torn: one.torn } } if (best) size = best.s }
    }
    const lines = f.balance ? balanced(f, text, em(size)) : wrap(f, text, em(size))
    // no last word alone: the lines a little shorter, as many of them
    let narrow = 1
    if (!f.balance && lines.length > 1 && !lines.at(-1).includes(' ')) for (const k of [0.98, 0.96, 0.94, 0.92, 0.9]) { const next = wrap(f, text, em(size) * k); if (next.length === lines.length && next.at(-1).includes(' ')) { narrow = k; break } }
      // (a "y" over an "h", an "Ř" under another line of capitals: as much more room between the lines as their letters need)
      const plain = narrow < 1 ? wrap(f, text, em(size) * narrow) : lines, own = f.balance ? plain : whole(f, text, em(size) * narrow, plain), W = own.length > 1 ? own.map((line) => wide(f, line)) : [], most = Math.max(0, ...W), tall = own.length > 1 ? tallFor(f, own, W.map((v) => (o.align === 'right' ? most - v : o.align === 'center' ? (most - v) / 2 : 0))) : f.tall, high = tall > f.tall ? { ...f, tall } : f
    return { f: high, size, lines: own, narrow, set: own !== plain, h: (own.length - 1) * high.tall * size + capOf(f) * size }
  }
  return {
    kind: 'words', id,
    h: (w, c) => set(w, c).h,
    // (a large "g" hangs far under its line, an "É" stands over its own: what follows stands clear of the one, what stands above of the other)
    dip(w, c) { const { f, size, lines } = set(w, c); return reachOf(f, lines.at(-1))[1] * size },
    rise(w, c) { const { f, size, lines } = set(w, c); return Math.max(0, -reachOf(f, lines[0])[0] - capOf(f)) * size },
    put(x, y, w, h, c, out) {
      const { f, size, lines, narrow, set: broke } = set(w, c), font = fontOf(f), n = lines.length, align = o.align ?? 'left'
      const down = 5 + (f.tall * size) / 2 + ((font.ascent - font.descent) / 2) * size - capOf(f) * size
      const width = (narrow < 1 ? (w - 0.5) * narrow + 0.5 : w) + 14, height = n * f.tall * size + 15
      out.push({ id, part: o.part ?? id, words: true, sample: o.sample, text: (f.balance || broke) && n > 1 ? lines.join('\n') : text, squeezed: Boolean(c.floor && f.least && size < f.least - 0.3), ink: inkOf(lines.map((l) => wide(f, l) * size), align, x, y, w, h0(n, f, size)), letters: lettersOf(f, lines, size, align, x, y, w), rows: rowsOf(f, lines, size, align, x, y, w), size,
        x: r(align === 'left' ? x - 5 : align === 'right' ? x + w + 5 - width : x + w / 2 - width / 2), y: r(y - down), w: r(width), h: Math.ceil(height * 10) / 10,
        style: { foregroundColor: c.color[o.color ?? 'ink'] ?? o.color, fontFamily: f.family, fontWeight: f.weight, fontSize: size, lineHeight: f.tall, textXAlign: { left: 'left', right: 'right', center: 'middle' }[align], textYAlign: 'top', ...(f.italic && { fontStyle: 'italic' }), ...(f.caps && { textTransform: 'uppercase' }), ...(f.spacing && { letterSpacing: f.spacing }) } })
    },
  }
}
/** How wide some words are on one line in a role, at the page's looseness. */
export const wideOf = (text, role, c) => { const f = c.type[role]; return wide(f, String(text)) * Math.max(at(f.size, c.t) * c.u, c.floor ? f.least ?? 0 : 0) }
/** Where the letters are: the lines stand left, right or in the middle of their column. */
const from = (align, x, w, own) => (align === 'right' ? x + w - own : align === 'center' ? x + (w - own) / 2 : x)
const inkOf = (own, align, x, y, w, h) => { const left = Math.min(...own.map((o) => from(align, x, w, o))); return { x: left, y, w: Math.max(...own.map((o) => from(align, x, w, o) + o)) - left, h } }
/** Every letter's own box, for what is seen behind it. */
const lettersOf = (f, lines, size, align, x, y, w) => lines.flatMap((line, i) => { const total = wide(f, line) * size, left = from(align, x, w, total), chars = [...line], own = chars.map((ch) => (ch.trim() ? wide(f, ch) : 0.25)), k = total / Math.max(0.01, own.reduce((a, b) => a + b, 0)); let at = left; return chars.flatMap((ch, n) => { const box = { x: at, y: y + i * f.tall * size, w: own[n] * k, h: capOf(f) * size }; at += box.w; return ch.trim() ? [box] : [] }) })
/** Every line as it is set: its words, where its baseline begins, its size and face. For check.mjs: do its letters touch another's? */
const rowsOf = (f, lines, size, align, x, y, w) => lines.map((line, i) => ({ get ink() { return inkOfLine(f, line) }, x: from(align, x, w, wide(f, line) * size), y: y + capOf(f) * size + i * f.tall * size, size }))
const h0 = (n, f, size) => (n - 1) * f.tall * size + capOf(f) * size

/** A block in a block in a block asks for the same height over and over while a page is tried at many sizes: asked once, answered once. */
const once = (fn) => {
  const known = new Map(); let types = null
  return (w, c) => {
    if (types !== c.type) { types = c.type; known.clear() }
    const key = `${w}|${c.t}|${c.g}|${c.u}|${c.floor}`; let made = known.get(key)
    if (made === undefined) { if (known.size > 60) known.clear(); known.set(key, made = fn(w, c)) }
    return made
  }
}
/** The least room between two blocks: what hangs under the one, what stands up over the other, and a little air. */
const clear = (one, next, w, c) => { const dip = one.dip?.(w, c) ?? 0, rise = next?.rise?.(w, c) ?? 0; return dip || rise ? dip + rise + 2.4 * c.u : 0 }
/** Blocks under each other. gap, pad: measures. fill: a color of the theme behind it. */
export function Stack(children, o = {}) {
  const kids = children.filter(Boolean), pad = (c) => { const p = o.pad ?? 0, all = Array.isArray(p) && p.length === 2 ? p : [p, p]; return all.map((v) => (v === 'M' ? c.margin : at(v, c.g) * c.u)) } // [top/bottom, sides]
  const gapOf = (i, c, w) => Math.max(at(kids[i].after ?? o.gap ?? 0, c.g) * c.u, clear(kids[i], kids[i + 1], w, c))
  const h = once((w, c) => { const [py, px] = pad(c); return kids.reduce((s, k, i) => s + k.h(w - 2 * px, c) + (i < kids.length - 1 ? gapOf(i, c, w - 2 * px) : 0), 0) + 2 * py })
  return {
    h, grows: true,
    // (what hangs under its last line hangs under it too, unless it has room of its own at its foot)
    dip: once((w, c) => { const [py, px] = pad(c); return Math.max(0, (kids.at(-1)?.dip?.(w - 2 * px, c) ?? 0) - py) }), rise: once((w, c) => { const [py, px] = pad(c); return Math.max(0, (kids[0]?.rise?.(w - 2 * px, c) ?? 0) - py) }),
    put(x, y, w, tall, c0, out) {
      let c = c0
      // a block taller than it needs: its own gaps and pictures take the room, its type keeps the page's size
      if (o.fills && h(w, c) < tall - 0.5) {
        // (much more room than its words need: a box of its own size, not an empty field)
        tall = Math.min(tall, h(w, { ...c, g: 1.6 }) * 1.15)
        let [a, b] = [c0.g, 1.6]; for (let i = 0; i < 20; i++) { const g = (a + b) / 2; if (h(w, { ...c0, g }) > tall) b = g; else a = g } c = { ...c0, g: a } }
      const [py, px] = pad(c)
      if (o.fill) out.push({ id: o.id, part: o.part ?? 'Box', x: r(x), y: r(y), w: r(w), h: r(tall), style: { backgroundColor: c.color[o.fill] ?? o.fill }, shape: o.shape })
      let top = y + py
      const need = h(w, c), extra = o.middle ? (tall - need) / 2 : 0
      top += extra
      kids.forEach((k, i) => { const kh = k.h(w - 2 * px, c); k.put(x + px, top, w - 2 * px, kh, c, out); top += kh + (i < kids.length - 1 ? gapOf(i, c, w - 2 * px) : 0) })
    },
  }
}
/** Blocks side by side. cols: shares. rules: a thin line between them. */
export function Row(children, o = {}) {
  const kids = children.filter(Boolean), cols = o.cols?.length === children.length ? o.cols.filter((_, i) => children[i]) : (o.cols ?? kids.map(() => 1)).slice(0, kids.length), sum = cols.reduce((a, b) => a + b, 0)
  const ws = (w, c) => { const gap = (o.gap ?? 0) * c.u, room = w - gap * (kids.length - 1); return cols.map((s) => (room * s) / sum) }
  // (a row of nothing is no height: -Infinity would send everything under it off the page)
  const h = once((w, c) => Math.max(0, ...kids.map((k, i) => k.h(ws(w, c)[i], c))))
  // (only the tallest column reaches its foot; the others end over it)
  const under = once((w, c) => { const own = ws(w, c), hs = kids.map((k, i) => k.h(own[i], c)), most = Math.max(...hs); return Math.max(0, ...kids.map((k, i) => (k.dip?.(own[i], c) ?? 0) - (most - hs[i]))) })
  return { h, dip: under, rise: once((w, c) => Math.max(0, ...kids.map((k, i) => k.rise?.(ws(w, c)[i], c) ?? 0))), put(x, y, w, tall, c, out) {
    let left = x
    const gap = (o.gap ?? 0) * c.u
    ws(w, c).forEach((cw, i) => { if (i && o.rules) out.push({ id: `${o.rules}_line_${i}`, part: 'Line', x: r(left - gap / 2 - 0.5), y: r(y), w: 2, h: r(tall), style: { backgroundColor: c.color.line } }); kids[i].put(left, y, cw, tall, c, out); left += cw + gap })
  } }
}
/** A picture's place: height a share of its width or a measure. draw(x, y, w, h, c) → what stands in it. */
export const Pic = (h, draw) => ({ h: (w, c) => at(h, c.g) * c.u, put(x, y, w, tall, c, out) { out.push(...[draw(x, y, w, tall, c)].flat()) } })
export const Line = (id, color = 'line', thick = 2) => ({ h: () => thick, put: (x, y, w, h, c, out) => out.push({ id, part: 'Line', x: r(x), y: r(y), w: r(w), h: thick, style: { backgroundColor: c.color[color] } }) })
/** Wide: a block that goes past the margins to the page's edges. */
export const Bleed = (kid) => ({ h: (w, c) => kid.h(c.page.width, c), put: (x, y, w, h, c, out) => kid.put(0, y, c.page.width, h, c, out) })
export const after = (kid, gap) => kid && Object.assign(kid, { after: gap })

/**
 * A drawn page: boxes in shares of the page (0 to 100), each with one block that is set as large as its box allows.
 * boxes: [{ at: [x, y, w, h], kid, v: 'top' | 'middle' | 'bottom', most: 0..1, framed: what hangs under its last line and what stands over its first stay in it too }] in paint order. A box without a kid is left out.
 */
export function Frame(boxes) {
  const all = boxes.filter((b) => b && b.kid), H = (c) => c.page.height, W = (c) => c.page.width
  const one = (b, c) => {
    const w = (b.at[2] / 100) * W(c), h = (b.at[3] / 100) * H(c), tall = (t) => { const k = { ...c, t, g: t }; return b.kid.h(w, k) + (b.framed ? (b.kid.dip?.(w, k) ?? 0) + (b.kid.rise?.(w, k) ?? 0) : 0) }, most = b.most ?? 1
    if (tall(0) > h + 0.5) return { t: 0, over: tall(0) - h, w, h }
    if (tall(most) <= h) return { t: most, w, h }
    let [a, z] = [0, most]
    for (let i = 0; i < 18; i++) { const m = (a + z) / 2; if (tall(m) > h) z = m; else a = m }
    return { t: a, w, h }
  }
  return {
    frame: true, h: (w, c) => H(c),
    solve(c) { const got = all.map((b) => one(b, c)), words = got.filter((_, i) => !all[i].kid.picture); return { t: words.reduce((s, g) => s + g.t, 0) / Math.max(1, words.length), over: got.reduce((s, g) => s + (g.over ?? 0), 0) } },
    put(x, y, w, h, c, out) { for (const b of all) { const s = one(b, c), cc = { ...c, t: s.t, g: s.t }, need = b.kid.picture ? s.h : b.kid.h(s.w, cc), up = b.framed ? b.kid.rise?.(s.w, cc) ?? 0 : 0, slack = Math.max(0, s.h - need - up - (b.framed ? b.kid.dip?.(s.w, cc) ?? 0 : 0)); b.kid.put((b.at[0] / 100) * W(c), (b.at[1] / 100) * H(c) + up + (b.v === 'bottom' ? slack : b.v === 'middle' ? slack / 2 : 0), s.w, need, cc, out) } },
  }
}
/** A picture that takes the whole of its box in a Frame. */
export const Fill = (draw) => ({ picture: true, h: () => 0, put(x, y, w, h, c, out) { out.push(...[draw(x, y, w, h, c)].flat()) } })

/** One page: the looseness at which its tree is exactly as tall as the page. → { t, over } over: how much too tall at the tightest */
export function solve(tree, c0) {
  if (tree.frame) return tree.solve(c0)
  const H = c0.page.height, h = (t) => tree.h(c0.page.width, { ...c0, t, g: t }), top = c0.loosest ?? 1
  if (h(0) > H + 0.5) return { t: 0, over: h(0) - H }
  if (h(top) < H - 0.5) return { t: top, under: H - h(top) }
  let [a, b] = [0, top]
  for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (h(m) > H) b = m; else a = m }
  return { t: a }
}
const squeezed = (tree, c, t) => { if (!c.floor) return 0; const out = []; tree.put(0, 0, c.page.width, c.page.height, { ...c, t, g: t }, out); return out.filter((n) => n.squeezed).length }
/** The best of several arrangements: the first whose looseness is comfortable, else the one nearest to it. */
export function lay(arrangements, c0, keep = null) {
  let best = null
  // a page that is there keeps its arrangement as long as its new words fit in it at sizes people can read
  const mine = arrangements.find(({ name }) => name === keep), s0 = mine && solve(mine.tree, c0)
  if (s0 && !s0.over && !s0.under && !squeezed(mine.tree, c0, s0.t)) arrangements = [mine]
  for (const [n, tree] of arrangements.entries()) {
    const s = solve(tree.tree, c0), cost = s.over ? 10 + s.over / 100 : c0.letters && (!s.under || !s.t || tree.tree.h(c0.page.width, { ...c0, t: s.t, g: 1.6 }) >= c0.page.height) ? 1 - s.t + n * 0.01 + squeezed(tree.tree, c0, s.t) * 0.35 : s.under ? 5 + s.under / 100 : Math.abs(s.t - 0.5) + n * 0.08 + (s.t < 0.1 || s.t > 0.9 ? 0.3 : 0) + squeezed(tree.tree, c0, s.t) * 0.35
    if (!best || cost < best.cost) best = { ...s, cost, name: tree.name, tree: tree.tree }
  }
  // type sizes step by a quarter: what that leaves over goes to the gaps and the pictures
  let g = best.t
  const H = c0.page.height, h = (g) => best.tree.h(c0.page.width, { ...c0, t: best.t, g })
  if (!best.over && !best.tree.frame) { let [a, b] = [0, c0.most ?? 1.6]; for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (h(m) > H) b = m; else a = m } g = a }
  const out = []
  best.tree.put(0, 0, c0.page.width, H, { ...c0, t: best.t, g }, out)
  return { ...best, g, notes: out }
}
