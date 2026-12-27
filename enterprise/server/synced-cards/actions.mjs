// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Synced work cards as registry actions, on every surface (the canvas, /api/v1, exec, MCP, the CLI):
//   cards.bind  (bind_card)   a card on a board becomes a live Linear issue: one named, or a new one
//                             made from the card's words (an agent's new issue waits as a draft for a
//                             person); unbind ends it. People who may edit the slate, and their agents.
//   cards.sync  (sync_cards)  every bound card of the slate against its issue, both ways, now; dryRun
//                             says what would happen. statuses names a column's Linear status.
// Linear needs the caller's own Linear connection (linear.connect), free everywhere like every
// integration. The service: ./service.mjs.
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { loadSlate } from '/server/actions/slate-access.mjs'
import { shareIdInput, boardIdInput } from '/server/actions/slate-schemas.mjs'
import { CardSyncError } from './service.mjs'

const TOOLSET = 'cards'
const ref = { type: 'string', minLength: 1, maxLength: 200 }

// Who may: someone who may edit the slate (a signed-in page by the session's rule, a token by its account's role).
async function loadForEdit(principal, input, ctx) {
  if (principal.kind === 'person' || principal.kind === 'guest') {
    const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId)
    if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    if (!found.canEdit || principal.kind === 'guest') throw problem(403, 'edit_role_required', 'Only people who can edit this slate sync its cards. Save your account to connect Linear.')
    return found.slate
  }
  return loadSlate(true)(principal, input, ctx)
}

const asProblem = (error) => {
  if (error instanceof CardSyncError || error?.name === 'CardSyncError') return problem(error.status, error.code, error.message, error.details && { details: error.details })
  if (error?.name === 'SignInNeeded' || error?.code === 'needs_sign_in') return problem(409, 'linear_not_connected', 'Connect Linear again: Integrations › Linear.')
  if (error?.name === 'LinearRecipeError') return problem(error.status === 429 ? 429 : 502, `linear_${error.code}`, error.code === 'rate_limited' ? 'Linear asked Slatebox to slow down. Try again in a minute.' : 'Linear did not answer. Try again in a minute.')
  return error
}

const cardOut = {
  type: 'object',
  properties: {
    cardId: { type: 'string' }, boardId: { type: 'string' }, vendor: { type: 'string' },
    issueId: { type: ['string', 'null'] }, identifier: { type: ['string', 'null'], description: 'The issue, ENG-212.' }, url: { type: ['string', 'null'] },
    status: { type: ['string', 'null'], description: 'The issue\'s Linear status.' }, lane: { type: ['string', 'null'] },
    draft: { type: 'boolean', description: 'An agent\'s new issue, waiting for a person to make it.' },
    outcome: { type: 'string', description: 'sync: unchanged, push (Linear moved to the card\'s column), pull (the card moved to Linear\'s status), refused (the card was in a column with no status: moved back), held (a board rule kept it), gone, missing, draft, needs_sign_in, needs_access (the person who bound it can no longer edit this slate).' },
    yours: { type: 'boolean', description: 'Its moves reach Linear through your own connection.' }, conflict: { type: 'boolean' }, winner: { type: 'string', enum: ['card', 'tracker'] }, created: { type: 'boolean' }, said: { type: 'string' },
  },
  required: ['cardId', 'boardId', 'vendor'],
}

