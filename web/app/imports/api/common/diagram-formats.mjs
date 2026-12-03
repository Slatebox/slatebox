// What Import a diagram accepts, for the browser (the dialog's file picker and its words). The
// readers are on the server (server/diagram-import); scripts/diagram-import.test.mjs keeps this
// list and theirs the same. Pure: no Meteor, no DOM.
export const IMPORT_ACCEPT = Object.freeze([
  '.drawio', '.dio', '.xml', '.svg', '.png', '.vsdx', '.vssx', '.vstx', '.vsd', '.vdx', '.pptx', '.csv', '.excalidraw', '.json', '.tldr',
  '.dot', '.gv', '.puml', '.plantuml', '.pu', '.iuml', '.wsd', '.mmd', '.mermaid', '.opml', '.mm', '.xmind', '.md', '.markdown', '.txt',
  // what the agent reads: a whiteboard photo, a sketch, a screenshot, a PDF or a Word document
  '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.docx',
])

// The kinds of file the agent reads into a diagram (server/diagram-import/vision.mjs), by name: the
// dialog offers its plan first for these. A PNG is read by draw.io first when it holds a diagram.
export const AGENT_READ_EXTENSIONS = Object.freeze(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.docx'])
export const agentReads = (name) => {
  const lower = String(name || '').toLowerCase()
  return !lower.endsWith('.drawio.png') && AGENT_READ_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

// Text the agent reads as a document when the person chose "From a picture or document" (elsewhere a
// Markdown file is an outline the outline reader draws).
export const AGENT_TEXT_EXTENSIONS = Object.freeze(['.md', '.markdown', '.txt'])
export const agentReadsAsText = (name) => AGENT_TEXT_EXTENSIONS.some((ext) => String(name || '').toLowerCase().endsWith(ext))

// The tools named in the dialog, in the order people look for them.
export const IMPORT_TOOLS = Object.freeze(['draw.io', 'Visio', 'Lucidchart', 'PowerPoint', 'Excalidraw', 'tldraw', 'Graphviz', 'PlantUML', 'Mermaid', 'XMind', 'FreeMind', 'OPML', 'Markdown outlines'])

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024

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
