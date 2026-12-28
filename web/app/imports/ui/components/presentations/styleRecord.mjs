// What a style wrote on a slate's notes and lines, and whose each value is now (presentationBake.mjs). "Revert to
// original" takes away what the styles brought and nothing else: what anyone changed since stays (2026-12-23).
//
// Every time a style writes, the slate's original (options.styleOriginal) notes what it wrote:
//   wrote[noteId].made[part]   what the style made of that part (a short hash; its box and turn in numbers)
//   wrote[noteId].kept[part]   what a person had put there, when a style wrote over it
//   wrote[noteId].lines[line]  the same for a line: { made, kept } by option
//   took                       the ids of the original's art a style took away
//   told                       the record was made afterwards (adoptRecord): new outlines, fonts and line colors are not known
//   by                         the mark this write put on the worn style too (options.style.mark), a new one each time: the
//                              style has another now, or none, and something that keeps no record (an older page, still
//                              open; two people at once) has written since. '' while no style is worn
// A part that is still what the style made is the style's, and goes back to what the person last had there. Anything
// else was changed since, and stays. A part is an option, or the options that only make sense together (PARTS).
//
// A slate with no record, or one that is behind, gets one from what can be told (adoptRecord).
import { withoutTags } from '../../../api/common/mermaid/text-scan.mjs'
import { SOLID_NOTE_OPTIONS } from '../../../api/common/solids/note-options.mjs'
import { notePos } from 'slateboxjs/operations'
import { engineTextHeight } from './presentationCompose.mjs'
import { darkText, textOn } from './presentationStyles.mjs'

const clone = (value) => JSON.parse(JSON.stringify(value))
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0)
const idOf = (node) => (node?.options?.id == null ? '' : String(node.options.id))
export const angleOf = (rotate) => Number(typeof rotate === 'object' && rotate ? rotate.rotationAngle : rotate) || 0

// FNV-1a over a string, as a short base-36 word: a seal, not a secret.
export function hashOf(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(36)
}
/** A note's words as people read them (markup and spacing aside). */
export const wordsOf = (text) => withoutTags(String(text ?? '')).replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()

// ---- lines ----------------------------------------------------------------------------------------------------------

// What a line is, never part of its look: a style never changes it and Revert never writes it.
export const LINE_SKIP = new Set(['id', 'parentId', 'childId'])
export const lineEnds = (assoc) => `${assoc.parentId}->${assoc.childId}`
export const hasLineId = (assoc) => assoc?.id !== undefined && assoc?.id !== null && assoc?.id !== ''
// Each line's key on a note: its own id (the engine keeps lines by it); a line with none, its two
// ends and its place among the note's lines with the same ends and no id.
export function lineKeys(associations) {
  const seen = new Map()
  return (associations || []).map((assoc) => {
    if (hasLineId(assoc)) return `id:${assoc.id}`
    const ends = lineEnds(assoc)
    const n = seen.get(ends) || 0
    seen.set(ends, n + 1)
    return `ends:${ends}#${n}`
  })
}
// Each line's entry in a map by key: its own, or (a line that had no id then) the next one between the same two ends.
function byLine(associations, map) {
  const keys = lineKeys(associations)
  const used = new Set(keys)
  return (associations || []).map((assoc, at) => {
    if (map?.[keys[at]] !== undefined) return map[keys[at]]
    if (!hasLineId(assoc)) return undefined
    for (let n = 0; map?.[`ends:${lineEnds(assoc)}#${n}`] !== undefined; n += 1) {
      const key = `ends:${lineEnds(assoc)}#${n}`
      if (!used.has(key)) { used.add(key); return map[key] }
    }
    return undefined
  })
}
const mapOfLines = (associations) => { const keys = lineKeys(associations); return Object.fromEntries((associations || []).map((assoc, at) => [keys[at], assoc])) }

// ---- a note's parts --------------------------------------------------------------------------------------------------

