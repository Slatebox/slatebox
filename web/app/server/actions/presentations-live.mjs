// Presenting a slate live, for agents: what a person does with Present › "Present to everyone here".
// One session per slate, kept on the slate as livePresentation (server/methods/live-presentation.mjs):
// the deck everyone plays and the step everyone is on. The person's page calls the Meteor methods
// creativeSlates.startPresentation, movePresentation and endPresentation; these actions call the
// same core (commandLiveSession) with the same rule: only someone who may edit the slate leads it.
//
// An agent leads as its person (the token's account), with a control key of its own: the session's id
// is the digest of that account and the key, so neither the person's page nor another agent can move
// or end the agent's session, and the agent cannot move theirs. A session lapses two minutes after
// its last move; moving to the same step keeps it (the person's page does that every 40 seconds).
// Nothing here changes the slate's notes: presenting is not an edit of the slate.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { commandLiveSession, visibleLiveSession } from '../methods/live-presentation.mjs'
import { decksWithoutHidden } from '../methods/hidden-decks.mjs'
import { playedDeckOf } from './presentations.mjs'
import { stepFields } from '../../imports/api/common/presentation-lift.mjs'
import { hasOwnLook, smallSlate } from '../../imports/ui/components/presentations/smallTalk.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { openingOf, playsLive } from '../../imports/ui/components/presentations/presentationSteps.mjs'

// The core's refusals, as the API says them.
const REFUSALS = {
  unavailable: [404, 'not_found'],
  presenting: [409, 'already_presenting'],
  stale: [409, 'stale_session'],
  'invalid-presentation': [422, 'invalid_presentation'],
  'invalid-step': [400, 'invalid_step'],
}
const fail = (code, message) => {
  const [status, apiCode] = REFUSALS[code] || [400, 'invalid_request']
  return problem(status, apiCode, message)
}

const storesOf = (deps) => {
  if (!deps.liveSessions?.boards || !deps.liveSessions?.resolve) throw problem(503, 'unavailable', 'Presenting live is not available on this server.')
  return deps.liveSessions
}
const command = ({ deps, now }, principal, shareId, name, args) =>
  commandLiveSession({ ...storesOf(deps), fail, ...(now && { now }) }, principal.userId, shareId, name, args)

// The deck a follower plays, from the presentation the caller would play (their latest, else the
// slate's published one): its steps' notes and captions, and its style when it wears one.
// `slate`: the one it is a talk of, as stored: a talk of one or two notes plays on the live canvas too (smallTalk.mjs).
export function liveDeckFrom(row, slate = null) {
  const fieldsOf = stepFields(row?.viewpoints)
  const viewpoints = (Array.isArray(row?.viewpoints) ? row.viewpoints : []).map((point) => ({
    nodeIds: [point?.nodeIds ?? []].flat().filter((id) => typeof id === 'string' && id),
    narrative: typeof point?.narrative === 'string' ? point.narrative : '',
    ...(Number.isFinite(point?.duration) && { duration: point.duration }),
    ...fieldsOf(point),
  }))
  const style = row?.style || row?.deck?.style || null
  const direction = row?.direction || null
  // (without a style: whether the person's own Present plays it on the live canvas, liveDeckLook)
  const stage = hasOwnLook(row) || Boolean(slate && smallSlate(slate) && !slateBoards(slate).length)
  return { name: typeof row?.name === 'string' ? row.name : '', viewpoints, ...(style && direction ? { style, direction } : stage && { stage }) }
}

const session = {
  sessionId: { type: 'string', description: 'The live session: name it to move or end it.' },
  step: { type: 'integer', minimum: -1, description: 'The step everyone is on (0 is the first; -1 is the whole slate).' },
  revision: { type: 'integer', minimum: 0, description: 'The session\'s revision: send it with the next move or the end.' },
  expiresAt: { type: 'number', description: 'When the session lapses (ms since 1970) unless it is moved, or kept by moving to the same step.' },
}
const controlKey = { type: 'string', pattern: '^[a-f0-9]{64}$', description: 'The key presentations.live.start answered. Only its holder moves or ends the session.' }
const leading = {
  shareId: shareIdInput,
  sessionId: { type: 'string', minLength: 1, maxLength: 128 },
  controlKey,
  revision: { type: 'integer', minimum: 0 },
}
const presenting = { toolset: 'presenting', principals: ['agent'], kind: 'write', scope: 'slates:write', idempotency: 'optional', replay: 'stored', changesNoSlate: true }
const AUDIT = { off: 'presenting live changes no note of the slate; a token\'s call is recorded as agent.write' }

