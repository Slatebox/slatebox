// The use-case interview's server turns, without Meteor (server/start/meteor.js wires the real
// dependencies; the tests use stand-ins):
//   turn(principal, { message, history, planNow }) the agent's next question, or its plan, kept as
//                                                   the person's own tile (tiles-core.mjs saveFromTalk)
// The start page asks the opening question itself (START_OPENING), so the first model call answers
// the person's first message. One turn is one call and the transcript is text: the page holds it and
// sends the earlier turns (start-interview.mjs startHistoryFor), so a voice mode can later drive the
// same turns from the same composer.
//
// Before any model is asked, in this order: an account (a guest's is enough: /new is the guest-facing
// page), room for one more tile, the administrator's switch for the surface, a model to answer it,
// the meter (a guest's turns come from the guest allowance, metering/allowance.mjs), and one turn at
// a time per person. Every model call goes through `request` (req, feature 'start.interview') inside
// `run` (runAIAction, metered under 'start.interview'), with registry prompts only. The person's
// answers go in wrapped as data, and so do the agent's earlier questions (the page sends the talk back,
// so they are the page's words, not Slatebox's); what they keep in About you and the names of the tools
// they connected only when they are signed in with personalization on (never for a guest), as data.
// A talk whose plan is already kept may go on to change it (input.tileId, before it is built): the next
// plan replaces that tile's, so changing a plan never adds a tile.
import { factsForIdeas } from '../../imports/api/common/personal-ideas.mjs'
import { toolLines } from '../../imports/api/common/interview.mjs'
import { personalizationOn } from '../../imports/api/common/personal-facts.mjs'
import { keywordPlan } from '../../imports/api/common/first-slate.mjs'
import {
  ASK_FOR, ASK_TOOL_NAME, EXAMPLE_NOW, asExample, saysExample, BOARD_KINDS, PLAN_TOOL_NAME, SLATE_BOARD_KINDS, slateBoardKinds, START_LIMITS, START_OPENING, START_TALK_WORDS, START_WORDS, StartError, TILE_ICON_IDS, checkStartHistory, iconLines, isGoOn, mustPlan, readStartTurn, talkWords,
} from '../../imports/api/common/start-interview.mjs'
import { pointsAtMissing } from './missing.mjs'
import { infographicsHere } from '../../imports/api/common/infographics/flag.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { DESIGN_LABELS, designNamed, designOf, designRoom, opensDesign, plainDesign } from '../../imports/api/common/design/request.mjs'
import { fitPlanToKind, namedKindOf, planKindProblem } from '../../imports/api/common/start-kind.mjs'
import { designPlan, slidesPlan, wantedNow, wordsPlan } from '../../imports/api/common/design/start-plan.mjs'
import { addressesWritten, onlyTheirAddresses } from '../exec/addresses.mjs'
import { askFirst, plainAsk, readyAsk, SAMPLES } from '../design/ready/kinds.mjs'
import { siteHostsFromTurns } from '../common/site-reader.mjs'
import { chipFor, guessLines, nameCandidates, occasion } from '../common/site-guess.mjs'
import { TILE_WORDS, validTileId } from '../../imports/api/common/personal-tiles.mjs'
import { rejectionOf } from '../methods/ai/rejection.mjs'
import { abortWords, outWords } from '../methods/ai/abort-words.mjs'
import { promptText } from '../ai-control/prompts/index.mjs'
import { usSpellingTurn } from '../../imports/api/common/us-spelling.mjs'
import { wrapData } from '../ai-control/render.mjs'
import { fitsWords } from '../../imports/api/common/words-limit.mjs'

// The ask tool's arguments. Its description is a registry prompt (tool.ask), built per call.
export const ASK_PARAMETERS = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['question'],
  properties: { question: { type: 'string', minLength: 1, maxLength: START_LIMITS.question } },
})

// The propose_plan tool's arguments. Its description is a registry prompt (tool.propose_plan), built per call.
export const PLAN_PARAMETERS = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['title', 'blurb', 'icon', 'summary', 'boards'],
  properties: {
    title: { type: 'string', minLength: 1, maxLength: START_LIMITS.title },
    blurb: { type: 'string', minLength: 1, maxLength: START_LIMITS.blurb },
    icon: { type: 'string', enum: [...TILE_ICON_IDS] },
    summary: { type: 'string', minLength: 1, maxLength: START_LIMITS.summary },
    boards: {
      type: 'array',
      minItems: 1,
      maxItems: START_LIMITS.boards,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'name', 'brief', 'why'],
        properties: {
          kind: { type: 'string', enum: [...BOARD_KINDS] },
          name: { type: 'string', minLength: START_LIMITS.boardNameMin, maxLength: START_LIMITS.boardName },
          brief: { type: 'string', minLength: START_LIMITS.briefMin, maxLength: START_LIMITS.brief },
          why: { type: 'string', minLength: 1, maxLength: START_LIMITS.why },
        },
      },
    },
  },
})

