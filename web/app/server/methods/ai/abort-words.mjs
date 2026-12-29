// What a person reads when a model did not answer (req.js answers { abort, abortMessage, chosen, chosenLabel, ... }).
// Someone who chose their own model, or their team's, is told which one and what it could not do: they can change it.
// Anyone else is on this server's model: its name and "choose another model in your AI settings" are nothing they can act
// on (sentence test, 2026-12-21: "a menu for our anniversary dinner" was answered with a model's name and its tool-calling
// support), so the caller says plainly what happened and what to do instead. An administrator still finds the model and
// the reason on the call's own record. Pure.
import { agentOutWords, turnedDownWords } from '../../../imports/api/common/agent-out-words.mjs'

/** Whether the person, or their team, chose the model that answered. */
export const choseTheirModel = (answer) => /^(?:me|team)(?::|$)/.test(String(answer?.chosen ?? ''))

/** The answer's own words where this person can act on them, else ''. */
export function abortWords(answer) {
  if (!answer?.abort || typeof answer.abortMessage !== 'string') return ''
  if (answer.disabled) return answer.abortMessage
  if (answer.chosenLabel && !choseTheirModel(answer)) return ''
  return answer.capability || answer.unusable ? answer.abortMessage : ''
}

// Statuses that are about the request itself: a filter's no, a file it can't take, too much of it.
const ABOUT_THE_REQUEST = new Set([400, 413, 415, 422])
/** Whether the model's service read the request and would not take it (req.js turnedDown: the status it answered with). */
export const turnedDown = (answer) => Boolean(answer?.abort && answer.failure === 'other' && ABOUT_THE_REQUEST.has(answer.turnedDown))

/**
 * Whether no answer came through a fault of ours: the service failed or could not be reached, or the time was up. Not when
 * something was decided (a part turned off, a limit, a model that cannot do this, a request it would not take) or an answer
 * came that could not be used.
 */
export function agentOut(answer) {
  if (!answer) return true
  if (!answer.abort || answer.disabled || answer.capability || answer.unusable || answer.overBudget || answer.cancelled || answer.refusal || answer.rejected || answer.shape || answer.cut || turnedDown(answer)) return false
  return answer.deadline === true || answer.failure === 'infra' || answer.failure === 'other' || (!answer.failure && !answer.abortMessage)
}

/** What the person reads then, or of a request that was turned down (agent-out-words.mjs), a model they chose by its name; else ''. words: whether they typed any. */
export function outWords(answer, { words = true } = {}) {
  const say = agentOut(answer) ? agentOutWords : turnedDown(answer) ? turnedDownWords : null
  return say ? say({ words, who: choseTheirModel(answer) ? answer.chosenLabel : '' }) : ''
}
