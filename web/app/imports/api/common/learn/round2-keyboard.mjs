// Answering a round 2 board by keyboard (Slatebox Learn): the same answer a drag makes, without the pointer, inside the
// check strip (Round2Keys.jsx). Pure: the strip and the tests read it.
//
//   axis (a timeline, an estimate, a spectrum)  arrow keys choose a marker, Enter picks it up (a marker not on the line
//        yet starts at its middle); Left and Right move it one step along the line (Shift, Page Up or Page Down: ten
//        steps; Home and End: the line's ends), Enter puts it there, Delete takes it back off the line, Escape cancels.
//        A range has three parts to move, each its own slider: the whole range, its low end and its high end.
//   tree  arrow keys choose a card, Enter picks it up, arrow keys choose the card to put it under (or "Not placed"),
//        Enter puts it there, Escape cancels.
// A ranking and a flow answer with the column row the knowledge check has (check-keyboard.mjs): a card into the ranked
// column (at its end, so placing them in turn makes the order), a piece into its slot.
//
// The steps and the snapping are the engine's (slateboxjs axisScale/axis: axisStep, axisSnapValue, axisPlace, the axis
// kit's nudge, rangeWidth), copied small here so the strip needs no board kit; the tests hold them equal to the engine.
import { answerShape, applyResponse, axisChips } from './component-taking.mjs'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const rulesOf = (board) => (board?.behaviour?.rules || []).filter((rule) => rule && rule.on !== false)
const ruleOf = (board, kind) => rulesOf(board).find((rule) => rule.kind === kind)

/** Which keyboard a round 2 board answers with: 'axis', 'tree', or null (a ranking, a flow: the column row). */
export function round2KeyMode(board) {
  const shape = answerShape(board)
  if (shape === 'values' || shape === 'ranges') return 'axis'
  if (shape === 'parents') return 'tree'
  return null
}

/** The board as this learner has drawn it: the attempt's drawn board, else their answer drawn on it, else the board. */
export function drawnOf(board, attempt) {
  if (attempt?.drawn && typeof attempt.drawn === 'object') return attempt.drawn
  if (attempt?.response) return applyResponse(board, attempt.response)
  return board
}

// ---------------------------------------------------------------------------------------------
// The axis (engine axisScale.ts and axis.ts).

/** The step a value snaps to: the axisSnap rule's, else a whole year, month or day, a tenth of a tick, or two figures on a log line. */
export function axisStepOf(board) {
  const rule = ruleOf(board, 'axisSnap')
  if (rule && Number.isFinite(rule.step) && rule.step > 0) return rule.step
  const axis = board.axis
  if (axis.scale === 'log') return 0.1
  if (axis.unit === 'year' || axis.unit === 'month' || axis.unit === 'day') return 1
  return axis.tick / 10
}

/** `value` snapped to the board's step and kept on its line. */
export function axisSnapOf(board, value) {
  const axis = board.axis
  const step = axisStepOf(board)
  let v = Math.min(axis.max, Math.max(axis.min, value))
  if (step > 0) {
    if (axis.scale === 'log') {
      const mag = 10 ** Math.floor(Math.log10(v))
      v = Math.round(v / mag / step) * step * mag
    } else {
      v = axis.min + Math.round((v - axis.min) / step) * step
    }
    v = Math.min(axis.max, Math.max(axis.min, v))
  }
  return Number(v.toPrecision(12))
}

/** The value at fraction `f` of the line. */
function valueAt(axis, f) {
  const t = Math.min(1, Math.max(0, f))
  if (axis.scale === 'log') return 10 ** (Math.log10(axis.min) + t * (Math.log10(axis.max) - Math.log10(axis.min)))
  return axis.min + t * (axis.max - axis.min)
}
const distance = (axis, a, b) => (axis.scale === 'log' ? Math.abs(Math.log10(a) - Math.log10(b)) : Math.abs(a - b))

/** `steps` steps along the line from `value` (a log line: a twentieth of a decade per step, until the snapped value moves). */
export function axisNudge(board, value, steps) {
  const axis = board.axis
  if (axis.scale === 'log') {
    const start = axisSnapOf(board, value)
    const dir = Math.sign(steps)
    let v = value
    let out = start
    let moved = 0
    for (let i = 0; i < 400 && moved < Math.abs(steps); i++) {
      v *= 10 ** (dir * 0.05)
      const next = axisSnapOf(board, v)
      if (next !== out) { out = next; moved++ }
      if (v <= axis.min || v >= axis.max) break
    }
    return out
  }
  return axisSnapOf(board, value + steps * axisStepOf(board))
}

