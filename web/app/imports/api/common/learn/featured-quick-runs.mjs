// Three featured quick runs (courses everywhere, 2026-12-13: zero course enrollments in the 14 hours after
// quick-run-first went live). The library page and the start page's "Learn something" show three courses a person can
// finish in about 10 minutes, each opening its quick run (/library/<slug>/play?run=quick) straight away. Chosen from
// the public catalog's cards (courses.catalog): only courses with a quick run (card.quickRunUrl), staff picks first,
// then the most trending, then the newest. Pure: no Meteor, no React; QuickRuns.jsx draws them and the node tests read
// this file.
import { QUICK_WORDS, quickRunPath } from './course-quick.mjs'

export const FEATURED_QUICK_RUNS = 3

/** The words around them (UI copy: plain, US spelling, "agent" not "AI"). */
export const QUICK_RUNS_WORDS = Object.freeze({
  heading: 'Quick runs, about 10 minutes each',
  line: 'Each quick run plays the opening, a few core lessons and two badge checks on one slate. Your progress carries into the full course.',
  more: 'All courses',
  offer: QUICK_WORDS.offer,
})

const QUICK_LINK = /\/library\/[A-Za-z0-9_-]{1,120}\/play\?run=quick$/
const SLUG = /^[A-Za-z0-9_-]{1,120}$/
const time = (value) => {
  const ms = Date.parse(value || '')
  return Number.isFinite(ms) ? ms : 0
}

/**
 * The featured quick runs among catalog cards, at most `count`: → [{ slug, title, minutes, href, palette, badge }]. href
 * is the app path of the quick run; a card without a quick run, or with a slug that is not one, is never featured.
 */
export function featuredQuickRuns(cards, { count = FEATURED_QUICK_RUNS } = {}) {
  const seen = new Set()
  return (Array.isArray(cards) ? cards : [])
    .filter((card) => card && SLUG.test(String(card.slug || '')) && typeof card.quickRunUrl === 'string' && QUICK_LINK.test(card.quickRunUrl))
    .sort((a, b) => Number(Boolean(b.staffPick)) - Number(Boolean(a.staffPick)) || (Number(b.trending) || 0) - (Number(a.trending) || 0) || time(b.publishedAt) - time(a.publishedAt) || String(a.slug).localeCompare(String(b.slug)))
    .filter((card) => (seen.has(card.slug) ? false : seen.add(card.slug)))
    .slice(0, Math.max(0, count))
    .map((card) => ({
      slug: card.slug,
      title: String(card.title || 'A course').slice(0, 140),
      minutes: Number.isInteger(card.minutes) ? card.minutes : null,
      href: quickRunPath(card.slug),
      palette: card.palette && typeof card.palette === 'object' ? card.palette : null,
      badge: card.badge?.name ? String(card.badge.name).slice(0, 80) : null,
    }))
}

/** What a screen reader hears for one: its title, then "Quick run, about 10 minutes". */
export const quickRunLabel = (run) => `${run.title}. ${QUICK_WORDS.offer}.`
