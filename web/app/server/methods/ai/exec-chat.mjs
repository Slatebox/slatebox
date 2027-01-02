// The in-app conversation's AI path on exec. The model gets one tool, exec, and writes a short
// program against the typed `slatebox` client; the program runs in the sealed runner as a
// preview limited to this slate. A program that fails, or changes nothing here, goes back to
// the model once with the runner's error. Nothing here calls a provider or runs code itself:
// both are passed in, so the flow is tested with a fake model and the real runner.
import { ownPart } from '../../common/pasted.mjs'
import { leftOutLine } from '../../../imports/api/common/talk-sent.mjs'
import { nativeDrawingContext } from '../../../imports/api/common/native-graph-draft.mjs'
import { selectedNotesContext } from '../../../imports/api/common/chat-selection.mjs'
import { selectedFacts } from '../../../imports/api/common/design/selected-facts.mjs'
import { promptText } from '../../ai-control/prompts/index.mjs'
import { groupPlanErrors, planErrorHints, planErrorsOf } from 'slateboxjs/operations'
import { infographicsHere } from '../../../imports/api/common/infographics/flag.mjs'
import { roomsHere } from '../../../imports/api/common/rooms/flag.mjs'
import { CREDIT_REFUSALS } from '../../../imports/api/common/native-canvas-conversation.mjs'
import { designHere } from '../../../imports/api/common/design/flag.mjs'
import { infographicAsk } from '../../../imports/api/common/start-goals.mjs'
import { asksInfographic, lastInfographicAsk, namesInfographic, saysTopic, withoutTopic } from '../../infographics/no-source.mjs'
import { designLines } from '../../exec/design-draft.mjs'
import { tellOf, withTell } from '../../exec/tell.mjs'
import { DESIGN_LABELS, frameAsked, pageLines } from '../../../imports/api/common/design/request.mjs'
import { withMenuShapes } from '../../actions/shape-words.mjs'
import { billIn, notCharged } from '../../infographics/budget.mjs'
import { PLAN_REFUSALS } from '../../infographics/refusals.mjs'
import { currentAIAction } from '../../metering/context.mjs'
import { ANSWER_LOST, programWords, SERVER_FAILED_WORDS } from '../../../imports/api/common/chat-words.mjs'
import { agentOutWords } from '../../../imports/api/common/agent-out-words.mjs'
import { ownFactsOn, readOwnFacts, withOwnFacts } from '../../own-facts.mjs'

const CHAT_METHODS = ['slates.get', 'slates.applyOperations']
// what the conversation may write besides a plan, where infographics are on (infographics/flag.mjs; the prompt names
// how to call them, so their long declarations stay out of every turn)
export const INFOGRAPHIC_METHODS = Object.freeze(['infographics.create', 'infographics.update'])

// The instructions are a prompt an administrator can edit (exec.chat.system,
// server/ai-control/prompts/exec.mjs); the rules and declarations come from the registry.
export function chatSystemValues(manifest, shareId, { designs = null } = {}) {
  // (where the design studio is on, the fonts by feeling, so "make it look like a wedding" finds one)
  const methods = manifest.methods.filter((method) => CHAT_METHODS.includes(method.name) || (method.name === 'fonts.list' && designHere()))
  const types = ['CanvasPlan'].filter((name) => manifest.types[name]).map((name) => withMenuShapes(manifest.types[name]))
  const declarations = [...methods.map((method) => method.dts), manifest.errorDeclaration, ...types]
  return {
    rules: manifest.rules ?? '',
    shareId: String(shareId),
    hasDeclarations: declarations.length > 0,
    declarations: declarations.join('\n\n'),
    // the infographic line only where infographics are turned on (infographics/flag.mjs)
    infographics: infographicsHere(),
    // the way to a real poll only where people can join by phone (rooms/flag.mjs)
    rooms: roomsHere(),
    ...(ownFactsOn() && { ownFacts: true }),
    // a flyer, a card (design-draft.mjs createDesigns): drawn on a page of its own, with their words and nothing else
    ...(designs && { designs: true, ...(designs.settled ? { design: true } : { pages: pageLines(designs.paper) }) }),
  }
}
export const chatSystemPrompt = (manifest, shareId, options) => promptText('exec.chat.system', chatSystemValues(manifest, shareId, options))

// A person on a narrow screen (a phone) reads a long row of notes one at a time: their drawing is asked to keep to
// the width (a mind map round its center or in two columns, never one long row). The client says so (view.narrow).
export const NARROW_SCREEN = 'narrow (a phone, about 400 points wide): keep the drawing about as wide as it is tall; lay a mind map out round its central idea (or its branches in two columns either side of it), never in one long row'

// "draw a quokka", "draw a raid log": the words alone do not say whether a picture or notes are wanted (drawings.mjs
// drawingRead 'unsure'), so the agent says it with its one tool. It chooses only: Slatebox draws from the person's own words.
export const PICTURE_CHOICE = 'You choose what this request gets. If the thing to draw is something a person would want to look at (an animal, a person, a place, food, an everyday object), call exec with the one line `return await slatebox.drawings.create({ describe: \'picture\' })` and nothing else: Slatebox then draws it as a full-color picture. If it is something a team writes down or works with (a log, a list, a document, a diagram, a plan, a process, a network, a part of software), or you are not sure, make it as notes with applyOperations.'

