// One file somebody brings, taken apart: its format found and its diagram read, or a document's words. The server does it in
// a process of its own (../apart/files.mjs); where there is none (a test), it is done here. Pure.
import { formatOf, readDiagram } from './index.mjs'
import { sourceOf } from './documents.mjs'

/**
 * document: the agent reads it → { source } (documents.mjs sourceOf). Else → { format, model }, format null when it is none
 * Slatebox reads. format: given, or found by fileName and what the file holds. name: the title of an outline.
 */
export function takeApart(bytes, { document, format: given, fileName, name, maxBytes }) {
  if (document) return { source: sourceOf('document', bytes, { maxBytes }) }
  const format = formatOf(fileName, bytes, given)
  return format ? { format, model: readDiagram(format, bytes, { name, maxBytes }) } : { format: null }
}
