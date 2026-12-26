// The library's built-in infographics (imports/api/common/library-infographics/) as library items: origin builtin,
// author Slatebox, kind slate in the infographic format (tagged infographic), builtin-infographic-<slug>. Each is
// compiled by the infographics compiler a person's infographic uses (compile.mjs v2, the entry's theme, layout and
// frame) and drawn by the engine's own applier into an ordinary native slate (unlocked notes, real connectors, every
// fact cited on its note, the credit linked to the item's page) with inert provenance (slate.options.infographic v2),
// and a deck that frames each section, so "Make it yours" (library.fork) opens an ordinary slate, Cloud or self-hosted.
//
// The pin (M2): an item keeps the version its posters and share picture show (pinnedVersion) when a new one is
// published, until the pin is bumped (pin: 'latest', settings.library.infographicPin or SLATEBOX_LIBRARY_INFOGRAPHIC_PIN),
// together with the site's poster rebuild.
//
// Run at startup beside the catalog decks; idempotent (a version only when the content changed). Held entries
// (HELD_LIBRARY_INFOGRAPHICS) are seeded on previews only: production and self-hosted servers unpublish one that was
// published. An entry gone from the list is unpublished, never deleted. Only where the library holds infographics.
import { BUILTIN_AUTHOR, LIBRARY_LICENSE } from '../../imports/api/common/library-model.mjs'
import { LIBRARY_FORMAT, LIBRARY_TAG } from '../../imports/api/common/infographics/contract.mjs'
import { compile, installedSupport, styleFor } from '../../imports/api/common/infographics/compile.mjs'
import { checkContent } from '../../imports/api/common/infographics/model.mjs'
import { storedSlateLayout } from '../methods/presentationLayout.mjs'
import { sanitizeLayout } from '../methods/presentationRequest.mjs'
import { playerSlateCopy } from '../methods/presentationDeck.mjs'
import { seededLibraryInfographics } from '../../imports/api/common/library-infographics/index.mjs'
import { publicSources } from '../../imports/api/common/infographics/public-sources.mjs'
import { checkSize, contentHash, contentSize } from './snapshot.mjs'
import { previewOf } from './core.mjs'
import { insertOnce, insertVersionOnce, versionToWrite } from './seed-insert.mjs'

const SYSTEM = { kind: 'system', userId: null, name: 'Slatebox' }
export const INFOGRAPHIC_SHOWCASE_PREFIX = 'builtin-infographic-'

/** The compile's framings (compile.mjs deckOf) as a published deck: one viewpoint per section group, then the page. */
export function infographicDeck(compiled, slate, entry) {
  const nodes = slate.nodes || []
  const idsOf = (groupId) => nodes.map((n) => n?.options || {}).filter((o) => groupId ? o.groupId === groupId : true).map((o) => String(o.id)).filter(Boolean)
  const viewpoints = compiled.deck.slides.map((slide) => ({ nodeIds: idsOf(slide.groupId), narrative: slide.title, duration: 5, kicker: slide.title })).filter((v) => v.nodeIds.length)
  return {
    name: entry.title, description: entry.summary, showNarrative: false, viewpoints, direction: null,
    style: styleFor(entry.look.styleId)?.presentStyle || null,
    framings: compiled.deck.slides,
    presentationData: sanitizeLayout(storedSlateLayout(slate)).layout,
    slateJSON: playerSlateCopy(slate),
  }
}

/** An item's page address: the credit on a built-in links there. */
export const itemAddress = (origin, slug) => `${String(origin || 'https://app.slatebox.com').replace(/\/$/, '')}/library/${slug}`

/**
 * An entry's library content (I2): { kind: 'slate', slate, deck, sources }. apply: the engine's applyPlanToJSON.
 * support: what the engine draws (compile.mjs installedSupport). origin: the app's address (the credit's link).
 * Throws when the content does not check or the page overflows.
 */
export function infographicShowcaseContent(entry, apply, { support = installedSupport(), origin = null } = {}) {
  const checked = checkContent(entry.content)
  if (!checked.ok) throw new Error(`infographic ${entry.slug}: ${checked.errors.map((e) => `${e.path} ${e.message}`).join('; ')}`)
  // as infographics.create compiles one onto a new slate: the theme's background on the slate, the credit linked
  const compiled = compile(entry.content, { styleId: entry.look.styleId, layout: entry.look.layout, frame: entry.look.frame, engine: support, seed: 1, background: true, creditLink: itemAddress(origin, entry.slug) })
  // a built-in one is shown as made: any problem the compiler reports (an overflow, an overlap) keeps it out
  if (compiled.problems.length) throw new Error(`infographic ${entry.slug}: ${compiled.problems.map((p) => p.message).join('; ')}`)
  let slate = { options: { name: entry.title, description: entry.summary }, nodes: [] }
  // (the plan's words name the theme background: the engine changes a background only when the words ask)
  for (const plan of compiled.plans) slate = apply(slate, plan, { requireMatches: false, userMessage: 'An infographic slate on its theme background' }).slate
  slate.options = { ...(slate.options || {}), name: entry.title, description: entry.summary }
  return { kind: 'slate', slate, deck: infographicDeck(compiled, slate, entry), sources: publicSources(slate.options?.infographic) }
}

