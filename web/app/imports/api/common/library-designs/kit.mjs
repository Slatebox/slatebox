// What the design starters (this folder) are drawn with: the page sizes, and small makers that each
// return one add_nodes operation. A starter is ordinary notes. Words are text notes and plain shapes are notes
// with a plain fill: both change by hand or by chat. A drawing is an artwork note: it moves, stretches or gives
// way to a photo by hand, and its colors are named tokens that chat changes by sending the drawing again (there
// is no control for them in the page yet), which is why the large areas of color are plain shapes.
//
// What the canvas can't do yet, and how these files design around it (the studio plan, section 5):
// - It doesn't cut a note at its page's edge. So nothing here crosses an edge: a drawing that should run
//   off the page is an artwork note that ends at the edge, and its own viewBox does the cutting. Moving
//   that note inward shows where the drawing was cut.
// - It keeps a note that wholly holds a smaller one behind it. So a drawing over another note may cover part
//   of it only, and the biggest picture on a page is sometimes two drawings.
// - It has no page. A page is a plain note with everything else on it, and the page and all that is on it are one
//   group: a drag moves the page whole, and a double-click (or a second click) reaches one part of it. Nothing on
//   a page is locked, because a locked note stays behind when the rest moves.
// - It brings a note to the front when it is pressed, unless the note wholly holds a smaller one, and leaves it there
//   until the slate is opened again. So a note that something else stands in front of holds a smaller note whole, or
//   the two are one drawing.
// - An ordinary text box grows down over whatever is below it when its words get longer. So words here are notes with
//   an outline of their own: the canvas never grows those, and shrinks all of their words together to fit.
//
// Drawing happens in the page's own coordinates (0, 0 is its top left corner), and starterPlans puts the
// pages side by side on one slate. Pure: no DOM, the same output every time.
//
// A page for paper is drawn at its real size, 96 units to the inch, which is how the engine stores an in or mm page
// (PRINT below is what it stores). A page for a screen has one unit to the pixel.

