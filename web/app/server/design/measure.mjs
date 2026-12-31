// What code can tell about a design from its notes and its true picture. A gate, never a score: a design passes or it
// has a named fault, and among those that pass the look decides (measures of tidiness would reward the forgettable page).
// `boldness` only breaks ties, and chooses when nothing can look. Pure: pixels come in, words come out.
import { contrast, quarrels, rgbOf, standsOut, toHex } from './color.mjs'
import { LEAST_RATIO, smallest } from './layout.mjs'
import { factProblem } from './words.mjs'

const holds = (a, b, slack = 0) => a.x <= b.x + slack && a.y <= b.y + slack && a.x + a.w >= b.x + b.w - slack && a.y + a.h >= b.y + b.h - slack
const area = (box) => Math.max(0, box.w) * Math.max(0, box.h)

/** The colors behind a box, in groups of about the same color: [{ rgb, share }], the largest first. */
export function behind(pixels, box, scale) {
  const x1 = Math.max(0, Math.floor(box.x * scale)), y1 = Math.max(0, Math.floor(box.y * scale))
  const x2 = Math.min(pixels.width, Math.ceil((box.x + box.w) * scale)), y2 = Math.min(pixels.height, Math.ceil((box.y + box.h) * scale))
  const groups = new Map()
  let count = 0
  for (let y = y1; y < y2; y += 1) for (let x = x1; x < x2; x += 1) {
    const i = (y * pixels.width + x) * 3
    const [r, g, b] = [pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]]
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const group = groups.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
    group.n += 1; group.r += r; group.g += g; group.b += b
    groups.set(key, group)
    count += 1
  }
  const all = [...groups.values()].map((v) => ({ rgb: [v.r / v.n, v.g / v.n, v.b / v.n], share: v.n / Math.max(1, count) })).sort((a, b) => b.share - a.share)
  // two halves of one color that fell either side of a step
  const merged = []
  for (const each of all) {
    const same = merged.find((other) => other.rgb.every((v, i) => Math.abs(v - each.rgb[i]) < 20))
    if (same) same.share += each.share
    else merged.push({ ...each })
  }
  return merged.sort((a, b) => b.share - a.share)
}

/** How much of a picture differs from the page's own color, inside a box (or everywhere). */
export function drawnShare(pixels, pageColor, scale, box = null) {
  const rgb = rgbOf(pageColor)
  const at = box ?? { x: 0, y: 0, w: pixels.width / scale, h: pixels.height / scale }
  const other = behind(pixels, at, scale).filter((group) => group.rgb.some((v, i) => Math.abs(v - rgb[i]) > 12))
  return other.reduce((sum, group) => sum + group.share, 0)
}

/** How large a part of a drawing (or a logo) may be lost on what is behind it before the whole counts as hard to see. */
const MOST_LOST = 0.5
/**
 * How much of something on a page can hardly be seen against what is behind it. on, off: the picture with it and without it.
 * → { drawn: its share of the box (or the page), lost: the share of it that does not stand out, colors: [{ rgb, back, share }]
 * the lost ones, the largest first, hard: whether it is a fault }
 */
export function hardToSee(on, off, scale = 1, box = null) {
  const at = box ?? { x: 0, y: 0, w: on.width / scale, h: on.height / scale }
  const [x1, y1] = [Math.max(0, Math.floor(at.x * scale)), Math.max(0, Math.floor(at.y * scale))], [x2, y2] = [Math.min(on.width, Math.ceil((at.x + at.w) * scale)), Math.min(on.height, Math.ceil((at.y + at.h) * scale))]
  const pairs = new Map()
  let drawn = 0
  for (let y = y1; y < y2; y += 1) for (let x = x1; x < x2; x += 1) {
    const i = (y * on.width + x) * 3, a = [on.data[i], on.data[i + 1], on.data[i + 2]], b = [off.data[i], off.data[i + 1], off.data[i + 2]]
    if (!a.some((v, k) => Math.abs(v - b[k]) > 5)) continue
    drawn += 1
    const key = [...a, ...b].map((v) => v >> 4).join()
    const pair = pairs.get(key) ?? { n: 0, a, b }
    pair.n += 1
    pairs.set(key, pair)
  }
  const lost = [...pairs.values()].filter(({ a, b }) => !standsOut(a, b)).sort((p, q) => q.n - p.n), n = lost.reduce((sum, pair) => sum + pair.n, 0), share = n / Math.max(1, drawn)
  return { drawn: drawn / Math.max(1, (x2 - x1) * (y2 - y1)), lost: share, colors: lost.slice(0, 6).map(({ n: many, a, b }) => ({ rgb: toHex(a), back: toHex(b), share: many / Math.max(1, drawn) })), hard: drawn > 0 && share > MOST_LOST }
}

