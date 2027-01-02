// add_component on slates.applyOperations: a library component added to a slate by exec or an
// agent, through the same door as the chat's Keep (component-add.mjs). The board is placed beside
// the slate's notes and its other boards as they stand when it is saved (a slate holds up to 8), and
// open pages draw it live (they hear the slate's conversation revision move, with the board's place).
import { problem } from './errors.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { boardNamesSlate, componentAddition, componentPlacing, firstBoardInstead, readComponentRequest } from '../../imports/api/common/component-add.mjs'
import { workshopNodeIds } from 'slateboxjs/workshops/model'
import { rulebook } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { catalogSamples as samples } from 'slateboxjs/workshops/samples'
import { doneBefore, pastWords } from '../edit-receipts.mjs'
import { runKept } from '../../imports/api/common/slate-operation-runs.mjs'
import { exampleSource, toolSource } from '../../imports/api/common/tool-boards.mjs'


export const isAddComponentPlan = (plan) => Array.isArray(plan?.operations) && plan.operations.some((op) => op?.kind === 'add_component')

function readPlan(plan) {
  const ops = plan.operations
  if (ops.length !== 1 || typeof plan.message !== 'string' || !plan.message.trim())
    throw problem(400, 'invalid_operation_plan', 'An add_component plan holds one operation and a message.')
  const op = ops[0]
  const extra = Object.keys(op).filter((key) => !['kind', 'component', 'library', 'topic', 'spec', 'expectedRevision'].includes(key))
  if (extra.length) throw problem(400, 'invalid_operation_plan', 'add_component takes component (or library), topic or spec, and expectedRevision only.')
  if (!Number.isSafeInteger(op.expectedRevision) || op.expectedRevision < 0)
    throw problem(400, 'invalid_request', 'add_component names the slate revision it was made on (expectedRevision, from slates.get).', { details: { field: 'expectedRevision' } })
  let request
  try { request = readComponentRequest(op) } catch (error) { throw problem(400, error.code || 'invalid_component', error.message) }
  return { ...request, expectedRevision: op.expectedRevision }
}

// A board Slatebox made for this person, on a slate of theirs: where its cards come from, said beside it (tool-boards.mjs).
function sourceOf({ item }, workshop, { slate, principal }) {
  const source = item?.provenance?.source
  if (!source || item.authorId !== principal.userId || slate.userId !== principal.userId || workshop.kind) return null
  return source.from === 'tool' ? toolSource(source) : exampleSource(workshop, source)
}

const lines = (workshop) => (workshop.behaviour ? rulebook().lines(workshop) : [])

/**
 * The step a learning board still needs, in words an agent acts on (null for every other board). Adding a board changes no
 * note, so a prediction comes without the note it reveals: the agent adds one, then a reveal rule naming it. A graded
 * board's answers are kept apart from it, set with learn.setKey under the keyRef its answer rule names.
 */
export function nextStep(workshop, boardId) {
  const rules = workshop.behaviour?.rules ?? []
  const answer = rules.find((rule) => rule.kind === 'answer')
  const keyRefs = (answer?.questions ?? []).map((question) => question.keyRef)
  const reveal = rules.some((rule) => rule.kind === 'reveal')
  // round 2's graded boards: each keeps its answer under its keyRef in its own shape (server/learn/keys.mjs)
  const round2 = { place: '{ at: { chipId: value } }', estimate: '{ value }', rank: '{ order: [cardId, ...] }', tree: '{ parent: { cardId: parentId } }', slot: '{ slot: { slotId: cardId } }' }
  const typed = (answer?.questions ?? []).filter((question) => round2[question.type])
  if (typed.length) return 'Set the answers with learn.setKey { boardId: "' + boardId + '", keys: { ' + typed.map((q) => q.keyRef + ': ' + round2[q.type]).join(', ') + ' } }. They are kept apart from the board; each person sees the truth only once their answer is graded.'
  if (workshop.kind === 'axis' && !answer) return workshop.axis?.mode === 'place' ? 'Rename the chips to the events to place (rename_card) and move each onto its spot with place_card.' : 'Each person drags their marker; under the line everyone\'s answers show as a spread once they have answered.'
  if (answer && workshop.quiz?.mode === 'practice' && !reveal)
    return 'Add a note that says what really happened, then a workshop edit on board ' + boardId + ': add_rule { kind: "reveal", after: "answer", notes: [that note\'s id] }. It stays hidden until each person answers. Rename the choices to fit the question (rename_lane); set the right choice with learn.setKey { boardId: "' + boardId + '", keys: { ' + keyRefs.join(', ') + ': { lane: laneId } } }.'
  if (answer) return 'Rename the groups and the cards to fit, then set each card\'s right group with learn.setKey { boardId: "' + boardId + '", keys: { ' + keyRefs.join(', ') + ': { lanes: { cardId: laneId } } } }. The answers are kept apart from the board.'
  if (rules.some((rule) => rule.kind === 'tally')) return 'Rename the choices to fit the question (rename_lane). Each column shows its share of everyone once a person has answered.'
  if (rules.some((rule) => rule.kind === 'write')) return 'Rename the column and the card to fit (rename_lane, rename_card). On a course slate each learner writes in the card and their words are kept for them alone; on a team slate the card is the board\'s, so everyone sees what is written in it.'
  return null
}

