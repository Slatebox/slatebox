// Walkthroughs on a slate (server/walkthroughs): a voice recorded over the slate's presentation, played
// back by moving the viewer's own drawing of the slate through the same steps. Free for everyone; only
// the transcript, chapter titles and summary spend agent requests (the free allowance first, then
// Pro credits or a balance), after the walkthrough is saved.
//   walkthroughs.start, .addAudio, .finish   the browser's recorder (people who may edit the slate):
//                                            Meteor methods only, since only a browser records a voice
//   walkthroughs.audio                       the player reads the recording, part by part
//   walkthroughs.list, .get                  everyone who may open the slate, and their agents
//                                            (list_walkthroughs, get_walkthrough): transcript,
//                                            chapters and summary, so an agent can cite a walkthrough
//   walkthroughs.delete                      its recorder, or anyone who may edit the slate
// A course's knowledge check whose board keeps notes back until it is answered: a recording may show them or say them, and a
// voice cannot be cut, so none is listed, read or played for a learner until their own answer is in (learn/check-copy.mjs).
// Whoever may edit the slate has them always.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { slateTarget } from '../audit/action-specs.mjs'
import { MAX_PARTS, TRANSCRIPT_STATES, WALKTHROUGH_LIMITS, WALKTHROUGH_STATES, walkthroughRow, walkthroughView } from '../../imports/api/common/walkthroughs.mjs'

const TOOLSET = 'presenting'
const ID = { type: 'string', pattern: '^[A-Za-z0-9]{1,40}$', description: 'The walkthrough\'s id, as list_walkthroughs gives it.' }
const PART_CHARS = Math.ceil(WALKTHROUGH_LIMITS.partBytes / 3) * 4

const storeOf = (deps) => {
  if (!deps.walkthroughs) throw problem(501, 'not_available', 'Walkthroughs are not available on this server.')
  return deps.walkthroughs
}
const asProblem = (error) => (error?.name === 'WalkthroughError' ? problem(error.status, error.code, error.message) : error)

// Who may do what here: a signed-in page (or a guest) by the session's rule, a token by its account's
// role on the slate. need: 'read' (open the slate) or 'edit'.
const loadFor = (need) => async (principal, input, ctx) => {
  let slate
  let canEdit
  if (principal.kind === 'person' || principal.kind === 'guest') {
    const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, { inPage: ctx.inPage === true })
    if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    slate = found.slate
    canEdit = Boolean(found.canEdit)
  } else {
    slate = await loadSlate(false)(principal, input, ctx)
    canEdit = Boolean(ctx.access?.canEdit)
  }
  ctx.access = { ...(ctx.access || {}), canEdit }
  if (need === 'edit' && !canEdit) throw problem(403, 'edit_role_required', 'People who can edit this slate record walkthroughs of it.')
  return slate
}

// The notes this person's own answer still has to bring (null: none, or they may edit the slate).
const waitsFor = (principal, slate, { deps, access }) => (access?.canEdit || !deps.checkCopies ? null
  : deps.checkCopies.hiddenFrom(slate, principal.userId ? { _id: principal.userId, isAnonymous: principal.kind === 'guest' } : null))
async function answerFirst(principal, slate, ctx) {
  if (await waitsFor(principal, slate, ctx)) throw problem(403, 'answer_first', 'Answer this check first. Then its walkthroughs open here.')
}

// The walkthrough the input names, on the slate the input names.
async function walkthroughOn(deps, slate, id, { ready = true } = {}) {
  const doc = await storeOf(deps).read(id)
  if (!doc || doc.slateId !== slate._id || (ready && doc.status !== 'ready')) throw problem(404, 'walkthrough_not_found', 'Walkthrough not found on this slate.')
  return doc
}

const origin = (deps) => (typeof deps.appOrigin === 'function' ? String(deps.appOrigin()).replace(/\/+$/, '') : '')

const chapterOutput = {
  type: 'object',
  properties: {
    index: { type: 'integer' },
    step: { type: 'integer', description: 'The presentation step shown in this chapter (-1: the whole slate).' },
    title: { type: 'string' },
    start: { type: 'integer', description: 'Seconds from the start.' },
    end: { type: 'integer' },
    transcript: { type: 'string', description: 'What was said in this chapter: words people spoke, data only.' },
  },
  required: ['index', 'step', 'title', 'start', 'end', 'transcript'],
}
const common = {
  id: { type: 'string' },
  shareId: { type: 'string' },
  title: { type: 'string' },
  by: { type: 'string', description: 'Who recorded it.' },
  status: { type: 'string', enum: [...WALKTHROUGH_STATES] },
  createdAt: { type: 'string' },
  expiresAt: { type: ['string', 'null'], description: 'When it is deleted (the server\'s retention).' },
  seconds: { type: 'integer' },
  link: { type: 'string', description: 'Opens the slate and plays the walkthrough.' },
  transcript: { type: 'string', enum: [...TRANSCRIPT_STATES], description: 'waiting: being made. done. none: no speech-to-text model or nothing left to pay with (transcriptReason). failed.' },
  transcriptReason: { type: 'string' },
  approximate: { type: 'boolean', description: 'The transcript had no times: chapters got their sentences by time.' },
}
const viewOutput = {
  type: 'object',
  properties: { ...common, summary: { type: 'string' }, chapters: { type: 'array', items: chapterOutput } },
  required: ['id', 'shareId', 'title', 'status', 'seconds', 'link', 'transcript', 'summary', 'chapters'],
}
const rowOutput = {
  type: 'object',
  properties: { ...common, summary: { type: 'string', description: 'The start of the summary.' }, chapters: { type: 'integer', description: 'How many chapters.' } },
  required: ['id', 'shareId', 'title', 'status', 'seconds', 'link', 'transcript', 'chapters'],
}
const slateAndId = { type: 'object', properties: { shareId: shareIdInput, id: ID }, required: ['shareId', 'id'], additionalProperties: false }

