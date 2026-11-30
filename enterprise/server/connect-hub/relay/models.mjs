// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The model relay: POST /connect/v1/relay/chat/completions. OpenAI-compatible, so the install's own
// openai-chat adapter reaches it with no new code, but not a general model proxy:
//   - model must be "slatebox:<surface>" for a surface in CONNECT_SURFACES; Cloud's own binding for
//     that surface picks the real model (complete())
//   - text only: image, audio and file parts are refused, and so are modalities and audio options
//   - tools only by Slatebox's own names (toolNames), as plain functions
//   - 2 MB per request; 60 requests a minute per server, 10 per person (limits.mjs); a request with
//     no person (user) counts as one person, "none", so leaving it out never lifts the limit
//   - the answer is bounded: max_tokens and max_completion_tokens are clamped to the surface's
//     RELAY_OUTPUT_TOKENS, and set to it when missing
//   - the team pays (meter.mjs): the hold covers the request's input (from its size) and its most
//     output at the bound model's price; after the call the cost is recorded and the rest released.
//     No usage from the provider: the hold is charged. A failure after the answer started streaming:
//     what was streamed is charged (upstream.mjs partial), else the hold. Released only when nothing
//     was sent back.
// Prompts and completions pass through in memory only. What is kept is telemetry: the model, the
// surface, token counts, the status, the duration and the cost; never a message, a prompt or an
// answer, and no person id (the billing record keeps the pseudonymous one).
import { randomBytes } from 'node:crypto'
import { CONNECT_LIMITS, RELAY_OUTPUT_TOKENS, surfaceOfModel } from '/imports/api/common/connect-protocol.mjs'
import { HubError } from '../store.mjs'
import { inputTokensOfBytes } from './upstream.mjs'

const ROLES = new Set(['system', 'developer', 'user', 'assistant', 'tool'])
const ALLOWED_KEYS = new Set(['model', 'messages', 'tools', 'tool_choice', 'temperature', 'top_p', 'max_tokens', 'max_completion_tokens', 'stream', 'stream_options', 'response_format', 'user', 'stop', 'seed', 'parallel_tool_calls', 'n'])
const TOOL_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/
const SUBJECT = /^[A-Za-z0-9_-]{8,64}$/

const refuse = (message) => new HubError(400, 'invalid_request', message)

function checkContent(content) {
  if (content === null || content === undefined || typeof content === 'string') return
  if (!Array.isArray(content)) throw refuse('Message content is text.')
  for (const part of content) if (!part || part.type !== 'text' || typeof part.text !== 'string') throw refuse('Only text goes through the relay: no pictures, audio or files.')
}

/**
 * The request, checked. → { surface, subject, stream, request } where request is what is sent on
 * (Cloud's binding sets the model). Throws HubError 400 for anything the relay does not take.
 */
export function checkRelayRequest(body, { toolNames = new Set() } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw refuse('Send one JSON object.')
  const surface = surfaceOfModel(body.model)
  if (!surface) throw refuse('model must be "slatebox:<agent feature>" (generation, workshop, lane-chat, map-chat, shape, welcome or live.build).')
  for (const key of Object.keys(body)) if (!ALLOWED_KEYS.has(key)) throw refuse(`The relay does not take "${key}".`)
  if (body.n !== undefined && body.n !== 1) throw refuse('One answer per request.')
  if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length > 400) throw refuse('Send the messages.')
  for (const message of body.messages) {
    if (!message || typeof message !== 'object' || !ROLES.has(message.role)) throw refuse('Each message has a role: system, user, assistant or tool.')
    if (message.audio !== undefined) throw refuse('Only text goes through the relay: no pictures, audio or files.')
    checkContent(message.content)
  }
  if (body.tools !== undefined) {
    if (!Array.isArray(body.tools) || body.tools.length > 32) throw refuse('Up to 32 tools.')
    for (const tool of body.tools) {
      const name = tool?.function?.name
      if (tool?.type !== 'function' || typeof name !== 'string' || !TOOL_NAME.test(name) || !toolNames.has(name)) throw refuse('Only Slatebox\'s own tools go through the relay.')
    }
  }
  for (const key of ['max_tokens', 'max_completion_tokens']) if (body[key] !== undefined && !(Number.isInteger(body[key]) && body[key] > 0)) throw refuse(`${key} is a whole number above 0.`)
  const subject = typeof body.user === 'string' && SUBJECT.test(body.user) ? body.user : null
  const { model: _model, user: _user, ...rest } = body
  const stream = body.stream === true
  // the most it may answer: what the caller asked, never past the surface's bound
  const outputTokens = RELAY_OUTPUT_TOKENS[surface]
  const limit = body.max_completion_tokens !== undefined
    ? { max_completion_tokens: Math.min(body.max_completion_tokens, outputTokens), ...(body.max_tokens !== undefined && { max_tokens: Math.min(body.max_tokens, outputTokens) }) }
    : { max_tokens: Math.min(body.max_tokens ?? outputTokens, outputTokens) }
  return { surface, subject, stream, outputTokens: Math.min(outputTokens, ...Object.values(limit)), request: { ...rest, ...limit, ...(stream && { stream_options: { include_usage: true } }) } }
}

