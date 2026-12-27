// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A canvas plan the in-app conversation's model wrote (modelPlans: sessionPrincipal), made to land
// as the model meant it, after normalizePlan and before the plan is checked (slate-operations.mjs):
//
//   - Words escaped twice. A model writing a program often escapes a line break once too often
//     ('62%\\nwork remotely'), so the note shows a backslash and an n instead of a new line, and
//     its paragraph styles (textLines) all fall on one paragraph: the first one's 64 point size
//     for every word. unescapeModelText turns those back into line breaks (and tabs), and leaves
//     words that read as code, a regular expression or a Windows path as they were written.
//   - Words bigger than their note. The engine grows a note to fit its words when it draws it
//     (slateboxjs Node.ts fitHeightToText: the words' height and 14 points), so a note whose
//     words outgrow it reaches down over the note below. fitModelPlan gives each note it places
//     the height its words need, measured as the engine draws them (architecture/geometry.mjs
//     wrapLines: the engine's wrapping, 0.6 of the size a character), each paragraph at its own
//     size (textLines) with the engine's leading (1.3), and then flows the notes below it down,
//     each by as much as it must, so no two of them overlap. Notes the model laid over each other
//     on purpose (a panel behind its words) stay as they were; the notes already on the slate
//     never move, the new ones move down past them. A note the plan makes a part in 3D (note key solid), and every new
//     note lying over one (the plate a hole is cut in), stays where and as big as the plan says: its measurements are
//     the point of it. A panel the model drew behind notes grows with
//     them, keeping the margin it had below them, and what stood below the panel moves down by as
//     much, so words never run off the page they were written on (sentence test, 2026-12-21).
//   - Words nobody can see. opacity is the whole note's, its words too: a note written with words and
//     opacity 0 (meaning no fill) keeps its words and has no fill instead.
//
// Pure: a plan in, a plan out. The input is not changed.
import { notePos } from 'slateboxjs/operations'
import { prepareShape } from 'slateboxjs/shapes'
import { DEFAULT_FONT, TEXT, wrapLines, textArea } from '../../imports/api/common/architecture/geometry.mjs'
import { solidOperations, withThoseOver } from '../common/solid-fields.mjs'
import { isMenuOutline } from './shape-words.mjs'

/** The engine's vertical padding around a note's words (Node.ts fitHeightToText). */
const ENGINE_PAD = 14
/** The space kept between a note and the one moved down below it, when the model kept less. */
const MIN_GAP = 16

