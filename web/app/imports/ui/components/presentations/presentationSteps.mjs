// Where a presentation starts and how its steps are counted, for the presenter, its counter and
// the live status lines alike.

/** Whether the viewpoint at `index` shows every note the deck shows (an overview of the slate). */
export function isOverviewAt(index, viewpoints) {
  const viewpoint = viewpoints?.[index]
  if (!viewpoint?.nodeIds?.length) return false
  const shown = new Set(viewpoint.nodeIds.map(String))
  return viewpoints.every((other) => (other?.nodeIds || []).every((id) => shown.has(String(id))))
}

/**
 * The viewpoint a presentation starts on: its opening overview (0) when the deck opens with a
 * viewpoint that shows every note the deck shows (a plan's overview of the whole slate, with its
 * narrative), otherwise the whole slate before the first viewpoint (-1), as a deck edited by hand
 * may be.
 */
export function startView(viewpoints) {
  return isOverviewAt(0, viewpoints) ? 0 : -1
}

/**
 * A viewpoint as a step: the start is step 0, the first viewpoint after it step 1, and `total`
 * is the last step (the closing overview of a plan). → { step, total, start }
 * live: a deck on the live stage, whose start is its first step (the title card): the whole slate before it (-1) is
 * not a view of its own there (the stage shows the first step for it), so -1 and 0 are both step 0, the cover.
 */
export function stepOf(view, viewpoints, { live = false } = {}) {
  const start = live ? 0 : startView(viewpoints)
  return { step: Math.max(0, view - start), total: Math.max(0, (viewpoints?.length || 0) - 1 - start), start }
}

/** Whether a deck people follow (presentations-live.mjs liveDeckFrom) plays on the live canvas. */
export const playsLive = (deck) => Boolean(deck?.stage || (deck?.style && deck.direction))
/** The view that is step 0: what stepOf counts from. live: as there. */
export const openingOf = (viewpoints, { live = false } = {}) => (live ? 0 : startView(viewpoints))
/** What a step is called wherever it is named, as the presenter's bar counts it: "The opening" where that says 0, then "Step 1". */
export const stepName = (view, opening = 0) => (view <= opening ? 'The opening' : `Step ${view - opening}`)
/** Several steps of a talk on the live canvas in one breath: "The opening and step 2", "Steps 2, 3 and 5". */
export const stepNames = (list) => {
  const sorted = [...list].sort((a, b) => a - b), n = sorted.filter(Boolean)
  const rest = n.length > 1 ? `Steps ${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n.length ? `Step ${n[0]}` : ''
  return sorted[0] !== 0 ? rest : rest ? `The opening${n.length > 1 ? ', s' : ' and s'}${rest.slice(1)}` : 'The opening'
}
/** What is said of the steps somebody had in 3D that a new version of the talk has no step for (lostScenes), '' for none. version: the one before. */
export const sayLost = (list, version) => {
  if (!list.length) return ''
  const one = list.length === 1
  return `${stepNames(list)} ${one ? 'is' : 'are'} no longer in 3D: no step of the new version shows the same notes.${version ? ` Version ${version} still has ${one ? 'it' : 'them'}.` : ''}`
}

/**
 * The view Previous or Next moves to from `view` (direction 'prev' | 'next'), or null when there is none (Next on the
 * last step, Previous on the cover). -1 is the cover before the first viewpoint (a deck that starts on the whole
 * slate); on a live deck (`live`) the cover is the first step, and -1 stands for it. A step that shows the same as the
 * step on screen (`same(a, b)`: the same frame, the same notes lit and hidden, the same words) is skipped, never shown
 * twice in a row, except that Next always reaches the last step (where the deck ends).
 */
export function viewAfter(view, direction, viewpoints, { live = false, same = () => false } = {}) {
  const count = viewpoints?.length || 0
  const lowest = live ? 0 : startView(viewpoints)
  const at = Math.max(view, lowest)
  const repeats = (k) => at >= 0 && same(viewpoints[k], viewpoints[at])
  if (direction === 'next') {
    let k = at + 1
    while (k < count && repeats(k)) k += 1
    // the steps left all repeat the one on screen: the last step all the same, so the deck still reaches its end
    // (its Restart; autoplay stops there) instead of Next doing nothing short of it
    if (k >= count) return at < count - 1 ? count - 1 : null
    return k
  }
  if (direction === 'prev') {
    if (at <= lowest) return null
    let k = at - 1
    while (k > lowest && repeats(k)) k -= 1
    return k
  }
  return null
}

/** Where a swipe on the stage cannot start: a smart component's board, its chips and links, or a field to write in. */
export const SWIPE_HELD = '[data-governed],[data-board-link],[data-board-layer],[data-board-scope],[data-board-chrome],foreignObject,input,textarea,select,[contenteditable="true"]'
/** A swipe across the stage: more than `dx` pixels across, less than `dy` up or down. */
export const SWIPE = Object.freeze({ dx: 60, dy: 40 })

/**
 * The step a swipe from `from` to `to` ({ x, y } in pixels) moves to: 'next' for a swipe to the left, 'prev' for one to
 * the right, or null (too short, too steep, or started on a board: `startedOnBoard`).
 */
export function swipeMove(from, to, { startedOnBoard = false } = {}) {
  if (!from || !to || startedOnBoard) return null
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (Math.abs(dx) <= SWIPE.dx || Math.abs(dy) >= SWIPE.dy) return null
  return dx < 0 ? 'next' : 'prev'
}

/**
 * What happens when a better plan arrives while a deck is being played (`view` on `viewpoints`):
 * at the start ('swap') it takes the deck's place unseen; past the start ('offer') the person is
 * never moved, and the plan is offered for them to use.
 */
export function planArrival(view, viewpoints) {
  return view <= startView(viewpoints) ? 'swap' : 'offer'
}

/** What the presenter's frame does around a talk's look (currentPresentation.deckLook). A styled deck fills the screen under a
 * floating bar. A talk on the live stage without a style (`stage`: smallTalk.mjs) keeps the bar over it, which its words
 * would meet, and its slate's own ink in both modes. */
export const frameOf = (look) => ({ immersive: Boolean(look && !look.stage), ownInk: Boolean(look?.stage) })
