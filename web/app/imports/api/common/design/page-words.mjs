// The words of a page's picture for its PDF (api/common/pdf-words.mjs), the same for a PDF made in the browser
// (ui/components/design/pageWords.mjs) and one made on the server (server/common/slate-words.mjs): which of them somebody can
// see, the order they are read in, and what they open. Each brings notes: [{ id, lines: [[run]] }], a run being a word or the
// space after it: { text, x, y, width, height, size, base, angle, letters } (base: how far below its top its letters stand; letters: where each is, lettersOf; one: only the place of the whole is known; lost: not even that; opens: markAddresses), on a page `wide` by `tall`, and says how the page is drawn.
import { finish } from '../steps.mjs'
import { readingSteps } from './reading-order.mjs'

const RIGHT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u
const ADDRESS = /^(?:https?:\/\/|www\.)[^\s]+\.[^\s]+$/i
const MAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[\p{L}]{2,}$/u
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
  const one = cornersOf(a), two = cornersOf(b)
  return [[a.cos, a.sin], [-a.sin, a.cos], [b.cos, b.sin], [-b.sin, b.cos]].every(([x, y]) => {
    const along = (corners) => corners.map(([px, py]) => px * x + py * y), first = along(one), second = along(two)
    return Math.min(...first) < Math.max(...second) && Math.min(...second) < Math.max(...first)
  })
}

/**
 * The notes by the picture that goes without their words: { turns: [[{ note, box }]], over: [note] }. Texts that lie over one another
 * are left out in turns, so the bars of a card's words never lie over those under it; over: those left after TURNS, which nobody looks for.
 */
export function wordTurns(notes) {
  const turns = [], over = []
  for (const note of notes) {
    const runs = note.lines.flat(), one = { note, box: around(runs), lean: turnedBox(runs) }
    const turn = turns.find((others) => !others.some((other) => across(other.box, one.box) && meet(other.lean, one.lean)))
    if (turn) turn.push(one); else if (turns.length < TURNS) turns.push([one]); else over.push(note)
  }
  return { turns, over }
}

