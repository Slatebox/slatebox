// Every word a stored slate holds, seen or not: its notes, frames, connector labels, cards, and a workshop's text. For the
// administrator who decides on a report, and the check for blocked words. Never sent anywhere else. No Meteor.
const TEXT_KEYS = new Set(['text', 'title', 'name', 'label', 'description', 'body', 'note', 'notes', 'link', 'url', 'altText', 'caption', 'question', 'answer'])
const SKIP = new Set(['image', 'path', 'vectorPath', 'svg', 'id', 'fontFamily', 'styleOriginal'])
const MAX = 200_000

/** → the slate's words, one a line, each once, MAX characters at most. */
export function slateWords(slate) {
  const seen = new Set()
  let size = 0
  const add = (value) => {
    const text = value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    if (!text || text.startsWith('data:') || seen.has(text) || size > MAX) return
    seen.add(text)
    size += text.length
  }
  const walk = (value, depth) => {
    if (!value || typeof value !== 'object' || depth > 12 || size > MAX) return
    for (const [key, inner] of Object.entries(value)) {
      if (SKIP.has(key)) continue
      if (typeof inner === 'string') { if (TEXT_KEYS.has(key)) add(inner) } else walk(inner, depth + 1)
    }
  }
  if (typeof slate?.options?.name === 'string') add(slate.options.name)
  if (typeof slate?.options?.description === 'string') add(slate.options.description)
  for (const part of [slate?.nodes, slate?.nativeCanvasDrawing, slate?.boards, slate?.creative]) walk(part, 0)
  return [...seen].join('\n')
}

/**
 * The words of what agents suggested on a slate and nobody kept or discarded yet (agents/suggestions.mjs): every screen
 * draws them, so they are read with the slate. One that only the person who asked sees (onlyFor) is not: it may hold
 * another service's private text, and nobody else can have reported it.
 */
export function suggestedWords(actions) {
  const lines = new Set()
  for (const action of actions || []) {
    const waiting = action.onlyFor ? [] : (action.items || []).filter((item) => item.state === 'pending' && !['remove', 'unlink'].includes(item.kind))
    if (!waiting.length) continue
    const text = slateWords({ options: { description: action.message }, nodes: waiting.map((item) => item.node || item.changes || item.association) })
    for (const line of text.split('\n')) if (line) lines.add(line)
  }
  return [...lines].join('\n').slice(0, 10_000)
}
