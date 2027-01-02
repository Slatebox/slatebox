import { postersIn } from '../media/media-lookup.mjs'
import { vendorIconAt } from '../../imports/api/common/vendor-icons/index.mjs'

/** Every photo a plan names: a photo note added, or another picture on a note (null takes one off and names none). */
export const photosIn = (plan) => (plan?.operations || [])
  .flatMap((op) => [op?.photo, op?.kind === 'update_nodes' ? op.changes?.photo : undefined])
  .filter((photo) => photo !== undefined && photo !== null)
  .map((photo) => photo?.url)
/** Whether a plan puts another picture on a note, or takes one off. */
const setsPicture = (plan) => (plan?.operations || []).some((op) => op?.kind === 'update_nodes' && op.changes && Object.hasOwn(op.changes, 'photo'))
/** Every background picture a plan sets (update_slate background.picture). */
export const backgroundPicturesIn = (plan) => (plan?.operations || [])
  .filter((op) => op?.kind === 'update_slate' && op.changes?.background?.picture !== undefined)
  .map((op) => op.changes.background.picture?.url)
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { tokenLike } from './principal.mjs'
import { ref, shareIdInput } from './slate-schemas.mjs'
import { isWorkshopOperation } from '../workshop-operation-api.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { applyAddComponent, isAddComponentPlan } from './component-add-op.mjs'
import { applyDeleteBoard, isDeleteBoardPlan } from './board-away-op.mjs'
import { splitRun } from '../common/run-plan.mjs'
import { designKeysRefusal } from '../common/design-fields.mjs'
import { runKept } from '../../imports/api/common/slate-operation-runs.mjs'
import { noteLeast } from '../../imports/api/common/solids/flag.mjs'
import { fieldsDiff, realSizeSentence, solidsRefusal, space3dOf } from '../common/solid-fields.mjs'
import { choreography, publicAction, withOwnGhosts } from '../agents/suggestions.mjs'
import { partsOf, receiptWith, undoRecord } from './slate-undo-record.mjs'
import { putBackFor, putExact } from './slate-put-back.mjs'
import { conflictWords, SlateSaveConflict } from '../slate-save-core.mjs'
import { drawingsIn, TOO_MUCH } from '../common/plain-stored.mjs'
import { normalizePlan, toStoredSlate } from 'slateboxjs/operations'
import { stickyPlan } from '../../imports/api/common/sticky-plan.mjs'
import { isOutsideAgent } from '../growth/adoption-core.mjs'
import { roomyPlan } from './roomy-words.mjs'
import { withIconLooks } from '../../imports/api/common/icon-plan.mjs'
import { forgivePlan, teachPlanError } from './plan-grammar.mjs'
import { isPictureCredits } from '../../imports/api/common/picture-credit.mjs'
import { pictureCreditFollow } from '../../imports/api/common/picture-credit-note.mjs'
import { architecturePlan } from '../../imports/api/common/architecture-look.mjs'
import { fitModelPlan } from './model-plan-fit.mjs'
import { mendModelPlan } from './model-plan-mend.mjs'
import { besideBoardsPlan } from './beside-boards.mjs'
import { deOverlapPlan, protectedPagePlan } from './drawing-keep-clear.mjs'
import { drawnToScale, shortLabelsPlan } from './label-room.mjs'
import { answerKeysOf } from '../learn/split.mjs'
import { splitAnswerKeys } from '../../imports/api/common/learn/quiz.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { PHOTOS_OFF } from './studio-gate.mjs'
import { withTheirPrices } from '../../imports/api/common/design/price.mjs'
import { withWholeLook } from '../../imports/api/common/design-art/look.mjs'
import { MAIN_BOARD, slateAsBoard } from '../../imports/api/common/slate-boards.mjs'
import { plansOf } from '../../imports/api/common/infographics/compile.mjs'
import { hasMarks, wordsInMarks } from '../infographics/given-source.mjs'

// Where update_slate's keys are stored: the fields the engine applier writes on
// the slate's options (slateboxjs/operations SLATE_KEYS). The line colour also
// recolours connectors, which are saved with the notes.
export const SLATE_OPTION_PATHS = {
  name: 'options.name',
  description: 'options.description',
  background: 'options.containerStyle',
  mindMapMode: 'options.mindMapMode',
  autoResizeNodesBasedOnText: 'options.autoResizeNodesBasedOnText',
  showGrid: 'options.viewPort.showGrid',
  snapToObjects: 'options.viewPort.snapToObjects',
  defaultLineColor: 'options.defaultLineColor',
  // an infographic's record (engine keys/slate.ts infographic; docs/infographics-contract.md §2.3)
  infographic: 'options.infographic',
  // the slate's real size and 3D ({v, mmPerUnit, unit, thickness})
  space3d: 'options.space3d',
}

// Slate keys only an undo or redo of a caller's own edit writes back (slates.undo after
// presentations.setStyle): the style record is worn with everything it brings, never set alone.
const STEP_OPTION_PATHS = { style: 'options.style' }

const result = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    mode: { type: 'string', enum: ['save', 'preview'] },
    shareId: { type: 'string' },
    revision: { type: 'integer', minimum: 0, description: 'The slate revision after this save (for a preview, as read).' },
    message: { type: 'string' },
    operations: { type: 'array', items: { type: 'object' } },
    report: {
      type: 'object',
      properties: {
        presentationOrder: { type: 'array', items: { type: 'string' } },
        edits: { type: 'array', items: { type: 'object' }, description: 'workshop_edits: what each edit did, in the sentence a person is told.' },
        movedCards: { type: 'array', items: { type: 'object' } },
        addedCards: { type: 'array', items: { type: 'string' } },
        removedCards: { type: 'array', items: { type: 'string' } },
        removedLanes: { type: 'array', items: { type: 'string' } },
        removedLinks: { type: 'array', items: { type: 'object' } },
        removedOutcomes: { type: 'array', items: { type: 'string' } },
        targets: { type: 'array', items: { type: 'string' }, description: 'The notes the edit touched, as the canvas names them (card-<id>, lane-<id>).' },
        undone: { type: 'string', description: 'undo_workshop_edit: the receipt it undid.' },
        addedBranches: { type: 'array', items: { type: 'object' } },
        updatedOutcomes: { type: 'array', items: { type: 'object' } },
        lines: { type: 'array', items: { type: 'object' } },
        removedLines: { type: 'array', items: { type: 'string' } },
      },
    },
    receiptId: { type: 'string', description: 'A saved workshop edit: pass it to undo_workshop_edit.' },
    outcome: {
      type: 'string',
      enum: ['saved', 'suggested'],
      description: 'suggested: an agent\'s canvas edit is shown live on the slate as suggestions for people there to keep or discard; nothing was saved yet (revision is unchanged). Its new notes\' ids work in your next edit. saved: the edit is saved.',
    },
    suggestion: { type: 'object', description: 'outcome suggested: the suggestion (actionId, items) as list_suggestions gives it.' },
    workshop: ref('Workshop'),
  },
  required: ['ok', 'mode', 'shareId', 'message', 'operations', 'report'],
}

