// canvasConversation.preview / canvasConversation.keep: the drawing requests of the in-app
// conversation (NativeCanvasConversation), on exec. Workshop and interactive-route requests
// stay on nativeCanvas.* until the registry has actions for them (P11).
//
// The AI path runs only for an account that may draft (anyone signed in on Cloud, where the
// meter decides who pays; selfHosted.workshopAI on a self-hosted instance), inside one metered
// request (runAIAction: own key, included amount (Pro credits) or balance, with its holds and ceiling), under the
// draft burst (three a minute, per person, shared with workshops.draft's lock: canvas-draft-slot.mjs), for a request that reads as prose. Every model call the exec turn
// makes (execChat's retries included) is charged to that request; req() refuses any call made
// outside one. Everything else takes the direct path, with no model, no code and no runner.
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { AIAudit, SlateAccess, SlatePresentations, Slates } from '../../imports/api/common/models'
import { drawnAsTyped, drawsRequestAsNote, nativeRequestKind, needsDrafting, unrecordedWorkshopOrigin } from '../../imports/api/common/native-canvas-conversation.mjs'
import { noteRequest, noteRequestProblem } from '../../imports/api/common/note-requests.mjs'
import { plainRequest } from '../../imports/api/common/plain-requests.mjs'
import { renderExecTool } from '../actions/client-render.mjs'
import { createAppRegistry } from '../actions/index.mjs'
import { deps, exec as apiExec, idempotency, limiter } from '../actions/mount'
import { createMeteorExec } from '../exec/meteor'
import { canRevise, onePlanDrawn, waitingOf } from '../exec/waiting.mjs'
import { WAITS_MS } from '../exec/held.mjs'
import { held } from '../exec/held-meteor'
import { endIfStopped, whenStopped } from '../common/stopped-ask.mjs'
import { boardMark } from '../../imports/api/common/landed.mjs'
import { newExecId } from '../exec/keys.mjs'
import { emptyForThem, isRequestName, landedBefore, landsAlone, landsByName, refusedAsFull, solePlan, stillEmpty } from '../exec/landing.mjs'
import { arrivals, landing } from '../exec/landing-meteor'
import { growthStep } from '../growth/meteor.js'
import { pageAdded } from '../exec/page-talk.mjs'
import { aiQualifies, plannedBrief, boardDigest as digest, createCanvasConversation, sessionAuthorization, sessionPrincipal, TurnRefused } from '../exec/conversation.mjs'
import { ChatUnavailable } from './ai/exec-chat.mjs'
import { abortWords, agentOut, outWords } from './ai/abort-words.mjs'
import settledDesign from '../../imports/api/common/design/settled.mjs'
import { designOf, plainDesign } from '../../imports/api/common/design/request.mjs'
import { paperHere } from '../../imports/api/common/design/paper.mjs'
import { designPages, designRuns, servedHere, startDesign, teamLogo } from '../design/meteor'
import { plainAsk, readyAsk } from '../design/ready/kinds.mjs'
import { readable } from '../design/ready/length.mjs'
import { ourKit } from '../teams/kit-team.mjs'
import { teamBrand } from '../teams/team-brand'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { holds, placeOn } from '../design/runs.mjs'
import nameFirstPage from '../design/page-name.mjs'
import { requireNamedTeam } from '../teams/named-team-meteor'
import { KEEP_WHY } from '../../imports/api/common/conversation-preview.mjs'
import { cardRequest, designContext, pagesContext, designFrame } from '../exec/design-draft.mjs'
import { comesToNothing, createDesignActions, picturesFor } from '../exec/design-action.mjs'
import { writesPages } from '../design/meteor'
import { typedBy } from '../classroom/outside-search.mjs'
import { agentPicturesRefusal } from '../classroom/outside-search-meteor.js'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { infographicsHere } from '../../imports/api/common/infographics/flag.mjs'
import { createNoSourceTurn } from '../exec/no-source-turn.mjs'
import { asksInfographic, namesInfographic } from '../infographics/no-source.mjs'
import { hearingSteps } from '../infographics/steps.mjs'
import { asksChange, doorAsk, startAsk } from '../../imports/api/common/design/say.mjs'
import { namesAbout } from '../../imports/api/common/make/message.mjs'
import { writtenByPage } from '../../imports/api/common/make/page-words.mjs'
import { actionOf } from '../../imports/api/common/design/actions.mjs'
import { resolvePresentationSlate } from './creative-slates'
import { sharedSaveConditions } from './native-slate-save.mjs'
import { slateSaveCore } from '../slate-save'
import { rememberInvitedEdit } from './joined-slates'
import { drawingEdit, keptRevision } from './kept-drawing.mjs'
import req from './ai/req'
import { resolveRequestConnection, surfaceOffFor } from './ai/ai-settings'
import { markNothingMade, paidWhenWhole, runAIAction, secondTry } from '../metering/context.mjs'
import { onSlates } from '../teams/working-on.mjs'
import { CANVAS_ASK_METER } from '../metering/canvas-ask.mjs'
import { canStartAI } from '../metering/meteor'
import { noAgentFor, noGuestPicture } from './no-agent'
import { withHeldFiles } from './ai/held-file.mjs'
import { asMeteorError, filesOfMessage, filesRefusal, messageFiles } from '../chat-files/meteor'
import { ChatFileError } from '../chat-files/kinds.mjs'
import { placement } from '../chat-files/place.mjs'
import { placeMessageFiles } from '../chat-files/place-meteor'
import { refusalErrorArgs } from '../metering/refusal-pay.mjs'
import { validSelection } from '../../imports/api/common/chat-selection.mjs'
import { promptText } from '../ai-control/prompts/index.mjs'
import { answerNow, notThereSaid, offerSaid, offWrites, staysSaid, tookSaid } from '../design/held.mjs'
import { heldIn, offPage, sortOf } from '../../imports/api/common/design/held-back.mjs'
import { answersIt, openIn, pressedIn } from '../../imports/api/common/design/held-question.mjs'
import { answersOnly, NOTHING_TO_PICK } from '../../imports/api/common/short-answers.mjs'
import { chatUnavailableWords, DESIGN_LANDING, draftWaitWords } from '../../imports/api/common/chat-words.mjs'
import { drawingChangeAsk, drawingRead, drawingRequest, selectedDrawing, slatePalette } from '../../imports/api/common/drawings.mjs'
import { drawingsHere } from '../../imports/api/common/design/parts.mjs'
import { artRequest, drawsSomething, kindAsked, keptAsked, ownDrawingAsked, recolorAsked, wordsApart } from '../../imports/api/common/design-art/asks.mjs'
import { designAt, designDrawingOf, holdsArt } from '../../imports/api/common/design-art/brief.mjs'
import { recolorArt } from '../../imports/api/common/design-art/plan.mjs'
import { designDrawing, drawingFrom } from '../shapes/design-drawing.mjs'
import { GUEST_AGENT_REASON } from '../../imports/api/common/guest-save.mjs'
import { ShapeProblem } from '../shapes/shape-core.mjs'
import { toolsOf } from '../tool-boards/meteor'
import { takeCanvasDraftSlot, takePageChangeSlot } from './canvas-draft-slot.mjs'
import { WORDS_SAID, MESSAGE_MAX, fitsWords } from '../../imports/api/common/words-limit.mjs'
import { isTalk } from '../../imports/api/common/talk-sent.mjs'
import { createPreviewPlans } from './preview-plans.mjs'

// In the app, a person opens a slate by its address, which may be an invitation key; the
// session's own rule decides access (the same rule the conversation has always used).
// A slate's drawing is the notes beside whatever it holds; a workshop is drawn on that same canvas.
const drawable = (slate) => !slate.creative || slate.nativeCanvasDrawing || slate.creative.model?.kind === 'workshop'
async function sessionAuthorize(token, shareId, write = false) {
  return sessionAuthorization(await resolvePresentationSlate(shareId, token.userId), token.userId, write)
}
async function readSlate(shareId) {
  if (typeof shareId !== 'string') return null
  const direct = await Slates.findOneAsync({ shareId })
  if (direct) return direct
  const grant = await SlateAccess.findOneAsync({ accessKey: shareId }, { fields: { slateId: 1 } })
  return grant ? Slates.findOneAsync({ _id: grant.slateId }) : null
}

const registry = createAppRegistry({ deps: { ...deps, authorizeTokenForSlate: sessionAuthorize }, idempotency, limiter })
const inApp = createMeteorExec({ registry, idempotency, readSlate, pool: apiExec.pool })
const conversation = createCanvasConversation({
  registry,
  gate: inApp.gate,
  service: inApp.service,
  manifest: inApp.manifest,
  tool: (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(inApp.manifest).exec),
  presence: deps.presence,
  storedHere: deps.photoAllowed,
  giveBack,
  secondTry,
  toolsOf,
})
// Infographics planned for a preview nobody will keep were not made: what they hold of the person's agent use goes back now
// instead of in half an hour (metering/when-made.mjs). → whether any did
async function giveBack(userId, planIds, options) {
  return await deps.infographics?.plans?.giveBack?.(userId, planIds, options) || false
}
// An answer about an infographic's numbers that have no source: done by code, from the page that was made (exec/no-source-turn.mjs)
const noSource = createNoSourceTurn({ previewCall: (one) => conversation.previewCall(one), plans: () => deps.infographics.plans })
const previews = createPreviewPlans({ giveBack, put: (connection, p) => held.hold(connection, KEY, p) })
/**
 * Holds a preview and answers with it (shown). An infographic is not sent yet, only that it is there: a Cancel, or a closed tab,
 * may be on its way, and what is sent counts (canvasConversation.shown). So nothing of it is in this answer.
 */
async function holdShown(connection, p, shown) {
  const held = p.planIds?.length ? shown : null
  await previews.hold(connection, { ...p, answer: held, seen: false, charged: '' })
  return held ? notSent(p) : shown
}
const notSent = ({ id }) => ({ id, mode: 'draw', format: 'drawing', provider: 'ai', tellShown: true })
/**
 * An infographic on its way onto an empty slate: where it will be and what is said of it, never the page itself. It is charged when it
 * is on the slate, so whoever stops it before that has nothing of it either (exec/landing.mjs).
 */
function onItsWay({ id, canvas, picker, warnings, files, tell }) {
  const boxes = (canvas?.nodes ?? []).map(({ options: o }) => [o.xPos, o.yPos, o.xPos + o.width, o.yPos + o.height]).filter((box) => box.every(Number.isFinite))
  const [x, y, right, bottom] = [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...boxes.map((box) => box[i])))
  const page = { id: 'page', text: '', xPos: x, yPos: y, width: right - x, height: bottom - y, shape: 'rectangle', backgroundColor: '#ffffff', borderWidth: 0 }
  return { id, mode: 'draw', format: 'drawing', provider: 'ai', canvas: boxes.length ? { nodes: [{ options: page }], links: [] } : null, labels: [], links: 0, changes: [], removed: [], warnings: warnings ?? [], calls: [],
    ...(picker && { picker: { content: { title: picker.content?.title } } }), ...(files && { files }), ...(tell && { tell }), lands: true, counts: true }
}

async function recordWorkshopOrigin(board, at, userId) {
  try {
    await slateSaveCore.save({ slateId: board._id, actor: { kind: 'person', userId }, source: 'conversation',
      conditions: { userId: board.userId, orgId: board.orgId ?? null, 'creative.model.kind': 'workshop', 'creative.model.workshop': { $ne: null }, 'options.workshopOrigin': null, ...sharedSaveConditions(board, userId) },
      build: () => ({ set: { 'options.workshopOrigin': { x: at.x, y: at.y } } }) })
  } catch (error) {
    if (error?.code !== 'save_refused') throw error
  }
}

