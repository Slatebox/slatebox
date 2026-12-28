// The public course catalog (Slatebox Learn, public courses: app.slatebox.com/courses and the site's /courses/): which
// courses a visitor sees, on which shelf, in what order, and what a course card says. Pure: no Meteor, no database, no
// React. The server's catalog (server/learn/public-catalog.mjs), the course OG image (server/learn/course-og.mjs), the
// course page's head (server/library/item-meta.mjs), the catalog page and the node tests read this file.
//
// What a course item carries for the catalog (public-course design §6; the publish unit writes it, a built-in course
// gets topic and tags from its seed): item.course = { topic, tags, minutes, audience, visibility: 'public'|'unlisted',
// indexable, staffPick, stats: { enrollments, completions, ratingSum, ratingCount }, reports: { hiddenAt } }.
//   In the catalog    published, not unlisted, not hidden after reports.
//   Indexable         course.indexable true (an administrator's Index or Staff pick, or the automatic rule). A built-in
//                     course (Slatebox's own, reviewed) is indexable unless course.indexable is false.
//   Staff pick        course.staffPick true; a built-in course unless course.staffPick is false.
import { COURSE_TOPICS, isCourseTopic, topicTitle } from './course-topics.mjs'
import { ERA_PALETTES, INTERACTIVE_KINDS } from './course-script.mjs'
import { estimateMinutes } from './course-quality.mjs'
import { claimedAuthority } from './course-policy.mjs'
import { continuePlace } from './course-resume.mjs'
import { linkedInAddUrl } from './badge-share.mjs'
import { QUICK_WORDS, offersQuick, quickRunPath } from './course-quick.mjs'
import { searchFold } from '../search-fold.mjs'

export const CATALOG_LIMITS = Object.freeze({
  quickHitMinutes: 15, // Quick hits: 15 minutes or less
  shelfSize: 12, // courses on one shelf
  trendingWindowDays: 7, // Trending reads the last 7 days
  trendingHalfLifeDays: 2, // an enrollment 2 days old counts half
  completionWeight: 3, // a completion counts 3 enrollments
  trendingGuestStarts: 3, // guests are made automatically: at most this many guest starts count, per course, per window
  newDays: 60, // New: published in the last 60 days (the newest first)
  citations: 20, // JSON-LD citation: at most this many sources
  continueSize: 8, // Continue learning: at most this many courses
  badgesSize: 24, // Badges earned: at most this many
})

/** The shelves in the order the catalog shows them, with the words it shows. One per topic follows these. */
export const SHELVES = Object.freeze([
  Object.freeze({ id: 'staff-picks', title: 'Staff picks', line: 'Courses the Slatebox team picked.' }),
  Object.freeze({ id: 'trending', title: 'Trending', line: 'What people started and finished this week.' }),
  Object.freeze({ id: 'new', title: 'New', line: 'Just published.' }),
  Object.freeze({ id: 'quick-hits', title: 'Quick hits', line: `${CATALOG_LIMITS.quickHitMinutes} minutes or less.` }),
])
export const SHELF_IDS = Object.freeze([...SHELVES.map((s) => s.id), ...COURSE_TOPICS.map((t) => `topic:${t.slug}`)])
/** The courses the start page may put first, those Slatebox has looked at: asked for by that page alone, never shown as a shelf. */
export const READY_SHELF = 'ready'

// The kit scene a topic wears when its course names none (kit/scenes.mjs ids).
export const TOPIC_SCENES = Object.freeze({
  ai: 'data-cloud', technology: 'remote-desk', science: 'science-lab', history: 'civic-building', health: 'health-care',
  money: 'money-growth', business: 'team-meeting', design: 'remote-desk', arts: 'city-skyline', language: 'learning',
  nature: 'clean-energy', society: 'civic-building',
})
export const DEFAULT_SCENE = 'road-ahead'
const AUDIENCE_LEVELS = Object.freeze({ new: 'Beginner', some: 'Intermediate', deep: 'Advanced' })
const DAY = 86_400_000
const HEX6 = /^#[0-9a-fA-F]{6}$/
const PALETTE_KEYS = ['bg', 'bg2', 'ink', 'accent', 'accent2', 'muted']
const BADGE_COLOR = '#2d6cdf'

