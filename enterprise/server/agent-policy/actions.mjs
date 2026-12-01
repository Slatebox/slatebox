// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// teamAgentPolicy.get and teamAgentPolicy.set: a Meteor method for Team settings › Agents & AI, and
// GET/PUT /api/v1/teams/{orgId}/agent-policy, an exec call and an MCP tool (get_team_agent_policy,
// set_team_agent_policy), with the same checks (service.mjs). Any member reads it, so people and their
// agents can see why something was refused (policy_blocked); only a team owner or admin changes it, and
// through a token only with ai:admin, never while the policy keeps tokens to reading.
import { defineAction } from '/server/actions/registry.mjs'
import { CLIENT_MODES, POLICY_LIMITS, POLICY_PROVIDERS } from '../../common/agent-policy.mjs'

const orgId = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' }
const policySchema = {
  type: 'object',
  description: 'Fields left out take their defaults (everything on, tokens may write, any provider, no blocked phrases).',
  properties: {
    agent: { type: 'boolean', description: 'The agent in the app: Ask Slatebox, drafts, edits, the interview.' },
    presentations: { type: 'boolean', description: 'The agent planning and styling presentations.' },
    voice: { type: 'boolean', description: 'Talking with the agent.' },
    outsideAgents: { type: 'boolean', description: 'Inviting outside agents (MCP servers) onto slates and asking them.' },
    servers: {
      type: 'object',
      description: 'With only true, outside agents from these hosts or https addresses only.',
      properties: {
        only: { type: 'boolean' },
        allowed: { type: 'array', maxItems: POLICY_LIMITS.servers, items: { type: 'string', maxLength: POLICY_LIMITS.serverChars } },
      },
      additionalProperties: false,
    },
    outsideClients: { type: 'string', enum: [...CLIENT_MODES], description: 'What members\' access tokens (API, CLI, MCP clients) may do: write, or read only.' },
    providers: { type: 'array', maxItems: POLICY_LIMITS.providers, items: { type: 'string', enum: [...POLICY_PROVIDERS] }, description: 'Model providers requests may go to; empty for any.' },
    phrases: { type: 'array', maxItems: POLICY_LIMITS.phrases, items: { type: 'string', maxLength: POLICY_LIMITS.phraseChars }, description: 'Words or phrases no request to a model may carry.' },
  },
  additionalProperties: false,
}
const view = {
  type: 'object',
  description: 'The team\'s agent policy, whether this team can change it here (Business on Slatebox Cloud), and whether you can.',
  properties: {
    orgId: { type: 'string' },
    policy: { type: 'object' },
    available: { type: 'boolean' },
    cloud: { type: 'boolean' },
    canChange: { type: 'boolean' },
    providers: { type: 'array', items: { type: 'string' } },
    limits: { type: 'object' },
    updatedAt: { type: 'string' },
  },
  required: ['orgId', 'policy', 'available', 'canChange'],
}
const failure = { code: 'agent_policy_failed', message: 'The agent policy could not be saved. Try again.' }
const base = { toolset: 'team', principals: ['person', 'agent'], failure }

/** The actions, over a getter for the running policy service (set at server start). */
export function agentPolicyActions(service) {
  const call = (name) => async (principal, input) => ({ status: 200, body: await service()[name](principal, input) })
  return [
    defineAction({
      ...base,
      id: 'teamAgentPolicy.get',
      title: 'Read a team\'s agent policy',
      description: 'What a team lets agents do for its members: agent features on or off, allowed outside agents, whether access tokens may write, allowed model providers and blocked phrases. Members of the team.',
      kind: 'read',
      mounts: { ddp: true, http: { method: 'GET', path: '/teams/{orgId}/agent-policy', operationId: 'getTeamAgentPolicy' } },
      tool: { name: 'get_team_agent_policy', title: 'Read the team agent policy', description: 'See what your team lets agents do, and why a call was refused with policy_blocked.' },
      input: { type: 'object', properties: { orgId }, required: ['orgId'], additionalProperties: false },
      output: view,
      handler: call('get'),
    }),
    defineAction({
      ...base,
      id: 'teamAgentPolicy.set',
      title: 'Set a team\'s agent policy',
      description: 'Replace a team\'s agent policy (fields left out take their defaults). Team owners and admins; on Slatebox Cloud a Business team. Recorded in the activity log.',
      kind: 'write',
      scope: 'ai:admin',
      idempotency: 'optional',
      idempotent: true,
      confirm: true,
      successStatus: 200,
      mounts: { ddp: true, http: { method: 'PUT', path: '/teams/{orgId}/agent-policy', operationId: 'setTeamAgentPolicy' } },
      tool: { name: 'set_team_agent_policy', title: 'Set the team agent policy', description: 'Change what your team lets agents do. Team admins only.' },
      input: { type: 'object', properties: { orgId, policy: policySchema }, required: ['orgId', 'policy'], additionalProperties: false },
      output: view,
      audit: { inside: 'the agent policy service records team.agentPolicyChanged (enterprise/server/agent-policy/service.mjs)' },
      handler: call('set'),
    }),
  ]
}