// Words that read as code, a pattern or a path keep their backslashes: a backtick, an escape other
// than \n, \r, \t or a doubled backslash (\d, \w, \s, \u...), a quoted "\n" inside a string, C:\,
// or a line break after a statement or an opening brace.
const CODE_LIKE = [/`/, /\\[^nrt\\]/, /["'](?:[^"'\n\\]|\\(?!n))*\\n[^"'\n]*["']/, /\b[A-Za-z]:\\/, /[;{]\s*\\n/]

/** The words with escaped line breaks and tabs ("\\n", "\\\\n", "\\r\\n", "\\t") read as line breaks and tabs. */
export function unescapeModelText(text) {
  if (typeof text !== 'string' || !text.includes('\\')) return text
  if (CODE_LIKE.some((re) => re.test(text))) return text
  return text.replace(/(?<!\\)(?:\\+r)?\\+n/g, '\n').replace(/(?<!\\)\\+t/g, '\t')
}

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

// The part of an outline the engine writes its words in (Node.ts textArea); it makes the words smaller there, never the
// note taller, so a cloud with a long sentence had words nobody could read.
const wordsBox = (shape) => prepareShape(shape).shape?.textBox || { w: 0.5, h: 0.5 }

/** The height a note's words need, as the engine draws them: each paragraph wrapped at its own size. */
export function heightForWords(text, { width, shape = 'rectangle', fontSize = DEFAULT_FONT, textLines = null } = {}) {
  if (typeof text !== 'string' || !text.trim() || !isNumber(width) || width <= 0) return 0
  const base = Number(fontSize) || DEFAULT_FONT
  const part = shape && typeof shape === 'object' ? wordsBox(shape) : null
  const wrapWidth = part ? part.w * width : textArea({ x: 0, y: 0, width, height: width }, shape).wrap.width
  let height = 0
  String(text).split('\n').forEach((para, index) => {
    const size = Number(Array.isArray(textLines) ? textLines[index]?.fontSize : undefined) || base
    height += wrapLines(para, wrapWidth, size).lines * size * TEXT.leading
  })
  return Math.ceil((height + ENGINE_PAD) / (part?.h ?? 1))
}

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const boxOfNode = (node) => {
  const o = node?.options || {}
  const { x, y } = notePos(o)
  const width = Number(o.width), height = Number(o.height)
  return [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0 ? { x, y, width, height } : null
}

// The note an operation places by itself, where the model put it: one note, at x and y, of a set
// width and height, with words and an ordinary shape or an outline of the shape menu's (a photo, a video or a stroke is
// sized by what it holds, a drawn outline by its drawing).
const placesOneNote = (op) =>
  op?.kind === 'add_nodes' && (op.count === 1 || op.count === undefined) && (!Array.isArray(op.ids) || op.ids.length <= 1) &&
  [op.x, op.y, op.width, op.height].every(isNumber) && op.width > 0 && op.height > 0 &&
  op.media === undefined && op.photo === undefined && op.ink === undefined && (op.shape === undefined || typeof op.shape === 'string' || isMenuOutline(op.shape))

/** Which of the notes a plan places are parts in 3D, or lie over one. */
function measuredNotes(operations, placed) {
  const { adds, updates } = solidOperations({ operations })
  if (!adds.size && !updates.size) return new Set()
  const ids = new Set()
  for (const index of updates) {
    const named = operations[index].target?.ids
    // a target in words (its text, all) could be any of them: none is moved
    if (!Array.isArray(named)) return new Set(placed)
    named.forEach((id) => ids.add(id))
  }
  return withThoseOver(placed, (note) => adds.has(note.index) || (operations[note.index].ids || []).some((id) => ids.has(id)), (note) => note.original)
}

/**
 * The plan with its words unescaped, the notes it places at x and y as tall as their words, and
 * those notes flowed down so none overlaps another (or a note already on the slate) that it did
 * not overlap as the model placed it. `changes` says what was done, in words, for logs and tests.
 */
export function fitModelPlan(plan, nodes = []) {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.operations)) return { plan, changes: [] }
  const changes = []
  const operations = plan.operations.map((op, index) => {
    if (!op || typeof op !== 'object') return op
    if (op.kind === 'add_nodes' && typeof op.text === 'string') {
      const text = unescapeModelText(op.text)
      if (text !== op.text) {
        changes.push(`Operation ${index + 1} text: escaped line breaks read as line breaks.`)
        op = { ...op, text }
      }
      if (text.trim() && op.style?.opacity === 0) {
        changes.push(`Operation ${index + 1} opacity 0 would hide its words: the note has no fill instead.`)
        op = { ...op, style: { ...op.style, opacity: 1, backgroundColor: 'transparent' } }
      }
      return op
    }
    if (op.kind === 'update_nodes' && op.changes && typeof op.changes.text === 'string') {
      const text = unescapeModelText(op.changes.text)
      if (text !== op.changes.text) {
        changes.push(`Operation ${index + 1} text: escaped line breaks read as line breaks.`)
        return { ...op, changes: { ...op.changes, text } }
      }
    }
    return op
  })

  // The notes placed one by one at x and y, as the model placed them and as tall as their words.
  const placed = []
  operations.forEach((op, index) => {
    if (!placesOneNote(op)) return
    const needed = heightForWords(op.text, { width: op.width, shape: op.shape, fontSize: op.style?.fontSize, textLines: op.style?.textLines })
    const original = { x: op.x, y: op.y, width: op.width, height: op.height }
    placed.push({ index, original, box: { ...original, height: Math.max(op.height, needed) } })
  })
  const measured = measuredNotes(operations, placed)
  const fixed = [...(Array.isArray(nodes) ? nodes : []).map(boxOfNode).filter(Boolean), ...placed.filter((note) => measured.has(note)).map((note) => note.original)]

  // Top to bottom: each note moves down below every note above it that it now overlaps and did not
  // overlap as placed, keeping the gap the model kept between them (at least MIN_GAP).
  const free = placed.filter((note) => !measured.has(note))
  const order = [...free].sort((a, b) => a.original.y - b.original.y || a.original.x - b.original.x || a.index - b.index)
  const settled = []
  for (const note of order) {
    const others = [...fixed.map((box) => ({ box, original: box })), ...settled]
    for (let moved = true, guard = 0; moved && guard < 500; guard += 1) {
      moved = false
      for (const other of others) {
        if (!overlaps(note.box, other.box) || overlaps(note.original, other.original)) continue
        const kept = note.original.y - (other.original.y + other.original.height)
        note.box.y = other.box.y + other.box.height + Math.max(MIN_GAP, kept)
        moved = true
      }
    }
    settled.push(note)
  }

  // Each panel that held notes as placed, the innermost first, reaches past them again by the margin it had.
  const inside = (outer, inner) => outer !== inner && inner.original.width * inner.original.height < outer.original.width * outer.original.height &&
    inner.original.x >= outer.original.x && inner.original.y >= outer.original.y &&
    inner.original.x + inner.original.width <= outer.original.x + outer.original.width && inner.original.y + inner.original.height <= outer.original.y + outer.original.height
  const bottom = (box) => box.y + box.height
  for (const panel of [...free].sort((a, b) => a.original.width * a.original.height - b.original.width * b.original.height)) {
    const held = free.filter((note) => inside(panel, note))
    const lowest = held.length ? Math.max(...held.map((note) => bottom(note.box))) : -Infinity
    if (lowest <= bottom(panel.box)) continue
    const margin = Math.min(MIN_GAP * 3, Math.max(0, bottom(panel.original) - Math.max(...held.map((note) => bottom(note.original)))))
    const grown = Math.ceil(lowest + margin - bottom(panel.box))
    const below = free.filter((note) => note !== panel && !held.includes(note) && !inside(note, panel) && note.original.y >= bottom(panel.original) &&
      note.original.x < panel.original.x + panel.original.width && panel.original.x < note.original.x + note.original.width)
    panel.box.height += grown
    const shift = new Set(below.flatMap((note) => [note, ...free.filter((each) => inside(note, each))]))
    for (const note of shift) if (note.box.y < bottom(panel.box) + MIN_GAP) note.box.y += grown
  }

  for (const { index, original, box } of free) {
    if (box.height === original.height && box.y === original.y) continue
    const op = operations[index]
    if (box.height !== original.height) changes.push(`Operation ${index + 1} height ${original.height} grown to ${box.height} to fit its words.`)
    if (box.y !== original.y) changes.push(`Operation ${index + 1} moved down from y ${original.y} to ${box.y} so it overlaps no note.`)
    operations[index] = { ...op, y: box.y, height: box.height }
  }
  return changes.length ? { plan: { ...plan, operations }, changes } : { plan, changes }
}
