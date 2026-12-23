// What the ideas bar shows, from the viewer's view of the private round (ideas.forSlate, the same view
// ideas.get gives a token). Pure, so the bar and its tests read the same. The rules themselves are
// imports/api/common/private-ideas.mjs: the bar only asks them.
import { IDEA_LIMITS, plainWords } from '../../../api/common/private-ideas.mjs'

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** The bar: whether it shows, its lines and the controls this viewer has. setup: "Private ideas" was opened. */
export function ideasModel(view, { setup = false } = {}) {
  const round = view?.round || null
  const canRun = Boolean(view?.canRun)
  const canWrite = Boolean(view?.canWrite)
  const show = Boolean(round || (setup && canRun))
  const out = { show, canRun, canWrite, setup: Boolean(setup && canRun), round: null }
  if (!round) return out
  const status = round.status
  out.round = {
    status,
    title: status === 'revealed' ? 'Ideas revealed' : 'Private ideas',
    prompt: round.prompt || '',
    rules: round.rules || [],
    turnout: status === 'revealed'
      ? `${plural(round.ideas, 'idea')} from ${plural(round.people, 'person', 'people')}, on the slate as notes.`
      : `${plural(round.ideas, 'idea')} from ${plural(round.people, 'person', 'people')} so far.`,
    mine: status === 'open' && canWrite ? round.mine || [] : [],
    left: status === 'open' && canWrite ? round.left : 0,
    canAdd: status === 'open' && canWrite && round.left > 0,
    revealing: status === 'revealing',
    canReveal: canRun && status === 'open',
    canCluster: canRun && view?.canAsk !== false && status === 'revealed' && round.ideas > 0 && !round.clusterTaskId,
    clusterAsked: Boolean(round.clusterTaskId),
  }
  return out
}

/** The idea as it will be sent, or '' when there is nothing to send. */
export const ideaText = (text) => plainWords(text, IDEA_LIMITS.text)

/** ideas.start's input from the setup. */
export function startInput({ prompt = '', anonymous = true } = {}) {
  const words = plainWords(prompt, IDEA_LIMITS.prompt)
  return { ...(words && { prompt: words }), anonymous: anonymous !== false }
}