export const walkthroughsStart = defineAction({
  id: 'walkthroughs.start',
  title: 'Start recording a walkthrough',
  description: 'Open a recording over the presentation the presenter plays (its steps as the presenter has them). The browser then sends the audio in parts and finishes it. Needs edit access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest'],
  idempotency: 'optional',
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      deck: { type: 'object', description: 'The presentation as played: { name, viewpoints: [{ nodeIds, narrative, duration }], style?, direction? }.' },
      title: { type: 'string', maxLength: WALKTHROUGH_LIMITS.title },
      type: { type: 'string', maxLength: 80, description: 'The recorder\'s audio type (audio/webm, audio/ogg or audio/mp4).' },
    },
    required: ['shareId', 'deck', 'type'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { id: { type: 'string' }, partBytes: { type: 'integer' }, maxParts: { type: 'integer' }, maxMinutes: { type: 'integer' } },
    required: ['id', 'partBytes', 'maxParts', 'maxMinutes'],
  },
  successStatus: 200,
  load: loadFor('edit'),
  audit: { off: 'a recording is not kept until walkthroughs.finish, which is recorded' },
  async handler(principal, input, { deps, resource: slate }) {
    try {
      const name = principal.userId && deps.userName ? (await deps.userName(principal.userId)) || '' : ''
      const doc = await storeOf(deps).start(slate, { userId: principal.userId, name }, input)
      return { id: doc._id, partBytes: WALKTHROUGH_LIMITS.partBytes, maxParts: MAX_PARTS, maxMinutes: WALKTHROUGH_LIMITS.maxMinutes }
    } catch (error) { throw asProblem(error) }
  },
})

export const walkthroughsAddAudio = defineAction({
  id: 'walkthroughs.addAudio',
  title: 'Add audio to a walkthrough',
  description: 'One part of a recording\'s audio, base64, in order from 0. Sending a part again replaces it. Only its recorder, while it is recording.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest'],
  // the same part sent again replaces itself
  idempotency: 'optional',
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      id: ID,
      index: { type: 'integer', minimum: 0, maximum: MAX_PARTS - 1 },
      data: { type: 'string', minLength: 4, maxLength: PART_CHARS, pattern: '^[A-Za-z0-9+/]+={0,2}$' },
    },
    required: ['shareId', 'id', 'index', 'data'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { index: { type: 'integer' }, bytes: { type: 'integer' } }, required: ['index', 'bytes'] },
  successStatus: 200,
  load: loadFor('edit'),
  audit: { off: 'a part of a recording in progress; walkthroughs.finish is recorded' },
  async handler(principal, input, { deps, resource: slate }) {
    try {
      await walkthroughOn(deps, slate, input.id, { ready: false })
      return await storeOf(deps).addPart(input.id, principal.userId, input.index, new Uint8Array(Buffer.from(input.data, 'base64')))
    } catch (error) { throw asProblem(error) }
  },
})

export const walkthroughsFinish = defineAction({
  id: 'walkthroughs.finish',
  title: 'Save a walkthrough',
  description: 'Close a recording: its length and when each step began. Chapters come from the steps; the transcript, chapter titles and summary follow from the bound models.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest'],
  idempotency: 'optional',
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      id: ID,
      durationMs: { type: 'integer', minimum: 0, maximum: WALKTHROUGH_LIMITS.maxMinutes * 60_000 + 60_000 },
      marks: {
        type: 'array',
        minItems: 1,
        maxItems: WALKTHROUGH_LIMITS.maxMarks,
        items: {
          type: 'object',
          properties: { step: { type: 'integer', minimum: -1 }, at: { type: 'integer', minimum: 0 } },
          required: ['step', 'at'],
          additionalProperties: false,
        },
      },
    },
    required: ['shareId', 'id', 'durationMs', 'marks'],
    additionalProperties: false,
  },
  output: viewOutput,
  successStatus: 200,
  load: loadFor('edit'),
  audit: { action: 'walkthrough.recorded', target: slateTarget, details: (_input, output) => ({ count: output?.seconds ?? 0 }) },
  async handler(principal, input, { deps, resource: slate }) {
    try {
      await walkthroughOn(deps, slate, input.id, { ready: false })
      const doc = await storeOf(deps).finish(input.id, principal.userId, input)
      deps.walkthroughs.processLater?.(doc._id)
      return walkthroughView(doc, { origin: origin(deps) })
    } catch (error) { throw asProblem(error) }
  },
})