const changed = () => new Meteor.Error('stale', 'The drawing changed. Preview the request again.')
// Keep of a preview nobody holds any more, or that its slate would not take as it is: the slate did not change, and it is not said to have.
const gone = () => new Meteor.Error('gone', KEEP_WHY.gone)
const refusedKeep = () => new Meteor.Error('refused', KEEP_WHY.refused)
const KEY = 'slateboxCanvasPreview'
/** The slate at an address, for whoever may change it; throws for anybody else. */
export async function resolve(shareId, uid) {
  if (!uid || typeof shareId !== 'string' || !/^[A-Za-z0-9]{1,40}$/.test(shareId)) throw new Meteor.Error('unavailable')
  const access = await resolvePresentationSlate(shareId, uid)
  if (!access?.canEdit || !drawable(access.slateBase)) throw new Meteor.Error('unavailable', 'Open a drawing you can edit.')
  return access.slateBase
}

// The model, through the app's provider plumbing: provider choice, a self-hosted model, usage
// accounting and response validation all stay in req(). The Slatebox agent (server/agents) drafts
// through it too, under its own request feature (agent: the agent.slatebox surface, which follows
// the canvas conversation and then chat until an administrator chooses a model for it).
// A drafted drawing that failed the conversation's quality check (placeholder notes: exec-chat.mjs judge) is counted on
// its call's own aiAudit row, as an answer that failed its check is (req.js: status invalid_response, the check's code
// as error): the redrafted one and the one that ended the turn (rejectedFinal). The one-draft-a-minute lock keeps one
// conversation turn per account at a time, so the account's latest answered call on this slate is that call.
async function rejectCall({ userId, shareId, feature, since }, code, final) {
  if (!userId) return
  const audit = AIAudit.rawCollection()
  const row = await audit.findOne({ userId, feature, slateShareId: shareId, status: 'success', created: { $gte: since } }, { sort: { created: -1 }, projection: { _id: 1 } })
  if (row) await audit.updateOne({ _id: row._id }, { $set: { status: 'invalid_response', error: code, ...(final && { rejectedFinal: true }) } })
}

export function modelFor(shareId, feature = 'canvas', userId = null) {
  // req chooses the model: the part's in Admin → AI control, or a person's own connection
  const draw = async ({ system, prompts, tool, deadline = null }) => {
    const since = Date.now()
    const turn = await withHeldFiles({
      feature, sdkChat: true, shareId, ...(deadline && { deadline }),
      system, prompts, functions: [tool], function_call: { name: tool.name }, allowPlainText: true,
      maxResponseValidationRetries: 1,
      validateResponse: ({ message, toolCall }) => {
        if (toolCall) return toolCall.name === tool.name && typeof toolCall.arguments?.code === 'string' && (toolCall.arguments.code.trim() || toolCall.arguments.ownFacts === 'missing')
          ? null : { code: 'invalid-exec-call', retryPrompt: promptText('exec.chat.retry') }
        const text = typeof message?.content === 'string' ? message.content : message?.content?.find?.(part => part.type === 'text')?.text
        return text?.trim() && text.length <= 1200 ? null : { code: 'invalid-exec-call', retryPrompt: promptText('exec.chat.retry') }
      },
    }, req)
    // the administrator's own message when the part is turned off, or what a model they chose cannot do (abort-words.mjs)
    if (turn.abort) return { abort: true, ...(abortWords(turn) && { message: abortWords(turn) }), ...(agentOut(turn) && { out: outWords(turn) }) }
    const text = typeof turn.message?.content === 'string' ? turn.message.content : turn.message?.content?.find?.(part => part.type === 'text')?.text
    return { toolCall: turn.toolCall || null, text, rejected: (code, final) => rejectCall({ userId, shareId, feature, since }, code, final) }
  }
  // one short question beside the drawing, on the same model (exec/conversation.mjs mayStand): its answer, or null
  return Object.assign(draw, { question: async (request) => { const turn = await req({ feature, shareId, ...request }).catch(() => null); return turn && !turn.abort ? turn : null } })
}

// builder: the slate builds a smart component (its first turn offers shapes to start from).
// design: the design they asked for ("flyer"), whose failure is said without the model or its program.
const fail = (error, { builder = false, design = null } = {}) => {
  if (error instanceof Meteor.Error) return error
  if (error instanceof ChatFileError) return asMeteorError(error)
  if (error instanceof TurnRefused) return new Meteor.Error(error.code, error.message)
  // a drawing the shape feature refused, in its own words (the hourly limit is not a passing busy moment)
  if (error instanceof ShapeProblem) return new Meteor.Error(error.code === 'rate_limited' ? 'draft-unavailable' : 'invalid-turn', error.message)
  if (error instanceof ChatUnavailable) return new Meteor.Error('draft-unavailable', error.said ? error.message : chatUnavailableWords(error, { builder, design }))
  if (['slate_changed', 'no_match', 'id_taken'].includes(error?.code)) return changed()
  if (error?.code === 'rate_limited' || error?.code === 'exec_busy') return new Meteor.Error('busy', 'Another change is being prepared. Try again shortly.')
  // a part of the studio this server has not turned on
  if (error?.code === 'not_available' && error.message) return new Meteor.Error('unavailable', error.message)
  if (error?.code === 'team_switched' || error?.code === 'team_not_named') return new Meteor.Error(error.code, error.message)
  if (error?.status && error.status < 500 && error.message) return new Meteor.Error('invalid-turn', error.message)
  console.error('[canvasConversation]', error?.code || error?.message)
  return new Meteor.Error('unavailable', 'The change could not be prepared. Try again.')
}

// A picture asked for in words ("draw me a rocket over a city at night"), or a change to the one drawing selected ("make
// the sky purple"): the shape feature draws it (server/shapes/drawing-core.mjs), metered and limited as shapes.generate
// is, and never as notes. An infographic, or anything a team maps out, goes on as before (drawingRead says notes to both).
// Where drawings are off (design/parts.mjs) none of this is read, and every message goes on as it did before drawings.
// → null when it is neither. chosen: the agent's turn said that it is a picture (exec-chat.mjs PICTURE_CHOICE).
function plainTurn(board, message, selection, chosen = false) {
  const change = !chosen && drawingChangeAsk(message) ? selectedDrawing(board, selection) : null
  if (!change && !chosen && drawingRead(message) !== 'picture') return null
  const { describe, slateColors } = drawingRequest(message)
  return { describe, change, colors: slateColors ? slatePalette(board.nodes) : [] }
}

// What a drawing is asked for with (design-drawing.mjs), read from the slate as it was when it was asked for.
const forDesign = (board, options) => ({ asked: designDrawing(board.nodes, options), from: options.from ?? null, noteId: options.noteId ?? null, pageId: options.pageId ?? null })

/**
 * A drawing for the slot or the drawing selected, or for the page in view, in that
 * design's colors and hand. A kind of art asked for by name ("a border of leaves") is a picture wherever there is a design
 * for it. → what plainTurn answers, with the design it is for: { from, kind, words, noteId, pageId }
 */
function designTurn(board, message, selection, view, chosen = false) {
  const note = selection?.kind === 'notes' && selection.count === 1 && selection.ids?.length === 1 ? (board.nodes || []).find((node) => node?.options?.id === selection.ids[0]) : null
  const into = note && holdsArt(note.options) ? note.options : null
  const pageId = view?.pageId ?? note?.options?.pageId ?? null
  const design = designAt(board.nodes, { noteId: into?.id, pageId })
  if (!chosen && into && drawingChangeAsk(message)) {
    const from = drawingFrom(into)
    if (from) return { describe: artRequest(message).describe, change: { noteId: into.id }, colors: [], design: forDesign(board, { from, noteId: into.id, pageId }) }
  }
  // what is drawn decides, not the words the design is to say beside it
  const read = drawingRead(wordsApart(message).describe)
  const kind = kindAsked(message)
  if (!chosen && read !== 'picture' && !(design && kind) && !(into && (read === 'unsure' || drawsSomething(message)))) return null
  if (!design && !kind) return plainTurn(board, message, selection, chosen)
  const { describe, words, slateColors } = artRequest(message, { kind })
  const colors = slateColors && !design ? slatePalette(board.nodes) : []
  return { describe, change: null, colors, design: forDesign(board, { kind, words, noteId: into?.id ?? null, pageId, colors }) }
}
const drawingTurn = (board, message, selection, view, chosen) => (drawingsHere() ? designTurn(board, message, selection, view, chosen) : null)

const MOST_TAKES = 6
// (a guest's is drawn here only once noGuestPicture let them: everywhere else a drawing needs an account, drawing-core.mjs)
const drawnFor = (user) => ({ userId: user._id, teamId: user.orgId ?? null, isAnonymous: Boolean(user.isAnonymous), ...(user.isAnonymous && { allowanceAsked: true }) })
async function drawForDesign(user, { describe, change, colors, design: { asked, from, noteId, pageId } }, fresh, take) {
  const { candidates } = await deps.shapes.draw(drawnFor(user), {
    describe, fresh, take, ...(asked ? { art: asked.art, words: asked.words, ...(asked.change && { change: asked.change }) } : { colors, ...(from && { change: from.svg }) }),
  })
  return { candidates, change, design: { noteId, pageId } }
}
async function drawFor(user, wanted, fresh, take = 0) {
  if (wanted.design && deps.shapes) return drawForDesign(user, wanted, fresh, take)
  const { describe, change, colors } = wanted
  if (!deps.shapes) throw new Meteor.Error('unavailable', 'Drawings are not available on this server.')
  const { candidates } = await deps.shapes.draw(drawnFor(user), {
    describe, colors, fresh, take, ...(change && { change: change.svg }),
  })
  return { candidates, change: change && { noteId: change.noteId } }
}

// Whether a picture can be made for this person now: the agent is offered one only then, so nobody pays for a turn that
// chooses what cannot be had. The same reasons drawnPreview, the meter and the hourly limit refuse one for.
async function canDraw(userId, shareId) {
  const user = await Meteor.userAsync()
  if (!deps.shapes || !user || await surfaceOffFor({ feature: 'shape', userId, probe: true })) return false
  if (user.isAnonymous && await noGuestPicture(user, shareId)) return false
  const model = await resolveRequestConnection({ feature: 'shape', request: {}, userId }).catch(() => null)
  return Boolean(model?.connection && !model.gap && !model.error) && await canStartAI(user, 'shape') && deps.shapes.roomToDraw({ userId })
}

// The picture drawn and previewed: what the page shows, and what Keep, another take and a change go on from.
async function drawnPreview(call, { shareId, board, base, id, principal, message, wanted, still }) {
  const user = await Meteor.userAsync()
  if (!user) throw new Meteor.Error('guest', GUEST_AGENT_REASON)
  const off = await surfaceOffFor({ feature: 'shape', userId: call.userId })
  if (off) throw new Meteor.Error('draft-unavailable', off.message)
  const refused = user.isAnonymous ? await noGuestPicture(user, shareId) : null
  if (refused) throw refused
  // the same words again want another take, not the one just shown
  const last = call.connection.slateboxLastDrawing
  const again = last?.uid === call.userId && last.message === message
  const asked = again ? last.asked : 0
  const drawn = await drawFor(user, wanted, again, asked)
  call.connection.slateboxLastDrawing = { uid: call.userId, message, asked: asked + 1 }
  const { writes, execId, ...shown } = await conversation.previewDrawing({ principal, shareId, board, message, id, drawn })
  if (!await still(writes)) throw changed()
  await previews.hold(call.connection, { id, uid: call.userId, boardId: board._id, base, writes, execId, message, drawn, wanted, asked: asked + 1, picked: shown.drawing.picked,
    workshopOrigin: unrecordedWorkshopOrigin(board) })
  return shown
}

