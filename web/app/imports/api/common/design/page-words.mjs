// The words of a page's picture for its PDF (api/common/pdf-words.mjs), the same for a PDF made in the browser
// (ui/components/design/pageWords.mjs) and one made on the server (server/common/slate-words.mjs): which of them somebody can
// see, the order they are read in, and what they open. Each brings notes: [{ id, lines: [[run]] }], a run being a word or the
// space after it: { text, x, y, width, height, size, base, angle, letters } (base: how far below its top its letters stand; letters: where each is, lettersOf; family: its font, when that is known; one: only the place of the whole is known; lost: not even that, or it lies under its own note's words; opens: markAddresses), on a page `wide` by `tall`, and says how the page is drawn.
import { finish } from '../steps.mjs'
import { readingSteps } from './reading-order.mjs'

const RIGHT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u
const ADDRESS = /^(?:https?:\/\/|www\.)[^\s]+\.[^\s]+$/i
const MAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[\p{L}]{2,}$/u
// Signs that are not drawn (where a word may break, which way it reads, one asked for as a picture): nobody sees them, nobody finds a word with them
// in it, and a text could be written in them alone. Only what joins or parts letters in writing that is joined, and what makes one emoji of several, stays.
const UNDRAWN = /[\p{Default_Ignorable_Code_Point}\ufff9-\ufffb\u2800]+/gu
const JOINED = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}\p{Script=Myanmar}]/u
const PICTURED = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u20e3#*0-9]/u
const FLAGS = new Set(['gbeng', 'gbsct', 'gbwls'].map((name) => String.fromCodePoint(...Array.from(name, (letter) => 0xe0000 + letter.charCodeAt(0)), 0xe007f)))
/** A text without the signs in it that are not drawn. */
const drawnText = (text) => text.replace(UNDRAWN, (signs, at) => {
  const before = Array.from(text.slice(Math.max(0, at - 2), at)).at(-1) ?? '', after = at + signs.length < text.length
  if (/^[\u200c\u200d]$/.test(signs) && after && JOINED.test(before)) return signs
  if (/^(?:[\ufe0e\ufe0f]|\ufe0f?\u200d)$/.test(signs) && PICTURED.test(before) && (after || !signs.endsWith('\u200d'))) return signs
  return before === '\u{1f3f4}' && FLAGS.has(signs) ? signs : ''
})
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

// How far a word's ink may reach past its box, in sizes: a little in most fonts, more in those with swings and with accents on accents, and
// nobody knows how far where a sign's own width is not known. (scripts/words-reach.test.mjs asks every letter of every font we have.)
const SWINGS = /cinzel|great vibes|kaushan|rock salt|unifraktur|yellowtail|permanent marker|caveat|fraunces/i
const TALL = /[\u01fa\u01fb\u1ea4-\u1ed7\u1f00-\u1fff\u203f-\u2044\u2050-\u2054\u2215\ua670-\ua67f\ue000-\uf8ff\ufb00-\ufb06\p{M}]/u
export function reachOf({ text, family = '', lost }) {
  if (lost === true) return 4
  const heaped = text.match(/\p{M}{2,}/gu)
  return TALL.test(text) ? 0.8 + (heaped ? 0.2 * Math.max(...heaped.map((marks) => marks.length)) : 0) : SWINGS.test(family) ? 0.62 : 0.3
}
/** The box all of a word's ink is in. */
export function inkBox(run) {
  const more = reachOf(run) * run.size, { cos, sin } = leanOf(run.angle)
  return { ...run, x: run.x - more * cos + more * sin, y: run.y - more * sin - more * cos, width: run.width + 2 * more, height: Math.max(run.height, 1.25 * run.size) + 2 * more, cos, sin }
}