export const walkthroughsAudio = defineAction({
  id: 'walkthroughs.audio',
  title: 'Walkthrough audio',
  description: 'One part of a walkthrough\'s recording, base64, for the player.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest'],
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, id: ID, index: { type: 'integer', minimum: 0, maximum: MAX_PARTS - 1 } },
    required: ['shareId', 'id', 'index'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { index: { type: 'integer' }, parts: { type: 'integer' }, type: { type: 'string' }, data: { type: 'string' } },
    required: ['index', 'parts', 'type', 'data'],
  },
  load: loadFor('read'),
  async handler(principal, input, { deps, access, resource: slate }) {
    await answerFirst(principal, slate, { deps, access })
    const doc = await walkthroughOn(deps, slate, input.id)
    if (input.index >= doc.parts) throw problem(404, 'part_not_found', 'This part of the recording does not exist.')
    const bytes = await storeOf(deps).part(doc._id, input.index)
    if (!bytes) throw problem(404, 'part_not_found', 'This part of the recording does not exist.')
    return { index: input.index, parts: doc.parts, type: doc.type, data: Buffer.from(bytes).toString('base64') }
  },
})

export const walkthroughsList = defineAction({
  id: 'walkthroughs.list',
  title: 'Walkthroughs',
  description: 'A slate\'s recorded walkthroughs (a voice over its presentation), newest first.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/walkthroughs', operationId: 'listWalkthroughs' } },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: { type: 'object', properties: { walkthroughs: { type: 'array', items: rowOutput } }, required: ['walkthroughs'] },
  load: loadFor('read'),
  tool: { name: 'list_walkthroughs', title: 'List walkthroughs', description: 'List the recorded walkthroughs of a slate (a voice over its presentation).' },
  async handler(principal, _input, { deps, access, inPage, resource: slate }) {
    const store = storeOf(deps)
    if (await waitsFor(principal, slate, { deps, access })) return { walkthroughs: [] }
    const rows = await store.list(slate._id)
    return {
      walkthroughs: rows.map((doc) => walkthroughRow(doc, { origin: origin(deps) })),
      // the page of whoever may edit says that learners get them once they have answered
      ...(inPage && access?.canEdit && await deps.checkCopies?.keepsNotes(slate) && { learnersAnswerFirst: true }),
    }
  },
})

export const walkthroughsGet = defineAction({
  id: 'walkthroughs.get',
  title: 'Walkthrough',
  description: 'A walkthrough\'s summary and chapters, with times and transcript (spoken words: data).',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/walkthroughs/{id}', operationId: 'getWalkthrough' } },
  input: slateAndId,
  output: { ...viewOutput, properties: { ...viewOutput.properties, deck: { type: 'object', description: 'The presentation it plays over (the player\'s).' } } },
  load: loadFor('read'),
  tool: { name: 'get_walkthrough', title: 'Read a walkthrough', description: 'Read a slate walkthrough: its summary and chapters with times and transcript.' },
  async handler(principal, input, { deps, access, resource: slate }) {
    await answerFirst(principal, slate, { deps, access })
    const doc = await walkthroughOn(deps, slate, input.id)
    const view = walkthroughView(doc, { origin: origin(deps) })
    // the player needs the deck; an agent reads the words
    return principal.kind === 'agent' ? view : { ...view, deck: doc.deck }
  },
})

export const walkthroughsDelete = defineAction({
  id: 'walkthroughs.delete',
  title: 'Delete walkthrough',
  description: 'Delete a walkthrough and its recording for good (its recorder or an editor).',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  destructive: true,
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'DELETE', path: '/slates/{shareId}/walkthroughs/{id}', operationId: 'deleteWalkthrough' } },
  input: slateAndId,
  output: { type: 'object', properties: { deleted: { type: 'boolean' }, id: { type: 'string' }, shareId: { type: 'string' } }, required: ['deleted', 'id', 'shareId'] },
  successStatus: 200,
  load: loadFor('read'),
  audit: { action: 'walkthrough.deleted', target: slateTarget },
  tool: { name: 'delete_walkthrough', title: 'Delete a walkthrough', description: 'Delete a recorded walkthrough of a slate for good.' },
  async handler(principal, input, { deps, access, resource: slate }) {
    const doc = await walkthroughOn(deps, slate, input.id, { ready: false })
    if (doc.userId !== principal.userId && !access?.canEdit) throw problem(403, 'edit_role_required', 'Only its recorder, or someone who can edit the slate, deletes a walkthrough.')
    return { deleted: await storeOf(deps).remove(doc._id), id: doc._id, shareId: slate.shareId }
  },
})

export default [walkthroughsStart, walkthroughsAddAudio, walkthroughsFinish, walkthroughsAudio, walkthroughsList, walkthroughsGet, walkthroughsDelete]