const ms = (value) => {
  const t = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value ?? '')
  return Number.isFinite(t) ? t : null
}
const iso = (value) => (ms(value) === null ? null : new Date(ms(value)).toISOString())
const clip = (value, n) => {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim()
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s
}

// ---- who sees a course -------------------------------------------------------------------------------------------

const meta = (item) => (item?.course && typeof item.course === 'object' ? item.course : {})
const builtin = (item) => item?.origin === 'builtin'

/** In the catalog: a published course that is not link-only and not hidden while reports are checked. */
export function inCatalog(item) {
  if (!item || item.kind !== 'course' || item.status !== 'published' || !item.publishedVersion) return false
  const c = meta(item)
  return c.visibility !== 'unlisted' && !c.reports?.hiddenAt
}

/** Playable by anyone with the link: published and not hidden (an unlisted course is, a hidden one is not). */
export const isOpenCourse = (item) => Boolean(item && item.kind === 'course' && item.status === 'published' && item.publishedVersion && !meta(item).reports?.hiddenAt)

/**
 * Hidden while reports are checked: the page says so (and nothing else about it), the catalog leaves it out. The
 * report unit may keep the item published with course.reports.hiddenAt, or move it to status 'hidden' (design §6).
 */
export const isBeingChecked = (item) => Boolean(item && item.kind === 'course' && ['published', 'hidden'].includes(item.status) && meta(item).reports?.hiddenAt)

/** Search engines and agents may list it (sitemap, llms, JSON-LD, no noindex): only an open, listed course. */
export function isIndexable(item) {
  if (!inCatalog(item)) return false
  // open reports keep it out of search engines until an administrator looks (public-course-model.mjs isIndexable)
  if (meta(item).reports?.open > 0) return false
  const flag = meta(item).indexable
  return flag === true || (builtin(item) && flag !== false)
}

export function isStaffPick(item) {
  const flag = meta(item).staffPick
  return flag === true || (builtin(item) && flag !== false)
}

// ---- trending ----------------------------------------------------------------------------------------------------

/**
 * Trending, for one course: the last trendingWindowDays of enrollments, completions (completionWeight each) and ratings,
 * each worth less the older it is (half its weight every trendingHalfLifeDays). A rating counts (stars - 3): a 5 adds 2,
 * a 1 takes 2 away. Never below 0. Pure: the same events and clock give the same score.
 * events: { enrollments: [at], completions: [at], ratings: [{ stars, at }] }
 */
export function trendingScore(events = {}, { now = Date.now(), limits = CATALOG_LIMITS } = {}) {
  const since = now - limits.trendingWindowDays * DAY
  const weight = (at) => {
    const t = ms(at)
    if (t === null || t < since || t > now + 60_000) return 0
    return 0.5 ** (Math.max(0, now - t) / (limits.trendingHalfLifeDays * DAY))
  }
  let score = 0
  for (const at of events.enrollments || []) score += weight(at)
  for (const at of events.completions || []) score += limits.completionWeight * weight(at)
  for (const rating of events.ratings || []) {
    const stars = Number(rating?.stars)
    if (Number.isInteger(stars) && stars >= 1 && stars <= 5) score += (stars - 3) * weight(rating.at)
  }
  return Math.max(0, Math.round(score * 1000) / 1000)
}

// ---- the card ----------------------------------------------------------------------------------------------------

/** A palette as drawn on a card: every key a #rrggbb color, a missing one from the fallback. */
export function cardPalette(palette, fallback = ERA_PALETTES.deep) {
  return Object.freeze(Object.fromEntries(PALETTE_KEYS.map((key) => [key, HEX6.test(palette?.[key] || '') ? palette[key] : fallback[key]])))
}

