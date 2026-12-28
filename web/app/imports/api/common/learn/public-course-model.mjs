// Public courses (slatebox.com/courses, owner 2026-12-03): what a published user course is, who sees it, when it
// becomes indexable and when reports hide it. Pure: no Meteor, no database. Shared by the publish path
// (server/learn/public-publish.mjs), moderation (server/learn/course-moderation.mjs), the actions and the pages.
//
// A user course (LibraryItem kind 'course', origin 'user') carries `course`:
//   { topic, tags[], minutes, audience, sensitive[], visibility: 'public'|'unlisted', indexable, indexedBy: null|'admin'|'rule',
//     staffPick, gate: { passedAt, estimateMinutes }, signature (MinHash), sourcesCheckedAt, sourcesFailed[],
//     stats: { ratingSum, ratingCount }, reports: { open, hiddenAt } }
// status 'published' (anyone can find and play it) or 'hidden' (reports hid it: the page says "This course is being
// checked."); reviewStatus 'auto_published' (published by its author through the gate, not yet looked at), 'reported'
// (reports or a failed source check wait for an administrator), 'catalog_review' (its author asked to list it in the
// catalog while it is under the quality bar: it is link only until a reviewer lists it) or 'approved' (an
// administrator looked). course.catalog: { state: 'in_review'|'listed'|'link_only', requestedAt, notes[], rubric }
// (owner 2026-12-05: the quality bar governs only the catalog listing; below-bar work goes to review, never refused).
import { COURSE_TOPIC_SLUGS, cleanTags, isCourseTopic } from './course-topics.mjs'
import { keptText, keptWithin } from '../kept-text.mjs'

export const COURSE_VISIBILITY = Object.freeze(['public', 'unlisted'])
export const REPORT_REASONS = Object.freeze(['wrong_facts', 'harmful', 'spam', 'copyright', 'other'])
export const REPORT_REASON_WORDS = Object.freeze({ wrong_facts: 'Wrong facts', harmful: 'Harmful', spam: 'Spam', copyright: 'Copyright', other: 'Something else' })
export const REPORT_NOTE_MAX = 500
export const AUTHOR_NAME_MAX = 60
export const COURSE_REVIEW_STATUSES = Object.freeze(['auto_published', 'reported', 'catalog_review', 'approved'])
/**
 * What an administrator can do to a public course from the review queue. list: a course its author asked to list while
 * it is under the quality bar goes into the catalog; keep_link_only: it stays link only (its author still shares and
 * plays it, badges and all).
 */
export const FEATURE_ACTIONS = Object.freeze(['index', 'staff_pick', 'unindex', 'hide', 'restore', 'list', 'keep_link_only'])
/** Where a course stands with the public catalog. */
export const CATALOG_STATES = Object.freeze(['listed', 'in_review', 'link_only'])
/** What the author is told about the catalog, in plain words (never refused: below the bar it waits for a reviewer). */
export const CATALOG_WORDS = Object.freeze({
  listed: 'It is in the public course catalog.',
  in_review: 'It is in review for the public catalog. Until then anyone with the link can play it, and your team can earn its badge.',
  link_only: 'Anyone with the link can play it, and your team can earn its badge. It is not in the public catalog.',
})
export const CHECKING_WORDS = 'This course is being checked.'
/** The largest version a public course publishes (the library's 250 KB cap minus headroom). */
export const COURSE_VERSION_BYTES = 240 * 1024

/**
 * Moderation and indexing, all config (settings.learn.courseModeration overrides any of them):
 *   hideReporters/hideDays    hidden when this many distinct reporters reported it within this many days
 *   indexCompletions          distinct signed-in completions before the automatic rule indexes it
 *   indexRating               average rating at least this (and at least one rating)
 *   indexAgeHours             published at least this long ago
 *   sourcesFreshDays          its sources were checked again within this many days
 *   recheckDays               the scheduled job checks a course's sources again once they are this old
 *   recheckBatch              courses the job checks a run
 */
export const DEFAULT_COURSE_MODERATION = Object.freeze({
  hideReporters: 3, hideDays: 7,
  indexCompletions: 10, indexRating: 4.0, indexAgeHours: 72, sourcesFreshDays: 7,
  recheckDays: 6, recheckBatch: 20,
})

