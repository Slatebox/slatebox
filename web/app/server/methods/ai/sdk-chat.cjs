const { createRequire } = require('node:module')
const { join } = require('node:path')
const { flattenDeepInfraContent } = require('./deepinfra.mjs')
const { heldFile } = require('./held-file.mjs')

// The Meteor module loader does not resolve ESM-only package export subpaths.
// Load the pinned server dependencies through Node's native package resolver.
const load = createRequire(typeof __meteor_bootstrap__ === 'undefined'
  ? __filename : join(__meteor_bootstrap__.serverDir, 'npm', 'package.json'))
const { generateText, jsonSchema, tool } = load('ai')
const { createOpenAICompatible } = load('@ai-sdk/openai-compatible')
const { createAnthropic } = load('@ai-sdk/anthropic')

// What a drawing kept without words was called with: its arguments themselves, or (rows from before 2026-12-24) the request's
// own wrapping of them, { content: [], arguments: "<text>" }. null: cut off or unreadable.
function keptArguments(kept) {
  let args = typeof kept?.arguments === 'string' ? kept.arguments : kept
  if (typeof args === 'string') try { args = JSON.parse(args) } catch { return null }
  return args && typeof args === 'object' && !Array.isArray(args) && Object.keys(args).some((key) => key !== 'content') ? args : null
}

// The existing canvas assistant stores Anthropic-format tool exchanges and images.
// Convert that history to SDK messages without executing the historical tools.
function sdkMessages(prompts) {
  const result = [], toolNames = new Map()
  for (const message of prompts) {
    if (message.role === 'system') continue
    // A drawing kept as its arguments alone (processConversation.js, on every route but Anthropic's and DeepInfra's): the
    // call it was, and that it arrived. Sent as it is, the SDK refuses the whole request and no later turn goes out.
    if (message.role === 'assistant' && message.content == null) {
      const input = keptArguments(message.function_call)
      if (!input) continue
      const call = { toolCallId: `kept_${result.length}`, toolName: 'respond' }
      result.push({ role: 'assistant', content: [{ type: 'tool-call', ...call, input }] },
        { role: 'tool', content: [{ type: 'tool-result', ...call, output: { type: 'text', value: 'Received' } }] })
      continue
    }
    if (!Array.isArray(message.content)) {
      result.push({ role: message.role, content: message.content })
      continue
    }
    let parts = []
    function flush() {
      if (parts.length) result.push({ role: message.role, content: parts })
      parts = []
    }
    for (const part of message.content) {
      if (typeof part === 'string') parts.push({ type: 'text', text: part })
      else if (part.type === 'tool_use') {
        toolNames.set(part.id, part.name)
        parts.push({ type: 'tool-call', toolCallId: part.id, toolName: part.name, input: part.input })
      } else if (part.type === 'tool_result' && toolNames.has(part.tool_use_id)) {
        flush()
        result.push({ role: 'tool', content: [{ type: 'tool-result', toolCallId: part.tool_use_id,
          toolName: toolNames.get(part.tool_use_id), output: { type: 'text', value: flattenDeepInfraContent(part.content) } }] })
      } else if (part.type === 'image' && part.source?.type === 'base64') {
        parts.push({ type: 'file', data: heldFile(part.source.data), mediaType: part.source.media_type })
      } else if (part.type === 'document' && part.source?.type === 'base64') {
        // a PDF read whole (picture or document to diagram): a file part, never its base64 as text
        parts.push({ type: 'file', data: heldFile(part.source.data), mediaType: part.source.media_type })
      } else if (part.type === 'image_url') {
        parts.push({ type: 'file', data: new URL(part.image_url.url), mediaType: 'image' })
      } else {
        const text = flattenDeepInfraContent([part])
        if (text) parts.push({ type: 'text', text })
      }
    }
    flush()
  }
  return result
}

// headers and queryParams: an administrator's provider's extra headers and where its key goes
// when it is not a bearer key (connection-request.mjs); never set for the built-in types.
/** An OpenAI-style request body with a reasoning model's effort put in (and no max_tokens or temperature beside it). */
function withReasoning(args, body) {
  if (typeof body.reasoning_effort !== 'string') return args
  const { max_tokens: ignored, temperature: unused, ...rest } = args
  return { ...rest, reasoning_effort: body.reasoning_effort, ...(body.max_completion_tokens && { max_completion_tokens: body.max_completion_tokens }) }
}

async function sdkChatRequest({ provider, endpoint, apiKey, body, functions, signal, local, fetcher, headers, queryParams }) {
  const anthropic = provider === 'anthropic'
  // the Anthropic SDK falls back to the server's ANTHROPIC_API_KEY when no key is given: a
  // request that brought no key of its own must not be paid with the platform's
  if (anthropic && !apiKey) throw new Error('No Anthropic key was given for this request.')
  // a reasoning model's effort (AI control): sent as reasoning_effort, its cap as max_completion_tokens, no temperature
  const reasoning = !anthropic && typeof body.reasoning_effort === 'string' ? body.reasoning_effort : null
  const baseURL = endpoint.replace(anthropic ? /\/messages$/ : /\/chat\/completions$/, '')
  const fetch = local ? (url, init) => (fetcher || globalThis.fetch)(url, { ...init, redirect: 'error' }) : fetcher
  const model = anthropic
    ? createAnthropic({ apiKey, baseURL, fetch, headers: { 'anthropic-beta': 'output-128k-2025-02-19' } })(body.model)
    : createOpenAICompatible({ name: provider, baseURL, apiKey: apiKey || undefined, fetch,
      ...(headers && Object.keys(headers).length && { headers }), ...(queryParams && Object.keys(queryParams).length && { queryParams }),
      // structured output (response_format json_schema, req.js responseFormat) goes on the wire as the provider takes it
      transformRequestBody: body.user || reasoning || body.response_format
        ? args => withReasoning({ ...args, ...(body.user && { user: body.user }), ...(body.response_format && { response_format: body.response_format }) }, body)
        : undefined })(body.model)
  // an answer as structured output is the JSON itself: no tools beside it
  const tools = Object.fromEntries((anthropic || !body.response_format ? functions || [] : []).map(def => [def.name,
    tool({ description: def.description, inputSchema: jsonSchema(def.parameters) })]))
  const chosen = body.tool_choice?.function?.name || body.tool_choice?.name || body.function_call?.name
  // a named tool; required (some tool, for an endpoint with no named form); auto as sent (for an
  // endpoint that refuses anything else); otherwise the SDK's default
  const offered = Object.keys(tools).length > 0
  let toolChoice
  if (chosen && tools[chosen]) toolChoice = { type: 'tool', toolName: chosen }
  else if (offered && (body.tool_choice === 'required' || body.tool_choice === 'auto')) toolChoice = body.tool_choice
  const instructions = [body.system, ...body.messages.filter(m => m.role === 'system').map(m => flattenDeepInfraContent(m.content))].filter(Boolean).join('\n\n')
  const response = await generateText({
    model, instructions: instructions || undefined, messages: sdkMessages(body.messages),
    tools, toolChoice,
    maxOutputTokens: reasoning ? undefined : body.max_tokens, temperature: reasoning ? undefined : body.temperature, abortSignal: signal,
    experimental_download: async files => files.map(() => null),
    maxRetries: 0, include: { responseBody: true },
  })
  return response.response.body
}

exports.sdkChatRequest = sdkChatRequest
exports.withReasoning = withReasoning