const isFrame = (era) => era?.id === 'opening' || era?.id === 'closing'

/** The palette a course card wears: its first section's (era's), else its opening's, else the deep navy look. */
export function coursePalette(script) {
  const eras = Array.isArray(script?.eras) ? script.eras : []
  const era = eras.find((e) => !isFrame(e) && e?.palette) || eras.find((e) => e?.palette)
  return cardPalette(era?.palette)
}

/** The kit scene a course card and its share picture show: the opening chapter's, else its topic's, else the road. */
export function courseScene(script, topic, scenes = null) {
  const known = (id) => typeof id === 'string' && (!scenes || Object.hasOwn(scenes, id))
  for (const step of script?.steps || []) {
    if (step?.kind === 'chapter' && known(step.hero?.scene)) return step.hero.scene
    if (step?.kind === 'exhibit') break
  }
  const byTopic = TOPIC_SCENES[topic]
  return known(byTopic) ? byTopic : DEFAULT_SCENE
}

/** How many questions a course asks: each question step, and every question of each section check. */
export function questionCount(script, content = null) {
  let n = 0
  const checks = new Map((content?.course?.path || []).filter((step) => step.kind === 'check').map((step) => [step.stepId, step]))
  for (const step of script?.steps || []) {
    if (step?.kind === 'eraCheck') {
      const path = checks.get(step.pathStepId)
      const count = Array.isArray(step.questions) ? step.questions.length : Number.isInteger(step.questionCount) ? step.questionCount
        : Number.isInteger(path?.questionCount) ? path.questionCount : Array.isArray(path?.questions) ? path.questions.length : 1
      n += Math.max(1, count)
    } else if (INTERACTIVE_KINDS.includes(step?.kind)) n += 1
  }
  return n
}

/** The script a version plays (its own), or null: the card and the picture need nothing else. */
const scriptOf = (content) => (content?.script && Array.isArray(content.script.steps) ? content.script : null)

/** The minutes a card shows: what the author picked, else the course record's, else the estimate from its steps. */
export function courseMinutes(item, content) {
  const picked = Number(meta(item).minutes)
  if (Number.isFinite(picked) && picked > 0) return Math.round(picked)
  const recorded = Number(content?.course?.minutes)
  if (Number.isFinite(recorded) && recorded > 0) return Math.round(recorded)
  const script = scriptOf(content)
  return script ? Math.max(1, Math.round(estimateMinutes(script))) : 0
}

/**
 * Who a card, a share picture, a page head and the JSON-LD name as a course's author: Slatebox for its own courses; a
 * person's chosen name for theirs, unless that name claims Slatebox or an authority (course-policy.mjs, the same words a
 * title, badge or issuer may not use: "Slatebox", "S1atebox", "official", "accredited"...). Then a plain "A Slatebox
 * member", so a person's course never reads as one of Slatebox's own.
 */
export function courseAuthor(item) {
  if (builtin(item)) return 'Slatebox'
  const name = clip(item?.authorName || '', 80)
  return name && !claimedAuthority(name, { brands: [] }).length ? name : 'A Slatebox member'
}
const authorOf = courseAuthor

/** A course's topic: the author's (or the seed's) choice when it is one of the 12, else null (it sits on no topic shelf). */
export const courseTopic = (item, content = null) => {
  const topic = meta(item).topic ?? content?.course?.topic ?? null
  return isCourseTopic(topic) ? topic : null
}

/**
 * The card a catalog shows for a course, from its item and published version (version.content). Never an answer, a
 * draft or anything of a learner's. `scenes` is the kit's SCENES (to check a scene id), `stats` what the server counted.
 */
