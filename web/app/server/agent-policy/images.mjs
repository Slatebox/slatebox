// A team's agent policy for generated images (methods/stabilityai.js): the same checks a request to a model
// gets in req.js — the agent switch for the part, the provider and the person's own words (the prompt).
// A connection chosen for images is read by its address; the built-in image service is 'other' (it is not
// one of the providers a team ticks, so a team that lists providers allows it only with "any other").
import { agentPolicyRefusal, policyFeatureOf, POLICY_BLOCKED, providerOfRoute } from './hooks.mjs'

/** → null | { rule, reason, code: 'policy_blocked' } */
export async function imagePolicyRefusal(userId, { surface = 'images', route = null, prompts = [] } = {}) {
  if (typeof userId !== 'string' || !userId) return null
  const feature = policyFeatureOf(surface)
  const refusal = await agentPolicyRefusal(userId, {
    ...(feature && { feature }),
    surface,
    provider: route?.connection ? providerOfRoute(route) : 'other',
    text: (Array.isArray(prompts) ? prompts : []).filter((p) => typeof p === 'string').join('\n'),
  })
  return refusal ? { ...refusal, code: POLICY_BLOCKED } : null
}
