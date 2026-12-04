// Ask Slatebox's export rows (conversational parity, unit 3): everything the Export dialog does, said in
// plain words in the chat. Rows as chat-intents/index.mjs reads them: match(text, ctx) -> { args, actionId?,
// mcpTool? } | null. Each row names the registry action its card calls (the same one MCP, exec and
// /api/v1 call) and the MCP tool an outside agent uses for it.
//   "export to Canva", "save to Google Drive", "save as a Google Doc", "make Google Slides", "send to Gamma"
//       -> the Save to card (the Export dialog's own card for that entry); its button runs on the person's click
//   "download as PDF", "export as PNG", "download as PowerPoint", "save as draw.io"
//       -> the Download card (format chips, Download)
//   "give me the Mermaid" -> the Mermaid card (the text, Copy, Download)
//   "make an embed", "embed code" -> the Embed card (the code, Copy; says so when the slate is private)
// Where a slate is saved to is never a vendor list here: the words after "to" go to the Save to card,
// which finds them among the slate's Save to entries (places.list export.saveTo, by their own names).
// "make ..." is read as a Save to only when it names one of those entries (registered by the enterprise
// code from its gallery data: registerSaveToNames); anything else ("make a flowchart") is left to the drawing.
// Pure: no Meteor, no React, so the tests drive it directly.

// The built-in files, in the Download card's order. pptx is the slate's presentation (exports.presentation);
// every other is the slate itself (exports.slate).
export const DOWNLOAD_FORMATS = Object.freeze([
  Object.freeze({ id: 'pdf', label: 'PDF', action: 'exports.slate', tool: 'export_slate' }),
  Object.freeze({ id: 'png', label: 'PNG', action: 'exports.slate', tool: 'export_slate' }),
  Object.freeze({ id: 'svg', label: 'SVG', action: 'exports.slate', tool: 'export_slate' }),
  Object.freeze({ id: 'pptx', label: 'PowerPoint', action: 'exports.presentation', tool: 'export_presentation' }),
  Object.freeze({ id: 'excalidraw', label: 'Excalidraw', action: 'exports.slate', tool: 'export_slate' }),
  Object.freeze({ id: 'drawio', label: 'draw.io', action: 'exports.slate', tool: 'export_slate' }),
  Object.freeze({ id: 'mermaid', label: 'Mermaid', action: 'exports.slate', tool: 'export_slate' }),
])
export const DOWNLOAD_FORMAT_IDS = Object.freeze(DOWNLOAD_FORMATS.map((f) => f.id))

// A format in words ("PowerPoint", "a picture", "draw.io"): its id, or null.
const FORMAT_WORDS = [
  ['pdf', /\bpdfs?\b/i],
  ['png', /\b(?:png|jpe?g|image|picture|screenshot)\b/i],
  ['svg', /\bsvg\b/i],
  ['pptx', /\b(?:power\s*point|pptx?|keynote)\b/i],
  ['excalidraw', /\bexcalidraw\b/i],
  ['drawio', /\b(?:draw\s*\.?\s*io|diagrams\.net)\b/i],
  ['mermaid', /\bmermaid\b/i],
]
export function formatOf(words) {
  const text = String(words ?? '')
  for (const [id, re] of FORMAT_WORDS) if (re.test(text)) return id
  return null
}

/** The Download card's call for one format: { action, input } (the registry action the person's click runs). */
export function downloadCall(format, shareId) {
  const found = DOWNLOAD_FORMATS.find((f) => f.id === format)
  if (!found) return null
  return { action: found.action, input: { shareId, format: found.id }, tool: found.tool }
}

// ---------- the Save to entries' names (enterprise code registers them; none where it does not run) ----------

let saveToNames = []
const nameWords = (text) => String(text ?? '').toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
  .filter((w) => w && !['a', 'an', 'the', 'my', 'our', 'some', 'of', 'this', 'it', 'from', 'for', 'version', 'copy'].includes(w))
  .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
/** The Save to entries' names (labels such as "Canva design", "Google Docs"), from the enterprise gallery data. */
export function registerSaveToNames(names) {
  saveToNames = (Array.isArray(names) ? names : []).filter((n) => typeof n === 'string' && n.trim()).map((n) => nameWords(n)).filter((w) => w.length)
}
/** Whether the words name a Save to entry: every word of one entry's name is among them. */
export function namesSaveTo(words, names = saveToNames) {
  const said = new Set(nameWords(words))
  return names.some((name) => name.every((w) => said.has(w)))
}

// ---------- the rows ----------

