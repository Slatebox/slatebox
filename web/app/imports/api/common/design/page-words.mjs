// The words of a page's picture for its PDF (api/common/pdf-words.mjs), the same for a PDF made in the browser
// (ui/components/design/pageWords.mjs) and one made on the server (server/common/slate-words.mjs): which of them somebody can
// see, the order they are read in, and what they open. Each brings notes: [{ id, lines: [[run]] }], a run being a word or the
// space after it: { text, x, y, width, height, size, base, angle, letters } (base: how far below its top its letters stand; letters: where each is, lettersOf; about: whether its width is only a guess), on a page `wide` by `tall`, and says how the page is drawn.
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
const inkedBy = (runs) => runs.filter((run) => run.text !== ' ')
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
 * are left out in turns, so the words of a card never speak for what is under it; over: those left after TURNS, which nobody looks for.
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

/** Whether a point lies in this run's own box, `more` wider on each side; from, to: how far down of it, when not the whole box. */
const holds = (run, more, from = -Infinity, to = Infinity) => {
  const { cos, sin } = leanOf(run.angle)
  return (px, py) => { const x = px - run.x, y = py - run.y, along = x * cos + y * sin, down = y * cos - x * sin; return along > -more && down > Math.max(-more, from) && along < run.width + more && down < Math.min(run.height + more, to) }
}
/** Where a run's letters stand, across its lines: the feet of them, and the band above those that every letter has ink in. */
const feetOf = ({ x, y, angle, base }) => { const { cos, sin } = leanOf(angle); return y * cos - x * sin + base }
const BAND = [0.5, 0.15]
/** Whether nothing of a word on another line comes into the band of this one: a letter is at most as tall as its size, and a quarter hangs below its feet. */
function clearOf(run, other) {
  const down = feetOf(other) - feetOf(run)
  return run.angle === other.angle && (down > 0 ? down >= other.size - run.size * BAND[1] : -down >= other.size * 0.25 + run.size * BAND[0])
}
const GAP = 0.7 // a word with a stretch this many of its sizes long without any ink is looked at letter by letter
export const lettersIn = (text) => (typeof Intl !== 'undefined' && Intl.Segmenter ? Array.from(new Intl.Segmenter().segment(text), (one) => one.segment) : Array.from(text))
/** Where a run's letters stand in it: [{ text, from, to }], shares of its width from the left. */
function lettersOf(run) {
  const own = typeof run.letters === 'function' ? run.letters() : run.letters
  if (own?.length) return own
  const all = lettersIn(run.text), right = readsFromRight(run.text), each = 1 / all.length
  return all.map((text, i) => { const at = right ? all.length - 1 - i : i; return { text, from: at * each, to: (at + 1) * each } })
}

/**
 * How much of these runs (a word, or a whole line in a script that writes no spaces) is in the picture: it is another one without them.
 * Only dots whose middle is in their box count, and none where a word of another line or note that went with them may have its ink (one
 * beside it is a whole space away). b: the dots without them, null for white ones. → { found: 'yes', 'no', or 'maybe' when there is more than a sliver of ink in the box and all of it
 * may be another's; own, all: how much ink stands along it, from its left; each: how long one of these steps is, in units }.
 */
