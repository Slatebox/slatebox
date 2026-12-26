// The library's catalog decks (imports/api/common/library-decks/) as library items: origin builtin, author Slatebox,
// kind presentation, builtin-deck-<slug>. Each is drawn by the engine's own applier into a stored slate (its stage
// lights, display type, icons and citation card are real notes), and its deck plays that slate (version 5, one camera
// move per step), so "Make it yours" (library.fork) copies a slate that looks like the deck and Present plays it as is.
// Each item keeps its attribution record (sources, licenses, when they were read, what was left out), and the slate
// carries the citation card, so a copy anywhere, Cloud or self-hosted, keeps both. A deck adapted from a share-alike
// source (CC BY-SA 4.0: the 2025 web app security risks, the Scrum Guide) is stored under its own license
// (entry.license), never the library's default CC BY 4.0.
//
// Run at startup beside the showcase; idempotent (a version only when the content changed). Held decks
// (HELD_CATALOG_DECKS) are seeded on previews only: production and self-hosted servers unpublish one that was published.
// A deck gone from the list is unpublished, never deleted. The 3D talks (library-talks/) are seeded where 3D is on, and
// unpublished where it is turned off again. What people made, a copy of one too, is theirs and is not looked at.
import { BUILTIN_AUTHOR, LIBRARY_LICENSE } from '../../imports/api/common/library-model.mjs'
import { buildDeck } from '../../imports/api/common/library-decks/kit.mjs'
import { CATALOG_DECKS, seededCatalogDecks } from '../../imports/api/common/library-decks/index.mjs'
import { LIBRARY_TALKS, seededTalks } from '../../imports/api/common/library-talks/index.mjs'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { presentationCategory } from '../../imports/api/common/library-decks/listing.mjs'
import { storedSlateLayout } from '../methods/presentationLayout.mjs'
import { sanitizeLayout } from '../methods/presentationRequest.mjs'
import { playerSlateCopy } from '../methods/presentationDeck.mjs'
import { checkSize, contentHash } from './snapshot.mjs'
import { previewOf } from './core.mjs'
import { insertOnce, insertVersionOnce, versionToWrite } from './seed-insert.mjs'

const SYSTEM = { kind: 'system', userId: null, name: 'Slatebox' }
export const CATALOG_DECK_PREFIX = 'builtin-deck-'

/** A deck entry's library content: { kind: 'presentation', slate, deck } as a published presentation keeps it. */
export function catalogDeckContent(entry, apply) {
  // (a 3D talk, library-talks/, draws and directs itself)
  const { slate, deck } = entry.build ? entry.build(apply) : buildDeck(entry, apply)
  return {
    kind: 'presentation',
    slate,
    deck: {
      name: entry.title, description: entry.summary, showNarrative: false,
      viewpoints: deck.steps.map((step) => ({ nodeIds: step.nodeIds, narrative: step.narrative, duration: step.duration, kicker: step.kicker })),
      direction: null, style: deck.style, deck,
      presentationData: sanitizeLayout(storedSlateLayout(slate)).layout,
      slateJSON: playerSlateCopy(slate),
    },
  }
}

/** The same, with what the seeder asks of it: { hash, sizeBytes, preview, content() }, as ready-decks.mjs answers it. */
export function drawnDeck(entry, apply) {
  const content = catalogDeckContent(entry, apply)
  return { hash: contentHash(content), sizeBytes: checkSize(content), preview: previewOf(content), content: () => content }
}

/** The attribution record an item keeps (the presentations plan, section 3: "Attribution record"). */
export function attributionOf(entry) {
  const a = entry.attribution
  return {
    text: a.text,
    ...(a.license && { license: a.license }), ...(a.licenseUrl && { licenseUrl: a.licenseUrl }),
    sources: a.sources.map((s) => ({ title: s.title, author: s.author, url: s.url, license: s.license, licenseUrl: s.licenseUrl })),
    licenseRead: a.licenseRead, readBy: a.readBy, mismatches: [...(a.mismatches || [])], excluded: [...(a.excluded || [])],
    ...(a.linkOnly && { linkOnly: [...a.linkOnly] }),
  }
}

/**
 * Seed or refresh the catalog decks. → { created, updated, unchanged, unpublished, skipped } (ids).
 * deps: items, versions, events (collections), newId, apply (applyPlanToJSON), env (settings.public.env), now (ms),
 * decks (defaults to what `env` seeds), ready (readyDecks(): what the image brings already drawn; none: drawn here).
 */