function compact(n) {
  const a = Math.abs(n)
  const cut = (x, s) => Number(x.toPrecision(3)) + s
  if (a >= 1e12) return cut(n / 1e12, ' trillion')
  if (a >= 1e9) return cut(n / 1e9, ' billion')
  if (a >= 1e6) return cut(n / 1e6, ' million')
  if (a >= 1e4) return Math.round(n).toLocaleString('en-US')
  return String(Number(n.toPrecision(4)))
}

/** A value as the board writes it: "2012", "Feb 2019", "15.3%", "175 billion", "$40,000". */
export function axisWords(board, value) {
  const axis = board.axis
  if (axis.unit === 'year') return String(Math.round(value))
  if (axis.unit === 'month') { const m = Math.round(value); return MONTHS[((m % 12) + 12) % 12] + ' ' + Math.floor(m / 12) }
  if (axis.unit === 'day') return new Date(Math.round(value) * 86400000).toISOString().slice(0, 10)
  if (axis.unit === 'percent' || axis.format === 'percent') return (value > 0 && axis.min < 0 ? '+' : '') + Number(value.toPrecision(4)) + '%'
  if (axis.format === 'money') return (value < 0 ? '-' : '') + (axis.currency ?? '$') + compact(Math.abs(value))
  return compact(value)
}

const lineOf = (board) => board.lanes?.[0]?.id
const trayOf = (board) => board.lanes?.[1]?.id

/** The answer chips as the keyboard row reads them: each with its place on the line in words, or not placed. */
export function axisKeyStage(drawn) {
  if (!drawn?.axis) return null
  const ids = axisChips(drawn)
  const chips = ids.map((id) => drawn.cards.find((card) => card.id === id)).filter(Boolean).map((card) => {
    const placed = Number.isFinite(card.at)
    const range = placed && Array.isArray(card.range) && card.range.length === 2 ? [card.range[0], card.range[1]] : null
    return {
      id: card.id, label: String(card.label ?? ''), placed, at: placed ? card.at : null, range,
      words: !placed ? 'not placed' : range ? `${axisWords(drawn, range[0])} to ${axisWords(drawn, range[1])}` : axisWords(drawn, card.at),
    }
  })
  return { chips, range: Boolean(drawn.axis.range), ends: [axisWords(drawn, drawn.axis.min), axisWords(drawn, drawn.axis.max)] }
}

/**
 * The marker as the keyboard picks it up: where it is, or (not on the line yet) at the line's middle, a range a tenth of
 * the line wide from there (the engine's axisPlace). → { at, range? } in the board's values.
 */
export function axisPickUp(drawn, cardId) {
  const card = drawn?.cards?.find((item) => item.id === cardId)
  if (!card || !drawn.axis) return null
  if (Number.isFinite(card.at)) return Array.isArray(card.range) ? { at: card.range[0], range: [card.range[0], card.range[1]] } : { at: card.at }
  const axis = drawn.axis
  const at = axisSnapOf(drawn, valueAt(axis, 0.5))
  if (!axis.range) return { at }
  const width = (axis.scale === 'log' ? Math.log10(axis.max / axis.min) : axis.max - axis.min) / 10
  let lo = at
  let hi = axis.scale === 'log' ? lo * 10 ** width : lo + width
  if (hi > axis.max) { hi = axis.max; lo = axis.scale === 'log' ? hi / 10 ** width : hi - width }
  lo = Math.max(axis.min, lo)
  const range = [axisSnapOf(drawn, lo), axisSnapOf(drawn, hi)]
  return { at: range[0], range }
}

/** How many steps a key moves a marker (Shift or Page keys: ten), 'min' or 'max' for Home and End, or null. */
export function axisKeySteps(key, shiftKey = false) {
  const many = shiftKey ? 10 : 1
  if (key === 'ArrowRight' || key === 'ArrowUp') return many
  if (key === 'ArrowLeft' || key === 'ArrowDown') return -many
  if (key === 'PageUp') return 10
  if (key === 'PageDown') return -10
  if (key === 'Home') return 'min'
  if (key === 'End') return 'max'
  return null
}

