// The words of a page's picture for its PDF (api/common/pdf-words.mjs), the same for a PDF made in the browser
// (ui/components/design/pageWords.mjs) and one made on the server (server/common/slate-words.mjs): which of them somebody can
// see, the order they are read in, and what they open. Each brings notes: [{ id, lines: [[run]] }], a run being a word or the
// space after it: { text, x, y, width, height, size, base, angle, letters } (base: how far below its top its letters stand; letters: where each is, lettersOf; one: only the place of the whole is known; lost: not even that; opens: markAddresses), on a page `wide` by `tall`, and says how the page is drawn.
import { finish } from '../steps.mjs'
import { readingSteps } from './reading-order.mjs'

const RIGHT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u
const ADDRESS = /^(?:https?:\/\/|www\.)[^\s]+\.[^\s]+$/i
const MAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[\p{L}]{2,}$/u
// Signs that are not drawn and only say where a word may break: with them in it nobody finds the word.
const UNDRAWN = /[\u00ad\u200b\u2060\ufeff]/g
export const readsFromRight = (text) => RIGHT.test(text)

/** The box around these runs, each turned about its own corner. */
export const around = (runs) => {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const { x, y, width, height, angle } of runs) {
    const turn = (angle * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn)
    for (const [w, h] of [[0, 0], [width, 0], [0, height], [width, height]]) {
      const px = x + w * cos - h * sin, py = y + w * sin + h * cos
      left = Math.min(left, px); right = Math.max(right, px); top = Math.min(top, py); bottom = Math.max(bottom, py)
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}
export const across = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const TURNS = 6 // at most this many pictures without some of the words
const CLEAR = 8 // letters are looked at this many dots tall, or more
const CLOSEST = 8 // and a part of the page is drawn at most this many dots to a unit
const MOST_DOTS = 10e6 // in one part
const INKED = 20, MOST_INKED = 40 // and the same two for letters that are looked at by their ink

const cornersOf = ({ x, y, width, height, cos, sin }) => [[0, 0], [width, 0], [width, height], [0, height]].map(([w, h]) => [x + w * cos - h * sin, y + w * sin + h * cos])
const inkedBy = (runs) => runs.filter((run) => run.text !== ' ' && !run.lost)
const leanOf = (angle) => { const turn = ((angle || 0) * Math.PI) / 180; return { cos: Math.cos(turn), sin: Math.sin(turn) } }

/** The box around a note's words, turned as they are. */
function turnedBox(runs) {
  const { cos, sin } = leanOf(runs[0].angle)
  const flat = around(runs.map((run) => ({ ...run, x: run.x * cos + run.y * sin, y: run.y * cos - run.x * sin, angle: (run.angle || 0) - (runs[0].angle || 0) })))
  return { x: flat.x * cos - flat.y * sin, y: flat.x * sin + flat.y * cos, width: flat.width, height: flat.height, cos, sin }
}
/** Whether two turned boxes lie over one another: no side of either has the other one wholly beyond it. */
function meet(a, b) {
  const one = (a.corners ??= cornersOf(a)), two = (b.corners ??= cornersOf(b))
  const apart = (x, y) => {
    let from = Infinity, to = -Infinity, start = Infinity, end = -Infinity
    for (let i = 0; i < 4; i += 1) {
      const p = one[i][0] * x + one[i][1] * y, q = two[i][0] * x + two[i][1] * y
      if (p < from) from = p
      if (p > to) to = p
      if (q < start) start = q
      if (q > end) end = q
    }
    return !(from < end && start < to)
  }
  return !(apart(a.cos, a.sin) || apart(-a.sin, a.cos) || apart(b.cos, b.sin) || apart(-b.sin, b.cos))
}
const A_STEP = 20000 // so many pairs are looked at in one step

/**
 * The notes by the picture that goes without their words: { turns: [[{ note, box }]], over: [note] }. Texts that lie over one another
 * are left out in turns, so the bars of a card's words never lie over those under it; over: those left after TURNS, which nobody looks for.
 */
export const wordTurns = (notes) => finish(turnSteps(notes))
export function* turnSteps(notes) {
  const turns = [], over = []
  let looked = 0
  for (const note of notes) {
    const runs = note.lines.flat(), one = { note, box: around(runs), lean: turnedBox(runs) }
    const free = (others) => { for (const other of others) { looked += 1; if (across(other.box, one.box) && meet(other.lean, one.lean)) return false } return true }
    const turn = turns.find(free)
    if (turn) turn.push(one); else if (turns.length < TURNS) turns.push([one]); else over.push(note)
    looked += runs.length
    if (looked > A_STEP) { looked = 0; yield }
  }
  return { turns, over }
}

// First a word is looked for by a bar in its place and color, as large as its line: where all of the bar is seen, nothing lies over the word. That
// costs a hundredth of its letters. A word of which less is seen is looked at again, by its own ink (inkIn).
const BAR = [1, -0.25]
const ROWS = 12 // in how many rows a bar is looked at
const STEP = 0.07 // and how far apart along them, in sizes
const SOME_DOTS = 1e5 // are looked at in one step
// What is drawn in colors of its own, as a browser decides: an emoji, a flag, a key cap, or a sign asked for as a picture (U+FE0F). A bar of one that is hardly ever behind it stands for it.
const COLORED = /\p{Emoji_Presentation}|\p{Regional_Indicator}|\u20e3|\p{Extended_Pictographic}\ufe0f/u
/** The bars of these runs: [{ angle, fill, d }], each a path to be turned by its angle about the corner; fill: null for the text's own. */
export function barsOf(runs) {
  const out = new Map(), n = (value) => Math.round(value * 100) / 100
  for (const run of inkedBy(runs)) {
    const { cos, sin } = leanOf(run.angle), fill = COLORED.test(run.text) ? '#e11d8f' : run.fill ?? null, id = `${run.angle || 0} ${fill}`
    if (!out.has(id)) out.set(id, { angle: run.angle || 0, fill, d: '' })
    out.get(id).d += `M${n(run.x * cos + run.y * sin)} ${n(run.y * cos - run.x * sin + run.base - run.size * BAR[0])}h${n(run.width)}v${n(run.size * (BAR[0] - BAR[1]))}h${n(-run.width)}z`
  }
  return [...out.values()]
}
export const lettersIn = (text) => (typeof Intl !== 'undefined' && Intl.Segmenter ? Array.from(new Intl.Segmenter().segment(text), (one) => one.segment) : Array.from(text))
/** Where a run's letters stand in it: [{ text, from, to }], shares of its width from the left. */
function lettersOf(run) {
  const own = typeof run.letters === 'function' ? run.letters() : run.letters
  if (own?.length) return own
  const all = lettersIn(run.text), right = readsFromRight(run.text), each = 1 / all.length
  return all.map((text, i) => { const at = right ? all.length - 1 - i : i; return { text, from: at * each, to: (at + 1) * each } })
}

// A letter is in the file when it is proven to be seen: more than half of its own ink is, over more than half of its height (a letter cut in two is not). One of which less is seen, more than what a cover's
// edge leaves, is left out and told. Of a word that is one piece (run.one: nobody knows where its letters stand) no more may be hidden than a dot over a letter has.
const SEEN = 0.52, EDGE = 0.15, HIDDEN = 0.004 // (of the square of the letters' size)

/** The run of these letters of a word, which stand together. */
function pieceOf(run, letters) {
  const { cos, sin } = leanOf(run.angle), left = Math.min(...letters.map(({ from }) => from)), right = Math.max(...letters.map(({ to }) => to)), wide = right - left
  return { ...run, text: letters.map(({ text }) => text).join(''), x: run.x + left * run.width * cos, y: run.y + left * run.width * sin, width: wide * run.width, letters: letters.map(({ text, from, to }) => ({ text, from: (from - left) / wide, to: (to - left) / wide })), part: true, left, right }
}
/** A word's letters in stretches of those of one kind: [[kind, run]], from the left. */
function stretches(run, letters, kindOf) {
  const out = [], kinds = letters.map(kindOf)
  for (let i = 0, start = 0; i < letters.length; i += 1) if (kinds[i + 1] !== kinds[i] || i === letters.length - 1) { out.push([kinds[i], i - start + 1 === letters.length ? run : pieceOf(run, letters.slice(start, i + 1))]); start = i + 1 }
  return out.sort(([, one], [, other]) => (one.left ?? 0) - (other.left ?? 0))
}

// (dots may be a part of a larger sheet of them: start, its first; across, how many a row of the sheet has)
const dotAt = ({ start = 0, across: row, width }, x, y) => start + y * (row ?? width) + x

/**
 * What the bars say of the words of one turn: run → 'seen' (all of its bar is), 'hidden' (nothing is: what hides it does not matter, an answer
 * under a card, an edge that cuts it off, white on white) or 'ask'. barred, bare: the dots of the page or a part of it, `scale` to a unit, with
 * the bars and without any words: { data, width, height }, 3 or 4 numbers a dot. x, y: where the part begins. crowded: runs other words may lie over (crowdedIn).
 */
export const barsIn = (...looks) => finish(barSteps(...looks))
export function* barSteps(turn, barred, bare, { scale, x: fromX = 0, y: fromY = 0 }, crowded = new Set()) {
  let looked = 0
  const out = new Map(), each = bare.each ?? bare.data.length / (bare.width * bare.height), a = barred.data, b = bare.data
  for (const { note } of turn) for (const run of inkedBy(note.lines.flat())) {
    const { cos, sin } = leanOf(run.angle), columns = Math.max(2, Math.ceil(Math.min(run.width * scale, run.width / (STEP * run.size))))
    // (from the first whole dot in it to the last: those on its edge hold as good as nothing of it)
    const tall = (BAR[0] - BAR[1]) * run.size, [side, top] = [run.width, tall].map((long) => Math.min(long / 4, 0.75 / scale))
    let shown = 0
    for (let i = 0; i < columns; i += 1) for (let j = 0; j < ROWS; j += 1) {
      const along = side + (i * (run.width - 2 * side)) / (columns - 1), down = run.base - run.size * BAR[0] + top + (j * (tall - 2 * top)) / (ROWS - 1)
      const x = Math.floor((run.x + along * cos - down * sin - fromX) * scale), y = Math.floor((run.y + along * sin + down * cos - fromY) * scale)
      if (x < 0 || y < 0 || x >= bare.width || y >= bare.height) continue
      const at = dotAt(barred, x, y) * each, to = dotAt(bare, x, y) * each
      if (Math.abs(a[at] - b[to]) + Math.abs(a[at + 1] - b[to + 1]) + Math.abs(a[at + 2] - b[to + 2]) > 18) shown += 1
    }
    // (a bar in place of an emoji is not in the color of the letters beside it, and may be in that of what is behind it)
    const colored = COLORED.test(run.text), alone = colored && lettersIn(run.text).every((letter) => COLORED.test(letter)), whole = shown === columns * ROWS
    out.set(run, whole && !crowded.has(run) && (!colored || alone) ? 'seen' : shown || colored ? 'ask' : 'hidden')
    looked += columns * ROWS
    if (looked > SOME_DOTS) { looked = 0; yield }
  }
  return out
}

/**
 * What is seen of these words by their own ink: run → { pieces, doubt }, a piece being a run of its letters that stand together ([run] when all are seen),
 * doubt: the letters left out of which something may be seen, as runs. full: the dots of the page as it is, without: the same without the words of these
 * runs' notes, alone: these words and nothing else, black on white. wide, tall: the page's own size: nothing beyond it is seen.
 */
export const inkIn = (...looks) => finish(inkSteps(...looks))
export function* inkSteps(runs, { full, without, alone }, { scale, x: fromX = 0, y: fromY = 0 }, { wide, tall }) {
  let looked = 0
  const out = new Map(), each = full.each ?? full.data.length / (full.width * full.height), a = full.data, b = without.data, c = alone.data
  for (const run of runs) {
    const { cos, sin } = leanOf(run.angle), columns = Math.max(1, Math.round(run.width * scale)), rows = Math.max(1, Math.round((BAR[0] - BAR[1]) * run.size * scale))
    if (looked > SOME_DOTS) { looked = 0; yield }
    looked += columns * rows
    const ink = new Float32Array(columns * rows), seen = new Float32Array(columns * rows)
    for (let i = 0; i < columns; i += 1) {
      for (let j = 0; j < rows; j += 1) {
        const along = ((i + 0.5) * run.width) / columns, down = run.base - run.size * BAR[0] + (j + 0.5) / scale
        const px = run.x + along * cos - down * sin, py = run.y + along * sin + down * cos, x = Math.floor((px - fromX) * scale), y = Math.floor((py - fromY) * scale)
        if (x < 0 || y < 0 || x >= alone.width || y >= alone.height) { ink[i * rows + j] = 0.1; continue }
        const own = dotAt(alone, x, y) * each, dark = 1 - (c[own] + c[own + 1] + c[own + 2]) / 765
        if (dark < 0.2) continue
        ink[i * rows + j] = dark
        if (px < 0 || py < 0 || px >= wide || py >= tall) continue
        const at = dotAt(full, x, y) * each, to = dotAt(without, x, y) * each
        if (Math.abs(a[at] - b[to]) + Math.abs(a[at + 1] - b[to + 1]) + Math.abs(a[at + 2] - b[to + 2]) > 18 * dark) seen[i * rows + j] = dark
      }
    }
    // (of the columns from..to: all the ink, what is seen of it, and over how much of its height)
    const share = (from, to) => {
      let own = 0, part = 0, high = 0, up = 0
      for (let j = 0; j < rows; j += 1) {
        let here = 0, there = 0
        for (let i = from; i < to; i += 1) { here += ink[i * rows + j]; there += seen[i * rows + j] }
        own += here; part += there
        if (here) { high += 1; if (there > 0.5 * here) up += 1 }
      }
      return { own, part, height: high ? up / high : 0 }
    }
    const { own: all, part: shown } = share(0, columns)
    if (!all || !shown) { out.set(run, { pieces: [], doubt: [] }); continue }
    if (run.one) {
      const whole = all - shown <= HIDDEN * (run.size * scale) ** 2
      out.set(run, whole ? { pieces: [run], doubt: [] } : { pieces: [], doubt: shown > EDGE * all || shown > 0.02 * (run.size * scale) ** 2 ? [run] : [] })
      continue
    }
    // (a sign that leaves no ink goes with the letter before it)
    let last = null
    const letters = lettersOf(run), kinds = letters.map((letter) => {
      const from = Math.min(columns - 1, Math.max(0, Math.round(letter.from * columns))), to = Math.min(columns, Math.max(from + 1, Math.round(letter.to * columns)))
      const { own, part, height } = share(from, to)
      if (!own && last) return last
      last = own && part > SEEN * own && height > SEEN ? 'seen' : part > EDGE * own ? 'doubt' : 'hidden'
      return last
    }), many = (kind) => kinds.filter((one) => one === kind).length
    // (a word cut through all along is not a few of its letters)
    if (many('doubt') >= many('seen')) for (const [i, kind] of kinds.entries()) if (kind === 'seen') kinds[i] = 'doubt'
    const found = stretches(run, letters, (letter) => kinds[letters.indexOf(letter)]), of = (kind) => found.filter(([one]) => one === kind).map(([, piece]) => piece)
    out.set(run, { pieces: of('seen'), doubt: of('doubt') })
  }
  return out
}

/** The note with only these pieces of its words (run → its pieces), or null when none is left. */
export function withPieces(note, there) {
  // (a space goes with what stands right against it on both its sides)
  const ends = (run, side) => { const part = there.get(run)?.at(side === 'right' ? -1 : 0); return Boolean(part) && (!part.part || (side === 'right' ? part.right > 0.999 : part.left < 0.001)) }
  const lines = note.lines.map((runs) => runs.flatMap((run, i) => (run.text !== ' ' ? there.get(run) ?? [] : ends(runs[i - 1], 'right') && ends(runs[i + 1], 'left') ? [run] : []))).filter((runs) => runs.length)
  return lines.length ? { ...note, lines } : null
}

/** The runs that words of another of these notes may lie over: the bars of one say nothing of the letters of the other. */
export const crowdedIn = (notes) => finish(crowdedSteps(notes))
const MOST_PAIRS = 4e6 // (after so many pairs the rest are taken for crowded: they are looked at by their ink, which is only slower)
export function* crowdedSteps(notes) {
  const out = new Set(), sizes = new Map()
  let looked = 0, all = 0
  for (const note of notes) {
    for (const run of note.lines.flat()) {
      if (run.text === ' ') continue
      const more = 0.15 * run.size, { cos, sin } = leanOf(run.angle)
      const lean = { ...run, x: run.x - more * cos + more * sin, y: run.y - more * sin - more * cos, width: run.width + 2 * more, height: run.height + 2 * more, cos, sin }
      const box = around([lean]), size = Math.ceil(Math.log2(Math.max(box.width, box.height, 1e-3)))
      if (!sizes.has(size)) sizes.set(size, [])
      sizes.get(size).push({ note, run, lean, box })
      looked += 10
    }
    if (looked > A_STEP) { looked = 0; yield }
  }
  // Each size has its own squares, as wide as its longest words, so a word stands in four of them at most. Larger words come first: each looks at those
  // that are there, among them only until one lies over it, but for those nothing lies over yet.
  const grids = []
  for (const size of [...sizes.keys()].sort((a, b) => b - a)) {
    const grid = { side: 2 ** size, squares: new Map() }
    grids.push(grid)
    for (const one of sizes.get(size)) {
      const over = (other) => { looked += 1; return other.note !== one.note && across(one.box, other.box) && meet(one.lean, other.lean) }
      if (all > MOST_PAIRS) { out.add(one.run); continue }
      for (const { side, squares } of grids) for (const at of squaresOf(one.box, side)) {
        const square = squares.get(at)
        if (!square) continue
        square.free = square.free.filter((other) => {
          if (out.has(other.run)) { square.crowded.push(other); return false }
          if (!over(other)) return true
          out.add(one.run); out.add(other.run); square.crowded.push(other)
          return false
        })
        if (!out.has(one.run) && square.crowded.some(over)) out.add(one.run)
      }
      for (const at of squaresOf(one.box, grid.side)) {
        if (!grid.squares.has(at)) grid.squares.set(at, { free: [], crowded: [] })
        grid.squares.get(at)[out.has(one.run) ? 'crowded' : 'free'].push(one)
      }
      looked += 10
      if (looked > A_STEP) { all += looked; looked = 0; yield }
    }
  }
  if (all > MOST_PAIRS) for (const some of sizes.values()) for (const { run } of some) out.add(run)
  return out
}
/** The squares a box stands in, none of which is smaller than the box: two each way at most. */
function squaresOf(box, side) {
  const from = (at, long) => { const first = Math.floor(at / side), last = Math.floor((at + long) / side); return first === last ? [first] : [first, last] }
  const down = from(box.y, box.height)
  return from(box.x, box.width).flatMap((x) => down.map((y) => `${x} ${y}`))
}

/** How large the page is drawn to look for its words: 2 to a unit, or as many as keep its longer side under `most`. */
const seenScale = (wide, tall, most) => Math.min(2, most / Math.max(wide, tall))
/**
 * What is drawn to look for a page's words: { views: [{ x, y, width, height, scale, notes }], over: [note] }. The page as it is, and where its
 * letters would come out under CLEAR dots, the parts of it that hold them, larger. over: notes too small or too long to be looked for.
 */
export function wordViews(notes, { wide, tall, most = 2600 }) {
  const scale = seenScale(wide, tall, most), page = [], sizes = new Map(), over = []
  for (const note of notes) {
    const runs = inkedBy(note.lines.flat()), size = Math.min(...runs.map((run) => run.size))
    if (size * scale >= CLEAR) { page.push(note); continue }
    if (!(size * CLOSEST >= CLEAR)) { over.push(note); continue }
    const about = Math.ceil(Math.log2(CLEAR / size / scale))
    if (!sizes.has(about)) sizes.set(about, [])
    sizes.get(about).push({ note, box: around(runs), size })
  }
  const views = page.length ? [{ x: 0, y: 0, width: dots(wide, scale), height: dots(tall, scale), scale, notes: page }] : [], small = partsOf([...sizes.values()], { clear: CLEAR, most, within: { wide, tall } })
  return { views: [...views, ...small.views], over: [...over, ...small.over] }
}
const dots = (long, at) => Math.ceil(long * at - 1e-6) / at // (whole dots: a part is drawn exactly at its scale)
/** The parts of a page that hold these notes ([[{ note, box, size }]], each list of about one size), their letters `clear` dots tall. within: the page, which a part does not leave. */
function partsOf(sizes, { clear, most, within = null }) {
  const views = [], over = []
  // (by the piece of the page they stand in: as much of it as is drawn as large as the page is)
  const parts = sizes.flatMap((some) => {
    const side = (most * Math.min(...some.map(({ size }) => size))) / clear, pieces = new Map()
    for (const one of some) {
      const piece = [one.box.x + one.box.width / 2, one.box.y + one.box.height / 2].map((middle) => Math.floor(middle / side)).join(' ')
      if (pieces.has(piece)) pieces.get(piece).push(one); else pieces.set(piece, [one])
    }
    return [...pieces.values()]
  })
  for (const part of parts) {
    const at = clear / Math.min(...part.map(({ size }) => size)), more = 2 / at
    let x = Math.min(...part.map(({ box }) => box.x)) - more, y = Math.min(...part.map(({ box }) => box.y)) - more
    let right = Math.max(...part.map(({ box }) => box.x + box.width)) + more, bottom = Math.max(...part.map(({ box }) => box.y + box.height)) + more
    if (within) { x = Math.max(0, x); y = Math.max(0, y); right = Math.min(within.wide, right); bottom = Math.min(within.tall, bottom) }
    const width = dots(right - x, at), height = dots(bottom - y, at)
    if (width * height * at * at > MOST_DOTS) over.push(...part.map(({ note }) => note)); else views.push({ x, y, width, height, scale: at, notes: part.map(({ note }) => note) })
  }
  return { views, over }
}
/** What is drawn to look at words again by their ink: { views, over } as wordViews has them, of these notes. asked: note → its runs in question. */
export function inkViews(asked) {
  const sizes = new Map(), over = []
  for (const [note, runs] of asked) {
    const size = Math.min(...runs.map((run) => run.size))
    if (!(size * MOST_INKED >= INKED)) { over.push(note); continue }
    const about = Math.ceil(Math.log2(size))
    if (!sizes.has(about)) sizes.set(about, [])
    sizes.get(about).push({ note, box: around(runs), size })
  }
  const found = partsOf([...sizes.values()], { clear: INKED, most: 1600 })
  return { views: found.views, over: [...over, ...found.over] }
}

/**
 * The notes with only the words that are seen, in their order: { notes, doubt }. draw(notes, view, how): the dots of this view (wordViews, inkViews): how 'bars', with
 * the bars of these notes' words in place of all words; 'without', the page as it is but these notes' words; 'alone', nothing but these words, black on white.
 */
export async function seenWords(notes, { draw, wide, tall, most }) {
  const { views, over } = wordViews(notes, { wide, tall, most }), crowded = crowdedIn(notes), there = new Map(), asked = new Map()
  let doubt = over.length > 0
  const inTurn = async (view, first, look) => {
    const base = await draw([], view, first), { turns, over: late } = wordTurns(view.notes)
    doubt ||= late.length > 0
    for (const turn of turns) await look(turn, turn.map(({ note }) => note), base)
  }
  for (const view of views) await inTurn(view, 'bars', async (turn, some, bare) => { sorted(turn, barsIn(turn, await draw(some, view, 'bars'), bare, view, crowded), { there, asked }) })
  const again = inkViews(asked)
  doubt ||= again.over.length > 0
  for (const view of again.views) await inTurn(view, 'without', async (turn, some, full) => {
    const looks = { full, without: await draw(some, view, 'without'), alone: await draw(some, view, 'alone') }
    for (const [run, found] of inkIn(some.flatMap((note) => asked.get(note)), looks, view, { wide, tall })) { there.set(run, found.pieces); doubt ||= found.doubt.length > 0 }
  })
  return { notes: notes.flatMap((note) => withPieces(note, there) ?? []), doubt }
}
/** Puts what the bars say (barsIn) where it belongs: there: run → its pieces; asked: note → the runs to be looked at again. */
export function sorted(turn, said, { there, asked }) {
  for (const { note } of turn) {
    const runs = inkedBy(note.lines.flat()), open = runs.filter((run) => said.get(run) === 'ask')
    for (const run of runs) if (said.get(run) === 'seen') there.set(run, [run])
    if (open.length) asked.set(note, open)
  }
}

/** What a run of words opens when it is an address itself, or null. */
export function addressIn(run) {
  let said = run.replace(/^[(<[{"'“‘„‚«‹（「『【《、，]+/u, '')
  // (a closing bracket stays with the address that opens it)
  for (let end = said.at(-1); said && /[)>\]}"'”’“‘»›.,;:!?…。、，；：！？）」』】》|*–—]/u.test(end) && !(end === ')' && said.split('(').length === said.split(')').length); end = said.at(-1)) said = said.slice(0, -1)
  // (two addresses with no space between them open neither)
  if (/[,;|]\s*(?:https?:\/\/|www\.)/i.test(said)) return null
  return MAIL.test(said) ? `mailto:${said}` : ADDRESS.test(said) ? (/^https?:/i.test(said) ? said : `https://${said}`) : null
}
/**
 * Says of a note's runs which address they open as the note's text has it: run.opens = { url, of } (of: how many runs it stands in, one a line), null for a
 * run that is only a part of an address or of which that is not known. text: the note's own, or undefined when nobody knows it. → lines
 */
export function markAddresses(lines, text) {
  const words = lines.flatMap((runs) => runs.filter((run) => run.text !== ' ')), same = (one, other) => one.toLowerCase() === other.toLowerCase()
  const said = typeof text === 'string' ? text.split(/\s+/).filter(Boolean) : []
  // The text's words and the runs, side by side from the first: a word that is broken over lines stands in several runs. Only so is it known
  // what belongs together (a word at a line's end and the first of the next may read like an address that stands elsewhere).
  let at = 0
  for (const word of said) {
    const runs = [words[at]]
    let whole = words[at]?.text ?? ''
    while (whole.length < word.length && words[at + runs.length]) { runs.push(words[at + runs.length]); whole += runs.at(-1).text }
    if (!same(whole, word)) break
    const url = addressIn(word), opens = url ? { url, of: runs.length } : null
    for (const run of runs) if (run.opens === undefined) run.opens = opens
    at += runs.length
  }
  // (lines that are not in the text's order, as one read from the right: a run that is a whole address, and the only one that reads so)
  const others = new Set(said.filter(addressIn))
  for (const run of words.slice(at)) {
    if (run.opens !== undefined) continue
    const found = [...others].filter((word) => same(word, run.text))
    if (found.length === 1) run.opens = { url: addressIn(found[0]), of: 1 }
    else if (addressIn(run.text) && (said.length || lines.length > 1)) run.opens = null
  }
  return lines
}
/** The address a note opens, by its options, or null. */
export const noteAddress = ({ link } = {}) => (link?.show && link.type === 'url' && typeof link.data === 'string' ? link.data.trim() : null)

/** What each run of a note's words opens: run → an address or null. (An address is opened where all of it is seen.) */
function openedIn({ lines }) {
  const whole = new Map()
  for (const { opens, part } of lines.flat()) if (opens && !part) whole.set(opens, (whole.get(opens) ?? 0) + 1)
  return (run) => (run.url !== undefined ? run.url : run.part || run.opens === null ? null : run.opens ? (whole.get(run.opens) === run.opens.of ? run.opens.url : null) : addressIn(run.text))
}

const INKY = [0.05, 0.175, 0.3, 0.425, 0.66] // where nearly every letter has ink, in sizes above its feet
/** Which of these sheets holds the most of this run's ink, or -1. */
export function sheetOf(run, sheets) {
  const { cos, sin } = leanOf(run.angle), held = sheets.map(() => 0)
  for (let i = 0; i < 8 * INKY.length; i += 1) {
    const along = ((Math.floor(i / INKY.length) + 0.5) * run.width) / 8, down = run.base - run.size * INKY[i % INKY.length], x = run.x + along * cos - down * sin, y = run.y + along * sin + down * cos
    const at = sheets.findIndex((sheet) => x >= sheet.x && x < sheet.x + sheet.width && y >= sheet.y && y < sheet.y + sheet.height)
    if (at >= 0) held[at] += 1
  }
  const most = Math.max(...held)
  return most ? held.indexOf(most) : -1
}
/** The sheets this run lies on. */
export const sheetsUnder = (run, sheets) => { const box = around([run]); return sheets.flatMap((sheet, i) => (across(box, sheet) ? [i] : [])) }
/**
 * A picture cut into sheets (boxes on it, side by side): its notes on each of them, measured from the sheet's corner. The words are looked
 * for on the whole picture, so a letter that a cut goes through is seen, and stands once: on the sheet that holds more of it.
 */
export function cutToSheets(notes, sheets) {
  const out = sheets.map(() => [])
  for (const note of notes) {
    const opened = openedIn(note), lines = note.lines.map((runs) => {
      const parts = runs.map((run) => {
        if (run.text === ' ') return []
        const under = sheetsUnder(run, sheets), url = opened(run)
        return (under.length < 2 ? [[under[0] ?? -1, run]] : run.one ? [[sheetOf(run, sheets), run]] : stretches(run, lettersOf(run), (letter) => sheetOf(pieceOf(run, [letter]), sheets))).map(([at, one]) => [at, { ...one, url }])
      })
      // (a space goes with the words beside it when they are on one sheet)
      return runs.flatMap((run, i) => (run.text !== ' ' ? parts[i] : parts[i - 1]?.at(-1)?.[0] === parts[i + 1]?.[0]?.[0] && parts[i + 1]?.length ? [[parts[i + 1][0][0], run]] : []))
    })
    for (const [i, sheet] of sheets.entries()) {
      const mine = lines.map((line) => line.filter(([at]) => at === i).map(([, run]) => ({ ...run, x: run.x - sheet.x, y: run.y - sheet.y }))).filter((line) => line.length)
      if (mine.length) out[i].push({ ...note, lines: mine })
    }
  }
  return out
}

/** The notes' words and links for picturesToPdf, in the order they are read, as steps (steps.mjs). place: where the picture lies on the sheet, in points. */
export function* wordSteps(notes, { wide, tall, place, linkOf = () => null }) {
  const blocks = notes.map((note) => ({ ...around(note.lines.flat()), note, line: Math.min(...note.lines.map((runs) => around(runs).height)), right: readsFromRight(note.lines.flat().map((run) => run.text).join('')) }))
  const share = [place.width / wide, place.height / tall]
  const words = [], links = [], area = ({ x, y, width, height }) => ({ x: place.x + x * share[0], y: place.y + y * share[1], width: width * share[0], height: height * share[1] })
  for (const { note } of yield* readingSteps(blocks, { room: wide / 100 })) {
    const own = note.id === null ? null : linkOf(note.id)
    if (own) links.push({ url: own, ...area(around(note.lines.flat())) })
    const opened = openedIn(note)
    for (const runs of note.lines) for (const run of runs) {
      const there = own ? null : opened(run)
      if (there) links.push({ url: there, ...area(around([run])) })
      const text = run.text.replace(UNDRAWN, '')
      if (text) words.push({ text, angle: run.angle, size: run.size * share[1], ...area(run) })
    }
  }
  return { words, links }
}
export const laidWords = (notes, page) => finish(wordSteps(notes, page))
