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
 * How long a run receipt is kept: 90 days after it is saved. MongoDB drops it by its expiresAt (a TTL
 * index, server/indexes/slate-api.mjs). Open canvases only ever need the last few receipts.
 */
export const OPERATION_RUN_TTL_MS = 90 * 24 * 3600_000

/**
 * How long a receipt keeps the words in it: three days. Undo and redo read them, and so does a request sent again under the
 * same key (the action registry answers those itself for a day). After that it holds ids, and nothing of what was
 * written (server/edit-receipts.mjs).
 */
export const RUN_WORDS_MS = 3 * 24 * 3600_000

/** Until when a receipt saved at `createdAt` (a number or a Date) is kept, and until when its words are. */
export function runKept(createdAt) {
  const at = new Date(createdAt).getTime()
  return { expiresAt: new Date(at + OPERATION_RUN_TTL_MS), wordsUntil: new Date(at + RUN_WORDS_MS) }
}

/**
 * The plan a saved run made. One that names something a page opened before this version does not know is kept twice:
 * fullPlan as it was, and plan without it, since that page's engine refuses a whole plan over one name it does not know
 * (server/common/run-plan.mjs).
 */
export const runPlan = (run) => run?.fullPlan ?? run?.plan

/** The one operation of the run a restored version leaves (restored-notes.mjs). A page of an earlier release takes no plan with one it does not know. */
export const RESTORE = 'restore_version'
export const isRestore = (run) => runPlan(run)?.operations?.[0]?.kind === RESTORE

/** Whether a saved run is a canvas plan the canvas applier should draw. */
export function appliesToCanvas(run) {
  if (!run || typeof run._id !== 'string' || run._id.startsWith('workshop-')) return false
  // An undo or redo of an edit (slates.undo) says what it put back beside its plan (api/client/drawPutBack.mjs).
  if (run.putBack) return true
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

/** How the server ends the feed of a page that is to open the slate again first (server/publications.js); details: { behind }. */
export const OPENED_BEFORE = 'opened-before'

/**
 * What a canvas is sent of a run. parts: how many runs of this revision there are, where it is more than one. Someone who may only read the slate is not sent the words the person gave the agent,
 * nor the notes an undo put back as they were stored (putBack): its plan draws what a reader sees.
 */
export function runFields(canEdit) {
  return {
    slateShareId: 1,
    plan: 1,
    fullPlan: 1,
    revision: 1,
    parts: 1,
    createdAt: 1,
    // (whose change it is, for somebody writing in a note it takes away: client/noteGone.js)
    ...(canEdit ? { userMessage: 1, putBack: 1, 'agent.name': 1 } : {}),
  }
}

const ASK_AGAIN_MS = 5000
const ASK_AGAIN_MOST_MS = 5 * 60_000

/**
 * Asks with subscribe({ onReady, onStop }) → { stop }, and once more each time the server ends what it gave, unless it says
 * why (an error is not asked again). One reason has an answer: the page is to open the slate again (OPENED_BEFORE). Then
 * reopened(details) does it and says whether to ask once more; at once the first time, then with longer and longer waits.
 * ready() each time all of it has come. → stops for good
 */
export function askWhileOpen(subscribe, { reopened = async () => false, ready = () => {} } = {}) {
  let left = false
  let handle = null
  let refused = 0
  const again = async ({ details }) => {
    if (refused && !details?.behind) await new Promise((resolve) => { setTimeout(resolve, Math.min(ASK_AGAIN_MOST_MS, ASK_AGAIN_MS * 2 ** (refused - 1))) })
    refused += 1
    if (!left && await reopened(details ?? {}) && !left) ask() // eslint-disable-line no-use-before-define
  }
  const ask = () => {
    handle = subscribe({
      onReady: () => { refused = 0; ready() },
      onStop: (error) => {
        if (left) return
        if (!error) ask()
        else if (error.error === OPENED_BEFORE) again(error)
      },
    })
  }
  ask()
  return () => { left = true; handle.stop() }
}
