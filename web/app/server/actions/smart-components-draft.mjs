// smartComponents.draft: build a custom smart component from plain words. Slatebox drafts it (a board of lanes,
// its cards and its drag rules; or, kind grid, a printable page) through the board builder's own drafting and
// quality gate, and opens it on a new private builder slate of the caller's, as library.branch opens one.
// From there it is grown with workshop_edits (slates.applyOperations), kept with library.saveDraft, and
// shared with library.setAudience or library.submit: the same steps a person takes in the app.
// The work is server/library/component-draft.mjs (deps.componentDrafts).
import { randomUUID } from 'node:crypto'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { boardIdInput, shareIdInput } from './slate-schemas.mjs'
import applyOperations from './slate-operations.mjs'
import { MAIN_BOARD, firstBoard, slateAsBoard } from '../../imports/api/common/slate-boards.mjs'
import { COMPONENT_DRAFT_KINDS, COMPONENT_DRAFT_LIMITS, QUIZ_LIMITS, REFINE_LIMITS } from '../library/component-draft.mjs'

const serviceOf = (deps) => {
  if (!deps.componentDrafts) throw problem(501, 'not_available', 'Drafting smart components is not available on this server.')
  return deps.componentDrafts
}

export const smartComponentsDraft = defineAction({
  id: 'smartComponents.draft',
  title: 'Draft a smart component',
  description:
    'Builds a custom smart component (a board of lanes, cards and drag rules) from plain words. Say what the board is for, its lanes, what the cards are and the drag rules ("a hiring pipeline: Applied, Screen, Onsite, Offer; Onsite holds five; a card moves one step at a time"). The agent drafts it (metered as a board draft; one a minute, a wait shared with your own board builder; refused first once the daily smart components are used up), held to the same quality gate, and it opens on a new private builder slate of yours (shareId). Change it there with workshop_edits (apply_operations), then keep it with library.saveDraft (private to you) and share it with library.setAudience or library.submit. kind grid drafts a printable page instead. kind quiz builds a knowledge check from the questions you write (questions: single, multi, truefalse, order or match, each with its answer and an optional explanation; grading practice or graded): its answers are kept apart from the board, so learners never receive them, and people take it with learn.startAttempt, learn.answer and learn.submit. A draft the gate turns down is refused with 422 weak_draft and the problems it found (details.problems): say more and try again.',
  // a tool of its own, not a line of exec's description (client-render.mjs TOOL_ONLY_TOOLSETS)
  toolset: 'drafting',
  kind: 'write',
  scope: 'slates:write',
  // An agent's door: a person builds on a builder slate by chat in the app (library.branch, workshops.draft).
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/smart-components/drafts', operationId: 'draftSmartComponent' } },
  idempotency: 'optional',
  replay: 'stored',
  input: {
    type: 'object',
    properties: {
      description: { type: 'string', minLength: COMPONENT_DRAFT_LIMITS.descriptionMin, maxLength: COMPONENT_DRAFT_LIMITS.descriptionMax, description: 'What the component is for, in plain words: its lanes, its cards and the rules for moving them.' },
      title: { type: 'string', minLength: 1, maxLength: COMPONENT_DRAFT_LIMITS.title, description: 'Its name (the draft names it otherwise).' },
      kind: { type: 'string', enum: [...COMPONENT_DRAFT_KINDS], description: 'component (by default): a board of lanes with drag rules; grid: a printable page; quiz: a knowledge check from questions.' },
      grading: { type: 'string', enum: ['practice', 'graded'], description: 'kind quiz: practice (the board may warn while chips are placed, by default) or graded.' },
      questions: {
        type: 'array',
        minItems: 1,
        maxItems: QUIZ_LIMITS.questions,
        description: 'kind quiz: its questions. single {prompt, choices[2-4], answer}; truefalse {prompt, answer: true|false}; multi {prompt, choices[2-4], answer[]}; order {prompt, items[2-4] first to last}; match {prompt, targets[2-4], pairs[{item, target}]}; each may have explain.',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['single', 'multi', 'truefalse', 'order', 'match'] },
            prompt: { type: 'string', minLength: 1, maxLength: QUIZ_LIMITS.prompt },
            choices: { type: 'array', items: { type: 'string', maxLength: QUIZ_LIMITS.choice }, maxItems: QUIZ_LIMITS.choices },
            answer: { description: 'single: the right choice (text or index); truefalse: true or false; multi: the right choices.' },
            items: { type: 'array', items: { type: 'string', maxLength: QUIZ_LIMITS.choice }, maxItems: QUIZ_LIMITS.choices },
            targets: { type: 'array', items: { type: 'string', maxLength: QUIZ_LIMITS.choice }, maxItems: QUIZ_LIMITS.choices },
            pairs: { type: 'array', maxItems: QUIZ_LIMITS.matchItems, items: { type: 'object', properties: { item: { type: 'string', maxLength: QUIZ_LIMITS.chip }, target: {} }, required: ['item', 'target'], additionalProperties: false } },
            explain: { type: 'string', maxLength: QUIZ_LIMITS.explain },
          },
          required: ['type', 'prompt'],
          additionalProperties: false,
        },
      },
    },
    required: ['description'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string', description: 'The new private builder slate it opened on.' },
      revision: { type: 'integer' },
      boardId: { type: 'string', description: 'Its board on that slate (for workshop_edits and library.saveDraft).' },
      kind: { type: 'string', enum: [...COMPONENT_DRAFT_KINDS] },
      title: { type: 'string' },
      outline: {
        type: 'object',
        properties: { lanes: { type: 'array', items: { type: 'string' } }, cards: { type: 'integer' }, rules: { type: 'integer' }, questions: { type: 'integer', description: 'kind quiz: how many questions.' } },
        description: 'What was drafted, in brief: its lanes, and how many cards and rules.',
      },
    },
    required: ['shareId', 'revision', 'boardId', 'kind', 'title', 'outline'],
  },
  failure: { code: 'draft_failed', message: 'That could not be drafted just now. Try again.' },
  tool: { name: 'draft_smart_component', title: 'Build a smart component from words', description: 'Build a custom smart component (a board of lanes, cards and drag rules) or a printable page from plain words, on a new private builder slate; then change it with edit_slate and save it with save_library_draft.' },
  handler: (principal, input, { deps }) => serviceOf(deps).draft(principal, input),
})