// In place of its letters a word is drawn as a bar in their color, from this far above their feet to this far, in sizes: nearly every
// letter has ink there, no other line of its note does, and nothing has to be told apart from a neighbor's ink. It costs a hundredth of them.
const BAR = [0.55, 0.05]
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u
/** The bars of these runs: [{ angle, fill, d }], each a path to be turned by its angle about the corner; fill: null for the text's own. */
export function barsOf(runs) {
  const out = new Map(), n = (value) => Math.round(value * 100) / 100
  for (const run of inkedBy(runs)) {
    // (an emoji has its own colors: a bar of one that is hardly ever behind it)
    const { cos, sin } = leanOf(run.angle), fill = EMOJI.test(run.text) ? '#e11d8f' : run.fill ?? null, id = `${run.angle || 0} ${fill}`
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

// A letter is in the file when it is proven to be seen: most of its share of the bar is. One of which less is seen, more than what a
// cover's edge leaves, is left out and told; of a word that is one piece (run.one: nobody knows where its letters stand) all is to be seen.
const SEEN = 0.6, WHOLE = 0.97
const told = (some, of) => some > Math.max(1, 0.15 * of) // (in columns of dots)

/**
 * What is seen of a word: { pieces, doubt }, a piece being a run of its letters that stand together: [run] when all are, [] when none is.
 * barred, bare: the dots with its bar and without. doubt: whether a letter was left out of which something may be seen.
 */
function piecesOf(run, barred, bare, { x: fromX, y: fromY, scale }) {
  const { cos, sin } = leanOf(run.angle), each = bare.data.length / (bare.width * bare.height), columns = Math.min(600, Math.max(1, Math.round(run.width * scale)))
  const rows = [0.25, 0.5, 0.75].map((part) => run.base - run.size * (BAR[0] - (BAR[0] - BAR[1]) * part)), there = new Uint16Array(columns + 1)
  for (let i = 0; i < columns; i += 1) {
    const along = ((i + 0.5) * run.width) / columns
    let inked = 0
    for (const down of rows) {
      const x = Math.floor((run.x + along * cos - down * sin - fromX) * scale), y = Math.floor((run.y + along * sin + down * cos - fromY) * scale)
      if (x < 0 || y < 0 || x >= bare.width || y >= bare.height) continue
      const at = (y * bare.width + x) * each, a = barred.data, b = bare.data
      if (Math.abs(a[at] - b[at]) + Math.abs(a[at + 1] - b[at + 1]) + Math.abs(a[at + 2] - b[at + 2]) > 18) inked += 1
    }
    there[i + 1] = there[i] + (inked > 1 ? 1 : 0)
  }
  if (there[columns] === columns) return { pieces: [run], doubt: false }
  if (!there[columns]) return { pieces: [], doubt: false }
  if (run.one) return there[columns] >= WHOLE * columns ? { pieces: [run], doubt: false } : { pieces: [], doubt: told(there[columns], columns) }
  let doubt = false
  const letters = lettersOf(run).map((letter) => {
    const from = Math.min(columns - 1, Math.max(0, Math.round(letter.from * columns))), to = Math.min(columns, Math.max(from + 1, Math.round(letter.to * columns)))
    const some = there[to] - there[from], seen = some >= SEEN * (to - from)
    doubt ||= !seen && told(some, to - from)
    return { ...letter, seen }
  })
  const pieces = []
  for (let i = 0; i < letters.length; i += 1) {
    if (!letters[i].seen) continue
    const start = i
    while (letters[i + 1]?.seen) i += 1
    const some = letters.slice(start, i + 1), left = Math.min(...some.map(({ from }) => from)), right = Math.max(...some.map(({ to }) => to))
    pieces.push(some.length === letters.length ? run : { ...run, text: some.map(({ text }) => text).join(''), x: run.x + left * run.width * cos, y: run.y + left * run.width * sin, width: (right - left) * run.width, letters: null, part: true, left, right })
  }
  return { pieces: pieces.sort((one, other) => (one.left ?? 0) - (other.left ?? 0)), doubt }
}

/**
 * The notes of one turn with only the words that are seen: { seen: [[note, the same with fewer words]], doubt }. What hides a word does
 * not matter (an answer under a card, an edge that cuts it off, white on white): the page is drawn once without any words, and once with
 * a bar for each word of this turn where its letters stand, under whatever lies over them; of a word whose bar changes nothing, nothing is
 * in the file. barred, bare: the dots of the page or a part of it, `scale` to a unit, with the bars and without: { data, width, height },
 * 3 or 4 numbers a dot. x, y: where the part begins. doubt: whether a letter was left out that may be seen.
 */
export function seenIn(turn, barred, bare, { scale, x = 0, y = 0 }) {
  let doubt = false
  const seen = turn.map(({ note }) => {
    const there = new Map()
    for (const run of inkedBy(note.lines.flat())) { const look = piecesOf(run, barred, bare, { x, y, scale }); there.set(run, look.pieces); doubt ||= look.doubt }
    // (a space goes with what stands right against it on both its sides)
    const ends = (run, side) => { const part = there.get(run)?.at(side === 'right' ? -1 : 0); return Boolean(part) && (!part.part || (side === 'right' ? part.right > 0.999 : part.left < 0.001)) }
    return [note, { ...note, lines: note.lines.map((runs) => runs.flatMap((run, i) => (run.text !== ' ' ? there.get(run) ?? [] : ends(runs[i - 1], 'right') && ends(runs[i + 1], 'left') ? [run] : []))).filter((runs) => runs.length) }]
  }).filter(([, { lines }]) => lines.length)
  return { seen, doubt }
}

/** How large the page is drawn to look for its words: 2 to a unit, or as many as keep its longer side under `most`. */
const seenScale = (wide, tall, most) => Math.min(2, most / Math.max(wide, tall))
/**
 * What is drawn to look for a page's words: { views: [{ x, y, width, height, scale, notes }], over: [note] }. The page as it is, and where its
 * letters would come out under CLEAR dots, the parts of it that hold them, larger. over: notes too small or too long to be looked for.
 */
export function wordViews(notes, { wide, tall, most = 2600 }) {
  const scale = seenScale(wide, tall, most), page = [], sizes = new Map(), over = [], dots = (long, at) => Math.ceil(long * at - 1e-6) / at // (whole dots: a part is drawn exactly at its scale)
  for (const note of notes) {
    const runs = inkedBy(note.lines.flat()), size = Math.min(...runs.map((run) => run.size))
    if (size * scale >= CLEAR) { page.push(note); continue }
    if (!(size * CLOSEST >= CLEAR)) { over.push(note); continue }
    const about = Math.ceil(Math.log2(CLEAR / size / scale))
    if (!sizes.has(about)) sizes.set(about, [])
    sizes.get(about).push({ note, box: around(runs), size })
  }
  // (notes of about one size, by the piece of the page they stand in: as much of it as is drawn as large as the page is)
  const small = [...sizes.values()].flatMap((some) => {
    const side = (most * Math.min(...some.map(({ size }) => size))) / CLEAR, pieces = new Map()
    for (const one of some) {
      const piece = [one.box.x + one.box.width / 2, one.box.y + one.box.height / 2].map((middle) => Math.floor(middle / side)).join(' ')
      if (pieces.has(piece)) pieces.get(piece).push(one); else pieces.set(piece, [one])
    }
    return [...pieces.values()]
  })
  const views = page.length ? [{ x: 0, y: 0, width: dots(wide, scale), height: dots(tall, scale), scale, notes: page }] : []
  for (const part of small) {
    const at = CLEAR / Math.min(...part.map(({ size }) => size)), more = 2 / at
    const x = Math.max(0, Math.min(...part.map(({ box }) => box.x)) - more), y = Math.max(0, Math.min(...part.map(({ box }) => box.y)) - more)
    const right = Math.min(wide, Math.max(...part.map(({ box }) => box.x + box.width)) + more), bottom = Math.min(tall, Math.max(...part.map(({ box }) => box.y + box.height)) + more)
    const width = dots(right - x, at), height = dots(bottom - y, at)
    if (width * height * at * at > MOST_DOTS) over.push(...part.map(({ note }) => note)); else views.push({ x, y, width, height, scale: at, notes: part.map(({ note }) => note) })
  }
  return { views, over }
}

/** The notes with only the words that are seen, in their order: { notes, doubt }. draw(notes, view): the dots of this view (wordViews) with the bars of these notes' words in place of all words. */
export async function seenWords(notes, { draw, wide, tall, most }) {
  const { views, over } = wordViews(notes, { wide, tall, most }), kept = new Map()
  let doubt = over.length > 0
  for (const view of views) {
    const bare = await draw([], view), { turns, over: left } = wordTurns(view.notes)
    doubt ||= left.length > 0
    for (const turn of turns) {
      const found = seenIn(turn, await draw(turn.map(({ note }) => note), view), bare, view)
      doubt ||= found.doubt
      for (const [note, words] of found.seen) kept.set(note, words)
    }
  }
  return { notes: notes.filter((note) => kept.has(note)).map((note) => kept.get(note)), doubt }
}

/** What a run of words opens when it is an address itself, or null. */
export function addressIn(run) {
  let said = run.replace(/^[(<"'“‘]+/u, '')
  // (a closing bracket stays with the address that opens it)
  for (let end = said.at(-1); said && /[)>"'”’.,;:!?]/u.test(end) && !(end === ')' && said.split('(').length === said.split(')').length); end = said.at(-1)) said = said.slice(0, -1)
  return MAIL.test(said) ? `mailto:${said}` : ADDRESS.test(said) ? (/^https?:/i.test(said) ? said : `https://${said}`) : null
}
/**
 * Says of a note's runs which address they open as the note's text has it: run.opens = { url, of } (of: how many runs it stands in, one a line), null for a
 * run that is only a part of an address. text: the note's own, or undefined when nobody knows it. → lines
 */
export function markAddresses(lines, text) {
  const words = lines.map((runs) => runs.filter((run) => run.text !== ' ')), whole = new Map()
  if (typeof text === 'string') for (const word of text.split(/\s+/)) if (addressIn(word)) whole.set(word.toLowerCase(), addressIn(word))
  for (const [i, runs] of words.entries()) for (const [n, run] of runs.entries()) {
    if (run.opens !== undefined) continue
    let found = whole.has(run.text.toLowerCase()) ? [run] : null
    // (broken at the end of its line, it goes on as the first word of the next)
    if (n === runs.length - 1) for (let on = i + 1, said = run.text.toLowerCase(), all = [run]; on < words.length && words[on][0]; on += 1) {
      said += words[on][0].text.toLowerCase(); all = [...all, words[on][0]]
      if (whole.has(said)) found = all
      if (words[on].length > 1 || ![...whole.keys()].some((word) => word.startsWith(said))) break
    }
    if (found) { const opens = { url: whole.get(found.map(({ text: some }) => some.toLowerCase()).join('')), of: found.length }; for (const one of found) one.opens = opens } else if (lines.length > 1 && addressIn(run.text)) run.opens = null
  }
  return lines
}
/** The address a note opens, by its options, or null. */
export const noteAddress = ({ link } = {}) => (link?.show && link.type === 'url' && typeof link.data === 'string' ? link.data.trim() : null)

/** The notes' words and links for picturesToPdf, in the order they are read, as steps (steps.mjs). place: where the picture lies on the sheet, in points. */
export function* wordSteps(notes, { wide, tall, place, linkOf = () => null }) {
  const blocks = notes.map((note) => ({ ...around(note.lines.flat()), note, line: Math.min(...note.lines.map((runs) => around(runs).height)), right: readsFromRight(note.lines.flat().map((run) => run.text).join('')) }))
  const share = [place.width / wide, place.height / tall]
  const words = [], links = [], area = ({ x, y, width, height }) => ({ x: place.x + x * share[0], y: place.y + y * share[1], width: width * share[0], height: height * share[1] })
  for (const { note } of yield* readingSteps(blocks, { room: wide / 100 })) {
    const own = note.id === null ? null : linkOf(note.id)
    if (own) links.push({ url: own, ...area(around(note.lines.flat())) })
    // (an address is opened where all of it is seen)
    const whole = new Map()
    for (const { opens, part } of note.lines.flat()) if (opens && !part) whole.set(opens, (whole.get(opens) ?? 0) + 1)
    for (const runs of note.lines) for (const run of runs) {
      const there = own || run.part || run.opens === null ? null : run.opens ? (whole.get(run.opens) === run.opens.of ? run.opens.url : null) : addressIn(run.text)
      if (there) links.push({ url: there, ...area(around([run])) })
      words.push({ text: run.text, angle: run.angle, size: run.size * share[1], ...area(run) })
    }
  }
  return { words, links }
}
export const laidWords = (notes, page) => finish(wordSteps(notes, page))
