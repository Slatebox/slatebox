import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'

export default defineAction({
  id: 'account.get',
  title: 'Account',
  description:
    'Your name, address and whether it is verified, team and claims, agent drafting access, what is included this month (ai.included, null on a server with no meter), the agent requests left today in the daily allowance and when it starts again (ai.agentAllowance: left, perDay, resetsAt; null with no meter or with the included amount), whether you have Slatebox Pro (ai.pro, null without it), the token you called with, and the addresses where you change what a token may not (profile, and Credits for Slatebox Pro and top-ups). Getting Pro or topping up is done by a person in the app, never through a token: links.pay opens Credits with its pay sheet (Get Pro, or Your Pro once they have it) and links.topUp opens a top-up there. A verified teacher or staff member has everything in Slatebox Pro at no cost (educator.active): their links carry no pay or top-up, and past the month\'s amount only their own key works. education is null on a self-hosted instance, and educator.available is false there.',
  toolset: 'account',
  kind: 'read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/me', operationId: 'getAccount' } },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      name: { type: 'string' },
      email: { type: ['string', 'null'] },
      emailVerified: { type: 'boolean' },
      team: { type: ['object', 'null'] },
      education: { type: ['string', 'null'], enum: ['none', 'requested', 'certified', null], description: 'Kept for older clients: certified while educator.active, requested while a check is pending or in review.' },
      educator: {
        type: 'object',
        description: 'Slatebox Pro at no cost for verified teachers and staff: available (false on a self-hosted instance), status (none, pending, review, verified, denied, revoked, lapsed), active, track (k12 or higher-ed), domain (the school\'s), source, verifiedOn, renewsBy, inGrace, and allowance (pro while active).',
      },
      ai: { type: 'object' },
      token: { type: ['object', 'null'] },
      links: { type: 'object' },
    },
    required: ['id', 'name', 'ai', 'links'],
  },
  tool: { name: 'get_account', title: 'Read your account', description: 'Read the person\'s Slatebox account: name, team, what they can use, the agent requests left today and whether the Slatebox agent can draft for them.' },
  async handler(principal, _input, { deps }) {
    const account = await deps.accounts.summary(principal)
    if (!account) throw problem(404, 'not_found', 'This account no longer exists.')
    return account
  },
})
