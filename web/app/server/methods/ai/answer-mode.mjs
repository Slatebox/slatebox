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
 * Whether this connection is sent a schema with a choice of forms (anyOf: one form per infographic section kind, each
 * naming what it needs) or the request's flat schema. Every route is sent the forms unless its model says it cannot
 * take them (anyOf: false in AI control), never by a model's name; a route that refuses them is sent the flat one
 * (req.js). OpenAI, Meta and Gemini document anyOf below the root, in structured output and in a tool's parameters.
 */
export const takesAnyOf = (connection) => connection?.capabilities?.anyOf !== false

/**
 * A request in its flat schema (flatSchema: the same answer with no choice of forms), in the tool and in response_format
 * alike, with nothing flatter left to step down to. A request that has none is the same request.
 */
export function flatForm(request = {}) {
  const { flatSchema, ...rest } = request
  if (!flatSchema) return request
  const { functions, function_call: call, responseFormat } = rest
  return {
    ...rest,
    ...(functions && { functions: functions.map((tool) => (!call?.name || tool.name === call.name ? { ...tool, parameters: flatSchema } : tool)) }),
    ...(responseFormat?.json_schema && { responseFormat: { ...responseFormat, json_schema: { ...responseFormat.json_schema, schema: flatSchema } } }),
  }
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

/** An array's counts in words: "2 to 12 items", "at most 3 items", "at least 1 item"; "" when it has none. */
export function countWords({ minItems: min = 0, maxItems: max } = {}) {
  const items = (n) => `${n} ${n === 1 ? 'item' : 'items'}`
  if (Number.isInteger(max)) return min === max ? `exactly ${items(max)}` : min > 0 ? `${min} to ${items(max)}` : `at most ${items(max)}`
  return min > 0 ? `at least ${items(min)}` : ''
}

function walkCounts(schema, say) {
  if (Array.isArray(schema)) return schema.map((item) => walkCounts(item, say))
  if (!schema || typeof schema !== 'object') return schema
  const out = Object.fromEntries(Object.entries(schema).filter(([key]) => !COUNT_KEYS.has(key)).map(([key, value]) => [key, walkCounts(value, say)]))
  const words = say && schema.type === 'array' ? countWords(schema) : ''
  return words ? { ...out, description: [schema.description, `${words[0].toUpperCase()}${words.slice(1)}.`].filter(Boolean).join(' ') } : out
}

/**
 * A schema as it goes on the wire: the same, without array counts (minItems, maxItems), which Gemini on DeepInfra
 * refuses in a tool's parameters and in structured output alike. Whoever sends it checks the counts on the answer.
 */
export const withoutCounts = (schema) => walkCounts(schema, false)

/** withoutCounts, with each count said in the array's description instead: the model still reads what the check wants. */
export const countsInWords = (schema) => walkCounts(schema, true)
