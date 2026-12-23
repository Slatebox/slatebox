// A slate's styles and drawings as plain values, made so as it is saved: a color is one every canvas reads
// (readable-color.mjs), a font a name, and a drawing loads nothing. The canvas and the page read them the same way when
// they draw; here the stored slate says the same, for whatever reads it next.
//
// A save is never refused for a value and no note is left out: only the value changes. Words, addresses and
// everything that is not a style are never looked into. What needs no change is the same object as before, so a save
// of a slate that is already plain costs one walk.
//
// A drawing is stored as the reader writes it, always. One that is not quite XML is repaired first (svg-repair.mjs). One
// that still can't be read is not taken: its note keeps the drawing it had, or has none, and the save says so
// (drawingsLeft); one the slate already holds, in that note, stays as it is. So does a picture held in its own address
// that comes to more than a browser draws at once; any other picture is stored as it was sent.
//
// A server stores through plainSetInTurns, plainDeckInTurns and plainValueInTurns: every drawing is read, whatever its
// size, in turns that let other requests be answered (turns.mjs), and only then is the value walked.
import { createHash } from 'node:crypto'
import { MOST_PARTS, drawsTooMuchOf, roughParts } from '../../imports/api/common/drawing-parts.mjs'
import { finish } from '../../imports/api/common/steps.mjs'
import { sheetLimits } from '../../imports/api/common/svg-sheet.mjs'
import { budget as newBudget, pictureInSteps } from '../../imports/api/common/svg-pictures.mjs'
import { SvgSanitizeError } from '../../imports/api/common/export-svg-sanitize.mjs'
import { readDrawing } from '../../imports/api/common/svg-repair.mjs'
import { colorInstead, readableColor, readAs } from '../../imports/api/common/readable-color.mjs'
import { readableNote } from '../../imports/api/common/readable-slate.mjs'
import { loadsNothing, plainFont, plainGradient } from '../../imports/api/common/svg-values.mjs'
import { inTurns, oneAtATime, turns } from './turns.mjs'

// Which properties say how a note or a slate looks: readable-color.mjs readAs, by their names.
// A board's own content (creative.model) is not looked into: its reader takes hex colors only (slateboxjs workshops/model).
const FONT = /font$|family$/i
const DRAWING = /^(?:svgContent|svg)$/
// A note's picture, a card's and the slate's background, when it is held in its own address.
const PICTURE = /^(?:image|src|backgroundImage)$/
const HELD = /^[\0-\x20]*d\s*a\s*t\s*a\s*:(?!image\/(?:png|jpe?g|gif|webp)[;,])/i
const COLOR = /colou?rs?$|stroke|^fill$/i
const MAX_STYLE = 4000
const MAX_DEPTH = 12

// Every object is looked into, whatever its keys are named. (Bytes hold no text.)
const holdsValues = (value, depth) => Boolean(value) && typeof value === 'object' && depth <= MAX_DEPTH && !ArrayBuffer.isView(value)

// Whether an object shows values that are not its own keys'. It is stored as its own keys alone.
function takesValues(value) {
  const from = Object.getPrototypeOf(value)
  return from !== null && from !== Object.prototype && from !== Array.prototype && Object.keys(from).length > 0
}

// The value ends nothing and calls nothing but colors, gradients, transforms and filters. (A brace is how an object or a
// list written as text starts, which no style is made of.)
const isPlain = (value) => value.length <= MAX_STYLE && !/[;{}<>\\]|\/\*/.test(value) && (loadsNothing(value) || plainGradient(value))

// The value without the spaces around it and without what ends it in a sheet: "rgb(1, 2, 3);" is that color.
function bare(value) {
  let end = value.length
  while (end && /[\s;]/.test(value[end - 1])) end -= 1
  return value.slice(0, end).trimStart()
}

const plainStyle = (key, given) => {
  const value = given.length <= MAX_STYLE ? bare(given) : given
  const color = value.length <= MAX_STYLE ? readableColor(value) : null
  if (color !== null && color !== value) return color // (written here, of its own numbers)
  // a shadow's line of CSS may start with its color, which only a color is asked to be
  if (isPlain(value) && (color !== null || !COLOR.test(key))) return value
  if (FONT.test(key)) return plainFont(value, '') || undefined
  return colorInstead(key)
}