/** The actions, over a getter for the running service. */
export function syncedCardActions(service) {
  return [
    defineAction({
      id: 'cards.bind',
      title: 'Bind a card to an issue',
      description:
        'Binds a board card to a Linear issue, both ways. Anyone who can edit the slate moves the issue by moving the card, through the Linear connection of the person who bound it, and Linear\'s changes move the card. issue: its id (ENG-212) or link, onto the card named (card) or a new card in the column of its status. create: true makes a new issue from the card\'s words in team (a person\'s at once; an agent\'s waits as a draft until a person makes it). The card may then go only to columns with a Linear status. unbind: true ends it. Needs your Linear connection.',
      toolset: TOOLSET,
      kind: 'write',
      idempotency: 'optional',
      openWorld: true,
      scope: 'slates:write',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/cards/bind', operationId: 'bindCard' } },
      input: {
        type: 'object',
        properties: {
          shareId: shareIdInput, boardId: boardIdInput,
          card: { ...ref, description: 'The card: its id, or its words.' },
          issue: { ...ref, description: 'The Linear issue: ENG-212 or its link.' },
          create: { type: 'boolean', description: 'Make a new Linear issue from the card\'s words.' },
          title: { ...ref, description: 'create: the card\'s words as the person saw them. If the card says something else now, nothing is made.' },
          team: { ...ref, description: 'create: the Linear team (key, name or id); needed when you have more than one.' },
          unbind: { type: 'boolean', description: 'End the binding (the issue is untouched).' },
          vendor: { type: 'string', enum: ['linear'] },
        },
        required: ['shareId'],
        additionalProperties: false,
      },
      heldInputs: ['title'],
      output: { type: 'object', properties: { shareId: { type: 'string' }, unbound: { type: 'boolean' }, card: { anyOf: [cardOut, { type: 'null' }] } }, required: ['shareId', 'card'] },
      load: loadForEdit,
      audit: { inside: 'the synced cards service records cards.bound / cards.unbound (enterprise/server/synced-cards/service.mjs), and the save core each board save' },
      tool: { name: 'bind_card', title: 'Bind a card to a Linear issue', description: 'Make a card on a board a live Linear issue (two-way: moving the card moves the issue), or make a new issue from a card.' },
      handler: async (principal, input, { resource: slate }) => {
        try {
          return { status: 200, body: await service().bind(principal, input, { slate }) }
        } catch (error) {
          throw asProblem(error)
        }
      },
    }),
    defineAction({
      id: 'cards.sync',
      title: 'Sync bound cards',
      description:
        'Syncs bound cards with Linear now. A card moved to another column moves its issue to that column\'s status; an issue Linear moved moves its card; both moved since the last sync: the later change wins (the activity log says which). It also runs by itself when either side changes. statuses: { column: Linear status name } names a column\'s status for this board. dryRun: true says what would happen.',
      toolset: TOOLSET,
      kind: 'write',
      idempotency: 'optional',
      openWorld: true,
      scope: 'slates:write',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/cards/sync', operationId: 'syncCards' } },
      input: {
        type: 'object',
        properties: {
          shareId: shareIdInput, boardId: boardIdInput,
          statuses: { type: 'object', maxProperties: 8, additionalProperties: { type: ['string', 'null'], maxLength: 40 }, description: 'Column (name or id) → Linear status name; null clears.' },
          dryRun: { type: 'boolean' },
        },
        required: ['shareId'],
        additionalProperties: false,
      },
      output: {
        type: 'object',
        properties: { shareId: { type: 'string' }, dryRun: { type: 'boolean' }, pushed: { type: 'integer' }, pulled: { type: 'integer' }, conflicts: { type: 'integer' }, studentMovesWait: { type: 'boolean', description: 'On a class slate: cards moved by students go to Linear with the next change by somebody who teaches there.' }, cards: { type: 'array', items: cardOut } },
        required: ['shareId', 'pushed', 'pulled', 'conflicts', 'cards'],
      },
      load: loadForEdit,
      audit: { inside: 'the synced cards service records cards.synced and each cards.conflict (enterprise/server/synced-cards/service.mjs), and the save core each board save' },
      tool: { name: 'sync_cards', title: 'Sync cards with Linear', description: 'Sync a board\'s Linear-bound cards both ways now, or see what would change (dryRun).' },
      handler: async (principal, input, { resource: slate }) => {
        try {
          return { status: 200, body: await service().sync(principal, input, { slate }) }
        } catch (error) {
          throw asProblem(error)
        }
      },
    }),
  ]
}
