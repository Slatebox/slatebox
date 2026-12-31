// A page made from a template, changed by talking: "make the second story about the choir", "add a soup supper on February 3". The page
// is laid out again with the new words by the same template, in the same arrangement while that fits, and only what differs is
// written on the slate: what a person changed by hand stays (their words, a color, a photo put in, a note taken off).
//
//   printOf(operations)                      what a layout put where, small enough to keep with the page
//   contentNow(record, nodes, pageId)        the words as they are on the slate now: { content, gone, record }
//   changesOf({ record, nodes, page, ops })  the operations from the page as it is to the new layout
//   shownWith(nodes, operations)             the page's notes as they will be, for the preview
//
// record: { template, scene, kind, family, lang, by, content, theme, photo, page, arrangement, prints, now, words, before?, example? }. Pure.
import { createHash } from 'node:crypto'
import { applyPlanToJSON, notePos } from 'slateboxjs/operations'
import { inPlans } from '../page.mjs'
import { mended, textsIn } from './guard.mjs'

const tidy = (text) => String(text ?? '').replace(/\s+/g, ' ').trim(), json = (value) => JSON.stringify(value ?? null)
const hash = (value) => createHash('sha1').update(json(value)).digest('base64url').slice(0, 12)
const optionsOf = (nodes) => (nodes ?? []).map((node) => node.options ?? node)
const QUIET = new Set(['artwork', 'design', 'page', 'groupId', 'role'])
const styleOf = (style = {}) => Object.fromEntries(Object.entries(style).filter(([key, value]) => !QUIET.has(key) && value !== undefined))

export const printOf = (operations) => operations.map(({ ids: [id], text, x, y, width, height, style }) => ({ id, t: text ?? '', b: [x, y, width, height], s: styleOf(style), ...(style.artwork && { a: hash(style.artwork) }), ...(style.design?.slot && { slot: style.design.slot }) }))

/** The id a part of the layout has on the slate. The page note is the layout's first. */
const named = (record, pageId) => { const first = record.prints[0].id; return (id) => (id === first ? pageId : `${pageId}-${id}`) }
const boxOf = (o) => { const { x, y } = notePos(o); return [x, y, Number(o.width), Number(o.height)] }
const near = (a, b) => a.every((n, i) => Math.abs(n - b[i]) < 1.5)

/** The record as it fits the slate: after an Undo that is the one before the last change. */
export function fitting(record, nodes, pageId) {
  if (!record.before) return record
  const all = new Map(optionsOf(nodes).map((o) => [o.id, o])), page = all.get(pageId)
  if (!page) return record
  const at = notePos(page), fits = (one) => { const name = named(one, pageId); return one.prints.filter(({ id, t, b }) => { const o = all.get(name(id)); return o && tidy(o.text) === tidy(t) && near(boxOf(o), [b[0] + at.x, b[1] + at.y, b[2], b[3]]) }).length - one.prints.filter(({ id }) => !all.has(name(id))).length }
  const old = { ...record, ...record.before, before: undefined }
  return fits(old) > fits(record) ? old : record
}

