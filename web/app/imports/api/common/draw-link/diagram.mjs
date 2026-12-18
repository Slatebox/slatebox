// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The diagram a link carries, read and bounded: what /draw (slate.mjs) draws and what the skill that writes the links
// checks before it writes one (skills/draw-diagram, which carries a copy of this file: scripts/sync-draw-skill.mjs).
// Plain text work with no engine in it, so both say the same thing about the same diagram.
import { parseMermaid } from '../mermaid/parse.mjs'
import { checkDraw, DRAW_LIMITS, DrawLinkError } from './read.mjs'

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

/** The diagram's text, read: { model, name }. Throws DrawLinkError with a sentence for the person. */
export function readDiagram(draw) {
  const { mermaid, title } = checkDraw(draw)
  let model
  try { model = parseMermaid(mermaid) } catch (error) { throw new DrawLinkError('diagram', error?.message || 'This diagram could not be read.') }
  if (!DRAWN_KINDS[model.type]) throw new DrawLinkError('kind', 'A link draws a flowchart, mind map, Gantt chart, class, state, ER, C4 or architecture diagram, not a board.')
  const { notes, lines } = sizeOf(model)
  if (notes > DRAW_LIMITS.notes || lines > DRAW_LIMITS.lines) throw new DrawLinkError('too-big', `This diagram has ${notes} notes and ${lines} lines. A link draws up to ${DRAW_LIMITS.notes} notes and ${DRAW_LIMITS.lines} lines.`)
  // A link is written by anyone: a note never carries an address someone else chose.
  for (const node of model.nodes ?? []) delete node.link
  const said = title || model.title || (model.type === 'mindmap' && model.root.text) || DRAWN_KINDS[model.type]
  return { model, name: `${said}`.replace(/\s+/g, ' ').trim().slice(0, DRAW_LIMITS.title) }
}