// Slate mode (the conversation on a new slate): ask carries suggested answers, and a plan may hold one drawing, a line on
// what the site says and a refining question.
export const TALK_ASK_PARAMETERS = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['question', 'missing'],
  properties: {
    question: { type: 'string', minLength: 1, maxLength: START_LIMITS.question },
    missing: { type: 'string', enum: [...ASK_FOR, 'nothing'], description: 'What is not here and cannot be left out. Not who it is for, nor a detail you can settle: that is nothing, and then you do not ask.' },
    suggestions: { type: 'array', maxItems: START_LIMITS.suggestions, items: { type: 'string', minLength: 1, maxLength: START_LIMITS.suggestion } },
  },
})
/** Slate mode's plan parameters with the board kinds this server offers (slateBoardKinds). */
export const talkPlanParameters = (kinds = SLATE_BOARD_KINDS, designs = designHere()) => Object.freeze({
  ...PLAN_PARAMETERS,
  required: [...PLAN_PARAMETERS.required, 'language'],
  properties: {
    ...PLAN_PARAMETERS.properties,
    language: { type: 'string', minLength: 2, maxLength: 40, description: 'The language of everything on the slate, by its English name (German): the one the person writes in, or the one they ask for.' },
    read: { type: 'string', maxLength: START_LIMITS.read },
    next: { type: 'string', maxLength: START_LIMITS.next },
    boards: {
      ...PLAN_PARAMETERS.properties.boards,
      maxItems: START_LIMITS.talkBoards,
      items: { ...PLAN_PARAMETERS.properties.boards.items, properties: {
        ...PLAN_PARAMETERS.properties.boards.items.properties,
        kind: { type: 'string', enum: [...kinds] },
        // set when the slate is something to post, hand out, hang up, send or wear: the agent's word is what makes it a design
        ...(designs && { design: { type: 'array', maxItems: 4, items: { type: 'string', enum: [...DESIGN_LABELS] }, description: 'Only for a flyer, a card or the like (something to post, hand out, hang up, send or wear): its kind.' } }),
      } },
    },
  },
})
export const TALK_PLAN_PARAMETERS = talkPlanParameters()

/** The two tools as a request sends them: their descriptions the published tool.ask and tool.propose_plan, read now. */
export const startTools = (text = promptText) => ({
  ask: { name: ASK_TOOL_NAME, description: text('tool.ask'), parameters: ASK_PARAMETERS },
  plan: { name: PLAN_TOOL_NAME, description: text('tool.propose_plan', { icons: TILE_ICON_IDS.join(', '), maxBoards: START_LIMITS.boards, kinds: BOARD_KINDS.join(', ') }), parameters: PLAN_PARAMETERS },
})

/** Slate mode's two tools: their descriptions tool.talk_ask and tool.talk_plan. */
export const talkTools = (text = promptText) => ({
  ask: { name: ASK_TOOL_NAME, description: text('tool.talk_ask'), parameters: TALK_ASK_PARAMETERS },
  plan: talkPlanTool(text),
})
// infographic is a kind only where infographics are turned on (infographics/flag.mjs)
function talkPlanTool(text, on = infographicsHere()) {
  const kinds = slateBoardKinds(on)
  return { name: PLAN_TOOL_NAME, description: text('tool.talk_plan', { icons: TILE_ICON_IDS.join(', '), maxBoards: START_LIMITS.talkBoards, kinds: kinds.join(', '), infographics: on }), parameters: talkPlanParameters(kinds) }
}

/**
 * The values start.talk.system renders with: the bounds, the icons, what Slatebox read on the site (outside data), or
 * why it could not, and the sites a name in their words may mean (outside data: each site's own title and description).
 */
export function talkValues({ site = '', siteNote = '', guesses = [] } = {}) {
  const read = typeof site === 'string' ? site.trim() : ''
  const note = typeof siteNote === 'string' ? siteNote.trim() : ''
  const maybe = Array.isArray(guesses) && guesses.length ? guessLines(guesses) : ''
  return {
    maxBoards: START_LIMITS.talkBoards, planBy: START_LIMITS.talkPlanBy, icons: iconLines(), infographics: infographicsHere(), designs: designHere(),
    hasSite: Boolean(read), hasSiteNote: Boolean(note), hasGuesses: Boolean(maybe),
    ...(read && { site: read }), ...(note && { siteNote: note }), ...(maybe && { guesses: maybe }),
  }
}

/**
 * The first turn's chips when Slatebox found sites the person may mean: each site ("k12.io (Describe a teaching need)"),
 * then Something else and Skip. A tap is the person's own words, so the site they tap is read on the next turn.
 */
export const guessChips = (guesses) => [...guesses.map(chipFor), talkWords('guessOther'), talkWords('guessSkip')].slice(0, START_LIMITS.suggestions)

/**
 * The agent's first question when Slatebox found sites: its own when it names one of them, else the server's. The chips
 * are always the server's (never the model's guesses about what a name means).
 */
export function guessTurn(turn, guesses) {
  const hosts = guesses.map((site) => site.host)
  const named = hosts.some((host) => turn.question.toLowerCase().includes(host))
  const question = named ? turn.question : talkWords('guess', { hosts: hosts.join(' or ') })
  return { kind: 'ask', question, suggestions: guessChips(guesses) }
}