/** Preview or save an add_component plan on `slate` (ctx as the registry hands it). */
export async function applyAddComponent(principal, input, { deps, mode, now, idempotencyKey, resource: slate, takesPlace = null }) {
  if (input.expectedRevision !== undefined)
    throw problem(400, 'invalid_request', 'add_component carries its expectedRevision inside the plan operation.')
  const op = readPlan(input.plan)
  // A smart component from the shared library: its board as the caller may read it (published, or their own).
  let fromLibrary = null
  if (op.library) {
    if (!deps.library) throw problem(400, 'invalid_component', 'This server has no shared library.')
    fromLibrary = await deps.library.componentFor(principal, op.library)
    op.workshop = fromLibrary.workshop
  }
  const named = op.library ? { library: op.library } : { component: op.component }
  const respond = (made, revision) => ({
    ok: true,
    shareId: slate.shareId,
    revision,
    message: input.plan.message,
    operations: [{ kind: 'add_component', ...named, ...(op.topic && { topic: op.topic }), ...(op.spec && { spec: op.spec }), expectedRevision: op.expectedRevision }],
    // The board's id on the slate (main for its first board): what workshop operations name it by (boardId).
    boardId: made.boardId,
    report: { ...(op.component ? { component: op.component } : { library: { itemId: fromLibrary.item._id, version: fromLibrary.version } }), boardId: made.boardId, origin: made.origin, rules: lines(made.workshop),
      targets: made.workshop.lanes.map((lane) => workshopNodeIds.of(made.boardId).lane(lane.id)), ...(nextStep(made.workshop, made.boardId) && { next: nextStep(made.workshop, made.boardId) }) },
    workshop: { boardId: made.boardId, title: made.workshop.title, revision: 0, lanes: made.workshop.lanes.map(({ id, label }) => ({ id, label })), cards: made.workshop.cards.length },
    ...(fromLibrary?.warnings && { warnings: fromLibrary.warnings }),
  })
  const first = componentAddition(slate, op, samples)
  if (first.refused) throw problem(409, 'component_opens_new_slate', first.refused, { details: { ...named, fits: false } })
  if ((slate.revision ?? 0) !== op.expectedRevision)
    throw problem(409, 'slate_changed', 'The slate changed since you read it. Read it again (slates.get) and send its revision.', { details: { revision: slate.revision ?? 0 } })
  if (mode === 'preview') return { status: 200, body: respond(first, slate.revision ?? 0) }
  if (!idempotencyKey) throw problem(400, 'invalid_request', 'Set Idempotency-Key when adding a component.')
  const prior = await deps.operationRuns.findOneAsync({ tokenId: principal.tokenId, idempotencyKey })
  if (prior) {
    if (prior.slateId === slate._id && pastWords(prior, now())) throw problem(409, 'idempotency_conflict', doneBefore())
    const was = prior.response?.operations?.[0]
    if ((op.library ? was?.library?.itemId === op.library.itemId : was?.component === op.component) && prior.slateId === slate._id) return { status: 200, body: prior.response }
    throw problem(409, 'idempotency_conflict', 'That key belongs to a different request. Use a new key.')
  }
  // a component made from a class slate: the slate it is added to says so, for the server alone (classroom/outside-search.mjs)
  await fromLibrary?.mark?.(slate)
  let made = first
  let saved
  try {
    saved = await deps.saveCore.save({
      slateId: slate._id,
      actor: principal,
      // someone else may have made a board from the shared library: the save log says where it came from
      source: op.library ? 'library' : 'operations',
      classChecked: Boolean(fromLibrary?.mark),
      conditions: { userId: slate.userId, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, principal.userId) },
      // Placed against the notes and boards as they stand at the save, and named by the slate's board
      // counter as it stands there: the save core fences the write on the slate's revision, so two adds
      // at once never take one place or one id (the second is built again on the first).
      build(current) {
        if ((current.revision ?? 0) !== op.expectedRevision) throw Object.assign(new Error('changed'), { code: 'slate_moved' })
        const again = componentAddition(current, op, samples)
        if (again.refused) throw Object.assign(new Error(again.refused), { code: 'board_cap' })
        made = { workshop: first.workshop, ...(takesPlace?.(current) ? firstBoardInstead : componentPlacing)(current, first.workshop) }
        // An untitled slate takes the board's title as its name, as the chat's Keep names it.
        const source = fromLibrary && sourceOf(fromLibrary, first.workshop, { slate, principal })
        return { set: { ...made.set, ...boardNamesSlate(current, first.workshop), ...(source && { ['options.boardSource.' + made.boardId]: source }) }, inc: { nativeConversationRevision: 1 } }
      },
    })
  } catch (error) {
    if (error?.code === 'slate_moved') throw problem(409, 'slate_changed', 'The slate changed since you read it. Read it again (slates.get) and send its revision.')
    if (error?.code === 'board_cap') throw problem(409, 'component_opens_new_slate', error.message, { details: { ...named, fits: false } })
    throw error
  }
  // One more add, counted on the library item (a catalogue entry's is its built-in item). Never fails the add.
  try {
    if (fromLibrary) await fromLibrary.count()
    else await deps.library?.countBuiltinAdd(op.component, principal)
  } catch (error) { console.error('[library] count', error?.message) }
  const response = respond(made, saved.revision)
  await deps.operationRuns.insertAsync({
    userId: principal.userId,
    tokenId: principal.tokenId,
    slateId: slate._id,
    slateShareId: slate.shareId,
    idempotencyKey,
    revision: saved.revision,
    plan: { message: input.plan.message, operations: response.operations },
    userMessage: input.userMessage ?? '',
    report: response.report,
    response: { ...response, mode },
    createdAt: now(),
    ...runKept(now()),
  })
  return { status: 201, body: response }
}
