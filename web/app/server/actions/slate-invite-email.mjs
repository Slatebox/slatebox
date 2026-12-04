// Invite by email (server/sharing/email-invites.mjs): the slate's owner emails someone the slate's invitation link
// with a role. A person's call (Share, Ask Slatebox's share card) sends on their click. A token's call (MCP
// invite_by_email, exec, the API) only asks: it answers status pending, and the owner sends or declines it from Ask
// Slatebox with invites.approveEmail / invites.declineEmail, which no token may call.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { slateTarget } from '../audit/action-specs.mjs'
import { inviteRole, shareIdInput } from './slate-schemas.mjs'

const INVITE_ID = { type: 'string', pattern: '^[A-Za-z0-9]{8,32}$', description: 'The pending invite, as invites.email answered it.' }
const STATUS = { type: 'string', enum: ['sent', 'pending', 'not_sent', 'declined'] }
const answer = {
  type: 'object',
  properties: {
    status: { ...STATUS, description: 'sent: emailed now. pending: waiting for the slate\'s owner to press Send in Slatebox; nothing was emailed. not_sent: no email went (reason says why).' },
    inviteId: { type: 'string' },
    shareId: { type: 'string' },
    email: { type: 'string' },
    role: inviteRole,
    url: { type: 'string', description: 'pending: where the owner sends it (the slate in Slatebox). sent: the link the email carried.' },
    reason: { type: 'string', enum: ['off', 'test-inbox', 'busy-sender', 'busy-address'] },
    message: { type: 'string' },
  },
  required: ['status'],
}

const serviceOf = (deps) => {
  if (!deps.emailInvites) throw problem(503, 'unavailable', 'Invite by email is not available on this server.')
  return deps.emailInvites
}
const call = async (fn) => {
  try {
    return await fn()
  } catch (error) {
    if (error?.status && error?.code && !(error.status >= 500)) throw problem(error.status, error.code, error.message)
    throw error
  }
}

export const invitesEmail = defineAction({
  id: 'invites.email',
  title: 'Invite by email',
  description:
    'Email someone a link to a slate you own, with a role (read, comment or edit): the slate\'s invitation link, as create_slate_invite turns on, so it also opens for anyone the email is passed to. From the app it sends at once. From a token it never sends: it answers status pending, and the slate\'s owner presses Send (or Don\'t send) on the slate in Slatebox. not_sent says why no email went (the server sends no mail, a test server, too many invites).',
  // a tool of its own, beside the link's password and end date (invites.protect): kept out of the exec description's
  // short list, which describe answers in full
  toolset: 'safety',
  kind: 'write',
  scope: 'slates:share',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/invite/email', operationId: 'inviteToSlateByEmail' } },
  idempotency: 'optional',
  replay: 'stored',
  // it reaches an outside address (an email), counted per account for every caller
  openWorld: true,
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      email: { type: 'string', minLength: 6, maxLength: 254, format: 'email', description: 'One address, like ana@example.com.' },
      role: inviteRole,
    },
    required: ['shareId', 'email', 'role'],
    additionalProperties: false,
  },
  output: answer,
  audit: { action: 'sharing.emailInvite', target: slateTarget, details: (input, output) => ({ role: input.role, mode: output?.status || 'unknown' }) },
  tool: { name: 'invite_by_email', title: 'Invite someone to a slate by email (the owner sends it)', description: 'Ask to email someone a link to a slate with a role. Nothing is emailed by this call: it waits as a card on the slate until its owner presses Send in Slatebox (status pending).' },
  handler: async (principal, input, { deps, idempotencyKey }) => ({ shareId: input.shareId, ...(await call(() => serviceOf(deps).request(principal, input, { idempotencyKey }))) }),
})

const ownerOnly = { toolset: 'sharing', principals: ['person'], mounts: { ddp: true } }

export const invitesApproveEmail = defineAction({
  ...ownerOnly,
  id: 'invites.approveEmail',
  title: 'Send an invite an agent asked for',
  description: 'The slate\'s owner sends a pending email invite (Send on its card in Ask Slatebox). Only the owner, from the app: no token approves an invite.',
  kind: 'write',
  openWorld: true,
  input: { type: 'object', properties: { inviteId: INVITE_ID }, required: ['inviteId'], additionalProperties: false },
  output: answer,
  audit: { action: 'sharing.emailInvite', target: slateTarget, details: (_input, output) => ({ role: output?.role || 'read', mode: output?.status ? `${output.status}, approved by the owner` : 'approved by the owner' }) },
  handler: async (principal, input, { deps }) => call(() => serviceOf(deps).approve(principal, input)),
})

export const invitesDeclineEmail = defineAction({
  ...ownerOnly,
  id: 'invites.declineEmail',
  title: 'Decline an invite an agent asked for',
  description: 'The slate\'s owner declines a pending email invite: nothing is sent.',
  kind: 'write',
  changesNoSlate: true,
  input: { type: 'object', properties: { inviteId: INVITE_ID }, required: ['inviteId'], additionalProperties: false },
  output: { type: 'object', properties: { inviteId: { type: 'string' }, shareId: { type: 'string' }, status: STATUS }, required: ['inviteId', 'status'] },
  audit: { off: 'nothing is sent or shared when an invite is declined' },
  handler: async (principal, input, { deps }) => call(() => serviceOf(deps).decline(principal, input)),
})

export const invitesPendingEmail = defineAction({
  ...ownerOnly,
  id: 'invites.pendingEmail',
  title: 'Invites waiting to be sent',
  description: 'The email invites agents asked for on a slate you own, waiting for your Send.',
  kind: 'read',
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: { invites: { type: 'array', items: { type: 'object', properties: { inviteId: { type: 'string' }, shareId: { type: 'string' }, email: { type: 'string' }, role: inviteRole, agentName: { type: 'string' }, createdAt: { type: 'number' } } } } },
    required: ['invites'],
  },
  handler: async (principal, input, { deps }) => call(() => serviceOf(deps).pending(principal, input)),
})

export default [invitesEmail, invitesApproveEmail, invitesDeclineEmail, invitesPendingEmail]