// A knowledge check's answers in a workshop edit (an answer rule's questions with `key`): taken out of the edit, so the
// board never holds them, checked against the board the edit makes, and kept in the key store once it is saved
// (server/learn/split.mjs). → { plan, keep } where keep() stores them (nothing when the plan carried none).
function withoutAnswerKeys(slate, plan, deps) {
  const operations = Array.isArray(plan?.operations) ? plan.operations : []
  const at = operations.findIndex((op) => op?.kind === 'workshop_edits' && Array.isArray(op.edits) && Object.keys(splitAnswerKeys(op.edits).keys).length)
  if (at < 0) return { plan, keep: async () => {} }
  if (!deps.learn?.keys) throw problem(501, 'not_available', 'Knowledge checks are not available on this server, so their answers can\'t be kept.')
  const op = operations[at]
  const boardId = typeof op.boardId === 'string' ? op.boardId : MAIN_BOARD
  const workshop = slateAsBoard(slate, boardId)?.creative?.model?.workshop
  let split
  try {
    split = workshop ? answerKeysOf(workshop, op.edits) : { ...splitAnswerKeys(op.edits), keys: {} }
  } catch (error) {
    if (error?.name === 'LearnError') throw problem(error.status, error.code, error.message)
    throw error
  }
  const next = { ...plan, operations: operations.map((item, i) => (i === at ? { ...op, edits: split.edits } : item)) }
  return { plan: next, keep: () => (Object.keys(split.keys).length ? deps.learn.keys.set(slate._id, boardId, split.keys) : Promise.resolve()) }
}

// A workshop or map edit goes to the workshop core; anything else to the canvas reducer.
async function applyToWorkshop(principal, input, { deps, mode, idempotencyKey, resource: slate }) {
  let outcome
  const { plan, keep } = withoutAnswerKeys(slate, input.plan, deps)
  // Who the agent is on this slate, for the people there: its change is told by its name, with an Undo
  // (agent-board-moves.mjs). A preview is told of to nobody; a name that cannot be read never stops the save.
  let agent = null
  if (mode !== 'preview' && principal?.kind === 'agent' && deps.presence?.identify) {
    try {
      const who = await deps.presence.identify(principal, slate)
      // (plain: what it is called where no person's name may be read, a class's students among them)
      agent = who?.label ? { name: who.label, plain: who.via || null, agentId: who.agentId ?? who.agentKey ?? null } : null
    } catch (error) {
      console.error('[presence]', error?.message)
    }
  }
  try {
    outcome = await deps.applyWorkshopOperations({
      slate,
      token: tokenLike(principal),
      plan,
      userMessage: input.userMessage ?? '',
      dryRun: mode === 'preview',
      key: idempotencyKey ?? undefined,
      // a person's own click (Linear cards: ownWork, set by the server) is their change, and nobody else's is
      ...(principal.kind === 'person' && principal.ownWork && { person: { name: principal.ownWork.name } }),
      ...(agent && { agent }),
    })
  } catch (error) {
    if (error?.status && error.status < 500 && error.code) throw error
    throw problem(500, 'workshop_save_failed', 'The request could not be completed. Retry with the same key.')
  }
  // The answers are kept once the board that grades them is saved (never on a preview).
  if (mode !== 'preview' && outcome.status < 300) await keep()
  // The core's own receipt still says dryRun; the registry states the mode instead.
  const { dryRun: _dryRun, ...body } = outcome.body
  return { status: outcome.status, body }
}

// Everyone on the slate sees the agent that saved: its pointer goes to what the save touched.
// Only a save does this (never a preview or a held plan), and it never fails the save.
export async function showAgent(principal, slate, body, deps) {
  if (!deps.presence) return
  const report = body?.report || {}
  const created = new Set(report.created || [])
  const targets = Array.isArray(report.targets)
    ? report.targets
    : [...(report.created || []), ...(report.updated || []).filter((id) => !created.has(id))]
  try {
    await deps.presence.saved(principal, slate, { targets, message: body?.message || '' })
  } catch (error) {
    console.error('[presence]', error?.message)
  }
}

// A canvas plan is applied to the slate as stored, inside the save core, so a person's save
// that lands first is built on rather than overwritten. It names the revision it was made on
// (expectedRevision, required), and is refused only when a note or setting the plan changes was
// changed after that revision.
export const EXPECTED_REVISION_REQUIRED =
  'expectedRevision is required: send the revision slates.get returned (GET /api/v1/slates/{shareId}). A workshop or map edit carries it in its plan operation instead.'
