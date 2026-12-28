// A presentation that put on its first style before its steps had names (step-ids.mjs): the original the slate keeps of it
// (options.styleOriginal.presentation) has none, so once its style is taken off only notes and words could say which step is
// which, and both may be another step's by then. What each step of the original is called is worked out from the row as it was
// before its first save with names, and kept on the row from that save on (ORIGINAL_NAMES): names alone, in the order of the
// original's steps, nothing of what they say. A presentation that is only opened gets them with its answer and is not changed.
import { cameFrom } from './presentation-lift.mjs'
import { named, stepId, styleMade } from './step-ids.mjs'

const listOf = (part) => (Array.isArray(part?.steps) ? part.steps : [])

/** row: as asStored gives it. → { of: the original's id, deck: [name or ''], direction: [name or ''] }, or null where it needs none */
export function namesForOriginal(row, original) {
  const steps = listOf(original?.deck), asked = listOf(original?.direction)
  if ((!steps.length && !asked.length) || named(steps) || named(asked)) return null
  const kept = (Array.isArray(row?.viewpoints) ? row.viewpoints : []).map((step, at) => {
    const { layout, deep } = row.deck?.steps?.[at] ?? {}
    return { ...step, ...(layout && { layout }), ...(deep && { deep }) }
  })
  // (a title, an ending or a closer look of a style is named after what it is, there as here)
  const given = (sid) => (sid && !styleMade({ sid }) ? sid : '')
  const deck = cameFrom(kept, steps, { moved: true }).map((at) => given(stepId(kept[at])))
  // (the original's direction has its deck's steps: the same one has the same name in both)
  const inDeck = cameFrom(steps, asked, { moved: true }), own = listOf(row?.direction), inOwn = cameFrom(own, asked, { moved: true })
  const direction = asked.map((_step, k) => (inDeck[k] >= 0 ? deck[inDeck[k]] : '')), used = new Set(direction.filter(Boolean))
  inOwn.forEach((from, k) => { const sid = given(stepId(own[from])); if (inDeck[k] < 0 && !used.has(sid)) direction[k] = sid })
  return [...deck, ...direction].some(Boolean) ? { of: original.id ?? '', deck, direction } : null
}

/** The original with those names on its steps; as it is where they are of another one, or its steps have theirs. */
export function originalNamed(original, names) {
  if (!original || !names || names.of !== (original.id ?? '')) return original
  const give = (part, sids) => {
    const steps = listOf(part)
    if (!steps.length || named(steps) || steps.length !== sids?.length) return part
    return { ...part, steps: steps.map((step, at) => (sids[at] ? { ...step, sid: sids[at] } : step)) }
  }
  return { ...original, deck: give(original.deck, names.deck), direction: give(original.direction, names.direction) }
}
