// Ask Slatebox's export rows (conversational parity, unit 3): everything the Export dialog does, said in
// plain words in the chat. Rows as chat-intents/index.mjs reads them: match(text, ctx) -> { args, actionId?,
// mcpTool? } | null. Each row names the registry action its card calls (the same one MCP, exec and
// /api/v1 call) and the MCP tool an outside agent uses for it.
//   "export to Canva", "save to Google Drive", "save as a Google Doc", "make Google Slides", "send to Gamma"
//       -> the Save to card (the Export dialog's own card for that entry); its button runs on the person's click
//   "download as PDF", "export as PNG", "download as PowerPoint", "save as draw.io"
//       -> the Download card (format chips, Download)
//   "a PowerPoint I can edit", "SVG for design tools", "copy this for a design tool", "a PNG with a clear background",
//   "the selected notes as a PNG", "a PDF on A2"
//       -> the same card, on that kind of the file (askedOf): the Export dialog's own kinds; a kind the file does not
//          come in ("an editable PDF") is said on the card, never dropped (unmetKinds)
//   "make a TikTok of this", "download as MP4" -> the Video card (opens Save as video (MP4), in the shape the words ask for)
//   "give me the Mermaid" -> the Mermaid card (the text, Copy, Download)
//   "make an embed", "embed code" -> the Embed card (the code, Copy; says so when the slate is private)
// Where a slate is saved to is never a vendor list here: the words after "to" go to the Save to card,
// which finds them among the slate's Save to entries (places.list export.saveTo, by their own names).
// "make ..." is read as a Save to only when it names one of those entries (registered by the enterprise
// code from its gallery data: registerSaveToNames); anything else ("make a flowchart") is left to the drawing.
// Pure: no Meteor, no React, so the tests drive it directly.
import { resolveVendor } from './words.mjs'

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

// What a file is asked to be, said beside its format: a kind the Export dialog has too. Each is read, then taken
// out of the words, so what is left names the file alone ("a PNG with a clear background" is "a PNG").
const DESIGN_TOOL = String.raw`(?:(?:an?|my|our)\s+)?(?:design\s+(?:tools?|apps?|programs?)|figma|illustrator|affinity|inkscape|sketch)`
const PAPER = String.raw`(a[1-4]|18\s*(?:x|by|×)\s*24|24\s*(?:x|by|×)\s*36)(?:\s*(?:in|inch(?:es)?))?`
const ASKED = [
  ['editable', new RegExp(String.raw`\s+(?:for|(?:to|(?:that\s+)?(?:i|we)\s+can)\s+(?:edit|open|use)\s+in)\s+${DESIGN_TOOL}\b`, 'i')],
  ['editable', /\s+with\s+editable\s+(?:notes|shapes|text)\b/i],
  ['editable', /\s+(?:(?:that|which|so)\s+)?(?:i|we)\s+can\s+(?:(?:still|keep)\s+)?edit(?:ing)?$/i],
  ['editable', /\beditable\s+(?=\S)/i],
  ['clear', /\s+(?:with|on)\s+(?:an?\s+)?(?:clear|transparent|no)\s+background\b/i],
  ['clear', /\b(?:clear|transparent)\s+(?=(?:png|image|picture)\b)/i],
  ['selected', /\b(?:only\s+)?(?:the\s+|my\s+)?(?:selected\s+notes?|selection)\b(?:\s+only)?/i, 'this'],
  ['paper', new RegExp(String.raw`\s+(?:on|in|at)\s+(?:an?\s+)?${PAPER}(?:\s+(?:paper|page|sheet|poster|size))?\b`, 'i')],
  ['paper', new RegExp(String.raw`\b${PAPER}\s+(?=(?:pdf|poster\s+pdf)\b)`, 'i')],
]
/** The kinds said beside a format, and the words without them: { words, editable?, clear?, selected?, paper? }. */
export function askedOf(said) {
  const out = { words: said }
  for (const [kind, words, left = ''] of ASKED) {
    const m = words.exec(out.words)
    if (!m) continue
    out[kind] = kind === 'paper' ? m[1].toLowerCase().replace(/\s*(?:x|by|×)\s*/, 'x') : true
    out.words = out.words.replace(words, left).trim()
  }
  return out
}
const KINDS = { pptx: ['editable'], svg: ['editable', 'selected'], png: ['clear', 'selected'], pdf: ['paper', 'selected'] }
const ALL_KINDS = ['editable', 'clear', 'selected', 'paper']
/** Whether a format comes in a kind (the Download card's boxes). */
export const comesIn = (format, kind) => Boolean(KINDS[format]?.includes(kind))
/** Every kind that was asked for, whatever the format: the card says which of them the file cannot be. */
const kindsAsked = (asked) => Object.fromEntries(ALL_KINDS.filter((k) => asked[k]).map((k) => [k, asked[k]]))
const labelOf = (format) => DOWNLOAD_FORMATS.find((f) => f.id === format)?.label || 'file'
const UNMET = {
  editable: (format) => (['pdf', 'png'].includes(format) ? `A ${labelOf(format)} cannot be edited. For a file you can edit, pick PowerPoint (Editable notes) or SVG (For design tools).` : null),
  clear: () => 'Only a PNG can have a clear background.',
  selected: (format) => `The ${labelOf(format)} file has the whole slate. For the selected notes only, pick PDF, PNG or SVG.`,
  paper: () => 'Only a PDF comes on a paper size.',
}
/** What was asked for that this format cannot be, in the Download card's words. */
export const unmetKinds = (format, asked = {}) => (labelOf(format) === 'file' ? [] : ALL_KINDS.filter((k) => asked?.[k] && !comesIn(format, k)).map((k) => UNMET[k](format)).filter(Boolean))
/** Only the kinds this format comes in. */
const kindsFor = (format, asked) => Object.fromEntries((KINDS[format] || []).filter((k) => asked[k]).map((k) => [k, asked[k]]))