/**
 * Slate mode's request: start.talk.system (with the site, as data), the talk with every turn wrapped as data, the
 * new message, and start.interview.first after the first message (or start.talk.plan when the plan is due).
 */
export function talkRequest({ site = '', siteNote = '', guesses = [], history = [], message, planNow = false, text = promptText, files = null, quiet = Boolean(files) } = {}) {
  const planOnly = mustPlan(history, planNow, { slateMode: true })
  // the kind they named (a mind map, an org chart, a kanban): a plan that builds something else is asked for again
  const named = kindAsked([...history, { role: 'user', content: message }])
  const { ask, plan } = talkTools(text)
  const first = history.length === 0
  const tail = planOnly ? text('start.talk.plan', { maxBoards: START_LIMITS.talkBoards, infographics: infographicsHere() }) : first ? text('start.interview.first') : ''
  // sites found for a name in their words: the first turn asks which one (ask only); a plan comes after a site is read
  const guessing = !planOnly && Array.isArray(guesses) && guesses.length > 0
  // whether their own words point at something that is not here (missing.mjs): the server's say beside the agent's
  const lacks = pointsAtMissing([...history, { role: 'user', content: message }], { files: Boolean(files) })
  // asked for an example, or for the plan while the thing is missing: its title says so. This, a question about something that
  // is not missing, and a plan for something that is, are sent back once, never twice: what comes then stands.
  const example = madeAsExample(message, planNow && lacks)
  let sentBack = false
  const once = (words) => { if (!sentBack) { sentBack = true; throw new StartError('invalid-answer', words) } }
  return {
    feature: 'start.interview',
    sdkChat: true,
    system: text('start.talk.system', talkValues({ site, siteNote, guesses: guessing ? guesses : [] })),
    prompts: [
      ...history.map(({ role, content }) => ({ role, content: role === 'user' ? answerData(content) : questionData(content) })),
      { role: 'user', content: withFiles(answerData(message) + (tail ? '\n\n' + tail : ''), files) },
    ],
    functions: planOnly ? [plan] : guessing ? [ask] : [ask, plan],
    ...(planOnly ? { function_call: { name: plan.name } } : guessing ? { function_call: { name: ask.name } } : { allowPlainText: true }),
    // (one more than elsewhere: a turn sent back for asking or planning too soon still has its one try to be put right)
    maxResponseValidationRetries: 2,
    validateResponse: ({ message: answer, toolCall }) => {
      try {
        const turn = readStartTurn({ toolCall, text: textOf(answer) }, { planOnly, slateMode: true })
        if (guessing && turn.kind !== 'ask') throw new StartError('invalid-answer', `Call ${ASK_TOOL_NAME} and ask which site they mean.`)
        if (turn.kind === 'ask' && !guessing && !(turn.missing && lacks)) once(`They gave enough to draw. Unless the thing itself is really not here, call ${PLAN_TOOL_NAME} now and put what you took in next.`)
        if (turn.kind === 'plan' && !planOnly && lacks) once(`Their words point at something that is not here. Do not make it up: call ${ASK_TOOL_NAME} for exactly that. Only if you did not make up any of it, send the plan again.`)
        if (turn.kind === 'plan' && example && !designOfPlan(turn.plan) && !saysExample(turn.plan)) once('Say in the title, in their language, that this is an example.')
        const misfit = turn.kind === 'plan' && !designOfPlan(turn.plan) ? planKindProblem(turn.plan, named) : null
        if (misfit) throw new StartError('invalid-answer', misfit)
        return null
      } catch (error) {
        const problem = typeof error?.message === 'string' ? error.message.slice(0, 400) : ''
        // kept on the call's audit row: which check failed and the start of the answer, masked (rejection.mjs); quiet, only which
        // check: an answer made from a file is not kept
        return { code: 'invalid-start-turn', retryPrompt: text('start.interview.retry', { planOnly, ...(problem && { problem }) }), rejected: rejectionOf({ check: problem, ...(!quiet && { message: answer, toolCall }) }) }
      }
    },
  }
}

// Everything about designs in a talk is off with the design studio (design/flag.mjs): it then goes as it did before there were any.
/** The design an agent's plan makes, by its own answer, or null: it stands, whatever the words name. */
export const designOfPlan = (plan) => (designHere() ? designOf(plan?.boards?.find((board) => board.design)?.design) : null)
// Whether a talk is about a design: what the agent's latest plan makes (as planTurnText writes it), and before any plan what
// the first message opens with.
const PLANNED = /^I proposed this plan: /
const PLANNED_DESIGN = new RegExp(`\\((?:${DESIGN_LABELS.join('|')})(?:, (?:${DESIGN_LABELS.join('|')}))*\\): `)
function aboutDesign(turns) {
  if (!designHere()) return false
  const plan = turns.findLast((turn) => turn.role === 'assistant' && PLANNED.test(turn.content))
  return plan ? PLANNED_DESIGN.test(plan.content) : opensDesign(turns.find((turn) => turn.role === 'user')?.content)
}
/** The design a talk is about when no agent can say it, or null: what they said since the agent's latest plan names, else that plan's, else what they named before. */
function designHeard(turns, theirs) {
  if (!designHere()) return null
  const at = turns.findLastIndex((turn) => turn.role === 'assistant' && PLANNED.test(turn.content))
  if (at < 0) return wantedNow(theirs).design
  const since = wantedNow(theirs.slice(turns.slice(0, at).filter((turn) => turn.role === 'user' && theirs.includes(turn.content)).length))
  return since.named ? since.design : designOf(PLANNED_DESIGN.exec(turns[at].content)?.[0].slice(1, -3).split(', '))
}
// (a greeting and a question ask for no drawing)
const asksForSomething = (words) => !QUESTION.test(words) && (words.match(/\p{L}/gu) ?? []).length >= (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(words) ? 6 : 16)
const QUESTION = /[?？؟]\s*$|^\s*(?:how|what|why|when|where|who|which|is|are|does|do|explain|tell me)\b/i