export const SHAPES = Object.freeze({
  post: Object.freeze({ id: 'post', name: 'Post', width: 1080, height: 1350, margin: 50, small: 34, safe: Object.freeze({ top: 60, bottom: 60 }) }),
  // Words on a story keep clear of what the phone draws over it: 269 px at the top, 672 at the bottom. The stricter
  // of the figures the studio plan found (section 8, 2026-12-21), not confirmed on the vendor's own page.
  story: Object.freeze({ id: 'story', name: 'Story', width: 1080, height: 1920, margin: 50, small: 34, safe: Object.freeze({ top: 269, bottom: 672 }) }),
  wide: Object.freeze({ id: 'wide', name: 'Wide', width: 1920, height: 1080, margin: 50, small: 44, safe: Object.freeze({ top: 60, bottom: 60 }) }),
  ...Object.fromEntries([
    // id, name, unit, w, h, margin, and the smallest words in points: as made, and once somebody types longer ones
    ['invitation', 'Invitation', 'in', 5, 7, 0.3, 9, 8],
    ['letter', 'Letter', 'in', 8.5, 11, 0.4, 10, 8],
    ['a4', 'A4', 'mm', 210, 297, 10, 10, 8],
    // read from a few steps away
    ['poster', 'Poster', 'in', 18, 24, 0.75, 26, 18],
    // a folded card, 5 x 7 in: the back and the front are the outside of one sheet, the two insides its other side
    ['front', 'Front', 'in', 5, 7, 0.3, 9, 8], ['left', 'Inside left', 'in', 5, 7, 0.3, 9, 8], ['right', 'Inside right', 'in', 5, 7, 0.3, 9, 8], ['back', 'Back', 'in', 5, 7, 0.3, 9, 8],
    // a business card is read in the hand: 7.5 points is its usual smallest, and 6 the least a print shop takes
    ['us_front', 'Front', 'in', 3.5, 2, 0.15, 7.5, 6], ['us_back', 'Back', 'in', 3.5, 2, 0.15, 7.5, 6],
    ['eu_front', 'Front, Europe', 'mm', 85, 55, 4, 7.5, 6], ['eu_back', 'Back, Europe', 'mm', 85, 55, 4, 7.5, 6],
  ].map(([id, name, unit, w, h, margin, small, least]) => {
    const units = (n) => Math.round((unit === 'mm' ? n / 25.4 : n) * 960) / 10
    return [id, Object.freeze({
      id, name, width: units(w), height: units(h), margin: units(margin), small: (small * 96) / 72, least: (least * 96) / 72, safe: Object.freeze({ top: units(margin), bottom: units(margin) }),
      // what the engine keeps on a page note (its options.page)
      print: Object.freeze({ v: 1, unit, w, h, bleed: unit === 'mm' ? 3 : 0.125, margin }),
    })]
  })),
})
/** The pages each kind of starter has, and what its description says they are. A starter that names no kind is social. */
export const KINDS = Object.freeze({
  social: Object.freeze({ pages: Object.freeze(['post', 'story', 'wide']), are: 'Three pages side by side, ready to change: a post, a story and a wide picture.' }),
  invitation: Object.freeze({ pages: Object.freeze(['invitation', 'story']), are: 'Two pages side by side, ready to change: a 5 x 7 inch invitation to print and a story to send.' }),
  flyer: Object.freeze({ pages: Object.freeze(['letter', 'a4']), are: 'One flyer in two sizes, ready to change: Letter and A4.' }),
  poster: Object.freeze({ pages: Object.freeze(['letter', 'a4', 'poster']), are: 'One flyer in three sizes, ready to change: Letter, A4 and an 18 x 24 inch poster.' }),
  menu: Object.freeze({ pages: Object.freeze(['letter', 'a4']), are: 'One menu in two sizes, ready to change: Letter and A4.' }),
  card: Object.freeze({ pages: Object.freeze(['front', 'left', 'right', 'back']), are: 'A 5 x 7 inch folded card, ready to change: its front, both insides and its back.' }),
  business: Object.freeze({ pages: Object.freeze(['us_front', 'us_back', 'eu_front', 'eu_back']), are: 'A business card with two sides, ready to change, in the US size and the European one.' }),
})
// A shape's `small` is the smallest words it is made with: 12 px on a phone 390 wide for a post or a story, 9 px for a
// wide picture, which a phone shows at a fifth of its size.
/** The smallest words may shrink to, in the page's own pixels, once somebody types longer ones (a page for paper says its own: `least`). */
export const SMALLEST_WORDS = 28
const GAP = 200
const OPS = 50