/**
 * @param {object} deps
 * @param {ReturnType<import('../meter.mjs').createConnectMeter>} deps.meter
 * @param {ReturnType<import('../limits.mjs').createConnectLimits>} deps.limits
 * @param {(call: { surface, request, stream, write, inputBytes }) => Promise<{ model, inputTokens, outputTokens, costMicros, usageKnown, response? }>} deps.complete
 *   Cloud's own binding for the surface (upstream.mjs): sends request, streams chunks through
 *   write(sseText) when stream; a failure after streaming began carries partial: { costMicros }
 * @param {(surface: string) => { estimateMicros: number, ceilingMicros: number }} deps.priceOf   the surface's floor
 * @param {(call: { surface, inputTokens, outputTokens }) => Promise<number>} [deps.estimate]
 *   what that many tokens cost at the bound model's price (upstream.mjs estimate)
 * @param {(row: object) => void} deps.telemetry   AIAudit-style row: counts only
 * @param {() => Set<string>} [deps.toolNames]
 */
export function createModelRelay({ meter, limits, complete, priceOf, estimate = async () => 0, telemetry = () => {}, toolNames = () => new Set(), now = Date.now, newRef = () => 'cr_' + randomBytes(12).toString('hex') }) {
  /**
   * One request. respond: { json(status, body), sse: { start(), write(text), end() } }.
   */
  async function handle({ install, rawBody, respond }) {
    const started = now()
    const size = Buffer.byteLength(rawBody || '')
    if (size > CONNECT_LIMITS.maxRequestBytes) throw new HubError(413, 'invalid_request', 'The request is larger than 2 MB.')
    let body
    try {
      body = JSON.parse(String(rawBody || ''))
    } catch {
      throw refuse('The request body is not JSON.')
    }
    const { surface, subject, stream, outputTokens, request } = checkRelayRequest(body, { toolNames: toolNames() })
    await limits.modelRequest(install._id, subject || 'none')
    const price = priceOf(surface)
    const most = await estimate({ surface, inputTokens: inputTokensOfBytes(size), outputTokens }).catch(() => 0)
    const ceilingMicros = Math.max(price.ceilingMicros, Math.ceil(Number(most) || 0))
    const held = await meter.hold({ orgId: install.orgId, install, estimateMicros: Math.min(price.estimateMicros, ceilingMicros), ceilingMicros })
    if (!held.ok) throw new HubError(402, held.code, held.code === 'connect_cap' ? 'This server reached its daily limit on Slatebox Cloud.' : 'Your Slatebox Cloud team\'s allowance is used up.')
    const ref = newRef()
    const row = { ref, route: 'connect', orgId: install.orgId, installId: install._id, surface, model: null, inputTokens: 0, outputTokens: 0, status: 'error', durationMs: 0, costMicros: 0, created: started }
    const charge = (costMicros, model = null) => meter.settle(held, { ref, kind: 'ai', surface, subject, units: 1, costMicros, model })
    let wrote = 0
    let result
    try {
      if (stream) respond.sse.start()
      result = await complete({
        surface, request, stream, inputBytes: size,
        write: stream ? (text) => {
          wrote += 1
          respond.sse.write(text)
        } : () => {},
      })
    } catch (error) {
      row.durationMs = now() - started
      row.status = error?.code || 'error'
      // the provider answered (part of it reached the install, or it ran and sent nothing readable):
      // charged, from what was seen or else the hold; never given away
      if (wrote > 0 || error?.partial) {
        const partial = Number(error?.partial?.costMicros)
        const settled = await charge(Number.isFinite(partial) && partial > 0 ? partial : held.holdMicros)
        row.costMicros = settled?.costMicros || 0
      } else await meter.release(held)
      telemetry(row)
      if (stream) {
        respond.sse.write(`data: ${JSON.stringify({ error: { code: 'upstream', message: 'The agent model did not answer. Try again.' } })}\n\n`)
        return respond.sse.end()
      }
      throw new HubError(502, 'upstream', 'The agent model did not answer. Try again.')
    }
    // no token counts from the provider: the hold is charged, never nothing
    const settled = await charge(result.usageKnown === false || !(result.costMicros > 0) ? held.holdMicros : result.costMicros, result.model)
    Object.assign(row, { model: result.model || null, inputTokens: result.inputTokens || 0, outputTokens: result.outputTokens || 0, status: 'ok', durationMs: now() - started, costMicros: settled?.costMicros || 0 })
    telemetry(row)
    if (stream) return respond.sse.end()
    return respond.json(200, result.response)
  }
  return { handle }
}

/** What the relay keeps of a request: telemetry only (a test asserts nothing else is in it). */
export const TELEMETRY_FIELDS = Object.freeze(['ref', 'route', 'orgId', 'installId', 'surface', 'model', 'inputTokens', 'outputTokens', 'status', 'durationMs', 'costMicros', 'created'])
