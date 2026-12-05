// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Community cards a self-hosted install receives from Slatebox Cloud: the custom MCP servers
// people suggested there and Slatebox's administrators approved (library kind integration).
// Runs on self-hosted installs only (meteor.js starts it when via === 'self-host'); Slatebox Cloud
// is the source itself, and a build without enterprise code never loads this file.
//   - One fixed origin (https://app.slatebox.com), reached through the same guarded fetch as every
//     MCP server (https, public addresses only, capped in bytes and time, no redirects), GET only.
//   - The public export (GET /api/v1/library/export?kind=integration), paged, at most CLOUD_LIBRARY_LIMITS.pages pages.
//   - Every card is checked again here as if it were typed in (communityCard), with none of this
//     install's own development origins (a Cloud card never points at this install's network): a card
//     that fails is dropped, never stored.
//   - The last good copy is kept (connectorCloudCatalog) and served while Cloud cannot be reached, for
//     at most CLOUD_LIBRARY_LIMITS.maxAgeMs (7 days) after it was fetched: then the install drops to its
//     built-in cards alone, so a card Cloud took out never lives on where the pull keeps failing.
//     Admin › AI › Gallery shows when it was fetched and when it is out of date.
//   - settings.enterprise.cloudLibrary: false turns it off (the operator's switch), and so does the library's one
//     switch: SLATEBOX_LIBRARY_SYNC / settings.library.sync at start (cloudLibraryOn), and Admin › Library's "Get more
//     from the Slatebox library" while it runs (isOn: checked before every pull and every read, so turning it off stops
//     the pull and drops Cloud's cards at once, without a restart).
// No credentials are sent: the export is public.
import { secretInPath } from '/imports/api/common/library-model.mjs'
import { librarySyncState } from '/server/library/cloud-source.mjs'
import { communityCard } from './gallery-admin.mjs'
import { checkMcpUrl } from './mcp-fetch.mjs'

export const CLOUD_ORIGIN = 'https://app.slatebox.com'
export const CLOUD_LIBRARY_LIMITS = Object.freeze({ pages: 20, cards: 400, maxBytes: 2 * 1024 * 1024, timeoutMs: 15000, everyMs: 6 * 3600 * 1000, maxAgeMs: 7 * 24 * 3600 * 1000 })
export const CLOUD_EXPORT_PATH = '/api/v1/library/export'

/** Whether this install pulls Community cards from Slatebox Cloud: a self-hosted install, unless its operator says no. */
// The library's one switch (core: server/library/cloud-source.mjs librarySyncState) turns this pull off too.
export const cloudLibraryOn = ({ via, settings, env = process.env }) => via === 'self-host' && settings?.enterprise?.cloudLibrary !== false && librarySyncState({ env, settings }).on

/**
 * fetch: the guarded fetch (createMcpFetch with methods ['GET'], no redirects, small answers);
 * store: { get() → { cards, fetchedAt, lastError, lastTriedAt } | null, put(doc) } (the last good copy);
 * isOn() → whether the library's switch is on now (Admin › Library: server/library/package-meteor.js librarySync.isOn).
 */
export function createCloudCatalog({ fetch, store, origin = CLOUD_ORIGIN, now = Date.now, log = () => {}, isOn = async () => true }) {
  const switchedOn = async () => (await Promise.resolve(isOn()).catch(() => false)) === true
  async function pull() {
    const cards = []
    let cursor = null
    for (let page = 0; page < CLOUD_LIBRARY_LIMITS.pages; page++) {
      const url = new URL(CLOUD_EXPORT_PATH, origin)
      url.searchParams.set('kind', 'integration')
      if (cursor) url.searchParams.set('cursor', cursor)
      const response = await fetch(url.href, { method: 'GET', headers: { accept: 'application/json' } })
      if (response.status !== 200) throw new Error(`Slatebox Cloud answered ${response.status}.`)
      let body
      try {
        body = await response.json()
      } catch {
        throw new Error('Slatebox Cloud sent an answer that could not be read.')
      }
      const items = Array.isArray(body?.items) ? body.items : []
      for (const item of items) {
        const card = communityCard(item, { from: 'cloud' })
        if (card && !cards.some((have) => have.url === card.url || have.id === card.id)) cards.push(card)
      }
      const next = typeof body?.next === 'string' && /^[0-9]{1,9}$/.test(body.next) ? body.next : null
      if (!next || next === cursor) break
      cursor = next
    }
    return cards.slice(0, CLOUD_LIBRARY_LIMITS.cards)
  }

  /** Fetch now: the new copy replaces the last only when the whole pull worked. */
  async function sync() {
    // Admin › Library's switch off: nothing is fetched, and the last copy is left as it was
    if (!(await switchedOn())) return { ok: false, off: true }
    const at = new Date(now())
    try {
      const cards = await pull()
      await store.put({ cards, fetchedAt: at, lastTriedAt: at, lastError: null })
      log({ kind: 'cloud_library', cards: cards.length })
      return { ok: true, cards: cards.length }
    } catch (error) {
      const before = (await store.get().catch(() => null)) || {}
      await store.put({ cards: before.cards || [], fetchedAt: before.fetchedAt || null, lastTriedAt: at, lastError: String(error?.message || 'unreachable').slice(0, 200) }).catch(() => {})
      log({ kind: 'cloud_library_failed', reason: String(error?.message || '').slice(0, 200) })
      return { ok: false, error: String(error?.message || 'unreachable') }
    }
  }

  // The last good copy is out of date once it is older than maxAgeMs (or has no fetch time at all).
  const staleAt = (doc) => {
    const fetched = doc?.fetchedAt ? new Date(doc.fetchedAt).getTime() : NaN
    return Number.isFinite(fetched) ? fetched + CLOUD_LIBRARY_LIMITS.maxAgeMs : null
  }
  const isStale = (doc) => {
    const until = staleAt(doc)
    return until === null || now() > until
  }

  /** The cards to serve: the last good copy while it is fresh enough, else none. */
  async function cards() {
    if (!(await switchedOn())) return []
    const doc = await store.get().catch(() => null)
    if (!Array.isArray(doc?.cards) || !doc.cards.length || isStale(doc)) return []
    // A copy kept by an older pull is held to today's checks too: public https only, no secret in its path.
    return doc.cards.filter((card) => {
      try {
        checkMcpUrl(String(card?.url || ''), { devOrigins: [] })
      } catch {
        return false
      }
      return !secretInPath(card.url)
    })
  }

  async function status() {
    const off = !(await switchedOn())
    const doc = await store.get().catch(() => null)
    const kept = Array.isArray(doc?.cards) ? doc.cards.length : 0
    const stale = Boolean(doc) && isStale(doc)
    const until = staleAt(doc)
    return {
      cards: stale || off ? 0 : kept, kept, stale, ...(off && { off: true }), ...(until !== null && { servedUntil: new Date(until) }),
      fetchedAt: doc?.fetchedAt || null, lastTriedAt: doc?.lastTriedAt || null, lastError: doc?.lastError || null,
    }
  }

  return { sync, cards, status }
}