function inPicture(runs, others, a, b, { x: fromX = 0, y: fromY = 0, scale }) {
  const box = around(runs), data = a.data.length / (a.width * a.height), mine = runs.map((run) => holds(run, 0)), [first] = runs, { cos, sin } = leanOf(first.angle)
  const left = Math.max(0, Math.floor((box.x - fromX) * scale)), top = Math.max(0, Math.floor((box.y - fromY) * scale))
  const right = Math.min(a.width, Math.ceil((box.x + box.width - fromX) * scale)), bottom = Math.min(a.height, Math.ceil((box.y + box.height - fromY) * scale))
  const size = Math.min(...runs.map((run) => run.size)), step = Math.max(1, Math.floor((size * scale) / 24)) // (large letters are looked at a dot in so many)
  const area = (runs.reduce((sum, { width, height }) => sum + width * height, 0) * scale * scale) / step ** 2, enough = Math.max(1, Math.min(area, (3 * size * size * scale * scale) / step ** 2) / 60)
  const each = step / scale, long = Math.ceil(alongOf(first, runs.at(-1)).to / each) + 1, own = new Uint32Array(long), all = new Uint32Array(long)
  let near = null, bands = null, mineSeen = 0, allSeen = 0
  for (let y = top; y < bottom; y += step) for (let x = left; x < right; x += step) {
    const i = (y * a.width + x) * data
    if (b ? Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) <= 18 : a.data[i] + a.data[i + 1] + a.data[i + 2] >= 747) continue
    const px = fromX + (x + 0.5) / scale, py = fromY + (y + 0.5) / scale
    if (!mine.some((inside) => inside(px, py))) continue
    const at = Math.min(long - 1, Math.max(0, Math.floor(((px - first.x) * cos + (py - first.y) * sin) / each)))
    allSeen += 1; all[at] += 1
    // (a letter's ink goes a little past its own box: a leaning f, a stroke, half a dot)
    near ??= others().map((run) => ({ inks: holds(run, run.size * 0.1 + 1.5 / scale), clear: runs.every((one) => clearOf(one, run)) }))
    if (near.length) {
      bands ??= runs.map((run) => holds(run, 0, run.base - run.size * BAND[0], run.base - run.size * BAND[1]))
      const band = bands.some((inside) => inside(px, py))
      if (near.some(({ inks, clear }) => !(clear && band) && inks(px, py))) continue
    }
    mineSeen += 1; own[at] += 1
  }
  return { found: mineSeen >= enough ? 'yes' : allSeen >= Math.max(3, area / 20) ? 'maybe' : 'no', own, all, each }
}
/** Where a run lies along the line another one begins. */
const alongOf = (first, run) => { const { cos, sin } = leanOf(first.angle), from = (run.x - first.x) * cos + (run.y - first.y) * sin; return { from, to: from + run.width } }

/** Whether a stretch of a word shows no ink: a part of it may be covered. */
function gapped(runs, { own, each }) {
  const least = (GAP * Math.min(...runs.map((run) => run.size))) / each
  let bare = 0
  for (const ink of own) { bare = ink ? 0 : bare + 1; if (bare >= least) return true }
  return false
}
const NEAR = 0.6 // how far a letter may stand from where it is taken to be, in sizes, in a font whose widths are not known (run.about)

/**
 * The letters of a word that are seen, when a part of it is covered: { parts: Map(run → its pieces), doubt }, a piece being a run of the
 * letters that stand together, doubt whether a letter was left out that may be seen. seen, alone: the ink along the word (inPicture) on its page, and of the word drawn by itself. A letter is seen where
 * about as much of its ink is on the page as elsewhere in the word; one without ink (a blank) goes with those on both its sides.
 */
function partsOf(runs, seen, alone) {
  const size = Math.min(...runs.map((run) => run.size)), { each } = seen, long = seen.own.length
  let first = 0, last = long - 1
  while (first < last && !alone.own[first]) first += 1
  while (last > first && !alone.own[last]) last -= 1
  const end = alongOf(runs[0], runs.at(-1)).to, guessed = runs.some((run) => run.about)
  // (a guessed width is set right by where the ink begins and ends)
  const placed = guessed ? (at) => first * each + (at / end) * (last + 1 - first) * each : (at) => at
  const share = (a, b) => {
    let ink = 0, there = 0
    const from = Math.max(0, Math.round(a / each)), to = Math.min(long, Math.max(from + 1, Math.round(b / each)))
    for (let i = from; i < to; i += 1) { ink += alone.own[i]; there += Math.min(alone.own[i], seen.own[i]) }
    return ink ? { ink, share: there / ink } : null
  }
  const letters = runs.flatMap((run) => {
    const start = alongOf(runs[0], run).from
    return lettersOf(run).map((letter, i) => { const a = placed(start + letter.from * run.width), b = placed(start + letter.to * run.width); return { ...letter, run, i, a, b, ...share(a, b) } })
  }).sort((one, other) => one.a - other.a || one.b - other.b)
  const most = Math.max(0, ...letters.map((letter) => (letter.ink > 1 ? letter.share : 0))) || 1, off = NEAR * size
  const enough = (one) => !one || one.share >= most * 0.75
  let doubt = false
  for (const letter of letters) {
    letter.seen = letter.ink ? enough(letter) : null
    // (where a letter is only taken to be there, one right beside what is covered may be covered itself)
    if (letter.seen && letter.run.about && !(enough(share(letter.a - off, letter.a)) && enough(share(letter.b, letter.b + off)))) { letter.seen = false; doubt = true }
  }
  letters.forEach((letter, i) => {
    if (letter.seen !== null) return
    const before = letters.slice(0, i).findLast((one) => one.ink), after = letters.slice(i).find((one) => one.ink)
    letter.goes = (before ?? after)?.seen !== false && (after ?? before)?.seen !== false
  })
  const parts = new Map()
  for (const run of runs) {
    const { cos, sin } = leanOf(run.angle), mine = letters.filter((letter) => letter.run === run).sort((one, other) => one.i - other.i), pieces = []
    for (let i = 0; i < mine.length; i += 1) {
      if (!(mine[i].seen ?? mine[i].goes)) continue
      const start = i
      while (mine[i + 1] && (mine[i + 1].seen ?? mine[i + 1].goes)) i += 1
      const some = mine.slice(start, i + 1), left = Math.min(...some.map(({ from }) => from)), right = Math.max(...some.map(({ to }) => to))
      pieces.push(some.length === mine.length ? run : { ...run, text: some.map(({ text }) => text).join(''), x: run.x + left * run.width * cos, y: run.y + left * run.width * sin, width: (right - left) * run.width, letters: null, part: true, left, right })
    }
    parts.set(run, pieces.sort((one, other) => (one.left ?? 0) - (other.left ?? 0)))
  }
  return { parts, doubt }
}

