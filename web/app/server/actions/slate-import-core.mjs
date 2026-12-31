// What every import that draws onto a slate shares (slates.importMermaid, slates.importDiagram, the Miro
// board import): the slate the caller may add to, the plans applied by the engine's own applier,
// the save, and one operation run per plan so open canvases draw the import as an agent's edit.
import { problem } from './errors.mjs'
import { splitRun } from '../common/run-plan.mjs'
import { slateForToken } from './slate-access.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { privateSlateDocument } from '../private-slate-document.mjs'
import { slatePreview } from '../../imports/api/common/slate-preview.mjs'
import { importOrigin, lastNoteLook } from '../../imports/api/common/mermaid/index.mjs'
import { leftOutOf } from '../../imports/api/common/left-out.mjs'
import { runKept } from '../../imports/api/common/slate-operation-runs.mjs'
import { noteLeast } from '../../imports/api/common/solids/flag.mjs'
import { withOwnGhosts } from '../agents/suggestions.mjs'
import { canvasEditRoute, refuseWhilePaused, suggestToCanvas } from './slate-operations.mjs'
import { receiptWith, undoRecord } from './slate-undo-record.mjs'

// The slate the caller may add to. A token is checked as every token write is (slate-access.mjs);
// a person in the app as the canvas checks them (resolveSlateForUser).
// inPage: a page asks, so an edit link of the slate's project counts too.
export async function editableSlate(principal, shareId, deps, { inPage = false } = {}) {
  if (principal.kind === 'agent') return (await slateForToken(principal, shareId, true, deps)).slate
  const found = await deps.resolveSlateForUser(shareId, principal.userId, { inPage: inPage === true })
  if (!found?.canEdit) throw problem(404, 'not_found', 'Slate not found or unavailable.')
  return found.slate
}

// Every plan applied in order by the engine's own applier: the notes and lines are made
// exactly as an edit_slate plan makes them, and each materialized plan is what canvases replay.
export function applyAll(deps, target, plans, userMessage, { ownPage = false } = {}) {
  let slate = target
  const applied = []
  for (const plan of plans) {
    const result = applyOne(deps, slate, plan, userMessage, ownPage)
    slate = result.slate
    applied.push(result)
  }
  return { slate, applied }
}

// ownPage: a finished page this server laid out itself (designs.start), whose small print is a line lower than a note may be.
function applyOne(deps, slate, plan, userMessage, ownPage = false) {
  try {
    return deps.applySlateOperationPlanToJSON(slate, plan, { ...(ownPage ? {} : noteLeast()), userMessage, requireMatches: true })
  } catch (error) {
    if (error?.code && error?.status) throw problem(error.status, error.code, error.message, { details: error.details })
    throw problem(400, 'invalid_operation_plan', error.message)
  }
}

/** The same, letting the server answer others between one plan and the next: a large drawing is many. */
export async function applyAllInTurns(deps, target, plans, userMessage) {
  let slate = target
  const applied = []
  for (const plan of plans) {
    if (applied.length) await new Promise((resolve) => { setImmediate(resolve) })
    const result = applyOne(deps, slate, plan, userMessage)
    slate = result.slate
    applied.push(result)
  }
  return { slate, applied }
}

/**
 * Where an import goes on this slate, and the ids already on it (so nothing drawn clashes). `preset`: the team's note
 * look (deps.teamNoteLook), which the new notes take on a slate with no note of its own to take after.
 */
export function placementOn(slate, { preset } = {}) {
  const drawnNow = slatePreview(slate).nodes
  return {
    existingIds: drawnNow.map((node) => node?.options?.id).filter((id) => typeof id === 'string'),
    existingConnectorIds: drawnNow.flatMap((node) => (node?.relationships?.associations || []).map((a) => a.id).filter(Boolean)),
    origin: importOrigin(drawnNow),
    // The new notes take after the slate's own last note, as a note a person adds does; else the team's preset.
    noteStyle: lastNoteLook(slate.nodes),
    ...(preset && { preset }),
  }
}

/** editableSlate, for what an agent asks to write there: refused while people have its agents paused, before anything is read or made. */
export async function unpausedSlate(principal, shareId, ctx) {
  const slate = await editableSlate(principal, shareId, ctx.deps)
  await refuseWhilePaused(principal, { ...ctx, mode: ctx.mode === 'preview' ? 'preview' : 'save', resource: slate })
  return slate
}

/**
 * How an import onto a slate lands for this caller, by the rules its edits meet (slates.applyOperations): not at all while
 * people have the slate's agents paused, and as a suggestion where they see this agent's edits as suggestions.
 * → { who, slate } where it is suggested (the slate with what this agent already suggested there), else null.
 */
export async function importRoute(principal, slate, ctx) {
  const on = { ...ctx, resource: slate }
  await refuseWhilePaused(principal, on)
  const { kind, who } = await canvasEditRoute(principal, on)
  if (kind !== 'suggest') return null
  const own = (await ctx.deps.suggestions.list(slate._id)).filter((action) => action.agentId === who.agentId)
  return { who, slate: withOwnGhosts(slate, own) }
}

