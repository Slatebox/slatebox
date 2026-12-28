// Whom a team has invited and who has not answered yet (Team, the rows "Invited"): see them, send one again, take one back.
// For the team the person is in now, with the rights the team page asks for; a token only where that is the team it was made in. A new address and an account that existed are one
// kind of row with one answer (server/teams/invited-rows.mjs), so nobody learns here which it is. The work: methods/users.js.
import { defineAction } from './registry.mjs'

const invitationId = { type: 'string', pattern: '^[A-Za-z0-9]{1,40}$', description: 'From teamInvitations.list.' }
const input = { type: 'object', properties: { invitationId }, required: ['invitationId'], additionalProperties: false }
const common = { toolset: 'team', scope: 'team:invites', principals: ['person', 'agent'], heldTool: true }

const list = defineAction({
  ...common,
  id: 'teamInvitations.list',
  title: 'Open team invitations',
  description: 'Everyone invited to the person\'s current team who has not answered yet: the name and address as they were typed. For whoever may see the team\'s people.',
  words: 'who was invited to the team, open or pending team invitations not answered yet',
  kind: 'read',
  mounts: { ddp: true, http: { method: 'GET', path: '/team/invitations', operationId: 'listTeamInvitations' } },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      invitations: {
        type: 'array',
        items: {
          type: 'object',
          properties: { invitationId: { type: 'string' }, email: { type: 'string' }, firstName: { type: 'string' }, lastName: { type: 'string' } },
          required: ['invitationId', 'email'],
        },
      },
    },
    required: ['invitations'],
  },
  tool: { name: 'list_team_invitations', title: 'List open team invitations', description: 'List everyone invited to the person\'s current team who has not answered yet, with the name and address as they were typed.' },
  handler: (principal, _input, { deps }) => deps.teamInvitations.list(principal),
})

const resend = defineAction({
  ...common,
  id: 'teamInvitations.resend',
  title: 'Resend a team invitation',
  description: 'Emails one open team invitation again. For a team inviter; the server must be able to send email.',
  words: 'send a team invitation again, remind somebody invited',
  kind: 'write',
  // an email goes to somebody: an agent's request waits for a yes
  confirm: true,
  openWorld: true,
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/team/invitations/{invitationId}/resend', operationId: 'resendTeamInvitation' } },
  input,
  output: { type: 'object', properties: { invitationId: { type: 'string' }, sent: { const: true } }, required: ['invitationId', 'sent'] },
  tool: { name: 'resend_team_invitation', title: 'Resend a team invitation', description: 'Email one open team invitation again, once the person has agreed. invitationId comes from list_team_invitations.' },
  handler: (principal, { invitationId: id }, { deps }) => deps.teamInvitations.resend(principal, id),
})

const takeBack = defineAction({
  ...common,
  id: 'teamInvitations.takeBack',
  title: 'Take back a team invitation',
  description: 'Ends one open team invitation: its link and email no longer let anybody into the team. For somebody who may remove people from the team.',
  words: 'cancel withdraw a team invitation, uninvite somebody',
  kind: 'write',
  destructive: true,
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/team/invitations/{invitationId}/take-back', operationId: 'takeBackTeamInvitation' } },
  input,
  output: { type: 'object', properties: { invitationId: { type: 'string' }, takenBack: { const: true } }, required: ['invitationId', 'takenBack'] },
  tool: { name: 'take_back_team_invitation', title: 'Take back a team invitation', description: 'End one open team invitation, once the person has agreed. invitationId comes from list_team_invitations.' },
  handler: (principal, { invitationId: id }, { deps }) => deps.teamInvitations.takeBack(principal, id),
})

export default [list, resend, takeBack]
