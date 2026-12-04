import { defineAction } from './registry.mjs'
import { tokenLike } from './principal.mjs'
import { inviteRole, ref, shareIdInput } from './slate-schemas.mjs'

export default defineAction({
  id: 'slates.issueInvite',
  title: 'Invite',
  description:
    'The registered owner turns on an unlisted invitation link. Changing its role keeps the address. Public slates are changed in the Share dialog. Anyone holding the address gets the role.',
  toolset: 'sharing',
  kind: 'write',
  scope: 'slates:share',
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/invite', operationId: 'createSlateInvite' } },
  idempotency: 'required',
  // A repeat is answered from the current link, never from a stored copy of an address
  // that may have been withdrawn since, so the core runs again and reads its receipt.
  replay: 'rerun',
  idempotent: true,
  openWorld: true,
  confirm: true,
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, role: inviteRole },
    required: ['shareId', 'role'],
    additionalProperties: false,
  },
  output: ref('Invitation'),
  failure: { code: 'invite_update_failed', message: 'The request could not be completed. Retry with the same key.' },
  // Hints for hosts (OpenAI plugin review, scanned 2026-11-30): destructiveHint true, because a
  // changed role applies at once to everyone who already holds the link (an edit role taken down to
  // view is lost access for them, a view role raised to edit lets every holder change the slate),
  // and turning the link on hands out access that is hard to take back once the address has been
  // passed on. Per OpenAI's guidelines access changes are destructive, and an undo does not make
  // them additive. openWorldHint true comes from openWorld above: anyone holding the link gets the
  // role, an open-ended set of people beyond the person's own account. The exec gate is unchanged
  // (confirm: true still holds the call for the person's yes; destructive stays unset).
  tool: { name: 'create_slate_invite', title: 'Invite people to a slate by link', description: 'Turn on an unlisted invitation link to a slate so teammates can join and collaborate live, or change the role it gives. Anyone holding the link gets that role.', annotations: { destructiveHint: true } },
  handler: (principal, input, { deps, idempotencyKey }) =>
    deps.manageInvite({
      token: tokenLike(principal),
      shareId: input.shareId,
      revoke: false,
      key: idempotencyKey,
      body: { role: input.role },
    }),
})
