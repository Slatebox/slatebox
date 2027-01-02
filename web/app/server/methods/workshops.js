import { mapObjectSelection } from '../../imports/api/common/map-object-edits.mjs'
import { Meteor } from 'meteor/meteor'
import { validateWorkshop, workshopToSlate } from 'slateboxjs/workshops/model'
import { rulesSetBy, withoutMoveMarks } from '../../imports/api/common/workshop-marks.mjs'
import { boardForAgent, boardFull, laneInstructions, laneTool, prepareLaneReply, withoutDeadKeep } from './lane-chat.mjs'
import { laneObjectSelection } from '../../imports/api/common/lane-conversation.mjs'
import { mapChatHistory, mapChatInstructions, mapChatTool, prepareMapReply } from './map-chat.mjs'
import { resolveCreativeSlate } from './creative-slates'
import { WorkshopRooms } from '../../imports/api/common/workshopRooms'
import CONSTANTS from '../../imports/api/common/constants'
import { Slates } from '../../imports/api/common/models'
import { deletedSlates } from '../deleted-slates/meteor'
import { classCopyMark } from '../classroom/outside-search-meteor.js'
import { markNothingMade, runAIAction, showsAnswer } from '../metering/context.mjs'
import { stoppable } from '../metering/left-asks-meteor.js'
import { workOn } from '../teams/working-on.mjs'
import { aiRefusal, canStartAI } from '../metering/meteor'
import req from './ai/req'
import { withHeldFiles } from './ai/held-file.mjs'
import { abortWords, choseTheirModel, outWords } from './ai/abort-words.mjs'
import { surfaceOffFor } from './ai/ai-settings'
import { prepareConstraintProposal } from '../../imports/api/common/workshop-constraints.mjs'
import { constraintTool, constraintInstructions } from './workshop-constraint-draft.mjs'
import { releasePlanFromDraft, releaseInstructions, releaseDraftTool } from './workshop-release-draft.mjs'
import { conceptMapFromDraft, mapInstructions, mapDraftTool } from './workshop-map-draft.mjs'
import { promptText } from '../ai-control/prompts/index.mjs'
import { wrapData } from '../ai-control/render.mjs'
import { authorTool, laneDraftCheck, parseLaneDraft } from './workshop-lane-draft.mjs'
import { componentDraftCheck, componentTool, parseComponentDraft } from './workshop-component-draft.mjs'
import { gridDraftCheck, gridTool, parseGridDraft } from './workshop-grid-draft.mjs'
import { decided, draftBy, holdsTheirs, ownOfDraft, readOwnFacts, turnOf, withOwnFacts } from '../own-facts.mjs'
import languageOf from '../../imports/api/common/tongue.mjs'
import { withoutColumnsLine } from '../../imports/api/common/named-board.mjs'
import { listedIn } from '../exec/named-list.mjs'
import { slateSaveCore, SlateEvents } from '../slate-save'
import { nameOnBoard } from '../roster/board-names-meteor'
import { readMoveLog, timeInLane, waitedLine } from '../workshop-move-log.mjs'
import { MAIN_BOARD, boardIdPattern, slateAsBoard } from '../../imports/api/common/slate-boards.mjs'
import { GUEST_AGENT_REASON } from '../../imports/api/common/guest-save.mjs'
import { aiRefusalDetails } from '../metering/refusal-pay.mjs'
import { WORDS_SAID, MESSAGE_MAX, fitsWords } from '../../imports/api/common/words-limit.mjs'

// Anyone signed in may draft with AI. Who pays (own key, included amount (Pro credits) or balance) is the
// meter's decision; on a server with no meter the operator's provider is used. A guest drafts only a start
// page tile's boards, from the guest allowance (feature start.build).
const canGenerate = (user, feature = 'workshop') => canStartAI(user, feature)

// A guest asks the agent within today's free agent requests (server/metering/agent-allowance.mjs); past
// them, or where no meter runs, the refusal (code guest) says so and the page offers Save your work.
async function guestRefused(user, feature) {
  if (!user.isAnonymous || await canGenerate(user, feature)) return null
  const refusal = await aiRefusal(user, feature)
  // all the refusal carries goes with it: the pay action, and past a used-up allowance the next step (refusal-pay.mjs)
  return new Meteor.Error('guest', refusal?.code === 'guest' && refusal.message ? refusal.message : GUEST_AGENT_REASON, aiRefusalDetails(refusal))
}