/** The plans of an import as suggestions, each built on the ones before it. → the suggestions */
export async function suggestInto(agent, slate, plans, ctx, { who, userMessage }) {
  const suggestions = []
  for (const plan of plans) {
    const answer = await suggestToCanvas(agent, { plan, userMessage, expectedRevision: slate.revision ?? 0 }, { ...ctx, resource: slate }, who)
    if (answer.body.suggestion) suggestions.push(answer.body.suggestion)
  }
  return suggestions
}

/** A workshop's lanes and cards are drawn beside the slate's own notes; other kinds keep their own drawing. */
export function refuseOwnDrawing(slate, what) {
  if (slate.creative?.model && slate.creative.model.kind !== 'workshop')
    throw problem(400, 'invalid_operation_plan', `This type of slate keeps its own drawing. Import ${what} into an ordinary slate or a new one.`)
}

/**
 * The plans saved onto a slate, and one run per plan, in order: open canvases draw each
 * (SlateOperationListener) as an agent's edit. The last run keeps what the whole import changed (undoable), as an
 * edit's run does, so slates.undo takes it back in one step: a diagram synced onto its slate removes the notes it
 * dropped at once, and that is how they come back. savedAtOnce: it saves for an agent whose edits are suggested too (a
 * diagram kept up to date on its person's own slate), so its undo does as well (slate-undo.mjs). warnings: the import's own, which also say what could not be kept.
 * → { revision, skipped: [{ id, kind }] }: the notes an operation of that kind left alone because they were locked by
 * the time it was saved.
 */
export async function saveIntoSlate(principal, slate, plans, { deps, now, idempotencyKey, source, userMessage, warnings = [], savedAtOnce = false }) {
  let result
  let saved
  let undoable = null
  try {
    saved = await deps.saveCore.save({
      slateId: slate._id,
      actor: principal,
      source,
      // Adding notes never conflicts; the revision read is named as every edit names it.
      expectedRevision: slate.revision ?? 0,
      conditions: { userId: slate.userId, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, principal.userId) },
      async build(current) {
        result = await applyAllInTurns(deps, current, plans, userMessage)
        // (slates.undo is an agent's: what a person imports in the app is a step of their own canvas history)
        if (principal.kind === 'agent') undoable = undoRecord(current, result.slate)
        return { set: { nodes: result.slate.nodes } }
      },
    })
  } catch (error) {
    if (error?.code === 'slate_changed' || error?.code === 'save_refused')
      throw problem(409, 'slate_changed', 'The slate changed while the import was being drawn. Retry.')
    throw error
  }
  const left = leftOutOf(saved.refused)
  if (left) warnings.push(left)
  const at = now()
  for (const [index, { materializedPlan, report, slate: drawn }] of result.applied.entries()) {
    await deps.operationRuns.insertAsync(receiptWith({
      userId: principal.userId,
      tokenId: principal.tokenId,
      slateId: slate._id,
      slateShareId: slate.shareId,
      idempotencyKey: index === 0 ? idempotencyKey || null : null,
      revision: saved.revision,
      ...(result.applied.length > 1 && { parts: result.applied.length }),
      ...splitRun(materializedPlan, drawn),
      userMessage,
      report,
      createdAt: at + index,
      ...runKept(at + index),
    }, index === result.applied.length - 1 ? undoable : null, savedAtOnce ? { savedAtOnce } : {}))
  }
  const skipped = result.applied.flatMap(({ report }) => (report.skipped ?? []).map(({ id, operation }) => ({ id, kind: report.operations?.[operation - 1]?.kind })))
  return { revision: saved.revision, skipped }
}

/**
 * A new private slate of the caller's holding content, in a project when projectId is given (they
 * must be an editor of it). extra: fields set on the row (importedFrom); warnings: as saveIntoSlate's. → { shareId, url, revision }
 */
export async function createImportedSlate(principal, user, content, { deps, now, projectId, source, classChecked = false, extra = {}, prepare = null, warnings = [], onRow = null }) {
  const placement = projectId !== undefined ? await deps.placeSlate(user, projectId, { token: principal.kind === 'agent' }) : null
  const shareId = await deps.generateShareId()
  // prepare: the content once its address is known (an infographic's credit links to its own canvas), in the same edit
  if (typeof prepare === 'function') content = prepare(content, { shareId, url: new URL('/canvas/' + shareId, deps.appOrigin()).href })
  const row = privateSlateDocument({ content: { options: content.options, nodes: content.nodes }, id: deps.newId(), user: placement?.projectId ? { _id: user._id, orgId: placement.orgId } : user, shareId, now: now() })
  if (placement?.projectId) row.projectId = placement.projectId
  Object.assign(row, extra)
  const made = await deps.saveCore.create({ row, actor: principal, source, classChecked })
  onRow?.(row)
  const left = leftOutOf(made?.refused)
  if (left) warnings.push(left)
  return { shareId, url: new URL('/canvas/' + shareId, deps.appOrigin()).href, revision: made?.revision ?? 0 }
}