export async function seedCatalogDecks({ items, versions, events, newId, apply, env, ready = () => null, now = Date.now, decks = [...seededCatalogDecks(env), ...seededTalks(env)] }) {
  const report = { created: [], updated: [], unchanged: [], unpublished: [], skipped: [] }
  const at = () => new Date(now())
  const ids = new Set()
  for (const [index, entry] of decks.entries()) {
    const _id = CATALOG_DECK_PREFIX + entry.slug
    ids.add(_id)
    const made = ready(entry.slug) ?? drawnDeck(entry, apply)
    const { hash, sizeBytes, preview } = made
    // Read only when it is written. A damaged file: drawn here, which comes to the same in the build that made the file.
    const contentOf = () => {
      const content = made.content() ?? catalogDeckContent(entry, apply)
      if (contentHash(content) !== hash) throw new Error(`${_id}: the presentation that came with the image is of another build`)
      return content
    }
    const meta = { title: entry.title, summary: entry.summary, description: entry.description, synonyms: [...(entry.tags || [])] }
    const fields = {
      kind: 'presentation', origin: 'builtin', slug: entry.slug, title: entry.title, summary: entry.summary, description: entry.description,
      synonyms: [...(entry.tags || [])], ...(presentationCategory(entry.slug) && { category: presentationCategory(entry.slug) }), categoryLocked: false, authorId: null, authorName: BUILTIN_AUTHOR, status: 'published', reviewStatus: null,
      license: entry.license || LIBRARY_LICENSE, attribution: attributionOf(entry), catalogOrder: 100 + index, preview,
    }
    const holder = await items.findOne({ slug: entry.slug })
    if (holder && holder._id !== _id) {
      report.skipped.push(_id)
      continue
    }
    const existing = await items.findOne({ _id })
    if (!existing) {
      if (!(await insertOnce(items, {
        _id, ...fields, provenance: {}, versionCount: 1, publishedVersion: 1, publishedAt: new Date(now() - index * 1000),
        counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, createdAt: at(), updatedAt: at(),
      }))) {
        // another server made it first (it seeds this item): nothing more to do here
        report.unchanged.push(_id)
        continue
      }
      await insertVersionOnce(versions, { _id: `${_id}:1`, itemId: _id, n: 1, source: 'builtin', createdAt: at(), createdBy: null, meta, content: contentOf(), contentHash: hash, sizeBytes })
      await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'created', version: 1 })
      report.created.push(_id)
      continue
    }
    const current = existing.publishedVersion ? await versions.findOne({ itemId: _id, n: existing.publishedVersion }) : null
    const metaChanged = ['title', 'summary', 'description', 'slug', 'category'].some((field) => (existing[field] ?? null) !== (fields[field] ?? null)) ||
      JSON.stringify(existing.attribution || null) !== JSON.stringify(fields.attribution)
    if (current?.contentHash === hash && existing.status === 'published' && !metaChanged) {
      report.unchanged.push(_id)
      continue
    }
    const set = { ...fields, updatedAt: at() }
    if (current?.contentHash !== hash) {
      const n = await versionToWrite({ items, versions, existing, current, hash })
      const wrote = await insertVersionOnce(versions, { _id: `${_id}:${n}`, itemId: _id, n, source: 'builtin', createdAt: at(), createdBy: null, meta, content: contentOf(), contentHash: hash, sizeBytes })
      Object.assign(set, { versionCount: n, publishedVersion: n, publishedAt: existing.publishedAt ?? at() })
      if (wrote) await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'approved', version: n, message: 'Updated with Slatebox.' })
    }
    await items.updateOne({ _id }, { $set: set })
    report.updated.push(_id)
  }
  // This pack's own items that this server does not seed (held here, or gone from the list): unpublished, never deleted.
  const stale = await items.find({ origin: 'builtin', kind: 'presentation', status: 'published' }).toArray()
  for (const item of stale) {
    if (ids.has(item._id) || !String(item._id).startsWith(CATALOG_DECK_PREFIX)) continue
    await items.updateOne({ _id: item._id }, { $set: { status: 'unpublished', updatedAt: at() } })
    const here = (list) => list.some((entry) => CATALOG_DECK_PREFIX + entry.slug === item._id)
    const why = here(LIBRARY_TALKS) && !solidsHere() ? '3D is turned off on this server.' : here([...CATALOG_DECKS, ...LIBRARY_TALKS]) ? 'Held for review on this server.' : 'No longer part of Slatebox.'
    await events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor: SYSTEM, type: 'unpublished', message: why })
    report.unpublished.push(item._id)
  }
  return report
}