// unset: an undo or redo (stepOf) may take a line's label position or size off again (CONNECTOR_UNSET_KEYS).
// back: an undo or redo, made from this server's own record of what the slate showed: a picture that was on a note comes back
// with it, wherever it is from (one chosen from a picture search is another site's), and never stops the rest coming back.
// asWas: what was made earlier (an undo, a redo, a kept suggestion): notes as small as they were then (noteLeast).
// ownPage: a design's page this server laid out and showed, being kept (exec/conversation.mjs): its thin lines stay thin.
function applyPlanTo(deps, target, plan, userMessage, requireMatches, { unset = false, back = unset, kept = false, asWas = back || kept, ownPage = false } = {}) {
  // Another picture on a note that is there is the design studio's (studio-gate.mjs): off, no plan may set one. What was on
  // the slate while it was on still comes back with an undo, and a kept suggestion still lands.
  if (!back && !kept && !designHere() && setsPicture(plan)) throw problem(501, 'not_available', PHOTOS_OFF)
  // A video note's poster must be a picture this app stored: never another host's address (every
  // viewer's browser would fetch it) nor another path on the app.
  if (deps.posterAllowed && postersIn(plan).some((poster) => !deps.posterAllowed(poster)))
    throw problem(400, 'invalid_operation_plan', 'A video note\'s poster must be a picture Slatebox stored. Leave poster out: media.lookup and slates.addMedia fetch and store it.')
  // A photo note's picture must be one this app stored (slates.addPhoto stores it): never another
  // host's address nor another path on the app.
  // A vendor icon (AWS, Azure, Google Cloud, Kubernetes) is a file this app serves as it came: a photo note may show it.
  if (!back && deps.photoAllowed && photosIn(plan).some((url) => !vendorIconAt(url) && !deps.photoAllowed(url)))
    throw problem(400, 'invalid_operation_plan', 'A photo note\'s picture must be a photo Slatebox stored. Add photos with slates.addPhoto, which stores them.')
  // A background picture is an https address (the engine refuses any other scheme) or, on this
  // app, a file a person uploaded: never another path on the app.
  if (deps.photoAllowed && backgroundPicturesIn(plan).some((url) => typeof url === 'string' && url.startsWith('/') && !deps.photoAllowed(url)))
    throw problem(400, 'invalid_operation_plan', 'A background picture is an https address or a picture a person uploaded to Slatebox (/files/...).')
  // A design's new look reaches the notes that wear it and its drawings in the same step (an undo writes them back itself).
  try {
    const named = (op) => deps.applySlateOperationPlanToJSON(target, { message: 'Which notes?', operations: [op] }, { requireMatches: false }).report?.updated ?? []
    // An untouched sticky note made an icon looks as when a person picks one (an undo writes back what was, a Keep what was suggested).
    const seen = asWas ? plan : withIconLooks(target?.nodes, unset ? plan : withTheirPrices(target?.nodes, plan), { named })
    const whole = !unset && designHere() ? withWholeLook(target?.nodes, seen, { named }) : seen
    // A save refuses an operation that matched nothing (409 no_match); a preview reports it.
    const settings = { ...(asWas || ownPage ? {} : noteLeast()), userMessage, requireMatches }
    const applied = deps.applySlateOperationPlanToJSON(target, whole, { ...settings, ...(unset && { unset: true }) })
    // the pictures' credits change with the pictures they name, in the same edit (an undo puts back what was there)
    const credits = !unset && (target?.nodes || []).some((node) => isPictureCredits(node?.options?.id)) ? pictureCreditFollow(applied.slate?.nodes) : []
    if (!credits.length || !Array.isArray(whole?.operations)) return applied
    return deps.applySlateOperationPlanToJSON(target, { ...whole, operations: [...whole.operations, ...credits] }, settings)
  } catch (error) {
    // The engine's own refusals (no_match, id_taken, connector_limit, ambiguous_selector)
    // carry a status, a code and details; the caller reads them as sent.
    if (error?.code && error?.status)
      throw problem(error.status, error.code, error.message, { details: error.details })
    throw problem(400, 'invalid_operation_plan', error.message)
  }
}

// A plan made on an older revision is applied to the slate as stored (a rebase) when nothing it
// changes was changed since. Two more rules keep that honest:
// - a note someone deleted since that the plan still names (by id) refuses the plan, naming the note,
//   rather than the plan silently skipping it (or matching nothing);
// - a plan applied on top of newer changes says so in its message.
// The notes removed after `expected` (the slate's window of remembered saves) that the plan names,
// less the ids the plan makes itself (made).
export function deletedTargets(current, plan, expected, made = []) {
  if (!Number.isSafeInteger(expected) || expected >= (current?.revision ?? 0)) return []
  const present = new Set((current.nodes || []).map((node) => node?.options?.id))
  const gone = new Set()
  for (const touch of current.recentTouches || []) {
    if (!(touch.revision > expected)) continue
    for (const [id, property] of touch.properties || []) if (property === '*' && !present.has(id)) gone.add(id)
  }
  if (!gone.size) return []
  const named = new Set()
  const walk = (value) => {
    if (typeof value === 'string') {
      if (gone.has(value)) named.add(value)
    } else if (Array.isArray(value)) value.forEach(walk)
    else if (value && typeof value === 'object') Object.values(value).forEach(walk)
  }
  walk(plan?.operations)
  const own = new Set(made)
  return [...named].filter((id) => !own.has(id))
}
function refuseDeleted(current, plan, expected, made) {
  const notes = deletedTargets(current, plan, expected, made)
  if (notes.length)
    throw new SlateSaveConflict(conflictWords(current, { expected, notes }), { revision: current.revision ?? 0, notes, fields: [] })
}
// The plan applied to `target`; a plan refused because a note it names was deleted since the
// caller's revision (it matched nothing, or names a note not on the slate) is that conflict, named.
function applyOrRefuseDeleted(apply, target, current, plan, expected) {
  let applied
  try {
    applied = apply(target)
  } catch (error) {
    if (error?.code === 'no_match' || error?.code === 'invalid_operation_plan') refuseDeleted(current, plan, expected)
    throw error
  }
  refuseDeleted(current, plan, expected, applied.report?.created)
  return applied
}
/** A caller's own plan that sets anything for 3D, or what a note is in a design, is refused while that is off (solids/flag.mjs, design/flag.mjs). */
function refuseWhileOff(plan) {
  const off = solidsRefusal(plan) ?? designKeysRefusal(plan)
  if (off) throw problem(off.status, off.code, off.message)
}

// What a save left out, in its words, with what a caller may do about a drawing that is more than a slate draws at once.
const USE_LESS = ' Use fewer copies, patterns, masks or clips, or a smaller drawing.'
const leftOutWords = ({ message }) => message + (message.includes(TOO_MUCH) ? USE_LESS : '')

// Refuses a suggestion for the drawings a save would leave out of the notes it adds, or whose drawing it changes: they are
// not shown to anyone either. (One that waits already, in an earlier suggestion, is not this one's.)
function refuseLeftOut(refused, base, after) {
  if (!refused) return
  // (its held pictures too, which a save leaves out likewise)
  const drawings = ({ nodes }, id) => {
    const pictures = new Set()
    const own = drawingsIn((nodes || []).find((node) => node.options?.id === id), '', 0, new Set(), pictures)
    return [...own, ...pictures].sort().join('\n')
  }
  const whys = refused.whys.filter((_, i) => drawings(after, refused.notes[i]) !== drawings(base, refused.notes[i]))
  if (!whys.length) return
  const one = whys.length === 1, many = one ? '1 drawing' : `${whys.length} drawings`
  const what = whys.every((why) => why === TOO_MUCH)
    ? `${many} ${one ? 'is' : 'are'} more than a slate can draw at once.`
    : `${many} can't be read. ${one ? '' : 'The first: '}${whys[0]}`
  throw problem(400, 'invalid_operation_plan', `Nothing was suggested: ${what}${whys.includes(TOO_MUCH) ? USE_LESS : ''}`)
}

// How applyPlanTo takes what was there before: as it was, whatever may be new on a slate today.
const AS_IT_WAS = Object.freeze({ unset: true, back: true, asWas: true })

/**
 * An undo or redo made on the slate as stored: `rest` by the engine's own applier, then what goes back exactly as it was
 * stored. An operation the engine refuses never stops the others: its parts join `left`. Answers
 *   result  as an applied plan answers (the whole step as its operations)
 *   runs    what each receipt holds: a plan of at most 50 operations an open canvas draws (the engine's own limit), those
 *           that draw what came back first, with `putBack`, which says exactly what that was
 */