/** The moderation settings in force: the defaults with the deploy's overrides. Throws on a value that is not a positive number. */
export function resolveCourseModeration(deploy = {}) {
  const out = { ...DEFAULT_COURSE_MODERATION }
  for (const [key, value] of Object.entries(deploy || {})) {
    if (!(key in DEFAULT_COURSE_MODERATION)) throw new Error(`settings learn.courseModeration.${key} is not a setting`)
    if (!Number.isFinite(value) || value <= 0) throw new Error(`settings learn.courseModeration.${key} must be a positive number`)
    out[key] = value
  }
  return Object.freeze(out)
}

const HOUR = 3600_000
const DAY = 24 * HOUR
const ms = (value) => (value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : Number(value))

/** A user course: one an author published through the course builder (never Slatebox's own). */
export const isPublicCourse = (item) => Boolean(item && item.kind === 'course' && item.origin === 'user')
export const isUnlisted = (item) => item?.course?.visibility === 'unlisted'
/** Whether the catalog lists it: published, public (not unlisted). */
export const inCatalog = (item) => isPublicCourse(item) && item.status === 'published' && !isUnlisted(item)
/** Whether search engines and agents may index it: in the catalog, marked indexable and no open report. */
export const isIndexable = (item) => inCatalog(item) && item.course?.indexable === true && !(item.course?.reports?.open > 0)

/** The average rating, one decimal, or null with no ratings. */
export function averageRating(stats = {}) {
  const count = stats?.ratingCount || 0
  return count > 0 ? Math.round(((stats.ratingSum || 0) / count) * 10) / 10 : null
}

/**
 * The automatic indexing rule, every check at once. state: { item, completions, now }.
 * → { pass, checks: [{ id, pass, detail }] }
 */
export function indexRule({ item, completions = 0, now = Date.now() }, config = DEFAULT_COURSE_MODERATION) {
  const course = item?.course || {}
  const at = ms(now)
  const avg = averageRating(course.stats)
  const published = ms(item?.firstPublishedAt ?? item?.publishedAt)
  const checked = ms(course.sourcesCheckedAt)
  const checks = [
    { id: 'listed', pass: inCatalog(item), detail: isUnlisted(item) ? 'Unlisted courses are never indexed.' : item?.status !== 'published' ? 'Not published.' : '' },
    { id: 'completions', pass: completions >= config.indexCompletions, detail: `${completions} of ${config.indexCompletions} signed-in completions.` },
    { id: 'rating', pass: avg !== null && avg >= config.indexRating, detail: avg === null ? 'No ratings yet.' : `Average ${avg}.` },
    { id: 'reports', pass: !(course.reports?.open > 0), detail: course.reports?.open > 0 ? `${course.reports.open} open reports.` : '' },
    { id: 'age', pass: Number.isFinite(published) && at - published >= config.indexAgeHours * HOUR, detail: `Published at least ${config.indexAgeHours} hours ago.` },
    { id: 'sources', pass: Number.isFinite(checked) && at - checked <= config.sourcesFreshDays * DAY && !(course.sourcesFailed?.length), detail: `Sources checked in the last ${config.sourcesFreshDays} days, all still there.` },
  ]
  return { pass: checks.every((check) => check.pass), checks }
}

/**
 * Distinct reporters among reports: two reports are one reporter when they share an account or a network address
 * (three guest accounts from one address are one reporter; one account from three addresses is one too).
 * reports: [{ userId?, addressHash?, groups? }]; groups: more keys whose holders are one reporter (a slate's reports:
 * a team, a company, a wider network: slate-reports/model.mjs independentReporters).
 */
export function distinctReporters(reports = []) {
  const parent = new Map()
  const find = (key) => {
    while (parent.get(key) !== key) key = parent.get(key)
    return key
  }
  const join = (a, b) => parent.set(find(a), find(b))
  for (const report of reports) {
    const keys = [report.userId && `u:${report.userId}`, report.addressHash && `a:${report.addressHash}`, ...(report.groups || []).map((group) => `g:${group}`)].filter(Boolean)
    for (const key of keys) if (!parent.has(key)) parent.set(key, key)
    for (const key of keys.slice(1)) join(keys[0], key)
  }
  return new Set([...parent.keys()].map(find)).size
}

