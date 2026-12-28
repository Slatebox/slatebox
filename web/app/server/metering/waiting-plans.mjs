// An infographic planned or previewed holds what it cost for up to 30 minutes, until it is used, discarded or given back
// (when-made.mjs). A request refused only because of that is told so: nothing of theirs is running, and nothing is used
// up. On the free agent allowance only the plan's request comes back: what it cost stays on the day, used or not
// (when-made.mjs), so a request that is short of money there is told it is spent. Pure.
import { route } from './policy.mjs'

export const WAITING_WORDS = 'Infographics you planned or previewed and have not used are still holding some of your agent use. Use one of them, or ask again later: what they hold comes back within about 30 minutes.'

const sum = (list, field) => list.reduce((n, one) => n + (field ? one[field] : 1), 0)

/** What a person's waiting plans hold that a request on this route could use: micro-dollars of cost, of charge on a balance. */
export const heldByPlans = (plans, { route: on, keys }) => sum(plans.filter((plan) => plan.route === on
  && (on === 'balance' ? plan.keys.wallet === keys.wallet : plan.keys.day === keys.day)), on === 'balance' ? 'chargeMicros' : 'costMicros')

/** What route() is given, as it would be with these plans' holds back. */
function withPlansBack(input, plans, { day, month }) {
  const { usage, wallets = {}, person, teamId } = input
  const today = (on) => plans.filter((plan) => plan.route === on && plan.keys.day === day)
  const wallet = (doc, key) => doc && { ...doc, heldMicros: Math.max(0, (doc.heldMicros || 0) - sum(plans.filter((plan) => plan.keys.wallet === key), 'chargeMicros')) }
  const credits = today('free'), free = today('allowance'), spent = sum(free, 'costMicros')
  return {
    ...input,
    usage: {
      ...usage,
      freeMicrosToday: (usage.freeMicrosToday || 0) - sum(credits, 'costMicros'), aiActionsToday: (usage.aiActionsToday || 0) - sum(credits.filter((plan) => plan.draft)),
      aiMicrosMonth: (usage.aiMicrosMonth || 0) - sum(plans.filter((plan) => plan.keys.month?.endsWith(`:${month}`)), 'costMicros'),
      ...(usage.agentToday && { agentToday: { ...usage.agentToday, uses: usage.agentToday.uses - sum(free.filter((plan) => plan.counted)), heldMicros: usage.agentToday.heldMicros - spent, spentMicros: (usage.agentToday.spentMicros || 0) + spent } }),
    },
    wallets: { ...wallets, personal: wallet(wallets.personal, `user:${person?.id}`), team: wallet(wallets.team, `org:${teamId}`) },
  }
}

/**
 * route(), and the reason in words when only the person's own waiting plans are in the way. plansOf(): when-made.mjs
 * waitingOf for this person. shortMicros: with allowanceTaken 'busy', how much more of the person's free day it needed
 * (agent-allowance.mjs). → route()'s decision
 */
export async function routeWithPlans(input, plansOf, { day, month, shortMicros = Infinity }) {
  const decision = route(input)
  if (decision.ok || input.kind !== 'ai' || !input.person || !input.usage) return decision
  const plans = await plansOf()
  if (!plans.length) return decision
  const busy = input.allowanceTaken === 'busy'
  const keys = { day: `user:${input.person.id}:${day}`, month }
  if (busy && heldByPlans(plans, { route: 'allowance', keys }) >= shortMicros) return route(withPlansBack({ ...input, allowanceTaken: 'part' }, plans, keys))
  // refused for their uses, credits or balance: whether it would start with the plans' holds back
  const taken = input.allowanceTaken === 'used-up' ? null : input.allowanceTaken
  return route(withPlansBack({ ...input, allowanceTaken: taken }, plans, keys)).ok ? waiting(decision) : decision
}
const waiting = ({ allowance: _used, limit: _limit, ...decision }) => ({ ...decision, message: WAITING_WORDS })
