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
//   'meta-responses'    Meta's Model API (api.meta.ai/v1), whose OpenAI-compatible Responses endpoint has the same
//                       web_search tool for Muse Ember, Spark and Wonder ($2.50 per 1,000 searches, metering/prices.mjs
//                       WEB_SEARCH_PRICES). It has no documented per-call search limit, so maxUses goes in the
//                       instructions and the output tokens bound the rest.
//   'anthropic-tool'    Anthropic's Messages API with its web search server tool
//   'openrouter-online' OpenRouter's web plugin (the model id with ':online')
export const SEARCH_MODES = Object.freeze(['openai-responses', 'meta-responses', 'anthropic-tool', 'openrouter-online'])
const RESPONSES_MODES = new Set(['openai-responses', 'meta-responses'])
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

/**
 * The pages a Responses reply cites (OpenAI's and Meta's alike): every url_citation annotation on an output_text part,
 * once per address, in the order first cited. → [{ url, title }]
 */
export function responsesCitations(json) {
  const seen = new Map()
  ;(Array.isArray(json?.output) ? json.output : [])
    .filter((item) => item?.type === 'message' && Array.isArray(item.content))
    .flatMap((item) => item.content)
    .flatMap((part) => (Array.isArray(part?.annotations) ? part.annotations : []))
    .filter((note) => note?.type === 'url_citation' && typeof note.url === 'string' && /^https?:\/\//i.test(note.url))
    .forEach((note) => { if (!seen.has(note.url)) seen.set(note.url, { url: note.url, title: typeof note.title === 'string' ? note.title : '' }) })
  return [...seen.values()]
}

// Pages in the order first cited, once per address, http(s) only.
const pages = (list) => {
  const seen = new Map()
  for (const { url, ...rest } of list) if (typeof url === 'string' && /^https?:\/\//i.test(url) && !seen.has(url)) seen.set(url, { url, ...rest })
  return [...seen.values()]
}
const words = (value) => (typeof value === 'string' ? value : '')

/** The pages an Anthropic reply cites (its text blocks' citations), with the words it quotes. → [{ url, title, quote }] */
export function anthropicCitations(json) {
  return pages((Array.isArray(json?.content) ? json.content : [])
    .flatMap((block) => (Array.isArray(block?.citations) ? block.citations : []))
    .map((c) => ({ url: c?.url, title: words(c?.title), quote: words(c?.cited_text) })))
}

/**
 * The pages a chat reply cites: OpenRouter's url_citation annotations on the message, or Perplexity's search_results
 * (or its older citations, a list of addresses). → [{ url, title }]
 */
export function chatCitations(json) {
  const notes = json?.choices?.[0]?.message?.annotations
  if (Array.isArray(notes) && notes.length) return pages(notes.map((n) => ({ url: n?.url_citation?.url, title: words(n?.url_citation?.title) })))
  if (Array.isArray(json?.search_results) && json.search_results.length) return pages(json.search_results.map((r) => ({ url: r?.url, title: words(r?.title) })))
  return pages((Array.isArray(json?.citations) ? json.citations : []).map((url) => ({ url, title: '' })))
}

/** How many web searches a Responses reply ran: its web_search_call output items (each one is billed). */
export function responsesSearches(json) {
  return (Array.isArray(json?.output) ? json.output : []).filter((item) => item?.type === 'web_search_call').length
}

/** How many web searches an Anthropic Messages reply ran (its web search server tool, each one billed). */
export function anthropicSearches(json) {
  const n = Number(json?.usage?.server_tool_use?.web_search_requests)
  return Number.isInteger(n) && n > 0 ? n : 0
}

/** The Responses search's limit, said in the instructions (neither OpenAI's nor Meta's web_search tool takes max_uses). */
export function searchLimitLine(maxUses) {
  return `Run at most ${maxUses} web ${maxUses === 1 ? 'search' : 'searches'} for this answer.`
}

// reasoningEffort: how hard a reasoning model thinks (AI control's binding for the surface, e.g. medium), sent as the
// Responses API's reasoning.effort or the chat API's reasoning_effort; none leaves the model's default. A reasoning
// model's thinking counts against maxTokens, so at its default effort a long answer can be cut off with no text.
function requestFor({ connection, system, user, maxTokens, search, maxUses, reasoningEffort = null }) {
  const base = String(connection.baseUrl).replace(/\/+$/, '')
  const anthropic = protocolOf(connection) === 'anthropic-messages'
  if (RESPONSES_MODES.has(search)) {
    const limited = Number.isInteger(maxUses) && maxUses > 0
    const instructions = limited ? `${system}\n\n${searchLimitLine(maxUses)}` : system
    return { url: `${base}/responses`, kind: 'responses', body: { model: connection.model, instructions, input: user, tools: [{ type: 'web_search' }], max_output_tokens: maxTokens, ...(reasoningEffort && { reasoning: { effort: reasoningEffort } }) } }
  }
  if (anthropic) {
    return {
      url: `${base}/messages`, kind: 'anthropic',
      body: { model: connection.model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }], ...(search === 'anthropic-tool' && { tools: [{ ...ANTHROPIC_WEB_SEARCH, ...(Number.isInteger(maxUses) && maxUses > 0 && { max_uses: maxUses }) }] }) },
    }
  }
  // OpenAI's own API: its thinking models refuse max_tokens and a temperature of their own, and every chat model it has
  // takes max_completion_tokens (scripts/ai-reasoning-effort.test.mjs)
  const limits = /^https:\/\/api\.openai\.com(\/|$)/i.test(base) ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens, temperature: 0 }
  const model = search === 'openrouter-online' && !String(connection.model).endsWith(':online') ? `${connection.model}:online` : connection.model
  return { url: `${base}/chat/completions`, kind: 'chat', body: { model, ...limits, ...(reasoningEffort && { reasoning_effort: reasoningEffort }), messages: [{ role: 'system', content: system }, { role: 'user', content: user }] } }
}