/** The attribution an item keeps: the sources its facts cite (what its page lists). */
export const showcaseAttribution = (content) => ({ sources: content.sources || publicSources(content.slate?.options?.infographic) })

/** Whether the pin moves to the latest version (conductor 20's bump, with the site's poster rebuild). */
export const pinLatestHere = (env = globalThis.process?.env, settings = globalThis.Meteor?.settings) =>
  String(env?.SLATEBOX_LIBRARY_INFOGRAPHIC_PIN ?? '').trim().toLowerCase() === 'latest' || settings?.library?.infographicPin === 'latest'

/**
 * Seed or refresh the built-in infographics. → { created, updated, unchanged, unpublished, skipped } (ids).
 * deps: items, versions, events (collections), newId, apply (applyPlanToJSON), env (settings.public.env), on() (the
 * library holds infographics here), now (ms), entries (defaults to what `env` seeds).
 */
export async function seedInfographicShowcase({ items, versions, events, newId, apply, env, on = () => true, now = Date.now, entries = seededLibraryInfographics(env), support, origin = null, pin = 'hold' }) {
  const report = { created: [], updated: [], unchanged: [], unpublished: [], skipped: [] }
  const at = () => new Date(now())
  const ids = new Set()
  const list = on() ? entries : []
  for (const [index, entry] of list.entries()) {
    const _id = INFOGRAPHIC_SHOWCASE_PREFIX + entry.slug
    ids.add(_id)
    let content
    try {
      content = infographicShowcaseContent(entry, apply, { ...(support ? { support } : {}), origin })
    } catch (error) {
      console.error('[library] built-in infographic', entry.slug, error.message) // eslint-disable-line no-console
      report.skipped.push(_id)
      ids.delete(_id)
      continue
    }
    const sizeBytes = checkSize(content)
    const hash = contentHash(content)
    const synonyms = [...new Set([...(entry.tags || []), LIBRARY_TAG])]
    const meta = { title: entry.title, summary: entry.summary, description: entry.description, synonyms }
    const fields = {
      kind: 'slate', format: LIBRARY_FORMAT, origin: 'builtin', slug: entry.slug, title: entry.title, summary: entry.summary, description: entry.description,
      category: entry.category, synonyms, categoryLocked: false, authorId: null, authorName: BUILTIN_AUTHOR,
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
      if (!(await insertOnce(items, {
        _id, ...fields, provenance: {}, versionCount: 1, publishedVersion: 1, pinnedVersion: 1, publishedAt: new Date(now() - index * 1000),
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
    const metaChanged = ['title', 'summary', 'slug', 'description', 'category', 'kind', 'format'].some((field) => existing[field] !== fields[field])
    // the pin: held at what the posters show until it is bumped (pin 'latest')
    const pinWanted = pin === 'latest' ? null : existing.pinnedVersion ?? existing.publishedVersion ?? null
    const pinMoves = pin === 'latest' && existing.pinnedVersion !== existing.publishedVersion
    if (current?.contentHash === hash && existing.status === 'published' && !metaChanged && !pinMoves) {
      report.unchanged.push(_id)
      continue
    }
    const set = { ...fields, updatedAt: at(), pinnedVersion: pin === 'latest' ? existing.publishedVersion ?? 1 : pinWanted ?? 1 }
    if (current?.contentHash !== hash) {
      const n = await versionToWrite({ items, versions, existing, current, hash })
      const wrote = await insertVersionOnce(versions, { _id: `${_id}:${n}`, itemId: _id, n, source: 'builtin', createdAt: at(), createdBy: null, meta, content, contentHash: hash, sizeBytes: contentSize(content) })
      Object.assign(set, { versionCount: n, publishedVersion: n, publishedAt: existing.publishedAt ?? at(), pinnedVersion: pin === 'latest' ? n : pinWanted ?? n })
      if (wrote) await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'approved', version: n, message: 'Updated with Slatebox.' })
    }
    await items.updateOne({ _id }, { $set: set })
    report.updated.push(_id)
  }
  // Built-in infographics this server no longer seeds (held here, or gone from the list): unpublished, with an event.
  const stale = await items.find({ origin: 'builtin', status: 'published', _id: { $regex: `^${INFOGRAPHIC_SHOWCASE_PREFIX}` } }).toArray()
  for (const item of stale) {
    if (ids.has(item._id) || !String(item._id).startsWith(INFOGRAPHIC_SHOWCASE_PREFIX)) continue
    await items.updateOne({ _id: item._id }, { $set: { status: 'unpublished', updatedAt: at() } })
    await events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor: SYSTEM, type: 'unpublished', message: 'Not published on this server.' })
    report.unpublished.push(item._id)
  }
  return report
}