// ─── Numbers ───────────────────────────────────────────────────────────────────────────────────
export const r1 = (n) => Math.round(n * 10) / 10 + 0
/** A repeatable stream of numbers from 0 to 1: the same drawing every time. */
export const seeded = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
/** The point `d` from (x, y), `degrees` clockwise from the right. */
export const polar = (x, y, degrees, d) => [x + Math.cos((degrees * Math.PI) / 180) * d, y + Math.sin((degrees * Math.PI) / 180) * d]
/** Points joined by a smooth curve. */
export function smooth(points, closed = false, tension = 6) {
  const n = points.length
  const at = (i) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))])
  let d = `M${r1(points[0][0])} ${r1(points[0][1])}`
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    d += `C${r1(b[0] + (c[0] - a[0]) / tension)} ${r1(b[1] + (c[1] - a[1]) / tension)} ${r1(c[0] - (e[0] - b[0]) / tension)} ${r1(c[1] - (e[1] - b[1]) / tension)} ${r1(c[0])} ${r1(c[1])}`
  }
  return d + (closed ? 'Z' : '')
}
/** A limb, a tail, a stem: a smooth line through points whose width runs along `widths`, first to last. */
export function taper(points, widths) {
  const n = points.length
  const side = (sign) => points.map(([x, y], i) => {
    const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(n - 1, i + 1)]]
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const long = Math.hypot(dx, dy) || 1
    const at = (i / (n - 1)) * (widths.length - 1)
    const k = Math.min(widths.length - 2, Math.floor(at))
    const half = (widths[k] + (widths[k + 1] - widths[k]) * (at - k)) / 2
    return [x + (-dy / long) * half * sign, y + (dx / long) * half * sign]
  })
  return `${smooth(side(1))}${smooth(side(-1).reverse()).replace('M', 'L')}Z`
}
/** `n` + 1 points evenly along the smooth line through `points`, each [x, y, and the unit across it]: for what sits along a rope or a stem. */
export function along(points, n) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))]
  const fine = []
  for (let i = 0; i < points.length - 1; i++) for (let s = 0; s < 40; s++) {
    const [a, b, c, d, t] = [at(i - 1), at(i), at(i + 1), at(i + 2), s / 40]
    fine.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)))
  }
  fine.push(points.at(-1))
  const run = [0]
  for (let i = 1; i < fine.length; i++) run.push(run[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]))
  return Array.from({ length: n + 1 }, (_, i) => {
    const want = (run.at(-1) * i) / n
    const j = Math.max(1, run.findIndex((v) => v >= want - 1e-6))
    const [p, q] = [fine[j - 1], fine[j]]
    const long = run[j] - run[j - 1] || 1
    const t = (want - run[j - 1]) / long
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, -(q[1] - p[1]) / long, (q[0] - p[0]) / long]
  })
}

// ─── A drawing's own marks, each colored by a named token ──────────────────────────────────────
/**
 * A palette's brushes. fill('sun') and line('sun', 4) are the attributes that paint a mark with that token,
 * stop('sun', 0.5) a gradient stop. artwork() reads the token names back and stores their colors on the note.
 */
export function brushes(palette) {
  const color = (name) => {
    if (!palette[name]) throw new Error(`starter palette has no ${name}`)
    return palette[name]
  }
  return {
    fill: (name, opacity) => `fill="${color(name)}" data-sb-token-fill="${name}"${opacity === undefined ? '' : ` fill-opacity="${opacity}"`}`,
    line: (name, width, opacity) => `fill="none" stroke="${color(name)}" data-sb-token-stroke="${name}" stroke-width="${r1(width)}" stroke-linecap="round" stroke-linejoin="round"${opacity === undefined ? '' : ` stroke-opacity="${opacity}"`}`,
    stop: (name, offset, opacity = 1) => `<stop offset="${offset}" stop-color="${color(name)}" data-sb-token-stop="${name}"${opacity === 1 ? '' : ` stop-opacity="${opacity}"`}/>`,
  }
}
export const circle = (x, y, r, paint) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" ${paint}/>`
export const oval = (x, y, rx, ry, paint, turn = 0) => `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(rx)}" ry="${r1(ry)}" ${paint}${turn ? ` transform="rotate(${r1(turn)} ${r1(x)} ${r1(y)})"` : ''}/>`
export const rect = (x, y, w, h, paint, corner = 0) => `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}"${corner ? ` rx="${r1(corner)}"` : ''} ${paint}/>`
export const path = (d, paint, more = '') => `<path d="${d}" ${paint}${more}/>`
export const group = (inside, transform, more = '') => `<g${transform ? ` transform="${transform}"` : ''}${more}>${inside}</g>`

// ─── Notes ─────────────────────────────────────────────────────────────────────────────────────
const box = ({ x, y, w, h }) => ({ x: r1(x), y: r1(y), width: r1(w), height: r1(h) })

/** A plain shape: one note with one fill (or a gradient). */
export function plain(id, { x, y, w, h, shape = 'rectangle', fill, gradient, turn = 0, style = {} }) {
  return {
    kind: 'add_nodes', count: 1, ids: [id], shape, text: '', ...box({ x, y, w, h }),
    style: { backgroundColor: fill, borderWidth: 0, ...(gradient && { fillGradient: gradient }), ...(turn && { rotationAngle: turn }), ...style },
  }
}