export function courseCard(item, version, { appOrigin = '', scenes = null, trending = 0, now = Date.now() } = {}) {
  const content = version?.content || {}
  const script = scriptOf(content)
  const c = meta(item)
  const topic = courseTopic(item, content)
  const badge = content.course?.badge || c.badge || null
  const stats = c.stats || {}
  const ratingCount = Number.isInteger(stats.ratingCount) && stats.ratingCount > 0 ? stats.ratingCount : 0
  const app = String(appOrigin || '').replace(/\/$/, '')
  const slug = item.slug || item._id
  // a course IS a slate: its steps are the stops of the compiled tour (what the course bar counts, "Step 7 of 48"),
  // known once the version is published as slates; before that, the script's steps (one stop each)
  const stops = Number.isInteger(content.stops) && content.stops > 0 ? content.stops : 0
  const steps = stops || (script ? script.steps.length : (content.course?.path || []).length)
  const publishedAt = iso(item.publishedAt)
  return {
    id: item._id,
    slug,
    title: clip(item.title || content.course?.title || 'A course', 140),
    // the quick run first (courses everywhere, 2026-12-13: zero enrollments in the 14 hours after quick-run-first went
    // live): the link a card, an agent's answer and the site hand a person, "Quick run, about 10 minutes"; null for a
    // course without one (its playUrl is the way in)
    quickRunUrl: offersQuick(script) ? `${app}${quickRunPath(slug)}` : null,
    summary: clip(item.summary || content.course?.summary || '', 240),
    topic,
    topicTitle: topic ? topicTitle(topic) : null,
    tags: (Array.isArray(c.tags) ? c.tags : []).filter((t) => typeof t === 'string').slice(0, 5),
    minutes: courseMinutes(item, content),
    steps,
    questions: script ? questionCount(script, content) : (content.course?.path || []).filter((s) => s.kind === 'check').length,
    author: authorOf(item),
    origin: builtin(item) ? 'builtin' : 'user',
    badge: badge ? { name: clip(badge.name || item.title, 80), color: HEX6.test(badge.color || '') ? badge.color : BADGE_COLOR } : null,
    palette: coursePalette(script),
    scene: courseScene(script, topic, scenes),
    staffPick: isStaffPick(item),
    indexable: isIndexable(item),
    unlisted: c.visibility === 'unlisted',
    audience: AUDIENCE_LEVELS[c.audience] ? c.audience : null,
    rating: ratingCount ? { average: Math.min(5, Math.max(1, Math.round((Number(stats.ratingSum) / ratingCount) * 10) / 10 || 1)), count: ratingCount } : null,
    learners: Number.isInteger(stats.enrollments) ? stats.enrollments : null,
    trending,
    version: item.publishedVersion,
    publishedAt,
    isNew: publishedAt !== null && now - ms(publishedAt) <= CATALOG_LIMITS.newDays * DAY,
    url: `${app}/library/${slug}`,
    playUrl: `${app}/library/${slug}/play`,
    shareUrl: `${app}/c/${slug}`,
    ogImage: `${app}/library/${slug}/og.png?v=${item.publishedVersion}`,
  }
}

/** "12 min · 18 steps · 9 questions": what a card says it holds, with nothing it has none of. */
export function cardLine(card) {
  const plural = (n, one) => `${n} ${n === 1 ? one : one + 's'}`
  return [card.minutes ? `${card.minutes} min` : null, card.steps ? plural(card.steps, 'step') : null, card.questions ? plural(card.questions, 'question') : null].filter(Boolean).join(' · ')
}

// ---- shelves -----------------------------------------------------------------------------------------------------

const byNew = (a, b) => (ms(b.publishedAt) ?? 0) - (ms(a.publishedAt) ?? 0) || String(a.slug).localeCompare(String(b.slug))
const byTrending = (a, b) => b.trending - a.trending || byNew(a, b)

/**
 * The public shelves from catalog cards (only the courses inCatalog keeps): Staff picks, Trending (a score above 0), New,
 * Quick hits (quickHitMinutes or less), then one shelf per topic that holds a course. A shelf with no course is left out.
 * → [{ id, title, line, courses: [card] }]
 */