// What a person reads when no draft came back, whatever the reason: their words are kept, and what to do next.
const NO_DRAFT = 'I couldn’t finish that this time. Your words are still here: try again, or say it in one or two shorter lines.'

function workshopChatTurn(input, map) {
  // (input.ask: the name its page can stop it by)
  return workOn({ shareId: input?.shareId }, () => stoppable({ userId: Meteor.userId(), ask: input?.ask }, () => runAIAction({ feature: map ? 'map-chat' : 'lane-chat', allOrNothing: true }, () => chatTurn(input, map))))
}

/**
 * smartComponents.refine (server/library/component-draft.mjs): one turn of a board's own conversation (the lane
 * board's or the map's, as workshops.laneChat / mapChat), asked by the person's agent. Same instructions, tool,
 * checks of the board's rules, one-reply-at-a-time lock and meter ('lane-chat' / 'map-chat') as the person's own
 * turn; the edit rights are the person's (resolveCreativeSlate). It runs outside any Meteor method (a token's call),
 * so it names its person. Server only. → { reply, workshop (the proposed board) | null, override?, action? }
 */
export function chatForAgent({ userId, map, input }) {
  return workOn({ shareId: input?.shareId }, () => runAIAction({ feature: map ? 'map-chat' : 'lane-chat', userId, allOrNothing: true }, async () => {
    const user = userId ? await Meteor.users.findOneAsync({ _id: userId }) : null
    if (!user) throw new Meteor.Error('sign-in', 'Open Slatebox again to ask the agent.')
    return chatTurn(input, map, user)
  }))
}

/**
 * One turn about a board that is only previewed so far (native-conversation.js, words said while it waits for Keep): as a board's own
 * turn, the same instructions, checks, one-reply-at-a-time lock and meter, on the previewed board. files: what is attached to the
 * message, read (server/chat-files/prompt.mjs filesForAgent), data beside it. Server only.
 */
export function chatOnPreview({ shareId, workshop, message, history, files = null, still = async () => {} }) {
  const map = Boolean(workshop.lanes[0]?.station)
  return runAIAction({ feature: map ? 'map-chat' : 'lane-chat', allOrNothing: true }, async () => {
    const answer = await chatTurn({ shareId, revision: 0, message, history }, map, null, workshop, files)
    // the slate moved on meanwhile: the page asks again for it as it is, and that is the ask that counts
    if (answer.workshop) await still().catch((error) => { markNothingMade(); throw error })
    return answer
  })
}