/** The page itself: a plain note of the shape's exact size, under everything else. */
export const page = (shape, fill, more = {}) =>
  plain('page', { x: 0, y: 0, w: shape.width, h: shape.height, fill, ...more, style: { role: 'background', ...more.style } })

// How far each font's letters may reach above and below the line they stand on, in shares of the font size.
const REACH = Object.freeze({
  Anton: [1.176, 0.329], 'Abril Fatface': [1.058, 0.291], Caveat: [0.96, 0.3], 'Courier Prime': [0.781, 0.342], Fraunces: [0.978, 0.255], Inter: [0.969, 0.241],
  'IBM Plex Mono': [1.025, 0.275], Lora: [1.006, 0.274], Manrope: [1.066, 0.3], 'PT Sans': [1.018, 0.276], 'Space Grotesk': [0.984, 0.292],
})
// The faces the app serves have the letters of Latin alphabets only. Words in another script (Cyrillic, Greek) are drawn
// letter by letter in the next font named here that has them, instead of the browser's own choice, Times.
const FALLBACK = Object.freeze({
  Anton: "Impact, 'Arial Narrow', sans-serif", 'Abril Fatface': "'Playfair Display', Georgia, serif", Caveat: "'Segoe Print', 'Comic Sans MS', cursive",
  'Courier Prime': "'Courier New', monospace", Fraunces: 'Georgia, serif', Inter: "'Helvetica Neue', Arial, sans-serif",
  'IBM Plex Mono': "Menlo, Consolas, 'Courier New', monospace", Lora: 'Georgia, serif', Manrope: "'Helvetica Neue', Arial, sans-serif",
  'PT Sans': "'Trebuchet MS', Arial, sans-serif", 'Space Grotesk': "'Helvetica Neue', Arial, sans-serif",
})
/** The fonts a starters' family falls back to, or undefined for any other family. */
export const fallbackOf = (family) => (Object.hasOwn(FALLBACK, family ?? '') ? FALLBACK[family] : undefined)
/** A family with the fonts to use for the letters it lacks. */
export function fontStack(family) {
  if (!FALLBACK[family]) throw new Error(`starter font ${family} names no fallback (kit.mjs FALLBACK)`)
  return `${family}, ${FALLBACK[family]}`
}