// waiting: the preview the request is about, not yet on the slate (exec/waiting.mjs)
export function chatPrompts({ board, shareId, message, history = [], selection = null, view = null, picture = false, designs = null, actions = null, files = null, waiting = null, language = '', tools = [] }) {
  // (all that is sent of the talk, talk-sent.mjs: what was said earlier still holds)
  const turns = history.flatMap((turn, i) => [
    { role: 'user', content: String(turn.message) },
    { role: 'assistant', content: String(turn.reply).slice(0, i < history.length - 2 ? 600 : 4000) },
  ])
  // The model sees a bounded view of the drawing (nativeDrawingContext); the program, running on
  // the server, reads the slate itself.
  const asked = JSON.stringify({ shareId, currentDrawing: nativeDrawingContext(board, message),
    // What is selected on the canvas (a workshop's card or lane, a line by its connector id, or
    // plain notes by id and text), as context for the request: “this line” is that connector,
    // “these notes” are those notes.
    ...(selection?.kind === 'notes'
      ? (notes => notes && { selected: notes })(selectedNotesContext(board, selection, selectedFacts))
      : selection && { selected: { kind: selection.kind, label: selection.label.replace(/[<>]/g, ''),
        ...(selection.kind === 'line' && typeof selection.id === 'string' && { connectorId: selection.id.replace(/[<>]/g, '').slice(0, 200) }) } }),
    ...(view?.narrow === true && { screen: NARROW_SCREEN }), ...(picture && { pictureOrNotes: PICTURE_CHOICE }), ...(leftOutLine(history) && { earlierLeftOut: leftOutLine(history) }), ...(designs && (designs.settled ? { design: designLines(designs.settled) } : { newPage: designs.place })), ...(actions && { pageInView: actions.place }), ...(waiting && { waitingPreview: waiting.data }), ...(tools.length > 0 && { connectedTools: `${tools.slice(0, 20).join(', ')}. None of them was read for this request` }), ...(language && { language }), request: message })
  // files attached to this message come after it, as parts of their own: words as data, pictures and PDFs as what they are
  return [...turns, { role: 'user', content: files?.parts.length ? [{ type: 'text', text: asked }, ...files.parts] : asked }]
}

const unchangedUpdate = (write) => write.method === 'infographics.update' && write.body?.outcome === 'unchanged'

// The writes a preview run made to this slate, with their exact inputs, numbered in order: plans, and infographics
// made or changed (G2: an infographics.create the model called used to count as no change, so the model was sent back
// until it drew the infographic as plain notes). Keep lands a previewed infographic from its plan (planId and the look
// previewed), never by planning it again.
export const writesTo = (result, shareId) =>
  (result?.context?.writes || [])
    .filter((write) => (write.method === 'slates.applyOperations' || INFOGRAPHIC_METHODS.includes(write.method)) && write.input?.shareId === shareId && write.mode === 'preview' && !unchangedUpdate(write))
    .map((write, index) => {
      const { mode: _mode, ...input } = write.input
      return { n: index + 1, method: write.method, input: keptInput(write.method, input, write.body), body: write.body }
    })

const KEPT_WITH_PLAN = ['shareId', 'approve', 'frame']
function keptInput(method, input, body) {
  if (method !== 'infographics.create' || input.planId || typeof body?.planId !== 'string' || !body.planId) return input
  const kept = Object.fromEntries(KEPT_WITH_PLAN.filter((key) => input[key] !== undefined).map((key) => [key, input[key]]))
  return { ...kept, planId: body.planId, variant: typeof body.variant?.variantId === 'string' ? body.variant.variantId : 'v1' }
}

// An explicit ask for a new infographic (an infographic, one-pager, poster or fact sheet): the conversation makes it with
// infographics.create itself, never leaving it to the model to choose. The words are shared with the start pane
// (imports/api/common/start-goals.mjs), so a goal chip and free text reach the same flow.
export { infographicAsk }

// G1 run 3 (2026-12-03): the Miro ask was routed to infographics.create, which the meter refused (ai-today), and the
// refusal was handed to the model as a repair: it drew the comparison as plain notes. A refusal the model cannot fix
// (the meter, the feature off, an account, the run's own time) is the person's to hear, in its own words.
// 2026-12-21: a plan that failed used to go back too. The maker has already repaired it once by then (pipeline.mjs), so
// each program that called it again ran the whole maker again: one request made and paid for three refused plans in 100
// seconds. A refused plan now ends the turn, once, with its own message (makerRefusal), and so does a maker whose model
// gave no answer (agent_unavailable) or that failed (any 5xx): asking again would run and charge it all again.
const INFOGRAPHIC_STOPS = new Set([...CREDIT_REFUSALS, 'not_available', 'registration_required', 'needs_person', 'forbidden', 'not_found', 'timeout', 'exec_busy', 'rate_limited'])
export const infographicStop = (error) => Boolean(error) && (INFOGRAPHIC_STOPS.has(error.code) || [402, 403, 429, 501].includes(Number(error.status)))

// The methods that ask the agent for a whole page or a change to one, so running one again costs the person again.
const MAKERS = new Set([...INFOGRAPHIC_METHODS, 'infographics.plan'])
const CALLS_MAKER = /\binfographics\s*\.\s*(?:create|update|plan)\b/, NEW_PAGE = /\binfographics\s*\.\s*(?:create|plan)\b/
// What a maker answers that another program cannot change: infographicStop, or a model that cannot do this. The program's
// own slip (another slate, one that is not there, an address it may not open: gate.mjs, before anything runs) goes back to the model.
const OWN_SLIPS = new Set(['out_of_scope', 'forbidden', 'not_found', 'not_here'])
const makerStop = (call) => !OWN_SLIPS.has(call.code) && (infographicStop(call) || call.code === 'agent_unavailable')
const NO_ANSWER = agentOutWords({ words: false })