// "use my fox drawing": one of the person's own, found by its words and previewed like any other. No agent is asked and
// nothing is counted. null when the message asks for none, or none is found (then it is asked for as before).
async function ownDrawings(call, { shareId, board, base, id, principal, message, selection, view }) {
  const q = drawingsHere() && deps.shapes ? ownDrawingAsked(message) : null
  const user = q ? await Meteor.userAsync() : null
  if (!user || user.isAnonymous) return null
  const { drawings } = await deps.shapes.library.listDrawings({ userId: user._id, teamId: user.orgId ?? null }, { q, limit: MOST_TAKES })
  if (!drawings.length) return null
  const { design } = designTurn(board, message, selection, view, true)
  const candidates = drawings.map(({ id: candidateId, art: kind, ...drawing }) => ({ ...drawing, candidateId, ...(kind && { kind }) }))
  const drawn = { candidates, change: null, own: true, design: { noteId: design?.noteId ?? null, pageId: design?.pageId ?? null } }
  const { writes, execId, ...shown } = await conversation.previewDrawing({ principal, shareId, board, message, id, drawn })
  await previews.hold(call.connection, { id, uid: call.userId, boardId: board._id, base, writes, execId, message, drawn, wanted: { describe: q, change: null, colors: [], design: forDesign(board, drawn.design) }, asked: 0, picked: shown.drawing.picked,
    workshopOrigin: unrecordedWorkshopOrigin(board) })
  return shown
}

// What the answer says of the files sent with a message: { files: [{ id, name, used, say? }] }.
const told = (files) => (files?.files.length ? { files: files.files } : {})
// new words: the same page laid out again. Another size: the same words on a page of its own beside it
function againOf(board, message, history, { record, pageId, parts, page = null }) {
  const about = designContext(designOf('design'), message, board, new Date(), [{ message: record.words }, ...history])
  return page ? { ...about, ...sizedAs(record, board, pageId, page) }
    : { ...about, page: { ...record.page, ...placeOn(board) }, again: { record, pageId, parts, nodes: board.nodes.filter(({ options }) => options?.id === pageId || String(options?.id).startsWith(`${pageId}-`)) } }
}
const heldReply = (id, reply) => ({ id, mode: 'draw', format: 'drawing', provider: 'direct', reply, labels: [], links: 0, warnings: [], calls: [] })
const titled = (drawings) => drawings.map(({ title }) => `“${title}”`).join(', ')

/**
 * What a message asks of a design's drawings that needs no agent: the ones the person keeps (named, renamed, shared,
 * removed, brought back: the same actions as the pane and the API), or the design's colors for all of them. null: neither.
 */
async function drawingCare(call, { shareId, board, base, id, principal, message, selection, view }) {
  if (!drawingsHere() || !deps.shapes) return null
  if (recolorAsked(message)) {
    const note = selection?.kind === 'notes' && (board.nodes || []).find((node) => node?.options?.id === selection.ids?.[0])
    const pageId = view?.pageId ?? note?.options?.pageId ?? null
    if (!designAt(board.nodes, { pageId })) return null
    const plan = recolorArt(board.nodes, { pageId })
    if (!plan) return heldReply(id, 'The drawings have the design’s colors already.')
    const painted = new Set(plan.operations.flatMap((op) => op.target?.ids ?? []))
    const titles = board.nodes.filter((node) => painted.has(node.options?.id)).map((node) => designDrawingOf(node.options)?.title).filter(Boolean)
    const { writes, execId, ...drawn } = await conversation.previewPlan({ principal, shareId, board, message, id, plan, art: true, labels: titles })
    // its own words in the card and in the chat afterwards: nothing is added, and there are no connections to count
    const shown = { ...drawn, repaints: painted.size }
    await previews.hold(call.connection, { id, uid: call.userId, boardId: board._id, base, writes, execId, message, workshopOrigin: unrecordedWorkshopOrigin(board) })
    return shown
  }
  const asked = keptAsked(message)
  if (!asked) return null
  const user = await Meteor.userAsync()
  if (!user || user.isAnonymous) return heldReply(id, 'Sign in to keep the drawings you use and find them here.')
  const run = async (name, input) => (await registry.run(principal, name, input)).body
  const { does, q, title } = asked
  const { drawings } = await run('drawings.list', { ...(q && { q }), limit: does === 'list' ? 24 : 100, ...(does === 'restore' && { removed: true }) })
  if (does === 'list') return heldReply(id, drawings.length ? `Your drawings: ${titled(drawings)}. To use one, say “use my ${drawings[0].title} drawing”.` : 'You have no drawings yet. Every drawing you put on a slate is kept, to use again on any slate.')
  const mine = drawings.filter((one) => one.mine)
  const exact = mine.filter((one) => one.title.toLowerCase() === q.toLowerCase())
  const found = exact.length === 1 ? exact : mine
  if (!found.length) return heldReply(id, does === 'restore' ? `No drawing removed in the last 30 days has “${q}” in its words.` : `No drawing of yours has “${q}” in its words.`)
  if (found.length > 1) return heldReply(id, `More than one of your drawings has “${q}” in its words: ${titled(found.slice(0, 8))}. Say which by its whole name.`)
  const [one] = found
  if (does === 'remove') {
    await run('drawings.remove', { id: one.id })
    return heldReply(id, `Removed “${one.title}” from your drawings. Slates that use it keep it. To undo, say “bring back my ${one.title} drawing” in the next 30 days.`)
  }
  if (does === 'restore') { await run('drawings.update', { id: one.id, restore: true }); return heldReply(id, `“${one.title}” is in your drawings again.`) }
  if (does === 'rename') { const kept = await run('drawings.update', { id: one.id, title }); return heldReply(id, `“${one.title}” is now “${kept.title}”.`) }
  await run('drawings.update', { id: one.id, visibility: does === 'share' ? 'team' : 'private' })
  return heldReply(id, does === 'share' ? `Your team can use “${one.title}” now.` : `“${one.title}” is yours alone again. Slates that use it keep it.`)
}

// The team a page says it shows: its id, null for a person in no team, undefined when it says none.
const shownTeam = (page) => (page?.teamId === null || typeof page?.teamId === 'string' ? page.teamId : undefined)

// The drawing pane's calls (DesignDrawingPane.jsx) are the same registry actions agents have, as this person.
const PANE_ACTIONS = { create: 'drawings.create', list: 'drawings.list', update: 'drawings.update', remove: 'drawings.remove' }
/** What a design is asked with to be `page` in another size: the same words, template and colors, beside it and one design with it. */
function sizedAs(record, board, pageId, page, name = null) {
  const pages = (board.nodes ?? []).map(({ options }) => options).filter((one) => one?.page && typeof one.page === 'object'), own = pages.find((one) => one.id === pageId)
  const set = typeof own?.page.set === 'string' ? own.page.set : pageId, index = Math.max(0, ...pages.filter((one) => one.page.set === set).map((one) => Number(one.page.index) || 0)) + 1
  return { kindId: record.kind, page: { ...placeOn(board), ...page, asked: true }, ready: { content: record.content, lang: record.lang, by: record.by, record, mate: { pageId, set, index, name: (name || page.said || 'Another size').slice(0, 40), stamp: typeof own?.page.set !== 'string' } } }
}
/** The answer to a request a design is being made for: the page follows its run. */
const begun = (id, run) => ({ id, mode: 'draw', format: 'design', provider: 'ai', run: true, title: run.label, labels: [], links: 0, changes: [], removed: [], warnings: [], calls: [] })

Meteor.methods({
  // page: { teamId } the page shows (common/page-team.js): sharing a drawing with the team asks for it.
  async 'designDrawings.run'(name, input, page = null) {
    this.unblock()
    if (!Object.hasOwn(PANE_ACTIONS, name) || !input || typeof input !== 'object' || Array.isArray(input)) throw new Meteor.Error('invalid-turn', 'Reload the page and try again.')
    const user = this.userId ? await Meteor.userAsync() : null
    if (!user || user.isAnonymous) throw new Meteor.Error('guest', GUEST_AGENT_REASON)
    try {
      return (await registry.run(sessionPrincipal(this.userId, this.connection.id, shownTeam(page)), PANE_ACTIONS[name], input)).body
    } catch (error) {
      throw fail(error)
    }
  },
  // A drawing the pane put on the slate is the person's to use again. → { id, problem }
  async 'designDrawings.keep'(candidateId) {
    if (typeof candidateId !== 'string' || candidateId.length > 80 || !drawingsHere() || !deps.shapes) return { id: null, problem: null }
    const user = this.userId ? await Meteor.userAsync() : null
    if (!user || user.isAnonymous) return { id: null, problem: null }
    return deps.shapes.keepDrawing({ userId: user._id, teamId: user.orgId ?? null }, candidateId)
  },
})

// Why the agent cannot draw for this person. picture: a picture was asked for.
const noAgentHere = async (asked) => noAgentFor(await Meteor.userAsync(), asked)

// Another take of the drawing previewed (change null), or the one shown changed in words. The new one joins the others.
/** Somebody without an account: a real poll needs one (drawn-poll.mjs asks, only when a poll was asked for). */
const isGuest = async (userId) => Boolean((await Meteor.users.findOneAsync({ _id: userId }, { fields: { isAnonymous: 1 } }))?.isAnonymous)

const asShown = new WeakMap() // a drawing that waits → the same as it was before another take of it, for a take that is stopped
async function redrawn(call, { board, shareId, p, change }) {
  const current = () => call.connection.slateboxCanvasPreview === p && !p.kept && p.until >= Date.now()
  const user = await Meteor.userAsync()
  if (!user) throw new Meteor.Error('guest', GUEST_AGENT_REASON)
  const off = await surfaceOffFor({ feature: 'shape', userId: call.userId })
  if (off) throw new Meteor.Error('draft-unavailable', off.message)
  const refused = user.isAnonymous ? await noGuestPicture(user, shareId) : null
  if (refused) throw refused
  // (one drawing at a time; one that is stopped holds nobody up, and the one begun after it says itself when it is done)
  const mine = {}, over = () => { if (p.drawing === mine) p.drawing = false }
  p.drawing = mine
  whenStopped(over)
  try {
    const shownNow = p.drawn.candidates.find((candidate) => candidate.candidateId === p.picked)
    const more = change && p.drawn.design
      ? await drawFor(user, { describe: change.trim(), change: null, colors: [], design: forDesign(board, { from: shownNow, ...p.drawn.design }) }, true, 0)
      : change
      ? await drawFor(user, { describe: change.trim(), change: { svg: shownNow.svg }, colors: [] }, true)
      : await drawFor(user, p.wanted, true, p.asked)
    const drawn = { ...p.drawn, candidates: [...p.drawn.candidates, ...more.candidates].slice(-MOST_TAKES) }
    const picked = more.candidates[0].candidateId
    const { writes, execId, ...shown } = await conversation.previewDrawing({ principal: sessionPrincipal(call.userId, call.connection.id), shareId, board, message: p.message, id: p.id, drawn, candidateId: picked })
    if (!current() || digest(await resolve(shareId, call.userId)) !== p.base) throw changed()
    endIfStopped()
    Object.assign(p, { writes, execId, drawn, picked, asked: p.asked + (change ? 0 : 1) })
    held.hold(call.connection, KEY, p)
    return shown
  } catch (error) {
    throw fail(error)
  } finally {
    over()
  }
}

// The page of a design that only the preview holds so far: a picture added to it goes on that page.
const pageOf = (there, board) => {
  const had = new Set((board.nodes ?? []).map((node) => node?.options?.id))
  return (there.nodes ?? []).find((node) => node?.options?.page && !had.has(node.options.id))?.options.id ?? null
}

// Whether they present this slate: what waits can then be played as it would be (conversation-preview.mjs canPlay).
// (a look that fails takes nothing away: the preview is made and shown by then)
async function presented(slateShareId, userId) {
  try {
    return await SlatePresentations.findOneAsync({ slateShareId, userId, viewpoints: { $type: 'array' } }, { fields: { _id: 1 } }) ? { presented: true } : null
  } catch { return null }
}

