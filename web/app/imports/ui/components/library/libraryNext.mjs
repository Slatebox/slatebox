// The end of a library item's page (corpus audit 2026-12-08, #6: "No item ends with a next step"): where to go next
// (the items that go deeper on the same topic) and how to make one of your own. Pure, so node tests read it.
import { INFOGRAPHIC_RELATED } from '../../../api/common/library-infographics/related.mjs'
import { isInfographicSlate } from './librarySlateModel.mjs'

/** What a next step's kind reads as on its card. */
export const NEXT_KIND_LABELS = Object.freeze({
  course: 'Course', presentation: 'Presentation', infographic: 'Infographic', component: 'Smart component', slate: 'Slate', page: 'Guide',
})

/** The words around the next steps. */
export const NEXT_WORDS = Object.freeze({
  heading: 'Keep going',
  lead: 'Go deeper on the same topic, or make one of your own.',
  makeInfographic: 'Make your own infographic',
  makeInfographicNote: 'Name a topic and the agent drafts one with sources you can check, on a slate of your own.',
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