export function buildShelves(cards, { limits = CATALOG_LIMITS } = {}) {
  const size = limits.shelfSize
  const top = (list, sort) => [...list].sort(sort).slice(0, size)
  const out = [
    { ...SHELVES[0], courses: top(cards.filter((c) => c.staffPick), byTrending) },
    { ...SHELVES[1], courses: top(cards.filter((c) => c.trending > 0), byTrending) },
    { ...SHELVES[2], courses: top(cards.filter((c) => c.isNew), byNew) },
    { ...SHELVES[3], courses: top(cards.filter((c) => c.minutes > 0 && c.minutes <= limits.quickHitMinutes), byTrending) },
    ...COURSE_TOPICS.map((t) => ({ id: `topic:${t.slug}`, title: t.title, line: '', topic: t.slug, courses: top(cards.filter((c) => c.topic === t.slug), byTrending) })),
  ]
  return out.filter((shelf) => shelf.courses.length)
}

/** The catalog list: every card, filtered by topic, shelf or words, in trending then new order. */
export function filterCatalog(cards, { topic = null, shelf = null, q = '', limits = CATALOG_LIMITS } = {}) {
  let list = cards
  if (topic) list = list.filter((c) => c.topic === topic)
  if (shelf === 'staff-picks') list = list.filter((c) => c.staffPick)
  else if (shelf === 'trending') list = list.filter((c) => c.trending > 0)
  else if (shelf === 'new') list = list.filter((c) => c.isNew)
  else if (shelf === READY_SHELF) list = list.filter((c) => c.indexable)
  else if (shelf === 'quick-hits') list = list.filter((c) => c.minutes > 0 && c.minutes <= limits.quickHitMinutes)
  else if (shelf?.startsWith('topic:')) list = list.filter((c) => c.topic === shelf.slice(6))
  const words = searchFold(q || '').match(/[\p{L}\p{N}]+/gu) || []
  if (words.length) list = list.filter((c) => {
    const hay = searchFold(`${c.title} ${c.summary} ${c.topicTitle || ''} ${c.tags.join(' ')} ${c.author}`)
    return words.every((w) => hay.includes(w))
  })
  return [...list].sort(shelf === 'new' ? byNew : byTrending)
}

// ---- for a learner -----------------------------------------------------------------------------------------------

export const RECALL_DAYS = Object.freeze([3, 10])

/**
 * The recall a finished course has due: a short recall 3 and 10 days after the learner finished it (RECALL_DAYS), each
 * once. done: the rounds already taken (1, 2). → { round, dueAt, due } for the next round (due: its day has come), or
 * null when both are taken or the course is not finished.
 */
export function recallDue(completedAt, done = [], now = Date.now()) {
  const at = ms(completedAt)
  if (at === null) return null
  const taken = new Set((Array.isArray(done) ? done : []).map(Number))
  for (const [i, days] of RECALL_DAYS.entries()) {
    const round = i + 1
    if (taken.has(round)) continue
    const dueAt = at + days * DAY
    return { round, dueAt: new Date(dueAt).toISOString(), due: now >= dueAt }
  }
  return null
}

/**
 * Continue learning: the learner's courses still open to them, those with a recall due first, then those in progress
 * (the latest first), then finished ones whose next recall is coming. A finished course with no recall left is not here.
 * rows: [{ card, startedAt, updatedAt, completedAt, percent, recallDone, at, atStep }] → [{ course, percent, finished,
 * recall, place, resume }]. A course in progress resumes at the stop the learner left (the course slate's player picks
 * the camera up from the enrollment): place names its era and stop, resume is the player's address for it.
 */