/** A preview whose design has fewer pages than they asked for costs them nothing (metering/context.mjs), and then its reply says so. */
async function wholeOrFree(drawn) {
  const { uncounted, free, ...answer } = await paidWhenWhole(drawn)
  return free ? { ...answer, tell: `${answer.tell} ${uncounted}` } : answer
}

// A preview that waits, changed in the person's words: the whole of it again, in place of the one shown. The old one is there, and can
// be kept, until the new one is ready, and once after it as one step back (canvasConversation.unrevise).
// rows: the files sent with these words, theirs and not read yet.
/**
 * An answer to "“555-0133” is on the page. Take it off or leave it on?" (design/held-asked.mjs) and nothing else, a press above all, with no agent asked: it
 * is left there, or exactly that is taken off the page it stands on. waits: the preview it is about. → what the method answers, or null when it is for the agent.
 */
async function answeredHere(call, { board, base, id, principal, shareId, message, history, view, selection, waits = null, begin = null }) {
  const answer = designHere() ? answerNow(history, message) : null
  if (!answer) return null
  const { values, lang } = answer
  if (answer.may === 'no') return heldReply(id, staysSaid(values, lang))
  if (answer.may === 'ask') return heldReply(id, offerSaid(values, lang))
  const off = { values: values.map((value) => ({ value, sort: sortOf(value) })), wishes: [] }, tell = tookSaid(values, lang)
  const shown = async (plan) => { const { canvas, ...answered } = await conversation.previewPlan({ principal, shareId, board, message, id, plan }), frame = designFrame(canvas?.nodes); return { ...answered, tell, canvas: frame ? { ...canvas, design: frame } : canvas } }
  if (waits) {
    const plan = onePlanDrawn(waits.writes)
    if (!plan) return null
    const { writes, taken } = offWrites([{ method: 'slates.applyOperations', input: { shareId, plan } }], shareId, off, '')
    return taken.length ? shown(writes[0].input.plan) : null
  }
  // (a page made from a template is laid out again without it, its place closed)
  const page = begin && await designPages.layout(board, view?.pageId, selection).catch(() => null), made = page?.asIs?.()
  if (made?.texts.some((text) => heldIn(text, off).length)) return begin(made)
  const has = board.nodes.filter(({ options }) => heldIn(options?.text, off).length), onPage = has.filter(({ options }) => view?.pageId && options.pageId === view.pageId), notes = onPage.length ? onPage : has
  // (pressed late: it is nowhere any more)
  if (!notes.length) return pressedIn(message) ? heldReply(id, notThereSaid(off.values, lang, '')) : null
  const answered = await shown({ message: 'Taken off', operations: notes.map(({ options }) => ({ kind: 'update_nodes', target: { ids: [options.id] }, changes: { text: offPage(options.text, off) } })) })
  const { writes, execId, ...rest } = answered
  held.hold(call.connection, KEY, { id, uid: call.userId, boardId: board._id, base, writes, execId, message, workshopOrigin: unrecordedWorkshopOrigin(board) })
  return rest
}

async function aboutNoSource(call, { board, id, shareId, message, history, selection, page, waits = null }) {
  if (!infographicsHere() || !deps.infographics?.plans) return null
  return noSource.answered({ message, history, selection, waits, principal: sessionPrincipal(call.userId, call.connection.id, shownTeam(page)), shareId, board, id })
}

async function revised(call, { board, shareId, message, history, selection, view, page = null, rows = [] }) {
  const was = held.find(call.connection, KEY, view.revise), base = digest(board)
  if (!was) throw gone()
  if (!canRevise(was, { id: view.revise, uid: call.userId, boardId: board._id, base })) throw changed()
  if (was.drawing) throw new Meteor.Error('busy', 'One change at a time. Try again when this one is done.')
  was.until = Date.now() + WAITS_MS
  const { canGenerate } = await Meteor.callAsync('workshops.account')
  const refuse = async (asked) => { throw new Meteor.Error(...refusalErrorArgs(await noAgentHere(asked))) }
  const before = { ...was, before: null, asking: null }, id = Random.id(), attached = rows.length > 0
  if (!attached && !was.drawn) {
    const answered = await answeredHere(call, { board, base, id, principal: sessionPrincipal(call.userId, call.connection.id, shownTeam(page)), shareId, message, history, view, selection, waits: was }).catch((error) => { throw fail(error) })
    if (answered?.reply) return answered
    if (answered) {
      const { writes, execId, ...shown } = answered
      held.hold(call.connection, KEY, { ...before, id, writes, execId, mayOpen: was.mayOpen ?? null, said: [...(was.said ?? [was.message]), message], before, workshopOrigin: unrecordedWorkshopOrigin(board) })
      return { ...shown, before: true, ...await presented(shareId, call.userId) }
    }
    const numbers = await aboutNoSource(call, { board, id, shareId, message, history, selection, page, waits: was }).catch((error) => { throw fail(error) })
    if (numbers?.reply) return heldReply(id, numbers.reply)
    if (numbers) {
      const { writes, execId, planIds, ...shown } = numbers
      return holdShown(call.connection, { ...before, id, writes, planIds, execId, mayOpen: was.mayOpen ?? null, said: [...(was.said ?? [was.message]), message], before, workshopOrigin: unrecordedWorkshopOrigin(board) },
        { ...shown, before: true, ...await presented(shareId, call.userId) })
    }
  }
  // (a picture is drawn again from words alone: with a file beside them the agent makes the whole of it anew, below)
  if (was.drawn && !attached) {
    if (!canGenerate) await refuse({ picture: true })
    if (!fitsWords(message, 600)) throw new Meteor.Error('invalid-turn', 'Say what to change in up to 600 characters.')
    const shown = await redrawn(call, { board, shareId, p: was, change: message })
    Object.assign(was, { id, before })
    return { ...shown, id, before: true }
  }
  const principal = sessionPrincipal(call.userId, call.connection.id, shownTeam(page)), waiting = waitingOf(was)
  const problem = attached ? null : noteRequestProblem(message)
  if (problem) throw new Meteor.Error('invalid-turn', problem)
  // mayOpen: which addresses what is made from a file may open, asked again when it is kept; never the page's
  const put = async ({ writes, execId, mayOpen = null, planIds = [], ...shown }) => {
    const same = digest(await resolve(shareId, call.userId)) === base
    if (!same || call.connection.slateboxCanvasPreview !== was || was.kept || was.asking !== id) {
      await giveBack(call.userId, planIds)
      throw changed()
    }
    return holdShown(call.connection, { ...before, ...(attached && { drawn: null, wanted: null, picked: null }), id, writes, planIds, execId, mayOpen, said: [...(was.said ?? [was.message]), message], before, workshopOrigin: unrecordedWorkshopOrigin(board) },
      { ...shown, before: true, ...await presented(shareId, call.userId) })
  }
  // The one shown can be kept, thrown away or changed in other words meanwhile: this connection's next call does not wait for this
  // one, and only the last change asked for takes its place.
  was.asking = id
  call.unblock?.()
  const stillThere = async () => { if (digest(await resolve(shareId, call.userId)) !== base) throw changed() }
  try {
    // notes asked for as they stand join what is there, with no agent asked
    const first = !attached && noteRequest(message) ? onePlanDrawn(was.writes) : null
    if (first) return await put({ ...await joining(() => conversation.previewMore({ principal, shareId, board, message, id, first, before: waiting.words })), mayOpen: was.mayOpen })
    // so does a picture to put on the slate as it is; anything else said with a file is the agent's
    const joins = attached && placement(message, rows)?.pictures.length ? onePlanDrawn(was.writes) : null
    if (joins) {
      const there = conversation.withPlan(board, joins, waiting.words)
      const placed = await joining(() => placeMessageFiles({ rows, message, board: there, shareId, id, principal, userId: call.userId, pageId: view.pageId ?? pageOf(there, board), registry, deps, sessionAuthorize,
        previewPlan: ({ plan }) => conversation.previewPlan({ principal, shareId, board, message: `${waiting.words}\n${message}`, id, plan: { ...plan, operations: [...joins.operations, ...plan.operations] } }) }))
      return await put({ ...placed.preview, mayOpen: was.mayOpen })
    }
    const unread = !canGenerate && attached ? await filesRefusal(await Meteor.userAsync()) : null
    if (unread) throw unread
    if (!canGenerate) await refuse()
    const off = await surfaceOffFor({ feature: 'canvas', userId: call.userId })
    if (off) throw new Meteor.Error('draft-unavailable', off.message)
    let placeTaken = false
    const draftPlace = async () => {
      if (placeTaken) return
      const slot = await takeCanvasDraftSlot(Meteor.users, call.userId)
      if (!slot.ok) throw new Meteor.Error('busy', draftWaitWords(slot.retryAfterMs), { retryAfterMs: slot.retryAfterMs })
      placeTaken = true
    }
    const changedBy = async (files) => {
      const answer = await runAIAction(CANVAS_ASK_METER, async () => {
        await draftPlace()
        try {
          const preview = await wholeOrFree(() => conversation.preview({ principal, shareId, board, message, typed: was.design ? null : message, history, useAI: true, guest: () => isGuest(call.userId), id, design: was.design ?? null, paper: paperHere(call.connection), selection, view, waiting, was: was.writes, instead: !board.nodes?.length, files, fromFile: Boolean(was.mayOpen), model: modelFor(shareId, 'canvas', call.userId) }))
          // the slate moved on meanwhile (a teammate): nobody sees this one, the page asks again for the slate as it is, and that is the ask that counts
          if (!preview.reply) await stillThere().catch(async (error) => { await giveBack(call.userId, preview.planIds); throw error })
          if (preview.nothing || preview.nothingMade) markNothingMade({ asks: preview.nothingMade === true })
          return preview
        } catch (error) {
          if (error instanceof ChatUnavailable || error?.error === 'stale') markNothingMade()
          throw error
        }
      })
      // (their oldest changes no longer went along: said with the answer)
      const left = waiting.left ? [{ rule: 'said_left', count: waiting.left }] : []
      // a question answered in words: the preview stays as it is
      if (answer.reply) return { id, mode: 'draw', format: 'drawing', provider: 'ai', reply: answer.reply, ...(answer.connect && { connect: answer.connect }), ...told(files), labels: [], links: 0, warnings: left, calls: [] }
      if (files) await files.settle(answer.writes)
      return await put({ ...answer, warnings: [...(answer.warnings ?? []), ...left], ...told(files) })
    }
    if (!attached) return await changedBy(null)
    // read only now: allowed, not turned off, and with its place among the drafts
    await draftPlace()
    return await messageFiles.open(rows, call.userId, changedBy)
  } catch (error) {
    throw fail(error, { builder: board.library?.mode === 'build', design: was.design?.[0] ?? null })
  }
}

// What is to join a change that waits, and the canvas takes no such plan (one holds 50 steps at most): what they can do, never the plan's own words.
const joining = async (work) => {
  try { return await work() } catch (error) {
    if ((error?.name !== 'OperationPlanError' && error?.code !== 'invalid_operation_plan') || ['no_match', 'id_taken', 'slate_changed'].includes(error.code)) throw error
    throw new Meteor.Error('invalid-turn', 'It can’t go into the change that waits. Keep that one first, then ask again.')
  }
}

// What a Keep answered, when it was this one that is on the slate last: { revisions, nativeConversationRevision }, true, or null.
const keptBefore = (board, id, userId) => {
  const last = board.lastNativeCanvasProposal
  if (last?.id !== id || last.uid !== userId) return null
  return Array.isArray(last.revisions) ? { revisions: last.revisions, nativeConversationRevision: board.nativeConversationRevision ?? 0 } : true
}

