// What the agent answered, read the same way whatever shape req() gives it (fixtures/answer.mjs): a tool call
// (object or JSON text), an Anthropic tool_use block, or JSON in its text. Pure.
import { textOf, toolCallOf } from '../ai-control/fixtures/answer.mjs'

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

/** A response that stopped before the model answered (turned off, the meter's refusal): its words, else null. */
export function abortOf(response) {
  if (!response?.abort) return null
  return {
    status: response.disabled ? 403 : Number.isInteger(response.status) ? response.status : 503,
    code: response.disabled ? 'feature_off' : response.code || 'agent_unavailable',
    message: response.abortMessage || 'The agent could not answer just now. Try again in a moment.',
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