const BOX = ['x', 'y', 'xPos', 'yPos', 'width', 'height']
// Options that only make sense together: one changed, all are the person's.
const PARTS = {
  shape: ['shape', 'shapeHint', 'vectorPath', 'fillRule', 'textBox', 'shapeRef'],
  ink: ['fontColor', 'foregroundColor'],
  picture: ['image', 'imageOrigWidth', 'imageOrigHeight', 'imageFit', 'styleImage'],
}
const PART_OF = Object.fromEntries(Object.entries(PARTS).flatMap(([part, keys]) => keys.map((key) => [key, part])))
/** What a note keeps for the styles, never its look. */
const BOOKS = ['styleRole', 'styleSeal', 'styleMade', 'styleBase', 'styleWas']
const APART = new Set(['id', 'rotate', ...BOX, ...BOOKS])
const keysOf = (part) => PARTS[part] || [part]
const partsOf = (...all) => new Set(all.flatMap((options) => Object.keys(options || {})).filter((key) => !APART.has(key)).map((key) => PART_OF[key] || key))
const low = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value ?? null)
// The engine names a plain outline three ways (shape, shapeHint, vectorPath) and fills in those a note has none of.
const outlineOf = (options) => {
  const path = typeof options.vectorPath === 'string' ? options.vectorPath.trim() : ''
  if (/^m\s*[-\d.]/i.test(path)) return path
  return low(path || options.shape || options.shapeHint) || 'rectangle'
}
/**
 * A ribbon's or a route's outline as the engine writes it back: moved to 0,0 and drawn with curves, so it no longer reads
 * as the style wrote it. Told by the corner marks only the styles draw (M x,y h0.01), which open it.
 */
export const engineOutline = (options = {}) => /^M\s*0[\s,]+0\s*C\s*0[\s,]+0[\s,]+0\.0(?:1|0999)/i.test(String(options.vectorPath || ''))
/** A part of a note as a short mark: the same mark, the same look. */
function markOf(options, part) {
  if (part === 'shape') return hashOf(outlineOf(options))
  if (part === 'ink') return hashOf(JSON.stringify(low(options.fontColor ?? options.foregroundColor)))
  if (part === 'picture') return hashOf(JSON.stringify([options.image ?? null, options.image ? options.imageFit ?? null : null]))
  if (part === 'text') return hashOf(wordsOf(options.text))
  return hashOf(JSON.stringify(low(options[part]) ?? null))
}
const NOTHING = hashOf(JSON.stringify(null))
/** The options of a part as they are, null for one the note has none of. */
const valuesOf = (options, keys) => Object.fromEntries(keys.map((key) => [key, options[key] === undefined ? null : clone(options[key])]))
function put(out, values) {
  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined) delete out[key]
    else out[key] = clone(value)
  }
}

const boxOf = (options) => { const at = notePos(options, 0); return [at.x, at.y, num(options.width), num(options.height)] }
const near = (a, b, by = 0.5) => Math.abs(a - b) < by
/** Whether a note only grew to fit its words (the engine grows a note's height as it is drawn, and never its width). */
function onlyGrew(options, box, made) {
  if (!(box[3] > made[3]) || !wordsOf(options.text)) return false
  const need = engineTextHeight(options.text, Number(options.fontSize) || 14, box[2], options.fontFamily, options.fontWeight)
  return box[3] <= Math.max(made[3] + 4, need * 1.25)
}
/**
 * Where a note is and how big, without the style: null when nobody changed either since the style made its box (`made`).
 * Resized since: the box it has. Only moved: the size it had (`own`), around where it was put.
 */
function boxSince(options, made, own) {
  if (!made) return null
  const box = boxOf(options)
  const sized = !near(box[2], made[2]) || (!near(box[3], made[3]) && !onlyGrew(options, box, made))
  if (sized) return box
  if (near(box[0], made[0]) && near(box[1], made[1])) return null
  const [w, h] = [own[2] || made[2], own[3] || made[3]]
  return [box[0] + made[2] / 2 - w / 2, box[1] + made[3] / 2 - h / 2, w, h]
}

// ---- writing it down -------------------------------------------------------------------------------------------------

/** The note as it was before any style, for a note made since the original (options.styleWas: a style's first look at it). */
const baseSince = (options) => { const out = { ...options }; put(out, options.styleWas?.look || {}); delete out.styleBase; return out }