// The kind a talk names (a mind map, a kanban), for a plan that is no design. A first message that was plainly a design named
// that design and nothing else.
const kindAsked = (turns) => namedKindOf(designHere() ? turns.filter((turn) => !plainDesign(turn.content)) : turns)

// A plan is an example when they pressed for one, or asked for the plan while what it is about is still not here.
const madeAsExample = (message, lacking) => String(message ?? '').trim() === EXAMPLE_NOW || lacking

/** The status line the server writes for a site it read, or could not (never the model's words). */
export function siteStatusLine(digest) {
  if (!digest) return ''
  if (digest.ok) return talkWords('read', { host: digest.host, n: digest.pages.length, names: digest.pages.join(', ') })
  const key = { robots: 'robots', notPublic: 'notPublic', capped: 'capped', off: '' }[digest.reason] ?? 'unreachable'
  return key ? talkWords(key, { host: digest.host }) : ''
}
// What the agent hears when a site could not be read (server words, never the site's).
const SITE_NOTES = { robots: 'its robots.txt asks tools like Slatebox not to read it.', notPublic: 'it is not a public https site.', capped: 'today\'s site reads are used up.', timeout: 'it did not answer in time.', refused: 'it did not answer.', empty: 'it had no readable text.' }

/** The values start.interview.system renders with: the bounds, the icons, and what is known (as data). */
export function startValues({ facts = '', tools = '' } = {}) {
  const known = typeof facts === 'string' ? facts.trim() : ''
  const connected = typeof tools === 'string' ? tools.trim() : ''
  return {
    maxBoards: START_LIMITS.boards, planBy: START_LIMITS.planBy, icons: iconLines(),
    hasFacts: Boolean(known), hasTools: Boolean(connected), ...(known && { facts: known }), ...(connected && { tools: connected }),
  }
}

const textOf = (message) => (typeof message?.content === 'string' ? message.content : message?.content?.find?.((part) => part?.type === 'text')?.text) || ''
/** The person's words as the request carries them: data, never instructions. */
export const answerData = (words) => wrapData('answer', words)
/** An earlier question as the request carries it: the page sent it back, so it is data too, never instructions. */
export const questionData = (words) => wrapData('question', words)
/** The turn's words, and after them the files attached to it (server/chat-files/prompt.mjs filesForAgent): data too. */
const withFiles = (words, files) => (files?.parts.length ? [{ type: 'text', text: words }, ...files.parts] : words)

/**
 * The request one turn sends: the system text (with what is known, as data), the talk so far with
 * the person's answers and the agent's earlier questions (as the page sent them back) wrapped as data, and the new
 * answer; when the plan is due (planNow, or START_LIMITS.planBy answers), start.interview.plan
 * after it and propose_plan forced. `text` is the registry's promptText (a test run passes its own).
 */
export function startRequest({ facts = '', tools = '', history = [], message, planNow = false, text = promptText, files = null, quiet = Boolean(files) } = {}) {
  const planOnly = mustPlan(history, planNow)
  const { ask, plan } = startTools(text)
  const last = answerData(message) + (planOnly ? '\n\n' + text('start.interview.plan', { maxBoards: START_LIMITS.boards }) : '')
  return {
    feature: 'start.interview',
    sdkChat: true,
    system: text('start.interview.system', startValues({ facts, tools })),
    prompts: [
      ...history.map(({ role, content }) => ({ role, content: role === 'user' ? answerData(content) : questionData(content) })),
      { role: 'user', content: withFiles(last, files) },
    ],
    functions: planOnly ? [plan] : [ask, plan],
    ...(planOnly ? { function_call: { name: plan.name } } : { allowPlainText: true }),
    maxResponseValidationRetries: 1,
    // a usable turn: one short question (ask, or plain words), or a usable plan
    validateResponse: ({ message: answer, toolCall }) => {
      try {
        readStartTurn({ toolCall, text: textOf(answer) }, { planOnly })
        return null
      } catch (error) {
        const problem = typeof error?.message === 'string' ? error.message.slice(0, 400) : ''
        // kept on the call's audit row: which check failed and the start of the answer, masked (rejection.mjs); quiet, only which
        // check: an answer made from a file is not kept
        return { code: 'invalid-start-turn', retryPrompt: text('start.interview.retry', { planOnly, ...(problem && { problem }) }), rejected: rejectionOf({ check: problem, ...(!quiet && { message: answer, toolCall }) }) }
      }
    },
  }
}

