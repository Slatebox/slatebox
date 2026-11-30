// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The model relay's call to Cloud's own binding for a surface (an OpenAI-compatible provider in AI
// control), and what it cost. Pure: the binding, its key, fetch and the price table are given to it,
// so scripts/connect-relay-meter.test.mjs runs the real stream reading on real provider chunks.
//   - the answer must start within relayConnectMs, and a stream may go quiet for at most relayIdleMs
//     between chunks; a long answer that keeps streaming is bounded by its output tokens instead
//   - a stream is read line by line (data: lines, each parsed); the last usage object wins, whatever
//     it holds (nested prompt_tokens_details and completion_tokens_details included)
//   - usageKnown is false when the provider sent no token counts: the relay then charges the hold
//   - a failure after the stream started carries partial: { costMicros }, from the usage seen so far
//     or, with none, from the input's size and the characters streamed, so the relay charges it
//     rather than giving the answer away
import { CONNECT_LIMITS } from '/imports/api/common/connect-protocol.mjs'

const fail = (code, partial = null) => Object.assign(new Error(code), { code, ...(partial && { partial }) })

/** A stream's usage and size, read as it passes: push(text), end(), usage(), chars(). */
export function sseUsageReader({ maxLine = 1024 * 1024 } = {}) {
  let pending = ''
  let usage = null
  let chars = 0
  const line = (text) => {
    if (!text.startsWith('data:')) return
    const data = text.slice(5).trim()
    if (!data || data === '[DONE]') return
    let chunk
    try {
      chunk = JSON.parse(data)
    } catch {
      return
    }
    if (chunk?.usage && typeof chunk.usage === 'object') usage = chunk.usage
    for (const choice of Array.isArray(chunk?.choices) ? chunk.choices : []) {
      const delta = choice?.delta || {}
      if (typeof delta.content === 'string') chars += delta.content.length
      if (typeof delta.reasoning_content === 'string') chars += delta.reasoning_content.length
      for (const call of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
        if (typeof call?.function?.arguments === 'string') chars += call.function.arguments.length
        if (typeof call?.function?.name === 'string') chars += call.function.name.length
      }
    }
  }
  return {
    push(text) {
      pending += text
      const lines = pending.split(/\r?\n/)
      pending = lines.pop()
      for (const each of lines) line(each)
      // a line this long is no provider's: it is dropped, and counted as streamed
      if (pending.length > maxLine) {
        chars += pending.length
        pending = ''
      }
    },
    end() {
      if (pending) line(pending)
      pending = ''
    },
    usage: () => usage,
    chars: () => chars,
  }
}

/** Token counts from a provider's usage object, or null when it has none. */
export function tokensOf(usage) {
  const input = Number(usage?.prompt_tokens ?? usage?.input_tokens)
  const output = Number(usage?.completion_tokens ?? usage?.output_tokens)
  if (!Number.isFinite(input) && !Number.isFinite(output)) return null
  return { inputTokens: Number.isFinite(input) ? input : 0, outputTokens: Number.isFinite(output) ? output : 0 }
}

/** The input tokens a request of this many bytes may hold, at most (generous: 3 bytes a token). */
export const inputTokensOfBytes = (bytes) => Math.ceil(Math.max(0, bytes) / CONNECT_LIMITS.bytesPerInputToken)
/** The output tokens this many streamed characters are, at most (3 characters a token). */
export const outputTokensOfChars = (chars) => Math.ceil(Math.max(0, chars) / 3)

/**
 * @param {object} deps
 * @param {(surface: string) => Promise<{ model, baseUrl, provider } | null>} deps.bind   Cloud's openai-chat binding, or null
 * @param {(provider: string) => Promise<string|null>} deps.keyFor
 * @param {(call: { model, provider, inputTokens, outputTokens }) => number} deps.costOf   micros
 * @param {typeof fetch} [deps.fetch]
 */
export function createUpstream({ bind, keyFor, costOf, fetch = globalThis.fetch, connectMs = CONNECT_LIMITS.relayConnectMs, idleMs = CONNECT_LIMITS.relayIdleMs }) {
  /** What a request of this surface would cost at most: its input and output tokens at the bound model's price. */
  async function estimate({ surface, inputTokens, outputTokens }) {
    const route = await bind(surface)
    return route ? costOf({ model: route.model, provider: route.provider, inputTokens, outputTokens }) : 0
  }

  async function complete({ surface, request, stream, write, inputBytes = 0 }) {
    const route = await bind(surface)
    if (!route) throw fail('no_binding')
    const apiKey = await keyFor(route.provider)
    if (!apiKey) throw fail('no_key')
    const cost = (tokens) => costOf({ model: route.model, provider: route.provider, ...tokens })
    const controller = new AbortController()
    let timer = setTimeout(() => controller.abort(), connectMs)
    const quiet = () => {
      clearTimeout(timer)
      timer = setTimeout(() => controller.abort(), idleMs)
    }
    try {
      let response
      try {
        response = await fetch(`${String(route.baseUrl).replace(/\/+$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ ...request, model: route.model }),
          signal: controller.signal,
        })
      } catch {
        throw fail('upstream_unreachable')
      }
      if (!response.ok) throw fail(`http_${response.status}`)
      quiet()
      if (!stream) {
        let answer
        try {
          answer = await response.json()
        } catch {
          // the provider ran it and sent something unreadable: what was held is charged
          throw fail('upstream_unreadable', { costMicros: null })
        }
        const tokens = tokensOf(answer?.usage)
        return { model: route.model, ...(tokens || { inputTokens: 0, outputTokens: 0 }), costMicros: tokens ? cost(tokens) : 0, usageKnown: Boolean(tokens), response: { ...answer, model: `slatebox:${surface}` } }
      }
      const decoder = new TextDecoder()
      const reader = sseUsageReader()
      try {
        for await (const chunk of response.body) {
          quiet()
          const text = decoder.decode(chunk, { stream: true })
          reader.push(text)
          write(text)
        }
        reader.end()
      } catch {
        reader.end()
        const seen = tokensOf(reader.usage())
        const partial = seen ? cost(seen) : cost({ inputTokens: inputTokensOfBytes(inputBytes), outputTokens: outputTokensOfChars(reader.chars()) })
        throw fail('upstream_stream', { costMicros: partial })
      }
      const tokens = tokensOf(reader.usage())
      return { model: route.model, ...(tokens || { inputTokens: 0, outputTokens: outputTokensOfChars(reader.chars()) }), costMicros: tokens ? cost(tokens) : 0, usageKnown: Boolean(tokens), response: null }
    } finally {
      clearTimeout(timer)
    }
  }

  return { complete, estimate }
}
