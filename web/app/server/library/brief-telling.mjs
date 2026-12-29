// How the seven briefs in the library were made. The page of briefs and the reader of its list have retired; the seven stay in the library
// as they were stored, and this stays as what they were made from. The site sent a slate and a camera stop for each of its cards. Seven are told
// again here: three in 3D (library-talks/: BRIEF_TALKS), four on a board (library-decks/brief-boards.mjs), with their numbers drawn. One
// takes the place of what the site sent only while that is the package its numbers were read from (its digest), and only where 3D is on.
//
// Every other brief, and a corrected one, plays the site's own cards: each card once and whole, inside its edge, for as long as its words
// take (library-decks/reading.mjs).
import { BRIEF_BOARDS } from '../../imports/api/common/library-decks/brief-boards.mjs'
import { countWords, readMs } from '../../imports/api/common/library-decks/reading.mjs'
import { BRIEF_TALKS } from '../../imports/api/common/library-talks/index.mjs'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { catalogDeckContent } from './catalog-decks.mjs'

// what a card has around its words and its drawing: its edge, its page number
const EDGES = /-(frame|folio|progress)$/
const MOST = 10000 // the player keeps no step longer

/** The site's stops with the time their words take: a card is shown once, whole, from inside its edge. */
export function pacedViews(views, slate) {
  const byId = new Map(slate.nodes.map((node) => [node.options.id, node]))
  let last = 0
  return views.map((view) => {
    const inside = view.nodeIds.filter((id) => !EDGES.test(id))
    if (!view.camera?.fitFrame || !inside.length) return view
    const { camera: _whole, ...plain } = view, needed = Math.min(MOST, readMs(inside.reduce((sum, id) => sum + countWords(byId.get(id)?.options.text), 0)))
    // no two neighbors take the same time: a regular beat is what makes a set of cards feel like one
    last = needed === last ? needed - 200 : needed
    return { ...plain, nodeIds: inside, duration: last }
  })
}

/** The brief told again for this package, or null. */
export const talkFor = (slug, digest, on = solidsHere()) => (on && [...BRIEF_TALKS, ...BRIEF_BOARDS].find((talk) => talk.slug === `brief-${slug}` && talk.digest === digest)) || null
/** What a stored brief says of how it was made: another telling is stored as a new version. */
export const tellingOf = (slug, digest, on) => (talkFor(slug, digest, on) ? 'told-2' : '2')

/** The content of the brief's presentation. site: { slate, deck } as the site's package has it, checked. */
export function toldBrief({ slug, digest, slate, deck }, apply, on) {
  const talk = talkFor(slug, digest, on)
  if (talk) return catalogDeckContent({ ...talk, title: deck.name }, apply)
  return { kind: 'presentation', slate, deck: { ...deck, viewpoints: pacedViews(deck.viewpoints, slate) } }
}