const MAX_WORDS = 14
const short = (message) => message.split(/\s+/).length <= MAX_WORDS
const clean = (message) => String(message ?? '').trim().replace(/\s+/g, ' ').replace(/[.!?]+$/, '')
const lead = String.raw`^(?:(?:please|ok(?:ay)?|now|hey|so)[,\s]+)?(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?(?:i\s+(?:want|need|would\s+like)\s+to\s+|i(?:'|’)?d\s+like\s+to\s+|let(?:'|’)?s\s+)?`
const what = String.raw`(?:(?:this|that|the|my|our)\s+(?:slate|board|diagram|drawing|canvas|whiteboard)|this|it|the\s+slate|everything)?`
const re = (body) => new RegExp(lead + body + '$', 'i')

// "give me the Mermaid", "show this as Mermaid", "copy as mermaid", "export as mermaid", "mermaid code"
const MERMAID = [
  re(String.raw`(?:give|show|send|get)\s+(?:me\s+)?(?:the\s+|a\s+)?(?:${what}\s+)?(?:as\s+|in\s+)?mermaid(?:\s+(?:code|text|diagram|version|markdown|source))?(?:\s+(?:of|for)\s+${what})?`),
  re(String.raw`(?:copy|export|save|download|convert|turn|write)\s+${what}\s*(?:as|to|into|in)\s+(?:a\s+)?mermaid(?:\s+(?:code|text|diagram|file))?`),
  re(String.raw`(?:what(?:'|’)?s|what\s+is)\s+(?:the\s+)?mermaid(?:\s+(?:code|text))?(?:\s+(?:of|for)\s+${what})?`),
  /^mermaid(?:\s+(?:code|text|please|version))*$/i,
]

// "make an embed", "embed code", "embed this slate", "how do I embed this"
const EMBED = [
  re(String.raw`(?:make|create|get|give|show|generate|copy)\s+(?:me\s+)?(?:an?\s+|the\s+)?(?:embed|embedding|iframe)(?:\s+(?:code|snippet|link|html))?(?:\s+(?:of|for)\s+${what})?`),
  re(String.raw`embed\s+${what}(?:\s+(?:in|on|into)\s+(?:a|my|our)\s+(?:site|website|page|web\s+page|wiki|doc|blog|notion|confluence))?`),
  /^(?:how\s+(?:do|can)\s+i\s+embed|embed\s+code)\b.{0,40}$/i,
]

// "download as PDF", "export as PNG", "save it as PowerPoint", "download", "export to SVG", "give me a PDF"
const DOWNLOAD_VERB = re(String.raw`(?:download|export|save|get|give\s+me|send\s+me|make)\s+(?:me\s+)?${what}\s*(?:(?:as|to|in|into)\s+)?(?:an?\s+)?(.*?)(?:\s+(?:file|version|copy))?`)
const DOWNLOAD_ONLY = re(String.raw`download\s*${what}`)

// "export to Canva", "save this to Google Drive", "send it to Gamma", "put it in my Drive"
const SAVE_TO = re(String.raw`(?:export|save|send|put|copy|push|upload|publish)\s+${what}\s*(?:to|into|in|on|onto)\s+(.+?)`)
// "save as a Google Doc", "export as Google Slides"
const SAVE_AS = re(String.raw`(?:export|save|send)\s+${what}\s*as\s+(.+?)`)
// "make Google Slides", "create a Canva design from this", "turn this into a Google Doc"
const MAKE = re(String.raw`(?:make|create|turn\s+${what}\s+into|convert\s+${what}\s+(?:to|into))\s+(.+?)`)

const firstMatch = (patterns, message) => patterns.some((p) => p.test(message))

