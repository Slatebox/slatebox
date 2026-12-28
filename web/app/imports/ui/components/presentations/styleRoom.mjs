// A style has room for so many steps (presentationCompose.mjs directionToWear, presentation-lift.mjs heldDeck). Which steps of
// a talk it would leave out, and how that is said before the style is worn: on the page and to an agent.
import { placesInDirection } from '../../../api/common/presentation-lift.mjs'

/**
 * row: { viewpoints, deck?, direction? }, the talk as it plays now; cut: places in its direction the style has no room for;
 * left: steps of the talk whose scene finds no room. → [{ step (its number on the presenter's bar, or -1: not in the talk), words }]
 */
export function leftOut(row, cut = [], left = []) {
  if (!cut.length && !left.length) return []
  const played = row?.deck?.steps?.length ? row.deck.steps : row?.viewpoints ?? [], places = placesInDirection(row)
  const words = (step) => String(step?.narrative || step?.caption || step?.headline || '').replace(/\s+/g, ' ').trim()
  return [
    ...cut.map((place) => { const step = places.indexOf(place); return { step, words: words(played[step]) || words(row.direction.steps[place]) } }),
    ...left.map((step) => ({ step, words: words(played[step]) })),
  ].sort((a, b) => a.step - b.step)
}
/** 'step 13 ("Payments go live")', 'step 13 and step 14' */
const named = (steps) => {
  const list = steps.map(({ step, words }) => [step >= 0 && (step ? `step ${step}` : 'the opening'), words && (step >= 0 ? `("${words}")` : `"${words}"`)].filter(Boolean).join(' ') || 'a step')
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]
}
export const sayLeftOut = (steps) => `A style has no room for every step of this presentation: ${named(steps)} would be left out.`
