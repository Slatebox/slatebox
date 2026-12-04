// Drill stops: a presentation deck whose steps move between slates (a course split per era, or any slate presentation
// that zooms into a note's own slate and back). Pure: which slate each step plays on, which slate sits above which, how
// the player gets from one step to the next (a pan on the same slate, a drill in or out between a slate and the one its
// note opens, else a cut), and which slates to fetch ahead. The player (liveDeckStack.mjs) does the moving.
//
// The deck fields (version 5; course-compile.mjs tourStep writes them, presentationDeck.mjs keeps them):
//   step.slate   the key of the slate the step plays on (a course's slate key, or a slate's shareId); none: the root
//   step.via     'pan' | 'drill' | 'cut'
//   step.drill   { from, to, note, exit? }: the step drills from slate `from` into slate `to` through the note `note`
//                (on the parent); exit: true drills back out of `from` to `to`, landing on the note `note`.
//   deck.stack   { root }: a plain presentation that drills (its root slate's shareId); a course's tour says
//                learn instead. A deck with neither keeps no drill field (presentationDeck.mjs).

/** The key a step plays on when it names none: the slate the deck belongs to. */
export const ROOT_SLATE = '~root'

/**
 * The slate the deck belongs to: the host's, else a plain deck's stack root or a course tour's learn root, else the first step's, else the slate a plain deck's first drill starts
 * from (its other steps name no slate), else ROOT_SLATE.
 */
export function rootSlateOf(deck, slateKey = null) {
  if (slateKey) return slateKey
  if (typeof deck?.stack?.root === 'string' && deck.stack.root) return deck.stack.root
  if (typeof deck?.learn?.root === 'string' && deck.learn.root) return deck.learn.root
  const steps = deck?.steps || []
  if (steps[0]?.slate) return steps[0].slate
  const d = steps.find((step) => step?.drill?.from && step?.drill?.to)?.drill
  return (d && (d.exit ? d.to : d.from)) || ROOT_SLATE
}

/** The slate key of every step, in order (a step without one plays on the root). */
export function stepSlates(deck, root = rootSlateOf(deck)) {
  return (deck?.steps || []).map((step) => (typeof step?.slate === 'string' && step.slate ? step.slate : root))
}

/** Whether a deck plays on more than one slate (only then is a stack of engines mounted). */
export function isStacked(deck, slateKey = null) {
  const root = rootSlateOf(deck, slateKey)
  return stepSlates(deck, root).some((key) => key !== root)
}

/**
 * Which slate sits above which, from the deck's drill steps: { [child]: { parent, note } }. A drill in from A to B
 * through note n says B sits under A, entered through n; a drill out of B to A says the same. The first word wins.
 */
export function slateTree(deck) {
  const tree = {}
  for (const step of deck?.steps || []) {
    const d = step?.drill
    if (!d || typeof d !== 'object' || !d.from || !d.to || d.from === d.to) continue
    const [child, parent] = d.exit ? [d.from, d.to] : [d.to, d.from]
    if (!tree[child]) tree[child] = { parent, note: d.note || null }
  }
  return tree
}

/** The slates from the root down to `key` (the root first, `key` last). A loop in the tree is cut. */
export function slateChain(tree, key) {
  const out = [key]
  const seen = new Set([key])
  let at = key
  while (tree[at]?.parent && !seen.has(tree[at].parent) && out.length < 16) {
    at = tree[at].parent
    seen.add(at)
    out.unshift(at)
  }
  return out
}

/**
 * How the player gets from step `from` to step `to` (indexes; from -1 is the first landing):
 *   { kind: 'pan' }                                   the same slate: the camera flies
 *   { kind: 'in', parent, child, note }               into the slate the note opens: dive, then enter
 *   { kind: 'out', parent, child, note }              back out to the slate above: exit, then return to the note
 *   { kind: 'cut', key }                              anything else (a jump across the tree, via 'cut', a first
 *                                                     landing on another slate): the next slate shows at once
 * A move between a slate and the one right under it drills whichever way it goes (Back undoes a drill in with a drill
 * out), unless the step arrived at says via: 'cut'.
 */
export function moveBetween(deck, from, to, { root = rootSlateOf(deck), tree = slateTree(deck) } = {}) {
  const keys = stepSlates(deck, root)
  const next = keys[to]
  if (next === undefined) return { kind: 'cut', key: null }
  const here = from >= 0 ? keys[from] : undefined
  if (here === next) return { kind: 'pan' }
  if (here === undefined || deck.steps[to]?.via === 'cut') return { kind: 'cut', key: next }
  if (tree[next]?.parent === here) return { kind: 'in', parent: here, child: next, note: tree[next].note }
  if (tree[here]?.parent === next) return { kind: 'out', parent: next, child: here, note: tree[here].note }
  return { kind: 'cut', key: next }
}

/**
 * The slates worth fetching before step `index` is left: the next slate the deck moves to (forward), the slate it came
 * from (Back) and the slate above this one (a drill out after a resume inside a child, whose parent was never drawn).
 * Never the slate shown now. In the order they are wanted.
 */
export function slatesAhead(deck, index, { root = rootSlateOf(deck), tree = slateTree(deck) } = {}) {
  const keys = stepSlates(deck, root)
  const here = keys[index]
  const out = []
  const want = (key) => { if (key && key !== here && !out.includes(key)) out.push(key) }
  for (let i = index + 1; i < keys.length; i++) if (keys[i] !== here) { want(keys[i]); break }
  for (let i = index - 1; i >= 0; i--) if (keys[i] !== here) { want(keys[i]); break }
  want(tree[here]?.parent)
  return out
}
