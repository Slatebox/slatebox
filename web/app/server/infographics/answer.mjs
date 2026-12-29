// What the agent answered, read the same way whatever shape req() gives it (fixtures/answer.mjs): a tool call
// (object or JSON text), an Anthropic tool_use block, or JSON in its text. Pure.
import { textOf, toolCallOf } from '../ai-control/fixtures/answer.mjs'
import { overWords } from './budget.mjs'
import { outWords } from '../methods/ai/abort-words.mjs'
import { agentOutWords } from '../../imports/api/common/agent-out-words.mjs'

/** The code of a run that stopped because the money set aside for it could not cover its next call. */
export const OVER_BUDGET = 'over_budget'

/** The tool's arguments from a response, or null: the first candidate object that has `key`. */
export function toolArgs(response, key) {
  const json = response?.json
  const content = Array.isArray(json?.content) ? json.content : []
  const candidates = [toolCallOf(response)?.arguments, content.find((part) => part?.type === 'tool_use')?.input, json?.arguments, json, textOf(response)]
  for (const candidate of candidates) {
    let value = candidate
    if (typeof value === 'string') {
      const start = value.indexOf('{')
      const end = value.lastIndexOf('}')
      if (start < 0 || end <= start) continue
      try {
        value = JSON.parse(value.slice(start, end + 1))
      } catch {
        continue
      }
    }
    if (value && typeof value === 'object' && !Array.isArray(value) && Object.hasOwn(value, key)) return value
  }
  return null
}

// req.js names the provider and its status ("Muse Ember (this server's model) returned an error (HTTP 500)"), which it has
// logged already: the person hears what it means.
const PROVIDER_ERROR = /returned an error \(HTTP/
const turnedDown = ({ abortMessage, failure }) => failure !== 'infra' && PROVIDER_ERROR.test(abortMessage || '')
const wordsOf = (response) => {
  if (turnedDown(response)) return 'The agent’s model turned this request down. Check the model and its key in AI settings, or ask your administrator.'
  return outWords(response, { words: false }) || response.abortMessage || agentOutWords({ words: false })
}

/** A response that stopped before the model answered (turned off, the meter's refusal): its words, else null. */
export function abortOf(response) {
  if (!response?.abort) return null
  // req.js: the call no longer fits what the run still holds (a dearer fallback model). A 402 is the person's to hear, never
  // the conversation model's to try again (methods/ai/exec-chat.mjs infographicStop).
  if (response.overBudget) return { status: 402, code: OVER_BUDGET, message: overWords(response.short) }
  return {
    // turned off, or bound to a model that is not there: waiting changes nothing, and the words say who can change it
    status: response.disabled || response.unusable || turnedDown(response) ? 403 : Number.isInteger(response.status) ? response.status : 503,
    code: response.disabled ? 'feature_off' : response.code || 'agent_unavailable',
    message: wordsOf(response),
  }
}

/**
 * Whether an answer was cut off before its JSON closed (G1 run 2: Muse Ember's plans stopped at the 3,000-token cap,
 * mid-object): req's own JSON check gave up on it (shape), it used its whole cap (cap: the request's maxTokens), or
 * its text opens an object that never parses. A refusal or an answer that is whole is not.
 */
export function cutOff(response, cap = null) {
  if (response?.abort) return response.shape === true
  const used = response?.usage?.outputTokens
  if (Number.isFinite(cap) && cap > 0 && Number.isFinite(used) && used >= cap - 8) return true
  for (const text of [textOf(response), typeof response?.toolCall?.arguments === 'string' ? response.toolCall.arguments : '']) {
    const start = text.indexOf('{')
    if (start < 0) continue
    try {
      JSON.parse(text.slice(start, text.lastIndexOf('}') + 1))
    } catch {
      return true
    }
  }
  return false
}