export function contentNow(kept, nodes, pageId) {
  const record = fitting(kept, nodes, pageId), all = new Map(optionsOf(nodes).map((o) => [o.id, o])), name = named(record, pageId), parts = [], gone = []
  const texts = textsIn(record.content, record.family, { samples: true }), taken = new Set()
  const pieces = [] // (what is no whole part: a line the layout wrote, or a piece of a part that goes on over a page)
  for (const { id, t } of record.prints) {
    const now = all.get(name(id))
    if (!now) gone.push(id)
    if (!t) continue
    const part = texts.find((one) => !taken.has(one.part) && tidy(one.text).toLowerCase() === tidy(t).toLowerCase())
    if (!part) { pieces.push({ t: tidy(t), now: now ? tidy(now.text) : '' }); continue }
    taken.add(part.part)
    if (!now || tidy(now.text) !== tidy(t)) parts.push({ part: part.part, text: now ? tidy(now.text) : '' })
  }
  for (const { part, text } of texts) {
    const own = taken.has(part) ? null : inPieces(tidy(text), pieces)
    if (own?.some(({ t, now }) => t !== now)) parts.push({ part, text: tidy(own.map(({ now, gap }) => gap + now).join('')) })
  }
  // (whoever gives "House fries" of ours a price sells house fries: the row is theirs from then on, and so is the name over it)
  for (const row of new Set(parts.flatMap(({ part, text }) => (text ? /^(sections\.\d+)\.items\.\d+(?=\.)/.exec(part)?.slice(0, 2) ?? [] : [])))) for (const one of texts) if (one.sample && REAL.test(one.part) && one.part.startsWith(`${row}.`) && !/\.items\./.test(one.part.slice(row.length)) && !parts.some(({ part }) => part === one.part)) parts.push({ part: one.part, text: one.text })
  // (a stand-in nobody touched is written again by code, in the light of what is there now)
  // (on a page opened from the gallery each stays where it is: a headline typed over a sample keeps the sample under it, example.mjs)
  return { content: mended(record.example ? record.content : withoutSamples(record.content), record.family, parts), gone, record }
}
/** The notes a text goes on over, in their order: [{ t, now, gap }] gap: what stood before it in the text. Between them a page may say other things. */
function inPieces(text, notes, from = 0, gap = '') {
  for (let i = from; i < notes.length; i += 1) {
    const { t } = notes[i]
    if (!t || !text.startsWith(t)) continue
    const rest = text.slice(t.length), next = rest.trimStart()
    if (!next) return [{ ...notes[i], gap }]
    const more = inPieces(next, notes, i + 1, rest === next ? '' : ' ')
    if (more) return [{ ...notes[i], gap }, ...more]
  }
  return null
}
const REAL = /^sections\.\d+\.(?:name|items\.\d+\.name)$/
const withoutSamples = (value) => {
  if (Array.isArray(value)) return value.map(withoutSamples).filter((one) => one && !(typeof one === 'object' && !Object.values(one).some((each) => each && (typeof each !== 'object' || Object.keys(each).length)) ))
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).filter(([, one]) => !one?.sample).map(([key, one]) => [key, withoutSamples(one)]))
}

/** ops: the new layout as makeReady gives it (its page first, at 0 0). said: the texts this request wrote, back on the page though somebody had taken that note off.
 * texts: every text of the content. With a line taken off, the next one stands under its id: that is another text, and has its place. */
