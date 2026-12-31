// What the course shell (course-shell.mjs) reads for /library/<slug>/play: the published course item, the version a new
// learner is enrolled on (its publishedVersion, as learn.enroll takes it), that version's tour (its course slate's
// presentation, course-publish.mjs) and script, and the course slate the opening stop is on, with its boards as a learner starts them. Only a
// published course that is not held for review; anything else (a presentation, a draft, a course compiled before course
// slates) gets no shell and the page is as it was.
//
// One page view costs one indexed read of the item: the rest is kept per version (a version never changes; kept a few
// minutes all the same, so a course slate repaired in place shows within them), and each first stop's view per address.
//
// MIT, no Meteor: server/startup.js hands in the collections' reads.
import { asUnanswered } from '../learn/check-copy.mjs'
import { isCourseSlate } from '../learn/course-mark.mjs'
import { scriptFromCourse } from '../../imports/api/common/learn/course-script.mjs'
import { courseSlateBoards } from '../methods/presentationStepSlateRead.mjs'
import { courseShellStart, courseShellView } from './course-shell.mjs'

/** The item fields read on every page view (an indexed read by slug). */
export const SHELL_ITEM_FIELDS = Object.freeze({ _id: 1, slug: 1, kind: 1, status: 1, title: 1, publishedVersion: 1, 'course.reports.hiddenAt': 1,
  // whether search engines may list it, and where (public-catalog.mjs isIndexable)
  origin: 1, 'course.visibility': 1, 'course.indexable': 1, 'course.reports.open': 1 })
/** The course slate fields the first stop is drawn from: the notes as the shell draws them, the boards, the ground. */
export const SHELL_SLATE_FIELDS = Object.freeze(Object.fromEntries([
  'shareId', 'options.containerStyle.backgroundColor', 'options.learn', 'options.workshopOrigin', 'creative.learn', 'creative.model', 'creative.cards', 'boards',
  ...['id', 'x', 'y', 'xPos', 'yPos', 'width', 'height', 'text', 'shape', 'shapeHint', 'vectorPath', 'backgroundColor', 'borderColor',
    'borderWidth', 'borderStyle', 'fontColor', 'foregroundColor', 'fontSize', 'fontFamily', 'fontWeight', 'fontStyle', 'textXAlign',
    'textYAlign', 'lineHeight', 'rotate', 'opacity', 'image', 'isComment', 'hidden', 'groupId', 'filters.vect', 'styleRole'].map((f) => `nodes.options.${f}`),
  'nodes.relationships.associations',
].map((path) => [path, 1])))

/** How long a version's reads and a stop's view are kept (ms), and how many of each. */
export const SHELL_CACHE = Object.freeze({ ttl: 10 * 60 * 1000, versions: 40, views: 400 })

// The address parts that choose the stop (course-shell.mjs courseShellStart): the run, the stop asked for, a recall.
export function shellSearch(query) {
  const out = new URLSearchParams()
  for (const name of ['run', 'step', 'recall']) {
    const value = query?.get ? query.get(name) : query?.[name]
    if (typeof value === 'string' && value && value.length <= 120) out.set(name, value)
  }
  const text = out.toString()
  return text ? `?${text}` : ''
}

function lru(max, ttl, now) {
  const map = new Map()
  return {
    get(key) {
      const hit = map.get(key)
      if (!hit) return undefined
      if (now() - hit.at > ttl) { map.delete(key); return undefined }
      map.delete(key)
      map.set(key, hit)
      return hit.value
    },
    set(key, value) {
      map.delete(key)
      map.set(key, { at: now(), value })
      while (map.size > max) map.delete(map.keys().next().value)
      return value
    },
    clear: () => map.clear(),
  }
}

/**
 * deps: { findItem(slug, fields), findVersion(itemId, n), findDeck(presentationId), findSlate(shareId, fields) }, each a
 * promise of the document or null; canonicalOf(item) the course's page when search engines may list it, else null (read
 * on every view, never kept: a course taken out of the index leaves at once). → { read(slug, query) → view | null } (courseShellView's view).
 */
export function createCourseShellReader(deps, { now = () => Date.now(), cache = SHELL_CACHE } = {}) {
  const versions = lru(cache.versions, cache.ttl, now)
  const views = lru(cache.views, cache.ttl, now)

  async function versionFacts(item) {
    const key = `${item._id}:${item.publishedVersion}`
    const kept = versions.get(key)
    if (kept !== undefined) return kept
    const version = await deps.findVersion(item._id, item.publishedVersion)
    const compiled = version?.compiled
    if (version?.content?.kind !== 'course' || !compiled?.presentationId || !compiled.slates) return versions.set(key, null)
    const deck = await deps.findDeck(compiled.presentationId)
    const tour = deck?.deck
    if (!Array.isArray(tour?.steps) || !tour.steps.length) return versions.set(key, null)
    let script = null
    try { script = version.content.script || scriptFromCourse(version.content) } catch { script = null }
    if (!script) return versions.set(key, null)
    return versions.set(key, { tour, script, minutes: Number(version.content.course?.minutes) || null, slates: compiled.slates, read: new Map() })
  }

  async function slateOf(facts, key) {
    const shareId = facts.slates?.[key]?.shareId
    if (!shareId) return null
    if (!facts.read.has(key)) {
      facts.read.set(key, Promise.resolve(deps.findSlate(shareId, SHELL_SLATE_FIELDS)).then((slate) => (isCourseSlate(slate)
        ? { shareId, json: { options: { containerStyle: slate.options.containerStyle || {} }, nodes: Array.isArray(slate.nodes) ? slate.nodes : [] }, boards: courseSlateBoards(asUnanswered(slate)) }
        : null)).catch(() => null))
    }
    return facts.read.get(key)
  }

  async function read(slug, query = '') {
    const item = await deps.findItem(slug, SHELL_ITEM_FIELDS)
    const view = await viewOf(item, query)
    const canonical = view && deps.canonicalOf ? deps.canonicalOf(item) : null
    return canonical ? { ...view, canonical } : view
  }

  async function viewOf(item, query) {
    if (!item || item.kind !== 'course' || item.status !== 'published' || !item.publishedVersion || item.course?.reports?.hiddenAt) return null
    const search = shellSearch(new URLSearchParams(typeof query === 'string' ? query : ''))
    const key = `${item._id}:${item.publishedVersion}:${search}`
    const kept = views.get(key)
    if (kept !== undefined) return kept
    const facts = await versionFacts(item)
    if (!facts) return views.set(key, courseShellView({ title: item.title, tour: null, script: null, slate: null }))
    // the opening stop's slate (the course's root, or the slate the stop asked for is on)
    const start = courseShellStart({ tour: facts.tour, script: facts.script, search })
    const slate = start ? await slateOf(facts, start.stop?.slate || facts.tour.steps[0]?.slate) : null
    return views.set(key, courseShellView({ title: item.title, minutes: facts.minutes, tour: facts.tour, script: facts.script, slate: slate?.json || null, boards: slate?.boards || [], search, shareId: slate?.shareId || null }))
  }

  return { read, clear: () => { versions.clear(); views.clear() } }
}