export const least = (item, design) => (item.size >= smallest(design).made * 1.5 ? 3 : 4.5)
const lineBoxes = (item) => {
  const step = item.size * item.face.tall
  return item.lines.map((_, i) => ({ x: item.ink.x, y: item.ink.y + (item.rise ?? 0) * item.size + i * step, w: item.ink.w, h: item.size * 0.94 }))
}

/**
 * The faults of one design. made: composeDesign's. bare: its picture without words or a front part ({ data, width,
 * height }); covered: { [n]: share of a piece's letters a front part hides }; seen: hardToSee's, of the main drawing. Without a picture only the notes are read.
 * → [{ id, part, say, fatal? }]
 */
export function faultsOf(made, { idea, words, design, bare = null, covered = null, seen = null }) {
  const faults = []
  const add = (id, part, say, fatal = false) => faults.push({ id, part: String(part), say, ...(fatal && { fatal }) })
  const { items, safe } = made.set
  const page = { x: 0, y: 0, w: design.page.width, h: design.page.height }

  const problem = factProblem(words, design)
  if (problem) add('facts', 'words', problem, true)

  const inside = { x: safe.x, y: safe.y, w: safe.r - safe.x, h: safe.b - safe.y }
  for (const item of items) {
    if (!holds(inside, item.ink, 2)) add('fit', item.n, 'these words are too near the edge of the page', true)
    if (item.size < (made.set.least ?? smallest(design).least) - 0.1) add('small', item.n, 'these words are too small to read', true)
  }
  items.forEach((a, i) => items.slice(0, i).forEach((b) => {
    if (a.ink.x < b.ink.x + b.ink.w && b.ink.x < a.ink.x + a.ink.w && a.ink.y < b.ink.y + b.ink.h && b.ink.y < a.ink.y + a.ink.h) add('meet', a.n, 'two pieces of words run into each other', true)
  }))
  const sizes = items.map((item) => item.size)
  if (new Set(items.map((item) => item.level)).size > 1 && Math.max(...sizes) < Math.min(...sizes) * LEAST_RATIO) add('ratio', 'headline', `the headline is less than ${LEAST_RATIO} times the smallest words`)

  const art = made.parts.filter((part) => part.group !== 'front')
  const main = made.parts.find((part) => part.group === 'main')
  if (idea.move !== 'type') {
    if (!main) add('no-main', 'main', 'the one thing the idea is about is not drawn', true)
    else {
      const [x1, y1, x2, y2] = main.full
      const short = idea.art.off.filter((side) => ({ left: x1 > page.w * 0.01, top: y1 > page.h * 0.01, right: x2 < page.w * 0.99, bottom: y2 < page.h * 0.99 })[side])
      if (short.length) add('stops-short', 'main', `it was to run off the ${short.join(' and ')} of the page and stops before it`)
      const seen = art.filter((part) => part.group !== 'back').map((part) => ({ x: Math.max(0, part.full[0]), y: Math.max(0, part.full[1]), w: Math.min(page.w, part.full[2]) - Math.max(0, part.full[0]), h: Math.min(page.h, part.full[3]) - Math.max(0, part.full[1]) }))
      if (Math.max(...seen.map(area)) < area(page) / 3.4) add('small-picture', 'main', 'the picture is under a third of the page')
    }
    if (made.extra > 3) add('colors', 'main', 'the drawing adds colors of its own')
  }

  if (bare) {
    const scale = bare.width / page.w, groups0 = (item) => lineBoxes(item).map((box) => behind(bare, box, scale)[0]).filter(Boolean)
    for (const item of items) {
      let worst = Infinity
      let calm = 1
      for (const box of lineBoxes(item)) {
        const groups = behind(bare, box, scale)
        calm = Math.min(calm, groups[0]?.share ?? 1)
        for (const { rgb, share } of groups) if (share > 0.04) worst = Math.min(worst, contrast(rgbOf(item.color), rgb))
      }
      if (worst < least(item, design)) add('contrast', item.n, 'these words are hard to read on what is behind them', worst < 1.8)
      // (enough apart by the numbers, and lilac on teal shimmers and brown on brown sinks all the same)
      else if (groups0(item).some(({ rgb, share }) => share > 0.5 && quarrels(item.color, toHex(rgb)))) add('contrast', item.n, 'the color of these words and the one behind them do not go together')
      if (calm < 0.8) add('busy', item.n, 'there is more than one color behind these words')
      // a hard edge or line of the drawing through small words: each can be read, and it looks crossed out
      if (item.level !== 'headline' && lineBoxes(item).some((box) => { const [first, ...rest] = behind(bare, box, scale); return rest.some(({ rgb, share }) => share > 0.04 && share < 0.6 && contrast(rgb, first.rgb) > 2.4) })) add('struck', item.n, 'an edge of the drawing runs through these words')
    }
    if (idea.move !== 'type') {
      const loud = behind(bare, page, scale).filter(({ rgb }) => rgb.every((v, i) => Math.abs(v - rgbOf(made.colors.loud)[i]) < 18)).reduce((sum, { share }) => sum + share, 0)
      if (loud > 0.12 && made.colors.loud !== made.colors.main && made.colors.loud !== made.colors.page) add('loud', 'main', 'the loud color is in too many places to be the one that calls')
    }
  }
  if (seen?.hard) add('lost', 'main', 'the drawing can hardly be seen against what is behind it', true)
  for (const [n, share] of Object.entries(covered ?? {})) if (share > 0.12) add('hidden', 'front', `the piece in front hides letters of words ${n}`, true)
  return faults
}