// previewed: the board the turn is about, when it is on no slate yet
// files: what is attached to the message, read, or null
async function chatTurn(input, map, forUser = null, previewed = null, files = null) {
  // the tools, instructions and retry are prompts an administrator can edit (ai-control/prompts/workshop.mjs)
  const tool = withOwnFacts(map ? mapChatTool() : laneTool())
  const prepare = (given, workshop, selection) => turnOf(given, { prepare: args => (map ? prepareMapReply : prepareLaneReply)(args, workshop, selection), before: workshop, wrote: [message, ...history.filter(one => one.role === 'user').map(one => one.content).reverse()],
    known: [message, files?.words ?? '', ...history.map(one => one.content), JSON.stringify(workshop)].join('\n'),
    isListed: listedIn([message, ...history.filter(one => one.role === 'user').map(one => one.content)], files?.own) })
  const { shareId, revision, message } = input || {}
  // Which board of the slate (its first, "main", when the page names none); `revision` is that board's own.
  const boardId = input?.boardId ?? MAIN_BOARD
  if (typeof shareId !== 'string' || !/^[a-zA-Z0-9]{1,40}$/.test(shareId) || typeof boardId !== 'string' || !boardIdPattern.test(boardId) ||
      !Number.isSafeInteger(revision) || revision < 0 || typeof message !== 'string' ||
      !message.trim() || !fitsWords(message, MESSAGE_MAX)) throw new Meteor.Error('invalid-turn', 'Check the message and reopen the board.')
  let history
  try { history = mapChatHistory(input.history ?? []) }
  catch { throw new Meteor.Error('invalid-history', 'Reopen the conversation and try again.') }
  const user = forUser ?? await Meteor.userAsync()
  if (!user) throw new Meteor.Error('sign-in', 'Open Slatebox again to ask the agent.')
  const guest = await guestRefused(user, map ? 'map-chat' : 'lane-chat')
  if (guest) throw guest
  if (!await canGenerate(user)) throw new Meteor.Error('ai-unavailable', 'Ask your administrator to enable workshop generation for this instance.')
  let slateId = null
  const currentBoard = async () => {
    if (previewed) return previewed
    const access = await resolveCreativeSlate(shareId, user._id)
    slateId = access?.slateBase?._id ?? null
    const state = access?.slateBase && slateAsBoard(access.slateBase, boardId)?.creative
    if (!access?.canEdit || state?.model?.kind !== 'workshop' || (!state.model.workshop?.lanes?.length || Boolean(state.model.workshop.lanes[0].station) !== map)) {
      throw new Meteor.Error('unavailable', 'Open an editable board of the requested kind to continue the conversation.')
    }
    if (state.revision !== revision) throw new Meteor.Error('stale', map ? 'The map changed. Ask again on the latest version.' : 'The workshop changed. Ask again on the latest version.')
    return state.model.workshop
  }
  const workshop = await currentBoard()
  // How long cards have waited in each lane (the move log): the retro line the AI can say.
  let waited = null
  // The move log knows the first board's moves only until it records which board each was on (S4b).
  if (!map && slateId && boardId === MAIN_BOARD) {
    try { waited = waitedLine(timeInLane(await readMoveLog(SlateEvents.rawCollection(), slateId)), workshop) }
    catch (error) { console.warn('The move log could not be read.', error.message) }
  }
  let selection
  try { selection = (map ? mapObjectSelection : laneObjectSelection)(workshop, input.selection) }
  catch (error) { throw new Meteor.Error('invalid-selection', error.message) }
  const full = map ? [] : boardFull(workshop)
  // req chooses the model: the part's in Admin → AI control, or a person's own connection
  const now = Date.now()
  const acquired = await Meteor.users.updateAsync({ _id: user._id, $or: [
    { mapChatAvailableAt: { $exists: false } }, { mapChatAvailableAt: { $lte: now } },
  ] }, { $set: { mapChatAvailableAt: now + 180000 } })
  if (!acquired) throw new Meteor.Error('busy', 'Another map reply is being prepared. Try again shortly.')
  try {
    const send = files?.parts.length ? (request) => withHeldFiles(request, req) : req
    const turn = await send({
      // the board conversation's own surface (ai-control/catalogue.mjs: workshop, which follows chat)
      feature: map ? 'map-chat' : 'lane-chat', sdkChat: true, shareId,
      system: map ? mapChatInstructions() : laneInstructions(workshop),
      // what is already full on a lane board (boardFull, growth tick 60), so a proposal never lands where the rules refuse it
      prompts: [...history, { role: 'user', content: withFiles(JSON.stringify({ [map ? 'currentMap' : 'currentWorkshop']: map ? workshop : boardForAgent(workshop), ...(waited && { waited }), ...(full.length && { fullNow: full }), ...(selection && {selection}), message }), files) }],
      functions: [tool], allowPlainText: true, maxResponseValidationRetries: 1,
      validateResponse: ({ message: response, toolCall }) => {
        try {
          if (!toolCall) {
            const reply = typeof response?.content === 'string' ? response.content : response?.content?.find(part => part.type === 'text')?.text
            if (!reply?.trim() || reply.length > 1200) throw new Error()
          } else {
            if (toolCall.name !== tool.name) throw new Error()
            prepare(toolCall.arguments, workshop, selection)
          }
          return null
        } catch (error) {
          // The board's own sentence for a change it turns down (a step that is not on the map, a hard limit): said to
          // the model on the retry, and to the person if the retry fails too.
          const reason = typeof error?.message === 'string' && error.message.length <= 300 ? error.message : ''
          return { code: 'invalid-map-turn', ...(reason && { reason }), retryPrompt: promptText('workshop.chat.retry', { reason }) }
        }
      },
    })
    if (turn.abort) {
      // a model that cannot do this, cannot be used, or a part an administrator turned off says so in its own words
      if (abortWords(turn)) throw new Meteor.Error('reply-unavailable', abortWords(turn))
      // The model called the tool; the change it proposed is one the board does not make. Said in the board's words,
      // which quote the agent's (a card it named): an answer, so the request counts.
      if (turn.rejected?.reason) throw showsAnswer(new Meteor.Error('reply-unavailable', 'That change could not be made: ' + turn.rejected.reason + ' Your board is still saved.'))
      throw new Meteor.Error('reply-unavailable', outWords(turn) || 'The model could not prepare a reply. Your board is still saved.')
    }
    await currentBoard()
    if (turn.toolCall) {
      const made = prepare(turn.toolCall.arguments, workshop, selection)
      // asked for what only they know, and proposed nothing: nothing was made
      if (!made.workshop && readOwnFacts(turn.toolCall.arguments).own.kind === 'missing') markNothingMade({ asks: true })
      return { ...made, revision }
    }
    const reply = typeof turn.message.content === 'string' ? turn.message.content : turn.message.content.find(part => part.type === 'text').text
    // words alone propose nothing, so they never say to keep anything: no Keep is shown (board-reshape.mjs)
    return { reply: map ? reply : withoutDeadKeep(reply), workshop: null, revision }
  } finally {
    await Meteor.users.updateAsync({ _id: user._id, mapChatAvailableAt: now + 180000 }, { $unset: { mapChatAvailableAt: true } })
  }
}