/**
 * A held marker after a key: `held` { at, range? }, `part` 'move' (the marker, or the whole range keeping its width),
 * 'lo' or 'hi' (a range's end, never past the other, within the board's rangeWidth). → { held, said? } (said: why it
 * stopped), or null for a key that does not move it.
 */
export function axisKeyMove(drawn, held, { key, shiftKey = false, part = 'move' } = {}) {
  const steps = axisKeySteps(key, shiftKey)
  if (steps === null || !held) return null
  const axis = drawn.axis
  const go = (value) => (steps === 'min' ? axis.min : steps === 'max' ? axis.max : axisNudge(drawn, value, steps))
  if (!held.range) return { held: { at: axisSnapOf(drawn, go(held.at)) } }
  const [lo, hi] = held.range
  if (part === 'move') {
    const width = distance(axis, lo, hi)
    let a
    let b
    if (steps === 'min') { a = axis.min; b = axis.scale === 'log' ? a * 10 ** width : a + width } else if (steps === 'max') { b = axis.max; a = axis.scale === 'log' ? b / 10 ** width : b - width } else {
      a = axisNudge(drawn, lo, steps)
      b = axis.scale === 'log' ? hi * (a / lo) : hi + (a - lo)
      if (b > axis.max) { b = axis.max; a = axis.scale === 'log' ? b / 10 ** width : b - width }
    }
    const range = [axisSnapOf(drawn, Math.max(axis.min, a)), axisSnapOf(drawn, Math.min(axis.max, b))]
    return { held: { at: range[0], range } }
  }
  const width = ruleOf(drawn, 'rangeWidth')
  let value = axisSnapOf(drawn, go(part === 'lo' ? lo : hi))
  let said = ''
  if (part === 'lo' && value > hi) { value = hi; said = 'The low end stays at or below the high end.' }
  if (part === 'hi' && value < lo) { value = lo; said = 'The high end stays at or above the low end.' }
  const other = part === 'lo' ? hi : lo
  const far = (d) => (axis.scale === 'log' ? (part === 'lo' ? other / 10 ** d : other * 10 ** d) : (part === 'lo' ? other - d : other + d))
  const w = distance(axis, value, other)
  if (Number.isFinite(width?.max) && w > width.max) { value = axisSnapOf(drawn, far(width.max)); said = 'This range is as wide as the board allows: commit to a narrower band.' }
  if (Number.isFinite(width?.min) && w < width.min) { value = axisSnapOf(drawn, far(width.min)); said = 'This range is as narrow as the board allows.' }
  const range = part === 'lo' ? [Math.min(value, hi), hi] : [lo, Math.max(value, lo)]
  return { held: { at: range[0], range }, ...(said && { said }) }
}

/** The held marker in words ("2015", "10% to 16%"). */
export const heldWords = (drawn, held) => (held?.range ? `${axisWords(drawn, held.range[0])} to ${axisWords(drawn, held.range[1])}` : held ? axisWords(drawn, held.at) : 'not placed')

/**
 * The drawn board once the keyboard puts a marker down: on the line at `held` (a range at its two ends), or back in the
 * tray (held null). What the canvas would hold after the same drag, for useComponentTaking's onMove.
 */
export function axisDrawnAfter(drawn, cardId, held) {
  if (!drawn?.axis || !drawn.cards.some((card) => card.id === cardId)) return null
  const line = lineOf(drawn)
  const tray = trayOf(drawn)
  return {
    ...drawn,
    cards: drawn.cards.map((card) => {
      if (card.id !== cardId) return card
      const { at: _at, range: _range, row: _row, ...rest } = card
      if (!held) return { ...rest, laneId: tray }
      const out = { ...rest, laneId: line, at: held.range ? held.range[0] : held.at }
      if (drawn.axis.rows) out.row = card.row ?? drawn.axis.rows[0].id
      if (held.range) out.range = [held.range[0], held.range[1]]
      return out
    }),
  }
}

// ---------------------------------------------------------------------------------------------
// The tree.

const treeAsked = (board) => [...new Set((board?.quiz?.questions || []).flatMap((q) => q.cards || []))]
const homeOf = (board) => board.quiz?.questions?.[0]?.lanes?.[0] || board.lanes?.[0]?.id

