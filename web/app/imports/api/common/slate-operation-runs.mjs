// The receipts SlateOperationListener sees (slateOperationRuns): an agent's saved canvas plan,
// which every open canvas draws, and a workshop edit's receipt, which it must not: a workshop
// reaches screens through creativeSlates.state, and the canvas applier knows none of its operations.

/** The plan operations that edit a workshop or map, not the canvas (workshop-operation-api.mjs). */
export const WORKSHOP_OPERATION_KINDS = Object.freeze([
  'workshop_edits',
  'undo_workshop_edit',
  'move_workshop_card',
  'set_presentation_order',
  'add_map_branch',
  'update_map_outcome',
  'connect_workshop_card',
  'disconnect_workshop_card',
  'reshape_workshop',
])

// add_component adds a whole board (an agent's, exec's): it reaches open canvases through
// slates.presentationState (Canvas.jsx draws an arrived board), and the canvas applier does not know it.
export const BOARD_OPERATION_KINDS = Object.freeze(['add_component'])

const workshopKinds = new Set([...WORKSHOP_OPERATION_KINDS, ...BOARD_OPERATION_KINDS])

/**
 * How long a run receipt is kept (the plan, the words the person gave, the answer it replays, a
 * workshop edit's undo state): 90 days after it is saved. MongoDB drops it by its expiresAt (a TTL
 * index, server/startup.js). Open canvases only ever need the last few receipts.
 */
export const OPERATION_RUN_TTL_MS = 90 * 24 * 3600_000

/** The expiresAt a receipt saved at `createdAt` (a number or a Date) carries. */
export const runExpiry = (createdAt) => new Date(new Date(createdAt).getTime() + OPERATION_RUN_TTL_MS)

/**
 * The plan a saved run made. One that names something a page opened before this version does not know is kept twice:
 * fullPlan as it was, and plan without it, since that page's engine refuses a whole plan over one name it does not know
 * (server/common/run-plan.mjs).
 */
export const runPlan = (run) => run?.fullPlan ?? run?.plan

/** Whether a saved run is a canvas plan the canvas applier should draw. */
export function appliesToCanvas(run) {
  if (!run || typeof run._id !== 'string' || run._id.startsWith('workshop-')) return false
  const operations = runPlan(run)?.operations
  return Array.isArray(operations) && operations.length > 0 && !operations.some((op) => workshopKinds.has(op?.kind))
}

/**
 * The runs a canvas is sent: those saved after the revision it loaded (`{ revision }`), by the
 * server's numbering, so a run saved between loading the slate and starting to listen is neither
 * lost nor drawn twice, whatever the browser's clock says. A number is a time, as clients before
 * this asked; anything else is "from now on".
 */
export function runsSince(shareId, since, now = Date.now) {
  const revision = since && typeof since === 'object' ? since.revision : undefined
  if (Number.isInteger(revision) && revision >= 0) return { slateShareId: shareId, revision: { $gt: revision } }
  return { slateShareId: shareId, createdAt: { $gte: typeof since === 'number' ? since : now() } }
}

/** What a canvas is sent of a run. Someone who may only read the slate is not sent the words the person gave the agent. */
export function runFields(canEdit) {
  return {
    slateShareId: 1,
    plan: 1,
    fullPlan: 1,
    revision: 1,
    createdAt: 1,
    ...(canEdit ? { userMessage: 1 } : {}),
  }
}

/**
 * Asks with subscribe({ onStop }) → { stop }, and once more each time the server ends what it gave, unless it says why
 * (an error is not asked again). → stops for good
 */
export function askWhileOpen(subscribe) {
  let left = false
  let handle = null
  const ask = () => { handle = subscribe({ onStop: (error) => { if (!left && !error) ask() } }) }
  ask()
  return () => { left = true; handle.stop() }
}