/**
 * The Download card's call for one format: { action, input } (the registry action the person's click runs), or
 * { draw } for a kind only the open slate can be drawn as (a design SVG, a PNG on a clear background, a poster PDF, the
 * selected notes only). asked.whole: the whole slate was asked for, so a design's PDF is not its pages alone.
 */
export function downloadCall(format, shareId, asked = {}) {
  const found = DOWNLOAD_FORMATS.find((f) => f.id === format)
  if (!found) return null
  const kinds = kindsFor(format, asked)
  if (format === 'pptx' && kinds.editable) return { action: 'slates.editablePowerPoint', input: { shareId }, tool: 'export_infographic' }
  if (kinds.paper === 'a4' && !kinds.selected) return { action: found.action, input: { shareId, format, paper: 'a4' }, tool: found.tool }
  if (Object.keys(kinds).length) return { draw: { format, ...kinds }, tool: found.tool }
  return { action: found.action, input: { shareId, format: found.id, ...(asked.whole && format === 'pdf' && { layout: 'fit' }) }, tool: found.tool }
}

/**
 * What the slate open on a page is drawn as for one format, by the Export dialog's own makers (drawnDownload.js), or null
 * for a file only the server writes. The server's PDF, PNG, SVG and slides leave the photos out; these hold them.
 */