// `forYou` (server only, never from a page): a For you idea built for one person (server/personal/core.mjs through
// draftForYou below): `user`, the account it is for (a call outside a Meteor method has no Meteor.userAsync), and
// `personal`, what reaches the draft as data: { facts (their About you lines), why (the idea's why), tools (the connected
// tools it uses, one '- name' line each) }. Only a component or a printable page, never a revision.
// Or a start page tile's board (server/start/tiles-core.mjs through draftForTile below): `tile` in place of `personal`,
// { summary (what the person said in the talk), name (the board's name in the plan), why (the board's why), facts (their
// About you lines, or none) }, and
// `feature`, the meter key its build runs under (a guest's is start.build: a guest may draft only this).
// files (server only): what is attached to the message the draft is asked for in (server/chat-files/prompt.mjs filesForAgent),
// data beside the brief; asked for through draftFromFiles below.
async function draftWorkshop(brief, format = 'lanes', currentDraft, forYou = null, files = null) {
  // 'component': a smart component described on a builder slate (builder-freeform.mjs), a board of plain lanes held
  // to the quality gate (workshop-component-draft.mjs)
  // 'grid': a printable page described on a builder slate (builder-grid.mjs), a grid sheet held to its own quality gate
  // (workshop-grid-draft.mjs)
  if (!['lanes', 'map', 'release-plan', 'component', 'grid'].includes(format)) throw new Meteor.Error('invalid-format', 'Choose a workshop format.')
  // ("a retro" says enough when a file says the rest)
  if (typeof brief !== 'string' || brief.trim().length < (files?.parts.length ? 1 : 10) || !fitsWords(brief, MESSAGE_MAX)) {
    throw new Meteor.Error('invalid-brief', `Describe the decision in 10 to ${WORDS_SAID} characters.`)
  }
  if (forYou && (!['component', 'grid'].includes(format) || currentDraft !== undefined)) throw new Meteor.Error('invalid-format', 'Choose a workshop format.')
  const user = forYou ? forYou.user : await Meteor.userAsync()
  const guestTile = Boolean(forYou?.tile && forYou.feature === 'start.build')
  if (!user) throw new Meteor.Error('sign-in', 'Open Slatebox again to ask the agent.')
  const guest = guestTile ? null : await guestRefused(user, forYou?.feature || 'workshop')
  if (guest) throw guest
  if (!await canGenerate(user, forYou?.feature || 'workshop')) throw new Meteor.Error('ai-unavailable', 'Ask your administrator to enable workshop generation for this instance.')
  let base
  if (currentDraft !== undefined) {
    try {
      base = validateWorkshop(currentDraft)
      if (format === 'component' || format === 'grid' || !(format === 'map' && base.lanes[0].station || format === 'release-plan' && base.kind === format)) throw new Error()
    } catch { throw new Meteor.Error('invalid-workshop', 'Review the current workshop rules before asking for a revision.') }
  }

  // A part an administrator turned off says so in their words before the one-draft-a-minute lock.
  const off = await surfaceOffFor({ feature: 'workshop', userId: user._id })
  if (off) throw new Meteor.Error('draft-unavailable', off.message)

  // A conditional write covers simultaneous requests from multiple tabs or app replicas. A start page tile drafts its
  // boards one after another inside one build, which holds its own one-at-a-time lock (server/start/meteor.js) and is
  // one metered action, so its drafts skip the one-draft-a-minute wait.
  const now = Date.now()
  const acquired = forYou?.tile ? true : await Meteor.users.updateAsync({
    _id: user._id, $or: [
      { workshopDraftAvailableAt: { $exists: false } },
      { workshopDraftAvailableAt: { $lte: now } },
    ],
  }, { $set: { workshopDraftAvailableAt: now + 60000 } })
  if (!acquired) {
    // (how long, so that a conversation can count it down and ask again by itself, as it does for a drawing: canvas-draft-slot.mjs)
    const until = Number((await Meteor.users.findOneAsync({ _id: user._id }, { fields: { workshopDraftAvailableAt: 1 } }))?.workshopDraftAvailableAt) || 0
    throw new Meteor.Error('busy', 'Please wait a minute before requesting another draft.', { retryAfterMs: Math.min(60000, Math.max(1000, until - now)) })
  }

  // the instructions, tools and retries are prompts an administrator can edit (ai-control/prompts/workshop.mjs)
  const special = base ? {
    tool: constraintTool(format), instructions: constraintInstructions(), error: 'invalidConstraintProposal',
    parse: result => prepareConstraintProposal(base, result),
  } : {
    map: () => ({ tool: mapDraftTool(), parse: conceptMapFromDraft, instructions: mapInstructions(), error: 'invalidConceptMapDraft' }),
    'release-plan': () => ({ tool: releaseDraftTool(), parse: releasePlanFromDraft, instructions: releaseInstructions(), error: 'invalidReleasePlanDraft' }),
    component: () => {
      const tool = componentTool()
      return { tool, parse: parseComponentDraft, instructions: personalInstructions(promptText('workshop.draft.component'), forYou), check: toolCall => componentDraftCheck(toolCall, { tool, message: brief }) }
    },
    grid: () => {
      const tool = gridTool()
      return { tool, parse: args => parseGridDraft(args, { message: brief }), instructions: personalInstructions(promptText('workshop.draft.grid'), forYou), check: toolCall => gridDraftCheck(toolCall, { tool, message: brief }) }
    },
  }[format]?.()
  const bare = special?.tool || { ...authorTool, description: promptText('tool.draft_workshop') }
  // whether it needs what only the person knows is said in the same call (own-facts.mjs); a changed rule of a board needs none
  const tool = base ? bare : withOwnFacts(bare)
  const parse = given => (special?.parse || parseLaneDraft)(readOwnFacts(given).args)
  // a board of lanes that lacks them is right with no cards on it, and steps that nobody gave are asked for, whatever stands beside
  const asksOnly = !['lanes', 'component', 'grid'].includes(format)
  const enough = toolCall => {
    if (base || format === 'grid' || toolCall?.name !== tool.name) return false
    const { own } = readOwnFacts(toolCall.arguments)
    if (asksOnly) return own.kind === 'missing'
    try { const made = parse(toolCall.arguments); return ownOfDraft(own, made).kind === 'missing' && made.lanes.length > 0 } catch { return false }
  }
  // (pictures and PDFs are parts of their own, which only the SDK's way carries)
  const send = files?.parts.length ? (request) => withHeldFiles({ ...request, sdkChat: true }, req) : req
  const plan = await send({
    feature: 'workshop',
    // a For you draft names its person: it may run outside any Meteor method (an agent's token), where there is no caller
    ...(forYou && { userId: user._id }),
    // a For you brief is the agent's words from the person's facts and tools: it goes in as data (workshop.draft.personal says so)
    // (an agent's smartComponents.draft is the person's own request, sent as the board builder sends it)
    prompts: [{ role: 'user', content: withFiles(base ? JSON.stringify({ currentWorkshop: base, requestedChange: brief.trim() }) : forYou && !forYou.agent ? wrapData('brief', brief.trim()) : brief.trim(), files) }],
    system: special?.instructions || promptText('workshop.draft.system'),
    functions: [tool], function_call: { name: tool.name },
    // A lane board or a component drafted with a model that now and then writes its call as text in its own markup
    // is read as that call (text-tool-call.mjs); the board's own check still runs on it. Only these opt in.
    ...((!special || special.check) && { textToolCalls: true }),
    maxResponseValidationRetries: 1,
    validateResponse({ toolCall: made }) {
      if (enough(made)) return null
      const toolCall = made && { ...made, arguments: readOwnFacts(made.arguments).args }
      // a lane board or a component: its slips repaired, and a retry that names what was wrong (workshop-lane-draft.mjs,
      // workshop-component-draft.mjs: a component is also held to the quality gate)
      if (!special || special.check) {
        const check = special ? special.check(toolCall) : laneDraftCheck(toolCall, { tool, parse })
        // (a page's retry restates its instructions first, then the problem: the problem is what is logged)
        if (check) console.warn('[workshops.draft] lane draft refused:', check.retryPrompt.split('Repair the previous draft. ').pop().split(' Return a complete')[0].slice(0, 400))
        return check
      }
      try {
        if (toolCall?.name !== tool.name) throw new Error('Call the requested tool.')
        parse(toolCall.arguments)
        return null
      } catch (error) {
        return {
          code: special.error,
          retryPrompt: promptText('workshop.draft.repair', { instructions: special.instructions, problem: String(error.message) }),
        }
      }
    },
  })
  // a chosen model that cannot do this says so; a chosen model that failed is named, never replaced
  // (abort-words.mjs: only a model they chose is named to them; its capability, else that it gave no draft)
  if (plan.abort) throw new Meteor.Error('draft-unavailable', abortWords(plan) || outWords(plan, { words: !forYou || Boolean(forYou.agent) }) || (choseTheirModel(plan)
    ? `${plan.chosenLabel} could not return a usable draft. Check the model service and its tool-calling support, or choose another model in your AI settings.`
    : NO_DRAFT))
  const lanesOnly = !base && !asksOnly && format !== 'grid'
  const made = lanesOnly ? parse(plan.toolCall.arguments) : null
  const own = ownOfDraft(readOwnFacts(plan.toolCall.arguments, withoutColumnsLine(brief)).own, made, withoutColumnsLine(brief))
  decided(own)
  // steps nobody gave are asked for, never drawn (native-conversation.js): nothing was made
  if (!base && own.kind === 'missing' && asksOnly) { markNothingMade(); return null }
  if (!made) return parse(plan.toolCall.arguments)
  // (a start page board and an idea bring what the person said beside the brief)
  const { tile, personal } = forYou ?? {}
  const wrote = withoutColumnsLine(brief), isListed = listedIn([wrote], files?.own), said = [wrote, files?.own, tile?.summary, tile?.facts, personal?.facts].filter((one) => typeof one === 'string').join('\n')
  const board = draftBy(own, made, isListed, said)
  // their own among its cards: what stands beside the board says so, and in which language (tool-boards.mjs)
  if (holdsTheirs(own, board, isListed, said)) decided({ ...own, some: languageOf(wrote) ?? languageOf(own.say) ?? 'en' })
  return board
}

