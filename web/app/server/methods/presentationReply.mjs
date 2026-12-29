// What a refinement of a presentation is told beside the person's words, and what it answers (presentations.js): the step on
// the screen, the agent's one sentence, and whether anything changed at all. Pure: no Meteor.

/** Said first wherever nothing came of it: the agent's own sentence may be in another language, or not plain enough. */
export const NOTHING_CHANGED = 'Nothing was changed.'
const CHANGED = 'The presentation is changed.', SAME = `${NOTHING_CHANGED} Slatebox found no way to do that here. Say it another way, or press Edit step.`
const REPLY_MAX = 240, NOTES_MAX = 60

/**
 * The step on the screen as the planner is told it, a JSON string: its number and the last one's as the presenter's counter
 * shows them, its layout and its notes (their ids: the planner has their words, and a hidden one's are never repeated here).
 * → null where there is no such step.
 */
export function stepOnScreen(steps, at) {
  const step = Number.isInteger(at) && at >= 0 ? steps?.[at] : null
  return step ? JSON.stringify({ step: at, of: steps.length - 1, layout: step.layout ?? 'group', notes: [step.nodeIds ?? []].flat().slice(0, NOTES_MAX).map(String) }) : null
}

/** The agent's sentence to the person: one line, never longer than fits where it is shown. '' when it wrote none. */
export function replyOf(raw) {
  const text = typeof raw?.reply === 'string' ? raw.reply.replace(/\s+/g, ' ').trim() : ''
  return text.length > REPLY_MAX ? `${text.slice(0, REPLY_MAX - 2).replace(/\s+\S*$/, '')} …` : text
}
export const saidOfChange = (raw) => replyOf(raw) || CHANGED
/** cannot: the agent itself said so. Where it said it did something and the plan is the one there was, its sentence is not true and is left out. */
export const saidOfNone = (raw, cannot) => (cannot && replyOf(raw) ? `${NOTHING_CHANGED} ${replyOf(raw)}` : SAME)

// What nobody sees of a step: its lasting name. A picture counts by being there: which one is found for it is not the planner's.
const UNSEEN = new Set(['sid', 'quality']), PICTURE = new Set(['image', 'cover'])
function seen(value) {
  if (Array.isArray(value)) return value.map(seen)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().filter((key) => !UNSEEN.has(key))
    .map((key) => [key, PICTURE.has(key) ? Boolean(value[key]) : seen(value[key])])
    .filter(([, one]) => one !== undefined && one !== null && one !== '' && one !== false && !(Array.isArray(one) && !one.length)))
}
/** Whether two decks ({ viewpoints, direction }) play the same: steps, notes, words, times, layouts, scenes and style. */
export const samePlan = (before, after) => Boolean(before?.viewpoints?.length)
  && JSON.stringify(seen([before.viewpoints, before.direction])) === JSON.stringify(seen([after.viewpoints, after.direction]))

class NothingMade extends Error { constructor(result) { super('nothing made'); this.result = result } }
/**
 * The counted request of a refinement (runAIAction), which costs the person nothing where nothing came of it: its charges wait
 * until the plan is there and is another one than before; with none, Slatebox pays and the day's use goes back. The day has a
 * few of those (design/meteor.js freeTries, one count for everything somebody has made); past them it counts as any request.
 * deps: { hold(), settle(made), tries() → { count(userId), add(userId), most() }, overspent() }
 */
export const freeWhenNothingMade = (counted, userId, { hold, settle, tries, overspent }) => (fn) => counted(async () => {
  const day = await tries().catch(() => null)
  const free = day && await Promise.all([day.count(userId), overspent()]).then(([count, over]) => count < day.most() && !over, () => false)
  if (!free || !hold()) return fn()
  let made = false, result = null
  try {
    result = await fn()
    made = !result?.unchanged
  } finally {
    await settle(made)
    if (!made) await day.add(userId).catch(() => {})
  }
  if (!made) throw new NothingMade(result)
  return result
}).catch((error) => { if (error instanceof NothingMade) return error.result; throw error })
