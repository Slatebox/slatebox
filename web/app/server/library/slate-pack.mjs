// The library's built-in slates (imports/api/common/library-slates): origin builtin, author
// Slatebox, always published, kind slate, each in its own category. Each is drawn by the engine's
// own applier into a stored slate, so "Open a copy" (library.fork) opens one the canvas made.
//
// Run at startup, beside the security templates; idempotent: a version is added only when an item's
// content changed (contentHash). An entry gone from the list is unpublished, never deleted. Its own
// _id prefix: the security pack unpublishes builtin-slate-* items it does not list.
import { BUILTIN_AUTHOR, LIBRARY_CATEGORIES, LIBRARY_LIMITS, LIBRARY_LICENSE } from '../../imports/api/common/library-model.mjs'
import { LIBRARY_SLATES } from '../../imports/api/common/library-slates/index.mjs'
import { designStartersOn } from '../../imports/api/common/library-designs/flag.mjs'
import { drawSpec } from '../../imports/api/common/security/views.mjs'
import { checkSize, contentHash, contentSize } from './snapshot.mjs'
import { previewOf } from './core.mjs'
import { insertOnce, insertVersionOnce, versionToWrite } from './seed-insert.mjs'
// A slate may carry a smart component (entry.board()): its rules load before its board is checked.
import 'slateboxjs/workshops/behaviour'
import { studioBoard, validateWorkshop } from 'slateboxjs/workshops/model'

const SYSTEM = { kind: 'system', userId: null, name: 'Slatebox' }
export const SLATE_PACK_PREFIX = 'builtin-slatepack-'

/** The slates this server's library holds: the pack, and the design starters where they are turned on (flag.mjs). */
export async function librarySlatesFor(env, settings) {
  if (!designStartersOn(env, settings)) return LIBRARY_SLATES
  const { DESIGN_STARTERS } = await import('../../imports/api/common/library-designs/index.mjs')
  return [...LIBRARY_SLATES, ...DESIGN_STARTERS]
}

/**
 * An entry's library content: { kind: 'slate', slate }. apply is applyPlanToJSON. An entry with
 * board() → { workshop, origin } carries that smart component as the slate's first board, stored the
 * way a board kept from Ask Slatebox is (creative at revision 0, options.workshopOrigin), so a copy
 * opens with the board live and the gallery's still draws it with the notes.
 */
export function librarySlateContent(entry, apply) {
  const run = (s, plan) => apply(s, plan, { userMessage: 'Slatebox', requireMatches: true })
  const start = { options: { name: entry.title, description: entry.summary }, nodes: [] }
  let slate
  if (typeof entry.spec === 'function') slate = drawSpec(entry.spec(), start, run).slate
  else if (typeof entry.plans === 'function') slate = entry.plans().reduce((s, plan) => run(s, plan).slate, start)
  else throw new Error(`library slate ${entry.slug}: give it spec() or plans()`)
  let nodes = entry.textPadding ? padWords(slate.nodes, entry.textPadding) : slate.nodes
  if (entry.cardsLike) nodes = cardsLike(nodes, entry.cardsLike, entry.slug)
  slate = { ...slate, nodes }
  // what the operations have no word for (a design starter's fallback fonts, library-designs/kit.mjs finishStarter)
  if (typeof entry.finish === 'function') slate = entry.finish(slate)
  const board = typeof entry.board === 'function' ? entry.board() : null
  if (!board) return { kind: 'slate', slate: { options: slate.options, nodes: slate.nodes } }
  const workshop = studioBoard(validateWorkshop(board.workshop))
  const origin = { x: Math.round(board.origin.x), y: Math.round(board.origin.y) }
  return {
    kind: 'slate',
    slate: {
      options: { ...slate.options, workshopOrigin: origin }, nodes: slate.nodes,
      nativeCanvasDrawing: true, creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop } },
    },
  }
}

/**
 * A note's words run to within 5 px of its edge when they sit against it (left, right, top or bottom):
 * entry.textPadding gives each such note (not a note's words drawn inside another, which its holder
 * already frames) a text inset, so the words keep `pad` more pixels from the frame. The engine's own
 * textInset (a share of each side), so a copy keeps it and the canvas wraps the words inside it.
 */
export function padWords(nodes, pad) {
  return nodes.map((node) => {
    const o = node.options || {}
    const x = o.textXAlign && o.textXAlign !== 'center' && o.textXAlign !== 'middle'
    // A one-line note (under 60 high) keeps its height: an inset there would shrink its words to fit.
    const y = o.textYAlign && o.textYAlign !== 'middle' && o.height >= 60
    const inside = o.groupId && o.groupId !== o.id
    if (!String(o.text || '').trim() || inside || (!x && !y) || o.textInset || !(o.width > 0) || !(o.height > 0)) return node
    const share = (side) => Math.round((pad / side) * 1000) / 1000
    const inset = {
      ...(x && { left: share(o.width), right: share(o.width) }),
      ...(y && { [o.textYAlign === 'top' ? 'top' : 'bottom']: share(o.height) }),
    }
    return { ...node, options: { ...o, textInset: inset } }
  })
}

