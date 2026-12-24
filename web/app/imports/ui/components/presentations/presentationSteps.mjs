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

/** The steps with what the presenter wrote to say at each (`notes`, one string a step): such a step is like no other, also when another says the same words. */
export function withNotes(steps, notes) {
  if (!Array.isArray(steps) || !notes?.some?.(Boolean)) return steps
  return steps.map((step, k) => (step && notes[k] ? { ...step, speakerNotes: `${k}: ${notes[k]}` } : step))
}

/**
 * Whether Next and Previous stop at every step, alike or not: somebody presenting live (`live`), whose followers may see
 * a difference; and in a saved presentation of one's own while its speaker notes are open, to be read or written step by
 * step, or as long as nobody knows which steps have any (`notes` null: speaker-notes.mjs wordsAtSteps).
 */
export function stopsAtEvery({ live, authoring, presentationId, notes, notesOpen } = {}) {
  return Boolean(live) || Boolean(authoring && presentationId && (notesOpen || !notes))
}

/**
 * The view Previous or Next moves to from `view` (direction 'prev' | 'next'), or null when there is none (Next on the
 * last step, Previous on the cover). -1 is the cover before the first viewpoint (a deck that starts on the whole
 * slate); on a live deck (`live`) the cover is the first step, and -1 stands for it. A step that shows the same as the
 * step on screen (`same(a, b)`: the same frame, the same notes lit and hidden, the same words) is skipped, never shown
 * twice in a row, except that Next always reaches the last step (where the deck ends).
 * everyStep: nothing is skipped (stopsAtEvery). atFirst: Previous goes back over the steps Next stops at from the start,
 * past one that shows the same as the step on screen (the last step can: Next always reaches it).
 */
export function viewAfter(view, direction, viewpoints, { live = false, same: alike = () => false, everyStep = false, atFirst = false } = {}) {
  const same = everyStep ? () => false : alike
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
    if (atFirst) {
      const stops = [lowest]
      for (let k = lowest + 1; k < at; k += 1) if (!same(viewpoints[k], viewpoints[stops.at(-1)])) stops.push(k)
      while (stops.length > 1 && repeats(stops.at(-1))) stops.pop()
      return stops.at(-1)
    }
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
