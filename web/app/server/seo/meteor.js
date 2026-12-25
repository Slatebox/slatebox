/* eslint-disable no-underscore-dangle, no-console */
// The Meteor side of the crawlable library (seo/library-crawl.mjs) and IndexNow (seo/indexnow.mjs): the collections in,
// the routes mounted ahead of the app's page (server/apiHooks.js), and what /library and /library/<slug> server-render
// (server/startup.js onPageLoad).
import { Meteor } from 'meteor/meteor'
import { randomBytes } from 'crypto'
import { hostname } from 'os'
import { LibraryItems, LibraryVersions, SystemSettings } from '../../imports/api/common/models'
import { servedVersion } from '../../imports/api/common/library-model.mjs'
import { boardMoves } from '../../imports/api/common/library.mjs'
import { CRAWL_FIELDS, OUTLINE_FIELDS, crawlCandidates, crawlEntries, itemOutline, llmsLibrarySection, mountLibraryCrawl, relatedEntries } from './library-crawl.mjs'
import { createIndexNow, ensureIndexNowKey, indexNowOn, mountIndexNowKey } from './indexnow.mjs'
import { createSiteGallery } from './site-gallery.mjs'
import { contentForReader } from '../library/content-for-reader.mjs'

const appOrigin = () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl().replace(/\/$/, '')
// the marketing site whose copies are some items' canonical pages (startup.js's rule): none on a self-hosted server
const siteOrigin = () => (Meteor.settings.public?.env === 'selfhost' ? null : (Meteor.settings.public?.marketingOrigin || 'https://slatebox.com'))
const ENTRIES_MS = 5 * 60_000

// The slugs the marketing site has a gallery page for (site-gallery.mjs, read at most once per ten minutes per server):
// an item is canonical to the site only when the site has its page, else here (and in this sitemap). One reader for
// the crawl entries and the item pages (server/startup.js).
export const siteGallery = createSiteGallery({ siteOrigin, fetch: (...args) => fetch(...args), log: (...args) => console.warn(...args) })

// The crawlable entries, read at most once per five minutes per server (sitemap, index.json, llms.txt, /library and
// IndexNow share them); callers in the same moment share one read.
let cached = null // { until, list }
let reading = null
export async function libraryCrawlEntries({ fresh = false } = {}) {
  if (!fresh && cached && cached.until > Date.now()) return cached.list
  if (!reading) {
    reading = Promise.all([LibraryItems.rawCollection().find(crawlCandidates(), { projection: CRAWL_FIELDS }).toArray(), siteGallery.slugs()])
      .then(([items, siteSlugs]) => {
        const list = crawlEntries(items, { appOrigin: appOrigin(), siteOrigin: siteOrigin(), siteSlugs })
        cached = { until: Date.now() + ENTRIES_MS, list }
        return list
      })
      .finally(() => { reading = null })
  }
  return reading
}

// An item's outline, per version (a version never changes): at most 300 kept.
const outlines = new Map()
export async function libraryItemOutline(item) {
  const n = servedVersion(item)
  if (!item?._id || !n) return null
  const key = `${item._id}:${n}`
  if (outlines.has(key)) return outlines.get(key)
  const row = await LibraryVersions.rawCollection().findOne({ itemId: item._id, n }, { projection: OUTLINE_FIELDS })
  const outline = itemOutline(item, contentForReader(row?.content))
  outlines.set(key, outline)
  if (outlines.size > 300) outlines.delete(outlines.keys().next().value)
  return outline
}

// What a component's board takes in chat, as its page lists it ("Say it like this", LibraryItem.jsx sayItLikeThis), per
// version: each phrase is checked on the board by the chat's own parser (5 to 100 ms once per version and server).
const phrases = new Map()
export async function libraryItemPhrases(item) {
  const n = servedVersion(item)
  if (item?.kind !== 'component' || !item._id || !n) return []
  const key = `${item._id}:${n}`
  if (phrases.has(key)) return phrases.get(key)
  const row = await LibraryVersions.rawCollection().findOne({ itemId: item._id, n }, { projection: { 'content.workshop': 1 } })
  const said = row?.content?.workshop ? boardMoves(row.content.workshop).slice(0, 6) : []
  phrases.set(key, said)
  if (phrases.size > 300) phrases.delete(phrases.keys().next().value)
  return said
}

/** The items an item's page leads to, among the crawlable ones only. */
export const libraryRelated = async (item) => relatedEntries(item, await libraryCrawlEntries())

/** /llms.txt's Library section (agent-discovery.mjs). */
export const llmsLibrary = async (at) => llmsLibrarySection(await libraryCrawlEntries(), { appOrigin: at })

// IndexNow: on Cloud's production server, elsewhere only when settings.seo.indexNow.enabled is true.
const on = indexNowOn(Meteor.settings)
let keyPromise = null
const indexNowKey = () => {
  if (!keyPromise) keyPromise = ensureIndexNowKey({ rows: SystemSettings.rawCollection(), settings: Meteor.settings, randomBytes }).catch((error) => { keyPromise = null; throw error })
  return keyPromise
}
const indexNow = on
  ? createIndexNow({
    fetch: (...args) => fetch(...args),
    rows: SystemSettings.rawCollection(),
    entries: () => libraryCrawlEntries({ fresh: true }),
    key: indexNowKey,
    origin: appOrigin,
    holder: `${process.env.HOSTNAME || hostname()}:${process.pid}`,
    log: (...args) => console.log(...args),
  })
  : null

/** After something in the library changed (a publish, an unpublish, an index decision): an IndexNow round soon. */
export function libraryChanged() {
  cached = null
  indexNow?.nudge()
}

/**
 * A library events collection that calls libraryChanged after each event written (every publish, unpublish, withdraw
 * and index decision writes one: core.mjs log). Everything else is the collection's own.
 */
export function nudgingEvents(events) {
  return new Proxy(events, {
    get(target, prop) {
      if (prop === 'insertOne') return async (...args) => { const out = await target.insertOne(...args); libraryChanged(); return out }
      const value = Reflect.get(target, prop)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

/** /robots.txt, /sitemap.xml, /library/index.json and, with IndexNow on, its key file. */
export function mountSeo(app) {
  // (a self-hosted server's start page may ask for an account, and its /schools is its own network's list: not listed)
  mountLibraryCrawl(app, { origin: appOrigin, entries: () => libraryCrawlEntries(), pages: siteOrigin() ? ['/new', '/schools'] : [] })
  // read the site's manifest once at startup, so the first item page does not wait on it (null on a self-hosted server)
  Meteor.startup(() => { siteGallery.slugs().catch(() => null) })
  if (!indexNow) return
  mountIndexNowKey(app, { key: indexNowKey })
  Meteor.startup(() => {
    indexNowKey().then(() => indexNow.start()).catch((error) => console.error('[indexnow] no key', error?.message))
  })
}
