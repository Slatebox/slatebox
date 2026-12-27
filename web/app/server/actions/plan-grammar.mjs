// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The canvas edit grammar every caller gets (slates.applyOperations, edit_slate): the forms agents reach for first
// are read as the contract's own words before the plan is checked, and a refused plan is answered with what was
// wrong, what that operation kind takes, and one example that passes.
//
// PROD, 2026-12-02 to 2026-12-16 (execRuns, error codes and messages only): edit_slate failed 15 of 40 times and
// applyOperations 247 of 344, 196 of them previews refused while agents guessed the vocabulary. The guesses:
//   - `ids` (or `id`, `nodeIds`) beside the operation instead of `target: {ids}`; a selector written as "a" or ["a", "b"]
//   - the note's look beside the operation (backgroundColor on update_nodes) or under `style` in its changes
//   - CSS words for look keys: color / fontColor / textColor for foregroundColor, background / fill for backgroundColor
//   - `ops` for operations, no message, a kind in the singular (add_node, update_note), `nodes: [...]` for many notes
//   - "center" for middle and counts written "3" (the engine's normalizePlan)
//
// Every reading here has one meaning only. Anything with two (color and foregroundColor both given with different
// values; a `nodes` item that is not an object) is not guessed at: it gets a clear refusal (problems). Anything the
// grammar does not know is left exactly as written for the engine's check to refuse, and teachPlanError then says
// how to write it. Pure: a plan in, a plan out; the input is not changed.
import {
  CONNECTOR_KEYS, CONNECTOR_STYLE_KEYS, NODE_INTENT_KEYS, NODE_KEYS, NODE_STYLE_KEYS, OPERATION_FIELDS,
  SLATE_KEYS, SLATE_OPERATION_KINDS, groupPlanErrors, naturalOperationFallback, normalizePlan,
} from 'slateboxjs/operations'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { withoutSolids } from '../common/solid-fields.mjs'
import { describedHere } from '../common/design-fields.mjs'
import { shapeSaid } from './shape-words.mjs'

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const isId = (value) => typeof value === 'string' && value.trim().length > 0
const idList = (value) => Array.isArray(value) && value.length > 0 && value.every(isId)
const squash = (word) => String(word).toLowerCase().replace(/[\s_-]+/g, '')

const CANVAS_KINDS = new Set(SLATE_OPERATION_KINDS)
const NODE_CHANGE_KEYS = [...Object.keys(NODE_KEYS), ...Object.keys(NODE_INTENT_KEYS)]
const NODE_CHANGES = new Set(NODE_CHANGE_KEYS)
const NODE_STYLE = new Set(NODE_STYLE_KEYS)
const CONNECTOR_CHANGES = new Set(Object.keys(CONNECTOR_KEYS))
const CONNECTOR_STYLE = new Set(CONNECTOR_STYLE_KEYS)

// ---------- kinds ----------

// "add_node", "addNotes", "Update-Note", "remove_nodes": the verb and the thing, read as the contract's kind.
const VERBS = { add: 'add', create: 'add', update: 'update', edit: 'update', change: 'update', delete: 'delete', remove: 'delete', duplicate: 'duplicate', copy: 'duplicate', connect: 'connect', link: 'connect', disconnect: 'disconnect', unlink: 'disconnect', arrange: 'arrange', layout: 'arrange' }
const NOTE_WORDS = new Set(['node', 'nodes', 'note', 'notes'])
const KIND_WORDS = Object.freeze({ updateconnection: 'update_connections', updateconnections: 'update_connections', updateline: 'update_connections', updatelines: 'update_connections', updateslate: 'update_slate', tidyink: 'tidy_ink' })

/** The contract's kind for a kind written another way, or null when it names none (or names two). */
export function kindOf(word) {
  if (typeof word !== 'string' || !word.trim()) return null
  if (CANVAS_KINDS.has(word)) return word
  const spaced = word.trim().replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[\s_-]+/).filter(Boolean)
  const joined = spaced.join('')
  if (KIND_WORDS[joined]) return KIND_WORDS[joined]
  if (spaced.length === 2 && VERBS[spaced[0]] && NOTE_WORDS.has(spaced[1])) {
    const kind = `${VERBS[spaced[0]]}_nodes`
    return CANVAS_KINDS.has(kind) ? kind : null
  }
  return null
}

// ---------- look keys ----------

