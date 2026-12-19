// Public course moderation (slatebox.com/courses, owner 2026-12-03): reports, ratings, what an administrator does from
// the review queue, the automatic indexing rule and the scheduled source check. No Meteor: injected stores, tested over
// in-memory ones (scripts/learn-course-moderation.test.mjs).
//
// report(principal, { itemId, reason, note }, { address })
//   wrong facts, harmful, spam, copyright or other, with a note of up to 500 characters. Guests can report (a visitor
//   in the browser becomes a guest first, as copying a slate does), counted by account and network address with the
//   caps of public-caps.mjs (deps.caps.takeReport). One open report per reporter per course. The course waits in the
//   review queue as 'reported', and is hidden at once when 3 distinct reporters reported it within 7 days, or on one
//   'harmful' report the classifier confirms. A hidden course's page says "This course is being checked."
// rate(principal, { itemId, stars })  1 to 5, a learner who started the course (not its author); a second rating
//   replaces the first.
// feature(principal, { itemId, action })  administrators: index, staff_pick, unindex, hide, restore; and for a course its
//   author asked to list while it is under the quality bar ('catalog_review'): list (into the catalog) or
//   keep_link_only (it stays link only; its author still shares and plays it, badges and all).
// runIndexRule()  the automatic rule (public-course-model.mjs indexRule): every public, not yet indexable course that
//   passes it becomes indexable (indexedBy 'rule').
// recheckSources()  the scheduled job: courses whose sources were last checked recheckDays ago are checked again
//   (source-verify.mjs). A source that is gone keeps the course out of the index and puts it in the queue as 'reported'.
//
// deps: items, events, secrets (library collections), reports (courseReports), ratings (courseRatings), newId, now,
//   isReviewer(userId), caps ({ takeReport }), isEnrolled(principal, item) → boolean, countCompletions(itemId) → number
//   of distinct signed-in learners who completed it, confirmHarmful({ item, text, note }) → boolean (the classifier),
//   verifier (source-verify.mjs), addressHash(address) → a hash or null,
//   addressBefore(address) → what a report kept before it was hashed, config (resolveCourseModeration),
//   notify({ item, type, message }) optional.
import { libraryError } from '../../imports/api/common/library-model.mjs'
import {
  CHECKING_WORDS, DEFAULT_COURSE_MODERATION, FEATURE_ACTIONS, averageRating, indexRule, isPublicCourse, isUnlisted, publicCourseShape, readReport,
  readStars, reportsHide,
} from '../../imports/api/common/learn/public-course-model.mjs'
import { reverifyScript } from './public-publish.mjs'

const fail = libraryError
const DAY = 24 * 3600_000

