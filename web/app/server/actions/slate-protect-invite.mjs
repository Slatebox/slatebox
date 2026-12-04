// A password and an end date on a slate's unlisted invitation link (server/link-protection), free
// for everyone. The Share dialog and an agent set them through this one action, with the rule the
// Share dialog follows for the link itself: the slate's owner, or the owner or a manager of its project.
import { defineAction } from './registry.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { PASSWORD_MAX, PASSWORD_MIN } from '../link-protection/guard.mjs'

export default defineAction({
  id: 'invites.protect',
  title: 'Protect link',
  description:
    'Set a link password or end date. Null removes. It is the slate\'s unlisted invitation link. Anyone opening the link then enters the password first; after the end date the link opens for nobody. People the sharing names, and the project\'s people, still open the slate. A new password signs out everyone who entered the old one.',
  toolset: 'safety',
  kind: 'write',
  scope: 'slates:share',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'PUT', path: '/slates/{shareId}/invite/protection', operationId: 'protectSlateInvite' } },
  idempotency: 'optional',
  // A repeat sets the same password and end date again; nothing is answered from a stored copy.
  replay: 'rerun',
  idempotent: true,
  // Taking a password or an end date off opens the link wider: held in a script for the person to agree.
  confirm: true,
  successStatus: 200,
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      password: {
        type: ['string', 'null'],
        maxLength: PASSWORD_MAX,
        writeOnly: true,
        description: `${PASSWORD_MIN} to ${PASSWORD_MAX} characters; null removes it; leave it out to keep the current one. Never shown again.`,
      },
      expiresAt: {
        type: ['string', 'null'],
        format: 'date-time',
        description: 'When the link stops working (ISO 8601, at most two years ahead); null removes it; leave it out to keep the current one.',
      },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      inviteId: { type: ['string', 'null'] },
      passwordProtected: { type: 'boolean' },
      expiresAt: { type: ['string', 'null'], description: 'When the link stops working, or null.' },
    },
    required: ['shareId', 'passwordProtected', 'expiresAt'],
  },
  failure: { code: 'invite_update_failed', message: 'The request could not be completed. Retry with the same key.' },
  tool: {
    name: 'protect_slate_invite',
    title: 'Password or end date on a slate link',
    description: 'Put a password or an end date on a slate\'s invitation link, or remove them (null). Turn the link on first with create_slate_invite.',
    // destructiveHint true (OpenAI plugin review follow-up, 2026-12-04): an end date or a new password takes access away
    // from everyone who already holds the link. The exec gate is unchanged.
    annotations: { destructiveHint: true },
  },
  handler: (principal, input, { deps }) => deps.linkProtection.protect(principal, input),
})
