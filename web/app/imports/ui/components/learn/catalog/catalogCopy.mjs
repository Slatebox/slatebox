// The /courses page's words and its address (Slatebox Learn, public courses). Pure: no Meteor, no React. Shared by the
// page, its components and the node tests. Copy rules: plain words, US spelling, "agent" rather than "AI".
import { COURSE_TOPICS, isCourseTopic, topicTitle } from '../../../../api/common/learn/course-topics.mjs'
import { SHELF_IDS, SHELVES, cardLine, continueLine } from '../../../../api/common/learn/public-catalog.mjs'

export { cardLine, continueLine }

export const PAGE_TITLE = 'Courses'
// The document's <title>, as Library · Slatebox and My courses · Slatebox name theirs (the server sends it too).
export const DOC_TITLE = `${PAGE_TITLE} · Slatebox`
export const PAGE_LINE = 'Short courses anyone can take, free. Each one is a guided story with questions along the way, and a badge you can share when you finish.'
export const SEARCH_LABEL = 'Search courses'
export const EMPTY_ALL = 'No public courses yet.'

/** The catalog's filters from the address: ?topic=&shelf=&q= (anything else, or anything not known, left out). */
export function readCatalogQuery(search) {
  const params = new URLSearchParams(search || '')
  const topic = params.get('topic')
  const shelf = params.get('shelf')
  const q = (params.get('q') || '').trim().slice(0, 100)
  return { topic: isCourseTopic(topic) ? topic : null, shelf: SHELF_IDS.includes(shelf) ? shelf : null, q }
}

/** The address of a set of filters ('' for none): what the page writes back as filters change. */
export function catalogQuery({ topic = null, shelf = null, q = '' } = {}) {
  const params = new URLSearchParams()
  if (topic) params.set('topic', topic)
  if (shelf) params.set('shelf', shelf)
  if (q) params.set('q', q)
  const out = params.toString()
  return out ? `?${out}` : ''
}

/** True when the page shows one filtered grid instead of its shelves. */
export const isFiltered = (filters) => Boolean(filters.topic || filters.shelf || filters.q)

/** The catalog call for a set of filters. */
export function catalogInput(filters, cursor = null) {
  return {
    ...(filters.topic && { topic: filters.topic }),
    ...(filters.shelf && { shelf: filters.shelf }),
    ...(filters.q && { q: filters.q }),
    ...(cursor && { cursor }),
  }
}

/** The heading over a filtered grid: the shelf's or topic's name, or the words searched for. */
export function filteredHeading(filters) {
  if (filters.shelf?.startsWith('topic:')) return topicTitle(filters.shelf.slice(6))
  if (filters.shelf) return SHELVES.find((s) => s.id === filters.shelf)?.title || 'Courses'
  if (filters.topic && filters.q) return `${topicTitle(filters.topic)}: “${filters.q}”`
  if (filters.topic) return topicTitle(filters.topic)
  return `Courses matching “${filters.q}”`
}

/**
 * The shelves as the page draws them: a course on one shelf is not on the next one too (Staff picks and Trending began
 * with the same four). A shelf with nothing of its own left is not drawn; See all and the topic chips still list it all.
 */
export function shelvesWithoutRepeats(shelves = []) {
  const out = []
  let above = new Set()
  for (const shelf of shelves) {
    const courses = (shelf.courses || []).filter((course) => !above.has(course.id))
    if (courses.length) {
      out.push({ ...shelf, courses })
      above = new Set(courses.map((course) => course.id))
    }
  }
  return out
}

/** "3 courses" under a filtered heading. */
export const countLine = (n) => `${n} ${n === 1 ? 'course' : 'courses'}`

/** What a filtered grid with nothing in it says. */
export const emptyFiltered = (filters) => (filters.q ? `No course matches “${filters.q}”.` : 'No course here yet.')

/** The topic chips: All, then each topic that holds a course (with its count), in the catalog's order. */
export function topicChips(topics = []) {
  const counts = new Map((topics || []).map((t) => [t.slug, t.count]))
  return [{ slug: null, label: 'All' }, ...COURSE_TOPICS.filter((t) => counts.get(t.slug) > 0).map((t) => ({ slug: t.slug, label: t.title, count: counts.get(t.slug) }))]
}

/** A card's words for a screen reader: title, what it holds, who made it. */
export const cardAriaLabel = (card) => `${card.title}. ${cardLine(card)}. By ${card.author}.`

/** "by Ada" / "by Slatebox". */
export const authorLine = (card) => `by ${card.author}`

/** A badge earned, in a few words: "Issued by Ada, Dec 3, 2026". */
export function badgeLine(badge) {
  const when = badge.issuedAt ? new Date(badge.issuedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''
  return [badge.issuer ? `Issued by ${badge.issuer}` : null, when || null].filter(Boolean).join(', ')
}

/** Where a Continue learning card goes: the course slate's player at the stop they left, the course page once finished. */
export const continueHref = (entry) => (entry.finished ? `/library/${entry.course.slug}` : (entry.resume || `/library/${entry.course.slug}/play`))