// What the styles of one save's drawings may add to them, all together (a slate is stored in 16 MB at most).
const MAX_ADDED = 8e6
/** Characters past which a drawing waits for the large one being read before it. */
const LARGE = 100_000
/** How long one save's drawings may take to read, ms. */
const MAX_READING_MS = 30_000
// What one drawing may have with the pictures it holds: its parts, the work of reading those pictures, that of counting it
// all. All the drawings and pictures of one save may have four times as much together.
const ONE = newBudget()

/**
 * One save's reading, and what came of it. known: what each drawing read so far is stored as, by its exact text, or null
 * for one that can't be read; why: the reason, by the same text; shown: whether each held picture is taken, by its
 * address; left: the notes a drawing or a picture was not taken for.
 */
export const newReading = ({ most = MAX_READING_MS } = {}) => ({ most, added: MAX_ADDED, parts: 4 * ONE.parts, reading: 4 * ONE.work, work: 4 * ONE.left, known: new Map(), why: new Map(), shown: new Map(), unstyled: new Set(), left: new Map() })

/** Reading took too long: nothing of the save is stored, and whoever waits for it goes on. */
export class DrawingsTooSlow extends Error {
  constructor() {
    super('The drawings on this slate took too long to read, so this change was not saved. Try again, or save fewer drawings at once.')
    this.status = 503
    this.code = 'drawings_too_slow'
  }
}

/** A drawing that can't be read, on its own (a deck's). */
export class DrawingUnreadable extends Error {
  constructor(why) {
    super(`This drawing can't be read, so it was not saved. ${why}`)
    this.why = why
    this.status = 422
    this.code = 'drawing_unreadable'
  }
}

/** What a reading left out, in words for whoever saved: { message, notes, whys (one for each note) }, or null when it took everything. */
export function drawingsLeft(read) {
  const said = []
  if (read.left.size) {
    const [[, why]] = read.left
    said.push(read.left.size === 1 ? `1 drawing can't be read, so it is left out; everything else is kept. ${why}` : `${read.left.size} drawings can't be read, so they are left out; everything else is kept. The first: ${why}`)
  }
  const plain = read.unstyled.size
  if (plain) said.push(`${plain === 1 ? '1 drawing has a style sheet' : `${plain} drawings have style sheets`} too large to use, so ${plain === 1 ? 'it is' : 'they are'} kept without the sheet's colors.`)
  return said.length ? { message: said.join(' '), notes: [...read.left.keys()], whys: [...read.left.values()] } : null
}

const HEAD = /^<\?xml[^>]*\?>\s*/
// The names a drawing's first tag may carry change nothing in it.
const NAMESPACES = /^<svg(?: xmlns(?::xlink)?="http:\/\/www\.w3\.org\/(?:2000\/svg|1999\/xlink)")*/
const sameDrawing = (one, other) => one.replace(NAMESPACES, '') === other.replace(NAMESPACES, '')

export const TOO_MUCH = 'It is more than a slate can draw at once.'

// What one drawing or picture may have, of what the save still has.
const budgetOf = (read) => ({ parts: Math.min(ONE.parts, read.parts), work: Math.min(ONE.work, read.reading), left: Math.min(ONE.left, read.work) })
// The work it took is the save's, whether it is taken or not.
function worked(read, had, budget) {
  read.reading -= had.work - Math.max(0, budget.work)
  read.work -= had.left - Math.max(0, budget.left)
}

