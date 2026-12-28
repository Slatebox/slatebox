// The in-app conversation's AI path on exec. The model gets one tool, exec, and writes a short
// program against the typed `slatebox` client; the program runs in the sealed runner as a
// preview limited to this slate. A program that fails, or changes nothing here, goes back to
// the model once with the runner's error. Nothing here calls a provider or runs code itself:
// both are passed in, so the flow is tested with a fake model and the real runner.
import { leftOutLine } from '../../../imports/api/common/talk-sent.mjs'
import { nativeDrawingContext } from '../../../imports/api/common/native-graph-draft.mjs'
import { selectedNotesContext } from '../../../imports/api/common/chat-selection.mjs'
import { selectedFacts } from '../../../imports/api/common/design/selected-facts.mjs'
import { promptText } from '../../ai-control/prompts/index.mjs'
import { groupPlanErrors, planErrorHints, planErrorsOf } from 'slateboxjs/operations'
import { infographicsHere } from '../../../imports/api/common/infographics/flag.mjs'
import { CREDIT_REFUSALS } from '../../../imports/api/common/native-canvas-conversation.mjs'
import { designHere } from '../../../imports/api/common/design/flag.mjs'
import { infographicAsk } from '../../../imports/api/common/start-goals.mjs'
import { designLines } from '../../exec/design-draft.mjs'
import { tellOf, withTell } from '../../exec/tell.mjs'
import { DESIGN_LABELS, frameAsked, pageLines } from '../../../imports/api/common/design/request.mjs'
import { withMenuShapes } from '../../actions/shape-words.mjs'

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
    // a flyer, a card (design-draft.mjs createDesigns): drawn on a page of its own, with their words and nothing else
    ...(designs && { designs: true, ...(designs.settled ? { design: true } : { pages: pageLines() }) }),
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
export function chatPrompts({ board, shareId, message, history = [], selection = null, view = null, picture = false, designs = null, actions = null, files = null, waiting = null }) {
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
    ...(view?.narrow === true && { screen: NARROW_SCREEN }), ...(picture && { pictureOrNotes: PICTURE_CHOICE }), ...(leftOutLine(history) && { earlierLeftOut: leftOutLine(history) }), ...(designs && (designs.settled ? { design: designLines(designs.settled) } : { newPage: designs.place })), ...(actions && { pageInView: actions.place }), ...(waiting && { waitingPreview: waiting.data }), request: message })
  // files attached to this message come after it, as parts of their own: words as data, pictures and PDFs as what they are
  return [...turns, { role: 'user', content: files?.parts.length ? [{ type: 'text', text: asked }, ...files.parts] : asked }]
}

// The writes a preview run made to this slate, with their exact inputs, numbered in order: plans, and infographics
// made or changed (G2: an infographics.create the model called used to count as no change, so the model was sent back
// until it drew the infographic as plain notes). Keep lands a previewed infographic from its plan (planId and the look
// previewed), never by planning it again.
export const writesTo = (result, shareId) =>
  (result?.context?.writes || [])
    .filter((write) => (write.method === 'slates.applyOperations' || INFOGRAPHIC_METHODS.includes(write.method)) && write.input?.shareId === shareId && write.mode === 'preview')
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
// (the meter, the feature off, an account, the run's own time) is the person's to hear, in its own words; a plan that
// failed or numbers that wait for a yes go back to the model, which may only call infographics.create again.
const INFOGRAPHIC_STOPS = new Set([...CREDIT_REFUSALS, 'not_available', 'registration_required', 'needs_person', 'forbidden', 'not_found', 'timeout', 'exec_busy', 'rate_limited'])
export const infographicStop = (error) => Boolean(error) && (INFOGRAPHIC_STOPS.has(error.code) || [402, 403, 429, 501].includes(Number(error.status)))
// The direct call is the server's own one-line program around one long call (facts, plan, three looks checked): it
// runs past exec's 30 s wall (G1 run 3: the remote-work run timed out at 35 s), so it is given its own.
export const INFOGRAPHIC_WALL_MS = 150000
export const INFOGRAPHIC_ONLY = 'this is an infographic: make it with slatebox.infographics.create (a shorter, clearer brief when its plan failed), never draw it as notes'

