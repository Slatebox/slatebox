// The in-app conversation's AI path on exec. The model gets one tool, exec, and writes a short
// program against the typed `slatebox` client; the program runs in the sealed runner as a
// preview limited to this slate. A program that fails, or changes nothing here, goes back to
// the model once with the runner's error. Nothing here calls a provider or runs code itself:
// both are passed in, so the flow is tested with a fake model and the real runner.
import { nativeDrawingContext } from '../../../imports/api/common/native-graph-draft.mjs'
import { selectedNotesContext } from '../../../imports/api/common/chat-selection.mjs'
import { promptText } from '../../ai-control/prompts/index.mjs'
import { groupPlanErrors, planErrorHints, planErrorsOf } from 'slateboxjs/operations'
import { infographicsHere } from '../../../imports/api/common/infographics/flag.mjs'
import { CREDIT_REFUSALS } from '../../../imports/api/common/native-canvas-conversation.mjs'

const CHAT_METHODS = ['slates.get', 'slates.applyOperations']
// what the conversation may write besides a plan, where infographics are on (infographics/flag.mjs; the prompt names
// how to call them, so their long declarations stay out of every turn)
export const INFOGRAPHIC_METHODS = Object.freeze(['infographics.create', 'infographics.update'])

// The instructions are a prompt an administrator can edit (exec.chat.system,
// server/ai-control/prompts/exec.mjs); the rules and declarations come from the registry.
export function chatSystemValues(manifest, shareId) {
  const methods = manifest.methods.filter((method) => CHAT_METHODS.includes(method.name))
  const types = ['CanvasPlan'].filter((name) => manifest.types[name]).map((name) => manifest.types[name])
  const declarations = [...methods.map((method) => method.dts), manifest.errorDeclaration, ...types]
  return {
    rules: manifest.rules ?? '',
    shareId: String(shareId),
    hasDeclarations: declarations.length > 0,
    declarations: declarations.join('\n\n'),
    // the infographic line only where infographics are turned on (infographics/flag.mjs)
    infographics: infographicsHere(),
  }
}
export const chatSystemPrompt = (manifest, shareId) => promptText('exec.chat.system', chatSystemValues(manifest, shareId))

// A person on a narrow screen (a phone) reads a long row of notes one at a time: their drawing is asked to keep to
// the width (a mind map round its center or in two columns, never one long row). The client says so (view.narrow).
export const NARROW_SCREEN = 'narrow (a phone, about 400 points wide): keep the drawing about as wide as it is tall; lay a mind map out round its central idea (or its branches in two columns either side of it), never in one long row'