// About how wide each family's letters are, in shares of the font size: enough to say that a long name won't fit on its line.
const WIDTH = Object.freeze({ Anton: 0.48, 'Abril Fatface': 0.57, Caveat: 0.41, 'Courier Prime': 0.6, Fraunces: 0.61, Inter: 0.61, 'IBM Plex Mono': 0.6, Lora: 0.58, Manrope: 0.6, 'PT Sans': 0.51, 'Space Grotesk': 0.58 })
const MONO = Object.freeze(['Courier Prime', 'IBM Plex Mono'])
/** About how wide a line comes out, in shares of its size (letterSpacing not counted). */
export const lineWidth = (family, text) => WIDTH[family] * [...text].reduce((sum, letter) => sum + (MONO.includes(family) ? 1 : /[mwMW&@—]/u.test(letter) ? 1.6 : /[ijlItfr.,:;'’!| -]/u.test(letter) ? 0.62 : /\p{Lu}|\d/u.test(letter) ? 1.28 : 1), 0)

// The outline of a note of words: its whole box. An outline of its own is what keeps the canvas from growing the note.
const WORDS = Object.freeze({ name: 'words', d: 'M0 0H100V100H0Z', fillRule: 'nonzero' })

/**
 * Words with no box drawn around them. size is the font size in the page's pixels, tall the line height, and the note's
 * box is the most room the words may take: longer words shrink together to stay in it. Keep the box as small as that
 * allows, since all of it takes the click, and hold the words against the side their neighbors are on (valign), so
 * that one short word leaves no hole.
 * valign 'top': the first line's own box starts at y, whatever its font. valign 'bottom': the last line's own box,
 * its descenders in it, ends at y + h (finishStarter puts both right, and words that shrink keep that edge).
 * one: a name that stays on one line when somebody else's longer one is filled in (fillStarter): smaller, not broken.
 */
export function words(id, { x, y, w, h, text, size, font, weight, color, align = 'left', valign = 'top', tall, spacing, italic = false, caps = false, turn = 0, role = 'body', style = {}, one = false }) {
  if (!REACH[font]) throw new Error(`starter font ${font} has no reach (kit.mjs REACH)`)
  return {
    kind: 'add_nodes', count: 1, ids: [id], shape: WORDS, text, ...(one && { one }), ...box({ x, y, w, h }),
    style: {
      backgroundColor: 'transparent', borderWidth: 0, foregroundColor: color, fontFamily: font, fontSize: size, textXAlign: align, textYAlign: valign, role,
      ...(weight && { fontWeight: weight }), ...(tall && { lineHeight: tall }), ...(spacing && { letterSpacing: spacing }),
      ...(italic && { fontStyle: 'italic' }), ...(caps && { textTransform: 'uppercase' }), ...(turn && { rotationAngle: turn }), ...style,
    },
  }
}

/** How high a note must be for n lines of these words at their own size: its lines, and the 10 px the canvas keeps clear. */
export const tallFor = ({ font, size, tall = 1.3 }, n = 1) => Math.ceil(((n - 1) * tall + REACH[font][0] + REACH[font][1]) * size) + 11

/**
 * How far a line's letters reach past its own height on each side, in the page's pixels. A design is drawn by its letters' reach
 * (finishStarter), and a page stands its lines on their height (slateboxjs src/design/fit.ts), so a tightly set line would stand
 * this much nearer the one before it: words on a page move by it (make/starters.mjs pagedPlans, StarterPage.jsx).
 */
export function overhang({ fontFamily, fontSize, lineHeight }) {
  const reach = REACH[fontFamily]
  return reach ? ((reach[0] + reach[1] - (Number(lineHeight) || 1.3)) / 2) * Number(fontSize) : 0
}
/** Where a starter's words stand once they are on a page: their box, moved so the letters stay where they were drawn. */
export function onPage({ x, y, width, height, style }) {
  const by = style.role === 'badge' || style.artwork || style.textBox || !['top', 'bottom'].includes(style.textYAlign) ? 0 : overhang(style) - HANG
  return by ? { x, y: style.textYAlign === 'top' ? y + by : y, width, height: height - by } : { x, y, width, height }
}
// (a page keeps its first and last line this far from the edge of their box)
const HANG = 5

/** A round sticker, d across, centered on (x, y): one note with its own words, so it moves, turns and goes as one. */
export function badge(id, { x, y, d, text, size, font, weight, color, fill, tall = 1.1, turn = 0 }) {
  return {
    kind: 'add_nodes', count: 1, ids: [id], shape: { name: 'sticker', d: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z', fillRule: 'nonzero' }, text, ...box({ x: x - d / 2, y: y - d / 2, w: d, h: d }),
    style: {
      backgroundColor: fill, borderWidth: 0, foregroundColor: color, fontFamily: font, fontSize: size, textXAlign: 'middle', textYAlign: 'middle', role: 'badge', lineHeight: tall,
      ...(weight && { fontWeight: weight }), ...(turn && { rotationAngle: turn }),
    },
  }
}

/**
 * A drawing: one artwork note. `marks` is drawn in the page's coordinates and shown through the note's box, so a
 * drawing that runs off the page is cut where its note ends. Inside the page the box goes all the way round it: a cut
 * there shows as a flat side. `says` is what it shows, for a screen reader.
 * beside: the id of the words this drawing belongs to; it goes when they do (fillStarter), a dish and its picture.
 */
export function drawing(id, { x, y, w, h, marks, palette, says, beside, style = {} }) {
  const used = [...new Set([...marks.matchAll(/data-sb-token-(?:fill|stroke|stop)="([^"]+)"/g)].map((m) => m[1]))]
  return {
    kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: '', ...(beside && { beside }), ...box({ x, y, w, h }),
    style: {
      role: 'art', borderWidth: 0,
      artwork: {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[x, y, w, h].map(r1).join(' ')}"><title>${says}</title>${marks}</svg>`,
        fit: 'meet', align: 'xMidYMid', tokens: Object.fromEntries(used.map((name) => [name, palette[name]])),
      },
      ...style,
    },
  }
}

// ─── A starter's slate ─────────────────────────────────────────────────────────────────────────
/** How large what stands round the pages is: as made for a post, smaller round pages that are all small, so business cards don't stand under giant labels. */
const around = (pages) => Math.min(1, Math.max(0.36, Math.max(...pages.map((p) => p.shape.width)) / 1080))
/** Where each page sits on the slate: the tops in line, left to right. */
export function pagePlaces(pages) {
  let x = 0
  const gap = r1(GAP * around(pages))
  return pages.map((p) => {
    const at = { id: p.shape.id, x: r1(x), y: 0, width: p.shape.width, height: p.shape.height }
    x += p.shape.width + gap
    return at
  })
}

/** What to do, in one line over the first page. */
export const HINT = 'Drag to move a page. Double-click words to change them.'

/**
 * The operations that draw a starter: its pages side by side, each with its name and size above it. Every note of a page
 * is in that page's own group and none is locked, whatever its maker said, so a page always moves whole and alone.
 */
export function starterPlans(starter) {
  const places = pagePlaces(starter.pages)
  const operations = []
  const k = around(starter.pages)
  const above = (id, at, up, text, weight, color, wide = at.width) => operations.push(words(id, { x: at.x - 5, y: at.y - up * k, w: Math.min(wide, 1080), h: 60 * k, text, size: r1(38 * k), font: 'Inter', weight, color, valign: 'middle', role: 'label' }))
  above(`${places[0].id}_hint`, places[0], 140, HINT, 400, '#4a5751', Math.max(places[0].width, 1200 * k))
  starter.pages.forEach(({ shape, notes }, i) => {
    const at = places[i]
    above(`${shape.id}_label`, at, 82, `${shape.name}, ${shape.print ? `${shape.print.w} × ${shape.print.h} ${shape.print.unit}` : `${shape.width} × ${shape.height}`}`, 600, '#3d4a44')
    for (const { one: _one, beside: _beside, ...note } of notes) {
      const { locked: _locked, ...style } = note.style
      operations.push({ ...note, ids: note.ids.map((id) => `${shape.id}_${id}`), x: r1(note.x + at.x), y: r1(note.y + at.y), style: { ...style, groupId: `${shape.id}_group` } })
    }
  })
  const plans = []
  for (let k = 0; k < operations.length; k += OPS) plans.push({ message: `Opened the ${starter.title} design`, operations: operations.slice(k, k + OPS) })
  return plans
}

/**
 * What the operations have no word for, put on the drawn slate: each note's fallback fonts, the room a note has for its
 * words, and the page a phone opens on. The room is as large as the note (the canvas would keep 4% clear of each side),
 * moved by what the canvas adds: it hangs top-aligned words from their hanging line, 0.8 of the font's ascent, 5 px down,
 * and stands bottom-aligned ones on the end of the room, 5 px up, their descenders below it. So moved, the lines' own
 * boxes start or end with the note.
 */
export function finishStarter(slate, starter) {
  const nodes = slate.nodes.map((node) => {
    const o = node.options
    if (!String(o.text || '').trim()) return node
    const [family, size, height] = [o.fontFamily, Number(o.fontSize), Number(o.height)]
    const more = { fontFamily: fontStack(family) }
    if (o.shape === 'custom' && o.sbRole !== 'badge') {
      const down = o.textYAlign === 'top' ? 0.2 * REACH[family][0] * size - 5 : o.textYAlign === 'bottom' ? 5 - REACH[family][1] * size : 0
      // a slanted letter starts a little left of where its line does: and ends a little right of it: italic lines keep up to 8 px clear, so none leaves the note
      const lean = o.fontStyle === 'italic' && o.textXAlign === 'left' ? Math.round((Math.min(8, 0.16 * size) / Number(o.width)) * 1e4) / 1e4 : 0
      more.textBox = { x: lean, y: Math.round((down / height) * 1e4) / 1e4 + 0, w: 1 - 2 * lean, h: 1 }
    } else if (o.sbRole === 'badge') more.textBox = { x: 0.08, y: 0.2, w: 0.84, h: 0.6 }
    return { ...node, options: { ...o, ...more } }
  })
  return { ...slate, options: { ...slate.options, openOn: `${starter.pages[0].shape.id}_page` }, nodes }
}

// ─── A starter in the library ──────────────────────────────────────────────────────────────────
/** What people call any of these when they look for one. A search matches part of a word, so 'social post' answers post too. */
export const SEARCH_WORDS = Object.freeze(['flyer', 'poster', 'social post', 'invitation', 'design'])
/** The same for the kinds that are not posts: a person who looks for a menu finds the menus, not every flyer. */
const KIND_WORDS = Object.freeze({
  social: SEARCH_WORDS,
  invitation: Object.freeze(['invitation', 'invite', 'card', 'story', 'design']),
  flyer: Object.freeze(['flyer', 'leaflet', 'poster', 'handout', 'design']),
  poster: Object.freeze(['flyer', 'leaflet', 'poster', 'handout', 'design']),
  menu: Object.freeze(['menu', 'food', 'dishes', 'price list', 'design']),
  card: Object.freeze(['card', 'greeting card', 'note card', 'folded card', 'design']),
  business: Object.freeze(['business card', 'visiting card', 'card', 'contact card', 'design']),
})
export const searchWordsOf = (starter) => KIND_WORDS[starter.kind || 'social']
/** The words of its own a starter may add: the library holds twelve. */
export const OWN_WORDS = 12 - SEARCH_WORDS.length

/** A starter's description: what its parts are, between what every starter shares. */
export const describe = (parts, kind = 'social') => `${KINDS[kind].are} ${parts} Each page moves as one: drag it anywhere. Double-click words to change them, and longer words shrink to fit their place. Click a page, then one part of it, to move that part alone. Anyone you share the slate with can edit it, by hand or by asking.`

/** A starter as the library takes it: found by the common words, drawn by its plans, finished. */
export function designStarter(starter) {
  const common = searchWordsOf(starter)
  const own = (starter.synonyms || []).filter((word) => !common.includes(word))
  if (own.length > OWN_WORDS) throw new Error(`${starter.slug}: ${own.length} search words of its own, at most ${OWN_WORDS}`)
  return Object.freeze({
    ...starter, category: 'make', synonyms: Object.freeze([...own, ...common]),
    plans: () => starterPlans(starter), finish: (slate) => finishStarter(slate, starter),
  })
}

// ─── What a starter needs to be told ───────────────────────────────────────────────────────────
/**
 * One thing a person says that goes on the page: who, the day, the time, the place, "reply by". Each is a note of its own
 * on every page, named after the part (or the notes `put` names), so a sentence can fill it, and one that was not said can
 * be asked for. `is` says it to a person, `needed` that the page makes no sense without it, `asked: false` that nobody misses it.
 */
export const part = (id, is, { needed = false, asked = true, notes = [id], put = (said) => ({ [id]: said }) } = {}) => Object.freeze({ id, is, needed, ...(!asked && { asked }), notes: Object.freeze(notes), put })

/**
 * A starter in a person's own words. said: { part id: words } (a list where the part's `put` takes one).
 * → { starter, missing: [{ id, is, needed }], added: [words] }
 * What they did not say is taken off the page, never left as our example, and is named in `missing`. `added` is the words
 * that are ours and stayed ("are getting married"), so Slatebox can say so. ours(words) says whether words of ours stay; without it all do.
 */
/**
 * A line that needs two in its box is broken where it is said ("Reply to 555 0100 / by October 1"), so a last word never stands
 * alone; a line with no such place is left for the canvas to break.
 */
function saidBreak(note, text) {
  const { fontFamily, fontSize } = note.style, room = note.width - 14, wide = (line) => lineWidth(fontFamily, line) * fontSize
  if (note.one || /\n/.test(text) || text.length > 70 || wide(text) <= room || note.height < fontSize * (Number(note.style.lineHeight) || 1.3) * 2 + 10) return text
  const cuts = [...text.matchAll(/ (?=(?:by|before|until|from|to|at|in|on|with|and|or) )|(?<=[,:]) /g)].map(({ index }) => [text.slice(0, index), text.slice(index + 1)])
  const fit = cuts.filter((two) => two.every((line) => wide(line) <= room)).sort((a, b) => Math.max(...a.map(wide)) - Math.max(...b.map(wide)))
  return fit.length ? fit[0].join('\n') : text
}
export function fillStarter(starter, said, { ours = () => true } = {}) {
  const parts = starter.parts || []
  const text = new Map()
  const missing = []
  for (const p of parts) {
    const words = said[p.id]
    const given = Array.isArray(words) ? words.some((w) => String(w?.name ?? w ?? '').trim()) : String(words ?? '').trim() !== ''
    const put = given ? p.put(words) : {}
    for (const id of p.notes) text.set(id, String(put[id] ?? '').trim())
    if (!given && p.asked !== false) missing.push({ id: p.id, is: p.is, needed: p.needed })
  }
  const added = new Set()
  // A longer name is set smaller on its one line, down to under a third of its size, and two names of one part by the same
  // share, so neither looks like an afterthought. Lines somebody broke by hand keep their breaks down to three quarters; past
  // that the canvas breaks them.
  const sharesOf = (notes) => {
    const shares = new Map(), down = new Map()
    for (const note of notes) {
      const id = note.ids[0], now = text.get(id)
      if (!now || (!note.one && !now.includes('\n'))) continue
      const widest = Math.max(...now.split('\n').map((line) => lineWidth(note.style.fontFamily, line))) * note.style.fontSize
      shares.set(id, Math.max(note.one ? 0.28 : 0.75, Math.min(1, (note.width - 16) / (widest * (note.one && text.get(id) !== note.text ? 1.04 : 1)))))
    }
    for (const { notes: ids } of parts) {
      const ones = ids.filter((id) => shares.has(id) && notes.find((note) => note.ids[0] === id)?.one)
      const least = Math.min(...ones.map((id) => shares.get(id)))
      if (ones.length < 2) continue
      for (const id of ones) shares.set(id, least)
      // the two stand on each other: their boxes lap by what their full size allows, and by less once they are smaller
      const [a, b] = ones.map((id) => notes.find((note) => note.ids[0] === id)), lap = a.y + a.height - b.y
      if (least < 1 && lap > 0 && a.style.textYAlign === 'bottom' && b.style.textYAlign === 'top') down.set(b.ids[0], lap * (1 - least))
    }
    return { shares, down }
  }
  const pages = starter.pages.map(({ shape, notes }) => { const { shares, down } = sharesOf(notes); return {
    shape,
    notes: notes.flatMap((note) => {
      const id = note.ids[0]
      if (note.beside && text.get(note.beside) === '') return []
      if (!text.has(id)) { if (String(note.text || '').trim()) { if (!ours(note.text)) return []; added.add(note.text.replace(/\s*\n\s*/g, ' ')) } return [note] }
      const now = text.get(id)
      if (!now) return []
      const share = shares.get(id) ?? 1
      const by = down.get(id) ?? 0
      return [{ ...note, text: now === note.text ? now : saidBreak(note, now), ...(by && { y: r1(note.y + by), height: r1(note.height - by) }), ...(share < 1 && { style: { ...note.style, fontSize: r1(note.style.fontSize * share) } }) }]
    }),
  } })
  return { starter: designStarter({ ...starter, pages }), missing, added: [...added] }
}
