// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Meteor side of synced work cards (service.mjs): its two collections (syncedCards: one row per
// bound card; syncedCardBoards: a board's chosen column statuses), the board saves through the app's
// own registry (slates.applyOperations workshop_edits, with the caller's session rights, or the
// binding person's when nobody is present: "Linear sync · runs for Ana"), the board's move log
// (slateEvents), Linear's API as the person who bound each card (the vault, Linear's hosts only),
// and the two things it hears: Linear's verified webhook (vendors/linear setLinearIssueListener) and
// a person's save of a slate with bound cards (recipes-hooks.mjs syncedCardsSaved).
// Started by startConnectors (../meteor.js), so it runs where Linear does.
/* eslint-disable no-console */
import { Mongo } from 'meteor/mongo'
import { createAppRegistry } from '/server/actions/index.mjs'
import { deps, idempotency } from '/server/actions/mount'
import { sessionAuthorization } from '/server/exec/conversation.mjs'
import { resolvePresentationSlate } from '/server/methods/creative-slates'
import { SlateEvents } from '/server/slate-save.js'
import { readMoveLog } from '/server/workshop-move-log.mjs'
import { audit, auditContext } from '/server/audit/recorder.mjs'
import { classSlates, savesQuietly } from '/server/classroom/outside-apps-meteor'
import { setSyncedCardsHook } from '/server/recipes-hooks.mjs'
import { Slates } from '/imports/api/common/models'
import { slateBoards } from '/imports/api/common/slate-boards.mjs'
import { createHash } from 'node:crypto'
import { createLinearRecipeSession } from '../recipes/vendors/linear/session.mjs'
import { setLinearIssueListener } from '../recipes/vendors/linear/index.mjs'
import { LINEAR_ADDRESS } from '../linear/linear.mjs'
import { SYNC_TOKEN_ID, createSyncedCards } from './service.mjs'
import { OWN_SAVE, ownSaveAction } from './own-save.mjs'
import { nameOnBoard } from '/server/roster/board-names-meteor.js'

const Bindings = new Mongo.Collection('syncedCards')
const Boards = new Mongo.Collection('syncedCardBoards')
const SLATE_FIELDS = { _id: 1, shareId: 1, userId: 1, orgId: 1, projectId: 1, creative: 1, boards: 1, boardSeq: 1, boardsRevision: 1, options: 1, nodes: 1 }

const apply = createAppRegistry().get('slates.applyOperations')
const registry = createAppRegistry({
  extraActions: [ownSaveAction(apply)],
  deps: { ...deps, authorizeTokenForSlate: async (token, shareId, write = false) => sessionAuthorization(await resolvePresentationSlate(shareId, token.userId), token.userId, write) },
  idempotency,
  limiter: null, // a person's own call was limited at its door; a sync with nobody present is bounded by Linear's deliveries and the debounce
})

const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16)

export function startSyncedCards({ vault, linear: { fetch, accounts } }) {
  const raw = { bindings: Bindings.rawCollection(), boards: Boards.rawCollection() }
  raw.bindings.createIndex({ slateId: 1 }).catch(() => {})
  raw.bindings.createIndex({ issueId: 1 }).catch(() => {})
  raw.bindings.createIndex({ shareId: 1 }).catch(() => {})

  const store = {
    bindings: {
      forSlate: (slateId) => raw.bindings.find({ slateId }, { limit: 200 }).toArray(),
      forIssue: (issueId) => raw.bindings.find({ issueId }, { limit: 200 }).toArray(),
      get: (_id) => raw.bindings.findOne({ _id }),
      put: ({ _id, unreachable: _u, ...doc }) => raw.bindings.replaceOne({ _id }, doc, { upsert: true }),
      remove: (_id) => raw.bindings.deleteOne({ _id }),
      countForShare: (shareId) => raw.bindings.countDocuments({ shareId }, { limit: 1 }),
    },
    boards: {
      get: (_id) => raw.boards.findOne({ _id }),
      put: ({ _id, ...doc }) => raw.boards.replaceOne({ _id }, doc, { upsert: true }),
    },
  }

  const slates = {
    byShare: (shareId) => Slates.findOneAsync({ shareId }, { fields: SLATE_FIELDS }),
    byId: (slateId) => Slates.findOneAsync({ _id: slateId }, { fields: SLATE_FIELDS }),
    // own: the person asked for exactly these edits (add this issue, make this card one). What a press only brings in, such as
    // Sync now with what others changed in Linear, is recorded as an agent's, for them.
    async edits(principal, slate, boardId, edits, { own = false } = {}) {
      const fresh = await Slates.findOneAsync({ _id: slate._id }, { fields: SLATE_FIELDS })
      const expectedRevision = (fresh && slateBoards(fresh).find((b) => b.id === boardId)?.revision) ?? 0
      const operation = { kind: 'workshop_edits', boardId, edits, expectedRevision }
      const by = own && principal.kind === 'person' ? { ...principal, ownWork: { name: await nameOnBoard(principal.userId, fresh || slate) } } : principal
      const { body } = await registry.run(by, OWN_SAVE, { shareId: slate.shareId, plan: { message: 'Keep cards in step with Linear', operations: [operation] }, mode: 'save' },
        { idempotencyKey: `cards:${slate._id}:${boardId}:${expectedRevision}:${digest(edits)}` })
      return { revision: body?.revision ?? null }
    },
    moveLog: (slateId) => readMoveLog(SlateEvents.rawCollection(), slateId, 200),
    // the person a binding speaks for may still edit the slate (their session rights, as their saves are checked)
    canEdit: async (userId, slate) => Boolean((await sessionAuthorization(await resolvePresentationSlate(slate.shareId, userId), userId, true))?.authorized),
  }

  const linear = {
    accountOf: (userId) => accounts.get(userId),
    async session(userId, { writable = false } = {}) {
      const row = await accounts.get(userId)
      return createLinearRecipeSession({ userId, tokenFor: (id, { force = false } = {}) => vault.tokenFor(id, LINEAR_ADDRESS, { force }), fetch, writable, scopes: row?.scopes || [] })
    },
  }

  // With nobody present (Linear's webhook, a teammate's save), the board saves as the person who
  // bound the card, named on the canvas like a recipe: "Linear sync · runs for Ana".
  const principalFor = (ownerId) => ({
    kind: 'agent', builtin: 'recipe', userId: ownerId, tokenId: SYNC_TOKEN_ID, scopes: ['slates:read', 'slates:write'],
    agent: { name: 'Linear sync', onBehalfOf: ownerId, colorIndex: 0 },
  })

  const service = createSyncedCards({
    savesQuietly,
    onClassSlate: classSlates.onClassSlate,
    store,
    slates,
    linear,
    principalFor,
    // inside a person's or agent's call, the running call names who; otherwise the sync itself
    audit: (entry) => audit.record(auditContext() ? entry : { ...entry, actor: { kind: 'integration', label: 'Linear sync' }, via: 'system' }),
    log: (entry) => console.log('[synced-cards]', JSON.stringify(entry)),
  })
  setLinearIssueListener((event) => service.issueChanged(event))
  setSyncedCardsHook((save) => service.slateSaved(save))
  return service
}