/** Whether reports hide a course now: enough distinct reporters within the window. */
export function reportsHide(reports = [], { now = Date.now(), config = DEFAULT_COURSE_MODERATION } = {}) {
  const since = ms(now) - config.hideDays * DAY
  return distinctReporters(reports.filter((report) => ms(report.at) >= since)) >= config.hideReporters
}

const oneLine = (text) => text.replace(/[\u0000-\u001f\u007f​-‏⁠﻿]/g, ' ').replace(/\s+/g, ' ').trim()
const plainText = (value, max) => keptWithin(oneLine(keptText(value)), oneLine(String(value ?? '').normalize('NFKC')), max)

/** A report as sent: { reason, note } → { ok, reason, note } | { ok: false, field, message }. */
export function readReport(input = {}) {
  if (!REPORT_REASONS.includes(input.reason)) return { ok: false, field: 'reason', message: `Pick a reason: ${REPORT_REASONS.map((r) => REPORT_REASON_WORDS[r].toLowerCase()).join(', ')}.` }
  const raw = typeof input.note === 'string' ? input.note : ''
  if (raw.length > REPORT_NOTE_MAX) return { ok: false, field: 'note', message: `A note is ${REPORT_NOTE_MAX} characters or fewer.` }
  return { ok: true, reason: input.reason, note: plainText(raw, REPORT_NOTE_MAX) }
}

/** A rating: a whole number from 1 to 5, or null. */
export const readStars = (value) => (Number.isInteger(value) && value >= 1 && value <= 5 ? value : null)

/**
 * What the author picks at publish: their name (a guest must give one; no email is asked), the topic (the agent's pick
 * by default) and up to 5 tags. → { ok, authorName, topic, tags, visibility } | { ok: false, field, message }
 */
export function readPublishChoices(input = {}, { guest = false, accountName = '', suggested = {} } = {}) {
  const name = plainText(input.authorName ?? '', AUTHOR_NAME_MAX + 1)
  if (name.length > AUTHOR_NAME_MAX) return { ok: false, field: 'authorName', message: `Your name is ${AUTHOR_NAME_MAX} characters or fewer.` }
  const authorName = name || (guest ? '' : plainText(accountName, AUTHOR_NAME_MAX))
  if (!authorName) return { ok: false, field: 'authorName', message: 'Add the name people see as the author. No email needed.' }
  const topic = input.topic ?? suggested.topic ?? null
  if (!isCourseTopic(topic)) return { ok: false, field: 'topic', message: `Pick a topic: ${COURSE_TOPIC_SLUGS.join(', ')}.` }
  const tags = cleanTags(input.tags ?? suggested.tags ?? [], { topic })
  const visibility = input.visibility ?? 'public'
  if (!COURSE_VISIBILITY.includes(visibility)) return { ok: false, field: 'visibility', message: 'Visibility is public or unlisted.' }
  return { ok: true, authorName, topic, tags, visibility }
}

/** What anyone may read of a public course's own fields (no reports' details, no signature, no source list). */
export function publicCourseShape(item) {
  if (!isPublicCourse(item)) return null
  const course = item.course || {}
  return {
    topic: course.topic ?? null, tags: course.tags || [], minutes: course.minutes ?? null,
    visibility: course.visibility || 'public', indexable: isIndexable(item), staffPick: Boolean(course.staffPick),
    rating: { average: averageRating(course.stats), count: course.stats?.ratingCount || 0 },
    checking: item.status === 'hidden',
    // where it stands with the public catalog (the reviewer's notes stay with the author and the queue)
    catalog: CATALOG_STATES.includes(course.catalog?.state) ? course.catalog.state : (course.visibility || 'public') === 'unlisted' ? 'link_only' : 'listed',
    // a course made from its author's own posts, notes or slates: what it is based on, for the page and the badge
    ...(Array.isArray(course.basedOn) && course.basedOn.length && { basedOn: course.basedOn.slice(0, 5).map((b) => ({ title: String(b?.title || ''), url: String(b?.url || ''), ...(b?.author && { author: String(b.author) }) })) }),
  }
}