export function changesOf({ record, nodes, pageId, ops, gone = [], said = [], texts = [] }) {
  const all = optionsOf(nodes), have = new Map(all.map((o) => [o.id, o])), page = have.get(pageId), at = notePos(page), name = named(record, pageId)
  const was = new Map(record.prints.map((one) => [one.id, one])), first = ops[0].ids[0], next = new Set(ops.map(({ ids: [id] }) => id)), out = [], added = []
  const recolored = colorsNow(record, have, name)
  // a page more than there was: beside this one, clear of whatever stands there
  const extra = ops.filter((op, i) => i && op.style.page && !was.has(op.ids[0])).map((op) => op.ids[0]), shift = new Map()
  for (const id of extra) {
    const sheet = ops.find((op) => op.ids[0] === id), others = all.filter((o) => ![...was.keys()].some((one) => name(one) === o.id)).map(boxOf)
    let x = at.x + sheet.x
    for (let i = 0; i <= others.length; i += 1) { const hit = others.filter(([a, b, w, h]) => x < a + w && a < x + sheet.width && at.y < b + h && b < at.y + sheet.height); if (!hit.length) break; x = Math.max(...hit.map(([a, , w]) => a + w)) + 48 }
    shift.set(id, x - at.x - sheet.x)
  }
  const theirs = texts.map(tidy), other = ops.filter((op) => gone.includes(op.ids[0]) && op.text && op.style.design?.slot !== 'words' && tidy(op.text) !== tidy(was.get(op.ids[0])?.t) && theirs.some((text) => text === tidy(op.text) || (text.includes(tidy(op.text)) && (op.text.length > 40 || text.endsWith(tidy(op.text))))))
  const back = new Set([...other, ...ops.filter((op) => op.style.design?.part === 'Dots' && other.some((one) => one.style.design?.page === op.style.design.page && one.y < op.y + op.height && op.y < one.y + one.height && Math.abs(one.x - op.x) < 40))].map((op) => op.ids[0]))
  for (const op of ops) {
    const [id] = op.ids, old = was.get(id), now = have.get(name(id)), move = shift.get(op.style.page ? id : op.style.design?.page) ?? 0
    if (id === first) continue
    const place = { x: r(op.x + at.x + move), y: r(op.y + at.y) }
    if (old && now) {
      const changes = {}, style = styleOf(op.style)
      // (a photo of theirs in its place keeps no words over it)
      if (!(now.image || now.media) && (tidy(op.text) !== tidy(old.t) || (op.text !== old.t && tidy(now.text) === tidy(old.t)))) changes.text = op.text
      if (!near([op.x, op.y, op.width, op.height], old.b)) Object.assign(changes, place, { width: op.width, height: op.height })
      for (const [key, value] of Object.entries(style)) if (json(value) !== json(old.s[key])) changes[key] = recolored.get(value) ?? value
      if (op.style.artwork && hash(op.style.artwork) !== old.a) changes.artwork = op.style.artwork
      // (with other words always: a 0.00 of ours says that it still waits, one of theirs that it does not, imports/api/common/design/price.mjs)
      if ((op.style.design?.slot ?? null) !== (old.slot ?? null) || (changes.text !== undefined && op.style.design?.slot)) changes.design = { slot: op.style.design?.slot ?? null }
      if (Object.keys(changes).length) out.push({ kind: 'update_nodes', target: { ids: [now.id] }, changes })
    } else if (!old || back.has(id) || said.includes(tidy(op.text))) {
      if (gone.includes(id) && !back.has(id) && !said.includes(tidy(op.text))) continue
      const { groupId: _group, ...style } = op.style
      for (const key of ['foregroundColor', 'backgroundColor']) if (recolored.has(style[key])) style[key] = recolored.get(style[key])
      added.push({ ...op, ids: [name(id)], ...place, style: { ...style, ...(style.design && { design: { ...style.design, page: style.design.page === first ? pageId : name(style.design.page) } }) } })
    }
  }
  const off = record.prints.map(({ id }) => id).filter((id) => !next.has(id) && have.has(name(id))).map(name)
  // new boxes and pictures lie under the words that were there before them
  const covered = added.some(({ text }) => !text) ? ops.filter((op) => op.text && have.has(name(op.ids[0])) && was.has(op.ids[0])).map((op) => name(op.ids[0])) : []
  return [...(off.length ? [{ kind: 'delete_nodes', target: { ids: off } }] : []), ...out, ...added, ...(covered.length ? [{ kind: 'update_nodes', target: { ids: covered }, changes: { order: 'front' } }] : [])]
}
const r = (n) => Math.round(n * 10) / 10
/** Colors a person gave the page since: every word that was dark blue is green now, so a new one is too. */
function colorsNow(record, have, name) {
  const seen = new Map()
  for (const { id, s } of record.prints) {
    const now = have.get(name(id))
    if (now) for (const [key, value] of [['foregroundColor', now.fontColor ?? now.foregroundColor], ['backgroundColor', now.backgroundColor]]) if (s[key] && s[key] !== 'transparent') seen.set(s[key], [...(seen.get(s[key]) ?? []), String(value).toLowerCase()])
  }
  return new Map([...seen].filter(([was, now]) => now.every((one) => one === now[0]) && now[0] !== String(was).toLowerCase()).map(([was, now]) => [was, now[0]]))
}

/** The page's notes with the operations on them. */
export function shownWith(nodes, operations, pageId) {
  const slate = inPlans(operations).reduce((now, some) => applyPlanToJSON(now, { message: 'Preview', operations: structuredClone(some) }).slate, { options: {}, nodes: structuredClone(nodes) })
  return slate.nodes.filter(({ options }) => options.id === pageId || String(options.id).startsWith(`${pageId}-`))
}
