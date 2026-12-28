// What a page that joined its slate's live room shows that is not what the server handed it. Most of it is people's newer work
// on its way to the store. Some may be older than an agent's edit, which the room is never told of (server/replaced-values.mjs):
// the page asks once the room is drawn (client/roomCheck.mjs), and until it is answered its saves say so.
import { INFOGRAPHIC_PREFIX } from './infographics/prefix.mjs'
import { propertiesOf, writePath } from './slate-save-patch.mjs'

/** The properties looked at: a note's own, not its id nor its lines. */
export const CHECKED = /^options\.(?!id$)[A-Za-z][\w-]*$/
export const ROOM_LIMITS = { values: 2000, chars: 200000, all: 1000000 }

// A note may hold these under two names, the stored one and the canvas's own, which the canvas reads first (slateboxjs compat.ts
// v1NodeToV2). A page sends both, an agent's edit writes the stored one and takes the other away: here they are one value.
// (An old shape name the canvas translates, "rect", has another fingerprint than what the page sends: such a shape is not looked at.)
const LIVE_NAMES = { 'options.xPos': 'options.x', 'options.yPos': 'options.y', 'options.foregroundColor': 'options.fontColor',
  'options.shapeHint': 'options.shape', 'options.svgString': 'options.svgContent' }
const STORED_NAMES = Object.fromEntries(Object.entries(LIVE_NAMES).map(([stored, live]) => [live, stored]))
const said = (text) => text !== undefined && text !== 'null'

/** The name a property is looked at by. */
export const checkedName = (path) => STORED_NAMES[path] ?? path

/** The canvas's own name of a property stored under another, or undefined. */
export const liveName = (path) => LIVE_NAMES[path]

/** Of a note's properties (path -> value as text, propertiesOf), those looked at, each once, by its stored name. */
export function checkedOf(properties) {
  const found = {}
  for (const [path, value] of Object.entries(properties ?? {})) if (CHECKED.test(path) && !STORED_NAMES[path]) found[path] = value
  for (const [live, stored] of Object.entries(STORED_NAMES)) if (said(properties?.[live])) found[stored] = properties[live]
  return found
}

/** The values of `page` (an exported slate) that differ from its save base: [{ id, path, value }], value as text. `typed`: note id -> the words its person typed, which are theirs. */
export function differing(base, page, typed = new Map()) {
  const found = []
  let size = 0
  for (const note of page?.nodes ?? []) {
    const id = note?.options?.id
    if (!base?.notes.get(id)) continue
    const was = checkedOf(base.notes.get(id))
    for (const [path, value] of Object.entries(checkedOf(propertiesOf(note)))) {
      if (value === was[path] || value.length > ROOM_LIMITS.chars) continue
      if (path === 'options.text' && typed.has(id) && typed.get(id) === note.options.text) continue
      size += value.length
      if (found.length >= ROOM_LIMITS.values || size > ROOM_LIMITS.all) return found
      found.push({ id, path, value })
    }
  }
  return found
}

const BACK = new Set(['backdrop', 'glow', 'card'])
/**
 * The page's order with the back of its infographics where the store has it, or null when it is there. A slate's lines are
 * painted over the notes at its very back only, so an infographic's page and cards are saved there (infographics/compile.mjs).
 * A room that holds an older slate draws them in front of another infographic's, and their lines lie behind them. Only those
 * the store has under every other note go back; any other order is the room's.
 */
export function backsBehind(base, page) {
  const notes = new Map((page?.nodes ?? []).map(({ options }) => [options?.id, options]))
  const stored = (base?.order ?? []).filter(id => notes.has(id))
  const isBack = id => INFOGRAPHIC_PREFIX.test(id) && BACK.has(notes.get(id).sbPart?.slot)
  const end = stored.findIndex(id => !isBack(id))
  const back = end < 0 ? stored : stored.slice(0, end)
  const shown = [...notes.keys()]
  if (back.every((id, index) => id === shown[index])) return null
  const moved = new Set(back)
  return [...back, ...shown.filter(id => !moved.has(id))]
}

/** Those of `values` that `page` still shows. */
export function stillShown(values, page) {
  const notes = new Map((page?.nodes ?? []).map(note => [note?.options?.id, checkedOf(propertiesOf(note))]))
  return values.filter(({ id, path, value }) => notes.has(id) && (notes.get(id)[path] ?? 'null') === value)
}

/** `page` with these values in it: [{ id, path, value }]. */
export function withValues(page, values) {
  const by = new Map()
  for (const one of values) by.set(one.id, [...(by.get(one.id) ?? []), one])
  return { ...page, nodes: page.nodes.map((note) => {
    const mine = by.get(note?.options?.id)
    if (!mine) return note
    const next = { ...note, options: { ...note.options } }
    for (const { path, value } of mine) {
      writePath(next, path, [value !== 'null', JSON.parse(value)])
      if (LIVE_NAMES[path]) writePath(next, LIVE_NAMES[path], [false])
    }
    return next
  }) }
}

/** A save base that says the server holds these values. */
export function baseWith(base, values) {
  for (const { id, path, value } of values) {
    if (!base?.notes.has(id)) continue
    const next = { ...base.notes.get(id) }
    for (const name of [path, next[LIVE_NAMES[path]] !== undefined && LIVE_NAMES[path]].filter(Boolean)) {
      if (value === 'null') delete next[name]
      else next[name] = value
    }
    base.notes.set(id, next)
  }
  return base
}
