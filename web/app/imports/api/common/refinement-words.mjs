// What Present adds to a refinement the presenter asks for: the steps they changed by hand are to stay as they are. The page
// writes it (PresentSlate.jsx) with the lines it has; the server reads it again before the model does, because a board may have
// hidden one of those lines since. Both take the words from here. Pure.
import { isHiddenLine } from './hidden-lines.mjs'

const OPENS = ' When recreating the viewpoints, ensure any viewpoints that have been manually changed retain the values as defined by the user. '
const idsOf = (change) => (change.nodeIds || []).join(',')

/** The sentences for the steps changed by hand ({ updated, deleted }), '' for none. */
export function keptByHand({ updated = [], deleted = [] } = {}) {
  if (!updated.length && !deleted.length) return ''
  const stay = updated.map((change) => `Any viewpoints with nodeIds "${idsOf(change)}" should retain a ${change.duration} duration${isHiddenLine(change, 'narrative') ? '' : ` and a "${change.narrative}" narrative`}`)
  return OPENS
    + (updated.length ? `Ensure the following viewpoints retain the duration and narrative properties: ${stay.join('; ')}. ` : '')
    + (deleted.length ? ` Any viewpoints with nodeIds "${deleted.map(idsOf).join('; ')}" should NOT be recreated.` : '')
}

/** What the person typed, without those sentences. */
export const typedWords = (message) => { const text = String(message ?? ''), at = text.lastIndexOf(OPENS); return at < 0 ? text : text.slice(0, at) }

/** A refinement without the lines in those sentences that told(line) says give a hidden note away. What the person typed stays. */
export function refinementWithout(message, told) {
  const text = String(message ?? ''), at = text.lastIndexOf(OPENS)
  if (at < 0) return text
  return text.slice(0, at) + text.slice(at).replace(/ and a "([\s\S]*?)" narrative(?=; Any viewpoints with nodeIds "|\. )/g, (line, words) => (told(words) ? '' : line))
}
