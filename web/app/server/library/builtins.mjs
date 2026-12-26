// The engine catalogue's entries as library items (origin builtin, author Slatebox, always
// published), so built-in and community components share one listing, count, gallery and branch
// path. Run at startup; idempotent: a version is added only when an entry's board changed
// (contentHash), and an entry gone from the catalogue is unpublished, never deleted.
import { catalog as engineCatalog } from 'slateboxjs/catalog'
// The business boards' rules and samples join the engine's tables as they load.
import 'slateboxjs/workshops/rules'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { BUILTIN_AUTHOR, LIBRARY_LICENSE } from '../../imports/api/common/library-model.mjs'
import { catalogSample } from '../../imports/api/common/library.mjs'
import { RECIPE_TEMPLATES } from '../../imports/api/common/recipe-templates.mjs'
import { contentHash, contentSize, snapshotRecipe } from './snapshot.mjs'
import { previewOf } from './core.mjs'
import { insertOnce, insertVersionOnce, versionToWrite } from './seed-insert.mjs'

const SYSTEM = { kind: 'system', userId: null, name: 'Slatebox' }

/** The board a built-in item publishes: the entry's preset with its example cards (the listing gate's sample). */
export function builtinContent(entry, samples = catalogSamples) {
  return { kind: 'component', workshop: catalogSample(entry.id, samples) }
}

/**
 * Seed or refresh the built-in items. → { created, updated, unchanged, unpublished } (ids).
 * deps: items, versions, events (collections), samples, now (ms), newId, catalog (defaults to the engine's).
 */
export async function seedBuiltins({ items, versions, events, samples = catalogSamples, now = Date.now, newId, catalog = engineCatalog }) {
  const report = { created: [], updated: [], unchanged: [], unpublished: [] }
  const at = () => new Date(now())
  const ids = new Set()
  for (const [index, entry] of catalog.entries()) {
    const _id = 'builtin-' + entry.id
    ids.add(_id)
    const content = builtinContent(entry, samples)
    const hash = contentHash(content)
    const meta = { title: entry.name, summary: entry.line, category: entry.group, synonyms: [...(entry.synonyms || [])].slice(0, 12) }
    const existing = await items.findOne({ _id })
    const fields = {
      kind: 'component', origin: 'builtin', builtinId: entry.id, slug: entry.id, ...meta, categoryLocked: true,
      authorId: null, authorName: BUILTIN_AUTHOR, status: 'published', reviewStatus: null, license: LIBRARY_LICENSE,
      // Catalogue order: the first entry is the newest, so "New" lists built-ins in the order the panel does.
      catalogOrder: index, preview: previewOf(content),
    }
    if (!existing) {
      const publishedAt = new Date(now() - index * 1000)
      if (!(await insertOnce(items, {
        _id, ...fields, provenance: {}, versionCount: 1, publishedVersion: 1, publishedAt, counts: { copies: 0, adds: 0, branches: 0 },
        popularity: 0, createdAt: at(), updatedAt: at(),
      }))) {
        // another server made it first (it seeds this item): nothing more to do here
        report.unchanged.push(_id)
        continue
      }
      await insertVersionOnce(versions, { _id: `${_id}:1`, itemId: _id, n: 1, source: 'builtin', createdAt: at(), createdBy: null, meta, content, contentHash: hash, sizeBytes: contentSize(content) })
      await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'created', version: 1 })
      report.created.push(_id)
      continue
    }
    const current = existing.publishedVersion ? await versions.findOne({ itemId: _id, n: existing.publishedVersion }) : null
    const metaChanged = ['title', 'summary', 'category'].some((field) => existing[field] !== meta[field]) ||
      JSON.stringify(existing.synonyms || []) !== JSON.stringify(meta.synonyms)
    // The published version carries the words too (the gallery and export read version.meta): a
    // wording fix with the same board refreshes them there, with no new version.
    const versionMetaStale = current?.contentHash === hash && JSON.stringify(current.meta ?? null) !== JSON.stringify(meta)
    if (current?.contentHash === hash && existing.status === 'published' && !metaChanged && !versionMetaStale) {
      report.unchanged.push(_id)
      continue
    }
    const set = { ...fields, updatedAt: at() }
    if (versionMetaStale) await versions.updateOne({ _id: current._id }, { $set: { meta } })
    if (current?.contentHash !== hash) {
      const n = await versionToWrite({ items, versions, existing, current, hash })
      const wrote = await insertVersionOnce(versions, { _id: `${_id}:${n}`, itemId: _id, n, source: 'builtin', createdAt: at(), createdBy: null, meta, content, contentHash: hash, sizeBytes: contentSize(content) })
      Object.assign(set, { versionCount: n, publishedVersion: n, publishedAt: existing.publishedAt ?? at() })
      if (wrote) await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'approved', version: n, message: 'Updated with Slatebox.' })
    }
    await items.updateOne({ _id }, { $set: set })
    report.updated.push(_id)
  }
  // Entries the catalogue no longer has: unpublished, with an event (forks and copies stay with their owners).
  // Components only: the presentations Slatebox built are built-ins too, and showcase.mjs keeps them.
  const stale = await items.find({ origin: 'builtin', kind: 'component', status: 'published' }).toArray()
  for (const item of stale) {
    if (ids.has(item._id)) continue
    await items.updateOne({ _id: item._id }, { $set: { status: 'unpublished', updatedAt: at() } })
    await events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor: SYSTEM, type: 'unpublished', message: 'No longer part of Slatebox.' })
    report.unpublished.push(item._id)
  }
  return report
}