const FILLED = /[\u2190-\u2bff\u{1f000}-\u{1faff}\u{12000}-\u{12fff}]/u // blocks, arrows and signs that may fill all of their line
/**
 * Says of a note's own words which of them other words of the same note lie over (a line of small letters under one of large ones, or lines set into
 * one another): such a word is `lost`, as neither its bar nor its ink can be told from theirs. A line is drawn over those before it; letters of about
 * one size are thin beside one another, and hide none until their lines are half as far apart as they are tall. → lines
 */
export function markOwnOver(lines) {
  const flat = lines.map((runs) => runs.filter((run) => run.text !== ' ').map((run) => {
    const { cos, sin } = leanOf(run.angle), foot = run.y * cos - run.x * sin + run.base, left = run.x * cos + run.y * sin, filled = COLORED.test(run.text) || FILLED.test(run.text) || TALL.test(run.text)
    return { run, left, right: left + run.width, top: foot - 0.5 * run.size, foot, over: foot - (filled ? 1.2 : 0.76) * run.size, under: foot + (filled ? 0.4 : 0.25) * run.size, near: filled ? null : foot - 0.5 * run.size }
  })).filter((runs) => runs.length)
  const lineOver = flat.map((runs) => Math.min(...runs.map(({ over }) => over)))
  // (from the last line up, the highest that any line after it reaches: most notes are done with that)
  let highest = Infinity
  for (let i = flat.length - 2; i >= 0; i -= 1) {
    highest = Math.min(highest, lineOver[i + 1])
    if (highest >= Math.max(...flat[i].map(({ foot }) => foot))) continue
    for (const one of flat[i]) for (let j = i + 1; j < flat.length && !one.run.lost; j += 1) if (lineOver[j] < one.foot && flat[j].some((other) => (other.near !== null && other.run.size < 1.5 * one.run.size ? other.near : other.over) < one.foot && other.under > one.top && other.left < one.right && one.left < other.right)) one.run.lost = 'under'
  }
  return lines
}

/**
 * The notes by the picture that goes without their words: { turns: [[{ note, box }]], over: [note] }. Texts that lie over one another
 * are left out in turns, so the bars of a card's words never lie over those under it; over: those left after TURNS, which nobody looks for.
 */
export const wordTurns = (notes, how) => finish(turnSteps(notes, how))
/** inked: by where the letters' ink may be, not their bars: a letter that is taken away with those it lies over would seem to be under nothing. */
export function* turnSteps(notes, { inked = false } = {}) {
  const turns = [], over = []
  let looked = 0
  for (const note of notes) {
    const own = note.lines.flat(), runs = own.map(framed), one = { note, box: around(runs), lean: turnedBox(runs) }, ink = inked ? inkedBy(own).map(inkBox) : runs
    const wide = inked && ink.length ? { box: around(ink), lean: turnedBox(ink) } : one
    one.wide = wide
    const touch = (a, b) => across(a.box, b.box) && meet(a.lean, b.lean)
    const free = (others) => { for (const other of others) { looked += 1; if (touch(other.wide, one) || (inked && touch(one.wide, other))) return false } return true }
    const turn = turns.find(free)
    if (turn) turn.push(one); else if (turns.length < TURNS) turns.push([one]); else over.push(note)
    looked += runs.length
    if (looked > A_STEP) { looked = 0; yield }
  }
  return { turns, over }
}

