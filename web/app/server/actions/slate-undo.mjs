// slates.undo and slates.redo (see slate-undo-record.mjs for what an edit keeps and how it is taken back).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { commentedNotes, loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { applyToCanvas, showAgent } from './slate-operations.mjs'
import { changesSlate, restated, stepPlan, waits } from './slate-undo-record.mjs'
import { chunkedApply } from '../infographics/land.mjs'
import { pastWords, UNDO_TOO_LATE } from '../edit-receipts.mjs'
import { suggestionToWithdraw, withdrawSuggestion } from '../agents/withdraw-suggestion.mjs'

// The caller's own: their account, and the token they call with (an agent's token is that agent's).
const own = (principal, slate) => ({ slateId: slate._id, userId: principal.userId ?? null, tokenId: principal.tokenId ?? null })
// By the slate's own numbering: a long import's receipts are dated one after another, past the moment it was saved.
const newest = { sort: { revision: -1, createdAt: -1 } }
// An undo or redo holds the edit it takes back while it saves, so two calls at once never pick the same
// edit. A hold older than this (a server that stopped mid-save) is free again.
const CLAIM_MS = 60000
const unclaimed = (at) => ({ $or: [{ claimedAt: null }, { claimedAt: { $lt: at - CLAIM_MS } }] })
const count = (result) => (typeof result === 'number' ? result : result?.modifiedCount ?? result?.matchedCount ?? 0)

/** The caller's newest saved canvas edit on this slate that is not undone. */
async function nextToUndo(runs, principal, slate, at) {
  return runs.findOneAsync({ ...own(principal, slate), undoable: { $exists: true }, undoneBy: null, ...unclaimed(at) }, newest)
}

/**
 * The caller's edit they undid last, if nothing of theirs was saved on this slate after that undo (a new
 * edit clears what can be redone, as on the canvas). An edit found already taken back by other means
 * (gone) is never redone.
 */
async function nextToRedo(runs, principal, slate, at) {
  const undone = await runs.findOneAsync(
    { ...own(principal, slate), undoable: { $exists: true }, undoneBy: { $ne: null }, gone: { $ne: true }, ...unclaimed(at) },
    { sort: { undoneAt: -1 } }
  )
  if (!undone) return null
  const later = await runs.findOneAsync({ ...own(principal, slate), _id: { $ne: undone._id }, undoable: { $exists: true }, createdAt: { $gt: undone.undoneAt } }, newest)
  return later ? null : undone
}

/**
 * An agent undoes and redoes by the rules its edits meet (slates.applyOperations): not while people paused
 * the slate's agents, and only straight to the slate when a person lets it edit directly. Its undo is then
 * filed as one action, so its Undo chip and the activity list stay in step. An edit saved
 * with no such yes (savedAtOnce: a diagram kept up to date on its person's own slate, and a note's new shape) needs
 * none to be taken back either, and is not filed as an action. Answers a function of the edit to take back (null: there is none),
 * which gives the save's extra context or refuses.
 */
async function asAgent(principal, slate, ctx, message) {
  const store = ctx.deps.suggestions
  if (!store || principal.kind !== 'agent') return () => ({})
  if ((await store.controlsOf(slate._id)).paused)
    throw problem(423, 'agents_paused', 'People on this slate paused its agents. Ask one of them to resume agents, then retry.')
  if (principal.builtin === 'slatebox' || !ctx.deps.presence?.identify) return () => ({})
  const who = await ctx.deps.presence.identify(principal, slate)
  const direct = (await store.modeOf(slate._id, who.agentId, Boolean(ctx.deps.agentOptions?.editDirectly?.()))) === 'direct'
  return (target) => {
    if (target?.savedAtOnce) return {}
    if (!direct)
      throw problem(409, 'needs_direct_edit', 'This agent\'s edits on this slate are suggestions, so undo and redo do not apply to them. To take back a suggestion a person kept, use decide_suggestions with decision "undo" and its actionId (POST /slates/{shareId}/suggestions/decide); the person is asked to agree first. A suggestion still waiting is not undone: discard it with decision "discard".')
    return {
      onApplied: ({ before, after, revision }) => store.applied(principal, slate, { before, after, revision, message, identity: who }),
    }
  }
}