export function drawnHere(format, asked = {}) {
  if (!['pdf', 'png', 'svg', 'pptx'].includes(format) || (format === 'pptx' && asked.editable)) return null
  return { format, ...kindsFor(format, asked), ...(asked.whole && format === 'pdf' && { whole: true }) }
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

// Words in the entries' names that say what is made, not where ("Canva design", "Google Docs"): the tool is the rest.
const KIND_WORDS = new Set(['doc', 'design', 'graphic', 'webpage', 'web', 'page', 'slide', 'make', 'deck', 'file'])
/**
 * Whether the words name a tool: a word of a Save to entry's own name that is not a kind of thing ("Canva",
 * "Drive", "Gamma"), or a whole phrase that is one of the gallery's cards (ctx.vendors, data only). "the left",
 * "a box" or "the team" never is one, so those stay with the drawing (or Share).
 */
export function namesTool(words, { names = saveToNames, vendors = [] } = {}) {
  const tools = new Set(names.flat().filter((w) => !KIND_WORDS.has(w)))
  if (nameWords(words).some((w) => tools.has(w))) return true
  return Boolean(resolveVendor(String(words ?? ''), vendors))
}

// ---------- the rows ----------

const MAX_WORDS = 14
const short = (message) => message.split(/\s+/).length <= MAX_WORDS
const clean = (message) => String(message ?? '').trim().replace(/\s+/g, ' ').replace(/[.!?]+$/, '')
const lead = String.raw`^(?:(?:please|ok(?:ay)?|now|hey|so)[,\s]+)?(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?(?:i\s+(?:want|need|would\s+like)\s+to\s+|i(?:'|’)?d\s+like\s+to\s+|let(?:'|’)?s\s+)?`
const what = String.raw`(?:(?:this|that|the|my|our)\s+(?:(?:whole|entire)\s+)?(?:slate|board|diagram|drawing|canvas|whiteboard)|this|it|the\s+slate|everything)?`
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

// A file to take away, and only that: the words ask to have it (download, export, save, give me, send me, get, "as a PDF",
// "a PDF of this", "… I can print") and name nothing but its kind ("PowerPoint", "a PDF file"). A format named for any other
// reason ("the PDF column", "a PowerPoint about cats", "turn this into a PowerPoint") is the drawing's to answer.
const board = String.raw`(?:(?:this|that|the|my|our)\s+(?:(?:whole|entire)\s+)?(?:slate|board|diagram|drawing|canvas|whiteboard|slides?|deck|presentation)|this|that|it|everything)`
const TAKE = [
  // "download as PDF", "save a copy as PDF", "export this to SVG", "save it as PowerPoint", "give me a PDF", "send me this as a PNG", "how do I export this to PDF"
  re(String.raw`(?:how\s+(?:do|can)\s+i\s+)?(?:download|export|save|get|give\s+me|send\s+me)\s+(?:me\s+)?(?:a\s+copy\s+(?:of\s+${board}\s+)?(?=(?:as|to|in)\s)|${board}\s+)?(?:(?:as|to|in|into)\s+)?(.+?)(?:\s+(?:of|from)\s+${board})?`),
  // "I need this as a PDF", "turn this into … as a PDF", "can I have this as a PowerPoint"
  re(String.raw`(?:(?:can|could|may)\s+i\s+(?:get|have|download|save|export)|i\s+(?:want|need)|i(?:'|’)?d\s+like|i\s+would\s+like|get|have|turn|convert|make|put)\s+${board}\s+as\s+(.+?)`),
  // "make a PDF of this", "I need a PowerPoint of this board", "can I get a PDF of this"; an image or a picture of it may be one to
  // draw ("create an image of this"), so that is the agent's to answer
  re(String.raw`(?:make|create|generate|i\s+(?:want|need)|i(?:'|’)?d\s+like|(?:can|could|may)\s+i\s+(?:get|have))\s+(?:me\s+)?(?!(?:(?:an?|the|some)\s+)?(?:image|picture)\b)(.+?)\s+(?:of|from|out\s+of)\s+${board}`),
]
// "turn this into a PDF I can print", "convert it to a draw.io file": taken away when the words say so
const REMAKE = re(String.raw`(?:turn|convert|change|make|put|i\s+(?:want|need))\s+${board}\s+(?:(?:into|to|in)\s+)?(.+?)`)
const AWAY = /\s+(?:(?:that|which|so)\s+)?(?:(?:i|we)\s+can\s+(?:download|share|send|email|edit|open|print|keep|save)\b.*|to\s+(?:download|share|send|email|print|keep)\b.*|for\s+(?:download(?:ing)?|print(?:ing)?)\b.*)$/i
const FILE = /\s(?:file|version|copy)$/i
const KIND = String.raw`pdfs?|png|jpe?g|image|picture|screenshot|svg|power\s*point|pptx?|keynote|excalidraw|draw\s*\.?\s*io|diagrams\.net|mermaid`
const ONLY_KIND = new RegExp(String.raw`^(?:(?:an?|the|some)\s+)?(?:${KIND})(?:\s+(?:file|version|copy|document|deck|slides|presentation))?$`, 'i')
// "copy this for a design tool", "copy to a design tool": the design SVG, with Copy for design tools beside its Download
const COPY_DESIGN = re(String.raw`copy\s+${what}\s*(?:as\s+(?:an?\s+)?svg\s+)?(?:for|to|into)\s+${DESIGN_TOOL}`)
// "download", "export", "export this slate": the Download card, a format still to pick
const DOWNLOAD_ONLY = re(String.raw`(?:download|export)\s*${what}`)
// "download the slides", "export the deck as a file": the slate's presentation (PowerPoint)
const WHOLE = /\b(?:(?:whole|entire)\s+(?:slate|board|canvas|whiteboard|diagram|drawing)|everything)\b/i
// "a PowerPoint I can edit", "an SVG for design tools", "a PDF on A2", "the selected notes as a PNG": no word asks for it,
// but the kind of file said beside the format does. A format alone ("a PDF") does not, and neither does anything else named.
const BARE = /^(?:(?:just|only)\s+)?(?:this\s+as\s+)?(.+?)(?:\s+of\s+this)?$/i
const PRESENTATION = /^(?:the\s+|my\s+|our\s+|this\s+)?(?:slides?|deck|presentation)$/i

// "export to Canva", "save this to Google Drive", "send it over to Gamma", "put it in my Drive",
// "save a copy to my Google Drive", "share this to Canva", "export for Canva"
const SAVE_TO = re(String.raw`(export|save|send|put|copy|push|upload|publish|share)\s+(?:a\s+copy(?:\s+of)?\s+)?${what}\s*(?:over\s+|across\s+)?(to|into|in|on|onto|for)\s+(.+?)`)
// "save as a Google Doc", "export as Google Slides"
const SAVE_AS = re(String.raw`(export|save|send)\s+${what}\s*(as)\s+(.+?)`)
// "open this in Canva", "I want this in Canva", "get this into Google Drive" (only when a tool is named)
const OPEN_IN = re(String.raw`(open|edit|view|i\s+(?:want|need)|i(?:'|’)?d\s+like|i\s+would\s+like|get|have)\s+${what}\s*(in|into|on|as)\s+(?:an?\s+)?(.+?)`)
// "Canva export", "Google Drive export" (only when a tool is named)
const TOOL_EXPORT = /^(?:an?\s+)?((?:\S+\s+){0,2}?\S+)\s+(?:export|save)$/i
// Export and upload say "out of Slatebox" on their own; the rest ("put it on the left", "copy it into a box",
// "send this to the team") say so only with a tool's name.
const OUTWARD_VERBS = new Set(['export', 'upload', 'publish'])
// Never a tool: a person, a place on the slate, Slatebox's own things (Share, projects, the drawing take these).
const NOT_A_TOOL = /@|\b(?:left|right|top|bottom|middle|cent(?:er|re)|corner|side|front|back|box|group|frame|notes?|sticky|column|row|lane|section|slates?|boards?|canvas|whiteboard|projects?|folders?|team|everyone|people|channel|trash|library|clipboard|me|us|him|her|them)\b/i
// Courtesy after the destination ("export to Canva for me", "…now"): not part of it.
const TRAILING = /\s+(?:for\s+(?:me|us)|right\s+now|now|please|pls|thanks|thank\s+you)$/i
const destinationOf = (said) => { let to = String(said ?? '').trim(); for (let i = 0; i < 3; i += 1) to = to.replace(TRAILING, '').trim(); return to }
// "make Google Slides", "create a Canva design from this", "turn this into a Google Doc"
const MAKE = re(String.raw`(?:make|create|turn\s+${what}\s+into|convert\s+${what}\s+(?:to|into))\s+(.+?)`)

// The Download card's match: the format with every kind asked for (the card says which it cannot be). PowerPoint is the
// slate's presentation: its own action and tool (exports.presentation, export_presentation).
function downloadMatch(format, asked) {
  const call = downloadCall(format, null, asked)
  return { args: { format, ...kindsAsked(asked), ...(asked.whole && { whole: true }) }, ...(call.action && { actionId: call.action }), mcpTool: call.tool }
}

// A video of the presentation: "make a TikTok of this", "turn this into a video for YouTube", "download as MP4", "can I get a reel of
// this presentation". A video of anything else ("a video about cats"), or one to show on the slate, is not this row's.
// "Short" by itself is a wish for a shorter slate ("make a short version of this"), so it counts only beside a word for a video.
const PLACE = String.raw`(?:tik\s*tok|you\s*tube(?:\s+shorts)?|instagram|insta|facebook|linkedin|x|twitter|reels|shorts|social(?:\s+media)?)`
const FILM = String.raw`(?:(?:short|vertical|tall|square|wide|landscape|portrait|quick)\s+)*(?:(?:(?:tik\s*tok|you\s*tube|instagram|insta|facebook|linkedin)\s+)?(?:videos?|mp4s?|movie|film|reels?|tik\s*toks?)(?:\s+(?:file|clip|version))?|you\s*tube\s+shorts?|shorts)`
const FOR_PLACE = String.raw`(?:\s+(?:for|to\s+(?:post|share|put)\s+(?:on|to))\s+(?:my\s+|our\s+)?${PLACE})?`
// The same in German and Spanish: "mach ein Video daraus", "als MP4 exportieren", "haz un video de esto", "descargar en MP4"
const said = (body) => new RegExp(`^${body}$`, 'i')
const DE_THIS = String.raw`(?:(?:diese[srnm]?|de[rnm]|die|das|meine[srnm]?|unsere[srnm]?)\s+(?:slate|board|tafel|diagramm|pr(?:ä|ae)sentation|folien)|das|dies|es)`
const DE_FILM = String.raw`(?:(?:kurze[sn]?|quadratische[sn]?|vertikale[sn]?|senkrechte[sn]?|schnelle[sn]?)\s+)*(?:(?:tik\s*tok|youtube|instagram|insta)[\s-]+)?(?:videos?|mp4s?|film|reels?|shorts|tik\s*toks?)(?:-?datei)?`
const DE_FROM = String.raw`(?:\s+(?:daraus|davon|hieraus|hiervon|(?:von|aus)\s+${DE_THIS}))?`
const DE_FOR = String.raw`(?:\s+f(?:ü|ue)r\s+${PLACE})?`
const DE_WHAT = String.raw`(?:(?:${DE_THIS}|daraus|davon|hieraus|hiervon)\s+)?(?:(?:als|in)\s+)?(?:(?:eine?n?|das|den)\s+)?${DE_FILM}${DE_FOR}${DE_FROM}${DE_FOR}`
const ES_THIS = String.raw`(?:(?:est[ea]|el|la|mi|nuestr[oa])\s+(?:slate|pizarra|tablero|diagrama|presentaci[oó]n)|esto|ello)`
const ES_FILM = String.raw`(?:v[ií]deos?|mp4|pel[ií]cula|reels?|shorts|tik\s*toks?)(?:\s+(?:cort[oa]|vertical|cuadrad[oa]|horizontal|r[aá]pid[oa]|(?:de|para)\s+${PLACE}))*`
const ES_WHAT = String.raw`(?:(?:de\s+)?${ES_THIS}\s+)?(?:(?:en|como|a)\s+)?(?:(?:una?|el|la)\s+)?${ES_FILM}(?:\s+(?:de|con|a\s+partir\s+de)\s+${ES_THIS})?(?:\s+para\s+${PLACE})?`
const VIDEO = [
  re(String.raw`(?:make|create|generate|give\s+me|get|export|download|save|i\s+(?:want|need)|(?:can|could|may)\s+i\s+(?:get|have))\s+(?:me\s+)?(?:an?\s+|the\s+)?${FILM}${FOR_PLACE}\s+(?:of|from|out\s+of|with)\s+${board}${FOR_PLACE}`),
  re(String.raw`(?:turn|convert|make|export|download|save|get|i\s+(?:want|need))\s+(?:${board}\s+)?(?:into|to|as|in)\s+(?:an?\s+)?${FILM}${FOR_PLACE}`),
  // nothing said of what it shows: this slate ("make a video", "export video", "can I download the video", "make a video for TikTok")
  re(String.raw`(?:(?:(?:can|could|may)\s+i|how\s+(?:do|can)\s+i)\s+)?(?:make|create|generate|export|download|save)\s+(?:me\s+)?(?:an?\s+|the\s+|my\s+)?${FILM}${FOR_PLACE}`),
  said(String.raw`(?:bitte\s+)?(?:mache?|erstelle?|erzeuge|generiere|exportiere?|speichere?|lade?|verwandle|wandle|gib)\s+(?:(?:mir|uns|bitte)\s+)*${DE_WHAT}(?:\s+(?:herunter|runter|um|bitte))*`),
  said(String.raw`(?:(?:kannst|k(?:ö|oe)nntest)\s+du\s+|(?:kann|m(?:ö|oe)chte|will)\s+ich\s+|ich\s+(?:m(?:ö|oe)chte|will|w(?:ü|ue)rde\s+gerne?)\s+|wie\s+kann\s+ich\s+)?(?:(?:mir|uns|bitte)\s+)*${DE_WHAT}\s+(?:machen|erstellen|erzeugen|exportieren|speichern|herunterladen|runterladen|umwandeln|verwandeln)`),
  said(String.raw`(?:por\s+favor,?\s+)?(?:(?:puedes|podr[ií]as|puedo|quiero|quisiera|c[oó]mo\s+puedo)\s+)?(?:haz(?:me)?|hacer(?:me)?|cr[eé]a(?:r|me)?|genera(?:r|me)?|exp[oó]rta(?:r|lo|la)?|desc[aá]rga(?:r|lo|la)?|gu[aá]rda(?:r|lo|la)?|convi[eé]rte(?:lo|la)?|convertir(?:lo|la)?|dame)\s+${ES_WHAT}(?:,?\s+por\s+favor)?`),
]
/** The shape the words ask for, or null: tall where a phone is held upright, square, else the usual wide one. */
export function videoShape(words) {
  if (/\b(?:tik\s*toks?|reels?|shorts|you\s*tube\s+short|vertical|tall|portrait|vertikale[sn]?|senkrechte[sn]?)\b/i.test(words)) return 'tall'
  return /\b(?:square|quadratische[sn]?|cuadrad[oa])\b/i.test(words) ? 'square' : 'wide'
}
export const VIDEO_REASON = 'The video is made in the person\'s own browser, picture by picture, so nothing is uploaded and it costs nothing.'

const firstMatch = (patterns, message) => patterns.some((p) => p.test(message))
// The names a row reads tools by: the entries' own (or the test's ctx.saveToNames) and the gallery's cards.
const toolsOf = (ctx) => ({ names: Array.isArray(ctx?.saveToNames) ? ctx.saveToNames.map(nameWords) : saveToNames, vendors: Array.isArray(ctx?.vendors) ? ctx.vendors : [] })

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
    intent: 'export.video',
    actionId: 'client.makeVideo',
    card: 'video',
    personOnly: true,
    personOnlyReason: VIDEO_REASON,
    mcpTool: null,
    reply: () => EXPORT_WORDS.video,
    match(message) {
      const text = clean(message).replace(/^¿/, '')
      return short(text) && firstMatch(VIDEO, text) ? { args: { shape: videoShape(text) } } : null
    },
  }),
  Object.freeze({
    intent: 'export.download',
    // pptx is the slate's presentation: downloadCall sends it to exports.presentation (export_presentation).
    actionId: 'exports.slate',
    card: 'download',
    mcpTool: 'export_slate',
    reply: (args) => EXPORT_WORDS.download(args?.format || null),
    match(message, ctx = {}) {
      const full = clean(message)
      if (!short(full.replace(AWAY, ''))) return null
      if (DOWNLOAD_ONLY.test(full)) return { args: { format: null, ...(WHOLE.test(full) && { whole: true }) } }
      if (COPY_DESIGN.test(full)) return { args: { format: 'svg', editable: true } }
      const asked = askedOf(full)
      const said = asked.words
      const text = said.replace(AWAY, '')
      if (asked.selected && DOWNLOAD_ONLY.test(said)) return { args: { format: null, selected: true } }
      if (WHOLE.test(said)) asked.whole = true
      // (an image or a picture may be one to draw, unless it is of the notes selected here)
      const bare = destinationOf(BARE.exec(text)?.[1])
      if (ONLY_KIND.test(bare) && (asked.selected || !/\b(?:image|picture|screenshot)\b/i.test(bare)) && Object.keys(kindsFor(formatOf(bare), asked)).length) return downloadMatch(formatOf(bare), asked)
      const taken = TAKE.map((p) => destinationOf(p.exec(text)?.[1])).filter(Boolean)
      const remade = destinationOf(REMAKE.exec(text)?.[1])
      if (remade && (text !== said || said !== full || FILE.test(remade))) taken.push(remade)
      // a tool named with the format ("save it to my Drive as a PDF") is a Save to, not a download
      if (taken.some((words) => namesTool(words, toolsOf(ctx)))) return null
      const slides = taken.some((words) => PRESENTATION.test(words))
      const format = slides ? 'pptx' : formatOf(taken.find((words) => ONLY_KIND.test(words)))
      if (!format) return null
      return downloadMatch(format, asked)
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
    // the gallery is read for these words, so a vendor named here is known (needsVendors)
    cue: /^(?:export|save|send|put|copy|push|upload|publish|share|open|edit|view|i|get|have)\b|\s(?:export|save)$/i,
    match(message, ctx = {}) {
      const text = clean(message)
      if (!short(text)) return null
      const tools = toolsOf(ctx)
      const saveTo = (said) => {
        const to = destinationOf(said)
        // a Drive save may name its file ("to my Drive as a PDF"): the card starts on it
        const format = formatOf(to)
        return { args: { to: to.slice(0, 80), ...(['png', 'pdf'].includes(format) && { format }) } }
      }
      const m = SAVE_TO.exec(text) || SAVE_AS.exec(text)
      if (m) {
        const [, verb, prep, said] = m
        const to = destinationOf(said)
        if (!to) return null
        if (namesTool(to, tools)) return /@/.test(to) ? null : saveTo(to)
        // not a tool by name: only "export to Notion"-like words (the card then says what it can be saved to);
        // never a format alone (the Download row), a person, a place on the slate, or "for ..."
        if (formatOf(to) || prep.toLowerCase() === 'for' || NOT_A_TOOL.test(to) || !OUTWARD_VERBS.has(verb.toLowerCase())) return null
        return saveTo(to)
      }
      const open = OPEN_IN.exec(text)
      if (open && !/@/.test(open[3]) && namesTool(destinationOf(open[3]), tools)) return saveTo(open[3])
      const named = TOOL_EXPORT.exec(text)
      if (named && namesTool(named[1], tools)) return saveTo(named[1])
      const made = MAKE.exec(text)
      if (made && namesSaveTo(made[1], tools.names)) return saveTo(made[1])
      return null
    },
  }),
])

// What Slatebox says above each card.
export const EXPORT_WORDS = Object.freeze({
  saveTo: (to) => `Here is what saving to ${to} sends and where it lands. Nothing leaves Slatebox until you choose to send it.`,
  download: (format) => (format ? `Here is the ${DOWNLOAD_FORMATS.find((f) => f.id === format)?.label || format} download.` : 'Pick a format, then Download.'),
  video: 'Your presentation can be a video to post. Look at the preview, then make it.',
  mermaid: 'Here is this slate as Mermaid. Copy it into docs or code.',
  embed: 'Here is the embed code for this slate.',
  noSaveTo: 'Saving to other tools isn\'t offered on this server. You can download the slate instead.',
})

/** The words above an export row's card. */
export function exportReply(intent, args = {}) {
  if (intent === 'export.saveTo') return EXPORT_WORDS.saveTo(args?.to || 'that tool')
  if (intent === 'export.download') return EXPORT_WORDS.download(args?.format || null)
  if (intent === 'export.video') return EXPORT_WORDS.video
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
