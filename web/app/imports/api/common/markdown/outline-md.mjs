// A slate's outline as Markdown (Sync to GitHub, enterprise/common/recipes/repo-sync.mjs): the outline
// is { title, sections: [{ heading, link, items: [{ text, link, depth }] }] } (outlineOfSlate below, the
// same shape as Google Docs' slateOutline in enterprise/server/google/docs.mjs, makes it from a slate). Each section a "## "
// heading, its notes as nested bullets (two spaces a level), links kept. A presentation passes its
// frames as sections. Pure and deterministic: the same outline gives the same bytes.
import { lineText } from './board-md.mjs'

export const OUTLINE_LIMITS = Object.freeze({ notes: 400, noteChars: 1000, titleChars: 120 })
// ("<" and ">" stay here, and are entities in the Markdown: lineText)
const plain = (value, max) => `${value ?? ''}`.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
const noteText = (node) => plain(node?.options?.text, OUTLINE_LIMITS.noteChars)
const noteLink = (node) => {
  const raw = node?.options?.link?.url || node?.options?.link || node?.options?.style?.link || null
  return typeof raw === 'string' && /^https:\/\/[^\s()<>]+$/.test(raw) ? raw : null
}

/**
 * A slate's outline, the same shape Google Docs' slateOutline makes (enterprise/server/google/docs.mjs):
 * its title, then each note that has notes under it as a heading with the notes below it as bullets
 * (nested by depth), then the notes on their own. Lines are read parent → child; a note is listed once.
 * Pure, so a recipe may call it (only https links are kept).
 */
export function outlineOfSlate(slate) {
  const nodes = (slate?.nodes || []).filter((node) => node?.options?.id && noteText(node)).slice(0, OUTLINE_LIMITS.notes)
  const byId = new Map(nodes.map((node) => [node.options.id, node]))
  const children = new Map()
  const hasParent = new Set()
  for (const node of nodes) {
    for (const line of node.relationships?.associations || []) {
      if (line.parentId !== node.options.id || !byId.has(line.childId) || line.childId === line.parentId) continue
      if (!children.has(line.parentId)) children.set(line.parentId, [])
      if (!children.get(line.parentId).includes(line.childId)) children.get(line.parentId).push(line.childId)
      hasParent.add(line.childId)
    }
  }
  const listed = new Set()
  const sections = []
  const walk = (id, depth, items) => {
    for (const child of children.get(id) || []) {
      if (listed.has(child)) continue
      listed.add(child)
      items.push({ text: noteText(byId.get(child)), link: noteLink(byId.get(child)), depth: Math.min(depth, 4) })
      walk(child, depth + 1, items)
    }
  }
  for (const node of nodes) {
    const id = node.options.id
    if (hasParent.has(id) || !children.has(id) || listed.has(id)) continue
    listed.add(id)
    const items = []
    walk(id, 0, items)
    sections.push({ heading: noteText(node), link: noteLink(node), items })
  }
  const loose = nodes.filter((node) => !listed.has(node.options.id)).map((node) => ({ text: noteText(node), link: noteLink(node), depth: 0 }))
  if (loose.length) sections.push({ heading: sections.length ? 'Other notes' : 'Notes', link: null, items: loose })
  return { title: plain(slate?.options?.name || 'Untitled slate', OUTLINE_LIMITS.titleChars) || 'Untitled slate', sections }
}

const safeUrl = (url) => (typeof url === 'string' && /^https?:\/\/[^\s()<>]+$/.test(url) ? url : null)
const linked = (text, url) => (safeUrl(url) ? `[${text.replace(/[[\]]/g, '\\$&')}](${url})` : text)

/** The outline as Markdown. header: the first line (a "Kept by Slatebox" comment), when given. */
export function outlineToMarkdown(outline, { header = null } = {}) {
  const title = lineText(outline?.title ?? 'Untitled slate', 200) || 'Untitled slate'
  const out = [...(header ? [header, ''] : []), `# ${title}`, '']
  const sections = Array.isArray(outline?.sections) ? outline.sections : []
  if (!sections.length) out.push('This slate has no notes yet.', '')
  for (const section of sections) {
    out.push(`## ${linked(lineText(section?.heading ?? '', 200) || 'Notes', section?.link)}`, '')
    const items = Array.isArray(section?.items) ? section.items : []
    for (const item of items) {
      const depth = Math.max(0, Math.min(4, Number.isInteger(item?.depth) ? item.depth : 0))
      const text = lineText(item?.text ?? '', 1000)
      if (text) out.push(`${'  '.repeat(depth)}- ${linked(text, item?.link)}`)
    }
    if (items.length) out.push('')
  }
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/(?<!\s)\s+$/, '')}\n`
}
