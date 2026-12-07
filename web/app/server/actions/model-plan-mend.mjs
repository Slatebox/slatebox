// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A canvas plan the in-app conversation's model wrote (modelPlans: sessionPrincipal), its slips mended before
// normalizePlan and the check (slate-operations.mjs), where each slip has one meaning only:
//
//   - A note's id written as `id: "client"` beside one new note, not `ids: ["client"]`: the note is that id, and
//     the lines drawn to it later in the plan find it.
//   - No shape on a new note (no preset, not copied from a connected note): a plain note, a rectangle.
//   - A shape the canvas does not have: a name it does have under another word ("rounded", "oval", "rhombus") is
//     read as that shape; any other ("cylinder", "cloud") is a plain note, which the architecture look then dresses
//     by its role (architecture-look.mjs), as it does every part.
//   - A look the canvas does not have, written as a web page's style (borderRadius, boxShadow, padding): taken out,
//     the note keeps everything else; textAlign is read as textXAlign; a note's look written beside its words instead
//     of in its style (backgroundColor on the operation) is moved into its style; a new note's size written in its
//     style (style.width, style.height) is the note's own width and height, and a style inside update changes is
//     those changes (2026-12-07, Gemini 3.5 Flash drafts replayed from TEST: 11 refused, 11 drawn once mended).
//
// The welcome slate's first starter, "Draw the architecture of a URL shortener", failed 4 of 6 times on TEST
// (2026-12-07, Gemini 3.5 Flash): each draft was refused for one of these slips, and the free request's share of the
// day was spent before the repair call could run, so the person saw "Slatebox couldn't turn that into a change". The
// three refused plans are fixtures/ask-notes/url-shortener-*.json.
//
// Anything else is still refused as written. Pure: a plan in, a plan out; the input is not changed.
import { NODE_KEYS, NODE_INTENT_KEYS, NODE_STYLE_KEYS, CONNECTOR_STYLE_KEYS, OPERATION_FIELDS, contractLists } from 'slateboxjs/operations'

const NODE_CHANGES = new Set([...Object.keys(NODE_KEYS), ...Object.keys(NODE_INTENT_KEYS)])
const NODE_STYLE = new Set(NODE_STYLE_KEYS)
const CONNECTOR_STYLE = new Set(CONNECTOR_STYLE_KEYS)
const ADD_FIELDS = new Set(OPERATION_FIELDS.add_nodes)

/** Web-page look words with no meaning on the canvas: taken out of a note's style or changes, and a line's style. */
const LOOK_ONLY = new Set([
  'borderRadius', 'cornerRadius', 'radius', 'rounded', 'rx', 'ry', 'padding', 'paddingX', 'paddingY', 'margin',
  'boxShadow', 'shadow', 'textShadow', 'zIndex', 'cursor', 'lineHeight', 'letterSpacing', 'whiteSpace', 'overflow',
])
/** A shape the canvas has, said another way. */
const SHAPE_WORDS = Object.freeze({
  rect: 'rectangle', box: 'rectangle', square: 'rectangle', process: 'rectangle',
  rounded: 'roundedrectangle', roundrect: 'roundedrectangle', roundedrect: 'roundedrectangle', pill: 'roundedrectangle', capsule: 'roundedrectangle',
  oval: 'ellipse', rhombus: 'diamond', decision: 'diamond', note: 'stickynote', sticky: 'stickynote', postit: 'stickynote',
})
const TEXT_ALIGN = Object.freeze({ left: 'left', center: 'middle', centre: 'middle', middle: 'middle', right: 'right' })

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const squash = (word) => String(word).toLowerCase().replace(/[\s_-]+/g, '')

/** The canvas's name for a shape written as a word, or null when it has none. */
export function shapeOf(word, shapes = contractLists().shapes) {
  if (typeof word !== 'string' || !word.trim()) return null
  const key = squash(word)
  const named = shapes.find((shape) => squash(shape) === key)
  return named ?? SHAPE_WORDS[key] ?? null
}

// A style or changes object with web-page look words taken out and textAlign read as textXAlign.
function lookOf(values, allowed, where, changes) {
  if (!isObject(values)) return values
  let next = values
  const edit = () => (next === values ? (next = { ...values }) : next)
  if (values.textAlign !== undefined && !allowed.has('textAlign') && allowed.has('textXAlign')) {
    const read = TEXT_ALIGN[String(values.textAlign).toLowerCase()]
    delete edit().textAlign
    if (read && next.textXAlign === undefined) {
      next.textXAlign = read
      changes.push(`${where} textAlign read as textXAlign "${read}".`)
    } else changes.push(`${where} textAlign taken out.`)
  }
  for (const key of Object.keys(values)) {
    if (allowed.has(key) || !LOOK_ONLY.has(key)) continue
    delete edit()[key]
    changes.push(`${where} ${key} taken out (the canvas has no such look).`)
  }
  return next
}