const STEPS = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4].flatMap((step) => (step ? [step, -step] : [step]))
/**
 * The drawing made smaller or moved so that its edge no longer runs through a list or an address: { scale, x, y } (page
 * coordinates: scale, then move) or null when it stands well, or when moving it helps too little. `mask`: the picture of the
 * drawing alone on the page's color, without words or what is behind everything. A headline may cross a drawing.
 */
export function clearOf(made, mask, { idea, design }) {
  const art = made.parts.filter((part) => part.group !== 'back')
  if (idea.move === 'type' || !art.length) return null
  const { width: W, height: H } = design.page
  // a headline may cross a drawing, and is better clear of it: together its lines count as a quarter of the small ones
  const small = made.set.items.filter((item) => item.level !== 'headline').flatMap((item) => lineBoxes(item).map((box) => ({ ...box, on: item.on === 'main' })))
  if (!small.length) return null
  const heads = made.set.items.filter((item) => item.level === 'headline').flatMap((item) => lineBoxes(item).map((box, _, all) => ({ ...box, on: item.on === 'main', part: small.length * 0.25 / all.length })))
  // how much is drawn left of and above each pixel, so that any box is four look-ups
  const { data, width: mw, height: mh } = mask, k = mw / W, page = rgbOf(made.colors.page)
  const sums = new Uint32Array((mw + 1) * (mh + 1))
  for (let y = 0; y < mh; y += 1) for (let x = 0, row = 0; x < mw; x += 1) {
    const i = (y * mw + x) * 3
    if (Math.abs(data[i] - page[0]) > 12 || Math.abs(data[i + 1] - page[1]) > 12 || Math.abs(data[i + 2] - page[2]) > 12) row += 1
    sums[(y + 1) * (mw + 1) + x + 1] = sums[y * (mw + 1) + x + 1] + row
  }
  const drawn = (x1, y1, x2, y2) => { const [a, b, c, d] = [[x1, mw], [y1, mh], [x2, mw], [y2, mh]].map(([v, most]) => Math.max(0, Math.min(most, Math.round(v * k)))); return c > a && d > b ? (sums[d * (mw + 1) + c] - sums[b * (mw + 1) + c] - sums[d * (mw + 1) + a] + sums[b * (mw + 1) + a]) / (k * k) : 0 }
  const full = art.reduce(([a, b, c, d], { full: [x1, y1, x2, y2] }) => [Math.min(a, x1), Math.min(b, y1), Math.max(c, x2), Math.max(d, y2)], [Infinity, Infinity, -Infinity, -Infinity])
  const off = [full[0] < -1, full[1] < -1, full[2] > W + 1, full[3] > H + 1]
  const inPage = ([x1, y1, x2, y2]) => Math.max(0, Math.min(W, x2) - Math.max(0, x1)) * Math.max(0, Math.min(H, y2) - Math.max(0, y1))
  const had = inPage(full)
  // the edge of the drawing through a line of words, 0 to 1 for each line; past the page's edge it is taken to go on
  const crossed = (s, x, y, boxes = [...small, ...heads]) => boxes.reduce((sum, box) => {
    const [x1, y1, x2, y2] = [(box.x - x) / s, (box.y - y) / s, (box.x + box.w - x) / s, (box.y + box.h - y) / s], all = (x2 - x1) * (y2 - y1)
    const inside = Math.max(0, Math.min(W, x2) - Math.max(0, x1)) * Math.max(0, Math.min(H, y2) - Math.max(0, y1))
    const over = Math.max(0, Math.min(full[2], x2) - Math.max(full[0], x1)) * Math.max(0, Math.min(full[3], y2) - Math.max(full[1], y1))
    const share = (drawn(x1, y1, x2, y2) + Math.max(0, over - Math.min(inside, over))) / all
    return sum + (box.part ?? 1) * (box.on ? (share > 0.98 ? 0 : share < 0.02 ? 0.6 : 1) : share < 0.02 ? 0 : share > 0.98 ? 0.1 : 1)
  }, 0) / small.length
  const now = crossed(1, 0, 0, small)
  if (now < 0.01) return null
  let best = { cost: crossed(1, 0, 0), now, to: null }
  const [cx, cy] = [(Math.max(0, full[0]) + Math.min(W, full[2])) / 2, (Math.max(0, full[1]) + Math.min(H, full[3])) / 2]
  for (const s of [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.42]) for (const dx of STEPS) for (const dy of STEPS) {
    const x = cx - s * cx + dx * W, y = cy - s * cy + dy * H, at = [full[0] * s + x, full[1] * s + y, full[2] * s + x, full[3] * s + y]
    // what ran off a side still does, what stood whole on the page still does, and most of it is still seen
    if ([at[0] < -1, at[1] < -1, at[2] > W + 1, at[3] > H + 1].some((is, i) => is !== off[i])) continue
    const seen = inPage(at) / had
    if (seen < 0.16) continue
    const cost = crossed(s, x, y) + 0.5 * (1 - Math.min(1, seen)) + 0.12 * (Math.abs(dx) + Math.abs(dy))
    if (cost < best.cost) best = { cost, now: crossed(s, x, y, small), to: { scale: s, x, y } }
  }
  return best.to && best.now < now * 0.6 ? best.to : null
}