/**
 * The recipes Slatebox puts in the library (imports/api/common/recipe-templates.mjs): the built-in
 * recipes by their engine and preset, and the recipes built from words people see and fork, as public
 * items by Slatebox. Run only where recipes run (enterprise fills the library's recipe hooks first);
 * idempotent like seedBuiltins: a new version only when a spec changed, a template gone is unpublished.
 * check: the engine's own check of a spec (hooks.validate). → { created, updated, unchanged, unpublished }
 */
export async function seedRecipeBuiltins({ items, versions, events, newId, now = Date.now, check, templates = RECIPE_TEMPLATES }) {
  const report = { created: [], updated: [], unchanged: [], unpublished: [] }
  const at = () => new Date(now())
  const ids = new Set()
  for (const [index, template] of templates.entries()) {
    const _id = 'builtin-recipe-' + template.id
    ids.add(_id)
    const content = snapshotRecipe(template.spec, check)
    const hash = contentHash(content)
    const meta = { title: template.spec.name, summary: template.spec.summary, category: template.spec.category, synonyms: [] }
    const fields = {
      kind: 'recipe', origin: 'builtin', builtinId: 'recipe-' + template.id, slug: 'recipe-' + template.id, ...meta, categoryLocked: true,
      authorId: null, authorName: BUILTIN_AUTHOR, status: 'published', reviewStatus: null, license: LIBRARY_LICENSE, catalogOrder: index, preview: previewOf(content),
      recipePage: template.page || null, ...(template.also && { recipeAlso: template.also }), ...(template.pairsWith && { pairsWith: template.pairsWith }), ...(template.hook && { recipeHook: true }), ...(template.example && { recipeExample: true }),
    }
    const existing = await items.findOne({ _id })
    if (!existing) {
      if (!(await insertOnce(items, { _id, ...fields, provenance: {}, versionCount: 1, publishedVersion: 1, publishedAt: new Date(now() - index * 1000), counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, createdAt: at(), updatedAt: at() }))) {
        // another server made it first (it seeds this item): nothing more to do here
        report.unchanged.push(_id)
        continue
      }
      await insertVersionOnce(versions, { _id: `${_id}:1`, itemId: _id, n: 1, source: 'builtin', createdAt: at(), createdBy: null, meta, content, contentHash: hash, sizeBytes: contentSize(content) })
      await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'created', version: 1 })
      report.created.push(_id)
      continue
    }
    const current = existing.publishedVersion ? await versions.findOne({ itemId: _id, n: existing.publishedVersion }) : null
    // the card's face too (previewOf: a new field, like when it repeats, reaches items seeded before it)
    const metaChanged = ['title', 'summary', 'category', 'recipePage'].some((field) => (existing[field] ?? null) !== (fields[field] ?? null))
      || JSON.stringify(existing.preview ?? null) !== JSON.stringify(fields.preview)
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
  for (const item of await items.find({ origin: 'builtin', kind: 'recipe', status: 'published' }).toArray()) {
    if (ids.has(item._id)) continue
    await items.updateOne({ _id: item._id }, { $set: { status: 'unpublished', updatedAt: at() } })
    await events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor: SYSTEM, type: 'unpublished', message: 'No longer part of Slatebox.' })
    report.unpublished.push(item._id)
  }
  return report
}
