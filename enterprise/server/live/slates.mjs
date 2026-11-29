// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// How the agent reads and saves the slate it builds from a call: through the app's own registry,
// as the recipes do (enterprise/server/recipes/meteor.js slatesAdapter). Every save is
// slates.applyOperations as the session's live principal (principal.mjs: builtin 'slatebox'), so it
// saves directly (no suggestions), wears the "Slatebox agent" cursor, keeps an operation run that
// slates.undo takes back, and meets every rule a save meets: the person's edit rights on the slate,
// people pausing agents there (423 agents_paused), expectedRevision (409 slate_changed).
// Pure apart from the injected registry and reads, so the pipeline test runs it on a fake registry.

/**
 * deps: {
 *   registry      { run(principal, actionId, input, { idempotencyKey }) → { body } } (the app's registry)
 *   readSlate(slateId)        → { nodes, revision, shareId, options? } | null (the saved slate)
 *   events(slateId, since)    → the slate's event log rows after that revision (slateEvents)
 *   paused(slateId)           → whether people paused agents on the slate
 *   runOf(tokenId, idempotencyKey) → the operation run a save made ({ _id }) | null
 * }
 * → { read, events, paused, apply, undo }
 */
export function createLiveSlates({ registry, readSlate, events, paused, runOf }) {
  return {
    async read(slateId) {
      const slate = await readSlate(slateId)
      if (!slate) return null
      return { slate: { nodes: slate.nodes || [] }, revision: slate.revision ?? 0, shareId: slate.shareId, name: slate.options?.name || slate.name || '' }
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
