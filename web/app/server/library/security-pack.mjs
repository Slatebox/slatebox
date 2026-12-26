// The product-security templates (imports/api/common/security/templates.mjs) as library slates:
// origin builtin, author Slatebox, always published, kind slate, category Map. Each is drawn by
// the engine's own applier into a stored slate, with its security properties beside its notes,
// so "Make it yours" (library.fork) opens a copy with every part, line and boundary typed.
//
// Run at startup, beside the built-in components and presentations; idempotent: a version is
// added only when an item's content changed (contentHash). A template gone from the list is
// unpublished, never deleted.
import { BUILTIN_AUTHOR, LIBRARY_LICENSE } from '../../imports/api/common/library-model.mjs'
import { SECURITY_TEMPLATES } from '../../imports/api/common/security/templates.mjs'
import { drawSpec } from '../../imports/api/common/security/views.mjs'
import { canonicalSecurity, readSecurity } from '../../imports/api/common/security/model.mjs'
import { checkSize, contentHash, contentSize } from './snapshot.mjs'
import { previewOf } from './core.mjs'
import { insertOnce, insertVersionOnce, versionToWrite } from './seed-insert.mjs'

const SYSTEM = { kind: 'system', userId: null, name: 'Slatebox' }
export const SECURITY_PREFIX = 'builtin-slate-'

/** A template's library content: { kind: 'slate', slate } with slate.security. apply is applyPlanToJSON. */
export function securityTemplateContent(template, apply) {
  const spec = template.spec()
  const { slate } = drawSpec(spec, { options: { name: template.title, description: template.summary }, nodes: [] }, (s, plan) => apply(s, plan, { userMessage: 'Slatebox', requireMatches: true }))
  return { kind: 'slate', slate: { options: slate.options, nodes: slate.nodes, security: canonicalSecurity(readSecurity(slate)) } }
}

/**
 * Seed or refresh the security templates. → { created, updated, unchanged, unpublished, skipped } (ids).
 * deps: items, versions, events (collections), newId, now (ms), apply (slateboxjs/operations applyPlanToJSON).
 */
export async function seedSecurityTemplates({ items, versions, events, newId, apply, now = Date.now, templates = SECURITY_TEMPLATES }) {
  const report = { created: [], updated: [], unchanged: [], unpublished: [], skipped: [] }
  const at = () => new Date(now())
  const ids = new Set()
  for (const [index, template] of templates.entries()) {
    const _id = SECURITY_PREFIX + template.slug
    ids.add(_id)
    const content = securityTemplateContent(template, apply)
    const sizeBytes = checkSize(content)
    const hash = contentHash(content)
    const meta = { title: template.title, summary: template.summary, description: template.description, category: 'map', synonyms: [...template.synonyms] }
    const fields = {
      kind: 'slate', origin: 'builtin', slug: template.slug, ...meta, categoryLocked: false,
      authorId: null, authorName: BUILTIN_AUTHOR, status: 'published', reviewStatus: null, license: LIBRARY_LICENSE,
      catalogOrder: index, preview: previewOf(content),
    }
    const existing = await items.findOne({ _id })
    const holder = await items.findOne({ slug: template.slug })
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
  // Only this pack's own items: other built-in slates (if any) are not this seeder's.
  const stale = await items.find({ origin: 'builtin', kind: 'slate', status: 'published' }).toArray()
  for (const item of stale) {
    if (ids.has(item._id) || !String(item._id).startsWith(SECURITY_PREFIX)) continue
    await items.updateOne({ _id: item._id }, { $set: { status: 'unpublished', updatedAt: at() } })
    await events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor: SYSTEM, type: 'unpublished', message: 'No longer part of Slatebox.' })
    report.unpublished.push(item._id)
  }
  return report
}