function applyStep(deps, target, step, { message, userMessage, direction }) {
  const planned = (operations) => ({ message, operations })
  const nothing = { created: [], updated: [], deleted: [], connected: [], disconnected: [], connectionsUpdated: [], operations: [], skipped: [], warnings: [], unchanged: false }
  const asIs = { slate: toStoredSlate({ options: target.options, nodes: target.nodes }), materializedPlan: planned([]), report: nothing }
  let made = asIs
  if (step.rest.length) {
    try {
      made = applyPlanTo(deps, target, planned(step.rest), userMessage, true, AS_IT_WAS)
    } catch (error) {
      if (!(error?.status < 500)) throw error
      const operations = []
      for (const operation of step.rest) {
        try {
          made = applyPlanTo(deps, made.slate, planned([operation]), userMessage, true, AS_IT_WAS)
          operations.push(...made.materializedPlan.operations)
        } catch (refusal) {
          if (!(refusal?.status < 500)) throw refusal
          step.left.push(...partsOf(operation))
        }
      }
      made = { slate: made.slate, materializedPlan: planned(operations), report: { ...nothing, updated: operations.flatMap((op) => (op.kind === 'update_nodes' ? op.target.ids : [])) } }
    }
  }
  putExact(made.slate, step.exact, direction)
  const others = [...step.redrawn, ...made.materializedPlan.operations]
  const operations = [...step.drawing, ...others]
  const back = { created: step.exact.notes.map(([id]) => id), connected: step.exact.lines.map(([id]) => id), updated: step.exact.changedNotes.map(([id]) => id), connectionsUpdated: step.exact.changedLines.map(([id]) => id) }
  const report = { ...made.report }
  for (const [key, ids] of Object.entries(back)) report[key] = [...new Set([...ids, ...(report[key] ?? [])])]
  const putBack = putBackFor(made.slate, step.exact)
  const drawing = plansOf(step.drawing, message)
  if (putBack && !drawing.length) drawing.push(planned([]))
  return {
    result: { slate: made.slate, materializedPlan: planned(operations), report },
    runs: [
      ...drawing.map((part, index) => ({ plan: part, ...(putBack && { putBack: index === 0 ? putBack : {} }) })),
      ...plansOf(others, message).map((part) => ({ plan: part })),
      ...(operations.length || putBack ? [] : [{ plan: planned([]) }]),
    ],
  }
}

export const rebasedWords = (message, expected, revision) =>
  `${message ? `${message} ` : ''}Applied on top of newer changes: the slate was at revision ${revision}, not ${expected}, and none of those changes touched what this edit changes.`.trim()