// Words for a note's look keys, each with one meaning on a note. Matched without case, spaces, _ or -.
const NOTE_KEY_WORDS = Object.freeze({
  color: 'foregroundColor', fontcolor: 'foregroundColor', textcolor: 'foregroundColor', fgcolor: 'foregroundColor', foreground: 'foregroundColor', fontcolour: 'foregroundColor', textcolour: 'foregroundColor', colour: 'foregroundColor',
  background: 'backgroundColor', bgcolor: 'backgroundColor', bg: 'backgroundColor', fill: 'backgroundColor', fillcolor: 'backgroundColor', fillcolour: 'backgroundColor', backgroundcolour: 'backgroundColor',
  stroke: 'borderColor', strokecolor: 'borderColor', outlinecolor: 'borderColor', bordercolour: 'borderColor', strokewidth: 'borderWidth', borderstyle: 'borderStyle',
  font: 'fontFamily', fontface: 'fontFamily', textalign: 'textXAlign', align: 'textXAlign', horizontalalign: 'textXAlign', verticalalign: 'textYAlign', valign: 'textYAlign',
  label: 'text', content: 'text', rotation: 'rotationAngle', rotate: 'rotationAngle', angle: 'rotationAngle', url: 'link', href: 'link',
})
// A line's look keys said another way.
const LINE_KEY_WORDS = Object.freeze({
  color: 'lineColor', colour: 'lineColor', stroke: 'lineColor', strokecolor: 'lineColor', linecolour: 'lineColor',
  width: 'lineWidth', strokewidth: 'lineWidth', thickness: 'lineWidth', text: 'label', title: 'label', opacity: 'lineOpacity', dash: 'lineDash',
})
// Keys a value of which says where the note is or how big: read into x/y and width/height.
const POINT_WORDS = new Set(['position', 'pos', 'at', 'location'])
const SIZE_WORDS = new Set(['size', 'dimensions'])

/** The key's own name in `allowed` for a key written another way (case, snake_case, a CSS word), or null. */
function keyOf(key, allowed, words) {
  if (allowed.has(key)) return key
  const plain = squash(key)
  for (const name of allowed) if (squash(name) === plain) return name
  const read = words[plain]
  return read && allowed.has(read) ? read : null
}