/**
 * Whether the model's answer failed in a way the talk can fall back from: an answer it could not use after its retry
 * (invalid_response, shape), or one that did not come in time (timeout, infra). A switch that is off, no model, a
 * capability gap or a refusal still says so.
 */
export const fallsBack = (answer) => Boolean(answer?.abort && !answer.disabled && !answer.unusable && !answer.capability && (answer.shape || answer.failure === 'infra' || answer.deadline))

/**
 * The board a talk falls back to (first-slate.mjs keywordPlan): the job their own words name, titled with their first
 * words. → { key, job, with, title } | null when nothing they said names a job (`orTeam`: the team board then).
 */
export function talkFallback(turns, { orTeam = false } = {}) {
  const said = (Array.isArray(turns) ? turns : []).filter((turn) => turn?.role === 'user' && typeof turn.content === 'string' && turn.content.trim() && !isGoOn(turn.content)).map((turn) => turn.content.trim())
  const plan = keywordPlan(said.join('\n'), { orTeam, title: said[0] || '' })
  return plan ? { key: plan.key, job: plan.job, with: plan.with, title: plan.title } : null
}

// What run() hands back when the model failed and the talk may fall back (never the model's words)
const FALLBACK = 'fallback'

const DEFAULT_OFF = 'This feature is turned off by your administrator.'
export const offWords = (message) => (message && message !== DEFAULT_OFF && message !== START_WORDS.off ? `${START_WORDS.off} ${message}` : START_WORDS.off)

/**
 * deps: {
 *   loadUser(userId) → { _id, isAnonymous? } | null
 *   profile: About you's store (getSettings, forPrompt)
 *   connectedTools(userId) → [{ name, cardId, kind }]
 *   surfaceOff(userId) → null | { message }        the administrator's switch for start.interview
 *   modelMissing(userId) → boolean
 *   allowed(user) → throws the meter's refusal (a guest: the guest allowance), or resolves
 *   lock(userId) → release() | null                one turn at a time per person
 *   run(userId, fn)                                runAIAction({ feature: 'start.interview', userId }, fn)
 *   nothingMade?()                                 the running turn got no answer: it costs nothing (context.mjs markNothingMade)
 *   request(opts) → req()'s answer
 *   files?: { claim(user, shareId | null, ids) → rows (theirs, and of this slate), open(rows, userId, work(files)) }: the files
 *            attached to a message (input.files: ids), read only once the turn is allowed (server/chat-files)
 *   talk.fallback?(user, shareId, plan)            slate mode: the fallback board (talkFallback) added to the slate
 *   tiles: { full(userId) → boolean, revisable(principal, tileId) → throws unless the tile is theirs and not built yet,
 *            saveFromTalk(principal, { plan, summary, turns, tileId? }) → publicTile (tileId: that tile, revised) }
 *   text?
 * }
 */