export const EXPORT_ROWS = Object.freeze([
  Object.freeze({
    intent: 'export.mermaid',
    actionId: 'slates.exportMermaid',
    card: 'mermaid',
    mcpTool: 'export_mermaid',
    reply: () => EXPORT_WORDS.mermaid,
    match(message) {
      const text = clean(message)
      return short(text) && firstMatch(MERMAID, text) ? { args: {} } : null
    },
  }),
  Object.freeze({
    intent: 'export.embed',
    actionId: 'embeds.get',
    card: 'embed',
    mcpTool: 'get_embed',
    reply: () => EXPORT_WORDS.embed,
    match(message) {
      const text = clean(message)
      return short(text) && firstMatch(EMBED, text) ? { args: {} } : null
    },
  }),
  Object.freeze({
    intent: 'export.download',
    // pptx is the slate's presentation: downloadCall sends it to exports.presentation (export_presentation).
    actionId: 'exports.slate',
    card: 'download',
    mcpTool: 'export_slate',
    reply: (args) => EXPORT_WORDS.download(args?.format || null),
    match(message) {
      const text = clean(message)
      if (!short(text)) return null
      if (DOWNLOAD_ONLY.test(text)) return { args: { format: null } }
      const m = DOWNLOAD_VERB.exec(text)
      if (!m) return null
      const rest = m[1] || ''
      const format = formatOf(rest)
      // only a format, said plainly ("as a PDF", "PowerPoint file"): never "a launch plan as a PDF"
      if (!format || nameWords(rest).length > 3) return null
      // PowerPoint is the slate's presentation: its own action and tool (exports.presentation, export_presentation).
      const call = downloadCall(format, null)
      return { args: { format }, actionId: call.action, mcpTool: call.tool }
    },
  }),
  Object.freeze({
    intent: 'export.saveTo',
    actionId: 'places.saveTo',
    card: 'save-to',
    // The card's button runs the entry's own action on the person's click (slates.saveToCanva, google.*), or
    // Approve on a Gamma card: the agent never sends anything out.
    personOnly: true,
    personOnlyReason: 'Saving into a tool outside Slatebox runs only on the person\'s own click on its card.',
    mcpTool: 'save_to',
    reply: (args) => EXPORT_WORDS.saveTo(args?.to || 'that tool'),
    match(message, ctx = {}) {
      const text = clean(message)
      if (!short(text)) return null
      const m = SAVE_TO.exec(text) || SAVE_AS.exec(text)
      if (m) {
        const to = m[1].trim()
        if (!to || formatOf(to)) return null
        return { args: { to: to.slice(0, 80) } }
      }
      const made = MAKE.exec(text)
      if (made && namesSaveTo(made[1], ctx?.saveToNames ? ctx.saveToNames.map(nameWords) : saveToNames)) return { args: { to: made[1].trim().slice(0, 80) } }
      return null
    },
  }),
])

// What Slatebox says above each card.
export const EXPORT_WORDS = Object.freeze({
  saveTo: (to) => `Here is what saving to ${to} sends and where it lands. Nothing leaves Slatebox until you choose to send it.`,
  download: (format) => (format ? `Here is the ${DOWNLOAD_FORMATS.find((f) => f.id === format)?.label || format} download.` : 'Pick a format, then Download.'),
  mermaid: 'Here is this slate as Mermaid. Copy it into docs or code.',
  embed: 'Here is the embed code for this slate.',
  noSaveTo: 'Saving to other tools isn\'t offered on this server. You can download the slate instead.',
})

/** The words above an export row's card. */
export function exportReply(intent, args = {}) {
  if (intent === 'export.saveTo') return EXPORT_WORDS.saveTo(args?.to || 'that tool')
  if (intent === 'export.download') return EXPORT_WORDS.download(args?.format || null)
  if (intent === 'export.mermaid') return EXPORT_WORDS.mermaid
  if (intent === 'export.embed') return EXPORT_WORDS.embed
  return null
}

// ---------- the Embed card's state ----------

// Why a slate does not embed, in the card's words (the server's own reason when it gives one).
export const EMBED_WORDS = Object.freeze({
  private: 'This slate is private, so it does not embed. Turn on a view-only link in Share (or make it public), then ask again.',
  unlisted: 'This slate\'s address does not open on its own. Turn on a view-only link in Share and embed that link.',
  editable: 'This slate\'s link lets people edit, so it does not embed. Make a view-only link in Share and embed that.',
  other: 'This slate does not embed yet. Turn on a view-only link in Share, then ask again.',
})

/**
 * What the Embed card shows: { kind: 'code', html, url } from embeds.get's answer, or { kind: 'refused',
 * reason, message } for a private slate (known before asking) or a refusal (not_embeddable says why).
 */
export function embedState({ visibility = null, answer = null, error = null } = {}) {
  if (visibility === 'private' && !answer) return { kind: 'refused', reason: 'private', message: EMBED_WORDS.private }
  if (answer && typeof answer.html === 'string' && answer.html) return { kind: 'code', html: answer.html, url: typeof answer.url === 'string' ? answer.url : null }
  const reason = error?.details?.reason || (error?.error === 'not_found' && visibility === 'unlisted' ? 'unlisted' : null)
  const known = reason && EMBED_WORDS[reason] ? reason : 'other'
  return { kind: 'refused', reason: known, message: reason === 'unlisted' && error?.details?.link ? `${EMBED_WORDS.unlisted.split('.')[0]}. Embed its view-only link instead: ${error.details.link}` : (error?.error === 'not_embeddable' && error?.reason) || EMBED_WORDS[known] }
}