function noteWritten(rec, before, after, own) {
  // Its box always, also where a style left it alone: the engine may grow the note for the style's font.
  const was = boxOf(before)
  const theirs = rec.made.box ? boxSince(before, rec.made.box, rec.kept.box || boxOf(own)) : was.some((v, at) => !near(v, boxOf(own)[at], 0.01)) ? was : null
  if (theirs) rec.kept.box = theirs
  rec.made.box = boxOf(after)
  if (!near(angleOf(before.rotate), angleOf(after.rotate), 0.01)) {
    if (!near(angleOf(before.rotate), rec.made.turn ?? angleOf(own.rotate), 0.01)) rec.kept.turn = valuesOf(before, ['rotate'])
    rec.made.turn = angleOf(after.rotate)
  }
  for (const part of partsOf(before, after)) {
    const [from, to] = [markOf(before, part), markOf(after, part)]
    if (from === to) continue
    if (from !== (rec.made[part] ?? markOf(own, part)) && !(part === 'shape' && engineOutline(before))) rec.kept[part] = valuesOf(before, keysOf(part))
    rec.made[part] = to
  }
}
function linesWritten(rec, before, after, own) {
  const was = byLine(after, mapOfLines(before))
  const first = byLine(after, mapOfLines(own))
  const known = byLine(after, rec.lines)
  const keys = lineKeys(after)
  ;(after || []).forEach((line, at) => {
    if (!was[at]) return
    const mine = known[at] || { made: {}, kept: {} }
    for (const key of new Set([...Object.keys(was[at]), ...Object.keys(line)])) {
      if (LINE_SKIP.has(key)) continue
      const [from, to] = [hashOf(JSON.stringify(low(was[at][key]))), hashOf(JSON.stringify(low(line[key])))]
      if (from === to) continue
      const base = mine.made[key] ?? (first[at] ? hashOf(JSON.stringify(low(first[at][key]))) : from)
      if (from !== base) mine.kept[key] = was[at][key] === undefined ? null : clone(was[at][key])
      mine.made[key] = to
    }
    if (Object.keys(mine.made).length) rec.lines[keys[at]] = mine
  })
}
function noted(doc, wrote, took, { sameStyle = false, ...more } = {}) {
  const { took: _, ...original } = doc.options.styleOriginal
  if (doc.options.style && !(sameStyle && doc.options.style.mark)) doc.options.style = { ...doc.options.style, mark: Math.random().toString(36).slice(2, 10) }
  doc.options.styleOriginal = { ...original, ...more, by: wornBy(doc), wrote, ...(took.length && { took }) }
  return doc
}
const wornBy = (doc) => (doc.options?.style ? doc.options.style.mark ?? null : '')
/** A note's entry in the record; an id may be any word, "constructor" too. */
export const writtenOn = (wrote, id) => (wrote && Object.hasOwn(wrote, id) ? wrote[id] : undefined)
const write = (wrote, id, rec) => Object.defineProperty(wrote, id, { value: rec, enumerable: true, configurable: true, writable: true })
/** Whether the slate's record says what is on it now. */
export const recordHolds = (doc) => { const original = doc.options.styleOriginal; return Boolean(original.wrote) && original.by !== null && original.by === wornBy(doc) }

/**
 * What a style just wrote, noted with the slate's original: `before` as the slate was, `after` as the style left it (its
 * original is written on). Art the style made is not noted: its own seal says whose it is.
 * sameStyle: the slate goes on wearing the style as it is (wearStyle keepHand), whose mark says the same as before.
 */
export function recordStyle(before, after, { sameStyle = false } = {}) {
  const original = after.options.styleOriginal
  const wrote = { ...(original.wrote || {}) }
  const took = new Set(original.took || [])
  const first = new Map(original.nodes.map((node) => [idOf(node), node]))
  const had = new Map((before.nodes || []).map((node) => [idOf(node), node]))
  const here = new Set((after.nodes || []).map(idOf))
  for (const node of after.nodes || []) {
    const id = idOf(node)
    const own = first.get(id)
    const was = had.get(id) || own
    if (!was || (!own && typeof was.options?.styleRole === 'string')) continue
    // Art of the original a style had taken away, made again by this one: written afresh.
    const rec = writtenOn(wrote, id) && had.has(id) ? clone(wrote[id]) : {}
    for (const key of ['made', 'kept', 'lines']) rec[key] = rec[key] || {}
    noteWritten(rec, was.options || {}, node.options || {}, own ? own.options : baseSince(was.options || {}))
    linesWritten(rec, was.relationships?.associations, node.relationships?.associations, own ? own.relationships?.associations : null)
    took.delete(id)
    for (const key of ['made', 'kept', 'lines']) if (!Object.keys(rec[key]).length) delete rec[key]
    if (Object.keys(rec).length) write(wrote, id, rec)
  }
  for (const id of had.keys()) if (first.has(id) && !here.has(id)) took.add(id)
  return noted(after, wrote, [...took], { sameStyle })
}