// A drawing as it is stored: as the reader writes it. The text itself when it is written so already.
function* storedDrawing(svg, read) {
  const whole = /^\s*(?:<\?xml[^>]*\?>\s*)?<svg[\s>]/i.test(svg)
  try {
    // counted roughly before it is read, so one too large takes no memory to speak of: by itself, and with the save's others
    const parts = roughParts(svg, Math.min(MOST_PARTS, read.parts))
    if (parts > MOST_PARTS || parts > read.parts) throw new SvgSanitizeError(TOO_MUCH)
    const had = budgetOf(read)
    read.parts -= parts
    const limits = sheetLimits()
    const most = limits.written = Math.min(limits.written, read.added)
    const { svg: clean, unstyled } = yield* readDrawing(whole ? svg : `<svg xmlns:xlink="http://www.w3.org/1999/xlink">${svg}</svg>`, { pictures: 'linked', limits })
    read.added -= most - limits.written
    if (unstyled) read.unstyled.add(svg)
    yield
    // (one that comes to more than a browser draws at once is not taken, as the canvas would not draw it)
    // (counted within what is left of the save's work, and the save's other drawings wait their turn)
    const budget = { ...had }
    const tooMuch = yield* drawsTooMuchOf(clean, budget)
    worked(read, had, budget)
    if (tooMuch) throw new SvgSanitizeError(TOO_MUCH)
    // (the pictures in it are parts of it)
    read.parts -= Math.max(0, had.parts - budget.parts - parts)
    const kept = clean.replace(HEAD, '').trimEnd()
    const again = whole ? kept : kept.replace(/^<svg[^>]*>/, '').slice(0, -'</svg>'.length)
    yield
    return sameDrawing(again, svg) ? svg : again
  } catch (error) {
    read.why.set(svg, error instanceof SvgSanitizeError ? error.message : 'Its SVG is too complex.')
    return null
  }
}

function plainDrawing(svg, read) {
  if (!read.known.has(svg)) read.known.set(svg, finish(storedDrawing(svg, read)))
  return read.known.get(svg)
}

// Whether a held picture is taken: its parts are the save's too.
function* takenPicture(address, read) {
  const had = budgetOf(read)
  const budget = { ...had }
  const tooMuch = yield* pictureInSteps(address, budget)
  worked(read, had, budget)
  if (tooMuch) return false
  read.parts -= had.parts - budget.parts
  return true
}

/**
 * The value itself when it is plain already, else a copy with only its styles and drawings changed. was: what the slate
 * holds in its place, for a drawing that can't be read. place: the note it is in, to name it by.
 */
export function plainStored(value, key = '', style = '', depth = 0, read = newReading(), was = undefined, place = '') {
  if (typeof value === 'string') {
    if (DRAWING.test(key)) {
      const plain = plainDrawing(value, read)
      if (plain !== null || value === was) return plain ?? value
      if (!read.left.has(place)) read.left.set(place, read.why.get(value))
      return typeof was === 'string' ? was : undefined
    }
    if (PICTURE.test(key) && HELD.test(value)) {
      if (!read.shown.has(value)) read.shown.set(value, finish(takenPicture(value, read)))
      if (read.shown.get(value) || value === was) return value
      if (!read.left.has(place)) read.left.set(place, TOO_MUCH)
      return typeof was === 'string' ? was : undefined
    }
    if (style === 'colors') return readableColor(value) ?? value
    return style ? plainStyle(key, value) : value
  }
  if (!holdsValues(value, depth)) return value
  let copy = takesValues(value) ? { ...value } : null
  for (const name of Object.keys(value)) {
    const inner = value[name]
    if (inner === null || (typeof inner !== 'string' && typeof inner !== 'object')) continue
    const own = Array.isArray(value) ? key : name
    const next = plainStored(inner, own, readAs(own, style), depth + 1, read, was && typeof was === 'object' && Object.hasOwn(was, name) ? was[name] : undefined, place)
    if (next === inner) continue
    copy ??= Array.isArray(value) ? [...value] : { ...value }
    if (next === undefined && !Array.isArray(value)) delete copy[name]
    else copy[name] = next ?? ''
  }
  return copy ?? value
}

const NOTHING = { holds: () => false, was: () => undefined }

// The parts of a slate that are looked into.
const STORED = /^(?:nodes|options|creative|boards)/

// A slate's boards (creative, boards): their cards and tiles hold pictures, which are drawn as notes' pictures are.
const BOARDS = /^(?:creative|boards)(?:\.|$)/

// A board with the held pictures that are not taken left out (or as they were); nothing else of it changes.
function plainBoard(value, key, read, was, place, depth = 0) {
  if (typeof value === 'string') return PICTURE.test(key) && HELD.test(value) ? plainStored(value, key, false, depth, read, was, place) : value
  if (!holdsValues(value, depth)) return value
  const old = was && typeof was === 'object' ? was : {}
  const byId = Array.isArray(value) && Array.isArray(old) ? new Map(old.map((item) => [item?.id, item])) : null
  let copy = null
  for (const name of Object.keys(value)) {
    const inner = value[name]
    const before = byId && inner?.id !== undefined ? byId.get(inner.id) : Object.hasOwn(old, name) ? old[name] : undefined
    const next = plainBoard(inner, Array.isArray(value) ? key : name, read, before, inner?.asNote || inner?.tile ? inner.id ?? place : place, depth + 1)
    if (next === inner) continue
    copy ??= Array.isArray(value) ? [...value] : { ...value }
    if (next === undefined && !Array.isArray(value)) delete copy[name]
    else copy[name] = next ?? ''
  }
  // (a card's image is its address: without one there is no image, only a tile's words for it. The card itself stays.)
  if (copy && key === 'image' && 'src' in value && !('src' in copy) && !('alt' in copy)) return undefined
  return copy ?? value
}