/**
 * A board's cards look like the slate's first note with words (boards/still workshopCardLook, the
 * canvas's too): entry.cardsLike names the note they should follow, moved first in the slate's order
 * (drawn under the rest, so it must not lie under another note).
 */
export function cardsLike(nodes, id, slug = '') {
  const k = nodes.findIndex((node) => node.options?.id === id)
  if (k < 0) throw new Error(`library slate ${slug}: cardsLike ${id} is not one of its notes`)
  return [nodes[k], ...nodes.slice(0, k), ...nodes.slice(k + 1)]
}

/** An entry's details, checked against the library's limits (a wrong entry fails the start's log, not a person). */
export function slateEntryMeta(entry) {
  const meta = { title: entry.title, summary: entry.summary, description: entry.description, category: entry.category, synonyms: [...(entry.synonyms || [])] }
  const problems = []
  if (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(entry.slug || '')) problems.push('slug')
  if (!meta.title || meta.title.length > LIBRARY_LIMITS.title) problems.push('title')
  if (!meta.summary || meta.summary.length > LIBRARY_LIMITS.summary) problems.push('summary')
  if (meta.description && meta.description.length > LIBRARY_LIMITS.description) problems.push('description')
  if (!LIBRARY_CATEGORIES.includes(meta.category)) problems.push('category')
  if (meta.synonyms.length > 12) problems.push('synonyms')
  if (problems.length) throw new Error(`library slate ${entry.slug}: ${problems.join(', ')}`)
  return meta
}

/**
 * Seed or refresh the built-in slates. → { created, updated, unchanged, unpublished, skipped } (ids).
 * deps: items, versions, events (collections), newId, now (ms), apply (slateboxjs/operations applyPlanToJSON).
 */
export async function seedLibrarySlates({ items, versions, events, newId, apply, now = Date.now, slates = LIBRARY_SLATES }) {
  const report = { created: [], updated: [], unchanged: [], unpublished: [], skipped: [] }
  const at = () => new Date(now())
  const ids = new Set()
  for (const [index, entry] of slates.entries()) {
    const _id = SLATE_PACK_PREFIX + entry.slug
    ids.add(_id)
    const meta = slateEntryMeta(entry)
    const content = librarySlateContent(entry, apply)
    const sizeBytes = checkSize(content)
    const hash = contentHash(content)
    const fields = {
      kind: 'slate', origin: 'builtin', slug: entry.slug, ...meta, categoryLocked: false,
      authorId: null, authorName: BUILTIN_AUTHOR, status: 'published', reviewStatus: null, license: LIBRARY_LICENSE,
      catalogOrder: index, preview: previewOf(content),
    }
    const existing = await items.findOne({ _id })
    const holder = await items.findOne({ slug: entry.slug })
    if (holder && holder._id !== _id) {
      report.skipped.push(_id)
      continue
    }
    if (!existing) {
      if (!(await insertOnce(items, {
        _id, ...fields, provenance: {}, versionCount: 1, publishedVersion: 1, publishedAt: new Date(now() - index * 1000),
        counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, createdAt: at(), updatedAt: at(),
      }))) {
        // another server made it first (it seeds this item): nothing more to do here
        report.unchanged.push(_id)
        continue
      }
      await insertVersionOnce(versions, { _id: `${_id}:1`, itemId: _id, n: 1, source: 'builtin', createdAt: at(), createdBy: null, meta, content, contentHash: hash, sizeBytes })
      await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'created', version: 1 })
      report.created.push(_id)
      continue
    }
    const current = existing.publishedVersion ? await versions.findOne({ itemId: _id, n: existing.publishedVersion }) : null
    const metaChanged = ['title', 'summary', 'description', 'slug', 'category'].some((field) => existing[field] !== fields[field]) ||
      JSON.stringify(existing.synonyms || []) !== JSON.stringify(fields.synonyms)
    if (current?.contentHash === hash && existing.status === 'published' && !metaChanged) {
      report.unchanged.push(_id)
      continue
    }
    const set = { ...fields, updatedAt: at() }
    if (current?.contentHash !== hash) {
      const n = await versionToWrite({ items, versions, existing, current, hash })
      const wrote = await insertVersionOnce(versions, { _id: `${_id}:${n}`, itemId: _id, n, source: 'builtin', createdAt: at(), createdBy: null, meta, content, contentHash: hash, sizeBytes: contentSize(content) })
      Object.assign(set, { versionCount: n, publishedVersion: n, publishedAt: existing.publishedAt ?? at() })
      if (wrote) await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'approved', version: n, message: 'Updated with Slatebox.' })
    }
    await items.updateOne({ _id }, { $set: set })
    report.updated.push(_id)
  }
  // Only this pack's own items: the security templates and any other built-in slate are not this seeder's.
  const stale = await items.find({ origin: 'builtin', kind: 'slate', status: 'published' }).toArray()
  for (const item of stale) {
    if (ids.has(item._id) || !String(item._id).startsWith(SLATE_PACK_PREFIX)) continue
    await items.updateOne({ _id: item._id }, { $set: { status: 'unpublished', updatedAt: at() } })
    await events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor: SYSTEM, type: 'unpublished', message: 'No longer part of Slatebox.' })
    report.unpublished.push(item._id)
  }
  return report
}
