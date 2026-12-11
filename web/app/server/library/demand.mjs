// Library demand: how often each library item is looked at, played, shared, finished and copied, so Admin › Library
// review › Demand and the popular order read real interest, not copies alone (corpus audit 2026-12-08 gap #7).
//
//   view      the item's page (/library/<slug>)
//   play      its player started (/library/<slug>/play: a course's player or a presentation's)
//   share     its link copied from the page, or its share picture fetched (/library/<slug>/og.png, by a link preview)
//   complete  a course's finale reached, or a deck's last step
//   copy      a copy, an add or a branch made from it (core.mjs bump)
//
// As uses.mjs counts "used by": one person (a signed-in account or a guest account) or one browser with no account
// (its visitor id) counts once per item, event and day; a share picture counts once per link preview service and day.
// Staff, probes, crawlers and the item's own author are never counted: the Meteor side (demand-meteor.js) says who is
// staff or a probe; the author is checked here.
//
// Rows, in libraryCounters (never published, never sent anywhere: on a self-hosted server they stay on it):
//   { _id: 'demand:<event>:<itemId>:<day>:<mark>', kind: 'demand-mark', demandExpiresAt }   the once-a-day mark
//   { _id: 'demand-day:<itemId>:<day>', kind: 'demand-day', itemId, itemKind, day, n: { view, play, ... }, demandExpiresAt }
// The mark is a keyed one-way hash of the day, item, event and who: it never holds an account id, a visitor id, an
// address or a name, and cannot link one person across items or days. Marks go 2 days after they are made, daily rows
// DEMAND_TTL_DAYS after their day (a TTL index on demandExpiresAt: meteor.js ensureLibraryIndexes).
// The item keeps running totals (counts.views, plays, shares, completes); a signed-in (not guest) account's first play
// of an item also adds one to its popularity, which already counts each person's first copy, add and branch, so the
// popular order is plays + copies and neither can be pumped by made-up visitor ids, guests or daily replays.
// Pure over injected collections: tested in scripts/library-demand.test.mjs.
import { createHmac } from 'node:crypto'

export const DEMAND_EVENTS = Object.freeze(['view', 'play', 'share', 'complete', 'copy'])
/** What a browser may report (a copy is counted by the server where the copy is made). */
export const BROWSER_DEMAND_EVENTS = Object.freeze(['view', 'play', 'share', 'complete'])
export const DEMAND_TTL_DAYS = 120
export const DEMAND_TABLE_DAYS = 14
const MARK_TTL_MS = 2 * 86_400_000
// a play's popularity mark: once per signed-in account and item a year (as uses.mjs counts a copy once per account)
const POPULARITY_MARK_TTL_MS = 365 * 86_400_000
const DAY_MS = 86_400_000
// the item's running total for each event (a copy is already counted by uses.mjs, once per person)
const TOTAL_FIELD = Object.freeze({ view: 'views', play: 'plays', share: 'shares', complete: 'completes' })
const VISITOR = /^[A-Za-z0-9_-]{8,64}$/
const FETCHER = /^[a-z0-9][a-z0-9._-]{0,39}$/
const TABLE_LIMIT = 200

export const dayOf = (at) => new Date(at).toISOString().slice(0, 10)

/** The kind the table shows: an infographic is a slate in the infographic format. */
export function demandKind(item) {
  if (!item) return null
  if (item.format === 'infographic') return 'infographic'
  return typeof item.kind === 'string' ? item.kind : null
}

/**
 * Who is counting, as the once-a-day key: an account (a guest account too), else a browser's visitor id, else (a share
 * picture only) the link preview service that fetched it. → a string, or null (nobody we can count).
 */
export function whoKey(event, { userId = null, visitor = null, fetcher = null } = {}) {
  if (typeof userId === 'string' && userId) return `u:${userId}`
  if (typeof visitor === 'string' && VISITOR.test(visitor)) return `v:${visitor}`
  if (event === 'share' && typeof fetcher === 'string' && FETCHER.test(fetcher)) return `f:${fetcher}`
  return null
}

/**
 * The link preview service a share picture's user agent names, as a short label (slackbot, twitterbot,
 * facebookexternalhit, linkedinbot, discordbot, ...). → a label, or null for anything else.
 */
export function fetcherOf(userAgent) {
  if (typeof userAgent !== 'string' || !userAgent.trim()) return null
  // link preview services only: a search crawler (Googlebot, Bingbot, Applebot) indexing the picture is not a share, and
  // a browser loading it (a gallery card's thumbnail, the picture opened in a tab) is not one either
  const known = userAgent.match(/(slackbot|twitterbot|facebookexternalhit|linkedinbot|discordbot|telegrambot|whatsapp|skypeuripreview|redditbot|mastodon|bluesky|iframely|embedly|microsoftpreview|teams|outlook)/i)
  return known ? known[1].toLowerCase() : null
}

/** Completes as a whole percent of plays (at most 100), or null when nothing was played. */
export function completionRate({ plays = 0, completes = 0 } = {}) {
  if (!plays) return null
  return Math.min(100, Math.round((completes / plays) * 100))
}

/**
 * items, counters: MongoDB driver collections (libraryItems, libraryCounters). secret: the key the marks are hashed
 * with (a server secret; any stable string works, it only keeps the marks from being guessed from account ids).
 */
