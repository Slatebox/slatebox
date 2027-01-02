// Nested-slate navigation on every surface (MIT): the trail above a slate and what its linked slates are
// (trail.get), and a slate's parent (trail.setParent), the slate shown above it when it is opened on its own; a
// course's drill-in moments sit under their overview this way. The rules are in server/common/slate-trail.mjs; every
// step asks the caller's own "may this person open this slate" answer (deps.slateTrail.lookFor), so a trail never names
// a slate its reader could not open. The canvas calls these as Meteor methods of the same names (CONSTANTS.methods.slates.trail and .setParent). They have a
// namespace of their own, not slates.*: the exec description keeps every slates.* line whole and has no room left.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { sameTime } from './same-time.mjs'
import { trailAnswer, parentAllowed, validShareId } from '../common/slate-trail.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { slateTarget } from '../audit/action-specs.mjs'

const lookOf = (deps, principal, inPage = false) => {
  if (!deps.slateTrail?.lookFor) throw problem(501, 'not_available', 'Slate trails are not available on this server.')
  return deps.slateTrail.lookFor(principal, { inPage })
}
const entry = {
  type: 'object',
  properties: { shareId: { type: 'string' }, name: { type: 'string' }, level: { type: ['string', 'null'] } },
  required: ['shareId'],
}

export const slatesTrail = defineAction({
  id: 'trail.get',
  title: 'Slate trail',
  description:
    'Where a slate sits among nested slates: the slates above it (its parent, the parent\'s parent ...), top first and ending with this slate, as far as you may open them; and, for the linked slates you name (links: share ids its notes link to), whether each is open to you (with its name and level), not shared with you (never named), in your trash, or deleted. A slate you may not open answers an empty trail.',
  toolset: 'organize',
  kind: 'write',
  readOnly: true,
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/trail', operationId: 'getSlateTrail' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, links: { type: 'array', maxItems: 40, items: { type: 'string', maxLength: 64 }, description: 'Share ids of slates this slate links to.' } },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      trail: { type: 'array', items: entry, description: 'Top first, ending with this slate; empty when you may not open it.' },
      links: {
        type: 'array',
        items: { type: 'object', properties: { shareId: { type: 'string' }, state: { type: 'string', enum: ['open', 'none', 'trash', 'deleted'] }, name: { type: 'string' }, level: { type: ['string', 'null'] } }, required: ['shareId', 'state'] },
      },
    },
    required: ['trail', 'links'],
  },
  tool: { name: 'get_slate_trail', title: 'Read a slate\'s trail', description: 'Read the slates above a slate (its parents, top first) and whether the slates it links to are open to you.' },
  async handler(principal, input, { deps, inPage }) {
    if (!validShareId(input.shareId)) throw problem(400, 'invalid_request', 'A slate is named by its share id.')
    return trailAnswer(lookOf(deps, principal, inPage === true), { shareId: input.shareId, links: input.links || [] })
  },
})

export const slatesSetParent = defineAction({
  id: 'trail.setParent',
  title: 'Set a slate\'s parent',
  description:
    'Set the slate shown above this one when it is opened on its own (parent: a share id), or none (null): the trail at the top of the canvas walks up through it. A course\'s drill-in moments sit under their overview this way. The parent must be another slate you may open, never one below this slate (no loops). People who can edit the slate.',
  toolset: 'organize',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'PUT', path: '/slates/{shareId}/parent', operationId: 'setSlateParent' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, parent: { type: ['string', 'null'], maxLength: 64, description: 'The parent slate\'s share id, or null for none.' } },
    required: ['shareId', 'parent'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { ok: { type: 'boolean' }, shareId: { type: 'string' }, parent: { type: ['string', 'null'] } }, required: ['ok', 'shareId', 'parent'] },
  audit: { action: 'slate.parent_set', target: slateTarget, details: (input) => ({ to: input.parent || 'none' }) },
  tool: { name: 'set_slate_parent', title: 'Set a slate\'s parent', description: 'Nest a slate under another (the parent shown above it in the trail), or take it out (null).' },
  async handler(principal, input, { deps, inPage }) {
    const parent = input.parent ?? null
    if (!validShareId(input.shareId) || (parent !== null && !validShareId(parent))) throw problem(400, 'invalid-argument', 'A slate is named by its share id.')
    const look = lookOf(deps, principal, inPage === true), began = performance.now()
    const here = await look(input.shareId)
    if (!here?.edit) throw problem(here?.readable ? 403 : 404, here?.readable ? 'edit_role_required' : 'not_found', here?.readable ? 'Only people who can edit this slate can set its parent.' : 'Slate not found or unavailable.')
    const allowed = await parentAllowed(look, input.shareId, parent)
    if (!allowed) await sameTime(began)
    if (!allowed) throw problem(400, 'invalid-argument', 'That slate cannot be the parent: it is this slate, one below it, or not shared with you.')
    await deps.slateTrail.setParent(input.shareId, parent)
    return { ok: true, shareId: input.shareId, parent }
  },
})

export default [slatesTrail, slatesSetParent]