export function createCourseModeration(deps) {
  const {
    items, events, secrets, reports, ratings, newId, now = Date.now, isReviewer = async () => false, caps = null,
    isEnrolled = async () => false, countCompletions = async () => 0, confirmHarmful = async () => false, verifier = null,
    addressHash = () => null, addressBefore = () => null, config = DEFAULT_COURSE_MODERATION, notify = async () => {},
    // course-publish.mjs createCoursePublisher's setReadable: a hidden course's slates go private (its address no longer
    // opens them), a restored course's are read by address again
    slates = null,
  } = deps
  if (!items || !events || !reports || !ratings || !newId) throw new Error('createCourseModeration needs its stores')
  const at = () => new Date(now())
  const log = (item, type, actor, extra = {}) => events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor, type, ...extra })
  const SYSTEM = { kind: 'system', name: 'Slatebox' }

  async function findCourse(ref) {
    if (typeof ref !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(ref)) return null
    return (await items.findOne({ _id: ref })) || (await items.findOne({ slug: ref.toLowerCase() }))
  }
  async function publicCourse(ref) {
    const item = await findCourse(ref)
    if (!item || item.kind !== 'course' || !['published', 'hidden'].includes(item.status)) throw fail(404, 'not_found', 'There is no such course.')
    return item
  }
  const requireReviewer = async (principal) => {
    if (!(await isReviewer(principal?.userId))) throw fail(403, 'reviewer_required', 'Only an administrator of this server does this.')
  }

  async function hide(item, why, actor = SYSTEM) {
    await items.updateOne({ _id: item._id, status: 'published' }, { $set: { status: 'hidden', reviewStatus: 'reported', 'course.indexable': false, 'course.indexedBy': null, 'course.reports.hiddenAt': at(), updatedAt: at() } })
    if (slates?.setReadable) await slates.setReadable(item._id, false)
    await log(item, 'hidden', actor, { message: why })
    await notify({ item, type: 'hidden', message: `${CHECKING_WORDS} ${why}` }).catch(() => {})
  }

  async function report(principal, input = {}, { address = null } = {}) {
    if (!principal?.userId) throw fail(401, 'unauthorized', 'Open the course first, then report it.')
    const read = readReport(input)
    if (!read.ok) throw fail(400, 'invalid_request', read.message, { field: read.field })
    const item = await publicCourse(input.itemId)
    if (!isPublicCourse(item)) throw fail(409, 'builtin', 'This course is part of Slatebox. Tell us what is wrong through Feedback instead.')
    if (item.authorId === principal.userId) throw fail(409, 'own_course', 'This is your own course. Change it in the course builder instead.')
    const hash = address ? await addressHash(address) : null
    // a report from before addresses were hashed is still the same address's
    const places = [hash, hash && addressBefore(address)].filter(Boolean)
    const mine = [{ itemId: item._id, userId: principal.userId, status: 'open' }, ...(places.length ? [{ itemId: item._id, addressHash: { $in: places }, status: 'open' }] : [])]
    const already = await reports.findOne({ $or: mine })
    if (already) return { itemId: item._id, reported: true, already: true, checking: item.status === 'hidden' }
    if (caps?.takeReport) await caps.takeReport({ userId: principal.userId, address })
    const row = { _id: newId(), itemId: item._id, userId: principal.userId, addressHash: hash, guest: principal.kind === 'guest', reason: read.reason, note: read.note, at: at(), status: 'open' }
    await reports.insertOne(row)
    const open = await reports.find({ itemId: item._id, status: 'open' }).toArray()
    await items.updateOne({ _id: item._id }, { $set: { reviewStatus: 'reported', 'course.reports.open': open.length, 'course.reports.lastAt': at(), updatedAt: at() } })
    await log(item, 'reported', { kind: 'reporter', name: principal.kind === 'guest' ? 'A guest' : 'A learner' }, { message: read.reason })
    let checking = item.status === 'hidden'
    if (!checking) {
      let why = null
      if (reportsHide(open, { now: now(), config })) why = `${config.hideReporters} people reported it within ${config.hideDays} days.`
      else if (read.reason === 'harmful') {
        let harmful = false
        try { harmful = Boolean(await confirmHarmful({ item, note: read.note })) } catch { harmful = false }
        if (harmful) why = 'A report that it is harmful was confirmed.'
      }
      if (why) {
        await hide(item, why)
        checking = true
      }
    }
    return { itemId: item._id, reported: true, already: false, checking }
  }

  async function rate(principal, { itemId, stars } = {}) {
    if (!principal?.userId) throw fail(401, 'unauthorized', 'Start the course to rate it.')
    const value = readStars(stars)
    if (value === null) throw fail(400, 'invalid_request', 'A rating is a whole number from 1 to 5.', { field: 'stars' })
    const item = await publicCourse(itemId)
    if (item.status !== 'published') throw fail(423, 'course_checking', CHECKING_WORDS)
    if (item.authorId && item.authorId === principal.userId) throw fail(409, 'own_course', 'You can\'t rate your own course.')
    if (!(await isEnrolled(principal, item))) throw fail(403, 'not_enrolled', 'Start the course to rate it.')
    const _id = `${item._id}:${principal.userId}`
    const before = await ratings.findOne({ _id })
    if (before) await ratings.updateOne({ _id }, { $set: { stars: value, at: at() } })
    else await ratings.insertOne({ _id, itemId: item._id, userId: principal.userId, stars: value, at: at() })
    const inc = before ? { 'course.stats.ratingSum': value - before.stars } : { 'course.stats.ratingSum': value, 'course.stats.ratingCount': 1 }
    await items.updateOne({ _id: item._id }, { $inc: inc })
    const next = await items.findOne({ _id: item._id })
    return { itemId: item._id, stars: value, average: averageRating(next.course?.stats), count: next.course?.stats?.ratingCount || 0 }
  }

  async function feature(principal, { itemId, action, message } = {}) {
    await requireReviewer(principal)
    if (!FEATURE_ACTIONS.includes(action)) throw fail(400, 'invalid_request', `action is one of ${FEATURE_ACTIONS.join(', ')}.`, { field: 'action' })
    const item = await publicCourse(itemId)
    if (!isPublicCourse(item)) throw fail(409, 'builtin', 'This course is part of Slatebox; it is listed and indexed as it is.')
    const actor = { kind: 'reviewer', userId: principal.userId }
    const note = typeof message === 'string' && message.trim() ? message.trim().slice(0, 300) : null
    if ((action === 'list' || action === 'keep_link_only') && item.course?.catalog?.state !== 'in_review')
      throw fail(409, 'not_in_review', 'Its author has not asked for the catalog, or it was already decided.')
    if (action === 'list' && item.status !== 'published') throw fail(409, 'course_checking', 'Restore it first: it is hidden while it is being checked.')
    if ((action === 'index' || action === 'staff_pick') && (isUnlisted(item) || item.status !== 'published'))
      throw fail(409, isUnlisted(item) ? 'unlisted' : 'course_checking', isUnlisted(item) ? 'Its author made it link only, so it is never indexed.' : 'Restore it first: it is hidden while it is being checked.')
    const set = { updatedAt: at() }
    if (action === 'index') Object.assign(set, { 'course.indexable': true, 'course.indexedBy': 'admin', reviewStatus: 'approved' })
    if (action === 'staff_pick') Object.assign(set, { 'course.indexable': true, 'course.indexedBy': 'admin', 'course.staffPick': true, reviewStatus: 'approved' })
    if (action === 'unindex') Object.assign(set, { 'course.indexable': false, 'course.indexedBy': null, 'course.staffPick': false })
    // a catalog request: listed (public, in the catalog; indexing still follows the rule or an administrator), or kept
    // link only with the reviewer's note for its author
    if (action === 'list') Object.assign(set, { 'course.visibility': 'public', 'course.catalog.state': 'listed', 'course.catalog.decidedAt': at(), 'course.catalog.decidedBy': principal.userId, reviewStatus: 'approved' })
    if (action === 'keep_link_only') Object.assign(set, { 'course.catalog.state': 'link_only', 'course.catalog.decidedAt': at(), 'course.catalog.decidedBy': principal.userId, ...(note && { 'course.catalog.reply': note }), reviewStatus: 'approved' })
    if (action === 'hide') {
      if (item.status === 'hidden') return shape(item)
      await hide(item, note || 'An administrator is checking it.', actor)
      return shape(await items.findOne({ _id: item._id }))
    }
    if (action === 'restore') {
      // the open reports are answered: the course is back as it was, looked at
      for (const row of await reports.find({ itemId: item._id, status: 'open' }).toArray())
        await reports.updateOne({ _id: row._id, status: 'open' }, { $set: { status: 'resolved', resolvedAt: at(), resolvedBy: principal.userId } })
      Object.assign(set, { status: 'published', reviewStatus: 'approved', 'course.reports.open': 0, 'course.reports.hiddenAt': null, 'course.sourcesFailed': [] })
    }
    await items.updateOne({ _id: item._id }, { $set: set })
    if (action === 'restore' && item.status === 'hidden' && slates?.setReadable) await slates.setReadable(item._id, true)
    await log(item, `course_${action}`, actor, note ? { message: note } : {})
    if (action === 'list' || action === 'keep_link_only') {
      const words = action === 'list' ? 'Your course is now in the public catalog.' : `Your course stays link only for now${note ? `: ${note}` : '.'} Anyone with the link can still play it, and your team can earn its badge.`
      await notify({ item, type: `catalog_${action}`, message: words }).catch(() => {})
    }
    return shape(await items.findOne({ _id: item._id }))
  }
  const shape = (item) => ({ itemId: item._id, slug: item.slug, status: item.status, reviewStatus: item.reviewStatus ?? null, course: publicCourseShape(item) })

  /** The automatic indexing rule over every public course not yet indexable. → { checked, indexed: [itemId] } */
  async function runIndexRule() {
    const rows = await items.find({ kind: 'course', origin: 'user', status: 'published', 'course.indexable': { $ne: true } }, { limit: 1000 }).toArray()
    const indexed = []
    for (const item of rows) {
      if (isUnlisted(item)) continue
      const verdict = indexRule({ item, completions: await countCompletions(item._id), now: now() }, config)
      if (!verdict.pass) continue
      const done = await items.updateOne({ _id: item._id, status: 'published', 'course.indexable': { $ne: true } }, { $set: { 'course.indexable': true, 'course.indexedBy': 'rule', updatedAt: at() } })
      if (done.matchedCount === 0 && done.modifiedCount === 0) continue
      await log(item, 'course_indexed', SYSTEM, { message: 'Learners finished and rated it well; its sources still check out.' })
      indexed.push(item._id)
    }
    return { checked: rows.length, indexed }
  }

  /**
   * The scheduled source check: up to recheckBatch public courses whose sources were last checked recheckDays ago (or
   * never), oldest first. Each is claimed first, so two servers never check the same course at once.
   * → { checked: [itemId], failed: [itemId] }
   */
  async function recheckSources() {
    if (!secrets || !verifier) return { checked: [], failed: [] }
    const before = new Date(now() - config.recheckDays * DAY)
    const rows = await items.find({ kind: 'course', origin: 'user', status: { $in: ['published', 'hidden'] }, $or: [{ 'course.sourcesCheckedAt': { $lt: before } }, { 'course.sourcesCheckedAt': null }] }, { sort: { 'course.sourcesCheckedAt': 1 }, limit: config.recheckBatch }).toArray()
    const checked = [], failed = []
    for (const item of rows) {
      // claim: the next run (or another server) skips it while this one works
      const claim = await items.updateOne({ _id: item._id, 'course.sourcesCheckedAt': item.course?.sourcesCheckedAt ?? null }, { $set: { 'course.sourcesCheckedAt': at() } })
      if (claim.matchedCount === 0 && claim.modifiedCount === 0) continue
      const kept = await secrets.findOne({ _id: `${item._id}:${item.publishedVersion}` })
      const sources = Array.isArray(kept?.sources) ? kept.sources : []
      const script = { steps: sourcesAsSteps(sources) }
      const result = await reverifyScript(script, { verifier, now: now(), hours: 0 })
      checked.push(item._id)
      if (result.failed.length) {
        failed.push(item._id)
        await items.updateOne({ _id: item._id }, { $set: { 'course.sourcesFailed': result.failed.slice(0, 20), 'course.indexable': false, 'course.indexedBy': null, reviewStatus: 'reported', updatedAt: at() } })
        await log(item, 'sources_failed', SYSTEM, { message: `Sources no longer confirmed: ${result.failed.slice(0, 5).map((f) => f.url).join(', ')}` })
        await notify({ item, type: 'sources_failed', message: 'Some sources of your course could not be confirmed. Open the course builder to swap them.' }).catch(() => {})
      } else if (item.course?.sourcesFailed?.length) {
        await items.updateOne({ _id: item._id }, { $set: { 'course.sourcesFailed': [] } })
      }
    }
    return { checked, failed }
  }

  return { report, rate, feature, runIndexRule, recheckSources }
}

// The kept source list as script steps reverifyScript reads (one step per source, its fields as published).
function sourcesAsSteps(sources) {
  return sources.map(({ kind, stepId, ...value }, i) => {
    const id = `${stepId || 's'}-${i}`
    if (kind === 'quote') return { id, kind: 'exhibit', artifacts: [], quote: value }
    if (kind === 'video') return { id, kind: 'video', media: value }
    return { id, kind: 'artifact', artifact: value }
  })
}