/**
 * An update's $set with its notes and settings (nodes, "options.containerStyle") plain; anything else is left as it is.
 * stored: what the slate holds now. holds(path, value): this note (path "nodes") or this setting already, just as it is:
 * one it holds is not this save's to change, and stays. was(path, value): the note of the same id, or the setting.
 */
export function plainStoredSet(set, stored = NOTHING, read = newReading()) {
  if (!set || typeof set !== 'object') return set
  let copy = null
  read.left.clear()
  for (const [path, value] of Object.entries(set)) {
    if (!STORED.test(path)) continue
    const key = path.slice(path.lastIndexOf('.') + 1)
    let next
    if (BOARDS.test(path)) next = plainBoard(value, key, read, stored.was(path, value), path)
    else if (path === 'nodes' && Array.isArray(value)) {
      const kept = []
      const notes = value.map((note) => {
        const id = note?.options?.id ?? ''
        const drawn = readableNote(note)
        if (drawn === null) return null
        const plain = plainStored(drawn, key, '', 1, read, stored.was(path, note), id)
        if (plain === note) return note
        if (!stored.holds(path, note)) return plain
        read.left.delete(id)
        kept.push(note)
        return note
      })
      // (a kept note keeps its sheet; the same drawing on a new or changed note does not, and that is said)
      const changed = new Set(notes.flatMap((note, i) => (note === value[i] ? [] : [...drawingsIn(value[i])])))
      for (const note of kept) for (const svg of drawingsIn(note)) if (!changed.has(svg)) read.unstyled.delete(svg)
      next = notes.some((note, i) => note !== value[i] || note === null) ? notes.filter((note) => note !== null) : value
    } else {
      next = plainStored(value, key, readAs(key), 0, read, stored.was(path, value), path)
      if (next !== value && stored.holds(path, value)) {
        next = value
        read.left.delete(path)
      }
    }
    if (next === value) continue
    copy ??= { ...set }
    copy[path] = next ?? null
  }
  return copy ?? set
}

// ─── A deck ────────────────────────────────────────────────────────────────────────────────────────────────────────

// A published deck's drawing, stored as a slate's is; one that can't be read is refused (it is what the deck shows).
function takenDrawing(svg, read) {
  const plain = plainDrawing(svg, read)
  if (plain === null) throw new DrawingUnreadable(read.why.get(svg))
  read.known.set(plain, plain) // (what the reader wrote is not read again)
  return plain
}
export const plainDeckDrawing = (svg, read = newReading()) => (typeof svg === 'string' ? takenDrawing(svg, read) : svg == null ? svg : '')

function slateOf(deck) {
  if (typeof deck?.slateJSON !== 'string') return null
  try {
    return JSON.parse(deck.slateJSON)
  } catch {
    return null // (no player reads a copy that is not JSON)
  }
}

// (its slate copy is walked as a slate, on its own)
function plainDeckOf(deck, slate, read) {
  const svg = plainDeckDrawing(deck?.svg, read)
  const plain = plainStored(svg === deck?.svg ? deck : { ...deck, svg }, '', '', 0, read)
  const left = [...read.left]
  const next = slate && plainStoredSet(slate, undefined, read)
  for (const [place, why] of left) read.left.set(place, why)
  return next === slate ? plain : { ...plain, slateJSON: JSON.stringify(next) }
}

/** A deck (a stored presentation, or its copy in a package or an archive) with its styles and its slate copy plain. */
export const plainDeck = (deck) => plainDeckOf(deck, slateOf(deck), newReading())

