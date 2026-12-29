// Where a team's agent policy meets the MIT app. The policy itself (what a team admin chooses, how it is
// stored and changed, who may change it) is enterprise/ code (enterprise/server/agent-policy), loaded where
// it is unlocked; the core never imports it. Enterprise fills this hook at start (setAgentPolicy); where it
// does not run every check answers null and nothing is refused.
//
// The core asks in these places, so a refusal reaches people and agents alike:
//   server/actions/registry.mjs   a token's write (API, CLI, MCP): ask { feature: 'outsideClients' }
//   server/methods/ai/ai-settings.js surfaceOffFor, before a part of Slatebox starts (voice included)
//   server/methods/ai/req.js       every request to a model: the part, the provider, the person's words
//                                  (a self-hosted operator's workshop model too)
//   server/methods/stabilityai.js  generated pictures (agent-policy/images.mjs): the part, the provider, the prompt
// and enterprise's own connector service asks for outside agents.
//
//   refusal(userId, ask) → null | { rule, reason }
//     ask: { feature?: one of POLICY_FEATURES, surface?, provider?, text?, actionId?, probe? }
//     rule is a fixed code (feature id, 'provider', 'phrase', 'server', 'outsideClients', 'unreadable'); reason
//     is the sentence the person or the agent reads. The enterprise side records each refusal in the team's
//     activity log (agent.blocked), except for a probe: a page asking whether to offer a part (voice.status)
//     is told no, but nothing was stopped, so nothing is logged.
//
// Fail closed: a policy that cannot be read (its store is down, the enterprise side throws) stops the
// request with POLICY_UNREADABLE rather than letting it through unchecked. Governance never silently
// disappears. Someone the policy cannot apply to (no team) is answered by the enterprise side as before.
import { problem } from '../actions/errors.mjs'
import { PRESET_IDS, presetForUrl } from '../ai-control/provider-presets.mjs'

export const POLICY_BLOCKED = 'policy_blocked'
// The agent features a team admin turns on or off. Recipes and Slatebox Live keep their own team switches.
export const POLICY_FEATURES = Object.freeze(['agent', 'presentations', 'voice', 'outsideAgents'])
// What a person or an agent reads when the team's policy could not be checked.
export const POLICY_UNREADABLE = 'Your team\'s agent policy couldn\'t be checked, so this agent request was stopped. Try again in a moment.'
export const unreadableRefusal = () => ({ rule: 'unreadable', reason: POLICY_UNREADABLE })

let impl = null

export function setAgentPolicy(next) {
  impl = next && typeof next.refusal === 'function' ? next : null
}

export const agentPolicyOn = () => Boolean(impl)

/**
 * The answer of the teams whose rules hold here, or null: the team of the slate the request is about (teams/working-on.mjs),
 * whoever asks, and the team the person's page shows. Never throws: a policy that cannot be read is
 * logged and stops the request (fail closed, rule 'unreadable').
 */
export async function agentPolicyRefusal(userId, ask = {}) {
  if (!impl) return null
  try {
    // nobody signed in is still held by the rules of the slate's team
    const answer = await impl.refusal(typeof userId === 'string' && userId ? userId : null, ask)
    return answer && typeof answer.reason === 'string' ? { rule: String(answer.rule || 'policy'), reason: answer.reason } : null
  } catch (error) {
    console.error('[agent-policy] could not be read; the request is stopped:', error?.message || error) // eslint-disable-line no-console
    return unreadableRefusal()
  }
}

/** The registry's error for a refusal: 403 policy_blocked with the reason, and the rule in details. */
export const policyProblem = (refusal) => problem(403, POLICY_BLOCKED, refusal.reason, { details: { rule: refusal.rule } })

/**
 * Which of a team's switches a part of Slatebox (an AI control surface) falls under. null: a part with a
 * switch of its own (recipes, Slatebox Live) or one only administrators run (tests, evals).
 */
export function policyFeatureOf(surface) {
  if (typeof surface !== 'string' || !surface) return 'agent'
  if (surface === 'presentation') return 'presentations'
  if (surface === 'voice' || surface.startsWith('voice.')) return 'voice'
  if (surface === 'connectors') return 'outsideAgents'
  if (surface === 'recipes' || surface.startsWith('recipes.') || surface.startsWith('call.') || surface === 'eval' || surface === 'admin.test') return null
  return 'agent'
}

/** The words a person typed in a request to a model: its user messages only, never Slatebox's own prompts. */
export function promptWords(prompts, max = 20000) {
  if (!Array.isArray(prompts)) return ''
  const parts = []
  for (const prompt of prompts) {
    if (!prompt || prompt.role !== 'user') continue
    const content = prompt.content
    if (typeof content === 'string') parts.push(content)
    else if (Array.isArray(content)) for (const piece of content) if (piece && typeof piece.text === 'string') parts.push(piece.text)
  }
  return parts.join('\n').slice(0, max)
}

/**
 * Whether a call is from an outside client: a person's access token or a connected app (API, CLI, MCP),
 * not Slatebox's own viewer app and not a script the person runs in the app (its principal is the person).
 */
export const isOutsideClient = (principal) => principal?.kind === 'agent' && Boolean(principal.tokenId) && !principal.firstParty

/** Which provider a model route sends to, as a provider preset id (a team's policy lists presets); null with no connection. */
export function providerOfRoute(route) {
  const connection = route?.connection
  if (!connection) return null
  const byUrl = presetForUrl(connection.baseUrl)?.id
  if (byUrl) return byUrl
  return PRESET_IDS.includes(connection.type) ? connection.type : 'other'
}

/** A self-hosted operator's workshop endpoint (req()'s second argument) as a route the policy reads: its address. */
export const workshopRoute = (workshop) => ({ connection: { baseUrl: typeof workshop?.endpoint === 'string' ? workshop.endpoint : '', type: workshop?.provider || 'other' } })