/** infographics.create's input for an ask: the person's words as the brief (and as text when they pasted more), the pages they named, the notes they selected. */
export function infographicCall({ shareId, message, selection = null, files = null }) {
  const words = String(message ?? '').trim()
  const first = words.split(/\n\s*\n/)[0].trim()
  const urls = [...new Set(words.match(/https:\/\/[^\s<>"')\]]+/g) || [])].map((u) => u.replace(/[.,;:!?]+$/, '')).filter((u) => u.length >= 9 && u.length <= 2000).slice(0, 3)
  // the shape they asked for ("as a story", "on an A4 page"), where a frame has it
  const frame = frameAsked(words)
  const noteIds = selection?.kind === 'notes' && Array.isArray(selection.ids) ? selection.ids.filter((id) => typeof id === 'string' && id).slice(0, 200) : []
  return {
    shareId: String(shareId),
    brief: first.slice(0, 4000) || words.slice(0, 4000),
    // (what a file they attached says is text they gave)
    ...((files?.words || first.length < words.length || first.length > 4000) && { text: [...(first.length < words.length || first.length > 4000 ? [words] : []), ...(files?.words ? [files.words] : [])].join('\n\n').slice(0, 40000) }),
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
  return `${error?.code}: ${error?.message}${error?.line ? ` (line ${error.line})` : ''}`
}

// A program that only read (slates.get and nothing else) and wrote nothing: a look before the change,
// not a failure. It is answered with "now make the change" without spending a repair.
const onlyRead = (result) => {
  const calls = Array.isArray(result?.calls) ? result.calls : []
  return calls.length > 0 && calls.every((call) => call?.method === 'slates.get' && call.ok !== false)
}

// Why no change came back, so the person is told something they can act on:
//   no_answer  the model answered nothing usable;  no_change  its program changed nothing here;
//   failed     its program failed (message: the runner's words, e.g. a note it named is not there;
//              problems: a refused plan's problems, grouped, once the repairs ran out).
export class ChatUnavailable extends Error {
  constructor(message, reason = 'no_answer', extra = {}) {
    super(message)
    this.reason = reason
    Object.assign(this, extra)
  }
}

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
const withDesign = (tool, names) => ({ ...tool, parameters: { ...tool.parameters, properties: { ...tool.parameters?.properties,
  workedOut: { type: 'array', maxItems: 40, items: { type: 'string', maxLength: 40 }, description: 'Only for a design: each price on it that you worked out because the person asked you to (a total, half price, a raise), as it is drawn, such as "$48". Never a price they gave, and never one they did not ask for.' },
  ...(names && { design: { type: 'array', maxItems: 4, items: { type: 'string', enum: [...DESIGN_LABELS] }, description: 'Only when this call makes a new design: what it is. Leave it out when it does not.' } }) } } })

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
//   A judge that checks something else answers { why, check, stands }: check is what the call's record counts it as.
// actions: { place, tool(tool), read(said) } (design-action.mjs) with a page of a design in view, or null. An answer that names one
//   → { action }, with nothing written.
// designs: { settled, place, read(labels) } (design-draft.mjs createDesigns) where a design may be made, or null. The answer
//   names the design it makes (`design` in its exec call), and only that makes it one: judge(writes, design) is given it and
//   it comes back beside the writes. Its latest call stands: one that names none makes none, whatever an earlier one said.
//   settled: the start conversation's agent said so before. Its call lists the prices it worked out too (`workedOut`), which
//   the design carries to the judge.
// A drawing the judge sends back that would still do (`stands`: it lacks a contact or a price) is what they get when the next
// try draws nothing: words, a failure, no answer.
export async function execChat(options) {
  const first = {}
  try {
    const made = await drafted({ ...options, first })
    return made.reply && first.drawing ? first.drawing : made
  } catch (error) {
    if (!first.drawing) throw error
    console.warn('[execChat] the second try drew nothing, so the first is shown:', error?.message) // eslint-disable-line no-console
    return first.drawing
  }
}
async function drafted({ first, model, manifest, tool, shareId, board, message, history, selection = null, view = null, picture = false, run, attempts = 3, looks = 1, judge = null, redrafts = 1, repair = null, designs = null, actions = null, files = null, waiting = null }) {
  const system = chatSystemPrompt(manifest, shareId, { designs })
  let prompts = chatPrompts({ board, shareId, message, history, selection, view, picture, designs, actions, files, waiting })
  let design = designs?.settled ?? null
  const names = Boolean(designs && !design), speaks = withTell(tool), withKind = designs ? withDesign(speaks, names) : speaks, asked = actions ? actions.tool(withKind) : withKind
  const echo = () => ({ ...(design && names && { design: design.labels }), ...(design?.workedOut.length && { workedOut: design.workedOut }) })
  // sent back, an answer says again whether it makes a design: what it said before does not carry over
  const again = () => (design && names ? `. Give design again if this is still ${design.labels.join(', ')}, and leave it out if it is not one` : '')
  let last
  let failures = 0
  let looked = 0
  let redrafted = 0
  // an explicit ask for an infographic is made with infographics.create first; what it could not do (numbers with no
  // source, a plan that failed) goes to the model with the runner's words, as a repair does
  // (a poster may be one of facts or one to hang up: the agent says which)
  // (a change to a preview that waits is never a new one)
  const wanted = !waiting && !design && infographicsHere() && infographicAsk(message)
  const infographic = wanted && !(designs && !infographicAsk(message.replace(/\bposters?\b/gi, '')))
  // (a picture or a PDF only the agent can read: it asks for the infographic with what it read there)
  if (infographic && !(files?.parts.length > 1)) {
    const input = infographicCall({ shareId, message, selection, files })
    const intent = 'Make the infographic the person asked for'
    const code = `return await slatebox.infographics.create(${JSON.stringify(input)})`
    last = await run(intent, code, { wallMs: INFOGRAPHIC_WALL_MS })
    const writes = writesTo(last, shareId)
    if (last.status === 'completed' && writes.length) return { result: last, writes }
    if (last.status !== 'completed' && infographicStop(last.error))
      throw new ChatUnavailable(last.error?.message || 'The infographic could not be made just now.', 'failed', { said: Boolean(last.error?.message), code: last.error?.code ?? null })
    prompts = [
      ...prompts,
      { role: 'assistant', content: `exec ${JSON.stringify({ intent, code })}` },
      { role: 'user', content: promptText('exec.chat.fix', { why: `${last.status !== 'completed' ? failureWhy(last.error) : 'it made no change to this slate'}; ${INFOGRAPHIC_ONLY}`, shareId: String(shareId) }) },
    ]
  }
  while (failures < attempts) {
    const turn = await model({ system, prompts, tool: asked })
    // a chosen model that cannot do this says so (model returns { abort, message })
    if (!turn || turn.abort) throw Object.assign(new ChatUnavailable(turn?.message || 'The model could not prepare a change.'), { said: Boolean(turn?.message) })
    if (!turn.toolCall) {
      const text = typeof turn.text === 'string' ? turn.text.trim() : ''
      if (text && text.length <= 1200) return { reply: plainReply(text) }
      throw new ChatUnavailable('The model could not prepare a change.', 'no_answer')
    }
    const args = turn.toolCall.arguments || {}
    // a change to the page in view, by its name (server/exec/design-action.mjs): the page that asked makes it
    const action = actions?.read(args.designAction)
    if (action) return { action }
    const code = typeof args.code === 'string' ? args.code : ''
    const intent = typeof args.intent === 'string' && args.intent.trim() ? args.intent.trim().slice(0, 200) : message.slice(0, 200)
    last = code ? await run(intent, code, wanted && /infographics\.create/.test(code) ? { wallMs: INFOGRAPHIC_WALL_MS } : undefined) : { status: 'failed', error: { code: 'invalid_request', message: 'exec needs code.' }, calls: [] }
    const writes = writesTo(last, shareId)
    // The program asked for the picture, however it was written: the gate turned the call away and noted it (gate.mjs
    // refuses), so nothing is drawn or paid for yet.
    const draws = picture && Boolean(last.context?.turnedAway?.includes('drawings.create'))
    if (draws && !writes.length) return { picture: true }
    if (designs && !designs.settled) design = writes.some((write) => INFOGRAPHIC_METHODS.includes(write.method)) ? null : designs.read(args.design)
    if (design) design = { ...design, workedOut: [args.workedOut ?? []].flat().slice(0, 40).map((price) => String(price).slice(0, 40)) }
    // an infographic ask is answered with an infographic or not at all: notes drawn to look like one are no answer
    const drawnInstead = infographic && writes.length > 0 && !writes.some((write) => write.method === 'infographics.create')
    if (last.status === 'completed' && writes.length && !drawnInstead && !draws) {
      const junk = judge ? await judge(writes, design) : null
      const tell = tellOf(args.tell, [message, waiting?.words, JSON.stringify([board?.nodes?.map(({ options }) => options?.text), writes.map(({ input }) => input?.plan?.operations?.map(({ text, texts, changes }) => [text, texts, changes?.text]))])].join('\n'))
      if (!junk) return { result: last, writes, design, ...(tell && { tell }) }
      const final = redrafted >= redrafts
      // counted on the call's own record as an answer that failed its check (aiAudit invalid_response, placeholderDraft)
      try { await turn.rejected?.(junk.check ?? 'placeholderDraft', final) } catch { /* the count never fails the turn */ }
      if (final) {
        const repaired = repair ? repair(writes, design) : null
        if (repaired && !(await judge(repaired, design))) return { result: last, writes: repaired, design, ...(tell && { tell }) }
        throw new ChatUnavailable('Its drawing held only placeholder notes.', 'placeholder')
      }
      if (junk.stands) first.drawing = { result: last, writes, design, ...(tell && { tell }) }
      redrafted += 1
      prompts = [
        ...prompts,
        { role: 'assistant', content: `exec ${JSON.stringify({ intent, code: code.slice(0, 8000), ...echo() })}` },
        { role: 'user', content: promptText('exec.chat.fix', { why: `${junk.why ?? junk}${again()}`, shareId: String(shareId) }) },
      ]
      continue
    }
    if (infographic && last.status !== 'completed' && infographicStop(last.error))
      throw new ChatUnavailable(last.error?.message || 'The infographic could not be made just now.', 'failed', { said: Boolean(last.error?.message), code: last.error?.code ?? null })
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
  if (last?.status === 'completed') throw new ChatUnavailable('It made no change to this slate.', 'no_change')
  const problems = planProblems(last?.error)
  throw new ChatUnavailable(last?.error?.message || 'The model could not prepare a change.', last?.error?.message ? 'failed' : 'no_answer',
    { code: last?.error?.code ?? null, ...(problems.length && { problems: groupPlanErrors(problems) }) })
}
