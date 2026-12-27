// The public course catalog on this server (Slatebox Learn, public courses): the courses.* reads every surface calls
// (server/actions/courses-read.mjs: the app's /courses page over DDP, /api/v1/courses/* for the site's proxy, exec, the
// MCP tools and the CLI), and the course a share picture (course-og.mjs) is drawn from. No Meteor here: the stores are
// MongoDB driver collections, given by server/learn/public-catalog-meteor.js.
//
// Reads only. What a visitor sees is built from published course items and their published versions, never a draft,
// an answer (they sit in the course pack's secrets) or a learner's record. A signed-in person or a guest also gets their
// own Continue learning and Badges earned, from their own enrollments and certificates.
//
// The rules (who is in the catalog, on which shelf, trending, recall days, JSON-LD) are the pure
// imports/api/common/learn/public-catalog.mjs. Versions are immutable, so what a card needs of one is kept per version
// (slimContent); the public card list is worked out at most once a minute.
import { COURSE_TOPICS, isCourseTopic } from '../../imports/api/common/learn/course-topics.mjs'
import {
  CATALOG_LIMITS, badgeEntry, buildShelves, continueLearning, courseCanonical, courseCard, courseFacts, courseJsonLd, filterCatalog,
  inCatalog, isBeingChecked, isIndexable, isOpenCourse, llmsLine, slimContent, trendingScore,
} from '../../imports/api/common/learn/public-catalog.mjs'
import { LearnError } from './keys.mjs'

export const CATALOG_PAGE = Object.freeze({ list: 24, listMax: 48, export: 200 })
const RESERVED = new Set(['shelves', 'export', 'new', 'mine'])
const SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/
const fail = (status, code, message, details) => new LearnError(status, code, message, details)
const DAY = 86_400_000

/** The share of a script's steps a learner has opened (an enrollment's seen list also holds tour stops: not counted). */
export function stepsSeenPercent(script, seen) {
  const ids = new Set((script?.steps || []).map((s) => s.id).filter(Boolean))
  if (!ids.size || !Array.isArray(seen)) return 0
  return (new Set(seen.filter((id) => ids.has(id))).size / ids.size) * 100
}

/** The learner key of a caller (as enrollments keep it), or null for a visitor. */
const learnerKey = (principal) => (!principal?.userId ? null : principal.kind === 'guest' ? 'guest:' + principal.userId : 'user:' + principal.userId)

const readCursor = (cursor) => {
  if (cursor === undefined || cursor === null || cursor === '') return 0
  if (!/^\d{1,6}$/.test(String(cursor))) throw fail(400, 'invalid_request', 'That page cursor is not one this list gave.', { field: 'cursor' })
  return Number(cursor)
}

/**
 * items, versions        the library's collections (libraryItems, libraryVersions)
 * enrollments            learnEnrollments (one per learner per library course)
 * progress               learnProgress (completedAt, kept under 'lib:<itemId>')
 * certificates           learnCertificates (a learner's badges)
 * ratings                courseRatings ({ itemId, stars, at }), when this server keeps them
 * scenes                 the illustration kit's SCENES (to check a course's scene id)
 * recalls(principal)     the learner's quick recalls due now, from the recall store (courses.recall: { recalls: [{ itemId,
 *                        due: { day, dueAt } | null, nextAt }] }). The recall store is the one source of a recall's
 *                        day; without it Continue learning offers no recall (there would be nowhere to take it).
 * places(principal)     the learner's own courses as the course slate's player keeps them (learn.mine:
 *                        { courses: [{ itemId, percent, complete, at, atStep, place }] }): how far they are and the stop
 *                        they left, so Continue learning and "Continue where you left off" never disagree. Without it
 *                        the enrollment's own stop and the script steps seen are read.
 * appOrigin(), siteOrigin()  the app's address, and the marketing site's (null on a self-hosted server)
 * linkedInOrganizationId()   Slatebox's LinkedIn page for a library course's Add to LinkedIn (learn/meteor.js; null: none)
 */
