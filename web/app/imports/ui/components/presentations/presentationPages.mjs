// "Show the pages as slides": a slate's pages (api/common/design/pages.mjs) as a deck, one step for each page in the order
// they stand, the page whole and the others dimmed. Worked out by rule: no agent is asked and nothing is counted. Pure.
import { readPages, setOf } from '../../../api/common/design/pages.mjs'

/** Whether a presentation is asked for this way. */
export const asksForPages = (brief) => /^one slide (?:for each|per) page\b/i.test(String(brief ?? '').trim())

/** The pages that are shown, in order: the set in the slate with the most pages, or all of them when they stand alone. */
export function slidesOf(pages) {
  const longest = pages.map((page) => setOf(pages, page)).sort((a, b) => b.length - a.length)[0] ?? []
  return longest.length > 1 ? longest : pages
}

/** → { steps, speakerNotes } as a kept deck has them, or null when the slate has no pages. */
export function composePagesDeck(slate) {
  const pages = readPages(slate?.nodes ?? [])
  if (!pages.length) return null
  const steps = slidesOf(pages).map((page) => {
    const nodeIds = [page.id, ...page.parts.map(({ id }) => id)]
    return { layout: 'group', box: page.box, lit: nodeIds, own: [], hide: [], reveal: 'fade', camera: { fill: 0.94, roll: 0 }, duration: 3600, kicker: '', narrative: '', nodeIds, speakerNotes: '' }
  })
  return { steps, speakerNotes: [] }
}
