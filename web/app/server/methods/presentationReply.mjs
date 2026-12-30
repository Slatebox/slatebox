// What a refinement of a presentation is told beside the person's words, and what it answers (presentations.js): the step on
// the screen, the agent's one sentence, and whether anything changed at all. Pure: no Meteor.
import { stepKey } from '../../imports/api/common/speaker-notes.mjs'
import { ownName, stepId } from '../../imports/api/common/step-ids.mjs'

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

/**
 * Where a step of an older version is in the newest one: by its lasting name (one a step only has from its place
 * says nothing), else as the one step there with the same notes.
 * -1 where it is not, or more than one could be it: then no step is named at all.
 */
export function placeNow(steps, step) {
  const only = (is) => { const at = (steps ?? []).findIndex(is); return at >= 0 && steps.findLastIndex(is) === at ? at : -1 }
  const id = ownName(step) || /^_/.test(stepId(step)) ? stepId(step) : '', key = step ? stepKey(step) : '', named = id ? only((one) => stepId(one) === id) : -1
  return named >= 0 || !key ? named : only((one) => stepKey(one) === key)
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
const all = ({ viewpoints, direction, name, description, said }) => JSON.stringify(seen([viewpoints, direction, String(name ?? '').trim(), String(description ?? '').trim(), said ?? []]))
/**
 * Whether two decks are the same to whoever has them: steps, notes, words, times, layouts, scenes and style ({ viewpoints,
 * direction }), the name, the description, and what is said on each step ({ said }: its speaker notes, one text a step).
 */
export const samePlan = (before, after) => Boolean(before?.viewpoints?.length)
  && all(before) === all(after)

/**
 * What differs of two decks (as samePlan has them) that play the same: 'Only the description was changed.', or null where they do
 * not. The agent often words the description anew, and says something of a step that is as it was.
 */
export function saidOfWords(before, after) {
  if (!samePlan({ ...before, name: '', description: '', said: [] }, { ...after, name: '', description: '', said: [] })) return null
  const read = (value) => (typeof value === 'string' ? value.trim() : value ?? ''), other = (key) => JSON.stringify(read(before[key])) !== JSON.stringify(read(after[key]))
  const list = [other('name') && 'the name', other('description') && 'the description', other('said') && 'the speaker notes'].filter(Boolean)
  const words = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]
  return words ? `Only ${words} ${list.length > 1 || other('said') ? 'were' : 'was'} changed.` : null
}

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
