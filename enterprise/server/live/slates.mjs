// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// How the agent reads and saves the slate it builds from a call: through the app's own registry,
// as the recipes do (enterprise/server/recipes/meteor.js slatesAdapter). Every save is
// slates.applyOperations as the session's live principal (principal.mjs: builtin 'slatebox'), so it
// saves directly (no suggestions), wears the "Slatebox agent" cursor, keeps an operation run that
// slates.undo takes back, and meets every rule a save meets: the person's edit rights on the slate,
// people pausing agents there (423 agents_paused), expectedRevision (409 slate_changed).
// Its boards (components.mjs) go the same way: add_component (one operation, the slate's revision)
// and workshop_edits (one operation, the board's own revision), each its own save.
// Pure apart from the injected registry and reads, so the pipeline test runs it on a fake registry.
import { slateBoards } from '/imports/api/common/slate-boards.mjs'
import { boardRooms } from '../board-rooms.mjs'

/** A board as reconcileBoard reads it: its id, revision, title, lanes, cards and rules. */
export function boardView(board) {
  const w = board?.model?.workshop
  if (!w) return null
  return {
    boardId: board.id, revision: board.revision ?? 0, title: String(w.title || ''),
    lanes: (w.lanes || []).map((l) => ({ id: l.id, label: String(l.label || '') })),
    cards: (w.cards || []).map((c) => ({ id: c.id, label: String(c.label || c.title || ''), laneId: c.laneId })),
    rules: (w.behaviour?.rules || []).map((r) => ({ id: r.id, kind: r.kind })),
  }
}

/**
 * deps: {
 *   registry      { run(principal, actionId, input, { idempotencyKey }) → { body } } (the app's registry)
 *   readSlate(slateId)        → { nodes, revision, shareId, options?, creative?, boards? } | null (the saved slate)
 *   events(slateId, since)    → the slate's event log rows after that revision (slateEvents)
 *   paused(slateId)           → whether people paused agents on the slate
 *   runOf(tokenId, idempotencyKey) → the operation run a save made ({ _id }) | null
 * }
 * → { read, board, events, paused, apply, undo, addBoard, boardEdits }
 */
export function createLiveSlates({ registry, readSlate, events, paused, runOf }) {
  return {
    /**
     * The slate: its notes, revision, share id, name, boards (boardView's) and the room each board keeps
     * (rooms: boardRooms). A board's lanes and their headers are drawn by the page from its model, not stored as
     * notes, so the agent's new notes keep clear of these boxes too.
     */
    async read(slateId) {
      const slate = await readSlate(slateId)
      if (!slate) return null
      const rooms = boardRooms(slate)
      return {
        slate: { nodes: slate.nodes || [] }, revision: slate.revision ?? 0, shareId: slate.shareId, name: slate.options?.name || slate.name || '',
        boards: slateBoards(slate).map(boardView).filter(Boolean), rooms,
      }
    },
    /** One board as it stands now, or null. */
    async board(slateId, boardId) {
      const slate = await readSlate(slateId)
      const board = slate && slateBoards(slate).find((b) => b.id === boardId)
      return board ? boardView(board) : null
    },
    /** A library component added beside the slate's notes. → { boardId, revision } */
    async addBoard(principal, { shareId, component, topic, expectedRevision, idempotencyKey }) {
      const { body } = await registry.run(principal, 'slates.applyOperations', {
        shareId, plan: { message: `Add ${String(topic || component).slice(0, 80)}`, operations: [{ kind: 'add_component', component, ...(topic && { topic: String(topic).slice(0, 120) }), expectedRevision }] }, mode: 'save',
      }, { idempotencyKey })
      return { boardId: body?.boardId ?? null, revision: body?.revision ?? expectedRevision }
    },
    /** A board's edits, saved on its own revision. → { receiptId, boardRevision } (throws edit_refused, slate_changed, agents_paused) */
    async boardEdits(principal, { shareId, boardId, edits, expectedRevision, message = 'Kept the board up to date from the call', idempotencyKey }) {
      const { body } = await registry.run(principal, 'slates.applyOperations', {
        shareId, plan: { message, operations: [{ kind: 'workshop_edits', boardId, edits, expectedRevision }] }, mode: 'save',
      }, { idempotencyKey })
      return { receiptId: body?.receiptId ?? null, boardRevision: body?.workshop?.revision ?? expectedRevision + 1 }
    },
    events: (slateId, since) => events(slateId, since),
    paused: async (slateId) => Boolean(await paused(slateId)),
    /** One plan saved. → { revision, operationRunId } (throws the registry's ActionError: agents_paused, slate_changed) */
    async apply(principal, { shareId, plan, expectedRevision, idempotencyKey }) {
      const { body } = await registry.run(principal, 'slates.applyOperations', { shareId, plan, expectedRevision, mode: 'save' }, { idempotencyKey })
      const run = await runOf(principal.tokenId, idempotencyKey)
      return { revision: body?.revision ?? expectedRevision, operationRunId: run?._id || null }
    },
    /** The principal's newest saved edit taken back. → the registry's body ({ undone, revision, left }) */
    async undo(principal, shareId) {
      const { body } = await registry.run(principal, 'slates.undo', { shareId })
      return body || {}
    },
  }
}