// ─── In turns ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Every drawing a value holds, by the names plainStored reads them under. (pictures: the held pictures, likewise.) */
export function drawingsIn(value, key = '', depth = 0, found = new Set(), pictures = null) {
  if (typeof value === 'string') {
    if (DRAWING.test(key)) found.add(value)
    else if (pictures && PICTURE.test(key) && HELD.test(value)) pictures.add(value)
  } else if (holdsValues(value, depth))
    for (const name of Object.keys(value)) drawingsIn(value[name], Array.isArray(value) ? key : name, depth + 1, found, pictures)
  return found
}

// The drawings this server's reader wrote, or found to be written so already, by a digest of their exact text: they need
// no second reading. It is kept in this process alone (never in a note, a slate or the database, where anyone could
// write it), so it always speaks of the reader that is running.
const MAX_READ = 20_000
const refusedBefore = new Set()
const readBefore = new Set()
const digest = (text) => createHash('sha256').update(text).digest('base64')

/**
 * Reads every drawing the values hold, in turns, into `read`: after it, walking them reads none. who: whose work it is
 * (a person, else a slate), one at a time; null for work that waits for nobody.
 */
async function readAhead(values, read, who = null) {
  const drawings = new Set(), pictures = new Set()
  for (const value of values) drawingsIn(value, '', -1, drawings, pictures)
  const left = []
  for (const svg of drawings) {
    if (read.known.has(svg)) continue
    if (readBefore.has(digest(svg))) read.known.set(svg, svg)
    else left.push(svg)
  }
  const held = []
  for (const address of pictures) {
    if (read.shown.has(address)) continue
    const name = digest(`picture ${address}`)
    if (readBefore.has(name) || refusedBefore.has(name)) read.shown.set(address, readBefore.has(name))
    else held.push(address)
  }
  if (!left.length && !held.length) return
  const work = async () => {
    const turn = turns()
    const until = performance.now() + read.most
    const pause = async (always) => {
      await turn(always)
      if (performance.now() > until) throw new DrawingsTooSlow()
    }
    // (a large one holds memory while it is read: the server reads one of those at a time, whoever sent it)
    const reading = (text, steps) => (text.length > LARGE ? oneAtATime('a large drawing', () => inTurns(steps, pause)) : inTurns(steps, pause))
    const remember = (text, before = readBefore) => {
      if (before.size >= MAX_READ) before.delete(before.values().next().value)
      before.add(digest(text))
    }
    await pause(true)
    for (const svg of left) {
      const plain = await reading(svg, storedDrawing(svg, read))
      read.known.set(svg, plain)
      await pause()
      if (plain !== null && !read.unstyled.has(svg)) remember(plain)
      await pause()
    }
    for (const address of held) {
      const had = budgetOf(read)
      const taken = await reading(address, takenPicture(address, read))
      read.shown.set(address, taken)
      // (one refused with all a picture may have is refused whenever it comes, so it is not read at every save)
      if (taken) remember(`picture ${address}`)
      else if (had.parts === ONE.parts && had.work === ONE.work && had.left === ONE.left) remember(`picture ${address}`, refusedBefore)
      await pause()
    }
    await pause(true) // (the walk and the write that follow are a turn of their own)
  }
  await (who === null ? work() : oneAtATime(who, work))
}

/**
 * plainStoredSet, its drawings read in turns first. read: newReading(), to pass again when the save is made again because
 * the slate changed under it (no drawing is read twice), and to ask what was left out (drawingsLeft).
 */
export async function plainSetInTurns(set, { stored, read = newReading(), who = null } = {}) {
  if (!set || typeof set !== 'object') return set
  await readAhead(Object.entries(set).filter(([path]) => STORED.test(path)).map(([path, value]) => ({ [path.slice(path.lastIndexOf('.') + 1)]: value })), read, who)
  return plainStoredSet(set, stored, read)
}

/** plainStored, its drawings read in turns first. */
export async function plainValueInTurns(value, read = newReading()) {
  await readAhead([value], read)
  return plainStored(value, '', '', 0, read)
}

/** plainDeckDrawing, read in turns first. */
export async function plainDeckDrawingInTurns(svg, read = newReading()) {
  await readAhead([{ svg }], read)
  return plainDeckDrawing(svg, read)
}

/** plainDeck, its drawings read in turns first. */
export async function plainDeckInTurns(deck, read = newReading()) {
  const slate = slateOf(deck)
  await readAhead([deck, slate], read)
  return plainDeckOf(deck, slate, read)
}