// attribution: which agent a kept suggestion or an undo came from (on the run every canvas draws).
// onApplied({ before, after, revision }): told what a save changed (an agent editing directly is filed as one action).
// source: the writer the save log names. A step that puts other people's words or drawings on the slate names itself
// ('reveal', 'library', 'brand'), and so does an undo or redo (it puts back what was there, whoever made it), so a
// sign-off never takes them for the caller's own work (server/attestations/core.mjs ownWorkOnly).
// savedAtOnce: this action saves for an agent whose edits are only suggested too, so its undo does as well.
// stepOf: an undo or redo (slates.undo/redo) names the edit it takes back or makes again (see slate-undo.mjs), and wordsUntil
// when that edit's receipt loses its words: this one holds the same.
// step(current): what that undo or redo does to the slate as stored (slate-undo-record.mjs stepPlan), in place of a plan.
export async function applyToCanvas(principal, input, { deps, mode, now, idempotencyKey, resource: slate, attribution = null, onApplied = null, stepOf = null, recordWrite = false, source = stepOf ? 'undo' : 'operations', ownPage = false, asSeen = false, classChecked = false, savedAtOnce = false, step = null, wordsUntil = null }) {
  const { plan, userMessage = '', expectedRevision } = input
  if (expectedRevision === undefined)
    throw problem(400, 'invalid_request', EXPECTED_REVISION_REQUIRED, { details: { field: 'expectedRevision' } })
  // An infographic's record (its facts, the person's approvals, the hero count) is written by the infographics
  // actions (recordWrite), a person's Keep of what they held (attribution.kept) or an undo; an agent's own
  // update_slate never writes it (it could approve its own numbers or reset the hero count).
  if (principal.kind === 'agent' && !recordWrite && !attribution?.kept && !attribution?.undo && !stepOf && (plan?.operations || []).some((op) => op?.kind === 'update_slate' && op.changes && Object.hasOwn(op.changes, 'infographic')))
    throw problem(403, 'infographic_record', 'An infographic changes through infographics.update (update_infographic), not update_slate.')
  // (what was stored or suggested while 3D or the studio was on still goes back, or lands, with it off)
  if (!attribution && !stepOf) refuseWhileOff(plan)
  let taken = null
  const apply = (target) => {
    if (!step) return applyPlanTo(deps, target, plan, userMessage, mode !== 'preview' && !(asSeen && (target.revision ?? 0) === expectedRevision), { unset: Boolean(stepOf), back: Boolean(stepOf || attribution?.undo), kept: Boolean(attribution?.kept), asWas: Boolean(attribution || stepOf), ownPage })
    taken = applyStep(deps, target, step(target), { message: plan.message, userMessage, direction: stepOf.undo ? 'undo' : 'redo' })
    return taken.result
  }
  // built: the revision the plan was applied on, when newer than the one the caller read.
  // refused: the drawings that can't be read, which the save leaves out (common/plain-stored.mjs).
  const respond = (result, revision, built = expectedRevision, refused = null) => ({
    ok: true,
    shareId: slate.shareId,
    revision,
    message: built > expectedRevision ? rebasedWords(result.materializedPlan.message, expectedRevision, built) : result.materializedPlan.message,
    operations: result.materializedPlan.operations,
    report: refused ? { ...result.report, warnings: [...(result.report?.warnings || []), leftOutWords(refused)] } : result.report,
  })
  // What a plan stores: the notes, and the slate settings its update_slate operations change.
  const setFor = (applied) => {
    const set = { nodes: applied.slate.nodes }
    for (const operation of applied.materializedPlan.operations) {
      if (operation.kind !== 'update_slate') continue
      Object.keys(operation.changes).forEach((key) => {
        const path = { __proto__: null, ...SLATE_OPTION_PATHS, ...(stepOf && STEP_OPTION_PATHS) }[key]
        // A slate key the engine accepts but this route cannot save is a contract gap, not a silent no-op.
        if (!path) throw problem(500, 'unsaved_slate_key', `The slate key ${key} cannot be saved by this server.`)
        set[path] = path.split('.').reduce((value, part) => value?.[part], applied.slate)
        // Taken off again: stored as null, which reads as none (an undefined in $set is dropped, and would leave it).
        if (key === 'space3d') set[path] ??= null
        // A slate that wears a style keeps its background in the style's record too (the engine
        // writes overrides.bg and overrides.background), so Revert to original and the style worn
        // again keep it: the record is saved with it.
        if (key === 'background' && applied.slate.options?.style) set['options.style'] = applied.slate.options.style
      })
    }
    return set
  }
  const conflict = (error) => problem(409, 'slate_changed', error.message, { details: error.details })
  if (mode === 'preview') {
    // A preview names the conflict its save would meet.
    let previewed
    let refused = null
    try {
      previewed = applyOrRefuseDeleted(apply, slate, slate, plan, expectedRevision)
      refused = (await deps.saveCore.check({ current: slate, set: setFor(previewed), expectedRevision }))?.refused
    } catch (error) {
      if (error?.code === 'slate_changed') throw conflict(error)
      throw error
    }
    return { status: 200, body: respond(previewed, slate.revision ?? 0, expectedRevision, refused) }
  }
  // Run receipts are unique per token and key. A key that already names a receipt (one
  // written before the registry kept its own record) is refused before the slate changes.
  if (
    idempotencyKey &&
    (await deps.operationRuns.findOneAsync({ tokenId: principal.tokenId, idempotencyKey }))
  )
    throw problem(409, 'idempotency_conflict', 'That key belongs to a different request. Use a new key.')
  let result
  let saved
  let before = null
  // What this edit changed, as it found the slate and as it stored it: what slates.undo puts back.
  let undoable = null
  try {
    saved = await deps.saveCore.save({
      slateId: slate._id,
      actor: principal,
      source,
      classChecked,
      expectedRevision,
      conditions: {
        userId: slate.userId,
        orgId: slate.orgId ?? null,
        ...sharedSaveConditions(slate, principal.userId),
      },
      build(current) {
        before = current
        result = applyOrRefuseDeleted(apply, current, current, plan, expectedRevision)
        const settingKeys = result.materializedPlan.operations.flatMap((operation) => operation.kind === 'update_slate' ? Object.keys(operation.changes || {}) : [])
        // An agent's work kept or undone through its suggestions (attribution) is not the caller's
        // applyOperations edit: suggestions.decide undoes it per agent action, and a person's Keep is a
        // step of their canvas history (ownStep), never slates.undo's.
        undoable = stepOf || attribution ? null : undoRecord(current, result.slate, settingKeys)
        return { set: setFor(result) }
      },
    })
  } catch (error) {
    if (error?.code === 'slate_changed') throw conflict(error)
    if (error?.code === 'save_refused')
      throw problem(409, 'slate_changed', 'The slate changed while the operation was being applied. Refresh and retry.')
    throw error
  }
  const response = {
    ...respond(result, saved.revision, saved.saved ? saved.revision - 1 : expectedRevision, saved.refused),
    ...(principal.withdrawsSuggestions === true && !undoable && !stepOf && !attribution && { changedNothing: true }),
  }
  // An open canvas draws a run of at most 50 operations (the engine's own limit): a longer undo or redo is sent as
  // several, in order, as an import is (slate-import-core.mjs saveIntoSlate).
  const [first, ...more] = taken
    ? taken.runs.map(({ plan: made, ...part }) => ({ ...splitRun(made, result.slate), ...part }))
    : [{ ...splitRun(result.materializedPlan, result.slate) }]
  const parts = more.length ? { parts: more.length + 1 } : {}
  await deps.operationRuns.insertAsync(receiptWith({
    userId: principal.userId,
    tokenId: principal.tokenId,
    slateId: slate._id,
    slateShareId: slate.shareId,
    idempotencyKey: idempotencyKey || null,
    revision: saved.revision,
    ...parts,
    ...first,
    userMessage,
    report: result.report,
    response: { ...response, mode },
    ...(attribution && { agent: attribution }),
    // what it replaced, as fingerprints: the live room may still hold it (server/replaced-values.mjs)
    ...deps.replaced?.of(slate._id, before?.nodes, result.slate.nodes),
    // an undo or redo names the edit it took back or made again, and is not an edit to undo itself
    ...(stepOf ? { stepOf } : {}),
    createdAt: now(),
    ...runKept(now()),
    ...(wordsUntil && { wordsUntil }),
    // slates.undo and slates.redo: an edit of the caller's own keeps what it changed
  }, undoable, savedAtOnce ? { savedAtOnce } : {}))
  for (const [index, part] of more.entries()) {
    const at = now() + index + 1
    await deps.operationRuns.insertAsync({
      userId: principal.userId, tokenId: principal.tokenId, slateId: slate._id, slateShareId: slate.shareId, idempotencyKey: null,
      revision: saved.revision, ...parts, ...part, userMessage, report: {}, stepOf, createdAt: at, ...runKept(at), ...(wordsUntil && { wordsUntil }),
    })
  }
  if (onApplied) await onApplied({ before, after: result.slate, revision: saved.revision })
  return { status: 201, body: response }
}

/** The run of an earlier version an agent put back (slate-versions/core.mjs `receipt`), with what it changed: its slates.undo takes that back as any edit of its. */
export const restoreReceipt = (run, before, after) => receiptWith(run, undoRecord(before, after, Object.keys({ ...SLATE_OPTION_PATHS, ...STEP_OPTION_PATHS })))

// Slate settings are not suggested (there is no ghost of a background): a person changes them, or
// an agent a person lets edit directly. One is held with the agent's notes: the slate's real size and 3D
// (space3d), which its measured parts mean nothing without. The waiting card says so.
export const SETTINGS_NEED_DIRECT =
  'Slate settings (update_slate) are changed by a person, or by an agent a person lets edit directly. Suggest notes and lines instead.'

/**
 * An agent's canvas edit, as suggestions everyone on the slate sees live: applied to the slate with
 * the agent's own waiting notes in it (so it builds on what it suggested), checked as a save would
 * be, and filed for people to keep or discard. Nothing is saved; the pointer goes to each ghost.
 */
