// When finished designs are offered in place of one an agent would make (ui/components/design/talk.mjs ready). Small, for the page.
import { CREDIT_REFUSALS } from '../credit-refusals.mjs'

export const NO_AGENT = Object.freeze(['ai-unavailable', 'drafting-off'])
const usedUp = (error) => error?.details?.allowance === 'used-up' || ['ai-today', 'ai-month', 'balance'].includes(error?.error)
/** Too many designs came to nothing today, so the agent makes no new one (server/metering/unmade-limit.mjs designsPausedWords). */
export const designsPaused = (error) => error?.error === 'nothing-made-limit' && error.details?.paused === 'designs'
/** No agent here, one that did not answer, an allowance used up, or new designs paused. A guest asked to save their work first is asked that alone. */
export const readyFor = (error) => NO_AGENT.includes(error?.error) || error?.error === 'draft-unavailable' || usedUp(error) || designsPaused(error) || CREDIT_REFUSALS.includes(error?.error)
/** Why, in the words before them. */
export const readyWhy = (error) => (NO_AGENT.includes(error?.error) ? 'The agent is not on for you here, so these are ready-made.' : usedUp(error) ? 'Your agent requests are used up for now. These are ready-made, and cost nothing.'
  : designsPaused(error) ? `${error.reason} These are ready-made, and cost nothing.`
  : error?.error === 'draft-unavailable' ? 'The agent did not make one just now. These are ready-made, and cost nothing.' : 'These are ready-made, and cost nothing.')
