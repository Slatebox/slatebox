// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A team's agent policy (Team settings › Agents & AI): what its admins let agents do for its members.
// Registered wherever enterprise code runs, whatever the invited agents' kill switch says: the policy
// also governs the app's own agent and members' access tokens. At start it fills the app's hook
// (web/app/server/agent-policy/hooks.mjs), so the registry, the model requests and voice ask it.
import { agentPolicyActions } from './actions.mjs'

export function registerAgentPolicy(api) {
  let started = null
  const running = () => {
    if (!started) throw Object.assign(new Error('The agent policy is starting. Try again in a moment.'), { status: 409, code: 'starting' })
    return started
  }
  api.addActions(agentPolicyActions(running))
  api.onStartup(async () => {
    const { startAgentPolicy } = await import('./meteor.js')
    started = startAgentPolicy()
  })
}