const removals = (operations) =>
  operations.reduce((sum, op) => sum + (op.kind === 'delete_nodes' ? op.target?.ids?.length ?? 0 : op.kind === 'disconnect_nodes' ? op.connectionIds?.length ?? 0 : 0), 0)

const output = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    shareId: { type: 'string' },
    revision: { type: 'integer', minimum: 0, description: 'The slate revision after this save.' },
    message: { type: 'string' },
    undone: { type: 'string', description: 'slates.undo: the edit it took back (its run id).' },
    redone: { type: 'string', description: 'slates.redo: the edit it made again (its run id).' },
    operations: { type: 'array', items: { type: 'object' }, description: 'The canvas plan that was saved to do it.' },
    left: {
      type: 'array',
      description: 'Each note, connection or setting someone else changed since, left as they left it.',
      items: { type: 'object', properties: { kind: { type: 'string' }, id: { type: 'string' }, key: { type: 'string' }, reason: { type: 'string' } } },
    },
  },
  required: ['ok', 'shareId', 'operations', 'left'],
}

/** Which notes stay since somebody has an open comment on them, in sentences: Build stays: Ben commented on it. */
function talkedOf(left, commented, slate) {
  const ids = left.filter(({ kind, id, reason }) => kind === 'note' && reason === commented.get(id)).map(({ id }) => id)
  const words = (id) => String(slate.nodes?.find((note) => note?.options?.id === id)?.options.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
  return [...ids.slice(0, 3).map((id) => `${words(id) || id} stays: ${commented.get(id)}.`), ...(ids.length > 3 ? [`${ids.length - 3} more ${ids.length === 4 ? 'note stays' : 'notes stay'} for the same reason.`] : [])]
}

function stepAction(direction) {
  const undo = direction === 'undo'
  return defineAction({
    id: undo ? 'slates.undo' : 'slates.redo',
    title: undo ? 'Undo' : 'Redo',
    description: undo
      ? 'Takes back the newest canvas edit this caller saved on the slate with slates.applyOperations (notes, connections, slate settings) that is not undone yet: the same account and the same token, so it never takes back a person\'s or another agent\'s edit. Each note, connection and setting the edit changed goes back to how it was, unless someone else changed it since: that part stays as they left it and is listed in left[]. The undo is saved as an edit (the revision goes up, every open canvas shows it) and answers the run it undid (undone). Workshop and map edits are undone with undo_workshop_edit. An agent undoes by the rules its edits meet: 423 agents_paused while people paused agents, 409 needs_direct_edit unless a person lets it edit directly. 409 nothing_to_undo when no edit of the caller is left to undo; 409 slate_changed when the slate changed while it was being saved (call again).'
      : 'Makes again the edit this caller last took back with slates.undo, if the caller has saved no edit on this slate since (a new edit clears what can be redone). Each part goes back to how the edit left it, unless someone else changed it since: that part stays as they left it and is listed in left[]. Saved as an edit, and refused for an agent, as slates.undo is. 409 nothing_to_redo when there is nothing of the caller\'s to redo.',
    toolset: 'slates',
    kind: 'write',
    // An undo of an edit that added notes removes them again.
    destructive: true,
    scope: 'slates:write',
    principals: ['agent'],
    mounts: { http: { method: 'POST', path: undo ? '/slates/{shareId}/undo' : '/slates/{shareId}/redo', operationId: undo ? 'undoSlateEdit' : 'redoSlateEdit' } },
    // Sent again with the same Idempotency-Key, it answers as it did the first time and undoes nothing more.
    idempotency: 'optional',
    replay: 'stored',
    input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
    output,
    load: loadSlate(true),
    failure: { code: 'operation_failed', message: 'The request could not be completed. Call again.' },
    tool: undo
      ? { name: 'undo_my_edit', title: 'Undo my last edit', description: 'Take back your own newest canvas edit on a slate (never anyone else\'s); what someone changed since stays and is listed.' }
      : { name: 'redo_my_edit', title: 'Redo my last undo', description: 'Make again the canvas edit you last undid on a slate, if you have made no edit there since.' },
    // What a held call would take back: the exec gate holds it only when it removes notes or lines, and
    // the person's agreement names that edit (a newer edit in between makes the agreement stale).
    async peek(principal, input, ctx) {
      const slate = ctx.resource
      const runs = ctx.deps.operationRuns
      const at = ctx.now()
      const suggested = undo && (await suggestionToWithdraw(principal, slate, ctx, () => nextToUndo(runs, principal, slate, at)))
      if (suggested) return { edit: suggested.ask ? `${suggested.edit}: ${suggested.ask}` : suggested.edit, removes: suggested.ask ? suggested.count : 0, says: suggested.ask }
      const target = undo ? await nextToUndo(runs, principal, slate, at) : await nextToRedo(runs, principal, slate, at)
      if (!target || pastWords(target, at)) return null
      if (target.undoable.tooLarge) return { edit: target._id, removes: 0 }
      const commented = await commentedNotes(ctx.deps, slate, principal)
      const step = stepPlan(target.undoable, slate, direction, { commented }), removes = removals(step.rest), stays = talkedOf(step.left, commented, slate)
      // (what stays is told with the question, in words)
      return { edit: target._id, removes, ...(stays.length && { parts: [{ shareId: slate.shareId, count: removes, rules: stays }] }) }
    },
    async handler(principal, input, ctx) {
      const withdrawn = undo && (await withdrawSuggestion(principal, ctx.resource, ctx, () => nextToUndo(ctx.deps.operationRuns, principal, ctx.resource, ctx.now())))
      if (withdrawn) return { status: 200, body: withdrawn }
      const slate = ctx.resource
      const runs = ctx.deps.operationRuns
      const said = undo ? 'Undid your last edit.' : 'Redid your last undo.'
      const allowed = await asAgent(principal, slate, ctx, said)
      // Taking an edit back can put back more notes and lines than one plan holds: still one save, one step.
      const long = { ...ctx, deps: { ...ctx.deps, applySlateOperationPlanToJSON: chunkedApply(ctx.deps.applySlateOperationPlanToJSON) } }
      for (let tries = 0; tries < 20; tries += 1) {
        const at = ctx.now()
        const target = undo ? await nextToUndo(runs, principal, slate, at) : await nextToRedo(runs, principal, slate, at)
        if (!target) break
        const extra = allowed(target)
        // What it changed is kept three days (edit-receipts.mjs). An older edit never goes in its place: it is older still.
        if (pastWords(target, at))
          throw problem(409, undo ? 'nothing_to_undo' : 'nothing_to_redo', undo ? UNDO_TOO_LATE : 'The edit you last took back was saved more than three days ago, so it is too late to make it again. Nothing was changed.', { details: { edit: target._id } })
        // Its receipt could not hold what it changed (slate-undo-record.mjs receiptWith). An older edit never goes in its place.
        if (target.undoable.tooLarge)
          throw problem(409, 'edit_too_large', 'Your last edit on this slate was too large to take back. Nothing was changed. If the slate has an earlier version, that can be restored instead (versions.list).', { details: { edit: target._id } })
        // Taken for this call alone; a call that lost the race moves on to the next edit.
        // It must still be as it was read (not undone, or redone, meanwhile).
        const claimed = count(await runs.updateAsync(
          { _id: target._id, claimedAt: target.claimedAt ?? null, undoneBy: target.undoneBy ?? null, ...(target.redoneAt !== undefined && { redoneAt: target.redoneAt }) },
          { $set: { claimedAt: at } }
        ))
        if (!claimed) continue
        try {
          const commented = await commentedNotes(ctx.deps, slate, principal)
          const step = stepPlan(target.undoable, slate, direction, { commented })
          const nothing = !changesSlate(step) && !step.left.length
          if (nothing && !waits(target.undoable)) {
            // Somebody took it back already, by other means (a person's Undo on the agent's action, or by hand). It is
            // marked gone, so it never blocks an older edit, and the caller is told: an older edit is taken back only
            // when they ask again, never in this one's place.
            await runs.updateAsync({ _id: target._id }, { $set: { undoneBy: 'gone-' + at, undoneAt: at, gone: true, claimedAt: null } })
            throw undo
              ? problem(409, 'nothing_to_undo', 'Your last edit on this slate has nothing left to take back: the slate is already as it was before that edit. Nothing was changed. Call again to take back the edit before it.', { details: { edit: target._id } })
              : problem(409, 'nothing_to_redo', 'Your last undo has nothing left to make again: the slate already has that edit. Nothing was changed.', { details: { edit: target._id } })
          }
          let body = { ok: true, shareId: slate.shareId, revision: slate.revision ?? 0, message: said, operations: [], left: step.left }
          // A line the step before could not put back (its other note is gone) is still this edit's: the step is made with
          // nothing to save, so the next one the other way finds the edit and brings the line back once its note is there.
          if (nothing) body.message = undo ? 'Nothing was changed: the slate is already as it was before that edit.' : 'Nothing was changed: the slate already has that edit.'
          // (kept when nothing is saved too: what this step found gone is somebody else's from here on)
          let undoable = restated(target.undoable, slate, slate, direction)
          let made = step
          if (changesSlate(step)) {
            // What the save writes, on the slate as it is when it is saved.
            const saved = await applyToCanvas(principal, {
              plan: { message: said, operations: [] },
              // What the person asked for when the edit was made goes with its undo: a background they asked
              // to change (a style worn) may be put back.
              userMessage: (undo ? 'Undo' : 'Redo') + (target.userMessage ? `: ${String(target.userMessage).slice(0, 200)}` : ''),
              expectedRevision: slate.revision ?? 0,
            }, {
              ...long,
              mode: 'save',
              stepOf: { [direction]: target._id },
              wordsUntil: target.wordsUntil ?? null,
              step: (current) => (made = stepPlan(target.undoable, current, direction, { commented })),
              async onApplied(change) {
                undoable = restated(target.undoable, change.before, change.after, direction)
                await extra.onApplied?.(change)
              },
            })
            body = { ...body, revision: saved.body.revision, operations: saved.body.operations, left: made.left }
            await showAgent(principal, slate, saved.body, ctx.deps)
          }
          if (body.left.length) {
            const some = body.left.length === 1 ? 'One part was left as it is now: see left.' : `${body.left.length} parts were left as they are now: see left.`
            if (changesSlate(made)) body.message = `${said} ${some}`
            else if (body.left.every((part) => /since/.test(part.reason)))
              body.message = undo
                ? 'Someone else changed everything that edit changed since, so there was nothing of yours to take back.'
                : 'Someone else changed everything that edit changed since, so there was nothing of yours to make again.'
            else body.message = `Nothing was changed. ${some}`
            const stays = talkedOf(body.left, commented, slate)
            if (stays.length) body.message += ` ${stays.join(' ')}`
          }
          const done = ctx.now()
          await runs.updateAsync(
            { _id: target._id },
            undo ? { $set: { undoable, undoneBy: 'undo-' + done, undoneAt: done, claimedAt: null } } : { $set: { undoable, undoneBy: null, redoneAt: done, claimedAt: null } }
          )
          return { status: 200, body: { ...body, [undo ? 'undone' : 'redone']: target._id } }
        } catch (error) {
          await runs.updateAsync({ _id: target._id, claimedAt: at }, { $set: { claimedAt: null } })
          throw error
        }
      }
      allowed(null)
      throw undo
        ? problem(409, 'nothing_to_undo', 'There is no canvas edit of yours on this slate left to undo.')
        : problem(409, 'nothing_to_redo', 'There is nothing of yours on this slate to redo.')
    },
  })
}

export const slatesUndo = stepAction('undo')
export const slatesRedo = stepAction('redo')
export default [slatesUndo, slatesRedo]
