// The end of a library item's page (corpus audit 2026-12-08, #6: "No item ends with a next step"): where to go next
// (the items that go deeper on the same topic) and how to make one of your own. Pure, so node tests read it.
import { INFOGRAPHIC_RELATED } from '../../../api/common/library-infographics/related.mjs'
import { isInfographicSlate } from './librarySlateModel.mjs'
import { presentationNext } from '../../../api/common/library-decks/listing.mjs'

/** What a next step's kind reads as on its card. */
export const NEXT_KIND_LABELS = Object.freeze({
  course: 'Course', presentation: 'Presentation', infographic: 'Infographic', component: 'Smart component', slate: 'Slate', page: 'Guide',
})

/** What a link to make your own carries: the words land in the start page's field, to finish and send (nothing is made yet). */
export const MAKE_INFOGRAPHIC_SAY = 'Make an infographic about '
export const makeYourOwnPath = (say) => `/new?say=${encodeURIComponent(say)}`

const SAFE_PAGE = /^https:\/\/slatebox\.com\/[A-Za-z0-9/_-]*$/

/**
 * The next steps an item's page offers, in order: [{ key, kind, label, title, to?, href? }]. `to` is an in-app path
 * (/library/<slug>); `href` a page on slatebox.com (opens in a new tab). The item itself is never one of them.
 */
export function nextStepsFor(item) {
  const slug = item?.slug
  if (!slug) return []
  const list = INFOGRAPHIC_RELATED[slug] || []
  const seen = new Set([slug])
  const out = []
  for (const step of list) {
    if (step.slug) {
      if (seen.has(step.slug)) continue
      seen.add(step.slug)
      out.push({ key: step.slug, kind: step.kind, label: NEXT_KIND_LABELS[step.kind] || 'Item', title: step.title, to: `/library/${encodeURIComponent(step.slug)}` })
    } else if (step.href && SAFE_PAGE.test(step.href) && !seen.has(step.href)) {
      seen.add(step.href)
      out.push({ key: step.href, kind: 'page', label: NEXT_KIND_LABELS.page, title: step.title, href: step.href })
    }
  }
  return out
}

/** "Make your own" for an item, or null: an infographic slate leads to making one. */
export function makeYourOwnFor(item) {
  if (!isInfographicSlate(item)) return null
  return { label: NEXT_WORDS.makeInfographic, note: NEXT_WORDS.makeInfographicNote, to: makeYourOwnPath(MAKE_INFOGRAPHIC_SAY) }
}

/** Whether an item's page ends with next steps at all. */
export const hasNextSteps = (item) => nextStepsFor(item).length > 0 || Boolean(makeYourOwnFor(item))

// Presentations (corpus audit 2026-12-08): where a presentation leads when it ends (corpus audit 2026-12-08: no item ended with a next step): the item page's
// "Keep going" and the player's last step offer the deck's next items (library-decks/listing.mjs PRESENTATION_NEXT:
// the next deck, the infographic or the course on the same subject) and "Make your own". The list holds slugs only;
// titles and summaries come from the library itself (library.list, Slatebox's own items, one read per kind), so an item
// renamed or taken down never shows a stale or dead link. A deck with no list (a person's own) leads to other
// presentations, its own category's first.

/** How many next items a page shows. */
export const NEXT_COUNT = 3

/** Where Make your own goes: the start page, where a person asks Slatebox for a presentation in plain words. */
export const MAKE_YOUR_OWN = Object.freeze({ to: '/new', label: 'Make your own presentation', line: 'Tell Slatebox the topic or paste your notes, and it lays out a slate and a presentation you can change.' })

/** The words around the next steps (an infographic's page, a presentation's page and its player's last step). */
export const NEXT_WORDS = Object.freeze({
  heading: 'Keep going',
  lead: 'Go deeper on the same topic, or make one of your own.',
  more: 'Others like this one, each free to open and change.',
  makeInfographic: 'Make your own infographic',
  makeInfographicNote: 'Name a topic and the agent drafts one with sources you can check, on a slate of your own.',
  end: 'That was the last step.',
  replay: 'Play again',
  copy: 'Open a copy',
  kinds: { presentation: 'Presentation', infographic: 'Infographic', course: 'Course' },
})

/** The library.list read for one kind of next item (Slatebox's own items; an infographic is a slate in that format). */
export function listQueryFor(kind) {
  if (kind === 'infographic') return { kind: 'slate', format: 'infographic', origin: 'builtin', limit: 48 }
  return { kind, origin: 'builtin', limit: 48 }
}

/** The kind a listed item is shown as. */
export const nextKindOf = (item) => (item?.kind === 'slate' && item?.format === 'infographic' ? 'infographic' : item?.kind)

/** The kinds whose lists a deck's next step needs (always presentations: the fallback, and most next steps). */
export function kindsToRead(slug) {
  return [...new Set(['presentation', ...presentationNext(slug).map((entry) => entry.kind)])]
}

/**
 * The next items for a deck: its own list first, as listed and published (found in `lists`, kind → items), then other
 * presentations to make up NEXT_COUNT, its category's first. Never itself. → [{ kind, slug, title, summary, href }].
 */
export function resolveNext(item, lists = {}, { count = NEXT_COUNT } = {}) {
  const self = item?.slug
  const out = []
  const seen = new Set([self])
  const add = (kind, found) => {
    if (!found?.slug || seen.has(found.slug) || out.length >= count) return
    seen.add(found.slug)
    out.push({ kind, slug: found.slug, title: found.title, summary: found.summary || '', href: `/library/${encodeURIComponent(found.slug)}` })
  }
  for (const entry of presentationNext(self)) add(entry.kind, (lists[entry.kind] || []).find((listed) => listed.slug === entry.slug))
  const decks = lists.presentation || []
  for (const deck of decks.filter((listed) => item?.category && listed.category === item.category)) add('presentation', deck)
  for (const deck of decks) add('presentation', deck)
  return out
}

// A smart component or a slate has no list of its own, and its page linked to no other item (search indexing 2026-12-21):
// it offers others of its kind in its category. An infographic, a deck and a course have theirs.

/** Whether an item's page ends with others of its kind (no list of its own). */
export const offersMore = (item) => ['component', 'slate'].includes(item?.kind) && !isInfographicSlate(item) && !(INFOGRAPHIC_RELATED[item.slug] || []).length
/** The library.list read for them: a few of the same kind and category. */
export const moreQueryFor = (item) => ({ kind: item.kind, ...(item.category && { category: item.category }), origin: 'builtin', limit: item.kind === 'slate' ? 12 : NEXT_COUNT + 1 })
/** Others of the item's kind and category among `listed`, never itself or an infographic. → listed items */
export function moreLikeThis(item, listed, { count = NEXT_COUNT } = {}) {
  if (!offersMore(item)) return []
  return (listed || []).filter((entry) => entry?.slug && entry.slug !== item.slug && entry.kind === item.kind && entry.format !== 'infographic'
    && (!item.category || entry.category === item.category)).slice(0, count)
}
