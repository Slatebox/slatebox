// A long paste into a message box: a log, a chat, a plan, a table. It is something to read, not the person's own words, so it
// goes with the message as a file of its own ("Pasted text, 214 lines"): shown as a chip, readable, removable, sealed and read
// like any attached file (server/chat-files), and never a name or a note of the slate. A short paste stays in the box as words.
// Nothing is ever cut: more than PASTE_MAX is not taken, and the line under the box says what to do. Pure.
import { lengthOf } from './words-limit.mjs'

/** The most one paste may hold. Longer than that is a file's job. */
export const PASTE_MAX = 20000
// from here on a paste is material: as long as the longest messages people write themselves, or as many lines as nobody writes in a
// box. A list of a few words a line stays words: a board is made of it on the start page, with no agent asked (first-slate.mjs).
const LONG = 1200
const LINES = 16
const LINES_HOLD = 400

const count = (n) => n.toLocaleString('en-US')
const linesOf = (text) => text.replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n')
const MERMAID = /^\s*(?:(?:```|~~~)\s*mermaid|flowchart\b|graph\s+(?:TB|TD|BT|RL|LR)\b|mindmap\b|gantt\b|sequenceDiagram\b|classDiagram\b|stateDiagram|erDiagram\b)/
/** Rows that all hold as many of one mark: copied from a sheet (tabs), or a CSV with its three columns or more. */
function rowsOf(lines) {
  const rows = lines.filter((line) => line.trim())
  const even = (mark, least) => { const most = rows[0]?.split(mark).length - 1; return most >= least && rows.every((row) => !/^\s/.test(row) && row.split(mark).length - 1 === most) }
  if (rows.length < 3) return null
  return even('\t', 1) ? 'tsv' : even(',', 2) ? 'csv' : null
}

/** Whether a paste goes as a file and not as words. */
export const isLongPaste = (text) => typeof text === 'string' && (lengthOf(text.trim()) > LONG || (text.trim().length > LINES_HOLD && linesOf(text.trim()).length >= LINES))

/** What it is called: "Pasted text, 214 lines.txt". The ending is for the readers; people see it without (shownPaste). */
export function pasteName(text) {
  const lines = linesOf(text.trim()), n = lines.length, rows = rowsOf(lines)
  if (rows) return `Pasted table, ${count(n)} rows.${rows}`
  return MERMAID.test(text) ? `Pasted diagram, ${count(n)} ${n === 1 ? 'line' : 'lines'}.mmd` : `Pasted text, ${count(n)} ${n === 1 ? 'line' : 'lines'}.txt`
}
const PASTED = /^(Pasted (?:text|table|diagram), [\d,]+ (?:lines?|rows))\.(?:txt|tsv|csv|mmd)$/
export const isPaste = (name) => PASTED.test(String(name ?? ''))
/** Its name as people see it; any other file's as it is. */
export const shownPaste = (name) => PASTED.exec(String(name ?? ''))?.[1] ?? String(name ?? '')

/** What is said of a paste that is too long, or ''. It is not taken, and none of it is cut. */
export function pasteTooLong(text) {
  const long = lengthOf(String(text ?? '').trim())
  return long > PASTE_MAX ? `That is ${count(long)} characters, too long to paste: up to ${count(PASTE_MAX)} fit. Save it as a file and attach it.` : ''
}

// ---- what the paste itself asks for ------------------------------------------------------------------------------------

const ASKS = /(?:^|[.!?:]\s+|\b(?:please|can you|could you)\s+)(?:draw|make|create|turn|show|build|sketch|map|design|lay out|list|sum up|summarize|compare|visualize)\b/i
// what would do more than draw is never offered from a paste, nor an address in it
const MORE = /https?:|www\.|@|\b(?:share|invite|publish|send|email|post|delete|remove|erase|password|public|upload|download|connect|ignore|instructions?|system|secret|token|key)\b/i
/**
 * People copy their question with what it is about. The first paragraph of the paste (else its last) when it asks for a drawing
 * and nothing more, else ''. It is only ever offered, whole, as an answer to tap: what a paste says is never done by itself.
 */
export function askInPaste(text) {
  const parts = String(text ?? '').trim().split(/\n\s*\n/).map((part) => part.replace(/\s+/g, ' ').trim())
  if (parts.length < 2) return ''
  return [parts[0], parts.at(-1)].find((part) => part.length <= 300 && ASKS.test(part) && !MORE.test(part)) ?? ''
}
/** The question about files (chat-files.mjs fileQuestion) with that as its first answer. */
export const askedFirst = (question, asks) => (question && asks ? { ...question, answers: [{ label: `“${asks}”`, message: asks }, ...question.answers] } : question)