/**
 * plainChat({ connection, system, user, fetchImpl, timeoutMs, maxTokens, retries, search, maxUses, reasoningEffort })
 * -> { text, usage } (and, for a Responses search, citations, searches, incomplete) ; throws Error('HTTP 4xx: ...') with the key scrubbed. search:
 * one of SEARCH_MODES to answer with a live web search, or null (the model's own knowledge). maxUses: how many
 * searches the web search may run (default 3 on Anthropic's tool, its max_uses; a Responses search is told it in its
 * instructions; the public course research asks for 6 to 10). citations: the pages the reply cites, where the provider
 * returns them (always a list for a Responses search; left out of any other reply that has none); searches: the web searches it ran (metered per search, usage.webSearches); incomplete: the reply
 * stopped at the token limit (its text is what it wrote so far).
 */
export async function plainChat({ connection, system, user, fetchImpl = fetch, timeoutMs = 120000, maxTokens = 4096, retries = 1, search = null, maxUses = null, reasoningEffort = null }) {
  if (search !== null && !SEARCH_MODES.includes(search)) throw new Error(`Unknown web search mode ${search}.`)
  const { headers, query } = authFor(connection)
  const request = requestFor({ connection, system, user, maxTokens, search, maxUses, reasoningEffort })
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
      const out = { text: typeof text === 'string' ? text : '', usage: json?.usage ?? null }
      // Anthropic's web search tool bills per search too: its count is usage.server_tool_use.web_search_requests (edges B17)
      if (kind === 'anthropic') {
        const searches = anthropicSearches(json)
        const citations = anthropicCitations(json)
        return { ...out, ...(citations.length && { citations }), ...(searches && { searches }) }
      }
      if (kind !== 'responses') {
        const citations = chatCitations(json)
        return citations.length ? { ...out, citations } : out
      }
      return { ...out, citations: responsesCitations(json), searches: responsesSearches(json), incomplete: json?.status === 'incomplete' }
    } catch (error) {
      if (error === lastError && !retryable(error.status)) throw error
      lastError = error?.name === 'AbortError' ? new Error('The model did not answer in time.') : error
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error(scrubKey(lastError?.message || 'The request failed.', connection.apiKey))
}