// What a person kept, or what lands by itself (fence: what must still hold of the slate then), saved on the slate.
async function put(call, { shareId, board, id, p, design = null, fence = null }) {
  const principal = sessionPrincipal(call.userId, call.connection.id)
  let saved
  // Its infographic is there to be put on the slate, as it was made: never made, and charged, a second time by a late Keep.
  const plans = deps.infographics?.plans
  if (p.planIds?.length && !p.kept && !p.tried && plans?.get && (await Promise.all(p.planIds.map((planId) => plans.get(call.userId, planId)))).some((plan) => !plan)) throw gone()
  p.tried = true
  // a page closed right after Keep was pressed, or while it lands, takes nothing from it (preview-plans.mjs)
  p.keeping = true
  try {
    saved = await conversation.keep({ principal, writes: p.writes, execId: p.execId, ownPage: Boolean(design), asSeen: !design, mayOpen: p.mayOpen, fence })
  } catch (error) {
    // The same Keep a moment ago is still saving: it stays the one that counts.
    if (design && error?.code === 'request_in_progress') throw new Meteor.Error('busy', DESIGN_LANDING)
    // On the slate all the same: an earlier Keep saved it and its answer was lost (another connection's key is another
    // one), or this one did and failed after. It is theirs, once, and never saved a second time.
    if (design && holds(await resolve(shareId, call.userId), design.pageId)) saved = []
    else if (design) await designRuns.unkeep({ id, userId: call.userId, take: design.take }).catch(() => {})
    if (!saved) p.keeping = false
    if (!saved && fence && refusedAsFull(error)) throw Object.assign(changed(), { details: { notEmpty: true } })
    // The board moved on since the preview (a note it names is gone, or it changed under the save).
    if (!saved) {
      if (error?.status >= 400 && error.status < 500 && !['rate_limited', 'forbidden', 'not_found'].includes(error.code)) throw digest(await resolve(shareId, call.userId)) === p.base ? refusedKeep() : changed()
      throw fail(error)
    }
  }
  // The conversation changed this drawing: the same mark nativeCanvas.keep sets, which reopens
  // the conversation after the reload and refuses an older tab's autosave over the kept change.
  // A Keep that changed the drawing alone also says which runs its notes were saved in, with the conversation revision it
  // makes: the other open pages draw those runs, and are then up to date instead of asking for a reload.
  const slates = Slates.rawCollection()
  const creative = await slates.findOne({ _id: board._id }, { projection: { 'creative.revision': 1 } })
  const edits = saved.filter(({ method }) => !String(method).startsWith('presence.'))
  const drawingOnly = edits.length > 0 && edits.every((edit) => drawingEdit(edit, board)) &&
    (creative?.creative?.revision ?? null) === (board.creative?.revision ?? null)
  const revisions = edits.map(keptRevision).filter(Number.isInteger)
  if (!p.kept) {
    const mark = (query, more) => slates.updateOne({ _id: board._id, ...query }, {
      $inc: { nativeConversationRevision: 1 }, $set: { lastNativeCanvasProposal: { id, uid: call.userId, ...(p.ask && { ask: p.ask }), ...boardMark(board.lastNativeCanvasProposal), ...more } },
    })
    const told = drawingOnly && revisions.length === edits.length &&
      await mark({ nativeConversationRevision: board.nativeConversationRevision ?? null }, { at: (board.nativeConversationRevision ?? 0) + 1, revisions })
    // (someone kept something else in between: only the mark)
    if (!told?.matchedCount) await mark({})
  }
  for (const one of design?.ready ? [design, ...(design.also ?? [])] : []) await designPages.save({ boardId: board._id, userId: call.userId, pageId: one.pageId, record: one.ready }).catch(() => {})
  if (design) await designRuns.saved({ id, userId: call.userId, take: design.take })
  p.kept = true
  // what is on the slate is the person's to use again, on any slate (drawings.list)
  if (p.drawn?.design && p.picked) {
    const user = await Meteor.users.findOneAsync({ _id: call.userId }, { fields: { orgId: 1, isAnonymous: 1 } })
    if (!user?.isAnonymous) await deps.shapes.keepDrawing({ userId: call.userId, teamId: user?.orgId ?? null }, p.picked).catch(() => {})
  }
  // A workshop drawn beside new notes stays where it was: its place, as it was drawn at the
  // preview, is recorded once the notes are saved.
  if (p.workshopOrigin) await recordWorkshopOrigin(board, p.workshopOrigin, call.userId).catch(() => {})
  await inApp.store.writeRun({
    _id: Random.id() + '-keep', subject: principal.tokenId, userId: call.userId, tokenId: principal.tokenId,
    tokenName: principal.tokenName, surface: 'app', intent: String(p.message).slice(0, 200), codeSha256: null,
    mode: 'save', keptFrom: p.execId, status: 'completed',
    calls: saved.map(({ n, method, status, replayed }) => ({ n, method, mode: 'save', ok: true, status, ...(replayed && { replayed }) })),
    counters: { calls: saved.length }, startedAt: new Date(), endedAt: new Date(),
  }).catch(() => {})
  if (board.userId !== call.userId) await rememberInvitedEdit(call.userId, board, shareId).catch(() => {})
  // The page that kept it draws the kept change itself, as one step its person can undo, instead of
  // reloading (which lost their undo history): the revisions its saves were stored at name the runs
  // it draws as its own (SlateOperationListener), and the conversation revision fences its autosave.
  // Only for a Keep that changed the drawing alone: one that added a board (add_component, a workshop edit)
  // opens it the way it always has.
  if (!drawingOnly) return true
  // A title is optional. A timeout must never invite another save of a page already kept.
  const pageName = design && fence && await nameFirstPage(slates, { board, userId: call.userId, id, writes: p.writes }).catch(() => null)
  const stored = await slates.findOne({ _id: board._id }, { projection: { nativeConversationRevision: 1 } })
  return { revisions, nativeConversationRevision: stored?.nativeConversationRevision ?? 0, ...(pageName && { pageName }) }
}

// What was made for an empty slate, put on it, once: by its page, or by itself when that page is gone. → { landed } or { waits }
function landed(call, { shareId, board, id, p }) {
  p.lands = false
  p.landing ??= land(call, { shareId, board, id, p }).finally(() => { p.landing = null })
  return p.landing
}
async function land(call, { shareId, board, id, p }) {
  const about = { message: p.message }
  if (p.left) return waitsNow(call, { shareId, p })
  if (p.drawing) throw new Meteor.Error('busy', 'The next drawing is still being made. Keep the one you want when it is done.')
  if (!p.alone || p.drawn?.candidates?.length > 1 || !await landing.may(board, call.userId, about)) return waitsNow(call, { shareId, p })
  try {
    const answer = await put(call, { shareId, board, id, p, fence: stillEmpty(call.userId, about, p) })
    growthStep(call.userId, 'made', p.drawn ? 'picture' : 'drawing')
    return { landed: answer }
  } catch (error) {
    if (error?.details?.notEmpty) return waitsNow(call, { shareId, p })
    throw error
  }
}

// What was kept is not on the slate, though it was said to be: its own plan is saved once more, under keys of its own (the first ones
// would only answer what they answered), and only while the slate is empty and theirs. A plan alone: what a drawing has beside one (an
// infographic's page) was made once and stays so. → what .keep answers, or null.
async function putAgain(call, { shareId, board, id }) {
  const p = held.find(call.connection, KEY, id) ?? arrivals.find(call.userId, id)
  if (!p) throw gone()
  if (p.uid !== call.userId || p.boardId !== board._id || p.left || p.planIds?.length || !solePlan(p.writes)) return null
  try {
    return await put(call, { shareId, board, id, p: { ...p, kept: false, tried: false, drawn: null, picked: null, execId: newExecId() }, fence: stillEmpty(call.userId, { message: p.message }) })
  } catch (error) {
    if (error?.details?.notEmpty) return null
    throw error
  }
}

// Somebody put something on the slate meanwhile: the same, clear of what is there, waiting for Keep or Discard.
async function waitsNow(call, { shareId, p }) {
  const board = await resolve(shareId, call.userId), principal = sessionPrincipal(call.userId, call.connection.id), plan = solePlan(p.writes)
  // an infographic, made and not on the slate: it waits as it was drawn, seen and charged like any other preview from now on
  if (p.answer) {
    // (stopped: nobody was sent it, and nobody is)
    if (p.left) throw changed()
    const under = (page) => page && (board.nodes ?? []).some((node) => String(node?.options?.id ?? '').startsWith(page))
    const now = { ...p, landing: null, keeping: false, base: digest(board), writes: p.writes.map((write) => (under(write.page) ? { ...write, page: null } : write)), workshopOrigin: unrecordedWorkshopOrigin(board) }
    // (one that was seen already stays seen, and paid for)
    await previews.hold(call.connection, now)
    return { waits: notSent(now) }
  }
  if (!plan) throw changed()
  try {
    const { writes, execId, ...shown } = await (p.drawn
      ? conversation.previewDrawing({ principal, shareId, board, message: p.message, id: p.id, drawn: p.drawn, candidateId: p.picked })
      : conversation.previewPlan({ principal, shareId, board, message: p.message, id: p.id, plan }))
    await previews.hold(call.connection, { ...p, landing: null, base: digest(board), writes, execId, workshopOrigin: unrecordedWorkshopOrigin(board) })
    return { waits: held.sealed(call.connection, KEY, { ...shown, ...await presented(shareId, call.userId) }) }
  } catch (error) {
    throw fail(error)
  }
}

// `view.lands`: the page puts what is made for an empty slate of theirs on it at once (canvasConversation.land). The answer says
// `lands` when it may; when the page went away meanwhile, it is on the slate all the same. Its value is the request's own name.
const landsWhenEmpty = (preview) => async function previewOrLand(shareId, message, history, selection, view, page) {
  const asked = [shareId, message, history, selection, view, page]
  if (!landsByName(...asked)) {
    if (this.userId) arrivals.leave({ userId: this.userId, shareId })
    return preview.apply(this, asked)
  }
  const call = { userId: this.userId, connection: this.connection }, name = view.lands
  const comes = (p) => arrivals.whenGone(call.connection, p, async () => landed(call, { shareId, board: await resolve(shareId, call.userId), id: p.id, p }))
  const { shown, p, again } = await arrivals.once({ userId: call.userId, shareId, name }, async (left) => {
    const board = await resolve(shareId, call.userId), there = landedBefore(board, call.userId, name)
    if (there) return { shown: there, p: null }
    const may = await landing.may(board, call.userId, { message })
    const answer = await preview.apply(this, may ? [...asked, true] : asked)
    const made = may && !answer.reply && call.connection[KEY]?.id === answer.id ? call.connection[KEY] : null
    // (what lands is charged when it is on the slate, not as it is shown)
    const whole = made?.answer ?? answer
    if (!made || !landsAlone(whole, made.writes, shareId) || left()) return { shown: answer, p: null }
    Object.assign(made, { lands: true, alone: true, ask: name })
    comes(made)
    return { shown: made.answer ? onItsWay(whole) : { ...whole, lands: true }, p: made }
  })
  if (again && p) { call.connection[KEY] = p; if (p.lands) comes(p) }
  // stopped meanwhile: it waits like any other, and an infographic of those is sent by .shown alone
  return p?.answer && !shown.lands ? notSent(p) : shown
}