export function chatPrompts({ board, shareId, message, history = [], selection = null, view = null }) {
  const turns = history.slice(-2).flatMap((turn) => [
    { role: 'user', content: String(turn.message).slice(0, 1200) },
    { role: 'assistant', content: String(turn.reply).slice(0, 4000) },
  ])
  // The model sees a bounded view of the drawing (nativeDrawingContext); the program, running on
  // the server, reads the slate itself.
  return [...turns, { role: 'user', content: JSON.stringify({ shareId, currentDrawing: nativeDrawingContext(board, message),
    // What is selected on the canvas (a workshop's card or lane, a line by its connector id, or
    // plain notes by id and text), as context for the request: “this line” is that connector,
    // “these notes” are those notes.
    ...(selection?.kind === 'notes'
      ? (notes => notes && { selected: notes })(selectedNotesContext(board, selection))
      : selection && { selected: { kind: selection.kind, label: selection.label.replace(/[<>]/g, ''),
        ...(selection.kind === 'line' && typeof selection.id === 'string' && { connectorId: selection.id.replace(/[<>]/g, '').slice(0, 200) }) } }),
    ...(view?.narrow === true && { screen: NARROW_SCREEN }), request: message }) }]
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

// An explicit ask for a new infographic ("make an infographic on ...", "a comparison infographic", "... as an
// infographic"): the conversation makes it with infographics.create itself, never leaving it to the model to choose
// (G1 run 2: the model drew "Make a comparison infographic: Miro vs Slatebox" as a table of notes). A change to the
// infographic on the slate ("make the infographic's title shorter") is the model's, with infographics.update.
const NEW_INFOGRAPHIC = [
  /\b(?:an?|new|another|one)\s+(?:[\w'-]+\s+){0,3}infographics?\b/i,
  /\binfographics?\s+(?:on|about|of|for|from|comparing|showing|explaining|that)\b/i,
]
const CHANGE_INFOGRAPHIC = /\b(?:change|update|edit|fix|rename|recolou?r|restyle|move|remove|delete|shorten|redo)\b[^.?!\n]{0,40}\bthe\s+infographic/i
export const infographicAsk = (message) => !CHANGE_INFOGRAPHIC.test(String(message ?? '')) && NEW_INFOGRAPHIC.some((re) => re.test(String(message ?? '')))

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
export function infographicCall({ shareId, message, selection = null }) {
  const words = String(message ?? '').trim()
  const first = words.split(/\n\s*\n/)[0].trim()
  const urls = [...new Set(words.match(/https:\/\/[^\s<>"')\]]+/g) || [])].map((u) => u.replace(/[.,;:!?]+$/, '')).filter((u) => u.length >= 9 && u.length <= 2000).slice(0, 3)
  const noteIds = selection?.kind === 'notes' && Array.isArray(selection.ids) ? selection.ids.filter((id) => typeof id === 'string' && id).slice(0, 200) : []
  return {
    shareId: String(shareId),
    brief: first.slice(0, 4000) || words.slice(0, 4000),
    ...(first.length < words.length && { text: words.slice(0, 40000) }),
    ...(urls.length && { urls }),
    ...(noteIds.length && { noteIds }),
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

// model({system, prompts, tool}) -> {toolCall: {name, arguments} | null, text?, abort?, rejected?(code, final)}
//   rejected: counts the call on its own record (aiAudit) as an answer that failed a quality check
// run(intent, code) -> the exec output of a preview run limited to shareId
// attempts: programs that may fail or change nothing (the first and its repairs, each sent back with
// what was wrong). looks: programs that only read the slate, answered "now make the change" without
// spending an attempt. Every model call is charged to the one request the caller opened.
// judge(writes) -> null, or why a drawing that ran says nothing (its notes placeholders: draft-placeholders.mjs).
//   Such a drawing is sent back once (redrafts) with what to write instead; when the next one says nothing too, there
//   is no preview but the usual failure (reason 'placeholder').
export async function execChat({ model, manifest, tool, shareId, board, message, history, selection = null, view = null, run, attempts = 3, looks = 1, judge = null, redrafts = 1 }) {
  const system = chatSystemPrompt(manifest, shareId)
  let prompts = chatPrompts({ board, shareId, message, history, selection, view })
  let last
  let failures = 0
  let looked = 0
  let redrafted = 0
  // an explicit ask for an infographic is made with infographics.create first; what it could not do (numbers with no
  // source, a plan that failed) goes to the model with the runner's words, as a repair does
  const infographic = infographicsHere() && infographicAsk(message)
  if (infographic) {
    const input = infographicCall({ shareId, message, selection })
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
    const turn = await model({ system, prompts, tool })
    // a chosen model that cannot do this says so (model returns { abort, message })
    if (!turn || turn.abort) throw Object.assign(new ChatUnavailable(turn?.message || 'The model could not prepare a change.'), { said: Boolean(turn?.message) })
    if (!turn.toolCall) {
      const text = typeof turn.text === 'string' ? turn.text.trim() : ''
      if (text && text.length <= 1200) return { reply: plainReply(text) }
      throw new ChatUnavailable('The model could not prepare a change.', 'no_answer')
    }
    const args = turn.toolCall.arguments || {}
    const code = typeof args.code === 'string' ? args.code : ''
    const intent = typeof args.intent === 'string' && args.intent.trim() ? args.intent.trim().slice(0, 200) : message.slice(0, 200)
    last = code ? await run(intent, code, infographic && /infographics\.create/.test(code) ? { wallMs: INFOGRAPHIC_WALL_MS } : undefined) : { status: 'failed', error: { code: 'invalid_request', message: 'exec needs code.' }, calls: [] }
    const writes = writesTo(last, shareId)
    // an infographic ask is answered with an infographic or not at all: notes drawn to look like one are no answer
    const drawnInstead = infographic && writes.length > 0 && !writes.some((write) => write.method === 'infographics.create')
    if (last.status === 'completed' && writes.length && !drawnInstead) {
      const junk = judge ? judge(writes) : null
      if (!junk) return { result: last, writes }
      const final = redrafted >= redrafts
      // counted on the call's own record as an answer that failed its check (aiAudit invalid_response, placeholderDraft)
      try { await turn.rejected?.('placeholderDraft', final) } catch { /* the count never fails the turn */ }
      if (final) throw new ChatUnavailable('Its drawing held only placeholder notes.', 'placeholder')
      redrafted += 1
      prompts = [
        ...prompts,
        { role: 'assistant', content: `exec ${JSON.stringify({ intent, code: code.slice(0, 8000) })}` },
        { role: 'user', content: promptText('exec.chat.fix', { why: junk, shareId: String(shareId) }) },
      ]
      continue
    }
    if (infographic && last.status !== 'completed' && infographicStop(last.error))
      throw new ChatUnavailable(last.error?.message || 'The infographic could not be made just now.', 'failed', { said: Boolean(last.error?.message), code: last.error?.code ?? null })
    const look = last.status === 'completed' && looked < looks && onlyRead(last)
    if (look) looked += 1
    else failures += 1
    const why = last.status !== 'completed'
      ? failureWhy(last.error)
      : drawnInstead ? INFOGRAPHIC_ONLY
        : look ? 'it only read the slate and changed nothing; now make the change' : 'it made no change to this slate'
    prompts = [
      ...prompts,
      { role: 'assistant', content: `exec ${JSON.stringify({ intent, code: code.slice(0, 8000) })}` },
      { role: 'user', content: promptText('exec.chat.fix', { why, shareId: String(shareId) }) },
    ]
  }
  if (last?.status === 'completed') throw new ChatUnavailable('It made no change to this slate.', 'no_change')
  const problems = planProblems(last?.error)
  throw new ChatUnavailable(last?.error?.message || 'The model could not prepare a change.', last?.error?.message ? 'failed' : 'no_answer',
    { code: last?.error?.code ?? null, ...(problems.length && { problems: groupPlanErrors(problems) }) })
}
