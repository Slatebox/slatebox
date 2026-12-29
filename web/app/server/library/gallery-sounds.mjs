// The music and the transition sounds of the library's own presentations, one row each: a piece from the bank, a score of ours for whoever may
// not hear one that was made (and while it is on its way), and the sounds between its steps. How they play: imports/api/common/item-sound.mjs,
// docs/presentation-sound.md. An entry of library-talks/ or library-decks/ that says `sound` itself wins over its row here.
//
// It is read when somebody plays or copies one, by the item's id, and is not a part of what the library stores: a row that is changed here is
// heard with the next version of the app, in presentations that were stored long before it too. What people publish has no row and stays as it is.
import { cleanItemSound } from '../../imports/api/common/item-sound.mjs'
import { CATALOG_DECKS } from '../../imports/api/common/library-decks/index.mjs'
import { LIBRARY_TALKS } from '../../imports/api/common/library-talks/index.mjs'

const row = (piece, own, set, more = {}) => ({ piece, own, steps: { set, ...more } })
export const GALLERY_SOUNDS = Object.freeze({
  // the 3D ones
  'how-deep-is-the-ocean': row('water', 'long-dive', 'water', { dark: 1 }),
  'eight-blocks-by-the-water': row('blueprint', 'long-shadow', 'wood'),
  'lantern-field-saturday': row('streamers', 'string-lights', 'glass', { soft: 1 }),
  'the-short-road-is-the-slow-one': row('window', 'switchback', 'air'),
  'murmur-one': row('lab', 'six-parts', 'synth', { soft: 1, short: 1 }),
  'forty-seven-minutes': row('engine', 'cold-aisle', 'tape', { dark: 1 }),
  'three-plans-one-station': row('table', 'three-doors', 'paper'),
  'what-we-grow-in-2027': row('organic', 'seed-tray', 'wood', { soft: 1 }),
  // the films
  'can-i-merge-this': row('maps', 'first-light', 'paper'),
  'three-agents-one-slate': row('kitchen', 'morning-walk', 'wood'),
  'where-does-our-data-go': row('focus', 'low-tide', 'paper'),
  'one-door-sticks': row('play', 'paper-lanterns', 'wood'),
  'same-invoice-twice': row('confident', 'morning-wire', 'paper'),
  // the briefs
  'brief-earth-flybys-2026-12-27': row('cosmic', 'long-orbit', 'air'),
  'brief-earth-flybys-2026-12-21': row('cosmic', 'long-orbit', 'air'),
  'brief-aurora-dsql-third-region': row('wide-open', 'long-orbit', 'glass', { soft: 1 }),
  'brief-renewables-2030-gap': row('wide-open', 'morning-wire', 'air'),
  'brief-traffic-signals-green-light': row('confident', 'morning-wire', 'wood', { short: 1 }),
  'brief-blue-access-water-targets': row('rain', 'low-tide', 'water', { soft: 1 }),
  'brief-eu-accession-ukraine-moldova': row('maps', 'first-light', 'paper'),
  // explained in ten minutes
  'zero-trust-explained': row('stones', 'long-shadow', 'wood', { dark: 1 }),
  'lapsus-how-a-breach-happens': row('engine', 'long-dive', 'tape', { dark: 1, soft: 1 }),
  'retrieval-practice-in-10-minutes': row('lesson', 'morning-walk', 'paper'),
  'nist-csf-2-in-10-minutes': row('maps', 'paper-lanterns', 'paper', { short: 1 }),
  'passkeys-explained': row('count', 'six-parts', 'air'),
  'web-app-security-risks-2025': row('retro', 'switchback', 'tape', { soft: 1 }),
  'eleven-design-principles-govuk': row('gallery', 'three-doors', 'paper'),
  'scrum-guide-in-10-minutes': row('confident', 'morning-walk', 'wood'),
  'mcp-in-10-minutes': row('lab', 'six-parts', 'synth', { soft: 1 }),
  'llm-app-security-risks-2025': row('focus', 'cold-aisle', 'tape', { dark: 1 }),
  'running-a-blameless-postmortem': row('piano', 'low-tide', 'paper', { soft: 1 }),
  'formative-assessment-in-10-minutes': row('play', 'first-light', 'paper'),
  'running-a-team-retrospective': row('kitchen', 'paper-lanterns', 'wood'),
  // the showcase
  'self-host': row('confident', 'string-lights', 'synth', { soft: 1 }),
  'trial-research': row('table', 'three-doors', 'paper', { short: 1 }),
  'night-shift': row('lookback', 'low-tide', 'tape', { soft: 1 }),
  'trail-crew': row('sunrise', 'morning-walk', 'wood'),
  'launch-war-room': row('streamers', 'paper-lanterns', 'synth', { short: 1 }),
  'checkout-postmortem': row('winter', 'long-orbit', 'paper'),
  'investor-update': row('sunrise', 'first-light', 'glass', { soft: 1 }),
  'roadmap-bets': row('window', 'switchback', 'air'),
  'first-month': row('organic', 'seed-tray', 'wood'),
})
/** A brief that came in after this version, and anything else of ours that has no row yet. */
export const NEW_SOUND = Object.freeze(row('focus', 'morning-wire', 'paper'))

/** The ids our own presentations are stored under (catalog-decks.mjs, showcase.mjs; builtin-brief- by the reader of the briefs, retired), and the slug behind each. */
const KINDS = [['builtin-deck-', ''], ['builtin-presentation-', ''], ['builtin-brief-', 'brief-']]
export function gallerySlug(id) {
  const [start, slug] = KINDS.find(([one]) => typeof id === 'string' && id.startsWith(one)) ?? []
  return start ? slug + id.slice(start.length) : null
}
const SAID = Object.fromEntries([...CATALOG_DECKS, ...LIBRARY_TALKS].filter(({ sound }) => sound).map(({ slug, sound }) => [slug, sound]))
export const soundOfSlug = (slug) => cleanItemSound(SAID[slug] ?? GALLERY_SOUNDS[slug] ?? NEW_SOUND)

/** The sound of a library item: Slatebox's own presentations, here or copied from another Slatebox into this one. Everybody else's have none: null. */
export function soundOfItem(item) {
  if (item?.kind !== 'presentation') return null
  const slug = gallerySlug(item.origin === 'builtin' ? item._id : item.origin === 'imported' ? item.provenance?.upstream?.itemId : null)
  return slug ? soundOfSlug(slug) : null
}