/**
 * A record for a slate that wore its style before one was written, from what can be told. A style never moves the middle
 * of a note, remembers the size and turn it gave (styleBase), and never takes a note of the slate's own away: so what was
 * moved, resized, turned or deleted since is known. A color is a person's when no style writes it (`written(part)`: the
 * marks of every color the styles would), and so is what a note is in 3D: no style writes that. Everything else that differs is
 * taken for the style's, as it always was.
 * `untouched(node)`: whether art is exactly as a style made it. only: this note alone (adoptCopies).
 */
export function adoptRecord(doc, { written, untouched, only = null }) {
  const original = doc.options.styleOriginal
  const first = new Map(original.nodes.map((node) => [idOf(node), node]))
  const here = new Set((doc.nodes || []).map(idOf))
  const wrote = only ? { ...original.wrote } : {}
  for (const node of doc.nodes || []) {
    const id = idOf(node)
    if (only && !only.has(id)) continue
    const own = first.get(id)
    const now = node.options || {}
    const art = typeof now.styleRole === 'string' && now.styleRole !== ''
    if (!own && (art || !now.styleWas)) continue
    const was = own ? own.options || {} : baseSince(now)
    const rec = { made: {}, kept: {}, lines: {} }
    const from = boxOf(was)
    const at = boxOf(now)
    if (art) {
      const made = now.styleMade?.box
      rec.made.box = Array.isArray(made) && made.length === 4 && !untouched(node) ? made : at
      rec.made.turn = angleOf(now.rotate)
    } else {
      const base = now.styleBase
      // The note's own size and turn: a library copy's are under the style it came in. No styleBase: a style left it so.
      const bare = own && was.styleBase ? was.styleBase : was
      const [w, h] = [num(base ? base.worn?.width : bare.width) || from[2], num(base ? base.worn?.height : bare.height) || from[3]]
      const middle = [from[0] + from[2] / 2, from[1] + from[3] / 2]
      rec.made.box = [middle[0] - w / 2, middle[1] - h / 2, w, h]
      rec.made.turn = base ? num(base.worn?.angle) : angleOf(bare.rotate)
      if (base && (!near(num(base.width), num(bare.width)) || !near(num(base.height), num(bare.height))))
        rec.kept.box = [middle[0] - num(base.width) / 2, middle[1] - num(base.height) / 2, num(base.width), num(base.height)]
      if (base && !near(angleOf(base.rotate), angleOf(bare.rotate), 0.01)) rec.kept.turn = { rotate: base.rotate ?? null }
    }
    for (const part of partsOf(was, now)) {
      const mark = markOf(now, part)
      if (mark === markOf(was, part) || SOLID_NOTE_OPTIONS.includes(part) || (part === 'text' && !(art && untouched(node)))) continue
      if (own && !art && ['backgroundColor', 'borderColor', 'ink'].includes(part) && !written(part).has(mark)) continue
      rec.made[part] = mark
    }
    const lines = node.relationships?.associations || []
    const before = byLine(lines, own ? mapOfLines(own.relationships?.associations) : now.styleWas?.lines)
    const more = byLine(lines, now.styleWas?.lines)
    const keys = lineKeys(lines)
    lines.forEach((line, n) => {
      const look = before[n] || more[n]
      if (!look) return
      const made = {}
      for (const key of new Set([...Object.keys(look), ...(before[n] && own ? Object.keys(line) : [])]))
        if (!LINE_SKIP.has(key) && JSON.stringify(low(line[key])) !== JSON.stringify(low(look[key]))) made[key] = hashOf(JSON.stringify(low(line[key])))
      if (Object.keys(made).length) rec.lines[keys[n]] = { made }
    })
    write(wrote, id, rec)
  }
  if (only) { original.wrote = wrote; return doc }
  const took = original.nodes.filter((node) => typeof node.options?.styleRole === 'string' && !here.has(idOf(node))).map(idOf)
  return noted(doc, wrote, took, { told: true })
}
/**
 * Copies of notes made since the original (the engine copies all a note holds, its styleWas too) have a new id, so nothing
 * was written down for them: each gets its entry from what it remembers itself.
 */
