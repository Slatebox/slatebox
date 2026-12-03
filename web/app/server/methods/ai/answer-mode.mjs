// How a request that wants JSON back asks for it on a chosen connection: as structured output (response_format
// json_schema) or as a forced tool call, never both. G1 run 2 (2026-12-03): Gemini on DeepInfra refuses a forced
// function call beside a JSON response type ("Forced function calling ... not supported when response_mime_type is not
// text/plain"). The choice is the route's, from its model's capabilities in AI control (json: the model takes
// response_format json_schema), never from a model's name: a route that says json answers as structured output, every
// other route by the tool call. Anthropic's protocol and the self-host workshop always take the tool call. Pure.
import { protocolOf } from './connection-request.mjs'

/** Whether this connection is asked for structured output (true) or the forced tool call (false). */
export function answersAsJson(connection, { responseFormat } = {}) {
  if (!responseFormat || !connection) return false
  if (protocolOf(connection) === 'anthropic-messages') return false
  return connection.capabilities?.json === true
}

/**
 * The parts of a payload that ask for the answer's shape, for one mode: structured output (response_format and no
 * tools) or the tool call (tools and the named choice, no response_format). → { functions, functionCall, responseFormat }
 */
export function answerShape({ functions, function_call: functionCall, responseFormat } = {}, structured) {
  return structured
    ? { functions: undefined, functionCall: undefined, responseFormat }
    : { functions, functionCall, responseFormat: undefined }
}

const COUNT_KEYS = new Set(['minItems', 'maxItems'])

/**
 * A schema as it goes on the wire: the same, without array counts (minItems, maxItems), which Gemini on DeepInfra
 * refuses in a tool's parameters and in structured output alike. Whoever sends it checks the counts on the answer.
 */
export function withoutCounts(schema) {
  if (Array.isArray(schema)) return schema.map(withoutCounts)
  if (!schema || typeof schema !== 'object') return schema
  return Object.fromEntries(Object.entries(schema).filter(([key]) => !COUNT_KEYS.has(key)).map(([key, value]) => [key, withoutCounts(value)]))
}

// Gateways that answer for an upstream that timed out after it may have generated (504, Cloudflare's 524).
const UPSTREAM_TIMEOUTS = new Set([504, 524])

/**
 * Whether an attempt that got no usage back is charged one call's worth (context.mjs chargeProviderCall). Only one
 * that got no answer at all (a timeout, a dropped connection) or a gateway's upstream timeout may have been billed: a
 * provider that answered with an error status refused the request and billed nothing. G1 run 2 (2026-12-03): Gemini's
 * schema refusals came back as HTTP 500 and each was charged about $0.045 (cost, no charge) into the spend totals,
 * until the Pro member's next run could not be held.
 */
export function chargesUnanswered(responseStatus) {
  return typeof responseStatus !== 'number' || UPSTREAM_TIMEOUTS.has(responseStatus)
}
