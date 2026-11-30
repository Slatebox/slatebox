// Mermaid (.mmd, or a Markdown file with a ```mermaid block) and plain outlines (Markdown bullets
// and headings, or indented lines), read by the Mermaid import's own readers (mermaid/parse.mjs,
// mermaid/outline.mjs) so a file and pasted text draw the same.
import { extractMermaid, MermaidError, parseMermaid } from '../../../imports/api/common/mermaid/parse.mjs'
import { parseOutline } from '../../../imports/api/common/mermaid/outline.mjs'
import { DiagramImportError } from '../common.mjs'

const CODES = { mermaid_invalid: 'diagram_invalid', mermaid_unsupported: 'diagram_unsupported', mermaid_too_large: 'diagram_too_large' }

function asImportError(error) {
  if (error instanceof MermaidError) return new DiagramImportError(CODES[error.code] || 'diagram_invalid', error.message)
  return error
}

const HEAD = /^\s*(flowchart|graph|mindmap|gantt|sequenceDiagram|classDiagram|stateDiagram|erDiagram|journey|pie|gitGraph|timeline)\b/m
/** Mermaid source, or Markdown holding a mermaid block. */
export const sniffMermaid = (text) => /^\s*(```|~~~)\s*mermaid/m.test(text) || HEAD.test(extractMermaid(text).replace(/^\s*---[\s\S]*?---\s*/, '').replace(/^\s*%%[^\n]*\n/gm, '').split('\n').find((l) => l.trim()) || '')

export function readMermaid(text) {
  try {
    return parseMermaid(String(text))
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