// A For you draft's instructions: the component's or page's own, then what is known about the person and why the
// idea fits them, as data (workshop.draft.personal). A tile's board: what the person said in the talk and why the board
// fits, as data (workshop.draft.tile). Any other draft: its instructions as they are.
function personalInstructions(instructions, forYou) {
  const tile = forYou?.tile
  if (tile) {
    const facts = typeof tile.facts === 'string' ? tile.facts.trim() : ''
    const name = typeof tile.name === 'string' ? tile.name.trim() : ''
    return promptText('workshop.draft.tile', { instructions, summary: String(tile.summary || ''), why: String(tile.why || ''), hasName: Boolean(name), ...(name && { name }), hasFacts: Boolean(facts), ...(facts && { facts }) })
  }
  const personal = forYou?.personal
  if (!personal) return instructions
  const facts = typeof personal.facts === 'string' ? personal.facts.trim() : ''
  const tools = typeof personal.tools === 'string' ? personal.tools.trim() : ''
  return promptText('workshop.draft.personal', {
    instructions, why: String(personal.why || ''), hasFacts: Boolean(facts), hasTools: Boolean(tools), ...(facts && { facts }), ...(tools && { tools }),
  })
}

/**
 * For you (server/personal): one idea drafted for the person it was suggested to, through the same drafting as
 * workshops.draft (its switch, its one-draft-a-minute lock, its quality gate and retry), metered under
 * 'personal.build', its own key: the personalization allowance pays for a few a day (metering/allowance.mjs), and past
 * it the meter applies as for any board draft. Ordinary drafts stay on 'workshop'. Server only.
 * → the drafted board (parseComponentDraft or parseGridDraft)
 */