/**
 * The plan with its one-meaning slips mended. → { plan, changes } (changes: what was done, in words, for logs and tests).
 * shapes: the canvas's shape names (the engine's, by default).
 */
export function mendModelPlan(plan, { shapes = contractLists().shapes } = {}) {
  if (!isObject(plan) || !Array.isArray(plan.operations)) return { plan, changes: [] }
  const changes = []
  const operations = plan.operations.map((op, index) => {
    if (!isObject(op)) return op
    const prefix = `Operation ${index + 1}`
    if (op.kind === 'add_nodes') {
      const next = { ...op }
      if (typeof next.id === 'string' && next.id && next.ids === undefined && (next.count === undefined || next.count === 1)) {
        next.ids = [next.id]
        delete next.id
        changes.push(`${prefix} id read as ids ["${next.ids[0]}"].`)
      }
      // a note's look written beside its words is moved into its style
      for (const key of Object.keys(next)) {
        if (ADD_FIELDS.has(key) || !NODE_STYLE.has(key)) continue
        next.style = { ...(isObject(next.style) ? next.style : {}), [key]: next[key] }
        delete next[key]
        changes.push(`${prefix} ${key} moved into its style.`)
      }
      // a new note's size written in its style (style.width): the note's own width and height
      if (isObject(next.style)) {
        for (const key of ['width', 'height']) {
          if (next.style[key] === undefined || NODE_STYLE.has(key) || !ADD_FIELDS.has(key)) continue
          const { [key]: size, ...rest } = next.style
          next.style = rest
          if (next[key] === undefined) {
            next[key] = size
            changes.push(`${prefix} style ${key} read as the note's ${key}.`)
          } else changes.push(`${prefix} style ${key} taken out (the note has its own).`)
        }
      }
      if (isObject(next.style)) next.style = lookOf(next.style, NODE_STYLE, `${prefix} style`, changes)
      const special = next.media !== undefined || next.photo !== undefined || next.ink !== undefined
      const connects = isObject(next.placement) && next.placement.connect === true
      if (!special && typeof next.shape === 'string') {
        const read = shapeOf(next.shape, shapes)
        if (read !== next.shape) {
          changes.push(`${prefix} shape "${next.shape}" read as "${read ?? 'rectangle'}".`)
          next.shape = read ?? 'rectangle'
        }
      } else if (!special && next.shape === undefined && next.preset === undefined && !connects) {
        next.shape = 'rectangle'
        changes.push(`${prefix} shape read as "rectangle" (a plain note).`)
      }
      return next
    }
    if (op.kind === 'update_nodes' && isObject(op.changes)) {
      // a note's look written as a style inside its changes (changes.style.backgroundColor): the changes themselves,
      // each key the changes do not already set
      let given = op.changes
      if (isObject(given.style) && !NODE_CHANGES.has('style')) {
        const { style, ...rest } = given
        given = { ...Object.fromEntries(Object.entries(style).filter(([key]) => rest[key] === undefined)), ...rest }
        changes.push(`${prefix} changes style read as its changes.`)
      }
      let changesOf = lookOf(given, NODE_CHANGES, `${prefix} changes`, changes)
      if (typeof changesOf.shape === 'string') {
        const read = shapeOf(changesOf.shape, shapes)
        if (read !== changesOf.shape) {
          changesOf = { ...changesOf }
          if (read) changesOf.shape = read
          else delete changesOf.shape
          changes.push(read ? `${prefix} shape "${op.changes.shape}" read as "${read}".` : `${prefix} shape "${op.changes.shape}" taken out (the note keeps its shape).`)
        }
      }
      return changesOf === op.changes ? op : { ...op, changes: changesOf }
    }
    if (op.kind === 'connect_nodes' && isObject(op.style)) {
      const style = lookOf(op.style, CONNECTOR_STYLE, `${prefix} style`, changes)
      return style === op.style ? op : { ...op, style }
    }
    return op
  })
  return changes.length ? { plan: { ...plan, operations }, changes } : { plan, changes }
}