// smartComponents.refine: the person's way of changing a board in the app (its conversation: workshops.laneChat)
// for their agent (a map's conversation, workshops.mapChat, stays the person's: an agent edits a map's stations
// directly with workshop_edits). The board answers in its own words and proposes its change; the change is
// made as workshop_edits through slates.applyOperations, so it meets every rule an agent's edit meets: people
// pausing agents (423) and the board's rules (409 edit_refused). It removes nothing: an edit that would remove a card,
// a lane, a rule or a link is not made but answered (held), for a person to agree to, as a script's removal is held
// (an agent may make it with slates.applyOperations, which a script holds for the person). A move the rules refuse is
// never made here (needs_person).
const REMOVING = /^(remove_|disconnect_|unlink_)/
export const smartComponentsRefine = defineAction({
  id: 'smartComponents.refine',
  title: 'Change a board in words',
  description:
    'Changes a smart component, or any other board you may edit (not a map), from plain words, as a person asks a board in its conversation: "add a Blocked lane that holds three", "cards move one step at a time", "rename Onsite to Final round", "make this a roadmap by quarter" (a reshape: THIS board in a new structure, every card kept, saved with a receiptId for undo; reshaped true). The board\'s own agent answers (reply) and proposes the change, which is saved as workshop_edits by the rules every edit meets (outcome saved). It removes nothing: an edit that would remove a card, a lane, a rule or a link is answered in held, not made, for a person to agree to (slates.applyOperations makes it, held for the person in a script). outcome reply: it only answered (a question, or nothing to change); needs_person: what it proposed breaks a board rule (Move anyway) or only removes, which a person agrees to first. Metered as the board\'s conversation; one reply at a time, a wait shared with your own board conversations. boardId names the board on a slate of several (slates.get boards[]). A map answers 422 not_supported: change it with slates.applyOperations.',
  toolset: 'drafting',
  kind: 'write',
  scope: 'slates:write',
  // An agent's door: a person changes a board by its conversation in the app.
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/boards/refine', operationId: 'refineBoard' } },
  idempotency: 'optional',
  replay: 'stored',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      boardId: boardIdInput,
      words: { type: 'string', minLength: 1, maxLength: REFINE_LIMITS.words, description: 'The change, or a question about the board, in plain words.' },
    },
    required: ['shareId', 'words'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      boardId: { type: 'string' },
      outcome: { type: 'string', enum: ['saved', 'reply', 'needs_person'] },
      reply: { type: 'string', description: "The board's answer, in its own words." },
      edits: { type: 'integer', minimum: 0, description: 'How many workshop_edits made the change.' },
      revision: { type: 'integer', description: "The board's revision after the change." },
      receiptId: { type: 'string', description: 'For undo_workshop_edit.' },
      report: { type: 'object', description: 'What the edits did, as slates.applyOperations reports it.' },
      held: { type: 'array', items: { type: 'object' }, description: 'workshop_edits it proposed that remove something, not made: a person agrees first.' },
      reshaped: { type: 'boolean', description: 'True when the board took a new structure in place (a quarter timeline, roadmap lanes, a kanban): every card kept, report.reshaped says where; undo_workshop_edit with receiptId puts it back.' },
    },
    required: ['shareId', 'boardId', 'outcome', 'reply', 'edits'],
  },
  load: loadSlate(true),
  failure: { code: 'refine_failed', message: 'That could not be changed just now. Try again.' },
  tool: { name: 'refine_smart_component', title: 'Change a board in words', description: 'Change a smart component or board in plain words (add a lane, set a limit, add a drag rule, rename, move cards); the board answers and its change is saved by its own rules.' },
  async handler(principal, input, ctx) {
    const slate = ctx.resource
    const boardId = input.boardId ?? firstBoard(slate)?.id ?? MAIN_BOARD
    const board = slateAsBoard(slate, boardId)
    const workshop = board?.creative?.model?.kind === 'workshop' ? board.creative.model.workshop : null
    if (!workshop?.lanes?.length) throw problem(404, 'not_found', 'That slate has no board by that boardId for you (slates.get boards[]).')
    // A map's stations are changed with edit_slate (workshop_edits: add_station, connect_stations, ...).
    if (workshop.lanes[0].station) throw problem(422, 'not_supported', 'A map is changed with slates.applyOperations (workshop_edits: add_station, connect_stations, and the rest).')
    // People who paused this slate's agents stop this too, before the board's agent is asked (or charged).
    const store = ctx.deps.suggestions
    if (store && (await store.controlsOf(slate._id)).paused)
      throw problem(423, 'agents_paused', 'People on this slate paused its agents. Ask one of them to resume agents, then retry.')
    const revision = board.creative.revision ?? 0
    const turn = await serviceOf(ctx.deps).refine(principal, { shareId: slate.shareId, boardId, revision, words: input.words, map: false, workshop })
    const said = { shareId: slate.shareId, boardId, reply: turn.reply }
    if (turn.needsPerson) return { status: 200, body: { ...said, outcome: 'needs_person', edits: 0, revision } }
    // THIS board in a new structure, every card kept: saved as one reshape_workshop by the same reading the person's Keep
    // makes (board-reshape.mjs), with its receipt for undo_workshop_edit.
    if (turn.reshape) {
      const saved = await applyOperations.handler(principal, {
        shareId: slate.shareId,
        userMessage: input.words,
        plan: { message: (turn.reply || 'Reshaped the board.').slice(0, 400), operations: [{ kind: 'reshape_workshop', ...(input.boardId && { boardId }), reshape: turn.reshape.spec, ...(turn.reshape.commands && { commands: turn.reshape.commands }), expectedRevision: revision }] },
      }, { ...ctx, action: applyOperations, mode: 'save', idempotencyKey: ctx.idempotencyKey ?? `refine-${randomUUID()}` })
      const body = saved.body || {}
      return {
        status: saved.status || 200,
        body: { ...said, outcome: 'saved', edits: 0, reshaped: true, ...(Number.isInteger(body.revision) && { revision: body.revision }), ...(body.receiptId && { receiptId: body.receiptId }), ...(body.report && { report: body.report }) },
      }
    }
    if (!turn.edits.length) return { status: 200, body: { ...said, outcome: 'reply', edits: 0, revision } }
    const held = turn.edits.filter((edit) => REMOVING.test(edit.kind))
    const edits = turn.edits.filter((edit) => !REMOVING.test(edit.kind))
    if (!edits.length) return { status: 200, body: { ...said, outcome: 'needs_person', edits: 0, revision, held } }
    if (edits.length > 50) throw problem(422, 'too_many_edits', 'That change is more than 50 edits. Ask for it in smaller steps.')
    // Saved as the agent's workshop_edits, by the rules every edit meets; the key keeps a retry from saving twice.
    const saved = await applyOperations.handler(principal, {
      shareId: slate.shareId,
      userMessage: input.words,
      plan: { message: (turn.reply || 'Changed the board.').slice(0, 400), operations: [{ kind: 'workshop_edits', ...(input.boardId && { boardId }), edits, expectedRevision: revision }] },
    }, { ...ctx, action: applyOperations, mode: 'save', idempotencyKey: ctx.idempotencyKey ?? `refine-${randomUUID()}` })
    const body = saved.body || {}
    return {
      status: saved.status || 200,
      body: { ...said, outcome: 'saved', edits: edits.length, ...(Number.isInteger(body.revision) && { revision: body.revision }), ...(body.receiptId && { receiptId: body.receiptId }), ...(body.report && { report: body.report }), ...(held.length && { held }) },
    }
  },
})

export default [smartComponentsDraft, smartComponentsRefine]