export function adoptCopies(doc, how) {
  const original = doc.options.styleOriginal, first = new Set(original.nodes.map(idOf))
  const copies = (doc.nodes || []).filter((node) => node.options?.styleWas && !first.has(idOf(node)) && !writtenOn(original.wrote, idOf(node)))
  return copies.length ? adoptRecord(doc, { ...how, only: new Set(copies.map(idOf)) }) : doc
}
/** The marks of the colors among `looks` (what the styles write on a note), by part. */
export function colorMarks(looks) {
  const out = { backgroundColor: new Set(), borderColor: new Set(), ink: new Set([textOn('#000000'), textOn('#ffffff')].map((ink) => markOf({ fontColor: ink }, 'ink'))) }
  for (const look of looks) for (const part of Object.keys(out)) out[part].add(markOf(look, part))
  return out
}

// ---- taking it off ---------------------------------------------------------------------------------------------------

const hex6 = (color) => /^#[0-9a-f]{6}$/i.test(String(color || '').trim())
/** A note's options without what the styles wrote: each part as its person last had it. `behind`: the slate's own background. */
function optionsBack(now, own, rec = {}, behind) {
  const made = rec.made || {}
  const kept = rec.kept || {}
  const out = clone(now)
  put(out, valuesOf(own, BOOKS))
  delete out.styleWas
  const whose = {}
  for (const part of Object.keys(made)) {
    if (part === 'box' || part === 'turn') continue
    const mark = markOf(now, part)
    // Nothing there when the style was done, and something since: what the engine fills in, so the style's too.
    whose[part] = mark === made[part] || (made[part] === NOTHING && !(part in PARTS)) || (part === 'shape' && engineOutline(now))
    if (whose[part]) put(out, kept[part] || valuesOf(own, keysOf(part)))
  }
  // The same look written another way (an outline or ink under another name): as the original has it.
  for (const part of partsOf(own)) if (markOf(out, part) === markOf(own, part)) put(out, valuesOf(own, keysOf(part)))
  if (made.box) {
    const box = boxSince(now, made.box, kept.box || boxOf(own)) || kept.box
    if (box) {
      delete out.x
      delete out.y
      Object.assign(out, { xPos: box[0], yPos: box[1], width: box[2], height: box[3] })
      if (!near(box[2], num(own.width)) || !near(box[3], num(own.height))) delete out.styleBase
    } else put(out, valuesOf(own, BOX))
  }
  if (made.turn !== undefined && near(angleOf(now.rotate), made.turn, 0.01)) put(out, kept.turn || valuesOf(own, ['rotate']))
  // A person's color under (or of) words the style had inked: never dark on dark or light on light.
  if (wordsOf(out.text) && (whose.ink === false) !== (whose.backgroundColor === false)) {
    const fill = low(out.backgroundColor)
    const ground = hex6(fill) ? fill : behind
    const ink = out.fontColor ?? out.foregroundColor
    if (hex6(ground) && hex6(ink) && darkText(ink) === darkText(ground)) put(out, { fontColor: textOn(ground), foregroundColor: textOn(ground) })
  }
  return out
}
function linesOff(now, own, rec, was) {
  const first = byLine(now, own ? mapOfLines(own) : {})
  const wasLook = byLine(now, was)
  const recs = byLine(now, rec?.lines)
  return (now || []).map((line, at) => {
    const { made, kept = {} } = recs[at] || {}
    if (!made) return line
    const look = first[at] || wasLook[at] || {}
    const out = clone(line)
    for (const key of Object.keys(made)) {
      if (hashOf(JSON.stringify(low(line[key]))) !== made[key]) continue
      if (key in kept) put(out, { [key]: kept[key] })
      else if (first[at] || key in look) put(out, { [key]: look[key] ?? null })
    }
    return out
  })
}
/** A note (the original's, `own`, or one made since) without what the styles wrote on it. */
export function noteBack(node, own, rec, behind) {
  const was = node.options?.styleWas
  return {
    ...node,
    options: optionsBack(node.options || {}, own ? own.options || {} : baseSince(node.options || {}), rec, behind),
    relationships: { ...(node.relationships || {}), associations: linesOff(node.relationships?.associations, own?.relationships?.associations, rec, was?.lines) },
  }
}