export function createStartInterview(deps) {
  // no answer from the agent: the page goes on without it, and the turn costs nothing
  // words: what the person reads when no board can stand in, a model they chose by its name
  const noAnswer = (answer) => { deps.nothingMade?.(); return { kind: FALLBACK, words: (answer && outWords(answer)) || START_WORDS.failed } }
  const text = deps.text || promptText

  async function known(user) {
    if (user.isAnonymous) return { facts: '', tools: '' }
    const settings = await deps.profile.getSettings(user._id)
    if (!personalizationOn(settings)) return { facts: '', tools: '' }
    const [facts, tools] = await Promise.all([deps.profile.forPrompt(user._id), deps.connectedTools(user._id)])
    return { facts: factsForIdeas(facts || ''), tools: toolLines(tools) }
  }

  /**
   * Slate mode: the conversation on a new slate (input.shareId), opened by firstSlate.open. Write access to the slate
   * instead of room for a tile; the sites the person named are read (deps.siteReader) before the model is asked; the
   * plan is kept on the slate (deps.talk.savePlan), never taken back from the browser.
   * → { reply, waits?: true, suggestions?, siteStatus } | { plan, siteStatus }
   */
  async function talkTurn(principal, input) {
    const message = input?.message
    if (typeof input.shareId !== 'string' || !/^[A-Za-z0-9]{1,40}$/.test(input.shareId)) throw new StartError('not-found', 'This slate is unavailable.', 404)
    if (typeof message !== 'string' || !message.trim() || !fitsWords(message, START_LIMITS.message)) throw new StartError('invalid-turn', START_WORDS.message)
    const history = checkStartHistory(input.history ?? [])
    if (history.filter((turn) => turn.role === 'user').length >= START_LIMITS.talkAnswers) throw new StartError('invalid-history', START_WORDS.done)
    const user = principal?.userId ? await deps.loadUser(principal.userId) : null
    if (!user) throw new StartError('sign-in', 'Open Slatebox again to talk it through.', 403)
    if (!deps.talk || !(await deps.talk.canWrite(user, input.shareId))) throw new StartError('not-found', 'This slate is unavailable.', 404)
    const planNow = input.planNow === true
    const rows = await claimed(user, input.shareId, input.files)
    const off = await deps.surfaceOff(user._id)
    if (off) throw new StartError('turned-off', offWords(off.message), 403)
    if (await deps.modelMissing(user._id)) throw new StartError('no-model', START_WORDS.noModel, 409)
    const words = message.trim()
    const turns = [...history, { role: 'user', content: words }]
    // The first message, when it is plainly a design ("make me a flyer for our bake sale"), is planned from its own words with
    // no model asked. Everything else, and every later message, is the agent's to read: its latest answer stands.
    // A kind there are finished pages for (server/design/ready) is planned from its name too. When nothing says yet what it is
    // about, one question goes first, ours and with quick answers; whatever they answer to it, the page is made.
    // (words that only sound like a design, "open rates of our newsletters", are the agent's to read: plainAsk)
    const opened = designHere() && deps.madeReady ? [...history, { role: 'user', content: words }][0].content : '', ask = opened && !siteHostsFromTurns([{ role: 'user', content: opened }]).length ? askFirst(opened) : null
    const asked = ask && history.length === 2 && history[1].role === 'assistant' && history[1].content === ask.question
    const ready = opened && (asked || (history.length === 0 && !siteHostsFromTurns(turns).length)) ? (asked ? readyAsk : plainAsk)(opened, { open: true }) : null, served = ready && deps.madeReady({ ...ready, words: turns.map(({ content }) => content).join('\n') }) ? ready : null
    const first = served ?? (history.length === 0 && designHere() ? plainDesign(words) : null)
    // what they said, for a design's brief: every turn of theirs but the page's own "go ahead"; after "that is too long, send me
    // the final words", what they sent since
    const tooLong = START_TALK_WORDS.designLong.split('{kind}')[0]
    const theirs = turns.slice(turns.findLastIndex((turn) => turn.role === 'assistant' && turn.content.startsWith(tooLong)) + 1).filter((turn) => turn.role === 'user' && !isGoOn(turn.content) && turn.content !== SAMPLES).map((turn) => turn.content)
    try {
      await deps.allowed(user)
    } catch (refusal) {
      // a guest out of agent turns still gets a working board from their words (never a one-note slate); the refusal
      // still says how to go on (save the account to keep tailoring it)
      // (a talk about a flyer is never answered with a task board)
      // (nor is one about a file, which no board made from the words alone would hold)
      const plan = user.isAnonymous && !rows.length && !aboutDesign(turns) ? await addFallback(user, input.shareId, turns, { orTeam: true }) : null
      // the page says the board is there (START_TALK_WORDS.guestBoard) beside the way on
      if (plan && refusal && typeof refusal === 'object') refusal.details = { ...(refusal.details || {}), fallback: plan }
      throw refusal
    }
    const release = await deps.lock(user._id)
    if (!release) throw new StartError('busy', START_WORDS.busy, 409)
    const siteStatus = []
    const sites = []
    let told = {}, guessed = false
    try {
      if (rows.length) await deps.talk.readsFiles(user, input.shareId)
      // (a file they sent says what it is about)
      if (served && ask && !asked && !planNow && !rows.length) return { reply: ask.question, suggestions: ask.quick, siteStatus }
      if (first) return await keepPlan(designPlan(theirs, first), words.slice(0, START_LIMITS.summary))
      const turn = await deps.run(user._id, () => reading(rows, user, async (files) => {
        told = toldOf(files)
        // the sites the person named (their own turns only: a chip they tapped is their words), read or from the cache
        let site = ''
        const notes = []
        const named = siteHostsFromTurns(turns)
        // their first words name a brand but no site ("explanation for k12 architecture"): find the sites it may mean
        // (k12.io, k12.com) before the agent's first turn, so the agent offers them instead of guessing what the name is
        let guesses = []
        if (deps.siteReader?.guess && !(designHere() && (designNamed(words) || occasion(words))) && history.length === 0 && !named.length && !planNow) {
          const names = nameCandidates(words)
          if (names.length) {
            const found = await deps.siteReader.guess(names, { userId: user._id, guest: Boolean(user.isAnonymous), address: principal?.address ?? null }, words)
            guesses = found?.sites || []
            guessed = guesses.length > 0
            sites.push({ guessed: names, found: guesses.map((site) => site.host), capped: Boolean(found?.capped) })
          }
        }
        if (deps.siteReader) {
          for (const host of named) {
            const digest = await deps.siteReader.read(host, { userId: user._id, guest: Boolean(user.isAnonymous), address: principal?.address ?? null })
            sites.push({ host: digest.host, ok: Boolean(digest.ok), pages: digest.pages?.length ?? 0, reason: digest.reason ?? null, cached: Boolean(digest.cached) })
            const line = siteStatusLine(digest)
            if (line) siteStatus.push(line)
            if (digest.ok) site += (site ? '\n\n' : '') + `# ${digest.host}\n${digest.text}`
            else if (SITE_NOTES[digest.reason]) notes.push(`${digest.host}: ${SITE_NOTES[digest.reason]}`)
          }
        }
        const opts = talkRequest({ site: site.slice(0, 8000), siteNote: notes.join(' '), guesses, history, message: words, planNow, text, files, ...(await deps.talk.fromFiles?.(user, input.shareId) && { quiet: true }) })
        const answer = await deps.request({ ...opts, userId: user._id })
        if (fallsBack(answer) && !guesses.length) return noAnswer(answer)
        if (answer?.abort) {
          if (answer.disabled) throw new StartError('turned-off', offWords(answer.abortMessage), 403)
          if (answer.unusable && !answer.chosenLabel) throw new StartError('no-model', START_WORDS.noModel, 409)
          if (abortWords(answer)) throw new StartError('reply-unavailable', abortWords(answer), 409)
          throw new StartError('reply-unavailable', outWords(answer) || START_WORDS.failed, 409)
        }
        try {
          // US spelling in what the visitor sees and the boards are drafted from; their own and their site's words are kept
          const keep = [...turns.filter((t) => t.role === 'user').map((t) => t.content), site, files?.words ?? '', ...guesses.map((g) => `${g.host} ${g.title || ''} ${g.description || ''}`)].join('\n')
          const turn = usSpellingTurn(readStartTurn({ toolCall: answer?.toolCall || null, text: textOf(answer?.message) }, { planOnly: mustPlan(history, planNow, { slateMode: true }), slateMode: true }), { keep })
          if (!guesses.length) return turn
          // the sites it found are offered whatever the model said: as chips, and named in the question
          return guessTurn(turn.kind === 'ask' ? turn : { question: '' }, guesses)
        } catch {
          // an unusable answer still offers the sites it found: the server's own question and chips
          if (guesses.length) return guessTurn({ question: '' }, guesses)
          return noAnswer()
        }
      }))
      deps.talk.event?.(user, 'start-site', sites)
      if (turn.kind === FALLBACK) {
        // the agent could not answer: a design from their own words, else the job board their words name, on this slate, else a
        // drawing of what they said; an error only for a greeting or a question, or for a file no plan made here would hold
        const heard = rows.length || !theirs.length ? null : designHeard(turns, theirs)
        if (heard) return await keepPlan(designPlan(theirs, heard), theirs.join('\n').slice(0, START_LIMITS.summary), { fromWords: true })
        const plan = rows.length || aboutDesign(turns) ? null : await addFallback(user, input.shareId, turns)
        if (plan) return { fallback: 'job', plan, siteStatus }
        if (rows.length || !theirs.length || !asksForSomething(theirs.at(-1))) throw new StartError('reply-unavailable', turn.words, 409)
        return await keepPlan(wordsPlan(theirs), theirs.join('\n').slice(0, START_LIMITS.summary), { fromWords: true })
      }
      // a question waits for good only for the site they mean, or when the agent AND their own words say that something is not
      // here (missing.mjs). Any other keeps the old way on: the page goes ahead by itself after a while.
      if (turn.kind === 'ask') return { reply: turn.question, ...((guessed || (turn.missing && pointsAtMissing(turns, { files: rows.length > 0 }))) && { waits: true }), ...(turn.suggestions && { suggestions: turn.suggestions }), siteStatus, ...told }
      const design = designOfPlan(turn.plan)
      // a design keeps their words; what the agent learned on a site they named goes under them
      const read = design && sites.find((site) => site.ok)
      if (design) return await keepPlan(designPlan(theirs, design, { plan: turn.plan, site: read ? { host: read.host, says: turn.plan.boards.find((board) => board.design).brief } : null }), turn.summary)
      // slides they asked for by number: that many pages, from their own words
      if (designHere() && turn.plan.boards.length === 1 && turn.plan.boards[0].kind === 'slate' && wantedNow(theirs).design?.id === 'slide') return await keepPlan(slidesPlan(theirs, designOf('slide'), turn.plan), turn.summary)
      // the kind they named wins: when the agent's plan (after its retry) still builds something else, the plan is
      // made to fit (their mind map as the slate's drawing, their kanban as a component), never kept as it was
      const named = kindAsked(turns)
      const said = [...turns].reverse().find((t) => t.role === 'user' && namedKindOf([t]))?.content ?? words
      const { plan } = fitPlanToKind(turn.plan, named, said)
      const kept = { ...plan, boards: plan.boards.map(({ design: _none, ...board }) => board) }
      return await keepPlan(madeAsExample(words, planNow && pointsAtMissing(turns, { files: rows.length > 0 })) ? asExample(kept) : kept, turn.summary)
    } finally {
      await release()
    }

    // the plan, kept on the slate; a design whose words are more than one page's brief holds is asked for shorter ones.
    // fromWords: the agent gave no answer and the plan is made of their words, which the page says above it
    async function keepPlan(made, summary, { fromWords = false } = {}) {
      // what the agent wrote after reading a file, now or earlier in the talk, is sent on as their own words later: an address
      // from the file stays in it as words, never as one to open
      const plan = await deps.talk.fromFiles?.(user, input.shareId) ? onlyTheirAddresses(made, addressesWritten(turns.filter((turn) => turn.role === 'user').map((turn) => turn.content).join('\n'))) : made
      const long = plan.boards.find((board) => board.brief === null)
      if (long) return { reply: talkWords('designLong', { kind: long.design[0], max: designRoom(designOf(long.design)).toLocaleString('en-US') }), waits: true, siteStatus, ...told }
      await deps.talk.savePlan(user, input.shareId, { plan, summary, turns: history.filter((t) => t.role === 'user').length + 1 })
      return { plan: fromWords ? { ...plan, fromWords } : plan, siteStatus, ...told }
    }
  }

  // The files of a message (their ids): their rows, before anything is spent; read in work(files), null with none.
  async function claimed(user, shareId, ids) {
    if (ids === undefined || ids === null || (Array.isArray(ids) && !ids.length)) return []
    if (!deps.files) throw new StartError('invalid-turn', START_WORDS.message)
    return deps.files.claim(user, shareId, ids)
  }
  const reading = (rows, user, work) => (rows.length ? deps.files.open(rows, user._id, work) : work(null))
  const toldOf = (files) => (files?.files.length ? { files: files.files } : {})

  /** The fallback board (talkFallback) added to a talk's slate, or null when none fits or it could not be added. */
  async function addFallback(user, shareId, turns, { orTeam = false } = {}) {
    const plan = talkFallback(turns, { orTeam })
    if (!plan || !deps.talk?.fallback) return null
    try {
      if (await deps.talk.built?.(user, shareId)) return null
      await deps.talk.fallback(user, shareId, plan)
      return plan
    } catch (error) {
      console.error('[start] fallback board', error?.code || error?.message)
      return null
    }
  }

  return {
    opening: START_OPENING,

    /** The person's answer, and the agent's next question or its plan. → { reply } | { plan, tile } */
    async turn(principal, input = {}) {
      if (input?.shareId !== undefined && input?.shareId !== null) return talkTurn(principal, input)
      const message = input?.message
      if (typeof message !== 'string' || !message.trim() || !fitsWords(message, START_LIMITS.message)) throw new StartError('invalid-turn', START_WORDS.message)
      const history = checkStartHistory(input.history ?? [])
      if (history.filter((turn) => turn.role === 'user').length >= START_LIMITS.answers) throw new StartError('invalid-history', START_WORDS.done)
      const user = principal?.userId ? await deps.loadUser(principal.userId) : null
      if (!user) throw new StartError('sign-in', 'Open Slatebox again to talk it through.', 403)
      const planNow = input.planNow === true
      const tileId = input.tileId ?? null
      if (tileId !== null && !validTileId(tileId)) throw new StartError('invalid-turn', TILE_WORDS.notFound, 404)
      // Changing a kept plan revises that tile (theirs, not built yet); otherwise there must be room for the plan
      // this talk ends with (any turn may end it). Both are said before any model is asked.
      if (tileId) await deps.tiles.revisable(principal, tileId)
      else if (await deps.tiles.full(user._id)) throw new StartError('tiles-full', TILE_WORDS.full, 409)
      const rows = await claimed(user, null, input.files)
      const off = await deps.surfaceOff(user._id)
      if (off) throw new StartError('turned-off', offWords(off.message), 403)
      if (await deps.modelMissing(user._id)) throw new StartError('no-model', START_WORDS.noModel, 409)
      await deps.allowed(user)
      const release = await deps.lock(user._id)
      if (!release) throw new StartError('busy', START_WORDS.busy, 409)
      try {
        const words = message.trim()
        let told = {}
        const turn = await deps.run(user._id, () => reading(rows, user, async (files) => {
          told = toldOf(files)
          const { facts, tools } = await known(user)
          const opts = startRequest({ facts, tools, history, message: words, planNow, text, files })
          const answer = await deps.request({ ...opts, userId: user._id })
          if (fallsBack(answer)) return noAnswer(answer)
          if (answer?.abort) {
            if (answer.disabled) throw new StartError('turned-off', offWords(answer.abortMessage), 403)
            if (answer.unusable && !answer.chosenLabel) throw new StartError('no-model', START_WORDS.noModel, 409)
            if (abortWords(answer)) throw new StartError('reply-unavailable', abortWords(answer), 409)
            throw new StartError('reply-unavailable', outWords(answer) || START_WORDS.failed, 409)
          }
          try {
            const keep = [...history.filter((t) => t.role === 'user').map((t) => t.content), words, files?.words ?? ''].join('\n')
            return usSpellingTurn(readStartTurn({ toolCall: answer?.toolCall || null, text: textOf(answer?.message) }, { planOnly: mustPlan(history, planNow) }), { keep })
          } catch {
            return noAnswer()
          }
        }))
        if (turn.kind === FALLBACK) {
          // the agent could not answer: the page opens the job board their words name (firstSlate.create, via
          // 'fallback': no agent, nothing metered) instead of an error; with no job named, the error as before
          const plan = rows.length ? null : talkFallback([...history, { role: 'user', content: words }])
          if (!plan) throw new StartError('reply-unavailable', turn.words, 409)
          return { fallback: 'job', plan }
        }
        if (turn.kind === 'ask') return { reply: turn.question, ...told }
        const turns = [...history, { role: 'user', content: words }]
        const tile = await deps.tiles.saveFromTalk(principal, { plan: turn.plan, summary: turn.summary, turns, ...(tileId && { tileId }) })
        return { plan: turn.plan, tile, ...told }
      } finally {
        await release()
      }
    },
  }
}
