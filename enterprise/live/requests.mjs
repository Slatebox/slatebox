// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Live's model requests, as req() takes them: folding a window of the call into the ledger
// (call-build), the recap when the call ends (call-recap) and a typed instruction (call-steer). The
// words come from the prompt registry (web/app/server/ai-control/prompts/live.mjs) through `text`, so
// an administrator's published version is what is sent; what was said follows them as the material.
// Each answer is one forced tool call checked against its schema's shape here (the fold checks the
// rows themselves). Pure: no Meteor, no app imports, so the prompt golden records these requests too.

export const LIVE_FEATURES = Object.freeze({ build: 'call-build', recap: 'call-recap', steer: 'call-steer' })
export const LIVE_PROMPTS = Object.freeze({ system: 'call.system', build: 'call.build', recap: 'call.recap', steer: 'call.steer' })

// What a ledger row is (the fold keeps the ledger; the desired state turns it into notes).
export const ROW_KINDS = Object.freeze(['topic', 'idea', 'decision', 'action', 'question', 'pro', 'con'])
// What a typed instruction can ask of the agent (steering.mjs turns each into a ledger edit):
//   make-procon  weigh a topic as pros and cons (its own pros-cons board)
//   group        put notes together under one heading
//   rename       a note or a topic gets a new name, and keeps it
//   drop         a note goes, and stays gone
//   focus-on     one topic in the center of the map
//   stop-topic   no more notes about a topic (its open questions are parked)
//   none         anything else: nothing changes
export const STEER_INTENTS = Object.freeze(['make-procon', 'group', 'rename', 'drop', 'focus-on', 'stop-topic', 'none'])
// A decision's status as the fold hears it: put forward (proposed) or agreed. Final is never the
// agent's: only a person moves a decision to Final (components.mjs).
export const DECISION_STATUSES = Object.freeze(['proposed', 'agreed'])
export const LIVE_LIMITS = Object.freeze({
  // a row's text: a paraphrase of at most 8 words, so a little room for long words
  rowText: 80,
  key: 40,
  // new rows one window may add (the design: at most 6 notes a window)
  newPerWindow: 6,
  rowsPerAnswer: 20,
  recapItems: 20,
  summary: 400,
})

const str = (maxLength, description) => ({ type: 'string', maxLength, ...(description && { description }) })
const KEY = { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,39}$', description: 'A short stable key, lowercase words joined by dashes.' }

export const FOLD_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    rows: {
      type: 'array', maxItems: LIVE_LIMITS.rowsPerAnswer,
      items: {
        type: 'object',
        properties: {
          key: KEY,
          kind: { type: 'string', enum: [...ROW_KINDS] },
          text: str(LIVE_LIMITS.rowText, 'A paraphrase of at most 8 words, never a quote.'),
          topic: { ...KEY, description: 'The key of the topic row it belongs to, if any.' },
          speaker: str(80, 'The speaker label it came from, as given.'),
          owner: str(80, 'An action\'s owner, as named.'),
          due: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'An action\'s due date, year-month-day.' },
          status: { type: 'string', enum: [...DECISION_STATUSES], description: 'A decision\'s status: proposed (put forward, not yet agreed) or agreed.' },
        },
        required: ['key', 'kind', 'text'],
        additionalProperties: false,
      },
    },
  },
  required: ['rows'],
  additionalProperties: false,
})

export const RECAP_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    summary: str(LIVE_LIMITS.summary, 'At most two plain sentences.'),
    decisions: { type: 'array', maxItems: LIVE_LIMITS.recapItems, items: str(LIVE_LIMITS.rowText) },
    actions: {
      type: 'array', maxItems: LIVE_LIMITS.recapItems,
      items: {
        type: 'object',
        properties: { text: str(LIVE_LIMITS.rowText), owner: str(80), due: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } },
        required: ['text'], additionalProperties: false,
      },
    },
    questions: { type: 'array', maxItems: LIVE_LIMITS.recapItems, items: str(LIVE_LIMITS.rowText) },
  },
  required: ['summary', 'decisions', 'actions', 'questions'],
  additionalProperties: false,
})

export const STEER_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    intent: { type: 'string', enum: [...STEER_INTENTS] },
    keys: { type: 'array', maxItems: 20, items: KEY },
    name: str(LIVE_LIMITS.rowText, 'The new name or heading, where the instruction gives one.'),
  },
  required: ['intent'],
  additionalProperties: false,
})

const TOOLS = Object.freeze({
  build: { name: 'update_ledger', description: 'The ledger rows this stretch of the call adds or changes.', parameters: FOLD_SCHEMA, maxTokens: 1200 },
  recap: { name: 'write_recap', description: 'The recap of the call.', parameters: RECAP_SCHEMA, maxTokens: 1500 },
  steer: { name: 'read_instruction', description: 'The intent of the typed instruction.', parameters: STEER_SCHEMA, maxTokens: 300 },
})
export const LIVE_TOOLS = TOOLS

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** Whether an answer is the purpose's tool with an object of the right top-level shape: null, or { code, retryPrompt }. */
export function answerProblem(purpose, toolCall) {
  const tool = TOOLS[purpose]
  if (toolCall?.name !== tool.name || !isObject(toolCall.arguments)) return { code: 'invalid-call', retryPrompt: `Call ${tool.name} once.` }
  const args = toolCall.arguments
  const missing = tool.parameters.required.find((key) => args[key] === undefined)
  if (missing) return { code: 'invalid-call', retryPrompt: `Call ${tool.name} once, with ${missing}.` }
  if (purpose === 'build' && !Array.isArray(args.rows)) return { code: 'invalid-call', retryPrompt: `Call ${tool.name} once, with rows as a list.` }
  if (purpose === 'steer' && !STEER_INTENTS.includes(args.intent)) return { code: 'invalid-call', retryPrompt: `Call ${tool.name} once, with one of the intents.` }
  return null
}

/**
 * One request for req(). purpose: build | recap | steer. material: the window's sentences and the
 * ledger (text, built by the fold); instruction: the typed words (steer only), kept apart from the
 * material. text(id, values): the registry's promptText. → req() options
 */
export function liveRequest({ purpose, material, instruction = null, userId, text, maxNew = LIVE_LIMITS.newPerWindow }) {
  const tool = TOOLS[purpose]
  if (!tool) throw new Error(`Slatebox Live has no request ${purpose}`)
  if (typeof text !== 'function') throw new Error('liveRequest needs the prompt registry\'s text')
  if (purpose === 'steer' && (typeof instruction !== 'string' || !instruction.trim())) throw new Error('A steering request needs the typed instruction')
  const values = purpose === 'build' ? { maxNew } : {}
  const parts = [text(LIVE_PROMPTS[purpose], values), String(material ?? '')]
  if (purpose === 'steer') parts.push(`Instruction: ${instruction.trim().slice(0, 500)}`)
  return {
    feature: LIVE_FEATURES[purpose], sdkChat: true, userId, promptId: LIVE_PROMPTS[purpose],
    system: text(LIVE_PROMPTS.system),
    prompts: [{ role: 'user', content: parts.filter(Boolean).join('\n\n') }],
    functions: [{ name: tool.name, description: tool.description, parameters: tool.parameters }],
    function_call: { name: tool.name }, maxTokens: tool.maxTokens,
    maxResponseValidationRetries: 1,
    validateResponse: ({ toolCall }) => answerProblem(purpose, toolCall),
  }
}