const HEX = /^(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i
/** A hex color written without its #: "336699" read as "#336699" (only with a digit in it: "facade" is a word). */
function colorOf(key, value) {
  if (!/Color$/.test(key) || typeof value !== 'string') return value
  const raw = value.trim()
  return HEX.test(raw) && /\d/.test(raw) ? `#${raw}` : value
}

/**
 * A look object (add_nodes style, update_nodes changes, a line's style or changes) with every key read as the
 * contract's word. A key read two ways (fontColor and foregroundColor with different values) is a problem.
 */
function readKeys(values, allowed, words, where, changes, problems) {
  if (!isObject(values)) return values
  const next = {}
  const from = {}
  let changed = false
  const put = (name, value, key) => {
    if (name !== key || value !== values[key]) changed = true
    if (Object.hasOwn(from, name)) {
      changed = true
      if (JSON.stringify(next[name]) !== JSON.stringify(value)) problems.push(`${/^Operation \d+/.exec(where)?.[0] ?? where} sets ${name} twice (${from[name]} and ${key}). Give ${name} once.`)
      return
    }
    next[name] = value
    from[name] = key
    if (name !== key) changes.push(`${where} ${key} read as ${name}.`)
  }
  for (const [key, raw] of Object.entries(values)) {
    const word = squash(key)
    // where a note is and how big, as one value
    if (words === NOTE_KEY_WORDS && isObject(raw) && ((POINT_WORDS.has(word) && allowed.has('x')) || (SIZE_WORDS.has(word) && allowed.has('width')))) {
      const sides = POINT_WORDS.has(word) ? ['x', 'y'] : ['width', 'height']
      changed = true
      for (const side of sides) if (raw[side] !== undefined) put(side, raw[side], `${key}.${side}`)
      continue
    }
    const name = keyOf(key, allowed, words)
    // a CSS background or a label must be a word to be a note's fill or text; anything else is left for the check
    const wrongType = name && name !== key && (name === 'backgroundColor' || name === 'text') && typeof raw !== 'string'
    if (!name || wrongType) {
      next[key] = raw
      continue
    }
    put(name, colorOf(name, raw), key)
  }
  return changed ? next : values
}

// ---------- selectors ----------

const ID_FIELDS = ['ids', 'id', 'nodeIds', 'noteIds', 'nodeId', 'noteId', 'targetIds', 'targetId']

/** A selector written as an id, a list of ids, or {id}: read as {ids}. Anything else is left as written. */
function selectorOf(value) {
  if (isId(value)) return { ids: [value] }
  if (idList(value)) return { ids: value }
  if (!isObject(value)) return value
  const named = ID_FIELDS.filter((field) => value[field] !== undefined)
  if (named.length !== 1 || named[0] === 'ids' && idList(value.ids)) return value
  const raw = value[named[0]]
  const ids = isId(raw) ? [raw] : idList(raw) ? raw : null
  if (!ids) return value
  const { [named[0]]: _, ...rest } = value
  return { ...rest, ids }
}

const sameSelector = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// ---------- operations ----------

// The kinds whose notes are named by `target`, and those of them that take no `ids` of their own (duplicate_nodes'
// and tidy_ink's ids name the notes they make).
const TARGET_KINDS = new Set(['update_nodes', 'delete_nodes', 'arrange_nodes', 'duplicate_nodes', 'tidy_ink'])
const LOOSE_ID_KINDS = new Set(['update_nodes', 'delete_nodes', 'arrange_nodes'])
const LINE_KINDS = new Set(['connect_nodes', 'disconnect_nodes', 'update_connections'])

function readTarget(op, where, changes, problems) {
  const fields = OPERATION_FIELDS[op.kind]
  const loose = LOOSE_ID_KINDS.has(op.kind) ? ID_FIELDS.filter((field) => op[field] !== undefined && !fields.includes(field)) : []
  let next = op
  if (loose.length) {
    const lists = loose.map((field) => (isId(op[field]) ? [op[field]] : idList(op[field]) ? op[field] : null))
    if (lists.every(Boolean)) {
      const ids = [...new Set(lists.flat())]
      if (op.target !== undefined && !sameSelector(selectorOf(op.target), { ids })) {
        problems.push(`${where} names its notes twice (target and ${loose.join(', ')}). Give target only: {"ids": [...]}.`)
        return op
      }
      next = { ...op, target: { ids } }
      for (const field of loose) delete next[field]
      changes.push(`${where} ${loose.join(', ')} read as target {ids}.`)
    }
  }
  if (next.target !== undefined) {
    const target = selectorOf(next.target)
    if (target !== next.target) {
      changes.push(`${where} target read as {ids}.`)
      next = next === op ? { ...op, target } : Object.assign(next, { target })
    }
  }
  return next
}

function readEnds(op, where, changes) {
  let next = op
  const renames = op.kind === 'connect_nodes' ? { source: 'from', target: 'to', fromId: 'from', toId: 'to', fromIds: 'from', toIds: 'to' } : { source: 'from', target: 'to', fromId: 'from', toId: 'to' }
  for (const [word, end] of Object.entries(renames)) {
    if (op[word] === undefined || op[end] !== undefined || OPERATION_FIELDS[op.kind].includes(word)) continue
    if (next === op) next = { ...op }
    next[end] = next[word]
    delete next[word]
    changes.push(`${where} ${word} read as ${end}.`)
  }
  for (const end of ['from', 'to']) {
    if (next[end] === undefined) continue
    const read = selectorOf(next[end])
    if (read === next[end]) continue
    if (next === op) next = { ...op }
    next[end] = read
    changes.push(`${where} ${end} read as {ids}.`)
  }
  return next
}

// The fields an add_nodes may take beside each item of `nodes: [...]`, given to every note it makes.
const SHARED_ADD = ['shape', 'preset', 'width', 'height', 'style', 'placement']

/** `nodes: [{id, text, x, y, ...}]` on an add_nodes or update_nodes: one operation per item. */
function spreadNotes(op, where, changes, problems) {
  const listField = ['nodes', 'notes', 'items'].find((field) => op[field] !== undefined && !OPERATION_FIELDS[op.kind].includes(field))
  if (!listField) return [op]
  const items = op[listField]
  if (!Array.isArray(items) || !items.length || !items.every(isObject)) {
    problems.push(`${where} ${listField} must be a list of note objects; or write one ${op.kind} per note.`)
    return [op]
  }
  const { [listField]: _, kind, ...shared } = op
  if (shared.count === items.length) delete shared.count
  if (kind === 'add_nodes') {
    const stray = Object.keys(shared).filter((key) => !SHARED_ADD.includes(key))
    if (stray.length) {
      problems.push(`${where} gives ${stray.join(', ')} beside ${listField}. Put each note's own fields in its item.`)
      return [op]
    }
    changes.push(`${where} ${listField} read as ${items.length} add_nodes.`)
    return items.map((item) => {
      const { id, ids, ...rest } = item
      const next = { kind, ...shared, ...rest }
      if (isObject(shared.style) && isObject(rest.style)) next.style = { ...shared.style, ...rest.style }
      if (ids !== undefined) next.ids = ids
      else if (id !== undefined) next.ids = [id]
      return next
    })
  }
  if (kind === 'update_nodes') {
    if (Object.keys(shared).length) {
      problems.push(`${where} gives ${Object.keys(shared).join(', ')} beside ${listField}. Put each note's changes in its item with its id.`)
      return [op]
    }
    if (!items.every((item) => isId(item.id) || idList(item.ids))) {
      problems.push(`${where} ${listField}: each item needs the id of the note it changes.`)
      return [op]
    }
    changes.push(`${where} ${listField} read as ${items.length} update_nodes.`)
    return items.map(({ id, ids, changes: given, ...rest }) => ({
      kind,
      target: { ids: ids ?? [id] },
      changes: isObject(given) ? { ...rest, ...given } : rest,
    }))
  }
  return [op]
}

/** A note's look written beside the operation (backgroundColor on update_nodes), moved where the kind keeps it. */
function gatherLoose(op, at, allowed, where, changes, problems) {
  const fields = OPERATION_FIELDS[op.kind]
  const placeWord = (key) => allowed.has('x') && isObject(op[key]) && (POINT_WORDS.has(squash(key)) || SIZE_WORDS.has(squash(key)))
  const loose = Object.keys(op).filter((key) => !fields.includes(key) && !ID_FIELDS.includes(key) && (keyOf(key, allowed, NOTE_KEY_WORDS) || placeWord(key)))
  if (!loose.length) return op
  if (op[at] !== undefined && !isObject(op[at])) return op
  const next = { ...op, [at]: { ...(op[at] || {}) } }
  for (const key of loose) {
    if (Object.hasOwn(next[at], key) && JSON.stringify(next[at][key]) !== JSON.stringify(op[key])) {
      problems.push(`${where} gives ${key} twice, beside the operation and in ${at}. Give it in ${at} only.`)
      return op
    }
    next[at][key] = op[key]
    delete next[key]
  }
  changes.push(`${where} ${loose.join(', ')} moved into ${at}.`)
  return next
}

/** holder.shape said in a word of the shape menu's or of people's (shape-words.mjs), as the canvas takes it. */
function readShape(holder, where, changes) {
  const said = holder.shape
  const read = typeof said === 'string' ? shapeSaid(said) : null
  if (!read || read === said || (typeof read === 'string' && read === said.toLowerCase())) return holder
  changes.push(`${where} shape "${said}" read as ${typeof read === 'string' ? `"${read}"` : `the shape menu's ${read.name}`}.`)
  return { ...holder, shape: read }
}

function readOperation(op, where, changes, problems) {
  let next = op
  let oneByWord = false
  // the kind, under its own name or as type/op/action
  if (next.kind === undefined) {
    const word = ['type', 'op', 'action'].find((field) => typeof next[field] === 'string' && kindOf(next[field]))
    if (word) {
      const { [word]: kind, ...rest } = next
      next = { kind: kindOf(kind), ...rest }
      oneByWord = kindOf(kind) === 'add_nodes' && /(node|note)$/i.test(kind.trim())
      changes.push(`${where} ${word} read as kind "${next.kind}".`)
    }
  }
  let one = false
  if (typeof next.kind === 'string' && !CANVAS_KINDS.has(next.kind)) {
    const kind = kindOf(next.kind)
    one = kind === 'add_nodes' && /(node|note)$/i.test(next.kind.trim())
    if (kind) {
      changes.push(`${where} kind "${next.kind}" read as "${kind}".`)
      next = { ...next, kind }
    }
  }
  if (!CANVAS_KINDS.has(next.kind)) return [next]
  const spread = spreadNotes(next, where, changes, problems)
  return spread.map((item) => readOne(item, where, changes, problems, one || oneByWord || spread.length > 1 || spread[0] !== next))
}

function readOne(op, where, changes, problems, one = false) {
  let next = op
  const kind = next.kind
  if (TARGET_KINDS.has(kind)) next = readTarget(next, where, changes, problems)
  if (LINE_KINDS.has(kind)) next = readEnds(next, where, changes)
  if (kind === 'add_nodes') {
    if (isObject(next.changes) && next.style === undefined) {
      next = { ...next, style: next.changes }
      delete next.changes
      changes.push(`${where} changes read as style.`)
    }
    // id beside one note: its ids
    if (isId(next.id) && next.ids === undefined && (next.count === undefined || next.count === 1)) {
      next = { ...next, ids: [next.id] }
      delete next.id
      changes.push(`${where} id read as ids.`)
    }
    // where and how big, as one value
    for (const [words, keys] of [[POINT_WORDS, ['x', 'y']], [SIZE_WORDS, ['width', 'height']]]) {
      const word = Object.keys(next).find((key) => words.has(squash(key)) && isObject(next[key]) && !OPERATION_FIELDS.add_nodes.includes(key))
      if (!word || keys.some((key) => next[key] !== undefined)) continue
      const value = next[word]
      next = { ...next }
      delete next[word]
      for (const key of keys) if (value[key] !== undefined) next[key] = value[key]
      changes.push(`${where} ${word} read as ${keys.join(' and ')}.`)
    }
    // the words of the note under another name
    for (const word of ['label', 'content']) {
      if (typeof next[word] === 'string' && next.text === undefined && !OPERATION_FIELDS.add_nodes.includes(word)) {
        next = { ...next, text: next[word] }
        delete next[word]
        changes.push(`${where} ${word} read as text.`)
      }
    }
    next = gatherLoose(next, 'style', NODE_STYLE, where, changes, problems)
    if (isObject(next.style)) {
      const style = readKeys(next.style, NODE_STYLE, NOTE_KEY_WORDS, `${where} style`, changes, problems)
      if (style !== next.style) next = { ...next, style }
    }
    const special = next.media !== undefined || next.photo !== undefined || next.ink !== undefined
    // no count on a kind said in the singular (add_note) or one item of a nodes list: one note. (Anywhere else a
    // missing count stays missing, as normalizePlan leaves it: with ids it reads ids.length.)
    if (next.count === undefined && !Array.isArray(next.ids) && one) {
      next = { ...next, count: 1 }
      changes.push(`${where} count read as 1.`)
    }
    // no shape: a plain note, as the canvas draws one
    if (!special && next.shape === undefined && next.preset === undefined && !(isObject(next.placement) && next.placement.connect === true)) {
      next = { ...next, shape: 'rectangle' }
      changes.push(`${where} shape read as "rectangle".`)
    }
    return readShape(next, where, changes)
  }
  if (kind === 'update_nodes') {
    // the look under style, beside the operation or inside its changes
    if (isObject(next.style)) {
      const { style, ...rest } = next
      const merged = { ...style, ...(isObject(rest.changes) ? rest.changes : {}) }
      if (rest.changes !== undefined && !isObject(rest.changes)) return next
      if (isObject(rest.changes) && Object.keys(style).some((key) => Object.hasOwn(rest.changes, key) && JSON.stringify(rest.changes[key]) !== JSON.stringify(style[key]))) {
        problems.push(`${where} gives a key in both style and changes. Put the note's changes in changes only.`)
        return next
      }
      next = { ...rest, changes: merged }
      changes.push(`${where} style read as changes.`)
    }
    if (isObject(next.changes) && isObject(next.changes.style) && !NODE_CHANGES.has('style')) {
      const { style, ...rest } = next.changes
      if (Object.keys(style).some((key) => Object.hasOwn(rest, key) && JSON.stringify(rest[key]) !== JSON.stringify(style[key]))) {
        problems.push(`${where} gives a key in both changes and changes.style. Put the note's changes in changes only.`)
        return next
      }
      next = { ...next, changes: { ...style, ...rest } }
      changes.push(`${where} changes.style read as changes.`)
    }
    next = gatherLoose(next, 'changes', NODE_CHANGES, where, changes, problems)
    if (isObject(next.changes)) {
      const read = readShape(readKeys(next.changes, NODE_CHANGES, NOTE_KEY_WORDS, `${where} changes`, changes, problems), `${where} changes`, changes)
      if (read !== next.changes) next = { ...next, changes: read }
    }
    return next
  }
  if (kind === 'connect_nodes' && isObject(next.style)) {
    const style = readKeys(next.style, CONNECTOR_STYLE, LINE_KEY_WORDS, `${where} style`, changes, problems)
    if (style !== next.style) next = { ...next, style }
  }
  if (kind === 'update_connections' && isObject(next.changes)) {
    const read = readKeys(next.changes, CONNECTOR_CHANGES, LINE_KEY_WORDS, `${where} changes`, changes, problems)
    if (read !== next.changes) next = { ...next, changes: read }
  }
  if (kind === 'update_slate' && isObject(next.changes)) {
    const read = readKeys(next.changes, new Set(Object.keys(SLATE_KEYS)), { title: 'name' }, `${where} changes`, changes, problems)
    if (read !== next.changes) next = { ...next, changes: read }
  }
  return next
}

/**
 * The plan with every one-meaning form read as the contract's words, then the engine's own repairs (normalizePlan:
 * counts written "3", "center" for middle). → { plan, changes, problems, lifted }: changes in words for logs and tests;
 * problems, when not empty, are what the caller is refused with (each names the one fix); lifted, the edit's
 * expectedRevision and userMessage when the plan carried them, for the caller to use when it sent none.
 * A plan holding any operation that is not a canvas kind (a workshop edit, add_component) is left to its own core.
 */
export function forgivePlan(plan) {
  if (!isObject(plan)) return { plan, changes: [], problems: [], lifted: {} }
  const changes = []
  const problems = []
  let next = plan
  if (next.operations === undefined) {
    const word = ['ops', 'actions', 'steps'].find((field) => Array.isArray(next[field]))
    if (word) {
      const { [word]: operations, ...rest } = next
      next = { ...rest, operations }
      changes.push(`The plan's ${word} read as operations.`)
    }
  }
  // operations as a word or an object, not a list: refused here with the plan's shape (it reached the canvas core as a 500)
  if (next.operations !== undefined && !Array.isArray(next.operations)) problems.push('The plan\'s operations must be a list: [{"kind": "add_nodes", ...}].')
  if (!Array.isArray(next.operations)) return { plan: changes.length ? next : plan, changes, problems, lifted: {} }
  // A workshop edit or a library component goes to its own core, as written.
  if (next.operations.some((op) => isObject(op) && typeof op.kind === 'string' && !CANVAS_KINDS.has(op.kind) && !kindOf(op.kind))) return { plan: changes.length ? next : plan, changes, problems, lifted: {} }
  // the edit's revision and the person's words, written inside the plan instead of beside it
  const lifted = {}
  for (const [word, field] of [['expectedRevision', 'expectedRevision'], ['revision', 'expectedRevision'], ['userMessage', 'userMessage']]) {
    if (next[word] === undefined || lifted[field] !== undefined) continue
    if (field === 'expectedRevision' && !Number.isInteger(next[word])) continue
    if (field === 'userMessage' && typeof next[word] !== 'string') continue
    lifted[field] = next[word]
    const { [word]: _, ...rest } = next
    next = rest
    changes.push(`The plan's ${word} read as the edit's ${field}.`)
  }
  const operations = next.operations.flatMap((op, index) => (isObject(op) ? readOperation(op, `Operation ${index + 1}`, changes, problems) : [op]))
  next = { ...next, operations }
  if ((typeof next.message !== 'string' || !next.message.trim()) && operations.length && operations.every((op) => isObject(op) && CANVAS_KINDS.has(op.kind))) {
    next.message = naturalOperationFallback(next)
    changes.push('The plan\'s message read as a summary of its operations.')
  }
  const normalized = normalizePlan(next)
  changes.push(...normalized.changes)
  if (!changes.length) return { plan, changes, problems, lifted }
  return { plan: normalized.plan, changes, problems, lifted }
}

// ---------- refusals that teach ----------

/** One example per kind, each a plan the engine accepts (plan-grammar.test.mjs checks every one). */
export const OPERATION_EXAMPLES = Object.freeze({
  add_nodes: { kind: 'add_nodes', count: 1, ids: ['idea'], shape: 'rectangle', text: 'Idea', x: 100, y: 100, style: { backgroundColor: '#fde68a' } },
  update_nodes: { kind: 'update_nodes', target: { ids: ['idea'] }, changes: { text: 'Better idea', backgroundColor: '#fde68a', foregroundColor: '#111827' } },
  delete_nodes: { kind: 'delete_nodes', target: { ids: ['idea'] } },
  duplicate_nodes: { kind: 'duplicate_nodes', target: { ids: ['idea'] }, ids: ['idea-2'] },
  connect_nodes: { kind: 'connect_nodes', from: { ids: ['idea'] }, to: { ids: ['plan'] }, style: { label: 'leads to', lineColor: '#336699' } },
  disconnect_nodes: { kind: 'disconnect_nodes', from: { ids: ['idea'] }, to: { ids: ['plan'] } },
  update_connections: { kind: 'update_connections', from: { ids: ['idea'] }, to: { ids: ['plan'] }, changes: { lineColor: '#336699' } },
  arrange_nodes: { kind: 'arrange_nodes', target: { ids: ['idea', 'plan'] }, layout: 'row' },
  update_slate: { kind: 'update_slate', changes: { name: 'Launch plan' } },
  tidy_ink: { kind: 'tidy_ink', target: { all: true } },
})

// The note keys an agent most often wants, in this order; details.allowed carries every one.
const COMMON_NOTE_KEYS = ['text', 'shape', 'x', 'y', 'width', 'height', 'backgroundColor', 'foregroundColor', 'borderColor', 'fontSize', 'fontFamily', 'textXAlign']
const COMMON_LINE_KEYS = ['label', 'lineColor', 'lineWidth', 'lineType', 'lineDash', 'showChildArrow']

/** What each kind's look object takes: where it lives, every key, the common ones. */
function keysOf(kind) {
  const keys = keysFor(kind)
  // Never a key this server refuses: 3D's two, and the design studio's two, are left out while each is off.
  if (!keys) return keys
  const named = describedHere({ allowed: keys.all })
  return { ...keys, all: (solidsHere() ? named : withoutSolids(named)).allowed }
}

function keysFor(kind) {
  if (kind === 'add_nodes') return { at: 'style', all: NODE_STYLE_KEYS, common: COMMON_NOTE_KEYS.filter((key) => NODE_STYLE.has(key)) }
  if (kind === 'update_nodes') return { at: 'changes', all: NODE_CHANGE_KEYS, common: COMMON_NOTE_KEYS }
  if (kind === 'connect_nodes') return { at: 'style', all: CONNECTOR_STYLE_KEYS, common: COMMON_LINE_KEYS }
  if (kind === 'update_connections') return { at: 'changes', all: Object.keys(CONNECTOR_KEYS), common: COMMON_LINE_KEYS }
  if (kind === 'update_slate') return { at: 'changes', all: Object.keys(SLATE_KEYS), common: Object.keys(SLATE_KEYS).slice(0, 4) }
  return null
}

/** The longest teaching line a refusal carries (plan-grammar.test.mjs holds every corpus refusal to it). */
export const TEACH_MAX = 480
const PROBLEM_MAX = 200

const cut = (text, max) => (text.length <= max ? text : `${text.slice(0, max - 1).replace(/[\s,;:]+\S*$/, '')}…`)
const operationOf = (line) => {
  const match = /^Operations? (\d+)/.exec(line)
  return match ? Number(match[1]) : null
}

/** The notes a refused plan names that are on neither the slate nor made earlier in the plan, with a likely match by text. */
function missingNotes(plan, slate) {
  const nodes = Array.isArray(slate?.nodes) ? slate.nodes : []
  const known = new Set(nodes.map((node) => node?.options?.id ?? node?.id).filter(Boolean))
  const missing = []
  for (const op of Array.isArray(plan?.operations) ? plan.operations : []) {
    if (!isObject(op)) continue
    for (const field of ['target', 'from', 'to']) {
      const ids = isObject(op[field]) && Array.isArray(op[field].ids) ? op[field].ids : []
      for (const id of ids) if (typeof id === 'string' && !known.has(id) && !missing.includes(id)) missing.push(id)
    }
    for (const id of Array.isArray(op.ids) && ['add_nodes', 'duplicate_nodes', 'tidy_ink'].includes(op.kind) ? op.ids : []) known.add(id)
  }
  const byText = (id) => {
    const want = squash(id)
    const hits = nodes.filter((node) => squash(String(node?.options?.text ?? node?.text ?? '').trim()) === want)
    return hits.length === 1 ? hits[0] : null
  }
  return missing.map((id) => {
    const hit = byText(id)
    return { id, match: hit ? (hit.options?.id ?? hit.id) : null, text: hit ? String(hit.options?.text ?? hit.text ?? '').trim() : null }
  })
}

/**
 * A refusal rewritten to teach: what was wrong (the first problem, grouped across operations), what that operation
 * kind takes, and one example that passes, in one line of at most TEACH_MAX characters. Every problem is still in
 * details.errors; details.allowed lists every field or key the kind takes, details.example the example.
 * error: the engine's refusal ({message, details.errors}); plan: the plan as checked; slate: the slate it was for.
 */
export function teachPlanError(error, plan, slate) {
  const errors = Array.isArray(error?.details?.errors) && error.details.errors.length ? error.details.errors.map(String) : String(error?.message || '').split(/(?<=\.)\s+(?=[A-Z])/).filter(Boolean)
  const groups = groupPlanErrors(errors)
  if (!groups.length) return null
  const first = groups[0]
  const more = groups.length > 1 ? ` (${groups.length - 1} more in details.errors)` : ''
  const number = operationOf(first.message)
  const operations = Array.isArray(plan?.operations) ? plan.operations : []
  const op = number ? operations[number - 1] : null
  const kind = isObject(op) && CANVAS_KINDS.has(op.kind) ? op.kind : null
  const parts = [cut(first.message, PROBLEM_MAX) + more]
  const details = { ...(error?.details || {}), errors }
  const planWide = !number || /natural completion message|At least one slate operation|plan has an unknown field|operations must be a list/.test(first.problem)
  if (/references notes that are not in the slate/.test(first.problem)) {
    const missing = missingNotes(plan, slate).slice(0, 3)
    const named = missing.map(({ id, match, text }) => (match ? `"${id}" (the note whose text is ${JSON.stringify(cut(text, 40))} has id "${match}")` : `"${id}"`))
    if (named.length) parts.push(`No note has id ${named.join(', ')}.`)
    parts.push('Use ids from slates.get, or name notes by text: {"text": "..."}.')
    details.missing = missing.map(({ id, match }) => ({ id, match }))
  } else if (/cannot change the canvas background/.test(first.problem)) {
    parts.push('Send the person\'s words as userMessage; they must ask for the background.')
  } else if (/draws? parts too many times|patterns, masks or clips too many times/.test(first.problem)) {
    parts.push('This drawing repeats its parts too many times. Use fewer copies, patterns, masks or clips.')
  } else if (/more than \d+ operations/.test(first.problem)) {
    parts.push('Split it into several edits, reading the revision again between them.')
  } else if (kind && !planWide) {
    const keys = keysOf(kind)
    const fields = OPERATION_FIELDS[kind].filter((field) => field !== 'kind')
    const lookProblem = /unsupported|unknown field/.test(first.problem)
    let takes = `${kind} takes ${fields.join(', ')}`
    if (keys && lookProblem) takes += `; ${keys.at} keys include ${keys.common.join(', ')}`
    parts.push(`${takes}.`)
    parts.push(`Example: ${JSON.stringify(OPERATION_EXAMPLES[kind])}`)
    details.allowed = { fields, ...(keys && { [keys.at]: [...keys.all] }) }
    details.example = OPERATION_EXAMPLES[kind]
  } else {
    const example = { message: 'Colored the idea.', operations: [OPERATION_EXAMPLES.update_nodes] }
    parts.push(`A plan is {message, operations}; the canvas kinds are ${SLATE_OPERATION_KINDS.join(', ')}.`)
    parts.push(`Example: ${JSON.stringify(example)}`)
    details.allowed = { plan: ['message', 'operations'], kinds: [...SLATE_OPERATION_KINDS] }
    details.example = example
  }
  let message = parts.join(' ')
  // Over the line: the problem gives way first, then the key list; the example always stays whole.
  if (message.length > TEACH_MAX) {
    const tail = parts.slice(1).join(' ')
    message = `${cut(first.message, Math.max(60, TEACH_MAX - tail.length - more.length - 1))}${more} ${tail}`
  }
  if (message.length > TEACH_MAX) message = cut(message, TEACH_MAX)
  return { message, details }
}
