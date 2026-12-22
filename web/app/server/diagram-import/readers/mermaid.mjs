// Mermaid (.mmd, or a Markdown file with a ```mermaid block) and plain outlines (Markdown bullets
// and headings, or indented lines), read by the Mermaid import's own readers (mermaid/parse.mjs,
// mermaid/outline.mjs) so a file and pasted text draw the same.
import { extractMermaid, MermaidError, parseMermaid } from '../../../imports/api/common/mermaid/parse.mjs'
import { boardAsFrames } from '../../../imports/api/common/mermaid/boards.mjs'
import { parseOutline } from '../../../imports/api/common/mermaid/outline.mjs'
import { DiagramImportError } from '../common.mjs'

const CODES = { mermaid_invalid: 'diagram_invalid', mermaid_unsupported: 'diagram_unsupported', mermaid_too_large: 'diagram_too_large' }

function asImportError(error) {
  if (error instanceof MermaidError) return new DiagramImportError(CODES[error.code] || 'diagram_invalid', error.message)
  return error
}

// (at a line's start, every space but a line break: \s takes those too, and a file of nothing but them took minutes)
const HEAD = /^[^\S\r\n\u2028\u2029]*(flowchart|graph|mindmap|gantt|sequenceDiagram|classDiagram|stateDiagram|erDiagram|journey|pie|gitGraph|timeline|kanban|quadrantChart|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment|architecture-beta)\b/m
/** Mermaid source, or Markdown holding a mermaid block. */
export const sniffMermaid = (text) => /^[^\S\r\n\u2028\u2029]*(```|~~~)\s*mermaid/m.test(text) || HEAD.test(extractMermaid(text).replace(/^\s*---[\s\S]*?---\s*/, '').replace(/^[^\S\r\n\u2028\u2029]*%%[^\n]*\n/gm, '').split('\n').find((l) => l.trim()) || '')

export function readMermaid(text) {
  try {
    const model = parseMermaid(String(text))
    // A file is drawn as notes: a kanban's columns and a quadrant chart's squares as frames
    // (Draw Mermaid, slates.importMermaid, makes them boards).
    if (model.type === 'kanban' || model.type === 'quadrant') return boardAsFrames(model, `A ${model.type === 'kanban' ? 'kanban' : 'quadrant chart'} from a file is drawn as frames of notes; paste it into Draw Mermaid to get a board.`)
    return model
  } catch (error) {
    throw asImportError(error)
  }
}

export function readOutline(text, { title } = {}) {
  try {
    return parseOutline(String(text).replace(/^﻿/, ''), title ? { title } : undefined)
  } catch (error) {
    throw asImportError(error)
  }
}