export async function suggestToCanvas(principal, input, ctx, who) {
  const { deps, resource: slate, ownPage = false } = ctx
  const { plan, userMessage = '', expectedRevision } = input
  if (expectedRevision === undefined)
    throw problem(400, 'invalid_request', EXPECTED_REVISION_REQUIRED, { details: { field: 'expectedRevision' } })
  refuseWhileOff(plan)
  const settingOps = (plan?.operations || []).filter((operation) => operation?.kind === 'update_slate')
  if (settingOps.some(({ changes }) => !changes || Object.keys(changes).join() !== 'space3d'))
    throw problem(409, 'needs_direct_edit', SETTINGS_NEED_DIRECT)
  const store = deps.suggestions
  const own = (await store.list(slate._id)).filter((action) => action.agentId === who.agentId)
  const base = withOwnGhosts(slate, own)
  let applied
  try {
    applied = applyOrRefuseDeleted((target) => applyPlanTo(deps, target, plan, userMessage, true, { ownPage }), base, slate, plan, expectedRevision)
    const checked = await deps.saveCore.check({ current: slate, set: { nodes: applied.slate.nodes, ...(settingOps.length && { 'options.space3d': applied.slate.options?.space3d ?? null }) }, expectedRevision })
    refuseLeftOut(checked?.refused, base, applied.slate)
  } catch (error) {
    if (error?.code === 'slate_changed') throw problem(409, 'slate_changed', error.message, { details: error.details })
    throw error
  }
  const message = applied.materializedPlan.message || userMessage
  // input.settings: slate settings held with the suggestion, saved when a person keeps it (server callers only)
  const settings = Array.isArray(input.settings) && input.settings.length ? input.settings : null
  // The real size this plan sets, as the change from what the slate stores now (base may hold a size of the agent's own
  // that still waits): null when the plan sets none, or sets what is there already.
  const wanted = settingOps.length ? space3dOf(applied.slate) : null
  const space3d = settingOps.length ? fieldsDiff(space3dOf(slate), wanted) : undefined
  // input.front: the notes this plan brings in front of everything, done when a person keeps it (server callers only)
  // input.asked: what a server caller was asked for, so the same request finds what already waits (designs.start)
  const { action, changedEarlier, heldSize } = await store.suggest(principal, slate, { base, after: applied.slate, message, identity: who, settings, front: input.front?.length ? input.front : null, space3d, asked: input.asked })
  // Shown only to the person who asked (action.onlyFor): its pointer, which every screen draws, says
  // neither the answer's words nor where its ghosts are.
  const onlyAsker = Boolean(action?.onlyFor)
  if (action && deps.presence) {
    const { targets, point } = onlyAsker ? { targets: [], point: null } : choreography(action.items)
    try {
      await deps.presence.saved(principal, slate, onlyAsker ? { targets, point, message: '', say: 'Suggesting to the person who asked' } : { targets, point, message, say: 'Suggesting ' + action.summary })
    } catch (error) {
      console.error('[presence]', error?.message)
    }
  }
  let said = action
    ? onlyAsker
      ? `Suggested on the slate: ${action.summary}, shown only to the person who asked, for them to keep or discard. Nothing is saved until then; the new notes' ids work in your next edit.`
      : `Suggested on the slate: ${action.summary}, shown live to everyone there for a person to keep or discard. Nothing is saved until then; the new notes' ids work in your next edit.`
    : changedEarlier ? 'Your waiting suggestions were changed.' : 'Nothing to suggest: the edit changes nothing.'
  if (heldSize) said += ` ${realSizeSentence(heldSize)}`
  // Suggested on the slate as it is now, newer than the revision the caller read.
  if (action && (slate.revision ?? 0) > expectedRevision) said = rebasedWords(said, expectedRevision, slate.revision ?? 0)
  return {
    status: action || changedEarlier ? 202 : 200,
    body: {
      ok: true,
      shareId: slate.shareId,
      revision: slate.revision ?? 0,
      message: said,
      operations: applied.materializedPlan.operations,
      report: applied.report,
      outcome: 'suggested',
      // for a host that says so to its caller (mcp/google.mjs): an edit that changed nothing is not an edit to undo
      ...(principal.withdrawsSuggestions === true && !action && !changedEarlier && { changedNothing: true }),
      ...(action && { suggestion: publicAction(action) }),
    },
  }
}

// Every caller's canvas plan is read in the grammar agents reach for first (plan-grammar.mjs: `ids` beside the
// operation, CSS words for look keys, `nodes: [...]`, no message), and a refused canvas plan is answered with what was
// wrong, what that kind takes and one example that passes. A form with two meanings is refused with the one fix.
// A plan the canvas core checks is any plan that is not a workshop edit or a library component: one with a kind
// the canvas does not have (add_text, move_nodes), no operations or a null operation is taught too, with the kinds.
const toCanvasCore = (plan) => !isAddComponentPlan(plan) && !isDeleteBoardPlan(plan) && !(Array.isArray(plan?.operations) && plan.operations.some((op) => isWorkshopOperation(op?.kind)))

function withGrammar(handler) {
  return async (principal, sent, ctx) => {
    const slate = ctx.resource
    // before the grammar, which would answer a key it does not know in words of its own
    if (toCanvasCore(sent.plan)) refuseWhileOff(sent.plan)
    const input = isAddComponentPlan(sent.plan) || isDeleteBoardPlan(sent.plan) ? sent : readGrammar(sent, slate)
    try {
      return await handler(principal, input, ctx)
    } catch (error) {
      if (error?.code !== 'invalid_operation_plan' || !Array.isArray(error.details?.errors) || !toCanvasCore(input.plan)) throw error
      const taught = teachPlanError(error, input.plan, slate)
      throw taught ? problem(error.status ?? 400, error.code, taught.message, { details: taught.details }) : error
    }
  }
}

function readGrammar(input, slate) {
  const read = forgivePlan(input.plan)
  if (read.problems.length) {
    const taught = teachPlanError({ details: { errors: read.problems } }, read.plan, slate)
    throw problem(400, 'invalid_operation_plan', taught.message, { details: taught.details })
  }
  if (!read.changes.length) return input
  const { expectedRevision, userMessage } = read.lifted
  if (expectedRevision !== undefined && input.expectedRevision !== undefined && expectedRevision !== input.expectedRevision)
    throw problem(400, 'invalid_request', `The plan says revision ${expectedRevision} and the edit says ${input.expectedRevision}. Send expectedRevision once, beside the plan.`, { details: { field: 'expectedRevision' } })
  console.info('[slates.applyOperations] plan read:', read.changes.slice(0, 6).join(' ')) // eslint-disable-line no-console
  return {
    ...input,
    plan: read.plan,
    ...(input.expectedRevision === undefined && expectedRevision !== undefined && { expectedRevision }),
    ...(!input.userMessage && userMessage !== undefined && { userMessage }),
  }
}

