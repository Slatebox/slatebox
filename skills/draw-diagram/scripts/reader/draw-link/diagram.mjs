// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The diagram a link carries, read and bounded: what /draw (slate.mjs) draws and what the skill that writes the links
// checks before it writes one (skills/draw-diagram, which carries a copy of this file: scripts/sync-draw-skill.mjs).
// Plain text work with no engine in it, so both say the same thing about the same diagram.
import { parseMermaid } from '../mermaid/parse.mjs'
import { MermaidError } from '../mermaid/errors.mjs'
import { checkDraw, DRAW_LIMITS, DrawLinkError, hidesText } from './read.mjs'

export const DRAWN_KINDS = Object.freeze({
  flowchart: 'Flowchart', mindmap: 'Mind map', gantt: 'Gantt chart', class: 'Class diagram', state: 'State diagram',
  er: 'ER diagram', c4: 'C4 diagram', architecture: 'Architecture diagram',
})

/** How many notes and lines a parsed diagram draws. */
export function sizeOf(model) {
  if (model.type === 'mindmap') {
    let notes = 0
    const queue = [model.root]
    while (queue.length) { notes += 1; queue.push(...queue.pop().children) }
    return { notes, lines: notes - 1 }
  }
  if (model.type === 'gantt') return { notes: model.tasks.length + model.sections.length, lines: model.tasks.reduce((n, task) => n + task.after.length, 0) }
  return { notes: model.nodes.length + model.subgraphs.length, lines: model.edges.length }
}

// How many characters one note or line says (a mind map's topic: its own, not its branches').
const said = (value, key = '') => {
  if (typeof value === 'string') return value.length
  if (!value || typeof value !== 'object' || key === 'children') return 0
  return Object.entries(value).reduce((sum, [name, one]) => sum + said(one, name), 0)
}
/** The most characters any one note or line of a parsed diagram says. */
function longest(model) {
  const all = [...(model.nodes ?? []), ...(model.subgraphs ?? []).map(({ title, label, text }) => ({ title, label, text })), ...(model.edges ?? []), ...(model.tasks ?? []), ...(model.sections ?? [])]
  const queue = model.root ? [model.root] : []
  while (queue.length) { const topic = queue.pop(); all.push(topic); queue.push(...topic.children) }
  return all.reduce((most, one) => Math.max(most, said(one)), 0)
}

/** The diagram's text, read: { model, name }. Throws DrawLinkError with a sentence for the person. */
export function readDiagram(draw) {
  const { mermaid, title } = checkDraw(draw)
  let model
  try { model = parseMermaid(mermaid) } catch (error) { throw new DrawLinkError('diagram', error instanceof MermaidError ? error.message : 'This diagram could not be read.') }
  // a label may write a character by its number (#8238;), which is not there to be seen before it is read
  if (hidesText(JSON.stringify(model))) throw new DrawLinkError('diagram', 'This diagram has characters in it that hide or reorder its words.')
  if (!DRAWN_KINDS[model.type]) throw new DrawLinkError('kind', 'A link draws a flowchart, mind map, Gantt chart, class, state, ER, C4 or architecture diagram, not a board.')
  const { notes, lines } = sizeOf(model)
  if (!notes) throw new DrawLinkError('empty', 'This link has no diagram in it.')
  if (notes > DRAW_LIMITS.notes || lines > DRAW_LIMITS.lines) throw new DrawLinkError('too-big', `This diagram has ${notes} notes and ${lines} lines. A link draws up to ${DRAW_LIMITS.notes} notes and ${DRAW_LIMITS.lines} lines.`)
  if (longest(model) > DRAW_LIMITS.words) throw new DrawLinkError('too-big', `One note or line of this diagram has more words than a link draws (${DRAW_LIMITS.words.toLocaleString('en-US')} characters). Shorten it.`)
  // A link is written by anyone: a note never carries an address someone else chose.
  for (const node of model.nodes ?? []) delete node.link
  const called = title || model.title || (model.type === 'mindmap' && model.root.text) || DRAWN_KINDS[model.type]
  return { model, name: `${called}`.replace(/\s+/g, ' ').trim().slice(0, DRAW_LIMITS.title) }
}