/** How much of each piece's letters a front part takes: the picture with words, with and without it. */
export function coveredBy(withFront, without, items, page) {
  const scale = without.width / page.width
  const out = {}
  for (const item of items) {
    const ink = rgbOf(item.color)
    let letters = 0
    let lost = 0
    for (const box of lineBoxes(item)) {
      for (let y = Math.max(0, Math.floor(box.y * scale)); y < Math.min(without.height, Math.ceil((box.y + box.h) * scale)); y += 1) {
        for (let x = Math.max(0, Math.floor(box.x * scale)); x < Math.min(without.width, Math.ceil((box.x + box.w) * scale)); x += 1) {
          const i = (y * without.width + x) * 3
          if (!ink.every((v, k) => Math.abs(v - without.data[i + k]) < 40)) continue
          letters += 1
          if (!ink.every((v, k) => Math.abs(v - withFront.data[i + k]) < 40)) lost += 1
        }
      }
    }
    out[item.n] = letters ? lost / letters : 0
  }
  return out
}

/** Biggest words against smallest, times how much of the page the headline and the picture take. For ties, and when nothing looks. */
export function boldness(made, design) {
  const { items } = made.set
  const sizes = items.map((item) => item.size)
  const page = design.page.width * design.page.height
  const head = items.find((item) => item.level === 'headline')
  const main = made.parts.find((part) => part.group === 'main')
  const seen = main ? { x: Math.max(0, main.full[0]), y: Math.max(0, main.full[1]), w: Math.min(design.page.width, main.full[2]) - Math.max(0, main.full[0]), h: Math.min(design.page.height, main.full[3]) - Math.max(0, main.full[1]) } : null
  const share = Math.min(1, (area(head.ink) + (seen ? area(seen) : 0)) / page)
  return Math.min(12, Math.max(...sizes) / Math.min(...sizes)) * (0.15 + share)
}

/** How much of the main thing is on the page, 0 to 1: under seven tenths, what it is can no longer be told. No drawing: all of it. */
export function onPage(made, page) {
  const main = made.parts.find(({ group }) => group === 'main')
  if (!main?.full) return 1
  const [x1, y1, x2, y2] = main.full
  // (its note's box may be larger than it, page.mjs ordered)
  return area({ w: Math.min(x2, page.width) - Math.max(x1, 0), h: Math.min(y2, page.height) - Math.max(y1, 0) }) / Math.max(1, (x2 - x1) * (y2 - y1))
}