// First a word is looked for by a bar in its place and color, as large as its line: where all of the bar is seen, nothing lies over the word, not even
// a strip over its minus. That
// costs a hundredth of its letters. A word of which less is seen is looked at again, by its own ink (inkIn).
const BAR = [1, -0.25]
const THIN = 0.02 // how fine a sign is at the least, in sizes: a bar is looked at as closely, or dot for dot
const SHADE = 0.1 // a dot that differs by a tenth less than the next has something over it
const SOME_DOTS = 1e5 // are looked at in one step
// What is drawn in colors of its own, as a browser decides: an emoji, a flag, a key cap, or a sign asked for as a picture (U+FE0F). A bar of one that is hardly ever behind it stands for it.
// One asked for as a letter (U+FE0E) has the words' color.
const COLORED = /\p{Emoji_Presentation}(?!\ufe0e)|\p{Regional_Indicator}|\ufe0f\u20e3|[#*0-9]\u20e3|\p{Extended_Pictographic}\ufe0f/u
/**
 * Where a word's bar lies: the box of its line, and as much more as its own ink reaches past that (run.past: { left, right, up, down } in sizes): a quote mark that leans, a
 * low underscore. from: where it begins along the word, top: how far below the word's corner.
 */
function frameOf(run) {
  const { left = 0, right = 0, up = 0, down = 0 } = run.past ?? {}
  return { from: -left * run.size, wide: run.width + (left + right) * run.size, top: run.base - run.size * (BAR[0] + up), tall: (BAR[0] - BAR[1] + up + down) * run.size }
}
const framed = (run) => {
  if (!run.past) return run
  const { cos, sin } = leanOf(run.angle), { from, wide, top, tall } = frameOf(run)
  return { ...run, x: run.x + from * cos - top * sin, y: run.y + from * sin + top * cos, width: wide, height: tall }
}
/** What a word's ink reaches past its line's box, as run.past has it, or null when that is hardly anything. */
export function pastBox({ left = 0, right = 0, up = 0, down = 0 }) {
  const past = Object.fromEntries(Object.entries({ left, right, up, down }).map(([side, far]) => [side, far > 0.01 ? Math.min(4, far + 0.02) : 0]))
  return Object.values(past).some(Boolean) ? past : null
}
/** The bars of these runs: [{ angle, fill, d }], each a path to be turned by its angle about the corner; fill: null for the text's own. */
export function barsOf(runs) {
  const out = new Map(), n = (value) => Math.round(value * 100) / 100
  for (const run of inkedBy(runs)) {
    const { cos, sin } = leanOf(run.angle), { from, wide, top, tall } = frameOf(run), fill = COLORED.test(run.text) ? '#e11d8f' : run.fill ?? null, id = `${run.angle || 0} ${fill}`
    if (!out.has(id)) out.set(id, { angle: run.angle || 0, fill, d: '' })
    out.get(id).d += `M${n(run.x * cos + run.y * sin + from)} ${n(run.y * cos - run.x * sin + top)}h${n(wide)}v${n(tall)}h${n(-wide)}z`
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
const CELL = 0.05 // in sizes
const strengths = new WeakMap() // run → { cell, columns, much }: how much its bar differs from what is behind it, the most in each cell of it
/** The most a run's letters differ from what is behind them where they are seen, near a place in the run, or 0 where that is not known. */
function strengthAt(own, along, down) {
  if (!own) return 0
  const { cell, columns, much } = own, rows = much.length / columns, i = Math.floor(along / cell), j = Math.floor(down / cell)
  let most = 0
  for (let x = Math.max(0, i - 1); x <= Math.min(columns - 1, i + 1); x += 1) for (let y = Math.max(0, j - 1); y <= Math.min(rows - 1, j + 1); y += 1) most = Math.max(most, much[x * rows + y])
  return most
}
/**
 * Whether nothing lies over the dots a bar covers in part, by how much of each it covers: where a page is looked over small, a dot at the end of an address is
 * all in them. muchAt(x, y): how much a dot differs from the page without the bar.
 */
function edgeSeen(run, { cos, sin, scale, fromX, fromY }, muchAt) {
  const { from, wide, top, tall } = frameOf(run), long = [wide * scale, tall * scale], one = Math.max(Math.abs(cos), Math.abs(sin)), other = Math.min(Math.abs(cos), Math.abs(sin)), both = one + other
  const startX = (run.x + from * cos - top * sin - fromX) * scale, startY = (run.y + from * sin + top * cos - fromY) * scale
  // (the part of a dot on the inner side of a line `far` from its middle)
  const inside = (far) => {
    const at = far + both / 2
    if (at <= 0) return 0
    if (at >= both) return 1
    return at < other ? (at * at) / (2 * one * other) : at <= one ? (at - other / 2) / one : 1 - (both - at) ** 2 / (2 * one * other)
  }
  const dotOf = (u, v) => [Math.floor(startX + u * cos - v * sin), Math.floor(startY + u * sin + v * cos)]
  const partOf = ([x, y]) => {
    const [right, down] = [x + 0.5 - startX, y + 0.5 - startY], at = [right * cos + down * sin, down * cos - right * sin]
    return at.reduce((all, far, n) => all * Math.max(0, inside(far) + inside(long[n] - far) - 1), 1)
  }
  const within = long.map((all) => Math.min(all / 2, 0.51 * both + 0.5))
  const seen = (u, v) => {
    const dot = dotOf(u, v), part = partOf(dot)
    if (part < 0.2) return true
    const like = dotOf(...[u, v].map((at, n) => Math.max(within[n], Math.min(long[n] - within[n], at)))), whole = partOf(like)
    // (how much of a dot is covered is drawn to about a quarter of a row)
    return whole > 0.5 && muchAt(...dot) >= ((0.9 * part - 0.15) * muchAt(...like)) / whole
  }
  // (in a word that leans two rows of dots lie at its edge, and not one below the other)
  const [step, depths] = other < 1e-3 ? [1, [0.01]] : [0.5, [0.01, 0.75]]
  for (const [n, all] of long.entries()) for (let i = 0; i <= Math.ceil(all / step); i += 1) {
    const at = Math.min(i * step, all - 0.01)
    for (const deep of depths) for (const side of [deep, long[1 - n] - deep]) if (!(n ? seen(side, at) : seen(at, side))) return false
  }
  return true
}
const REDS = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)/i
/** A color as three numbers, or null: one written as #rgb, #rrggbb or rgb(). */
function numbersOf(color) {
  if (typeof color !== 'string') return null
  const hex = /^#(?:([\da-f])([\da-f])([\da-f])[\da-f]?|([\da-f]{2})([\da-f]{2})([\da-f]{2})(?:[\da-f]{2})?)$/i.exec(color)
  if (hex) return hex.slice(1).filter(Boolean).map((part) => Number.parseInt(part.length > 1 ? part : part + part, 16))
  return REDS.exec(color)?.slice(1).map(Number) ?? null
}
export const barsIn = (...looks) => finish(barSteps(...looks))
export function* barSteps(turn, barred, bare, { scale, x: fromX = 0, y: fromY = 0 }, crowded = new Set()) {
  let looked = 0
  const out = new Map(), each = bare.each ?? bare.data.length / (bare.width * bare.height), a = barred.data, b = bare.data
  const muchAt = (x, y) => {
    if (x < 0 || y < 0 || x >= bare.width || y >= bare.height) return 0
    const at = dotAt(barred, x, y) * each, to = dotAt(bare, x, y) * each
    return Math.abs(a[at] - b[to]) + Math.abs(a[at + 1] - b[to + 1]) + Math.abs(a[at + 2] - b[to + 2])
  }
  for (const { note } of turn) for (const run of inkedBy(note.lines.flat())) {
    const { cos, sin } = leanOf(run.angle), { from, wide, top: start, tall } = frameOf(run)
    // (from the first whole dot in it to the last; those on its edge: edgeSeen)
    const [side, top] = [wide, tall].map((long) => Math.min(long / 4, (1.01 * (Math.abs(cos) + Math.abs(sin))) / scale))
    const step = Math.max(1, THIN * run.size * scale), [columns, rows] = [wide - 2 * side, tall - 2 * top].map((long) => Math.max(1, Math.ceil((long * scale) / step)))
    const ways = [cos, sin].map((way) => [(way * (wide - 2 * side) * scale) / columns, (way * (tall - 2 * top) * scale) / rows]), first = [from + side, start + top]
    const startX = (run.x + first[0] * cos - first[1] * sin - fromX) * scale, startY = (run.y + first[0] * sin + first[1] * cos - fromY) * scale, before = new Float64Array(rows + 1)
    // (a dot that something lies over in part differs less from the page without the bar than the dot beside it, whatever color that thing has)
    const cell = Math.max(CELL * run.size, 2 / scale), cells = [wide, tall].map((long) => Math.floor(long / cell) + 1), most = new Uint16Array(cells[0] * cells[1])
    const cellOf = (at, all, inset, long) => Math.floor((inset + (at * (long - 2 * inset)) / all) / cell), downs = Array.from({ length: rows + 1 }, (_, j) => cellOf(j, rows, top, tall))
    let shown = 0, even = true
    for (let i = 0; i <= columns; i += 1) for (let j = 0, last = 0, own = cellOf(i, columns, side, wide) * cells[1]; j <= rows; j += 1) {
      const much = muchAt(Math.floor(startX + i * ways[0][0] - j * ways[1][1]), Math.floor(startY + i * ways[1][0] + j * ways[0][1]))
      if (much > 18) shown += 1; else even = false
      if (even && ((j && Math.abs(much - last) > SHADE * Math.max(much, last)) || (i && Math.abs(much - before[j]) > SHADE * Math.max(much, before[j])))) even = false
      last = much; before[j] = much
      if (much > most[own + downs[j]]) most[own + downs[j]] = much
    }
    // (a bar in place of an emoji is not in the color of the letters beside it, and may be in that of what is behind it)
    const colored = COLORED.test(run.text), alone = colored && lettersIn(run.text).every((letter) => COLORED.test(letter)), whole = even && edgeSeen(run, { cos, sin, scale, fromX, fromY }, muchAt)
    if (!colored) strengths.set(run, { cell, columns: cells[0], much: most, crowded: crowded.has(run) })
    out.set(run, whole && !crowded.has(run) && (!colored || alone) ? 'seen' : shown || colored ? 'ask' : 'hidden')
    looked += columns * rows + 32 * (wide + tall) * scale
    if (looked > SOME_DOTS) { looked = 0; yield }
  }
  return out
}

/**
 * What is seen of these words by their own ink: run → { pieces, doubt }, a piece being a run of its letters that stand together ([run] when all are seen),
 * doubt: the letters left out of which something may be seen, as runs. full: the dots of the page as it is, without: the same without the words of these
 * runs' notes, alone: these words and nothing else, black on white. wide, tall: the page's own size: nothing beyond it is seen.
 */
/** The strokes of a word's ink, dots that touch: { of: which one each dot is in (0: none), much: how much ink each has }. */
function strokesOf(ink, rows) {
  const of = new Int32Array(ink.length), much = [0], waiting = []
  let most = 0
  for (const one of ink) if (one > most) most = one
  const around = (at, use) => {
    const row = at % rows
    for (const side of [at - rows, at, at + rows]) for (let j = Math.max(0, row - 1); j <= Math.min(rows - 1, row + 1); j += 1) { const next = side - row + j; if (next !== at && next >= 0 && next < ink.length) use(next) }
  }
  for (let from = 0; from < ink.length; from += 1) {
    if (of[from] || !(ink[from] > most / 2)) continue
    const own = much.push(0) - 1
    of[from] = own; waiting.push(from)
    while (waiting.length) { const at = waiting.pop(); much[own] += ink[at]; around(at, (next) => { if (!of[next] && ink[next] > most / 2) { of[next] = own; waiting.push(next) } }) }
  }
  // (the faint dots at a stroke's edge are its own)
  for (let at = 0; at < ink.length; at += 1) if (ink[at] && !(ink[at] > most / 2)) { let own = 0; around(at, (next) => { if (of[next] && ink[next] > most / 2) own = of[next] }); of[at] = own; much[own] += ink[at] }
  return { of, much }
}
export const inkIn = (...looks) => finish(inkSteps(...looks))
export function* inkSteps(runs, { full, without, alone }, { scale, x: fromX = 0, y: fromY = 0 }, { wide, tall }) {
  let looked = 0
  const out = new Map(), each = full.each ?? full.data.length / (full.width * full.height), a = full.data, b = without.data, c = alone.data
  for (const run of runs) {
    const { cos, sin } = leanOf(run.angle), { from: start, wide: long, top, tall: high } = frameOf(run), columns = Math.max(1, Math.round(long * scale)), rows = Math.max(1, Math.round(high * scale))
    if (looked > SOME_DOTS) { looked = 0; yield }
    looked += columns * rows
    const strength = strengths.get(run), paint = strength?.crowded ? numbersOf(run.color ?? run.fill) : null, ink = new Float32Array(columns * rows), seen = new Float32Array(columns * rows), cut = [], faint = []
    // (its bar was looked at without the other words that it may stand on)
    const onOthers = (x, y) => {
      let most = 0
      if (paint) for (let i = Math.max(0, x - 2); i <= Math.min(without.width - 1, x + 2); i += 1) for (let j = Math.max(0, y - 2); j <= Math.min(without.height - 1, y + 2); j += 1) { const at = dotAt(without, i, j) * each; most = Math.max(most, Math.abs(b[at] - paint[0]) + Math.abs(b[at + 1] - paint[1]) + Math.abs(b[at + 2] - paint[2])) }
      return most
    }
    for (let i = 0; i < columns; i += 1) {
      for (let j = 0; j < rows; j += 1) {
        const along = start + ((i + 0.5) * long) / columns, down = top + (j + 0.5) / scale
        const px = run.x + along * cos - down * sin, py = run.y + along * sin + down * cos, x = Math.floor((px - fromX) * scale), y = Math.floor((py - fromY) * scale)
        if (x < 0 || y < 0 || x >= alone.width || y >= alone.height) { ink[i * rows + j] = 0.1; continue }
        const own = dotAt(alone, x, y) * each, dark = 1 - (c[own] + c[own + 1] + c[own + 2]) / 765
        if (dark < 0.2) { if (dark > 0.04) faint.push(i * rows + j); continue }
        ink[i * rows + j] = dark
        if (px < 0 || py < 0 || px >= wide || py >= tall) continue
        const at = dotAt(full, x, y) * each, to = dotAt(without, x, y) * each
        const much = Math.abs(a[at] - b[to]) + Math.abs(a[at + 1] - b[to + 1]) + Math.abs(a[at + 2] - b[to + 2])
        // (a card just over a minus lets a little of it through on the dots at its edge: there it differs by less than what is seen does)
        const whole = dark * Math.min(strengthAt(strength, along - start, down - top), strength?.crowded ? onOthers(x, y) : Infinity)
        if (!(much > 18 * dark && much + 6 > (1 - (run.one ? 0.75 : 0.6) * dark) * whole)) continue
        seen[i * rows + j] = dark
        if (much < 0.9 * whole) cut.push([i * rows + j, much / whole])
      }
    }
    // (a dot the edge of a card goes through, beside one that is covered, counts for as much as shows of it: a stroke two dots wide would seem half seen by a hair of it)
    for (const [at, shows] of cut) if ([at - rows, at + rows, at % rows ? at - 1 : -1, (at + 1) % rows ? at + 1 : -1].some((next) => ink[next] >= 0.2 && !seen[next])) seen[at] *= shows
    // (of the columns from..to: all the ink, what is seen of it, and over how much of its height; not: strokes that are another letter's)
    const share = (from, to, not = null) => {
      let own = 0, part = 0, high = 0, up = 0
      for (let j = 0; j < rows; j += 1) {
        let here = 0, there = 0
        for (let i = from; i < to; i += 1) if (!not?.has(strokes.of[i * rows + j])) { here += ink[i * rows + j]; there += seen[i * rows + j] }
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
    // (all of its ink is seen, and none is too fine for this look: then no letter of it lies under anything, however close they stand)
    const clear = shown > all - 0.01 && !faint.some((at) => ![-rows, 0, rows].some((side) => [-1, 0, 1].some((up) => ink[at + side + up])))
    const strokes = strokesOf(ink, rows)
    strokes.shown = strokes.much.map(() => 0)
    for (let at = 0; at < seen.length; at += 1) if (seen[at]) strokes.shown[strokes.of[at]] += seen[at]
    let last = null
    // (what reaches past the word's box is of its first letter or its last)
    const at = (share) => (share < 0.001 ? 0 : share > 0.999 ? columns : Math.round(((share * run.width - start) * columns) / long))
    const letters = lettersOf(run), kinds = letters.map((letter) => {
      const from = Math.min(columns - 1, Math.max(0, at(letter.from))), to = Math.min(columns, Math.max(from + 1, at(letter.to)))
      // (a letter that leans or stands close reaches over the next one's place, where a dot under a card would seem to be seen by it)
      const here = new Map()
      for (let at = from * rows; at < to * rows; at += 1) if (strokes.of[at]) here.set(strokes.of[at], (here.get(strokes.of[at]) ?? 0) + ink[at])
      const others = new Set([...here].filter(([one, much]) => much < 0.5 * strokes.much[one]).map(([one]) => one)), all = share(from, to), alone = others.size ? share(from, to, others) : all
      const joined = alone.own < 0.3 * all.own, { own, part, height } = joined ? all : alone
      // (a whole stroke of it under a card, or much of another's that may be joined to it: nobody knows whether it is seen)
      const under = all.own - all.part - own + part > EDGE * all.own || [...here].some(([one, much]) => much >= 0.5 * strokes.much[one] && much > 0.003 * (run.size * scale) ** 2 && strokes.shown[one] < EDGE * strokes.much[one])
      // (a space inside a word goes with the letter before it)
      if (!own && last && !letter.text.trim()) return last
      // (a sign of which nothing is found, or no more than a neighbor's end: its own ink is too fine for this look, or is somewhere else)
      if (own && clear) return (last = 'seen')
      if (!own || (joined && own < (/[\p{L}\p{Nd}]/u.test(letter.text) ? 0.02 : 0.04) * (run.size * scale) ** 2)) return (last = 'doubt')
      // (a stroke that goes on in the letter beside it may be two signs that touch, one of them under a card: all of it is to be seen)
      const shared = [...here].some(([one, much]) => much > 0.2 * own && much < 0.9 * strokes.much[one])
      last = part > (joined || shared ? 0.9 : SEEN) * own && height > SEEN && !under ? 'seen' : part > EDGE * own ? 'doubt' : 'hidden'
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
      const lean = inkBox(run), own = { ...run, ...leanOf(run.angle) }, box = around([lean]), size = Math.ceil(Math.log2(Math.max(box.width, box.height, 1e-3)))
      if (!sizes.has(size)) sizes.set(size, [])
      sizes.get(size).push({ note, run, lean, own, box })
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
      const over = (other) => { looked += 1; return other.note !== one.note && across(one.box, other.box) && (meet(one.lean, other.own) || meet(one.own, other.lean)) }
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
    sizes.get(about).push({ note, box: around(runs.map(framed)), size })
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
    sizes.get(about).push({ note, box: around(runs.map(framed)), size })
  }
  const found = partsOf([...sizes.values()], { clear: INKED, most: 1600 })
  return { views: found.views, over: [...over, ...found.over] }
}

/**
 * The notes with only the words that are seen, in their order: { notes, over, left }: over, the words nobody could look for, left, those left out of which something may be seen. draw(notes, view, how): the dots of this view (wordViews, inkViews): how 'bars', with
 * the bars of these notes' words in place of all words; 'without', the page as it is but these notes' words; 'alone', nothing but these words, black on white.
 */
export async function seenWords(notes, { draw, wide, tall, most }) {
  const { views, over } = wordViews(notes, { wide, tall, most }), crowded = crowdedIn(notes), there = new Map(), asked = new Map()
  const wordsOf = (them) => them.flatMap(({ lines }) => inkedBy(lines.flat())), missed = [...wordsOf(over), ...wordsOf(notes).filter((run) => run.lost)], doubts = []
  const inTurn = async (view, first, look) => {
    const base = await draw([], view, first), { turns, over: late } = wordTurns(view.notes, { inked: first !== 'bars' })
    missed.push(...wordsOf(late))
    for (const turn of turns) await look(turn, turn.map(({ note }) => note), base)
  }
  for (const view of views) await inTurn(view, 'bars', async (turn, some, bare) => { sorted(turn, barsIn(turn, await draw(some, view, 'bars'), bare, view, crowded), { there, asked }) })
  const again = inkViews(asked)
  missed.push(...again.over.flatMap((note) => asked.get(note)))
  for (const view of again.views) await inTurn(view, 'without', async (turn, some, full) => {
    const looks = { full, without: await draw(some, view, 'without'), alone: await draw(some, view, 'alone') }
    for (const [run, found] of inkIn(some.flatMap((note) => asked.get(note)), looks, view, { wide, tall })) { there.set(run, found.pieces); doubts.push(...found.doubt) }
  })
  return { notes: notes.flatMap((note) => withPieces(note, there) ?? []), over: missed, left: doubts }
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

/** The box around the frames of a picture's sheets. */
export function wholeOf(pages) {
  const x = Math.min(...pages.map(({ frame }) => frame.x)), y = Math.min(...pages.map(({ frame }) => frame.y))
  return { x, y, width: Math.max(...pages.map(({ frame }) => frame.x + frame.width)) - x, height: Math.max(...pages.map(({ frame }) => frame.y + frame.height)) - y }
}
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
      const text = drawnText(run.text)
      if (text) words.push({ text, angle: run.angle, size: run.size * share[1], ...area(run) })
    }
  }
  return { words, links }
}
export const laidWords = (notes, page) => finish(wordSteps(notes, page))

/** The pages of a list, as they are said: "2, 5 to 9 and 4 more", the pages counted. */
export function pagesSaid(pages) {
  const runs = []
  for (const page of pages) { if (runs.at(-1)?.[1] === page - 1) runs.at(-1)[1] = page; else runs.push([page, page]) }
  const names = runs.slice(0, 5).map(([from, to]) => (from === to ? `${from}` : to === from + 1 ? `${from}, ${to}` : `${from} to ${to}`))
  const more = runs.slice(5).reduce((sum, [from, to]) => sum + to - from + 1, 0)
  return `${names.join(', ')}${more ? ` and ${more} more` : ''}`
}
/**
 * What a PDF says of its pages whose words (without: their numbers, of so many pages), or some of them (partly), are only in their picture, '' when every page has them:
 * a file nobody can search or hear read is never handed over in silence, nor one that a word or a letter was left out of because it could be covered.
 */
export function pictureLine({ without = [], partly = [] }, pages) {
  const where = (some) => (some.length === pages ? 'in this PDF' : `on page${some.length > 1 ? 's' : ''} ${pagesSaid(some)}`), cannot = 'part of the picture: they cannot be selected, searched or read aloud.'
  return [without.length && `The words ${where(without)} are ${cannot}`, partly.length && `Some words or letters ${where(partly)} could be partly covered, so they are only ${cannot}`].filter(Boolean).join(' ')
}

// A page of a slate's file holds at most this many words and spaces; one with more has its picture alone. Laying a page's words out
// and writing them down is one piece of work each, and this many take a server some 40 ms; other requests have their turn between pages.
export const MOST_WORDS = 20_000
// A slate cut into more tiles than this goes without them: every look at a tile reads the whole large slate again.
export const MOST_TILES_WITH_WORDS = 12
