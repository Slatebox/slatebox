// Slatebox Cloud publishes the editorial feed as ordinary library presentations.
// The fixed publisher lists a slug and package digest, never an arbitrary URL.
// Reads, play, copy, and self-hosted import then use the normal library paths.
import { applyPlanToJSON, sanitizeArtwork } from 'slateboxjs/operations'
import { safeFetch } from '../common/safe-fetch.mjs'
import { LIBRARY_LIMITS } from '../../imports/api/common/library-model.mjs'
import { verifyPackage } from './package.mjs'
import { tellingOf, toldBrief } from './brief-telling.mjs'
import { snapshotDeck, snapshotSlate } from './snapshot.mjs'
import { seedPresentationEntries } from './showcase.mjs'

const site = 'https://slatebox.com'
const prefix = 'builtin-brief-'
const id = slug => prefix + slug

/**
 * A summary as whole sentences. The publisher sends at most 160 letters, and a longer one arrived cut in the middle of a
 * sentence ("The nearest listed pass is 2026 YP"): the words after the last whole sentence go. One without a whole
 * sentence loses its last piece of a word and says that it goes on.
 */
export function wholeSentences(text, most = LIBRARY_LIMITS.summary) {
  const words = String(text ?? '').trim()
  if (words.length < most - 5 || /[.!?…]["”’)]*$/.test(words)) return words
  const whole = words.match(/^.*[^\s.][.!?]["”’)]*(?=\s+\p{Lu}|\s+\p{N})/su)?.[0]
  return whole && whole.length >= 40 ? whole : `${words.slice(0, most - 1).replace(/[\s,;:–—-]*\S*$/, '')}…`
}

async function read(url) {
  const result = await safeFetch(url, {
    allowHosts: ['slatebox.com'], accept: 'application/json', contentTypes: ['application/json'],
    maxBytes: 1024 * 1024, timeoutMs: 8000, userAgent: 'Slatebox',
  })
  if (result.url !== url) throw Error('Unexpected redirect from the brief publisher')
  return JSON.parse(result.bytes.toString('utf8'))
}

async function entryFor({ slug, digest }, fetchJson) {
  const { pkg } = await verifyPackage(await fetchJson(site + '/assets/hubs/briefs/' + slug + '.slatebox.json'))
  const { item, source, content } = pkg
  const publishedAt = new Date(item.publishedAt)
  if (pkg.digest !== digest || source.origin !== site || source.itemId !== 'brief-' + slug ||
      source.url !== site + '/briefs/' + slug + '/' || item.kind !== 'presentation' ||
      content.kind !== 'presentation' || !Number.isFinite(publishedAt.getTime())) throw Error('Wrong brief package')
  const slate = snapshotSlate(content.slate)
  const ids = new Set(slate.nodes.map(n => n.options.id))
  const views = snapshotDeck(content.deck)?.viewpoints
  if (ids.size !== slate.nodes.length || !Array.isArray(views) || !views.length ||
      !views.every(v => Array.isArray(v.nodeIds) && v.nodeIds.length && v.nodeIds.every(key => ids.has(key)))) throw Error('Invalid camera stops')
  for (const { options } of slate.nodes) {
    if (options.svgContent == null) continue
    const clean = sanitizeArtwork(String(options.svgContent))
    if (!clean.ok) throw Error('Invalid brief artwork')
    options.svgContent = clean.svg
  }
  // Only camera steps over the verified slate. No alternate snapshot or rendered deck.
  const deck = { name: item.title, showNarrative: false, viewpoints: views }
  return { _id: id(slug), slug: 'brief-' + slug, title: item.title, summary: wholeSentences(item.summary),
    publishedAt, content: toldBrief({ slug, digest, slate, deck }, applyPlanToJSON) }
}

export async function syncBriefs(stores, fetchJson = read) {
  const list = await fetchJson(site + '/briefs/presentations.json')
  if (!Array.isArray(list) || !list.every(row => typeof row?.slug === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(row.slug) &&
      /^sha256:[a-f0-9]{64}$/.test(row.digest)) || new Set(list.map(row => row.slug)).size !== list.length) throw Error('Invalid brief list')
  const existing = await stores.items.find({ _id: { $in: list.map(row => id(row.slug)) } },
    { projection: { briefDigest: 1, briefTold: 1, status: 1, summary: 1 } }).toArray()
  const byId = new Map(existing.map(row => [row._id, row]))
  const failures = []
  for (const row of list) {
    const saved = byId.get(id(row.slug))
    const told = tellingOf(row.slug, row.digest)
    if (saved && ((saved.briefDigest === row.digest && saved.briefTold === told && wholeSentences(saved.summary) === saved.summary) || saved.status !== 'published')) continue
    try {
      const report = await seedPresentationEntries(stores, [await entryFor(row, fetchJson)])
      if (report.skipped.length) throw Error('Slug already taken')
      // Mark complete only after the version has been stored. A failed
      // publication can then recover on the next pass.
      await stores.items.updateOne({ _id: id(row.slug) }, { $set: { briefDigest: row.digest, briefTold: told } })
    } catch (error) {
      failures.push(row.slug + ': ' + error.message)
    }
  }
  if (failures.length) throw Error(failures.join(', '))
}
