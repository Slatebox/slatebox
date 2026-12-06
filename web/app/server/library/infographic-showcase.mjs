// The library's built-in infographics (imports/api/common/library-infographics/) as library items: origin builtin,
// author Slatebox, kind infographic, builtin-infographic-<slug>. Each is compiled by the infographics compiler a
// person's infographic uses (compile.mjs, the entry's theme, layout and frame) and drawn by the engine's own applier
// into a stored slate holding its record (slate.options.infographic), so "Make it yours" (library.fork) opens an
// ordinary editable infographic: its look, sections and facts with their sources come along, Cloud or self-hosted.
//
// Run at startup beside the catalog decks; idempotent (a version only when the content changed). Held entries
// (HELD_LIBRARY_INFOGRAPHICS) are seeded on previews only: production and self-hosted servers unpublish one that was
// published. An entry gone from the list is unpublished, never deleted. Only where the library holds infographics.
import { BUILTIN_AUTHOR, LIBRARY_LICENSE } from '../../imports/api/common/library-model.mjs'
import { compile, installedSupport } from '../../imports/api/common/infographics/compile.mjs'
import { checkContent } from '../../imports/api/common/infographics/model.mjs'
import { seededLibraryInfographics } from '../../imports/api/common/library-infographics/index.mjs'
import { publicSources } from '../../imports/api/common/infographics/public-sources.mjs'
import { checkSize, contentHash, contentSize } from './snapshot.mjs'
import { previewOf } from './core.mjs'

const SYSTEM = { kind: 'system', userId: null, name: 'Slatebox' }
export const INFOGRAPHIC_SHOWCASE_PREFIX = 'builtin-infographic-'

/**
 * An entry's library content: { kind: 'infographic', slate }. apply: the engine's applyPlanToJSON. support: what the
 * engine draws (compile.mjs installedSupport). Throws when the content does not check or the page overflows.
 */
export function infographicShowcaseContent(entry, apply, { support = installedSupport() } = {}) {
  const checked = checkContent(entry.content)
  if (!checked.ok) throw new Error(`infographic ${entry.slug}: ${checked.errors.map((e) => `${e.path} ${e.message}`).join('; ')}`)
  // as infographics.create compiles one: the frame note carries the theme's page
  const compiled = compile(entry.content, { styleId: entry.look.styleId, layout: entry.look.layout, frame: entry.look.frame, engine: support, seed: 1 })
  // a built-in one is shown as made: any problem the compiler reports (an overflow, an overlap) keeps it out
  if (compiled.problems.length) throw new Error(`infographic ${entry.slug}: ${compiled.problems.map((p) => p.message).join('; ')}`)
  let slate = { options: { name: entry.title, description: entry.summary }, nodes: [] }
  for (const plan of compiled.plans) slate = apply(slate, plan, { requireMatches: false }).slate
  slate.options = { ...(slate.options || {}), name: entry.title, description: entry.summary }
  return { kind: 'infographic', slate }
}

/** The attribution an item keeps: the sources its facts cite (what its page lists). */
export const showcaseAttribution = (content) => ({ sources: publicSources(content.slate?.options?.infographic) })

/**
 * Seed or refresh the built-in infographics. → { created, updated, unchanged, unpublished, skipped } (ids).
 * deps: items, versions, events (collections), newId, apply (applyPlanToJSON), env (settings.public.env), on() (the
 * library holds infographics here), now (ms), entries (defaults to what `env` seeds).
 */
export async function seedInfographicShowcase({ items, versions, events, newId, apply, env, on = () => true, now = Date.now, entries = seededLibraryInfographics(env), support }) {
  const report = { created: [], updated: [], unchanged: [], unpublished: [], skipped: [] }
  const at = () => new Date(now())
  const ids = new Set()
  const list = on() ? entries : []
  for (const [index, entry] of list.entries()) {
    const _id = INFOGRAPHIC_SHOWCASE_PREFIX + entry.slug
    ids.add(_id)
    let content
    try {
      content = infographicShowcaseContent(entry, apply, support ? { support } : {})
    } catch (error) {
      console.error('[library] built-in infographic', entry.slug, error.message) // eslint-disable-line no-console
      report.skipped.push(_id)
      ids.delete(_id)
      continue
    }
    const sizeBytes = checkSize(content)
    const hash = contentHash(content)
    const meta = { title: entry.title, summary: entry.summary, description: entry.description, synonyms: [...(entry.tags || [])] }
    const fields = {
      kind: 'infographic', origin: 'builtin', slug: entry.slug, title: entry.title, summary: entry.summary, description: entry.description,
      category: entry.category, synonyms: [...(entry.tags || [])], categoryLocked: false, authorId: null, authorName: BUILTIN_AUTHOR,
      status: 'published', reviewStatus: null, license: LIBRARY_LICENSE, attribution: showcaseAttribution(content), catalogOrder: 200 + index,
      preview: previewOf(content),
    }
    const holder = await items.findOne({ slug: entry.slug })
    if (holder && holder._id !== _id) {
      report.skipped.push(_id)
      continue
    }
    const existing = await items.findOne({ _id })
    if (!existing) {
      await items.insertOne({
        _id, ...fields, provenance: {}, versionCount: 1, publishedVersion: 1, publishedAt: new Date(now() - index * 1000),
        counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, createdAt: at(), updatedAt: at(),
      })
      await versions.insertOne({ _id: `${_id}:1`, itemId: _id, n: 1, source: 'builtin', createdAt: at(), createdBy: null, meta, content, contentHash: hash, sizeBytes })
      await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'created', version: 1 })
      report.created.push(_id)
      continue
    }
    const current = existing.publishedVersion ? await versions.findOne({ itemId: _id, n: existing.publishedVersion }) : null
    const metaChanged = ['title', 'summary', 'slug', 'description', 'category'].some((field) => existing[field] !== fields[field])
    if (current?.contentHash === hash && existing.status === 'published' && !metaChanged) {
      report.unchanged.push(_id)
      continue
    }
    const set = { ...fields, updatedAt: at() }
    if (current?.contentHash !== hash) {
      const n = (existing.versionCount || 0) + 1
      await versions.insertOne({ _id: `${_id}:${n}`, itemId: _id, n, source: 'builtin', createdAt: at(), createdBy: null, meta, content, contentHash: hash, sizeBytes: contentSize(content) })
      Object.assign(set, { versionCount: n, publishedVersion: n, publishedAt: existing.publishedAt ?? at() })
      await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'approved', version: n, message: 'Updated with Slatebox.' })
    }
    await items.updateOne({ _id }, { $set: set })
    report.updated.push(_id)
  }
  // Built-in infographics this server no longer seeds (held here, or gone from the list): unpublished, with an event.
  const stale = await items.find({ origin: 'builtin', kind: 'infographic', status: 'published' }).toArray()
  for (const item of stale) {
    if (ids.has(item._id) || !String(item._id).startsWith(INFOGRAPHIC_SHOWCASE_PREFIX)) continue
    await items.updateOne({ _id: item._id }, { $set: { status: 'unpublished', updatedAt: at() } })
    await events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor: SYSTEM, type: 'unpublished', message: 'Not published on this server.' })
    report.unpublished.push(item._id)
  }
  return report
}
