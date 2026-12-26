// What Import a diagram accepts, for the browser (the dialog's file picker and its words). The
// readers are on the server (server/diagram-import); scripts/diagram-import.test.mjs keeps this
// list and theirs the same. Pure: no Meteor, no DOM.
export const IMPORT_ACCEPT = Object.freeze([
  '.drawio', '.dio', '.xml', '.svg', '.png', '.vsdx', '.vssx', '.vstx', '.vsd', '.vdx', '.pptx', '.csv', '.excalidraw', '.json', '.tldr',
  '.dot', '.gv', '.puml', '.plantuml', '.pu', '.iuml', '.wsd', '.mmd', '.mermaid', '.opml', '.mm', '.xmind', '.md', '.markdown', '.txt',
  // what the agent reads: a whiteboard photo, a sketch, a screenshot, a PDF or a Word document
  '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.docx',
])

// A phone's own photos, which the browser turns into a JPEG before they are sent (imports/api/client/importUpload.js): offered
// by the file picker, never read by the server as they are.
export const IMPORT_PHOTO_EXTENSIONS = Object.freeze(['.heic', '.heif', '.avif'])

// The kinds of file the agent reads into a diagram (server/diagram-import/vision.mjs), by name: the
// dialog offers its plan first for these. A PNG is read by draw.io first when it holds a diagram.
export const AGENT_READ_EXTENSIONS = Object.freeze(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.docx'])
export const agentReads = (name) => {
  const lower = String(name || '').toLowerCase()
  return !lower.endsWith('.drawio.png') && [...AGENT_READ_EXTENSIONS, ...IMPORT_PHOTO_EXTENSIONS].some((ext) => lower.endsWith(ext))
}

// Text the agent reads as a document when the person chose "From a picture or document" (elsewhere a
// Markdown file is an outline the outline reader draws).
export const AGENT_TEXT_EXTENSIONS = Object.freeze(['.md', '.markdown', '.txt'])
export const agentReadsAsText = (name) => AGENT_TEXT_EXTENSIONS.some((ext) => String(name || '').toLowerCase().endsWith(ext))

// The tools named in the dialog, in the order people look for them.
export const IMPORT_TOOLS = Object.freeze(['draw.io', 'Visio', 'Lucidchart', 'PowerPoint', 'Excalidraw', 'tldraw', 'Graphviz', 'PlantUML', 'Mermaid', 'XMind', 'FreeMind', 'OPML', 'Markdown outlines'])

/**
 * How large a file may be, for the window and the server alike (server/diagram-import/road.mjs). Measured on 2026-12-26: a
 * 20 MB PDF takes a server about 217 MB while the agent reads it (server/diagram-import/places.mjs says how many at once), and
 * every provider whose limit is known takes it. What comes as text in a message (an agent's data) keeps 5 MB
 * (server/diagram-import/common.mjs IMPORT_LIMITS).
 */
export const IMPORT_MAX_BYTES = 20 * 1024 * 1024
/** The largest photo the browser opens to make it smaller: the photo road's own (common/photos/photos.mjs PHOTO_RULES). */
export const IMPORT_PHOTO_BYTES = 80 * 1024 * 1024
const megabytes = (bytes) => Math.ceil(bytes / 1024 / 1024 * 10) / 10
export const IMPORT_TAKES = `Photos up to ${megabytes(IMPORT_PHOTO_BYTES)} MB, other files up to ${megabytes(IMPORT_MAX_BYTES)} MB.`
/** Why a file is refused for its size: how large it is (a link does not always say), what is taken, what to do. */
export const fileTooLarge = (size, most = IMPORT_MAX_BYTES) => `The file is ${size ? `${megabytes(size)} MB, ` : ''}larger than ${megabytes(most)} MB. Split it, or save it with fewer pages or smaller pictures, then import that.`

// The agent is shown at most 2560 pixels of a picture's longer side (server/common/photo-clean.mjs). A long screenshot shrinks
// with it: at 1200 by 16000 pixels its letters came out 4 pixels high, and the agent request was spent for nothing.
const SHOWN = 2560
/** Why a picture is not read in one piece, or null: less than half its size, and under 256 pixels across. */
export function pictureTooLong(width, height) {
  const scale = SHOWN / Math.max(width, height)
  if (!(scale < 0.5 && Math.min(width, height) * scale < 256)) return null
  return `This picture is ${width.toLocaleString('en-US')} by ${height.toLocaleString('en-US')} pixels, too long to read in one piece. Crop it into parts and import them one at a time.`
}

// Whether a PNG carries a draw.io diagram in it (its mxfile text chunk): then the draw.io reader takes it, for free, and it is
// never made smaller on the way, for that would throw the diagram away. For the server and the browser alike: plain bytes.
const letters = (bytes, from, to) => String.fromCharCode(...bytes.subarray(from, to))

export function pngHoldsDrawio(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 8 || view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a) return false
  let at = 8
  while (at + 12 <= bytes.length) {
    const size = view.getUint32(at)
    const type = letters(bytes, at + 4, at + 8)
    if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const keyword = letters(bytes, at + 8, Math.min(at + 8 + 80, at + 8 + size)).split('\0')[0]
      if (keyword === 'mxfile' || keyword === 'mxGraphModel') return true
    }
    if (type === 'IEND') break
    at += 12 + size
  }
  return false
}

/**
 * The words a file's name needs to be read as, when the person pasted text instead of a file.
 * Anything not named here goes as pasted.md, which the server reads as what it holds (OPML, a
 * Lucid CSV, FreeMind ...) and as an outline only when it is none of those.
 */
export function pastedFileName(text) {
  const head = String(text || '').trimStart().slice(0, 400)
  if (/^<(\?xml|mxfile|mxGraphModel)/.test(head)) return head.includes('<opml') ? 'pasted.opml' : 'pasted.xml'
  if (/^\{/.test(head)) return /tldrawFileFormatVersion/.test(head) ? 'pasted.tldr' : 'pasted.excalidraw'
  if (/^@start/i.test(head)) return 'pasted.puml'
  // graph or digraph, maybe its name, then "{" ("graph LR; A{x} --> B" is Mermaid).
  if (/^(strict\s+)?(di)?graph(?:\s+(?:"[^"\n]{0,200}"|[\w.]{1,200}))?\s*\{/i.test(head)) return 'pasted.dot'
  if (/^(flowchart|graph|mindmap|gantt)\b|^(```|~~~)\s*mermaid/m.test(head)) return 'pasted.mmd'
  return 'pasted.md'
}

/** An excalidraw.com share link (its key stays in the page), or null. */
export const isExcalidrawLink = (text) => /^https:\/\/(?:www\.)?excalidraw\.com\/?#json=/.test(String(text || '').trim())