export function continueLearning(rows, { now = Date.now(), limits = CATALOG_LIMITS } = {}) {
  const out = []
  for (const row of rows) {
    if (!row?.card) continue
    // row.recall: the recall the server's recall store worked out (null: none to show); else from recallDone
    const recall = row.recall !== undefined ? row.recall : recallDue(row.completedAt, row.recallDone, now)
    const finished = ms(row.completedAt) !== null
    if (finished && !recall) continue
    const percent = Math.max(0, Math.min(100, Math.round(Number(row.percent) || 0)))
    out.push({
      course: row.card,
      percent: finished ? 100 : percent,
      finished,
      recall,
      place: finished ? null : resumePlace(row),
      resume: finished ? null : resumePath(row),
      at: ms(row.updatedAt) ?? ms(row.startedAt) ?? 0,
      startedAt: iso(row.startedAt),
      completedAt: iso(row.completedAt),
    })
  }
  const rank = (e) => (e.recall?.due ? 0 : e.finished ? 2 : 1)
  return out.sort((a, b) => rank(a) - rank(b) || b.at - a.at).slice(0, limits.continueSize).map(({ at: _at, ...rest }) => rest)
}

const STOP_ID = /^[A-Za-z0-9_:.-]{1,80}$/
/** The stop a learner left, as the player's ?step= reads it: the script step it stands for, else the stop itself. */
const resumeStop = (row) => [row?.atStep, row?.at].find((id) => typeof id === 'string' && STOP_ID.test(id)) || null

/** Where they left off, in the course's words: { text: "Deep learning · AlexNet", era, palette } or null. */
function resumePlace(row) {
  if (row?.place && typeof row.place.text === 'string') return { text: clip(row.place.text, 160), era: row.place.era?.title ? clip(row.place.era.title, 120) : null, palette: row.place.palette || null }
  const script = row?.card && row.script
  const stop = resumeStop(row)
  if (!script || !stop) return null
  const place = continuePlace({ script, eras: script.eras || [], at: stop })
  return place ? { text: clip(place.text, 160), era: place.era?.title ? clip(place.era.title, 120) : null, palette: place.palette || null } : null
}

/** The player's address for that stop (relative to the app), or the course's player from the start. */
function resumePath(row) {
  const slug = row?.card?.slug
  if (!slug) return null
  const stop = resumeStop(row)
  return `/library/${encodeURIComponent(slug)}/play${stop ? '?step=' + encodeURIComponent(stop) : ''}`
}

/** "Recall due: 3 questions" / "48% done" / "Recall in 2 days": what a Continue learning card says. */
export function continueLine(entry, now = Date.now()) {
  if (entry.recall?.due) return 'Recall due: 3 quick questions'
  if (entry.recall) {
    const days = Math.max(1, Math.ceil((ms(entry.recall.dueAt) - now) / DAY))
    return `Finished. Recall in ${days} ${days === 1 ? 'day' : 'days'}`
  }
  return entry.percent ? `${entry.percent}% done` : 'Started'
}

/**
 * A badge earned, as Badges earned shows it: never the learner's account, only what /verify shows anyone, with its
 * Add to LinkedIn address (Slatebox's LinkedIn page, linkedInOrganizationId, for a library course only) and the holder's
 * sharing choice.
 */
export function badgeEntry(certificate, { appOrigin = '', linkedInOrganizationId = null } = {}) {
  const app = String(appOrigin || '').replace(/\/$/, '')
  const id = String(certificate?._id || certificate?.certificateId || '')
  if (!/^[A-Za-z0-9]{17,40}$/.test(id)) return null
  return {
    certificateId: id,
    name: clip(certificate.badge?.name || certificate.course?.title || 'Course badge', 80),
    color: HEX6.test(certificate.badge?.color || '') ? certificate.badge.color : BADGE_COLOR,
    course: clip(certificate.course?.title || '', 140),
    issuer: clip(certificate.issuer || 'Slatebox', 120),
    issuedAt: iso(certificate.issuedAt),
    expired: Boolean(certificate.expiresAt && ms(certificate.expiresAt) !== null && ms(certificate.expiresAt) < Date.now()),
    verifyUrl: `${app}/verify/${id}`,
    imageUrl: `${app}/verify/${id}/badge.png`,
    linkedInUrl: linkedInAddUrl({
      issuedAt: iso(certificate.issuedAt), expiresAt: iso(certificate.expiresAt), badge: certificate.badge, course: certificate.course,
      issuer: certificate.issuer || 'Slatebox', verifyUrl: `${app}/verify/${id}`, certificateId: id,
    }, { organizationId: certificate.issuedBy?.kind === 'library' ? linkedInOrganizationId : null }),
    sharing: { showName: certificate.share?.showName === true },
  }
}

