// When finished designs are offered in place of one an agent would make (ui/components/design/talk.mjs ready). Small, for the page.
import { CREDIT_REFUSALS } from '../credit-refusals.mjs'

export const NO_AGENT = Object.freeze(['ai-unavailable', 'drafting-off'])
const usedUp = (error) => error?.details?.allowance === 'used-up' || ['ai-today', 'ai-month', 'balance'].includes(error?.error)
/** No agent here, one that did not answer, or an allowance used up. A guest asked to save their work first is asked that alone. */
export const readyFor = (error) => NO_AGENT.includes(error?.error) || error?.error === 'draft-unavailable' || usedUp(error) || CREDIT_REFUSALS.includes(error?.error)
/** Why, in the words before them. */
export const readyWhy = (error) => (NO_AGENT.includes(error?.error) ? 'The agent is not on for you here, so these are ready-made.' : usedUp(error) ? 'Your agent requests are used up for now. These are ready-made, and cost nothing.'
  : error?.error === 'draft-unavailable' ? 'The agent did not make one just now. These are ready-made, and cost nothing.' : 'These are ready-made, and cost nothing.')