export function draftForYou({ userId, brief, format, personal }) {
  return runAIAction({ feature: 'personal.build', userId, allOrNothing: true }, async () => {
    const user = userId ? await Meteor.users.findOneAsync({ _id: userId }) : null
    return draftWorkshop(brief, format, undefined, { user, personal })
  })
}

/**
 * smartComponents.draft (server/library/component-draft.mjs): a smart component or printable page drafted from the words of
 * the person's agent, through the same drafting as the board builder's workshops.draft (its switch, its
 * one-draft-a-minute lock, its quality gate and retry), metered under 'workshop' like it. It runs outside any Meteor
 * method (a token's call), so it names its person. Server only. → the drafted board
 */
export function draftForAgent({ userId, brief, format }) {
  if (!['component', 'grid'].includes(format)) throw new Meteor.Error('invalid-format', 'Choose a workshop format.')
  return runAIAction({ feature: 'workshop', userId, allOrNothing: true }, async () => {
    const user = userId ? await Meteor.users.findOneAsync({ _id: userId }) : null
    return draftWorkshop(brief, format, undefined, { user, agent: true })
  })
}

/**
 * A board drafted from a message in Ask Slatebox and the files attached to it (methods/native-conversation.js), as
 * workshops.draft drafts one from the message alone: the same person, switch, lock, checks and meter. Server only.
 */