/** A line's words, each with what is written against it without a space (an emoji, a mark after it): they are looked at together. */
function wordsOf(runs) {
  const out = []
  runs.forEach((run, i) => { if (run.text === ' ') return; if (i && runs[i - 1].text !== ' ') out.at(-1).push(run); else out.push([run]) })
  return out
}

/**
 * The notes of one turn with only the words that are seen: { seen: [[note, the same with fewer words]], doubt, ask }. What hides a word
 * does not matter (an answer under a card, an edge that cuts it off, white on white): the page is drawn once more without its words,
 * and what changes nothing where it stands is not in the file. whole, without: the dots of the page or a part of it, `scale` to a unit,
 * with and without the words of this turn: { data, width, height }, 3 or 4 numbers a dot. x, y: where the part begins. doubt: whether
 * a word was left out that may be seen.
 * ask: null, or, when a part of a word may be covered, { notes, take(alone) }: the notes it is in, whose words are drawn once by
 * themselves, black on white, at the same place (alone: those dots, or null when they did not come) → { seen, doubt } of these notes.
 */
export function seenIn(turn, whole, without, { wide, tall, scale, x = 0, y = 0 }) {
  let doubt = false
  const reach = (runs) => { const box = around(runs), more = 3 / scale + Math.max(...runs.map(({ size }) => size)) * 0.2; return { x: box.x - more, y: box.y - more, width: box.width + 2 * more, height: box.height + 2 * more } }
  // (a space goes with what stands right against it on both its sides)
  const left = (note, there) => {
    const ends = (run, side) => { const part = there.get(run)?.at(side === 'right' ? -1 : 0); return Boolean(part) && (!part.part || (side === 'right' ? part.right > 0.999 : part.left < 0.001)) }
    return [note, { ...note, lines: note.lines.map((runs) => runs.flatMap((run, i) => (run.text !== ' ' ? there.get(run) ?? [] : ends(runs[i - 1], 'right') && ends(runs[i + 1], 'left') ? [run] : []))).filter((runs) => runs.length) }]
  }
  const some = (all) => all.filter(([, { lines }]) => lines.length), looked = turn.map(({ note, box }) => {
    let beside = null
    const lined = note.lines.map(wordsOf), words = lined.flat(), boxes = new Map(words.map((word) => [word, around(word)]))
    const nextTo = (word, line) => () => {
      if (!beside) { const nearby = reach(note.lines.flat()); beside = turn.filter((other) => other.note !== note && across(other.box, nearby)).flatMap((other) => inkedBy(other.note.lines.flat())) }
      const close = reach(word)
      return [...lined.filter((one) => one !== line).flat().filter((other) => across(boxes.get(other), close)).flat(), ...beside.filter((run) => across(around([run]), close))]
    }
    const there = new Map(), open = []
    for (const line of lined) for (const word of line) {
      // (a word the page's edge cuts through its middle is not one anybody reads; a line without spaces is read as far as it goes)
      const at = boxes.get(word), cx = at.x + at.width / 2, cy = at.y + at.height / 2
      if (!(cx > 0 && cy > 0 && cx < wide && cy < tall) && Math.max(at.width, at.height) < 6 * word[0].size) continue
      const others = nextTo(word, line), look = inPicture(word, others, whole, without, { x, y, scale })
      if (look.found === 'maybe') doubt = true
      if (look.found !== 'yes') continue
      if (gapped(word, look)) open.push({ word, others, look }); else for (const run of word) there.set(run, [run])
    }
    return { note, there, open }
  })
  const asked = looked.filter(({ open }) => open.length)
  const take = (alone) => {
    let unsure = !alone
    const words = asked.map(({ note, there, open }) => {
      if (alone) for (const { word, others, look } of open) {
        const { parts, doubt: here } = partsOf(word, look, inPicture(word, others, alone, null, { x, y, scale }))
        unsure ||= here
        for (const [run, pieces] of parts) there.set(run, pieces)
      }
      return left(note, there)
    })
    return { seen: some(words), doubt: unsure }
  }
  return { seen: some(looked.filter(({ open }) => !open.length).map(({ note, there }) => left(note, there))), doubt, ask: asked.length ? { notes: asked.map(({ note }) => note), take } : null }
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
  // (notes of about one size, by the piece of the page they stand in: as much of it as is drawn as large as the page is)
  const small = [...sizes.values()].flatMap((some) => {
    const side = (most * Math.min(...some.map(({ size }) => size))) / CLEAR, pieces = new Map()
    for (const one of some) {
      const piece = [one.box.x + one.box.width / 2, one.box.y + one.box.height / 2].map((middle) => Math.floor(middle / side)).join(' ')
      if (pieces.has(piece)) pieces.get(piece).push(one); else pieces.set(piece, [one])
    }
    return [...pieces.values()]
  })
  const views = page.length ? [{ x: 0, y: 0, width: wide, height: tall, scale, notes: page }] : []
  for (const part of small) {
    const at = CLEAR / Math.min(...part.map(({ size }) => size)), more = 2 / at
    const x = Math.max(0, Math.min(...part.map(({ box }) => box.x)) - more), y = Math.max(0, Math.min(...part.map(({ box }) => box.y)) - more)
    const right = Math.min(wide, Math.max(...part.map(({ box }) => box.x + box.width)) + more), bottom = Math.min(tall, Math.max(...part.map(({ box }) => box.y + box.height)) + more)
    // (whole dots: the part is drawn exactly at its scale)
    const width = Math.ceil((right - x) * at) / at, height = Math.ceil((bottom - y) * at) / at
    if (width * height * at * at > MOST_DOTS) over.push(...part.map(({ note }) => note)); else views.push({ x, y, width, height, scale: at, notes: part.map(({ note }) => note) })
  }
  return { views, over }
}