Meteor.methods(onSlates({
  // `selection` is what is selected on the canvas (a workshop's card or lane, a line, or plain notes
  // by id: chat-selection.mjs), given to the model as context. `view`: { narrow: true } from a phone-wide screen, so
  // the drawing keeps to its width (exec-chat.mjs NARROW_SCREEN); pageId: the page of a design in view; revise: the id of the
  // preview these words are about; files: the ids of the files attached to this message (server/chat-files).
  // ask: this request's own name, by which it can be stopped (metering/left-asks.mjs; lands is one too).
  // `page`: { teamId } the page shows (common/page-team.js), for what is asked in the team's name.
  // lands: the server's own word (landing), never the page's.
  'canvasConversation.preview': held.sealing(KEY, landsWhenEmpty(async function preview(shareId, message, history = [], selection = null, view = null, page = null, lands = false) {
    // what this page's newest request is at (canvasConversation.making): nothing, until it is an infographic that says so. A run the
    // person stopped goes on, and has a token of its own, which is no longer the connection's.
    const { connection } = this, making = { shareId, step: null, told: false }
    if (connection) connection.slateboxMaking = making
    if (typeof message !== 'string' || !message.trim() || !fitsWords(message, MESSAGE_MAX)) throw new Meteor.Error('invalid-turn', `Write a request of up to ${WORDS_SAID} characters.`)
    if (!isTalk(history)) throw new Meteor.Error('invalid-turn', 'Reload the conversation and try again.')
    if (!validSelection(selection)) throw new Meteor.Error('invalid-turn', 'Reload the conversation and try again.')
    if (view !== null && (typeof view !== 'object' || Array.isArray(view) || Object.keys(view).some(key => !['narrow', 'pageId', 'choose', 'does', 'revise', 'files', 'lands', 'ask', 'unfit'].includes(key)) || ![view.lands, view.ask].every((name) => name === undefined || isRequestName(name)) || !(view.revise === undefined || /^[A-Za-z0-9]{17}$/.test(view.revise)) || !(view.unfit === undefined || (typeof view.unfit === 'string' && view.unfit.length < 40)) || ![true, undefined].includes(view.choose) || (view.does !== undefined && !actionOf(view.does)) || !['boolean', 'undefined'].includes(typeof view.narrow) || (view.pageId !== undefined && (typeof view.pageId !== 'string' || !view.pageId || view.pageId.length > 200)))) throw new Meteor.Error('invalid-turn', 'Reload the conversation and try again.')
    // the design the start conversation planned is drawn whatever its words are about ("a flyer: play Peter Pan"); what a
    // person writes here is read as any request, and the agent's answer says whether it makes a design
    // (this may take longer than its page stays open)
    previews.watch(this.connection)
    const board = await resolve(shareId, this.userId)
    // their files (whose they are and that they are here; nothing of them is read until the request may be answered)
    const rows = await filesOfMessage(view?.files, { userId: this.userId, slateId: board._id })
    const attached = rows.length > 0
    let again = null
    // words about the preview that waits for Keep: they change that one
    if (view?.revise) return revised(this, { board, shareId, message, history, selection, view, page, rows })
    if (!attached && !view?.does) {
      const base = digest(board), id = Random.id()
      const answered = await answeredHere(this, { board, base, id, principal: sessionPrincipal(this.userId, this.connection.id, shownTeam(page)), shareId, message, history, view, selection,
        begin: async ({ texts: _texts, ...made }) => { const run = await startDesign({ id, user: await Meteor.userAsync(), board, shareId, message, design: { ...againOf(board, message, history, made), answered: true } }); return run ? begun(id, run) : null } }).catch((error) => { throw fail(error) })
      if (answered) return answered
      const numbers = await aboutNoSource(this, { board, id, shareId, message, history, selection, page }).catch((error) => { throw fail(error) })
      if (numbers?.reply) return heldReply(id, numbers.reply)
      if (numbers?.again) {
        // (never drawn when it was asked for: made now, from those words)
        again = { ...numbers.again, message }
        message = again.words
      } else if (numbers) {
        const { writes, execId, planIds, ...shown } = numbers
        return holdShown(this.connection, { id, uid: this.userId, boardId: board._id, base, writes, planIds, execId, message, workshopOrigin: unrecordedWorkshopOrigin(board) }, { ...shown, ...await presented(shareId, this.userId) })
      }
    }
    const design = settledDesign(board, message)
    // a change to a page of a design that a sentence or a press already chose, and needs somebody to think of the words
    const does = designHere() ? view?.does ?? null : null
    if (!design && !does && !attached && nativeRequestKind(message) !== 'draw' && !(designHere() && answersIt(openIn(history), message))) throw new Meteor.Error('invalid-turn', 'Ask for a drawing change here.')
    // Too many notes at once, or markup in their words: say what to change.
    const problem = design || does || attached ? null : noteRequestProblem(message)
    if (problem) throw new Meteor.Error('invalid-turn', problem)
    const base = digest(board), id = Random.id()
    // the slate is as it was asked about, or what is made can be put on it as it is now (canvasConversation.land)
    const still = async (writes) => { const now = await resolve(shareId, this.userId); return digest(now) === base || (lands && (Boolean(solePlan(writes)) || emptyForThem(now, this.userId, { message }))) }
    const principal = sessionPrincipal(this.userId, this.connection.id, shownTeam(page))
    const { canGenerate } = await Meteor.callAsync('workshops.account')
    if (design && !canGenerate) throw new Meteor.Error(...refusalErrorArgs(await noAgentHere()))
    // "Put it on the slate", "Draw it here": what files are for with no agent asked. Anything else said with a file is the
    // agent's: none of the readings by rule below knows what is in it.
    if (attached && !design && !does) {
      const placed = await placeMessageFiles({ rows, message, board, shareId, id, principal, userId: this.userId, pageId: view?.pageId ?? null, previewPlan: conversation.previewPlan, registry, deps, sessionAuthorize }).catch((error) => { throw fail(error) })
      if (placed?.reply) return placed.reply
      if (placed) {
        const { writes, execId, ...shown } = placed.preview
        if (!await still(writes)) throw changed()
        await previews.hold(this.connection, { id, uid: this.userId, boardId: board._id, base, writes, execId, message, workshopOrigin: unrecordedWorkshopOrigin(board) })
        return shown
      }
    }
    if (attached && !canGenerate) throw await filesRefusal(await Meteor.userAsync()) ?? new Meteor.Error(...refusalErrorArgs(await noAgentHere()))
    // A plain request about the slate's lines (“connect sing to asfd”, “unpin the line ends”,
    // “detach this line from asfd”) is read as it stands, with no model, as notes asked for are.
    const lines = design || does || attached ? null : plainRequest(board, message, selection)
    if (lines?.problem) throw new Meteor.Error('invalid-turn', lines.problem)
    // the start's design is drawn as it was planned, never read as a picture or a request about drawings
    // a few words about what is there ("make it pop"), with a page of a design in view: the agent's, however short, and never a note of them
    const change = !design && !does && !attached && !lines && designHere() && Boolean(view?.pageId) && asksChange(message)
    const open = !design && !attached && !noteRequest(message) && !lines
    // (a business card out of a whole resume: whoever draws it reads who, what and how to reach them, not the resume, and it stays a card)
    const typed = message, card = designHere() && !does && (design || open) ? cardRequest(design ? designOf(design) : plainDesign(message) ?? startAsk(message) ?? doorAsk(message), message) : null
    if (card) message = card.message
    const said = drawingsHere() && open ? drawingRead(message) : 'notes'
    // beside a design, what the words leave open is the agent's to say (asks.mjs drawsSomething)
    const read = said === 'notes' && !design && !attached && !lines && drawingsHere() && drawsSomething(message) && designAt(board.nodes, { pageId: view?.pageId }) ? 'unsure' : said
    const wanted = open && !does ? drawingTurn(board, message, selection, view) : null
    const own = open && !does ? await ownDrawings(this, { shareId, board, base, id, principal, message, selection, view }).catch((error) => { throw fail(error) }) : null
    if (own) return own
    const cared = open && !does ? await drawingCare(this, { shareId, board, base, id, principal, message, selection, view }).catch((error) => { throw fail(error) }) : null
    if (cared) return cared
    // Notes asked for by number or name are drawn as they stand. A request that has to be thought
    // up is drafted by AI for anyone signed in (and on an install with AI turned on); anyone else
    // is told how to get it rather than given a note holding the request: a description of a board
    // ("A board where ideas go in piles of five", in the builder or Ask Slatebox) as much as a request.
    // So is a picture, or what may be one ("sketch a quokka"), or a change to the one selected ("more stars"): never a
    // note of those words. "sketch a plan" is no picture, and stays a note.
    // Nor a design by its bare name ("a wedding invitation"): the page offers the finished ones instead.
    // (on an empty slate what the front door reads as one is one here too: "yard sale flyer Saturday 9 to 2")
    const byName = open && !does && designHere() ? plainDesign(message) ?? startAsk(message) ?? (board.nodes?.length ? null : doorAsk(message)) : null
    const meant = byName ?? (open && !does && designHere() ? readyAsk(message, { open: !board.nodes?.length }) : null)
    const designNamed = Boolean(meant)
    // Nor what is made about a topic, by its bare name ("global warming infographic", "volcano presentation"), where nothing stands yet.
    const about = open && !does && !board.nodes?.length && namesAbout(message)
    // Nor what the page itself wrote for a pick or an answer, or the drawing the start conversation planned: those words are ours, and a
    // ", then" or an arrow in them is no typed step, whatever else they could be read as.
    const ours = !design && !does && !attached && (writtenByPage(typed) || plannedBrief(board, typed))
    // Nor is anything said beside a page of a design ("seven", "Mia and Leo", "we moved it"): a note of it is never what was
    // meant. The page says what it can do by rule instead, and the words stay in the box (design/talk.mjs refused).
    const besidePage = designHere() && open && Boolean(view?.pageId) && !drawnAsTyped(message) && Boolean(designAt(board.nodes, { pageId: view.pageId }))
    if (!canGenerate && (ours || !lines && (change || besidePage || wanted || read !== 'notes' || needsDrafting(message) || drawsRequestAsNote(message) || designNamed || about))) {
      const refusal = await noAgentHere({ picture: Boolean(wanted) || read !== 'notes' })
      throw new Meteor.Error(...refusalErrorArgs(refusal))
    }
    if (wanted && canGenerate) {
      try {
        return await drawnPreview(this, { shareId, board, base, id, principal, message, wanted, still })
      } catch (error) {
        throw fail(error)
      }
    }
    if (does && !canGenerate) throw new Meteor.Error(...refusalErrorArgs(await noAgentHere()))
    // ("go on": the rest of the pages of a design asked for by number, exec/page-talk.mjs)
    const more = designHere() && open && !does && Boolean(pageAdded({ message, history, board }))
    const useAI = design || does || change || attached || more ? Boolean(canGenerate) : !noteRequest(message) && !lines && aiQualifies({ canGenerate, message, board, page: designHere() && Boolean(view?.pageId) && Boolean(designAt(board.nodes, { pageId: view.pageId })) })
    // "the third one", "yes": an answer, with nothing here to answer. Never a note of those words.
    if (!useAI && !design && !does && !lines && answersOnly(message)) return { id, mode: 'draw', format: 'drawing', provider: 'direct', reply: NOTHING_TO_PICK, labels: [], links: 0, changes: [], removed: [], warnings: [], calls: [] }
    // A part an administrator turned off says so in their words before the meter or the
    // draft lock is taken (a request past the burst still gets their message).
    const off = useAI ? await surfaceOffFor({ feature: 'canvas', userId: this.userId }) : null
    if (off) throw new Meteor.Error('draft-unavailable', off.message)
    // asked before the turn is paid for, and only when the words leave it open
    const picture = useAI && read === 'unsure' && await canDraw(this.userId, shareId)
    // one place among today's drafts for this message, whichever way below makes it
    let placeTaken = false
    const draftPlace = async (take = takeCanvasDraftSlot) => {
      if (placeTaken) return
      const slot = await take(Meteor.users, this.userId)
      if (!slot.ok) throw new Meteor.Error('busy', draftWaitWords(slot.retryAfterMs), { retryAfterMs: slot.retryAfterMs })
      placeTaken = true
    }
    // files: what is attached, read, or null
    const answered = async (files) => {
      // A design made in steps (server/design, off unless its switch says otherwise): started here, as a metered request of
      // its own, and followed by the page (designProgress) while it is made: one the start conversation settled, or a message
      // that is plainly a design and nothing else (any other is the agent's to say, below). Null: it is drafted below, as before.
      // (its steps are told what a file says, not shown a picture: files they cannot be told whole are read below)
      // ("Open rates of our newsletters" only sounds like one: the agent reads it, and names the design where there is one)
      const kind = card ? card.design : design ? designOf(design) : attached && !does ? plainDesign(message) : meant && (byName ?? plainAsk(message, { open: !board.nodes?.length }))
      // (a page from a template that did not hold all they said: drafted below, the first wait not counted twice)
      const usual = Boolean(view?.unfit) && await designRuns.unfit({ id: view.unfit, userId: this.userId })
      if (useAI && kind && !usual && (!files || files.brief)) {
        const asked = pagesContext(kind, message, board, new Date(), history, files, paperHere(this.connection), selection)
        const run = await startDesign({ id, user: await Meteor.userAsync(), board, shareId, message, design: asked, teamId: shownTeam(page), choose: view?.choose === true && designHere(),
          slot: () => draftPlace() })
        if (run) return { ...begun(id, run), ...told(files) }
      }
      // a sentence that changes what is on the page in view, where that page is really on this slate; words that ask for something
      // to be thought up and drawn are a draft wherever they are said
      const ofPage = designHere() && !design && Boolean(view?.pageId) && Boolean(designAt(board.nodes, { pageId: view.pageId }))
        && (Boolean(does) || change || (besidePage && read === 'notes' && !needsDrafting(message)))
      const turn = async () => {
        if (useAI && !usual) {
          // Up to three drafts a minute, per person, holding the lock workshops.draft takes (canvas-draft-slot.mjs):
          // the welcome slate's three chips clicked in a row all draw. Past it, how long to wait, which the
          // conversation counts down and then asks again, a few times at most (NativeCanvasConversation).
          // A change to a page of a design is no draft, and has a count of its own.
          await draftPlace(ofPage ? takePageChangeSlot : takeCanvasDraftSlot)
        }
        let chosen = false
        try {
          // (with nobody to write a finished page the agent that names one draws it itself, as it does without them)
          const writes = useAI && designHere() && await writesPages(this.userId)
          // (a page is laid out again only from words it could be made of: length.mjs)
          const layout = useAI && designHere() && !does && readable(message) ? await designPages.layout(board, view?.pageId, selection).catch(() => null) : null
          const first = await wholeOrFree(() => conversation.preview({ principal, shareId, board, message, typed: design ? null : message, history, useAI, guest: () => isGuest(this.userId), id, design, paper: paperHere(this.connection), selection, view, model: useAI ? modelFor(shareId, 'canvas', this.userId) : null, files,
            // on a slate with nothing on it yet an infographic that cannot be planned is drawn another way: never words over an empty slate (exec-chat.mjs)
            instead: !board.nodes?.length,
            picture: picture && !does, handed: (one) => !usual && (!files || Boolean(files.brief)) && Boolean(writes && servedHere(one, board)), actions: useAI && designHere() ? createDesignActions({ board, pageId: view?.pageId, selection, does, layout }) : null, told: card?.says ?? null }))
          const answer = again ? await noSource.settled(first, { ...again, principal, shareId, board, id }) : first
          chosen = answer.picture === true
          // (the slate moved on meanwhile: what was made for it is not shown, and not counted)
          if (useAI && !chosen && !answer.reply && !answer.action && !await still(answer.writes)) throw changed()
          if (answer.nothingMade) markNothingMade({ asks: true })
          // a picture search in words the agent chose is one nobody typed (outside-search.mjs unasked)
          const looksFor = picturesFor(answer.action), refusal = looksFor && !typedBy(message, looksFor) ? await agentPicturesRefusal({ userId: this.userId, shareId }) : null
          if (refusal) { markNothingMade(); return heldReply(id, refusal) }
          if (useAI && (answer.nothing || (answer.action && comesToNothing(answer.action, board.nodes)))) markNothingMade()
          // the page that is made of it is the request they pay for, not the naming
          if (answer.handed || answer.action?.again) markNothingMade()
          // the agent said it is a picture: drawn inside this same request, so the person's ask is counted once
          return chosen ? await drawnPreview(this, { shareId, board, base, id, principal, message, wanted: drawingTurn(board, message, null, view, true), still }) : answer
        } catch (error) {
          // The agent could not turn the ask into a change (no draft, or one the check refused even after its
          // repair): the person got nothing, so the ask does not use one of their free requests (what it cost still
          // counts on their day's spend cap). metering/context.mjs markNothingMade.
          if (useAI && (error instanceof ChatUnavailable || error?.error === 'stale')) markNothingMade()
          // nor could the picture it chose be drawn
          else if (chosen) markNothingMade()
          throw error
        }
      }
      // The meter decides first (who pays, or a refusal), as workshops.draft does; an ask is metered as a look, a
      // draft and one repair (metering/canvas-ask.mjs).
      // the slate changed, or was taken away, while this was prepared: it can't be kept, so it is not charged either
      const kept = async () => {
        const made = await turn()
        if (made.drawing || made.action) return made
        let same = false
        try { same = Boolean(made.reply) || await still(made.writes) } finally { if (!same) await giveBack(this.userId, made.planIds) }
        if (!same) throw changed()
        return made
      }
      // (an infographic takes a while: its page asks meanwhile what it is at, canvasConversation.making)
      if (useAI && infographicsHere() && (asksInfographic(message) || (!board.nodes?.length && namesInfographic(message)))) { making.told = true; this.unblock?.() }
      const result = useAI ? await hearingSteps((step) => { making.step = step }, () => runAIAction(CANVAS_ASK_METER, kept)).finally(() => { making.told = false }) : await kept()
      if (result.drawing) return result
      if (result.handed) {
        const run = await startDesign({ id, user: await Meteor.userAsync(), board, shareId, message, design: pagesContext(card?.design ?? designOf(result.handed), message, board, new Date(), history, files, paperHere(this.connection), selection), teamId: shownTeam(page), choose: view?.choose === true && designHere() })
        if (!run) throw new ChatUnavailable('The page could not be made just now.', 'failed')
        return { ...begun(id, run), ...told(files) }
      }
      if (result.action?.again) {
        const design = againOf(board, message, history, result.action.again)
        const run = await startDesign({ id, user: await Meteor.userAsync(), board, shareId, message, design, choose: view?.choose === true })
        if (!run) throw new ChatUnavailable('The page could not be changed just now.', 'failed')
        return { ...begun(id, run), ...told(files) }
      }
      if (result.action) return { id, mode: 'draw', format: 'design-action', provider: 'ai', action: result.action, ...told(files), labels: [], links: 0, changes: [], removed: [], warnings: [], calls: [] }
      if (result.reply) return { id, mode: 'draw', format: 'drawing', provider: 'ai', reply: result.reply, ...(result.connect && { connect: result.connect }), ...(result.toolBoard && { toolBoard: result.toolBoard }), ...told(files), labels: [], links: 0, warnings: [], calls: [] }
      // a picture of theirs that it puts on the slate becomes an upload of theirs, at the address the agent was given
      if (files) await files.settle(result.writes)
      const { writes: _writes, execId: _execId, mayOpen: _mayOpen, planIds: _planIds, ...shown } = result
      return holdShown(this.connection, { id, uid: this.userId, boardId: board._id, base, writes: result.writes, planIds: result.planIds || [], execId: result.execId, mayOpen: result.mayOpen, message: typed, ...(design && { design }),
        workshopOrigin: unrecordedWorkshopOrigin(board) }, { ...shown, ...told(files), ...await presented(shareId, this.userId) })
    }
    try {
      if (!attached) return await answered(null)
      // read only now: allowed, not turned off, and with its place among the drafts
      if (useAI) await draftPlace()
      return await messageFiles.open(rows, this.userId, answered)
    } catch (error) {
      throw fail(error, { builder: board.library?.mode === 'build', design: design?.[0] ?? null })
    }
  }), { giveBack, stopRun: (one) => designRuns.stop(one), atOnce: landsByName }), // (Stop has to be heard while the agent still answers: canvasConversation.leave)

  /** What the infographic this page waits for is at: { step: 'read' | 'facts' | 'plan' | 'draw' }, or null (none is being made here). */
  'canvasConversation.making'(shareId) {
    const making = this.connection?.slateboxMaking
    return this.userId && making?.told && making.step && making.shareId === shareId ? { step: making.step } : null
  },

  // The preview itself, once the page is there to show it (ui/components/shownPreview.js): it is marked as shown as it is sent, and
  // charged where it is (metering/unmade-limit.mjs), so nobody has one that counts as canceled. charged: the words that say
  // so, above Keep. The same answer when asked again.
  async 'canvasConversation.shown'(shareId, id) {
    const p = this.connection?.slateboxCanvasPreview
    if (!this.userId || typeof shareId !== 'string' || typeof id !== 'string' || !p?.answer || p.id !== id || p.uid !== this.userId || p.left || p.boardId !== (await resolve(shareId, this.userId))._id) throw changed()
    // (it waits now, and does not land by itself any more)
    p.lands = false
    const late = async () => {
      await previews.discard(this.connection, p, { sending: true })
      throw new Meteor.Error('stale', 'This preview waited too long to be looked at, so it is gone. Nothing was charged for it. Ask again.')
    }
    return previews.send(p, async () => {
      // charged once in its life: not again on a page loaded again, or in a second tab, which bring it back as seen (exec/held.mjs)
      // (nor when it is on the slate by now, and only the answer of that was lost)
      if (!p.seen && !p.kept) {
        if (p.until < Date.now()) await late()
        const charged = await deps.infographics?.plans?.shownAll?.(p.planIds)
        // (one of them was given up on another page: the others are not sent either, so they go back too)
        if (charged === null) await late()
        Object.assign(p, { seen: true, charged: charged || '' })
      }
      // (Compare looks says what placing another look of it costs, before one is placed)
      const placing = p.answer.picker && await deps.infographics?.plans?.placing?.(p.answer.picker.planId)
      return held.sealed(this.connection, KEY, { ...p.answer, ...(placing && { picker: { ...p.answer.picker, placing } }), ...(p.charged && { charged: p.charged }) })
    })
  },

  // Discard, or Cancel while it was prepared: nobody will keep it (giveBack).
  async 'canvasConversation.discard'(shareId, id) {
    if (!this.userId || typeof shareId !== 'string' || typeof id !== 'string') return false
    const p = this.connection && held.find(this.connection, KEY, id)
    if (!p || p.uid !== this.userId || p.kept || p.keeping) return false
    // no Keep of it any more
    return previews.discard(this.connection, p)
  },

  // Another of a drawing's candidates, in place of the one previewed: no agent is asked again.
  'canvasConversation.pickDrawing': held.sealing(KEY, async function pickDrawing(shareId, id, candidateId) {
    const board = await resolve(shareId, this.userId)
    const p = held.find(this.connection, KEY, id)
    if (!p) throw gone()
    if (typeof id !== 'string' || typeof candidateId !== 'string' || !p?.drawn || p.id !== id || p.uid !== this.userId || p.boardId !== board._id || p.kept || p.until < Date.now() || digest(board) !== p.base) throw changed()
    try {
      const { writes, execId, ...shown } = await conversation.previewDrawing({ principal: sessionPrincipal(this.userId, this.connection.id), shareId, board, message: p.message, id, drawn: p.drawn, candidateId })
      if (this.connection.slateboxCanvasPreview !== p || p.kept) throw changed()
      Object.assign(p, { writes, execId, picked: candidateId })
      held.hold(this.connection, KEY, p)
      return shown
    } catch (error) {
      throw fail(error)
    }
  }),

  // Another take of the drawing previewed (change null), or the one shown changed in words: one more request, counted
  // like the first. The new drawing joins the others and is the one previewed.
  'canvasConversation.redraw': held.sealing(KEY, async function redraw(shareId, id, change = null, _selection = null, _view = null) { // eslint-disable-line no-unused-vars -- _view.ask: Stop (held.mjs)
    this.unblock()
    const board = await resolve(shareId, this.userId)
    const p = held.find(this.connection, KEY, id)
    if (!p) throw gone()
    const current = () => p?.drawn && this.connection.slateboxCanvasPreview === p && !p.kept && p.until >= Date.now()
    if (typeof id !== 'string' || !current() || p.id !== id || p.uid !== this.userId || p.boardId !== board._id || digest(board) !== p.base) throw changed()
    if (change !== null && (typeof change !== 'string' || !change.trim() || change.length > 600)) throw new Meteor.Error('invalid-turn', 'Say what to change in up to 600 characters.')
    if (p.drawing) throw new Meteor.Error('busy', 'One drawing at a time. Try again when this one is done.')
    const was = { ...p }, shown = await redrawn(this, { board, shareId, p, change })
    asShown.set(p, was)
    return shown
  }, { asShown: (p) => asShown.get(p) }),

  // The preview a page shows, handed back by it, sealed as it got it (server/exec/held.mjs): its connection was lost, or it was
  // loaded again. → 'here' (it can be kept), 'stale' (the slate moved on), 'kept' (it is on the slate already), or false.
  async 'canvasConversation.bring'(shareId, seal) {
    const board = await resolve(shareId, this.userId)
    if (!held.bring(this.connection, KEY, seal, { uid: this.userId, boardId: board._id })) return false
    const p = this.connection[KEY]
    return board.lastNativeCanvasProposal?.id === p.id ? 'kept' : digest(board) === p.base ? 'here' : 'stale'
  },

  // Stop, and Discard: what they asked for on this slate, there or as a board (nativeCanvas), does not come by itself when their page
  // is closed (arrivals). What is on the slate already stays: that has its own Undo.
  'canvasConversation.leave'(shareId) {
    if (!this.userId || typeof shareId !== 'string' || shareId.length > 200) throw new Meteor.Error('unavailable')
    arrivals.leave({ userId: this.userId, shareId })
    return true
  },

  // One step back from the last change to the preview (revised, above): no request is spent.
  async 'canvasConversation.unrevise'(shareId, id) {
    const board = await resolve(shareId, this.userId)
    const p = held.find(this.connection, KEY, id)
    if (!p) throw gone()
    if (!p.before || p.drawing || !canRevise(p, { id, uid: this.userId, boardId: board._id, base: digest(board) })) throw changed()
    await previews.hold(this.connection, { ...p.before, drawing: false })
    return true
  },

  // A design being made in steps: how far it is, and the best version so far when `seen` (the last one the page drew) is
  // behind it. Asked for about once a second; a run nobody asks after stops.
  async 'canvasConversation.designProgress'(shareId, id, seen = 0) {
    if (!this.userId || typeof id !== 'string' || !/^[A-Za-z0-9]{17}$/.test(id) || !Number.isInteger(seen) || seen < 0) throw new Meteor.Error('unavailable')
    this.unblock()
    await resolve(shareId, this.userId)
    const run = await designRuns.read({ id, userId: this.userId, seen })
    if (!run) throw new Meteor.Error('unavailable', 'That design is no longer being made. Ask for it again.')
    return run
  },
  // Stop: no more is sent, and the best version so far stays to keep or discard.
  async 'canvasConversation.designStop'(id) {
    if (!this.userId || typeof id !== 'string' || !/^[A-Za-z0-9]{17}$/.test(id)) throw new Meteor.Error('unavailable')
    return designRuns.stop({ id, userId: this.userId })
  },

  // One of the designs side by side: 'finish' (it is being finished, and followed as before) or 'made' (theirs as drawn).
  async 'canvasConversation.designPick'(shareId, id, n) {
    if (!this.userId || typeof id !== 'string' || !/^[A-Za-z0-9]{17}$/.test(id) || !Number.isInteger(n) || n < 1 || n > 9) throw new Meteor.Error('unavailable')
    await resolve(shareId, this.userId)
    const answer = await designRuns.pick({ id, userId: this.userId, n })
    if (!answer) throw new Meteor.Error('unavailable', 'Those designs are no longer here. Ask for them again.')
    return answer
  },
  // "Put our logo on it": the logo in their team's brand kit, or null (they choose a file). A guest has none and a class slate gets none.
  // how: { teamId, plate }: the team the page shows (common/page-team.js), whose logo it is or none; on a plate, where the page has the logo's own color.
  async 'canvasConversation.teamLogo'(shareId, how = {}) {
    if (!this.userId) return null
    this.unblock()
    const teamId = requireNamedTeam((await Meteor.users.findOneAsync(this.userId, { fields: { orgId: 1 } }))?.orgId, shownTeam(how), { here: true })
    if (!designHere()) return null
    const board = await resolve(shareId, this.userId)
    return teamLogo({ userId: this.userId, slateId: board._id, teamId, plate: how?.plate === true })
  },
  // "Use our brand" on a design: the kit of the slate's own team, for a full member of it (teams/kit-team.mjs); { notOurs: true } on a slate that
  // is not their team's. page: { teamId } it shows.
  async 'canvasConversation.teamKit'(shareId, page = {}) {
    if (!this.userId) return null
    this.unblock()
    const user = await Meteor.users.findOneAsync(this.userId, { fields: VIEWER_FIELDS })
    const shown = requireNamedTeam(user?.orgId, shownTeam(page), { here: true })
    return ourKit(user, await resolve(shareId, this.userId), { userId: this.userId, shown, teamBrand })
  },
  // Three more of what was asked for: a request of its own. like: the number of the one they are to be in the spirit of.
  // Another size of a page made from a template (design/ready): laid out anew from the same words, beside the one that is there. null: this
  // page was not made that way, or its template has no page of that shape, and the browser lays it out by itself. It asks no agent.
  async 'canvasConversation.designSize'(shareId, pageId, size) {
    if (!this.userId || !designHere() || typeof pageId !== 'string' || pageId.length > 80) return null
    if (!size || ![size.width, size.height].every((n) => Number.isFinite(n) && n >= 96 && n <= 6000) || ['said', 'name'].some((key) => size[key] !== undefined && (typeof size[key] !== 'string' || size[key].length > 60))) return null
    this.unblock()
    const board = await resolve(shareId, this.userId)
    const again = (await designPages.layout(board, pageId, null).catch(() => null))?.sized({ width: size.width, height: size.height, said: size.said ?? '' })
    if (!again || again.pageId !== pageId) return null
    const slot = await takePageChangeSlot(Meteor.users, this.userId)
    if (!slot.ok) throw new Meteor.Error('busy', draftWaitWords(slot.retryAfterMs), { retryAfterMs: slot.retryAfterMs })
    const id = Random.id(), message = `The same in ${size.said || 'another size'}`, about = designContext(designOf('design'), message, board, new Date(), [{ message: again.record.words }])
    const run = await startDesign({ id, user: await Meteor.userAsync(), board, shareId, message, design: { ...about, ...sizedAs(again.record, board, pageId, again.page, size.name) }, choose: true })
    return run && begun(id, run)
  },
  // page: { teamId } it shows, whose logo it is when they asked for that: somebody in another team since the first ones gets none.
  async 'canvasConversation.designMore'(shareId, id, like = null, page = null) {
    if (!this.userId || typeof id !== 'string' || !/^[A-Za-z0-9]{17}$/.test(id) || !(like === null || (Number.isInteger(like) && like > 0 && like <= 9))) throw new Meteor.Error('unavailable')
    this.unblock()
    const board = await resolve(shareId, this.userId)
    const was = await designRuns.asked({ id, userId: this.userId })
    if (!was || was.boardId !== board._id) throw new Meteor.Error('unavailable', 'Those designs are no longer here. Ask for them again.')
    const next = Random.id(), idea = like && was.ideas[like]
    // (another: more of the same request; `again` is a finished page being changed, make.mjs)
    const design = { ...was.design, another: true, page: { ...was.design.page, ...placeOn(board) }, ...(idea && !was.ready && { like: idea }), ...(was.ready && { ready: { ...was.ready, used: Object.values(was.ideas) } }) }
    try {
      const run = await startDesign({ id: next, user: await Meteor.userAsync(), board, shareId, message: was.message, design, teamId: shownTeam(page), choose: true,
        slot: async () => {
          const slot = await takeCanvasDraftSlot(Meteor.users, this.userId)
          if (!slot.ok) throw new Meteor.Error('busy', draftWaitWords(slot.retryAfterMs), { retryAfterMs: slot.retryAfterMs })
        } })
      if (!run) throw new Meteor.Error('unavailable', 'Those designs are no longer here. Ask for them again.')
      return { id: next, mode: 'draw', format: 'design', provider: 'ai', run: true, title: run.label, labels: [], links: 0, changes: [], removed: [], warnings: [], calls: [] }
    } catch (error) {
      throw fail(error, { design: was.label })
    }
  },

  // n: the version of a design made in steps that is on their screen.
  async 'canvasConversation.keep'(shareId, id, n = null) {
    const board = await resolve(shareId, this.userId)
    if (typeof id !== 'string' || !/^[A-Za-z0-9]{17}$/.test(id)) throw changed()
    // a design made in steps is on its run's own row, whichever server made it; anything else is this connection's preview
    const design = await designRuns.kept({ id, userId: this.userId, board, shareId, n, fresh: () => resolve(shareId, this.userId) })
    const p = design ?? held.find(this.connection, KEY, id)
    // kept already, and the answer never came (the connection was lost on the way): it is on the slate once, and this says so
    const before = !design && !p?.kept ? keptBefore(board, id, this.userId) : null
    if (before) return before
    if (!p) throw gone()
    if (p.id !== id || p.uid !== this.userId || p.boardId !== board._id) throw changed()
    // Another take or a change is on its way and already paid for: keeping now would leave it nowhere to go.
    if (p.drawing) throw new Meteor.Error('busy', 'The next drawing is still being made. Keep the one you want when it is done.')
    // A second Keep of the same preview replays the saved writes instead of saving again.
    if (!design && !p.kept && digest(board) !== p.base) throw changed()
    return put(this, { shareId, board, id, p, design })
  },

  /**
   * What was just made for an empty slate of theirs, on it: no Keep, one Undo. n: a design's version on their screen.
   * → { landed: what .keep answers }, or { waits } when something is on the slate by now: then it waits for Keep or Discard like any
   * other. waits: what is shown of it on the slate as it is now; {} for a design, whose page is drawn as it was.
   * again: it was said to be there, and the slate holds nothing: the same drawing once more, asked of nobody and charged to nobody.
   * → { landed: null } where that can't be.
   */
  async 'canvasConversation.land'(shareId, id, n = null, again = false) {
    const board = await resolve(shareId, this.userId)
    if (typeof id !== 'string' || !/^[A-Za-z0-9]{17}$/.test(id)) throw changed()
    const before = keptBefore(board, id, this.userId)
    if (before && again === true && !board.nodes?.length) return { landed: await putAgain(this, { shareId, board, id }) }
    if (before) return { landed: before }
    const p = held.find(this.connection, KEY, id) ?? arrivals.find(this.userId, id)
    if (p && (p.uid !== this.userId || p.boardId !== board._id)) throw changed()
    if (p) return landed(this, { shareId, board, id, p })
    const asked = await designRuns.of({ id, userId: this.userId })
    if (!asked || asked.boardId !== board._id) throw gone()
    if (!await landing.may(board, this.userId, { message: asked.message })) return { waits: {} }
    const design = await designRuns.kept({ id, userId: this.userId, board, shareId, n, fresh: () => resolve(shareId, this.userId) })
    if (!design) throw gone()
    try {
      const answer = await put(this, { shareId, board, id, p: design, design, fence: stillEmpty(this.userId, { message: asked.message }) })
      growthStep(this.userId, 'made', 'design')
      return { landed: answer }
    } catch (error) {
      if (error?.details?.notEmpty) return { waits: {} }
      throw error
    }
  },
}))