export default defineAction({
  id: 'slates.applyOperations',
  title: 'Edit a slate',
  description:
    'mode "preview" shows the result without saving. Every edit names the revision it was made on: a canvas plan (notes and connections) sends expectedRevision, the revision slates.get returned; a workshop or map plan holds one operation with its own expectedRevision (workshop.revision), and saving it requires an Idempotency-Key. Without it the edit is refused with 400 invalid_request naming expectedRevision. On a workshop, workshop_edits makes 1 to 50 edits (add, move, rename, remove cards and lanes) by the rules people meet; a refusal answers 409 edit_refused with the sentence a person sees, and a move the rules refuse answers 409 move_refused. A saved workshop edit answers with a receiptId that undo_workshop_edit takes. A slate holds up to 8 boards: a workshop operation names its board (boardId, from slates.get boards[]); on a slate of several boards one that names none is refused with 400 board_required listing them. add_component adds a library component (components.list) beside the slate\'s notes and boards and answers with its boardId; it carries its own expectedRevision (the slate revision). A canvas plan saved by an agent is shown live on the slate as suggestions (outcome "suggested", 202) for people there to keep or discard, unless a person lets that agent edit directly; its new notes\' ids work in the next edit.',
  toolset: 'slates',
  kind: 'write',
  // A canvas plan may delete notes and connections (delete_nodes, disconnect_nodes).
  destructive: true,
  scope: 'slates:write',
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/operations', operationId: 'applySlateOperations' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  replay: 'stored',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      userMessage: { type: 'string', default: '', description: 'What the person asked for, in their words.' },
      expectedRevision: {
        type: 'integer',
        minimum: 0,
        description:
          'Required with a canvas plan: the slate revision you read (slates.get, GET /slates/{shareId}). The edit is refused with 409 slate_changed only if a note or setting it changes was changed after that revision; adding notes never conflicts. Leaving it out is refused with 400 invalid_request. Workshop and map edits carry their own expectedRevision in the plan, and send none here.',
      },
      plan: {
        type: 'object',
        'x-validated-by': 'handler',
        oneOf: [ref('CanvasPlan'), ref('WorkshopEditsPlan'), ref('WorkshopUndoPlan'), ref('WorkshopMovePlan'), ref('PresentationOrderPlan'), ref('WorkshopLinePlan'), ref('WorkshopReshapePlan'), ref('MapAuthoringPlan'), ref('AddComponentPlan'), ref('DeleteBoardPlan')],
      },
    },
    required: ['shareId', 'plan'],
    additionalProperties: false,
  },
  output: result,
  load: loadSlate(true),
  failure: { code: 'operation_failed', message: 'The request could not be completed. Retry with the same key.' },
  tool: { name: 'edit_slate', core: true, title: 'Edit a diagram, mind map or whiteboard', description: 'Edit a slate (a diagram, mind map, whiteboard or board): add, change, connect, lay out or remove notes and lines, draw or tidy freehand ink, add boards such as a retro, and edit boards (cards, lanes, rules, plan weeks, budgets, presentation order; name the board on a slate with several). One call saves atomically; mode "preview" shows the result without saving. Your canvas edits appear live as suggestions people on the slate keep or discard. show_slate shows the result in the conversation. A saved edit\'s result names the slate\'s link.' },
  handler: withGrammar(async (principal, input, ctx) => {
    const slate = ctx.resource
    const requested = input.plan?.operations
    const workshopPlan = Array.isArray(requested) && requested.some((op) => isWorkshopOperation(op?.kind))
    await refuseWhilePaused(principal, ctx)
    // A canvas plan the in-app conversation's model wrote (modelPlans: sessionPrincipal): slips with
    // one meaning only (a count written "3", a missing count beside the new notes' ids) are repaired
    // before the plan is checked (normalizePlan); anything else is refused as written. Tokens, MCP
    // and the API get the edit grammar (withGrammar) and nothing more. An architecture the model (or the person's typed steps)
    // drew is then dressed: each note naming a cloud service gets its role's shape and the vendor's
    // icon, the other parts their role's shape and icon, never plain rectangles
    // (architecture-look.mjs), with the slate's icon credit legend. Keep replays the same input
    // on the same slate, so it saves what the preview showed. On a slate with boards, the drawing lands beside them.
    const canvas = async (inputs) => {
      // A sticky note an agent or a chat asks for is the one a person makes here (sticky-plan.mjs).
      // A design's page being kept is saved as it was shown: its words are fitted already, and grown notes would push what stands
      // below them down the page.
      if (principal.modelPlans && ctx.ownPage) return canvasEdit(principal, inputs, ctx)
      if (!principal.modelPlans) {
        const plan = stickyPlan(inputs.plan)
        return canvasEdit(principal, { ...inputs, plan: isOutsideAgent(principal) && !principal.apps ? roomyPlan(plan) : plan }, ctx)
      }
      // Its words and notes land as the model meant them: line breaks it escaped twice read as line
      // breaks, and each note it places is as tall as its words, the notes below flowed down so none
      // overlaps (model-plan-fit.mjs).
      // (with the applier the edit itself is made with: a copy refused over a color would leave the drawing where it is)
      const onCopy = (plan) => ctx.deps.applySlateOperationPlanToJSON(structuredClone({ ...slate, nodes: slate.nodes || [] }), { message: plan.message || 'Preview', operations: plan.operations }, { ...noteLeast(), requireMatches: false })
      // Its slips with one meaning only (an id written as "id", a shape or a look the canvas names another way or
      // does not have) are mended first, so a draft is not refused, and its repair paid for, over a word (model-plan-mend.mjs).
      const mended = mendModelPlan(inputs.plan)
      if (mended.changes.length) console.info('[slates.applyOperations] model plan mended:', mended.changes.slice(0, 6).join(' ')) // eslint-disable-line no-console
      // The welcome page's own notes (its chips, title and landscape) are not the model's to move, resize or delete
      // (drawing-keep-clear.mjs): those changes are taken out, and a plan that asked only for them is refused.
      const guarded = protectedPagePlan(stickyPlan(normalizePlan(mended.plan).plan), slate, { apply: onCopy })
      if (guarded.refused) throw problem(409, 'edit_refused', 'The welcome page stays as it is, so its chips keep working. Ask for a drawing beside it instead.')
      const normalized = fitModelPlan(shortLabelsPlan(guarded.plan, inputs.userMessage), slate.nodes || []).plan
      const credits = ctx.deps.iconCredits
      const dressed = architecturePlan(normalized, {
        request: inputs.userMessage || normalized?.message || '',
        nodes: slate.nodes || [],
        apply: (plan) => onCopy(plan).slate.nodes,
        record: credits && Array.isArray(normalized?.operations) ? await credits.get(slate._id) : null,
        credits: Boolean(credits),
      })
      // A drawing that would land on a board, the welcome page or notes already there is moved clear of them, its
      // layout kept (beside-boards.mjs: a board's lanes and title row are drawn from its model, not stored as notes).
      // One drawing's notes never overlap each other (drawing-keep-clear.mjs), and the drawing lands clear of every
      // note already on the slate, not only of its boards and the welcome page.
      const spread = deOverlapPlan(dressed.plan, slate, { apply: onCopy, labels: !drawnToScale(`${inputs.userMessage || ''} ${normalized?.message || ''}`) })
      const beside = besideBoardsPlan(spread.plan, slate, { apply: onCopy })
      const result = await canvasEdit(principal, { ...inputs, plan: beside.plan }, ctx)
      if (ctx.mode !== 'preview' && dressed.record && credits) await credits.set(slate._id, dressed.record)
      return result
    }
    refuseWordsInMarks(slate, input, ctx)
    let result
    // A library component: the board the chat's Add adds, placed beside the slate's notes.
    if (isAddComponentPlan(input.plan)) result = await applyAddComponent(principal, input, ctx)
    else if (isDeleteBoardPlan(input.plan)) result = await applyDeleteBoard(principal, input, ctx, await canvasEditRoute(principal, ctx))
    else if (slate.creative?.model?.kind === 'workshop') {
      // A slate's drawing is the notes beside whatever it holds, and a workshop is drawn on that
      // same canvas: a canvas plan edits those notes, as the in-app conversation can; a workshop
      // plan edits the workshop.
      if (!workshopPlan) result = await canvas(input)
      else {
        if (input.expectedRevision !== undefined)
          throw problem(400, 'invalid_request', 'A workshop or map edit carries its expectedRevision inside the plan operation.')
        result = await applyToWorkshop(principal, input, ctx)
      }
    } else {
      if (slate.creative?.model || workshopPlan)
        throw problem(400, 'invalid_operation_plan', 'Choose an operation supported by this type of slate.')
      result = await canvas(input)
    }
    if (ctx.mode === 'save' && result.status === 201) await showAgent(principal, slate, result.body, ctx.deps)
    return result
  }),
})

