// The OpenAI-compatible message and tool shapes DeepInfra (and every OpenAI-compatible endpoint)
// takes. Which address, model and key a request uses comes from Admin → AI control.
//
// Pictures: a message that carries one is sent as OpenAI content parts (text and image_url, a
// picture as a data URL), the way the AI SDK's OpenAI-compatible path sends them, so a model that
// reads images sees the picture itself. A message without one stays plain text, exactly as before,
// so text-only models are asked the same way they always were. Whether the chosen model may read
// images at all is AI control's capability check (ai-settings-core.mjs capabilityGap), never here.

/** One image part (Anthropic base64/url image, OpenAI image_url, Responses input_image) as an OpenAI image_url part; null for anything else. */
export function toOpenAIImagePart(part) {
  if (!part || typeof part !== 'object') return null
  if (part.type === 'image_url') {
    const url = typeof part.image_url === 'string' ? part.image_url : part.image_url?.url
    if (typeof url !== 'string' || !url) return null
    const detail = typeof part.image_url === 'object' ? part.image_url.detail : undefined
    return { type: 'image_url', image_url: { url, ...(detail && { detail }) } }
  }
  if (part.type === 'input_image') {
    const url = typeof part.image_url === 'string' ? part.image_url : part.image_url?.url
    return typeof url === 'string' && url ? { type: 'image_url', image_url: { url } } : null
  }
  if (part.type === 'image') {
    const source = part.source
    if (source?.type === 'base64' && typeof source.data === 'string' && source.data) {
      return { type: 'image_url', image_url: { url: `data:${source.media_type || 'image/png'};base64,${source.data}` } }
    }
    if (source?.type === 'url' && typeof source.url === 'string' && source.url) return { type: 'image_url', image_url: { url: source.url } }
  }
  return null
}

/**
 * A message's content as OpenAI content parts when it carries a picture: the words around each
 * picture as text parts (flattened as before), each picture as an image_url part, in order. null
 * when it carries none (the caller keeps the plain text).
 */
export function deepInfraContentParts(content) {
  if (!Array.isArray(content) || !content.some((part) => toOpenAIImagePart(part))) return null
  const parts = []
  let words = []
  const flush = () => {
    const text = flattenDeepInfraContent(words)
    if (text) parts.push({ type: 'text', text })
    words = []
  }
  for (const part of content) {
    const image = toOpenAIImagePart(part)
    if (!image) {
      words.push(part)
      continue
    }
    flush()
    parts.push(image)
  }
  flush()
  return parts
}

const asParts = (content) => (Array.isArray(content) ? content : content ? [{ type: 'text', text: content }] : [])

export function flattenDeepInfraContent(content) {
  if (content == null) return ''
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return JSON.stringify(content)

  return content
    .map((part) => {
      if (typeof part === 'string') return part
      if (part?.type === 'text') return part.text || ''
      if (part?.type === 'tool_use') {
        return `Previous ${part.name || 'tool'} result: ${JSON.stringify(
          part.input || {}
        )}`
      }
      if (part?.type === 'tool_result') {
        return `Tool result: ${flattenDeepInfraContent(part.content)}`
      }
      return JSON.stringify(part)
    })
    .filter(Boolean)
    .join('\n')
}

export function normalizeDeepInfraMessages(prompts = [], system = '') {
  const embeddedSystem = prompts
    .filter((prompt) => prompt?.role === 'system')
    .map((prompt) => flattenDeepInfraContent(prompt?.content))
    .filter(Boolean)
  const systemContent = [system, ...embeddedSystem].filter(Boolean).join('\n\n')

  const messages = prompts
    .filter((prompt) => prompt?.role !== 'system')
    .map((prompt) => ({
      role: prompt?.role === 'assistant' ? 'assistant' : 'user',
      // a picture goes as an image part (only the person's side ever shows one); words stay text
      content: (prompt?.role !== 'assistant' && deepInfraContentParts(prompt?.content)) || flattenDeepInfraContent(prompt?.content),
    }))
    .filter((prompt) => prompt.content)

  if (systemContent) {
    const firstUserMessage = messages.find((message) => message.role === 'user')
    if (firstUserMessage && Array.isArray(firstUserMessage.content)) {
      firstUserMessage.content = [{ type: 'text', text: systemContent }, ...firstUserMessage.content]
    } else if (firstUserMessage) {
      firstUserMessage.content = `${systemContent}\n\n${firstUserMessage.content}`
    } else {
      messages.unshift({ role: 'user', content: systemContent })
    }
  }

  if (!messages.length) {
    // Malformed history replays (e.g. {type:'text'} parts without `text`)
    // flattened to nothing, producing messages:[] which every OpenAI-compatible
    // endpoint rejects with a chat-template 400 ("template error: list object
    // has no element 0"). Keep a placeholder so a degraded run can proceed
    // instead of burning retries + fallback + crash risk.
    const placeholder = prompts
      .filter((p) => p?.role !== 'system')
      .map(() => '[no textual content]')
    if (placeholder.length) {
      messages.push({ role: 'user', content: placeholder.join('\n\n') })
    }
  }

  return messages.reduce((merged, message) => {
    const previous = merged[merged.length - 1]
    if (previous?.role === message.role && (Array.isArray(previous.content) || Array.isArray(message.content))) {
      previous.content = [...asParts(previous.content), ...asParts(message.content)]
    } else if (previous?.role === message.role) {
      previous.content = `${previous.content}\n\n${message.content}`
    } else {
      merged.push(message)
    }
    return merged
  }, [])
}

export function toDeepInfraTools(functions = []) {
  return functions.map((definition) => ({
    type: 'function',
    function: {
      name: definition.name,
      description: definition.description,
      parameters: definition.parameters,
    },
  }))
}

export function toDeepInfraToolChoice(functionCall) {
  if (!functionCall?.name) return undefined
  return {
    type: 'function',
    function: { name: functionCall.name },
  }
}

export function getDeepInfraToolArguments(message) {
  return (
    message?.tool_calls?.[0]?.function?.arguments ||
    message?.function_call?.arguments ||
    message?.content
  )
}