/**
 * A 5xx in words for a person: the server's own sentence, or ours for a 500 (its words are for a program) and for a
 * sentence that holds an engine's error. What it says about the bill (nobody was charged) is kept, and so is a sentence
 * about an answer that was lost, which only the slate can settle.
 */
function serverWords(status, message) {
  if (ANSWER_LOST.test(message ?? '')) return message
  if (status === 500 || programWords(message)) return [SERVER_FAILED_WORDS, billIn(message)].filter(Boolean).join(' ')
  return message || NO_ANSWER
}

// The maker's refusal that ends the turn: what the run failed with, or what its program caught and went on from (the
// run's calls; their words are in the run's context), unless the same run made an infographic after all.
// direct: the run was the server's own call of the maker, so any error is the maker's. A refused plan is said as the
// server said it, with what it says about the bill (infographics/budget.mjs nothingMadeWords). → { code, message } | null
function makerRefusal(result, writes, direct) {
  if (writes.some((write) => INFOGRAPHIC_METHODS.includes(write.method))) return null
  const { error } = result ?? {}
  const refused = (code) => Object.hasOwn(PLAN_REFUSALS, code ?? '')
  const ends = (call) => call?.ok === false && (refused(call.code) || (MAKERS.has(call.method) && (call.status >= 500 || makerStop(call))))
  const call = refused(error?.code) || (direct && error?.status >= 500) ? error : [...(result?.calls || [])].reverse().find(ends)
  if (!call) return null
  const kept = [...(result.context?.refusals || [])].reverse().find((refusal) => refusal.method === call.method && refusal.code === call.code)
  const raw = error?.code === call.code ? error.message : kept?.message
  if (refused(call.code)) return { code: call.code, message: [PLAN_REFUSALS[call.code], billIn(raw)].filter(Boolean).join(' ') }
  return { code: call.code, message: serverWords(call.status, raw), ...(call.status >= 500 && { raw }) }
}
// One long call (facts, plan, three looks checked) runs past exec's 30 s wall (G1 run 3: the remote-work run timed out at
// 35 s), so a program that makes one is given its own, whoever asked for it.
export const INFOGRAPHIC_WALL_MS = 150000
export const INFOGRAPHIC_ONLY = 'this is an infographic: make it with slatebox.infographics.create, never draw it as notes'

// The first drawing of an empty slate, when the infographic planned for it cannot be made: the request goes on as a drawing, in the same turn.
const AN_INFOGRAPHIC = /^\s*(?:make|create|draw)\s+(?:an?\s+)?(?:[\w-]+\s+){0,2}?infographic\b\s*(?:[:.,-]\s*)?(?:(?:about|of|for|that|which|on|comparing|showing)\s+)?/i
export const DRAW_INSTEAD = 'their words give no facts for an infographic, so make the next best thing: draw it on the slate as notes with slates.applyOperations, never with infographics.create. ' +
  'A comparison is a table: one column for each thing compared, one row for each point they name, and in every cell what goes there, in words of its own (Apartment A rent: ____), so they can fill it in. ' +
  'Anything else is the drawing that explains it best. Never write a number they did not give. In tell, say in one sentence, in their language, that you drew this to fill in because there were no numbers yet'
const notFor = (result) => result?.status !== 'completed' && Object.hasOwn(PLAN_REFUSALS, result?.error?.code ?? '')