// ---- the course page's head and the site --------------------------------------------------------------------------

/** The course's canonical page: slatebox.com/courses/<slug>/ on Slatebox Cloud, the app's own page on a self-hosted server. */
export function courseCanonical(slug, { appOrigin = '', siteOrigin = null } = {}) {
  if (siteOrigin) return `${String(siteOrigin).replace(/\/$/, '')}/courses/${slug}/`
  return `${String(appOrigin || '').replace(/\/$/, '')}/library/${slug}`
}

/** The section titles a course teaches (its eras, the opening and closing left out), at most 8. */
export function courseSections(script) {
  return (script?.eras || []).filter((era) => !isFrame(era) && era?.title).map((era) => clip(era.title, 120)).slice(0, 8)
}

/** Every source a course cites (artifacts, quotes, videos), each address once, at most `limit`. */
export function courseCitations(script, limit = CATALOG_LIMITS.citations) {
  const seen = new Set()
  const out = []
  const add = (url, name) => {
    if (typeof url !== 'string' || !/^https:\/\//.test(url) || seen.has(url) || out.length >= limit) return
    seen.add(url)
    out.push({ url, name: clip(name || url, 200) })
  }
  for (const step of script?.steps || []) {
    if (step?.kind === 'exhibit') {
      for (const a of step.artifacts || []) add(a?.url, a?.title)
      if (step.quote) add(step.quote.source, step.quote.by)
    } else if (step?.kind === 'artifact') add(step.artifact?.url, step.artifact?.title)
    else if (step?.kind === 'video') add(step.media?.url, step.media?.title)
  }
  return out
}

const workload = (minutes) => {
  const m = Math.max(1, Math.round(Number(minutes) || 15))
  const h = Math.floor(m / 60)
  return `PT${h ? `${h}H` : ''}${m % 60 ? `${m % 60}M` : ''}`
}

/** What a course page tells about its content beyond the card: the sections it teaches and the sources it cites. */
export const courseFacts = (script) => ({ teaches: courseSections(script), citations: courseCitations(script) })

/**
 * The Course JSON-LD (schema.org) for a course's page, from its card and facts (courseFacts): name, description,
 * inLanguage, isAccessibleForFree, educationalLevel, teaches, about, provider, creator, hasCourseInstance (online, its
 * minutes), educationalCredentialAwarded, offers (free) and citation. Only an indexable course's page carries it.
 */
export function courseJsonLd(card, facts = {}, { appOrigin = '', siteOrigin = null, inLanguage = 'en' } = {}) {
  const url = courseCanonical(card.slug, { appOrigin, siteOrigin })
  const home = siteOrigin ? String(siteOrigin).replace(/\/$/, '') + '/' : String(appOrigin || '').replace(/\/$/, '') + '/'
  const provider = { '@type': 'Organization', name: 'Slatebox', url: home }
  const level = AUDIENCE_LEVELS[card.audience] || null
  const teaches = Array.isArray(facts.teaches) ? facts.teaches : []
  const citations = Array.isArray(facts.citations) ? facts.citations : []
  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: card.title,
    description: card.summary || card.title,
    url,
    inLanguage,
    isAccessibleForFree: true,
    ...(level && { educationalLevel: level }),
    ...(teaches.length && { teaches }),
    ...(card.topicTitle && { about: { '@type': 'Thing', name: card.topicTitle } }),
    ...(card.tags.length && { keywords: card.tags.join(', ') }),
    image: card.ogImage,
    provider,
    creator: card.origin === 'builtin' ? provider : { '@type': 'Person', name: card.author },
    hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'online', courseWorkload: workload(card.minutes), url: card.playUrl },
    ...(card.badge && { educationalCredentialAwarded: { '@type': 'EducationalOccupationalCredential', name: card.badge.name, credentialCategory: 'badge' } }),
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD', category: 'Free', availability: 'https://schema.org/InStock' },
    ...(citations.length && { citation: citations.map((c) => ({ '@type': 'CreativeWork', name: c.name, url: c.url })) }),
  }
}