export const presentationsLiveStart = defineAction({
  ...presenting,
  id: 'presentations.live.start',
  title: 'Present a slate live',
  description:
    'Present a slate to everyone who has it open, as Present to everyone here does: they follow your presentation (your latest of the slate, else its published one; make one with presentations.create) step by step. Starts on the whole slate (step -1). Answers the session and its controlKey: keep both to move (presentations.live.move) and end it (presentations.live.end). The session lapses two minutes after its last move; moving to the same step keeps it. Only someone who may edit the slate presents it. 409 already_presenting while someone else presents it; 404 when the slate has no presentation.',
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/presentation/live', operationId: 'startLivePresentation' } },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: { ...session, controlKey: { type: 'string' }, steps: { type: 'integer', description: 'How many steps the presentation has.' }, opening: { type: 'integer', minimum: -1, description: 'The step people see counted as 0: 0, or -1 where that is the whole slate. Say "step 1" for the one after it.' } },
    required: ['sessionId', 'controlKey', 'step', 'revision', 'expiresAt', 'steps'],
  },
  load: loadSlate(true),
  audit: AUDIT,
  tool: { name: 'start_live_presentation', title: 'Present a slate live', description: 'Present a slate\'s presentation to everyone who has the slate open: they follow each step you move to. Keep the session id and key it answers.' },
  async handler(principal, input, ctx) {
    const deck = liveDeckFrom(await playedDeckOf(ctx.deps, input.shareId, principal, ctx.resource), ctx.resource)
    const started = await command(ctx, principal, input.shareId, 'start', { deck })
    return { ...started, steps: deck.viewpoints.length, opening: openingOf(deck.viewpoints, { live: playsLive(deck) }) }
  },
})

export const presentationsLiveMove = defineAction({
  ...presenting,
  id: 'presentations.live.move',
  title: 'Move a live presentation',
  description:
    'Move everyone in your live presentation to a step (0 is the first, -1 the whole slate). Moving to the step they are on keeps the session from lapsing. Send the revision the last start or move answered; 409 stale_session when the session moved on, ended or lapsed (read it with presentations.live.get), 400 invalid_step for a step the presentation does not have.',
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/presentation/live/move', operationId: 'moveLivePresentation' } },
  input: { type: 'object', properties: { ...leading, step: { type: 'integer', minimum: -1 } }, required: ['shareId', 'sessionId', 'controlKey', 'revision', 'step'], additionalProperties: false },
  output: { type: 'object', properties: session, required: ['sessionId', 'step', 'revision', 'expiresAt'] },
  load: loadSlate(true),
  audit: AUDIT,
  tool: { name: 'move_live_presentation', title: 'Move a live presentation', description: 'Move everyone in your live presentation to another step.' },
  handler: (principal, input, ctx) =>
    command(ctx, principal, input.shareId, 'move', { sessionId: input.sessionId, controlKey: input.controlKey, revision: input.revision, step: input.step }),
})

export const presentationsLiveEnd = defineAction({
  ...presenting,
  id: 'presentations.live.end',
  title: 'End a live presentation',
  description: 'End your live presentation: everyone following it goes back to the slate. Send the revision the last start or move answered (409 stale_session otherwise).',
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/presentation/live/end', operationId: 'endLivePresentation' } },
  input: { type: 'object', properties: leading, required: ['shareId', 'sessionId', 'controlKey', 'revision'], additionalProperties: false },
  output: { type: 'object', properties: { ended: { type: 'boolean' } }, required: ['ended'] },
  load: loadSlate(true),
  audit: AUDIT,
  tool: { name: 'end_live_presentation', title: 'End a live presentation', description: 'End your live presentation; everyone goes back to the slate.' },
  async handler(principal, input, ctx) {
    await command(ctx, principal, input.shareId, 'end', { sessionId: input.sessionId, controlKey: input.controlKey, revision: input.revision })
    return { ended: true }
  },
})

export const presentationsLiveGet = defineAction({
  id: 'presentations.live.get',
  title: 'Live presentation',
  description: 'Whether someone presents the slate live now, and where: the session, the step everyone is on, its revision, how many steps it has and when it lapses. live is null when nobody presents it. Never the control key.',
  toolset: 'presenting',
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/slates/{shareId}/presentation/live', operationId: 'getLivePresentation' } },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: { live: { type: ['object', 'null'], properties: { ...session, name: { type: 'string' }, steps: { type: 'integer' }, opening: { type: 'integer' } } } },
    required: ['live'],
  },
  load: loadSlate(false),
  tool: { name: 'get_live_presentation', title: 'Read a live presentation', description: 'See whether a slate is being presented live now, and which step everyone is on.' },
  async handler(principal, input, { deps, now }) {
    const access = await storesOf(deps).resolve(input.shareId, principal.userId)
    if (!access?.slateBase || !access.accessLevel) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    const live = visibleLiveSession(access.slateBase, now ? now() : Date.now())
    if (!live) return { live: null }
    const { deck: given, ...rest } = live
    // (its name may give away a note a board hides now: hidden-decks.mjs)
    const [deck] = access.canEdit ? [given] : decksWithoutHidden([given], deps.checkCopies ? await deps.checkCopies.start(access.slateBase) : access.slateBase)
    return { live: { ...rest, name: deck.name || '', steps: deck.viewpoints.length, opening: openingOf(deck.viewpoints, { live: playsLive(deck) }) } }
  },
})

export default [presentationsLiveStart, presentationsLiveMove, presentationsLiveEnd, presentationsLiveGet]