export function draftFromFiles({ brief, format, files }) {
  return runAIAction({ feature: 'workshop', allOrNothing: true }, () => draftWorkshop(brief, format, undefined, null, files))
}
const withFiles = (words, files) => (files?.parts.length ? [{ type: 'text', text: words }, ...files.parts] : words)

/**
 * A start page tile (server/start/tiles-core.mjs): one board of its plan drafted for the person whose talk it came from,
 * through the same drafting as workshops.draft (its switch, its quality gate and retry), with workshop.draft.tile. The
 * build runs every board inside one metered action (personal.build for a signed-in person, start.build for a guest), so
 * this joins it; called on its own it is metered the same way. Server only. → the drafted board
 */
export function draftForTile({ userId, brief, format, tile }) {
  return (async () => {
    const user = userId ? await Meteor.users.findOneAsync({ _id: userId }) : null
    const feature = user?.isAnonymous ? 'start.build' : 'personal.build'
    return runAIAction({ feature, userId, allOrNothing: true }, () => draftWorkshop(brief, format, undefined, { user, tile, feature }))
  })()
}

Meteor.methods({
  // on: { shareId } the slate they would ask on, whose team may pay (left out by a page from before)
  async 'workshops.account'(on = null) {
    const user = await Meteor.userAsync()
    return workOn(on, async () => ({ canGenerate: await canGenerate(user) }))
  },

  'workshops.mapChat'(input) { return workshopChatTurn(input, true) },
  'workshops.laneChat'(input) { return workshopChatTurn(input, false) },

  'workshops.draft'(brief, format = 'lanes', currentDraft) {
    return runAIAction({ feature: 'workshop', allOrNothing: true }, () => draftWorkshop.call(this, brief, format, currentDraft))
  },

  async 'workshops.saveCanvas'(draft, requestId, from) {
    const user = await Meteor.userAsync()
    if (!user) throw new Meteor.Error('sign-in', 'Open a guest account or sign in to save a slate.')
    if (typeof requestId !== 'string' || !/^[a-zA-Z0-9]{17}$/.test(requestId)) {
      throw new Meteor.Error('invalid-save', 'Please try opening the canvas again.')
    }
    const by = await nameOnBoard(user._id, { userId: user._id, orgId: user.orgId })
    let model
    try {
      // A new slate's board carries no move-anyway marks: the server writes those, never a page.
      model = rulesSetBy(validateWorkshop(withoutMoveMarks(draft)), by)
    } catch {
      throw new Meteor.Error('invalid-workshop', 'The workshop must be valid before opening the canvas.')
    }
    // Retried browser calls map to one private editable copy for this account.
    const id = `workshop-${user._id}-${requestId}`
    // a retried call after the slate was deleted for good (server/deleted-slates) never makes it again
    if (await deletedSlates.holds({ id })) throw new Meteor.Error('save-denied', 'This slate was deleted.')
    const snapshot = workshopToSlate(model)
    // the slate whose room it is a copy of; a page from before it said so: unknown (classroom/class-mark.mjs)
    const mark = typeof from === 'string' && from ? await classCopyMark({ shareId: from }).catch((error) => { throw new Meteor.Error('try-again', error.message) }) : { classCopy: 'unsure' }
    const shareId = await Meteor.callAsync(CONSTANTS.methods.slates.generateShareId)
    const now = Date.now()
    const slate = {
      ...snapshot, _id: id, userId: user._id, shareId, created: now, lastSaved: now,
      workshop: model, ...(user.orgId ? { orgId: user.orgId } : {}), ...mark,
      options: {
        ...snapshot.options, id, name: model.title, isPrivate: true, isPublic: false, isUnlisted: false,
      },
    }
    // Through the save core; a retried call names the same id and the slate is made once.
    await slateSaveCore.create({ row: slate, actor: { kind: user.isAnonymous ? 'guest' : 'person', userId: user._id }, source: 'create' })
    const saved = await Slates.findOneAsync({ _id: id, userId: user._id }, { fields: { shareId: 1 } })
    return saved.shareId
  },

  async 'workshops.recent'(format) {
    if (!this.userId) return []
    const selector = { userId: this.userId, 'workshop.version': 1 }
    if (format === 'map' || format === 'lanes') selector['workshop.lanes.0.station'] = { $exists: format === 'map' }
    if (format === 'release-plan') selector['workshop.kind'] = 'release-plan'
    if (format === 'lanes') selector['workshop.kind'] = { $ne: 'release-plan' }
    const rows = await Slates.find(selector, {
      fields: { shareId: 1, 'options.name': 1 }, sort: { created: -1 }, limit: 12,
    }).fetchAsync()
    const rooms = await WorkshopRooms.find({ _id: { $in: rows.map(row => row.shareId) }, ownerId: this.userId }, { fields: { _id: 1 } }).fetchAsync()
    const liveIds = new Set(rooms.map(room => room._id))
    return rows.map(row => ({ ...row, live: liveIds.has(row.shareId) }))
  },

  async 'workshops.restore'(shareId) {
    if (!this.userId || typeof shareId !== 'string' || !/^[a-f0-9]{10}$/.test(shareId)) {
      throw new Meteor.Error('unavailable', 'This workshop is unavailable.')
    }
    const slate = await Slates.findOneAsync({ shareId, userId: this.userId }, { fields: { workshop: 1 } })
    if (!slate?.workshop) throw new Meteor.Error('unavailable', 'This workshop is unavailable.')
    return validateWorkshop(slate.workshop)
  },
})