export function createPublicCatalog({
  items, versions, enrollments = null, progress = null, certificates = null, ratings = null, scenes = null, recalls = null, places = null,
  appOrigin = () => '', siteOrigin = () => null, now = () => Date.now(), cacheMs = 60_000, limits = CATALOG_LIMITS,
  linkedInOrganizationId = () => null,
}) {
  if (!items || !versions) throw new Error('createPublicCatalog needs the library items and versions')
  const slims = new Map() // `${itemId}:${n}` → slimContent of that version (immutable)
  let snapshot = null // { until, rows: [{ item, slim, card }] }
  let working = null // the snapshot being worked out (callers in that moment share it)

  async function slimOf(item) {
    const key = `${item._id}:${item.publishedVersion}`
    if (slims.has(key)) return slims.get(key)
    const version = await versions.findOne({ itemId: item._id, n: item.publishedVersion })
    // what a card counts: the version's compiled tour stops (a course IS a slate) beside its script
    const slim = version ? slimContent(version.content, version.compiled) : null
    if (slim) {
      slims.set(key, slim)
      if (slims.size > 2000) slims.delete(slims.keys().next().value)
    }
    return slim
  }

  // The last trendingWindowDays of enrollments, completions and ratings, per course. Completions and ratings weigh more
  // than a start, so only a signed-in person's count (a guest is made automatically: a guest farm must not lift a course).
  // Guest starts count too (most learners start as guests), but only the newest trendingGuestStarts per course: a script
  // making guests (60 an address) and opening one course with each never outweighs a few real people.
  async function recentEvents() {
    const since = new Date(now() - limits.trendingWindowDays * DAY)
    const out = new Map()
    const of = (itemId) => {
      if (!out.has(itemId)) out.set(itemId, { enrollments: [], completions: [], ratings: [] })
      return out.get(itemId)
    }
    if (enrollments) {
      const guestStarts = new Map() // itemId -> [startedAt] of guests' enrollments
      for (const e of await enrollments.find({ startedAt: { $gte: since } }).toArray()) {
        if (!e.itemId) continue
        const guest = !e.userId && (e.guestId || String(e.learner || '').startsWith('guest:'))
        if (!guest) { of(e.itemId).enrollments.push(e.startedAt); continue }
        if (!guestStarts.has(e.itemId)) guestStarts.set(e.itemId, [])
        guestStarts.get(e.itemId).push(e.startedAt)
      }
      const cap = Math.max(0, Number(limits.trendingGuestStarts) || 0)
      for (const [itemId, list] of guestStarts) {
        const newest = list.sort((a, b) => new Date(b) - new Date(a)).slice(0, cap)
        if (newest.length) of(itemId).enrollments.push(...newest)
      }
    }
    if (progress) {
      for (const p of await progress.find({ completedAt: { $gte: since } }).toArray()) {
        const match = /^lib:(.+)$/.exec(String(p.projectId || ''))
        if (match && !(p.guestId && !p.userId)) of(match[1]).completions.push(p.completedAt)
      }
    }
    if (ratings) for (const r of await ratings.find({ at: { $gte: since } }).toArray()) if (r.itemId && !(r.guestId && !r.userId)) of(r.itemId).ratings.push({ stars: r.stars, at: r.at })
    return out
  }

  /** Every open course (published, not hidden) as { item, slim, card }, worked out at most once per cacheMs. */
  async function rows() {
    if (snapshot && snapshot.until > now()) return snapshot.rows
    if (!working) working = buildRows().finally(() => { working = null })
    return working
  }
  async function buildRows() {
    const at = now()
    const found = await items.find({ kind: 'course', status: 'published' }).toArray()
    const events = await recentEvents()
    const out = []
    for (const item of found) {
      if (!isOpenCourse(item)) continue
      const slim = await slimOf(item)
      if (!slim) continue
      const trending = trendingScore(events.get(item._id), { now: at, limits })
      out.push({ item, slim, card: courseCard(item, { content: slim }, { appOrigin: appOrigin(), scenes, trending, now: at }) })
    }
    snapshot = { until: at + cacheMs, rows: out }
    return out
  }
  const listed = async () => (await rows()).filter((row) => inCatalog(row.item)).map((row) => row.card)

  const topicsOf = (cards) => COURSE_TOPICS.map((t) => ({ slug: t.slug, title: t.title, count: cards.filter((c) => c.topic === t.slug).length }))

  async function rowFor(ref) {
    const key = String(ref ?? '').trim()
    if (!key) throw fail(400, 'invalid_request', 'Name a course by its slug.', { field: 'slug' })
    const find = (all) => all.find((row) => row.item.slug === key || row.item._id === key) || null
    const found = find(await rows())
    if (found) return found
    // published in the last minute (its author shares the link at once): work the snapshot out again, only when the
    // course is really open, so an unknown address never costs more than this one read
    const item = await items.findOne({ $or: [{ slug: key }, { _id: key }], kind: 'course' })
    if (!item || !isOpenCourse(item)) return null
    snapshot = null
    return find(await rows())
  }

  // The snapshot is up to a minute old: a course hidden after reports, unpublished or taken off the index in that minute
  // must not be served from it. A course's own page and picture read its item again (one small read) and use that.
  const FRESH = { status: 1, kind: 1, publishedVersion: 1, slug: 1, title: 1, course: 1, origin: 1 }
  async function freshRow(row) {
    const current = await items.findOne({ _id: row.item._id }, { projection: FRESH })
    if (!current || !isOpenCourse(current)) return { row: null, item: current }
    if (current.publishedVersion !== row.item.publishedVersion) {
      // published again since: work the snapshot out now (once per new version) rather than serve the old one
      snapshot = null
      return { row: (await rows()).find((r) => r.item._id === current._id) || null, item: current }
    }
    return { row: { ...row, item: { ...row.item, ...current } }, item: current }
  }

  // The recall store's answer for one learner, as Continue learning reads it: itemId → { round, dueAt, due } or null.
  async function recallsOf(principal) {
    if (typeof recalls !== 'function') return null
    let out
    try { out = await recalls(principal) } catch { return null }
    const map = new Map()
    for (const r of out?.recalls || []) {
      if (!r?.itemId) continue
      if (r.due?.dueAt) map.set(r.itemId, { round: r.due.day === 10 ? 2 : 1, dueAt: new Date(r.due.dueAt).toISOString(), due: true })
      else if (r.nextAt) map.set(r.itemId, { round: null, dueAt: new Date(r.nextAt).toISOString(), due: false })
    }
    return map
  }

  // The learner's courses as the player keeps them (learn.mine): itemId → { percent, at, atStep, place }, or null.
  async function placesOf(principal) {
    if (typeof places !== 'function') return null
    let out
    try { out = await places(principal) } catch { return null }
    const map = new Map()
    for (const c of out?.courses || []) if (c?.itemId) map.set(c.itemId, { percent: Number(c.percent), at: c.at ?? null, atStep: c.atStep ?? null, place: c.place || null })
    return map
  }

  // A learner's own: Continue learning (their enrollments in open courses) and Badges earned (their certificates).
  async function mineFor(principal) {
    const key = learnerKey(principal)
    if (!key) return null
    const byId = new Map((await rows()).map((row) => [row.item._id, row]))
    const recallMap = await recallsOf(principal)
    const placeMap = await placesOf(principal)
    const entries = []
    if (enrollments) {
      for (const e of await enrollments.find({ learner: key }).toArray()) {
        const row = byId.get(e.itemId)
        if (!row) continue
        const done = progress ? await progress.findOne({ _id: `lib:${e.itemId}:${principal.userId}` }) : null
        const kept = placeMap?.get(e.itemId) || null
        entries.push({
          card: row.card, script: row.slim.script, startedAt: e.startedAt, updatedAt: e.updatedAt, completedAt: done?.completedAt ?? null,
          // the player's own count when there is one; else the script steps seen (the enrollment also keeps the tour
          // stops it passed, which are not steps)
          percent: kept && Number.isFinite(kept.percent) ? kept.percent : stepsSeenPercent(row.slim.script, e.seen),
          at: kept ? kept.at : e.at, atStep: kept ? kept.atStep : e.atStep, place: kept?.place || null,
          // the recall store decides; with none, no recall is offered
          recall: recallMap ? (recallMap.get(e.itemId) ?? null) : null,
        })
      }
    }
    let badges = []
    if (certificates && principal.kind !== 'guest') {
      const held = await certificates.find({ 'learner.userId': principal.userId }).toArray()
      badges = held.filter((c) => !c.revokedAt && !c.movedAway).sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt))
        .map((c) => badgeEntry(c, { appOrigin: appOrigin(), linkedInOrganizationId: linkedInOrganizationId() })).filter(Boolean).slice(0, limits.badgesSize)
    }
    return { continue: continueLearning(entries, { now: now(), limits }), badges }
  }

  return {
    /** courses.catalog: the listed courses, by topic, shelf or words, 24 a page (at most 48). */
    async catalog(_principal, input = {}) {
      if (input.topic && !isCourseTopic(input.topic)) throw fail(400, 'invalid_request', `The topic is one of: ${COURSE_TOPICS.map((t) => t.slug).join(', ')}.`, { field: 'topic' })
      const cards = await listed()
      const list = filterCatalog(cards, { topic: input.topic || null, shelf: input.shelf || null, q: typeof input.q === 'string' ? input.q.slice(0, 100) : '', limits })
      const skip = readCursor(input.cursor)
      const limit = Math.min(Math.max(Number(input.limit) || CATALOG_PAGE.list, 1), CATALOG_PAGE.listMax)
      const page = list.slice(skip, skip + limit)
      return { courses: page, total: list.length, ...(skip + limit < list.length && { next: String(skip + limit) }), topics: topicsOf(cards) }
    },

    /** courses.shelves: the public shelves, the topics, and for a signed-in person or a guest their own two shelves. */
    async shelves(principal) {
      const cards = await listed()
      const mine = await mineFor(principal)
      return { shelves: buildShelves(cards, { limits }), topics: topicsOf(cards), total: cards.length, ...(mine && { continue: mine.continue, badges: mine.badges }) }
    },

    /**
     * courses.page: one course anyone with its link may open (an unlisted one too), with what its page and the site's
     * page need: the card, the sections and sources, whether search engines may list it, its canonical address and,
     * when it may be listed, the Course JSON-LD. A course hidden while reports are checked answers beingChecked only.
     */
    async page(_principal, input = {}) {
      const key = String(input.slug ?? '').trim()
      if (!SLUG.test(key) && !/^[A-Za-z0-9_-]{1,64}$/.test(key)) throw fail(400, 'invalid_request', 'Name a course by its slug.', { field: 'slug' })
      const cached = await rowFor(key)
      const fresh = cached ? await freshRow(cached) : { row: null, item: null }
      const row = fresh.row
      if (!row) {
        const hidden = fresh.item || await items.findOne({ $or: [{ slug: key }, { _id: key }], kind: 'course' })
        // being checked: the page says so and nothing else about it (its title may be what was reported)
        if (hidden && isBeingChecked(hidden)) {
          return { course: { slug: hidden.slug || hidden._id }, beingChecked: true, message: 'This course is being checked.', indexable: false }
        }
        throw fail(404, 'not_found', 'There is no public course at that address.')
      }
      const site = siteOrigin()
      const facts = courseFacts(row.slim.script)
      const indexable = isIndexable(row.item)
      return {
        course: { ...row.card, indexable, unlisted: row.item.course?.visibility === 'unlisted' },
        teaches: facts.teaches,
        sources: facts.citations,
        indexable,
        beingChecked: false,
        // the site builds pages only for indexable courses (courses.export), so any other course is canonical on the app
        canonical: courseCanonical(row.card.slug, { appOrigin: appOrigin(), siteOrigin: indexable ? site : null }),
        ...(indexable && { jsonLd: courseJsonLd(row.card, facts, { appOrigin: appOrigin(), siteOrigin: site }) }),
      }
    },

    /**
     * courses.export: what the site's sitemap, slatebox.com/llms/courses.txt and topic pages are built from: indexable courses only,
     * 200 a page, oldest first, each with its canonical address and its llms line.
     */
    async exportPage(_principal, input = {}) {
      const site = siteOrigin()
      const all = (await rows()).filter((row) => isIndexable(row.item))
        .sort((a, b) => (new Date(a.card.publishedAt || 0) - new Date(b.card.publishedAt || 0)) || String(a.card.slug).localeCompare(b.card.slug))
      const skip = readCursor(input.cursor)
      const page = all.slice(skip, skip + CATALOG_PAGE.export).map(({ item, card }) => {
        const entry = {
          slug: card.slug, title: card.title, summary: card.summary, minutes: card.minutes, topic: card.topic, topicTitle: card.topicTitle,
          tags: card.tags, author: card.author, origin: card.origin, staffPick: card.staffPick, badge: card.badge,
          url: courseCanonical(card.slug, { appOrigin: appOrigin(), siteOrigin: site }), appUrl: card.url, quickRunUrl: card.quickRunUrl ?? null, ogImage: card.ogImage,
          publishedAt: card.publishedAt, updatedAt: item.updatedAt ? new Date(item.updatedAt).toISOString() : card.publishedAt,
        }
        return { ...entry, llms: llmsLine(entry) }
      })
      return { courses: page, total: all.length, ...(skip + CATALOG_PAGE.export < all.length && { next: String(skip + CATALOG_PAGE.export) }) }
    },

    /** The open course a share picture is drawn for: { card, item } or null (hidden, unpublished or unknown). */
    async forPicture(slug) {
      if (!SLUG.test(String(slug || '')) || RESERVED.has(slug)) return null
      const cached = await rowFor(slug)
      const row = cached && (await freshRow(cached)).row
      return row ? { card: row.card, item: row.item, versionKey: `${row.item._id}:${row.item.publishedVersion}:${row.item.updatedAt ? new Date(row.item.updatedAt).getTime() : 0}` } : null
    },

    /** Forget the snapshot (a course was published, hidden or changed on this server). */
    refresh() { snapshot = null },
  }
}