/** infographics.create's input for an ask: the person's words as the brief (and as text when they pasted more), the pages they named, the notes they selected. */
// a link inside a text they pasted is read only when they say so ("make an infographic from this email and the page it links to: ...")
const READ_LINKS = /\b(?:open|read|follow|use|visit|include|check)\b[^.:\n]{0,40}\b(?:links?|urls?|address(?:es)?|web ?pages?|pages?|web ?sites?|sites?)\b|\b(?:links?|pages?|web ?sites?|sites?)\s+(?:in|inside|it links?|linked)\b/i
function linksIn(words) {
  const own = ownPart(words)
  return READ_LINKS.test(own) ? words : own
}
export function infographicCall({ shareId, message, selection = null, files = null, language = '' }) {
  const words = String(message ?? '').trim()
  const first = words.split(/\n\s*\n/)[0].trim(), room = 4000 - (language ? language.length + 2 : 0)
  const urls = [...new Set(linksIn(words).match(/https:\/\/[^\s<>"')\]]+/g) || [])].map((u) => u.replace(/[.,;:!?]+$/, '')).filter((u) => u.length >= 9 && u.length <= 2000).slice(0, 3)
  // the shape they asked for ("as a story", "on an A4 page"), where a frame has it
  const frame = frameAsked(words)
  const noteIds = selection?.kind === 'notes' && Array.isArray(selection.ids) ? selection.ids.filter((id) => typeof id === 'string' && id).slice(0, 200) : []
  return {
    shareId: String(shareId),
    brief: [first.slice(0, room) || words.slice(0, room), language].filter(Boolean).join('\n\n'),
    // (what a file they attached says is text they gave)
    ...((files?.words || first.length < words.length || first.length > room) && { text: [...(first.length < words.length || first.length > room ? [words] : []), ...(files?.words ? [files.words] : [])].join('\n\n').slice(0, 40000) }),
    ...(urls.length && { urls }),
    ...(noteIds.length && { noteIds }),
    ...(frame && { frame }),
  }
}

// A refused plan's problems, as validatePlan listed them: the refusal's details when the gate passed
// them on, else its message split back into sentences. Empty for any other failure.
export function planProblems(error) {
  if (error?.code !== 'invalid_operation_plan') return []
  const listed = Array.isArray(error.details?.errors) ? error.details.errors.filter((line) => typeof line === 'string') : []
  return listed.length ? listed : planErrorsOf(error.message || '')
}

// What the model is told of a failed program: a refused plan grouped (one line per problem, not one per
// operation) with what the contract wants instead; any other failure in the runner's words.
export function failureWhy(error) {
  const problems = planProblems(error)
  if (problems.length) {
    const grouped = groupPlanErrors(problems).map((group) => group.message).join(' ')
    const hints = planErrorHints(problems)
    return `the plan was refused (invalid_operation_plan): ${grouped}${hints.length ? ` To fix it: ${hints.join(' ')}` : ''} Keep the operations that were right`
  }
  // a section the program wrote itself: which one, and what it lacks
  const wrong = error?.code === 'invalid_content' && Array.isArray(error.details?.problems) ? error.details.problems.filter((line) => typeof line === 'string').join(' ').slice(0, 2000) : ''
  return `${error?.code}: ${error?.message}${wrong && ` ${wrong}`}${error?.line ? ` (line ${error.line})` : ''}`
}

// A program that only read (slates.get and nothing else) and wrote nothing: a look before the change,
// not a failure. It is answered with "now make the change" without spending a repair.
const onlyRead = (result) => {
  const calls = Array.isArray(result?.calls) ? result.calls : []
  return calls.length > 0 && calls.every((call) => call?.method === 'slates.get' && call.ok !== false)
}

// Why no change came back, so the person is told something they can act on:
//   slow       no draft in DRAFT_MOST_MS;
//   no_answer  the model answered nothing usable;  no_change  its program changed nothing here;
//   failed     its program failed (message: the server's words, e.g. a note it named is not there;
//              problems: a refused plan's problems, grouped, once the repairs ran out). program: the failure is the
//              program's own (a mistake in its code, its time, its memory), with nothing in it for a person: the message
//              is for the log, and the person reads what happened and what to do (chat-words.mjs). server: a 500, the
//              server's own failure: for the log too, and never called the agent's mistake.
export class ChatUnavailable extends Error {
  constructor(message, reason = 'no_answer', extra = {}) {
    super(message)
    this.reason = reason
    Object.assign(this, extra)
  }
}

// Whether a failed run is the program's own failure. The server's answers to a program's calls carry a status
// (exec/service.mjs guestError); what the runner reports of the program itself (script_error, cpu_timeout, memory ...)
// has none. A call written wrongly (invalid_request: a field's path and what the schema wants of it) is the program's too.
const PROGRAM_CODES = new Set(['invalid_request', 'unknown_method', 'preview_unavailable', 'call_limit', 'output_too_large'])
const programFailure = (error) => !Number.isInteger(error?.status) || PROGRAM_CODES.has(error.code)

/**
 * A model's answer as the plain text the conversation shows: Markdown emphasis and code marks taken out, words kept
 * ("**Two numbers** have no source" -> "Two numbers have no source"). The reply is shown as text, never as HTML, so
 * the marks would print as-is (PROD 2026-12-03). Bullets and line breaks stay.
 */
export function plainReply(text) {
  return String(text ?? '')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/__([^_\n]+?)__/g, '$1')
    .replace(/(^|[\s(])\*([^*\s][^*\n]*?)\*(?=[\s).,;:!?]|$)/gm, '$1$2')
    .replace(/(^|[\s(])_([^_\s][^_\n]*?)_(?=[\s).,;:!?]|$)/gm, '$1$2')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^(\s*)[*+]\s+/gm, '$1- ')
    .trim()
}

// The conversation's own exec with room to say what is being designed (unless that is settled) and which prices on it are
// sums they asked for. The tool other agents are served is not this one.
/** How long a request waits for its draft, repairs and all. Past it the best try so far is shown, or the person is told. */
export const DRAFT_MOST_MS = 180_000

const HELD_THING = { type: 'object', additionalProperties: false, required: ['thing', 'said'], properties: { thing: { type: 'string', maxLength: 200, description: 'the thing itself: the number, the address, the name' }, said: { type: 'string', maxLength: 600, description: 'their words that say so, letter for letter' } } }
const withDesign = (tool, names) => ({ ...tool, parameters: { ...tool.parameters, properties: { ...tool.parameters?.properties,
  workedOut: { type: 'array', maxItems: 40, items: { type: 'string', maxLength: 40 }, description: 'Only for a design: each price on it that you worked out because the person asked you to (a total, half price, a raise), as it is drawn, such as "$48". Never a price they gave, and never one they did not ask for.' },
  keepOff: { type: 'array', maxItems: 12, items: HELD_THING, description: 'Only for a design: each thing they ask to keep off the page, in any message and in any words. "Don\'t print my number or my email" is two things. It then stands nowhere on it, and everything else they told does.' },
  mayPrint: { type: 'array', maxItems: 12, items: HELD_THING, description: 'Only for a design: each thing they kept off before and let on again later, in so many words. A new page lets nothing on.' },
  another: { type: 'array', maxItems: 6, items: { type: 'object', additionalProperties: false, required: ['called', 'words'], properties: { called: { type: 'string', maxLength: 80, description: 'what it is called, in their language' }, words: { type: 'string', maxLength: 1000, description: 'every word of their request that belongs to it, letter for letter' } } }, description: 'Only for a design: each thing that is none of its pages and that they ask for in the same breath, such as a shift plan, a checklist or a list of costs. It is drawn beside the page, and nothing of it on the page.' },
  ...(names && { design: { type: 'array', maxItems: 4, items: { type: 'string', enum: [...DESIGN_LABELS] }, description: 'Only when this call makes a new design: what it is. Leave it out when it does not.' } }) } } })

// A refusal that ends an infographic ask, in its own words; the run's time limit in ours (the runner's are about a script).
export const INFOGRAPHIC_TOOK_TOO_LONG = 'The infographic took too long to make, so nothing was added. Try again, or ask for fewer sections.'
// (a run that ran out of time has no answer from the maker to say who would have paid: the request it ran in says it)
export const CHANGE_TOOK_TOO_LONG = 'The change to the infographic took too long, so nothing was changed. Try again, or ask for a smaller change.'
const tookTooLong = (method = null) => {
  const running = currentAIAction()
  const bill = running ? notCharged({ route: running.route, inside: true }) : ''
  return [method === 'infographics.update' ? CHANGE_TOOK_TOO_LONG : INFOGRAPHIC_TOOK_TOO_LONG, bill].filter(Boolean).join(' ')
}
const stopped = (error) => new ChatUnavailable(error?.code === 'timeout' ? tookTooLong() : error?.message || 'The infographic could not be made just now.', 'failed',
  { said: Boolean(error?.message), code: error?.code ?? null })

// A program that ended with an infographic still being made: asking the model again would make another beside it.
function endWhileMaking(result) {
  const making = result?.calls?.find((call) => call.pending && MAKERS.has(call.method))
  if (making) throw new ChatUnavailable(tookTooLong(making.method), 'failed', { said: true, code: 'timeout' })
}

// An infographic of what only the person knows (pipeline.mjs needs_facts): it ends the turn as the agent's own question, in its words, and is
// never the conversation model's to answer for them. → own-facts.mjs own, or null
function factsAskedFor(result, writes, { asked, wrote }) {
  if (writes.some((write) => INFOGRAPHIC_METHODS.includes(write.method)) || (!asked && result?.status === 'completed' && writes.length)) return null
  const theirs = ({ method, code }) => code === 'needs_facts' && MAKERS.has(method)
  const call = (result?.calls || []).findLast((one) => one.ok === false && theirs(one)), refusal = (result?.context?.refusals || []).findLast(theirs)
  if (!call && !refusal && result?.error?.code !== 'needs_facts') return null
  return readOwnFacts({ ownFacts: 'missing', ownFactsSay: refusal?.message ?? (result.error?.code === 'needs_facts' ? result.error.message : '') }, wrote).own
}

// An infographic that was refused, or never came, ends the turn with its own words, whoever asked for it. asked: the
// person asked for an infographic; when they did not, a drawing the same run finished is their answer and stands.
function endOnMakerRefusal(result, writes, { asked, direct = false }) {
  if (!asked && result?.status === 'completed' && writes.length) return
  const refused = makerRefusal(result, writes, direct)
  if (!refused) return
  if (refused.raw) console.error('[canvasConversation] infographic failed:', result.execId ?? '', `${refused.code}: ${refused.raw}`.slice(0, 600)) // eslint-disable-line no-console
  throw new ChatUnavailable(refused.message, 'failed', { said: true, code: refused.code })
}

// An answer that lacks the person's own facts may draw nothing: its program is then empty (own-facts.mjs).
export const askTool = (given, how) => {
  const tool = withOwnFacts(given, how)
  const code = tool.parameters?.properties?.code
  if (!tool.parameters?.properties?.ownFacts || !code) return tool
  const { minLength: _least, ...rest } = code
  return { ...tool, parameters: { ...tool.parameters, properties: { ...tool.parameters.properties, code: rest } } }
}

// model({system, prompts, tool}) -> {toolCall: {name, arguments} | null, text?, abort?, rejected?(code, final)}
//   rejected: counts the call on its own record (aiAudit) as an answer that failed a quality check
// run(intent, code) -> the exec output of a preview run limited to shareId
// attempts: programs that may fail or change nothing (the first and its repairs, each sent back with
// what was wrong). looks: programs that only read the slate, answered "now make the change" without
// spending an attempt. Every model call is charged to the one request the caller opened.
// judge(writes, design) -> null, or why a drawing that ran says nothing (its notes placeholders: draft-placeholders.mjs).
//   Such a drawing is sent back once (redrafts) with what to write instead; when the next one says nothing too, there
//   is no preview but the usual failure (reason 'placeholder'), unless repair(writes, design) -> writes the judge passes (the
//   bracketed blanks rewritten in plain words: draft-placeholders.mjs unbracketText), which are previewed instead.
// picture: the agent may answer that this is a picture → { picture: true }, with nothing drawn yet: the caller draws it.
//   A judge that has the answer to give in place of the drawing says { instead: { reply, … }, check }: no more is asked.
//   A judge that checks something else answers { why, check, stands }: check is what the call's record counts it as.
// actions: { place, tool(tool), read(said) } (design-action.mjs) with a page of a design in view, or null. An answer that names one
//   → { action }, with nothing written.
// tools: the names of the tools the person connected, none of which was read.
// Every answer that draws says first whether facts only the person knows are needed (server/own-facts.mjs): judge is given that as
//   its third argument, and it comes back as `own`. One that lacks them and draws nothing → { reply, own }.
// designs: { settled, place, read(labels), handed(design), other(), likely() } (design-draft.mjs createDesigns; other: whether their words ask for
//   another kind of drawing alone, make/pair.mjs askedNow; likely: the design their words
//   may name, for an answer that names none) where a design may be made, or null. The answer
//   names the design it makes (`design` in its exec call), and only that makes it one: judge(writes, design) is given it and
//   it comes back beside the writes. Its latest call stands: one that names none makes none, whatever an earlier one said.
//   settled: the start conversation's agent said so before. Its call lists the prices it worked out too (`workedOut`), which
//   the design carries to the judge.
// A drawing the judge sends back that would still do (`stands`: it lacks a contact or a price) is what they get when the next
// try draws nothing: words, a failure, no answer.
// instead: the request is the first drawing of a slate that is still empty, in the kind the start conversation's agent chose. When the infographic it
//   chose cannot be made (their words give no facts for one), the same request goes on as a drawing: no first request ends on an empty slate.
export async function execChat(options) {
  const first = {}
  try {
    const made = await drafted({ ...options, first })
    return made.reply && first.drawing ? first.drawing : made
  } catch (error) {
    // facts of theirs are missing and nothing came of it: the question is what they read, as if nothing had been tried
    if (!first.drawing && first.question && error instanceof ChatUnavailable && (first.formed || !error.said)) return first.question
    if (!first.drawing) throw error
    console.warn('[execChat] the second try drew nothing, so the first is shown:', error?.message) // eslint-disable-line no-console
    return first.drawing
  }
}
async function drafted({ first, model, manifest, tool, shareId, board, message, history, selection = null, view = null, picture = false, run, attempts = 3, looks = 1, judge = null, redrafts = 1, repair = null, designs = null, actions = null, files = null, waiting = null, language = '', instead = false, tools = [], now = Date.now }) {
  const system = chatSystemPrompt(manifest, shareId, { designs })
  let prompts = chatPrompts({ board, shareId, message, history, selection, view, picture, designs, actions, files, waiting, language, tools })
  let design = designs?.settled ?? null
  // a table, a mind map, a board and nothing to hang up or hand out: what the agent draws is their answer, whatever design it names
  const otherDrawing = Boolean(designs?.other?.())
  const names = Boolean(designs && !design), speaks = withTell(tool), withKind = designs ? withDesign(speaks, names) : speaks, asked = askTool(actions ? actions.tool(withKind) : withKind)
  // (their own messages, the newest first: a fixed sentence comes in the language they wrote in)
  const wrote = [message, ...(history ?? []).map((one) => one?.message).reverse()]
  let own = null
  const echo = () => ({ ...(own && { ownFacts: own.kind }), ...(design && names && { design: design.labels }), ...(design?.workedOut.length && { workedOut: design.workedOut }) })
  // sent back, an answer says again whether it makes a design: what it said before does not carry over
  const again = () => (design && names ? `. Give design again if this is still ${design.labels.join(', ')}, and leave it out if it is not one` : '')
  let last
  let failures = 0
  let looked = 0
  let redrafted = 0
  let insisted = false
  // an explicit ask for an infographic is made with infographics.create first, with no program of a model's; what it could not do (a page
  // the slate refused) goes to the model with the runner's words, as a repair does
  // (a poster may be one of facts or one to hang up: the agent says which)
  // (a change to a preview that waits is never a new one)
  const named = instead && namesInfographic(message)
  const wanted = !waiting && !design && infographicsHere() && (named || asksInfographic(message))
  let other = false
  const plainly = message.replace(/\bposters?\b/gi, '')
  let infographic = wanted && !(designs && !asksInfographic(plainly) && !(instead && namesInfographic(plainly)))
  const intent = 'Make the infographic the person asked for'
  let call = null, slips = 0
  /** The server's own call for their words (with those that asked for it before, when these only go on with it). → what it made, or null */
  const made = async () => {
    const first = wanted || named ? null : lastInfographicAsk(history)
    call = `return await slatebox.infographics.create(${JSON.stringify(infographicCall({ shareId, message: first ? `${first}\n${message}` : message, selection, files, language }))})`
    last = await run(intent, call, { wallMs: INFOGRAPHIC_WALL_MS })
    const writes = writesTo(last, shareId)
    return last.status === 'completed' && writes.length ? { result: last, writes } : null
  }
  /** The same, where nothing is tried after it: what it made, or what the person is told of why it did not. */
  const madeOrSaid = async () => {
    const page = await made()
    if (page) return page
    const lacks = factsAskedFor(last, [], { asked: true, wrote })
    if (lacks) return { reply: lacks.say, own: lacks }
    endOnMakerRefusal(last, [], { asked: true, direct: true })
    if (last.status !== 'completed' && infographicStop(last.error)) throw stopped(last.error)
    return null
  }
  // (a picture or a PDF only the agent can read: it asks for the infographic with what it read there)
  if (infographic && !(files?.parts.length > 1)) {
    const page = await made()
    if (page) return page
    const writes = writesTo(last, shareId)
    // (the first drawing of an empty slate that lacks what only they know is drawn to fill in, as one whose plan failed is: never a question over an empty slate)
    const lacks = factsAskedFor(last, writes, { asked: true, wrote })
    other = instead && (Boolean(lacks) || notFor(last))
    if (lacks && !other) return { reply: lacks.say, own: lacks }
    if (!other) endOnMakerRefusal(last, writes, { asked: true, direct: true })
    if (last.status !== 'completed' && infographicStop(last.error))
      throw stopped(last.error)
    // (asked again in words that ask for a drawing: nothing it reads still says to make an infographic)
    if (other) {
      infographic = false
      prompts = chatPrompts({ board, shareId, message: message.replace(AN_INFOGRAPHIC, 'Draw '), history, selection, view, picture, designs, actions, files, waiting, language, tools })
    }
    prompts = [
      ...prompts,
      { role: 'assistant', content: `exec ${JSON.stringify(other ? { intent } : { intent, code: call })}` },
      { role: 'user', content: promptText('exec.chat.fix', { why: other ? DRAW_INSTEAD : `${last.status !== 'completed' ? failureWhy(last.error) : 'it made no change to this slate'}; ${INFOGRAPHIC_ONLY}`, shareId: String(shareId) }) },
    ]
  }
  // (an infographic has a time of its own)
  const until = wanted ? null : now() + DRAFT_MOST_MS, late = () => until !== null && now() >= until
  while (failures < attempts) {
    if (late()) throw new ChatUnavailable('The draft took too long.', 'slow')
    const turn = await model({ system, prompts, tool: asked, ...(until !== null && { deadline: until }) })
    if ((!turn || turn.abort) && late()) throw new ChatUnavailable('The draft took too long.', 'slow')
    // a chosen model that cannot do this says so (model returns { abort, message })
    if (!turn || turn.abort) throw new ChatUnavailable(turn?.message || turn?.out || 'The model could not prepare a change.', turn?.out ? 'out' : 'no_answer', { said: Boolean(turn?.message) })
    if (!turn.toolCall) {
      if (first.formed) return first.question
      const text = typeof turn.text === 'string' ? turn.text.trim() : ''
      if (text && text.length <= 1200) return { reply: plainReply(text) }
      throw new ChatUnavailable('The model could not prepare a change.', 'no_answer')
    }
    const { args, ...said } = readOwnFacts(turn.toolCall.arguments, wrote, first.question?.reply)
    own = ownFactsOn() ? said.own : null
    // asked for the form alone, what it lacked is still lacking, whatever the second answer says of it (examples are marked as such)
    if (first.formed && own?.kind === 'not_needed') own = first.question.own
    if (own?.kind === 'missing') first.question = { reply: own.say, own }
    else if (!first.formed) first.question = null
    // a change to the page in view, by its name (server/exec/design-action.mjs): the page that asked makes it
    const action = actions?.read(args.designAction)
    if (action) return { action }
    const code = typeof args.code === 'string' ? args.code : ''
    // A design is always a page: what is missing is a marked place on it and a question beside it, never a question in its place. The
    // finished pages hold such places themselves and name them in their answer; any other the agent draws, asked once more if need be.
    if (own?.kind === 'missing' && designs && !infographic) {
      // (words that only sound like one, "a table of the newsletters we sent", make nothing: the agent is asked, and its answer stands)
      const named = design ?? designs.read(otherDrawing ? null : args.design), page = named ?? (otherDrawing ? null : designs.likely?.()) ?? null
      if (named && !designs.settled && designs.handed?.(named)) return { handed: named.labels }
      if (page && !code.trim() && !insisted) {
        insisted = true
        prompts = [...prompts,
          { role: 'assistant', content: `exec ${JSON.stringify({ ...echo(), code: '' })}` },
          { role: 'user', content: promptText('exec.chat.fix', { why: promptText('own.facts.page', { design: page.labels.join(', ') }), shareId: String(shareId) }) }]
        continue
      }
    }
    // So with whatever has a form of its own, an org chart or a dashboard: asked once more for that form with marked blanks. Facts that
    // a tool of theirs holds keep the question and the way to them.
    if (own?.kind === 'missing' && !own.from && !infographic && !code.trim() && !insisted) {
      insisted = first.formed = true
      prompts = [...prompts,
        { role: 'assistant', content: `exec ${JSON.stringify({ ...echo(), code: '' })}` },
        { role: 'user', content: promptText('exec.chat.fix', { why: promptText('own.facts.form'), shareId: String(shareId) }) }]
      continue
    }
    if (own?.kind === 'missing' && !code.trim()) return { reply: own.say, own }
    const intent = typeof args.intent === 'string' && args.intent.trim() ? args.intent.trim().slice(0, 200) : message.slice(0, 200)
    last = code ? await run(intent, code, infographicsHere() && CALLS_MAKER.test(code) ? { wallMs: INFOGRAPHIC_WALL_MS } : undefined) : { status: 'failed', error: { code: 'invalid_request', message: 'exec needs code.' }, calls: [] }
    const writes = writesTo(last, shareId)
    // The program asked for the picture, however it was written: the gate turned the call away and noted it (gate.mjs
    // refuses), so nothing is drawn or paid for yet.
    const draws = picture && Boolean(last.context?.turnedAway?.includes('drawings.create'))
    if (draws && !writes.length) return { picture: true }
    if (designs && !designs.settled) design = writes.some((write) => INFOGRAPHIC_METHODS.includes(write.method)) ? null : designs.read(otherDrawing ? null : args.design)
    // a kind there are finished pages for (server/design/ready): what the agent drew is put aside, and the page is made from one of them.
    // Only once it is decided that no examples are wanted: a finished page has no made-up news to give, and would drop their sentence.
    const plain = own?.kind !== 'examples'
    if (design && plain && !designs.settled && designs.handed?.(design)) return { handed: design.labels }
    if (design) design = { ...design, keepOff: args.keepOff, mayPrint: args.mayPrint, ...(Array.isArray(args.another) && args.another.length && { another: args.another.slice(0, 6) }), workedOut: [args.workedOut ?? []].flat().slice(0, 40).map((price) => String(price).slice(0, 40)) }
    const lacks = other ? null : factsAskedFor(last, writes, { asked: infographic, wrote })
    if (lacks) return { reply: lacks.say, own: lacks }
    if (!other) endOnMakerRefusal(last, writes, { asked: infographic })
    // a change in words that came to nothing is answered: nothing to keep, and asking again could be charged
    const same = last.status === 'completed' && !writes.length && last.context?.writes?.find(unchangedUpdate)
    if (same) throw new ChatUnavailable(same.body.message, 'no_change', { said: true })
    // an infographic ask is answered with an infographic or not at all: notes drawn to look like one are no answer
    const drawnInstead = infographic && writes.length > 0 && !writes.some((write) => write.method === 'infographics.create')
    if (last.status === 'completed' && writes.length && !drawnInstead && !draws) {
      const junk = judge ? await judge(writes, design, own) : null
      const tell = tellOf(args.tell, [message, waiting?.words, JSON.stringify([board?.nodes?.map(({ options }) => options?.text), writes.map(({ input }) => input?.plan?.operations?.map(({ text, texts, changes }) => [text, texts, changes?.text]))])].join('\n'))
      if (!junk) return { result: last, writes, design, ...(tell && { tell }), own }
      if (junk.instead) {
        try { await turn.rejected?.(junk.check, true) } catch { /* the count never fails the turn */ }
        return junk.instead
      }
      endWhileMaking(last)
      const final = redrafted >= redrafts
      // counted on the call's own record as an answer that failed its check (aiAudit invalid_response, placeholderDraft)
      try { await turn.rejected?.(junk.check ?? 'placeholderDraft', final) } catch { /* the count never fails the turn */ }
      if (final) {
        // (what only they know stays a marked blank: nothing to put in plain words)
        const repaired = repair && (design || own?.kind !== 'missing') ? repair(writes, design) : null
        if (repaired && !(await judge(repaired, design, own))) return { result: last, writes: repaired, design, ...(tell && { tell }), own }
        throw new ChatUnavailable('Its drawing held only placeholder notes.', 'placeholder')
      }
      if (junk.stands) first.drawing = { result: last, writes, design, ...(tell && { tell }), own }
      redrafted += 1
      prompts = [
        ...prompts,
        { role: 'assistant', content: `exec ${JSON.stringify({ intent, code: code.slice(0, 8000), ...echo() })}` },
        { role: 'user', content: promptText('exec.chat.fix', { why: `${junk.why ?? junk}${again()}`, shareId: String(shareId) }) },
      ]
      continue
    }
    endWhileMaking(last)
    if (infographic && last.status !== 'completed' && infographicStop(last.error))
      throw stopped(last.error)
    // an infographic is never lost to programs that do not run: after the second the server asks for it itself
    if (!call && last.status !== 'completed' && (infographic || NEW_PAGE.test(code)) && programFailure(last.error) && ++slips === 2) {
      const page = await madeOrSaid()
      if (page) return page
    }
    const look = last.status === 'completed' && looked < looks && onlyRead(last)
    if (look) looked += 1
    else failures += 1
    const why = draws ? 'it asked for a picture and wrote notes too: make one of them, drawings.create alone or applyOperations alone'
      : last.status !== 'completed'
      ? failureWhy(last.error)
      : drawnInstead ? INFOGRAPHIC_ONLY
        : look ? 'it only read the slate and changed nothing; now make the change' : 'it made no change to this slate'
    prompts = [
      ...prompts,
      { role: 'assistant', content: `exec ${JSON.stringify({ intent, code: code.slice(0, 8000), ...echo() })}` },
      { role: 'user', content: promptText('exec.chat.fix', { why: `${why}${again()}`, shareId: String(shareId) }) },
    ]
  }
  // "nothing to change" is never the answer to an infographic asked for on an empty slate, in one message or in two
  if (!call && instead && !design && infographicsHere() && (named || (withoutTopic(history?.at(-1)?.message) && saysTopic(message)))) {
    const page = await madeOrSaid()
    if (page) return page
  }
  if (last?.status === 'completed') throw new ChatUnavailable('It made no change to this slate.', 'no_change')
  const problems = planProblems(last?.error)
  const program = !problems.length && programFailure(last?.error)
  const status = last?.error?.status
  const server = !problems.length && status >= 500
  // a server's own sentence (no model chosen, not available here) is said as it is
  const said = server && serverWords(status, last.error.message) === last.error.message
  if (program || server) console.error(`[canvasConversation] ${server ? 'server' : 'program'} failed:`, last?.execId ?? '', failureWhy(last?.error).slice(0, 600)) // eslint-disable-line no-console
  throw new ChatUnavailable(last?.error?.message || 'The model could not prepare a change.', last?.error?.message ? 'failed' : 'no_answer',
    { code: last?.error?.code ?? null, ...(program && { program }), ...(server && { server }), ...(said && { said }), ...(problems.length && { problems: groupPlanErrors(problems) }) })
}