/**
 * What the catalog keeps of a published version (a version is up to 240 KB; a card needs a few hundred bytes): the
 * course record's title, summary, minutes, badge and topic, its checks' question counts, and each script step's kind,
 * hero scene, question count and cited sources. courseCard and courseFacts read it as they read the whole content.
 */
export function slimContent(content, compiled = null) {
  const course = content?.course || {}
  const script = scriptOf(content)
  const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]))
  const stops = Number.isInteger(compiled?.stops) && compiled.stops > 0 ? compiled.stops : null
  return {
    ...(stops && { stops }),
    course: {
      ...pick(course, ['title', 'summary', 'minutes', 'badge', 'topic', 'level']),
      path: (course.path || []).map((s) => ({ ...pick(s, ['stepId', 'kind', 'questionCount']), ...(Array.isArray(s.questions) && { questions: s.questions.map(() => 1) }) })),
    },
    script: script ? {
      eras: (script.eras || []).map((e) => pick(e, ['id', 'title', 'palette'])),
      steps: script.steps.map((s) => ({
        ...pick(s, ['id', 'kind', 'era', 'pathStepId', 'questionCount']),
        // the quick run's marks (course-quick.mjs): a card names the quick run only when the course offers one
        ...(s.quick === true && { quick: true }),
        ...(typeof s.title === 'string' && { title: s.title.slice(0, 120) }),
        ...(Array.isArray(s.questions) && { questions: s.questions.map(() => 1) }),
        ...(s.hero?.scene && { hero: { scene: s.hero.scene } }),
        ...(s.kind === 'exhibit' && { artifacts: (s.artifacts || []).map((a) => pick(a, ['url', 'title', 'type'])), ...(s.quote && { quote: pick(s.quote, ['source', 'by']) }) }),
        ...(s.kind === 'artifact' && s.artifact && { artifact: pick(s.artifact, ['url', 'title', 'type']) }),
        ...(s.kind === 'video' && s.media && { media: pick(s.media, ['url', 'title', 'seconds']) }),
      })),
    } : null,
  }
}

/** JSON for a <script type="application/ld+json">: nothing in it can close the script or start a comment. */
export const jsonLdText = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

// A person's words in a Markdown line: no link, address or Markdown of theirs (a summary can't add a link to llms.txt).
const plainLine = (value) => clip(String(value ?? '').replace(/\b(?:https?:\/\/|www\.)\S+/gi, '').replace(/[[\]()<>`*_#|\\]/g, ''), 240)

/** One line of /llms/courses.txt for an indexable course: title, a line about it, minutes, topic and address. */
export function llmsLine(entry) {
  const parts = [`${entry.minutes} min`, entry.topicTitle].filter(Boolean).join(', ')
  const title = plainLine(entry.title) || 'A course'
  // a course with a quick run names it, so an agent can hand a person the ten-minute way in (quickRunOffer)
  const quick = quickRunOffer(entry)
  return `- [${title}](${entry.url}): ${plainLine(entry.summary) || title}${parts ? ` (${parts})` : ''}${quick ? ` ${quick.label}: ${quick.url}` : ''}`
}

const QUICK_LINK = /^https?:\/\/[^\s/?#]+\/library\/[A-Za-z0-9_-]{1,120}\/play\?run=quick$/
/**
 * A course's quick run as a person is offered it: { label: "Quick run, about 10 minutes", url }, or null for a course
 * without one. `card` is a course card (courseCard) or anything with its quickRunUrl; only a quick-run address counts.
 */
export function quickRunOffer(card) {
  const url = typeof card?.quickRunUrl === 'string' ? card.quickRunUrl : ''
  return QUICK_LINK.test(url) ? { label: QUICK_WORDS.offer, url } : null
}
