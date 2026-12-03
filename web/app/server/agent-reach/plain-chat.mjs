// One plain chat request to a model connection as AI control describes it ({type, baseUrl,
// apiKey, model}): no tools, a system message and a question, the answer as text. The wire shape
// follows the provider's protocol (connection-request.mjs): anthropic-messages, or an
// OpenAI-compatible chat. Used by the share-of-voice job and the pick-rate eval. A key never
// appears in an error: not the key, and not a provider's masked echo of it.
import { authFor, protocolOf, withQuery } from '../methods/ai/connection-request.mjs'

export function scrubKey(message, key) {
  const text = key ? String(message).split(key).join('[key]') : String(message)
  return text.replace(/\b(?:sk|rk|pk|key)[-_][A-Za-z0-9*_-]{4,}/gi, '[key]').replace(/(API key provided:)\s*\S+/i, '$1 [key]')
}

const retryable = (status) => status === 429 || status >= 500

// Answering with a live web search, where the provider offers it (sov-core searchModeOf decides
// from the provider AI control holds, never from a list of models):
//   'openai-responses'  OpenAI's Responses API with its web_search tool
//   'anthropic-tool'    Anthropic's Messages API with its web search server tool
//   'openrouter-online' OpenRouter's web plugin (the model id with ':online')
export const SEARCH_MODES = Object.freeze(['openai-responses', 'anthropic-tool', 'openrouter-online'])
export const ANTHROPIC_WEB_SEARCH = Object.freeze({ type: 'web_search_20250305', name: 'web_search', max_uses: 3 })

// The answer's text from an OpenAI Responses reply: output_text where it is given, else every
// output_text part of every message in output.
export function responsesText(json) {
  if (typeof json?.output_text === 'string') return json.output_text
  return (Array.isArray(json?.output) ? json.output : [])
    .filter((item) => item?.type === 'message')
    .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
    .filter((part) => part?.type === 'output_text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('')
}

function requestFor({ connection, system, user, maxTokens, search, maxUses }) {
  const base = String(connection.baseUrl).replace(/\/+$/, '')
  const anthropic = protocolOf(connection) === 'anthropic-messages'
  if (search === 'openai-responses') {
    return { url: `${base}/responses`, kind: 'responses', body: { model: connection.model, instructions: system, input: user, tools: [{ type: 'web_search' }], max_output_tokens: maxTokens } }
  }
  if (anthropic) {
    return {
      url: `${base}/messages`, kind: 'anthropic',
      body: { model: connection.model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }], ...(search === 'anthropic-tool' && { tools: [{ ...ANTHROPIC_WEB_SEARCH, ...(Number.isInteger(maxUses) && maxUses > 0 && { max_uses: maxUses }) }] }) },
    }
  }
  const model = search === 'openrouter-online' && !String(connection.model).endsWith(':online') ? `${connection.model}:online` : connection.model
  return { url: `${base}/chat/completions`, kind: 'chat', body: { model, max_tokens: maxTokens, temperature: 0, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] } }
}

/**
 * plainChat({ connection, system, user, fetchImpl, timeoutMs, maxTokens, retries, search, maxUses })
 * -> { text, usage } ; throws Error('HTTP 4xx: ...') with the key scrubbed. search: one of
 * SEARCH_MODES to answer with a live web search, or null (the model's own knowledge). maxUses: how many
 * searches Anthropic's web search tool may run (default 3; the public course research asks for 6 to 10).
 */
export async function plainChat({ connection, system, user, fetchImpl = fetch, timeoutMs = 120000, maxTokens = 4096, retries = 1, search = null, maxUses = null }) {
  if (search !== null && !SEARCH_MODES.includes(search)) throw new Error(`Unknown web search mode ${search}.`)
  const { headers, query } = authFor(connection)
  const request = requestFor({ connection, system, user, maxTokens, search, maxUses })
  const { body, kind } = request
  const url = withQuery(request.url, query)
  let lastError = null
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: controller.signal })
      const json = await response.json().catch(() => null)
      if (!response.ok) {
        const reason = json?.error?.message ?? (typeof json?.error === 'string' ? json.error : '')
        lastError = new Error(scrubKey(`HTTP ${response.status}${reason ? ': ' + String(reason).slice(0, 160) : ''}`, connection.apiKey))
        lastError.status = response.status
        if (retryable(response.status)) continue
        throw lastError
      }
      const text = kind === 'responses'
        ? responsesText(json)
        : kind === 'anthropic'
          ? (json?.content || []).filter((c) => c?.type === 'text').map((c) => c.text).join('')
          : json?.choices?.[0]?.message?.content ?? ''
      return { text: typeof text === 'string' ? text : '', usage: json?.usage ?? null }
    } catch (error) {
      if (error === lastError && !retryable(error.status)) throw error
      lastError = error?.name === 'AbortError' ? new Error('The model did not answer in time.') : error
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error(scrubKey(lastError?.message || 'The request failed.', connection.apiKey))
}