/** The tree's cards as the keyboard row reads them: each card to place, with the card it sits under now (or not placed). */
export function treeKeyStage(drawn) {
  if (!drawn?.quiz || !drawn.nest) return null
  const tray = drawn.quiz.tray
  const byId = new Map(drawn.cards.map((card) => [card.id, card]))
  const chips = treeAsked(drawn).map((id) => byId.get(id)).filter(Boolean).map((card) => {
    const parent = card.laneId !== tray && card.parentId ? byId.get(card.parentId) : null
    return { id: card.id, label: String(card.label ?? ''), placed: Boolean(parent), under: parent ? String(parent.label ?? '') : '' }
  })
  return { chips }
}

/** The cards `cardId` may go under: every card in the tree but itself and the cards under it, "Not placed" first. */
export function treeTargets(drawn, cardId) {
  const tray = drawn.quiz.tray
  const below = new Set([cardId])
  for (let grew = true; grew;) {
    grew = false
    for (const card of drawn.cards) if (card.parentId && below.has(card.parentId) && !below.has(card.id)) { below.add(card.id); grew = true }
  }
  const home = homeOf(drawn)
  const inTree = drawn.cards.filter((card) => card.laneId === home && !below.has(card.id))
  return [{ id: tray, label: 'Not placed', tray: true }, ...inTree.map((card) => ({ id: card.id, label: String(card.label ?? ''), tray: false }))]
}

/** The drawn board once the keyboard puts a card under `parentId` (or, the tray's id, back in the tray). */
export function treeDrawnAfter(drawn, cardId, parentId) {
  if (!drawn?.quiz || !drawn.cards.some((card) => card.id === cardId)) return null
  const tray = drawn.quiz.tray
  const home = homeOf(drawn)
  if (parentId !== tray && !drawn.cards.some((card) => card.id === parentId && card.laneId === home)) return null
  // last under its new parent: after the order keys its siblings have
  const siblings = drawn.cards.filter((card) => card.id !== cardId && card.parentId === parentId && typeof card.order === 'string').map((card) => card.order).sort()
  const order = siblings.length ? siblings[siblings.length - 1] + 'V' : 'V'
  return {
    ...drawn,
    cards: drawn.cards.map((card) => {
      if (card.id !== cardId) return card
      const { parentId: _p, order: _o, ...rest } = card
      return parentId === tray ? { ...rest, laneId: tray } : { ...rest, laneId: home, parentId, order }
    }),
  }
}

/** What the live region says at each step. */
export const ROUND2_KEY_WORDS = Object.freeze({
  axisHint: 'Answer with the keyboard: arrow keys choose a marker, Enter picks it up, Left and Right move it along the line (Shift, Page Up or Page Down for ten steps, Home and End for the ends), Enter puts it there. Delete takes it off the line, Escape cancels.',
  rangeHint: 'Answer with the keyboard: Enter picks up your range. Tab between the whole range, its low end and its high end; Left and Right move the one you are on (Shift for ten steps). Enter puts it there, Escape cancels.',
  treeHint: 'Answer with the keyboard: arrow keys choose a card, Enter picks it up, arrow keys choose the card to put it under, Enter puts it there. Escape cancels.',
  chip: (chip) => `${chip.label}, ${chip.placed ? (chip.under !== undefined ? `under ${chip.under}` : `at ${chip.words}`) : 'not placed'}.`,
  pickedAxis: (label, words, range) => (range ? `Picked up ${label}, ${words}. Tab to its low or high end; Left and Right move it; Enter puts it there.` : `Picked up ${label}, at ${words}. Left and Right move it; Enter puts it there.`),
  pickedTree: (label) => `Picked up ${label}. Choose the card to put it under with the arrow keys, then press Enter.`,
  at: (words) => `${words}.`,
  placedAxis: (label, words) => `${label} placed at ${words}.`,
  placedTree: (label, target) => (target.tray ? `${label} taken back: not placed.` : `${label} placed under ${target.label}.`),
  taken: (label) => `${label} taken off the line: not placed.`,
  cancelled: (label) => `${label} put down where it was.`,
  submitted: (again) => `You answered this one. Choose ${again} to answer again.`,
  busy: 'Your answer is being checked. Press Enter again in a moment.',
  once: 'Answered: here’s the truth. An estimate is answered once.',
})
