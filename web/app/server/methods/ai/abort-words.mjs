// What a person reads when a model did not answer (req.js answers { abort, abortMessage, chosen, chosenLabel, ... }).
// Someone who chose their own model, or their team's, is told which one and what it could not do: they can change it.
// Anyone else is on this server's model: its name and "choose another model in your AI settings" are nothing they can act
// on (sentence test, 2026-12-21: "a menu for our anniversary dinner" was answered with a model's name and its tool-calling
// support), so the caller says plainly what happened and what to do instead. An administrator still finds the model and
// the reason on the call's own record. Pure.

/** Whether the person, or their team, chose the model that answered. */
export const choseTheirModel = (answer) => /^(?:me|team)(?::|$)/.test(String(answer?.chosen ?? ''))

/** The answer's own words where this person can act on them, else ''. */
export function abortWords(answer) {
  if (!answer?.abort || typeof answer.abortMessage !== 'string') return ''
  if (answer.disabled) return answer.abortMessage
  if (answer.chosenLabel && !choseTheirModel(answer)) return ''
  return answer.capability || answer.unusable ? answer.abortMessage : ''
}