/** A number's mark ("No source yet") is no place for its source: refused with the call that gives the number one (infographics/given-source.mjs). */
function refuseWordsInMarks(slate, { plan }, { deps }) {
  if (!hasMarks(slate.nodes) || !Array.isArray(plan?.operations) || !plan.operations.some((op) => typeof op?.changes?.text === 'string')) return
  let after
  // (a plan that cannot be applied is refused for its own reason below)
  try { after = deps.applySlateOperationPlanToJSON(structuredClone({ ...slate, nodes: slate.nodes || [] }), { message: 'Preview', operations: normalizePlan(plan).plan.operations.filter((op) => op?.kind === 'update_nodes') }, { ...noteLeast(), requireMatches: false }).slate } catch { return }
  if (wordsInMarks(slate.nodes, after.nodes).length)
    throw problem(409, 'number_mark', 'That note is the mark of a number with no source, not a place for words. Give the number its source: slatebox.infographics.update({ shareId, sources: [{ numbers: ["10,000"], name, url }] }), with the name and address the person gave; leave numbers out for all of them. The mark goes, and the source stands at the foot of the page.')
}

/**
 * Pause all agents (agents.control): anyone who may edit the slate stops every agent's edits on it. An action that changes
 * a slate asks this first, before it fetches, stores or counts anything. A person, a preview and a call on no slate pass, and
 * so does Slatebox's own phone app, whose photos are the person's own edit (canvasEditRoute).
 */
export async function refuseWhilePaused(principal, { deps, mode, resource: slate }) {
  if (!slate || !deps.suggestions || principal.kind !== 'agent' || principal.firstParty === 'viewer' || mode !== 'save') return
  if ((await deps.suggestions.controlsOf(slate._id)).paused)
    throw problem(423, 'agents_paused', 'People on this slate paused its agents. Ask one of them to resume agents, then retry.')
}

/**
 * How canvasEdit lands this caller's edit, decided before anything is applied (a caller with slate settings to save
 * beside the notes saves them in the same edit when it saves, and holds them with the suggestion when it suggests):
 * { kind: 'save' } as it stands (a person, a preview, the Slatebox agent on an approved task, ...),
 * { kind: 'direct', who } saved and filed as the agent's one undoable action, or { kind: 'suggest', who }.
 */
export async function canvasEditRoute(principal, { deps, mode, resource: slate }) {
  const store = deps.suggestions
  // Slatebox's own phone app (principal.firstParty 'viewer') adds the person's own photos: their edit, not an agent's.
  // What a person keeps in Ask Slatebox (principal.personKeeps) was offered to them there.
  if (!store || principal.kind !== 'agent' || (principal.builtin === 'slatebox' && principal.suggest !== true) || principal.firstParty === 'viewer' || principal.personKeeps || mode !== 'save' || !deps.presence?.identify)
    return { kind: 'save', who: null }
  const who = await deps.presence.identify(principal, slate)
  // An agent whose answers are shown only to the person who asked (principal.onlyOwnerSees: Slack)
  // always suggests: saving directly would show another service's private text to everyone.
  const direct = principal.onlyOwnerSees !== true && ((principal.builtin === 'recipe' && principal.direct === true) || (await store.modeOf(slate._id, who.agentId, Boolean(deps.agentOptions?.editDirectly?.()))) === 'direct')
  return { kind: direct ? 'direct' : 'suggest', who }
}

// A canvas plan. An agent's save is a suggestion (ghosts everyone on the slate sees, for a person
// to keep), unless a person let that agent edit directly; then it saves, filed as one undoable
// action. The Slatebox agent works on tasks a person assigned and approved, and saves, except on a
// draft task (principal.suggest: ideas.cluster's grouping), where it suggests too; a person's
// own edits and every preview are unchanged. A recipe's run (principal.builtin 'recipe', built by
// the recipes runtime) saves directly only when it says so (principal.direct): on a slate the recipe
// made, once its owner chose "Apply future updates automatically"; otherwise it suggests too.
export async function canvasEdit(principal, input, ctx, route = null) {
  await refuseWhilePaused(principal, ctx) // (its caller asked before it fetched or stored anything; none is let by here)
  const { kind, who } = route ?? (await canvasEditRoute(principal, ctx))
  if (kind === 'save') return applyToCanvas(principal, input, ctx)
  if (kind === 'suggest') return suggestToCanvas(principal, input, ctx, who)
  const { deps, resource: slate } = ctx
  const store = deps.suggestions
  const result = await applyToCanvas(principal, input, {
    ...ctx,
    onApplied: ({ before, after, revision }) =>
      store.applied(principal, slate, { before, after, revision, message: input.plan?.message || input.userMessage || '', identity: who }),
  })
  return { ...result, body: { ...result.body, outcome: 'saved' } }
}
