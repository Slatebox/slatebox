// Team from a shared slate (server/teams/from-slate-core.mjs): two actions, one service.
//   team.togetherCard  the canvas's own ask (DDP only): whether the owner's one-time card shows now, and who is live; a
//                      guest who was invited from this slate gets their "Join <owner>'s team" card. Dismiss: never again.
//   team.fromSlate     add the people live on a slate to the owner's team (an invitation each: they join when they
//                      accept, a guest after signing up), and/or start a project with the slate. The card's buttons,
//                      Ask Slatebox ("add everyone here to my team", "make a project for this") and an outside agent
//                      (MCP team_from_slate, exec, POST /api/v1/slates/{shareId}/team) all call it. mode "preview" first.
// Owner only, and only the people live now. No identities from the growth funnel (growthTogether holds none).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { FromSlateProblem } from '../teams/from-slate-core.mjs'
import { inTeamOf } from '../teams/named-team.mjs'

const serviceOf = (deps) => {
  if (!deps.teamFromSlate) throw new Error('team.fromSlate: the actions need deps.teamFromSlate (server/teams/from-slate-meteor.js)')
  return deps.teamFromSlate
}
const asProblem = (error) => {
  if (error instanceof FromSlateProblem) throw problem(error.status, error.code, error.message)
  throw error
}

const personOut = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['member', 'guest'], description: 'member: a saved account. guest: a guest, shown as "Guest".' },
    name: { type: 'string', description: 'A member\'s name; "Guest" for a guest.' },
    state: { type: 'string', enum: ['invited', 'member', 'no-account'], description: 'After a save: invited (they join when they accept; a guest after signing up), member (already on the team) or no-account (a visitor with no account: ask them to sign up).' },
  },
  required: ['kind', 'name'],
}

export const teamTogetherCard = defineAction({
  id: 'team.togetherCard',
  title: 'Together card',
  description:
    'The canvas asks whether the slate owner\'s one-time card shows: when a second, different person is live on a slate the person owns, it says how many people worked on it together and lists who is live now (a member\'s name, "Guest" for a guest). Shown once per slate; step dismiss hides it for that slate for good. A guest invited from this slate gets view guest: the owner, the team and their invitation, which they accept after signing up.',
  toolset: 'team',
  kind: 'write',
  changesNoSlate: true,
  principals: ['person', 'guest'],
  mounts: { ddp: true },
  audit: { off: 'whether a card shows, and its dismissal: no team or slate change', agentWrite: false },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      step: { type: 'string', enum: ['check', 'dismiss'], default: 'check', description: 'check: whether the card shows now. dismiss: never again for this slate (the owner only).' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      view: { type: 'string', enum: ['owner', 'guest', 'none'] },
      reason: { type: ['string', 'null'] },
      count: { type: 'integer', minimum: 2 },
      people: { type: 'array', items: personOut },
      owner: { type: 'string' },
      team: { type: 'string' },
      invitationId: { type: 'string' },
      saved: { type: 'boolean' },
      addTeam: { type: 'boolean', description: 'view owner: false when Add to my team cannot work here (one team per person on this server, or no permission to invite); offer the project only.' },
      dismissed: { type: 'boolean' },
    },
  },
  async handler(principal, input, { deps }) {
    const service = serviceOf(deps)
    try {
      if (input.step === 'dismiss') return { view: 'none', ...(await service.dismiss(principal, input.shareId)) }
      return await service.card(principal, input.shareId)
    } catch (error) {
      return asProblem(error)
    }
  },
})

export const teamFromSlate = defineAction({
  id: 'team.fromSlate',
  title: 'Team from a shared slate',
  description:
    'Add the people live on a slate now to its owner\'s team, and keep the slate in a project. Each person gets an invitation in the app and joins only when they accept; a guest accepts after signing up. team (default true): invite everyone live; a person with no team yet gets one named after them. project (default false): start a project named after the slate and move the slate in (a slate already in a project stays there). Only the slate\'s owner may; only people live on the slate now are listed or invited, never Slatebox staff. mode "preview" saves nothing and answers who would be invited and the team and project names, to show before keeping; mode "save" sends the invitations and starts the project. 409 no_one_here when no one else is on the slate.',
  toolset: 'team',
  kind: 'write',
  scope: 'slates:share',
  alsoScopes: ['projects:write'],
  principals: ['person', 'agent'],
  // people join a team and a slate moves into a project: the person says yes first
  confirm: true,
  modes: ['save', 'preview'],
  idempotency: 'optional',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/team', operationId: 'teamFromSlate' } },
  audit: { off: 'each invitation records member.invited and the project records project.created', agentWrite: false },
  tool: { name: 'team_from_slate', title: 'Add the people on a slate to your team', description: 'Invite everyone live on one of the person\'s slates to their team (they join when they accept), and optionally start a project with the slate. Preview first (mode "preview"), then save.' },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      team: { type: 'boolean', default: true, description: 'Invite everyone live on the slate to the owner\'s team.' },
      project: { type: 'boolean', default: false, description: 'Start a project named after the slate and move the slate in.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      mode: { type: 'string', enum: ['save', 'preview'] },
      count: { type: 'integer', minimum: 1, description: 'People on the slate now, the owner included.' },
      people: { type: 'array', items: personOut },
      team: { type: ['object', 'null'], properties: { name: { type: 'string' }, make: { type: 'boolean' }, made: { type: 'boolean' }, canInvite: { type: 'boolean' } } },
      project: { type: ['object', 'null'], properties: { projectId: { type: 'string' }, name: { type: ['string', 'null'] }, made: { type: 'boolean' }, inProject: { type: 'boolean' } } },
    },
    required: ['shareId', 'mode', 'people'],
  },
  async handler(principal, input, ctx) {
    const { deps, mode } = ctx
    const service = serviceOf(deps)
    const options = { team: input.team !== false, project: input.project === true }
    if (!options.team && !options.project) throw problem(400, 'invalid_request', 'Choose team, project or both.')
    try {
      if (mode === 'preview') return { ...(await service.plan(principal, input.shareId, options)), mode: 'preview' }
      return { ...(await service.run(principal, input.shareId, { ...options, inTeam: inTeamOf(principal, ctx, { here: true }) })), mode: 'save' }
    } catch (error) {
      return asProblem(error)
    }
  },
})
