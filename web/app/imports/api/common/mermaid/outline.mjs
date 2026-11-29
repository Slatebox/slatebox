// An outline (one item per line, indented for children) read into the same mind map model a Mermaid
// mindmap reads into (parse.mjs), so slates.importMermaid draws it with the same layout. What people
// paste from other tools, or an automation sends:
//   - bullets (-, *, +, •) and numbers (1. or 1)) are dropped from the start of an item
//   - indentation (spaces, or tabs as four spaces) nests an item under the one above it
//   - Markdown headings (#, ##, ...) nest by their level, and the items under a heading nest under it
// Each item's words are kept exactly as written: no Mermaid escaping, so (, [, " and # inside an item
// stay as they are. One item at the top is the central idea; several become ideas around `title`.
import { MERMAID_LIMITS, MermaidError, tooLarge } from './parse.mjs'

export const OUTLINE_MAX_LENGTH = 20000
export const OUTLINE_MAX_ITEMS = MERMAID_LIMITS.notes
export const OUTLINE_DEFAULT_TITLE = 'Outline'

const MARKER = /^(?:[-*+•]|\d{1,4}[.)])\s+/
const HEADING = /^(#{1,6})\s+(.*)$/
const amount = (n) => n.toLocaleString('en-US')

/**
 * The mind map model of an outline: { type: 'mindmap', root, warnings, title }.
 * title: the central idea's words when the outline has more than one item at the top.
 * Throws MermaidError: mermaid_invalid (400) for an empty outline, mermaid_too_large (422) past the limits.
 */
export function parseOutline(input, { title = OUTLINE_DEFAULT_TITLE } = {}) {
  if (typeof input !== 'string') throw new MermaidError('mermaid_invalid', 'Give the outline as text.')
  if (input.length > OUTLINE_MAX_LENGTH)
    throw tooLarge(`That outline is ${amount(input.length)} characters; an outline takes up to ${amount(OUTLINE_MAX_LENGTH)}. Split it into smaller outlines.`)
  const items = []
  // Within a heading, indentation nests: each open indent and the depth it stands for.
  let base = 0
  let indents = []
  for (const raw of input.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(/\t/g, '    ')
    const content = line.trim()
    if (!content) continue
    const heading = content.match(HEADING)
    let depth
    let text
    if (heading && heading[2].trim()) {
      depth = heading[1].length - 1
      text = heading[2].trim()
      base = depth + 1
      indents = []
    } else {
      const indent = line.length - line.trimStart().length
      while (indents.length && indents[indents.length - 1] >= indent) indents.pop()
      depth = base + indents.length
      indents.push(indent)
      text = content.replace(MARKER, '').trim() || content
    }
    if (items.length >= OUTLINE_MAX_ITEMS)
      throw tooLarge(`This outline has more than ${amount(OUTLINE_MAX_ITEMS)} items; a slate holds up to ${amount(OUTLINE_MAX_ITEMS)} notes. Split it into smaller outlines.`)
    items.push({ depth, text })
  }
  if (!items.length) throw new MermaidError('mermaid_invalid', 'This outline has no items yet. Write one item per line.')
  // Nest each item under the nearest item above it that is less deep (a jump of several levels nests one).
  const tops = []
  const stack = []
  items.forEach(({ depth, text }, index) => {
    const item = { id: `idea${index + 1}`, text, shape: 'default', children: [] }
    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop()
    if (stack.length) stack[stack.length - 1].item.children.push(item)
    else tops.push(item)
    stack.push({ depth, item })
  })
  if (tops.length === 1) return { type: 'mindmap', root: tops[0], warnings: [], title: tops[0].text }
  if (items.length + 1 > OUTLINE_MAX_ITEMS)
    throw tooLarge(`This outline has ${amount(items.length)} items and needs one more for its central idea; a slate holds up to ${amount(OUTLINE_MAX_ITEMS)} notes.`)
  const centre = `${title || OUTLINE_DEFAULT_TITLE}`.trim().slice(0, 200) || OUTLINE_DEFAULT_TITLE
  return { type: 'mindmap', root: { id: 'idea0', text: centre, shape: 'default', children: tops }, warnings: [], title: centre }
}
