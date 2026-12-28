// A diagram file as words, for a request that asks something of it ("explain it", "make a plan from this"): its notes, and its
// lines as "from -> to". The formats that are text say it themselves. (To draw one, the import takes the file: place.mjs.) Pure.
import { IMPORT_MAX_BYTES } from '../../imports/api/common/diagram-formats.mjs'
import { readDiagram } from '../diagram-import/index.mjs'
import { plainWords, textIn } from './text.mjs'

const WRITTEN = new Set(['mermaid', 'dot', 'plantuml', 'lucid', 'outline'])
const one = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 500)

function outline(root) {
  const lines = []
  const walk = [[root, 0]]
  while (walk.length && lines.length < 2000) {
    const [node, depth] = walk.pop()
    lines.push(`${'  '.repeat(Math.min(depth, 20))}- ${one(node.text)}`)
    for (const child of [...(node.children ?? [])].reverse()) walk.push([child, depth + 1])
  }
  return lines
}

export function diagramWords(bytes, { name = '', format }) {
  if (WRITTEN.has(format)) return plainWords(textIn(bytes) ?? '')
  const model = readDiagram(format, bytes, { name, maxBytes: IMPORT_MAX_BYTES })
  const title = one(model.title)
  if (model.root) return [...(title ? [title] : []), ...outline(model.root)].join('\n')
  const notes = model.notes ?? model.nodes ?? []
  const said = new Map(notes.map((note) => [note.key ?? note.id, one(note.text ?? note.label)]))
  const lines = (model.lines ?? model.edges ?? []).map(({ from, to, label }) => `${said.get(from) || from} -> ${said.get(to) || to}${label ? ` (${one(label)})` : ''}`)
  return [...(title ? [title] : []), 'Notes:', ...[...said.values()].filter(Boolean).map((text) => `- ${text}`), ...(lines.length ? ['Lines:', ...lines] : [])].join('\n')
}