/** The notes with only the words that are seen, in their order: { notes, doubt }. draw(without, view): the dots of this view (wordViews) without the words of these notes. alone(notes, view): with their words and nothing else, black on white. */
export async function seenWords(notes, { draw, alone, wide, tall, most }) {
  const { views, over } = wordViews(notes, { wide, tall, most }), kept = new Map()
  let doubt = over.length > 0
  for (const view of views) {
    const whole = await draw([], view), { turns, over: left } = wordTurns(view.notes)
    doubt ||= left.length > 0
    for (const turn of turns) {
      const found = seenIn(turn, whole, await draw(turn.map(({ note }) => note), view), { ...view, wide, tall })
      const rest = found.ask?.take(await alone(found.ask.notes, view))
      doubt ||= found.doubt || Boolean(rest?.doubt)
      for (const [note, words] of [...found.seen, ...(rest?.seen ?? [])]) kept.set(note, words)
    }
  }
  return { notes: notes.filter((note) => kept.has(note)).map((note) => kept.get(note)), doubt }
}

/** What a run of words opens when it is an address itself, or null. */
export function addressIn(run) {
  const said = run.replace(/^[(<"'“‘]+|[)>"'”’.,;:!?]+$/gu, '')
  return MAIL.test(said) ? `mailto:${said}` : ADDRESS.test(said) ? (/^https?:/i.test(said) ? said : `https://${said}`) : null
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
    for (const runs of note.lines) for (const run of runs) {
      const there = !own && !run.part && addressIn(run.text) // (a part of an address opens nothing)
      if (there) links.push({ url: there, ...area(around([run])) })
      words.push({ text: run.text, angle: run.angle, size: run.size * share[1], ...area(run) })
    }
  }
  return { words, links }
}
export const laidWords = (notes, page) => finish(wordSteps(notes, page))