export function createLibraryDemand({ items, counters, now = Date.now, secret = 'slatebox-library-demand' }) {
  const mark = (parts) => createHmac('sha256', String(secret)).update(parts.join('\n')).digest('base64url').slice(0, 22)

  /**
   * Count one event on one item. item: its library document (or its _id: it is read). who: { userId, visitor,
   * fetcher, staff, probe, automated, guest (a guest account: counted, but never adds to popularity) }. → whether it counted (false: excluded, not countable, or already today).
   */
  async function count({ item, event, who = {} }) {
    if (!DEMAND_EVENTS.includes(event) || !items || !counters) return false
    if (who.staff === true || who.probe === true || who.automated === true) return false
    const doc = typeof item === 'string' ? await items.findOne({ _id: item }) : item
    if (!doc?._id || doc.status !== 'published') return false
    const kind = demandKind(doc)
    if (!kind || kind === 'integration') return false
    // the author looking at, playing or copying their own item is not demand
    if (typeof who.userId === 'string' && who.userId && doc.authorId === who.userId) return false
    const key = whoKey(event, who)
    if (!key) return false
    const at = now()
    const day = dayOf(at)
    try {
      await counters.insertOne({ _id: `demand:${event}:${doc._id}:${day}:${mark([day, doc._id, event, key])}`, kind: 'demand-mark', demandExpiresAt: new Date(at + MARK_TTL_MS) })
    } catch (error) {
      if (error?.code === 11000) return false
      throw error
    }
    await counters.updateOne(
      { _id: `demand-day:${doc._id}:${day}` },
      { $inc: { [`n.${event}`]: 1 }, $setOnInsert: { kind: 'demand-day', itemId: doc._id, itemKind: kind, day, demandExpiresAt: new Date(Date.parse(`${day}T00:00:00Z`) + DEMAND_TTL_DAYS * DAY_MS) } },
      { upsert: true },
    )
    // popularity is public (the /api/v1/library popular order, the site's lists), so a play only adds to it as a copy
    // does in uses.mjs: a signed-in account that is not a guest, once per item (a year), never a browser's visitor id
    // (made up freely) nor the same person playing again the next day
    let popular = false
    if (event === 'play' && typeof who.userId === 'string' && who.userId && who.guest !== true) {
      try {
        await counters.insertOne({ _id: `demand-pop:${doc._id}:${mark(['popularity', doc._id, key])}`, kind: 'demand-mark', demandExpiresAt: new Date(at + POPULARITY_MARK_TTL_MS) })
        popular = true
      } catch (error) {
        if (error?.code !== 11000) throw error
      }
    }
    const total = TOTAL_FIELD[event]
    if (total) await items.updateOne({ _id: doc._id }, { $inc: { [`counts.${total}`]: 1, ...(popular && { popularity: 1 }) } })
    return true
  }

  /** Never throws, never holds up what it rides on. */
  const safely = (input) => count(input).catch(() => false)

  /**
   * Admin › Library review › Demand: each item's views, plays, completes, copies and shares over the last `days` days
   * (today included), its completion rate (completes as a share of plays, in percent, or null with no plays), most
   * played and copied first. → { days, since, rows, totals }
   */
  async function table({ days = DEMAND_TABLE_DAYS } = {}) {
    const span = Number.isInteger(days) && days >= 1 && days <= 90 ? days : DEMAND_TABLE_DAYS
    const since = dayOf(now() - (span - 1) * DAY_MS)
    const daily = await counters.find({ kind: 'demand-day', day: { $gte: since } }).toArray()
    const byItem = new Map()
    for (const row of daily) {
      if (typeof row.itemId !== 'string') continue
      const sum = byItem.get(row.itemId) || { itemId: row.itemId, kind: row.itemKind ?? null, views: 0, plays: 0, completes: 0, copies: 0, shares: 0 }
      sum.views += Number(row.n?.view) || 0
      sum.plays += Number(row.n?.play) || 0
      sum.completes += Number(row.n?.complete) || 0
      sum.copies += Number(row.n?.copy) || 0
      sum.shares += Number(row.n?.share) || 0
      byItem.set(row.itemId, sum)
    }
    const ids = [...byItem.keys()]
    const docs = ids.length ? await items.find({ _id: { $in: ids } }).toArray() : []
    const meta = new Map(docs.map((doc) => [doc._id, doc]))
    const rows = [...byItem.values()].map((sum) => {
      const doc = meta.get(sum.itemId)
      return {
        ...sum,
        kind: demandKind(doc) || sum.kind,
        title: typeof doc?.title === 'string' ? doc.title : 'Removed item',
        slug: typeof doc?.slug === 'string' ? doc.slug : null,
        completionRate: completionRate(sum),
      }
    }).sort((a, b) => (b.plays + b.copies) - (a.plays + a.copies) || b.views - a.views || a.title.localeCompare(b.title))
    const totals = rows.reduce((out, row) => {
      for (const field of ['views', 'plays', 'completes', 'copies', 'shares']) out[field] += row[field]
      return out
    }, { views: 0, plays: 0, completes: 0, copies: 0, shares: 0 })
    return { days: span, since, rows: rows.slice(0, TABLE_LIMIT), totals: { ...totals, completionRate: completionRate(totals) } }
  }

  return { count: safely, countStrict: count, table }
}

/** The TTL index the rows go by, and the table's read. */
export async function ensureDemandIndexes(counters) {
  await counters.createIndex({ demandExpiresAt: 1 }, { expireAfterSeconds: 0 })
  await counters.createIndex({ kind: 1, day: 1 }, { partialFilterExpression: { kind: 'demand-day' } })
}
