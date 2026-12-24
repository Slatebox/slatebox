// A chat change that recolors a page can leave the words on it unreadable: light words on a page that turns light. The
// preview says so before Keep. Only what the change itself brings: words that were as hard to read before are left out.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { checkPage, field } from 'slateboxjs/design'
import { designHere } from '../../imports/api/common/design/flag.mjs'

const NAMED = 3
// No fonts here: about how wide words are, near enough to tell what is behind them.
const measure = (text, options, size) => text.length * size * 0.55
const hard = (nodes, pageId) =>
  new Map(checkPage({ nodes }, pageId, { measure }).issues.filter((issue) => issue.code === 'contrast').map((issue) => [issue.noteIds[0], issue]))
const pagesOf = (nodes) => nodes.filter((node) => field(node.options, 'page')).map((node) => node.options.id)

/** → { rule: 'words_lost', count, words } for the pages the writes change, or null. */
export function wordsLost(board, writes, shareId) {
  if (!designHere()) return null
  try {
    const before = (board?.nodes || []).filter((node) => node?.options)
    const known = new Set(pagesOf(before))
    if (!known.size) return null
    let slate = structuredClone({ ...board, nodes: before }), changed = false
    for (const { method, input, body } of writes || []) {
      if (method !== 'slates.applyOperations' || input?.shareId !== shareId || !Array.isArray(body?.operations)) continue
      slate = applyPlanToJSON(slate, { message: 'Preview', operations: body.operations }, { requireMatches: false }).slate
      changed = true
    }
    if (!changed) return null
    const lost = pagesOf(slate.nodes).filter((id) => known.has(id)).flatMap((id) => {
      const was = hard(before, id)
      return [...hard(slate.nodes, id)].filter(([note, issue]) => !(was.get(note)?.measured.value <= issue.measured.value))
    })
    const called = ([note]) => {
      const text = `${slate.nodes.find((node) => node.options.id === note).options.text}`.replace(/\s+/g, ' ').trim()
      return `"${text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text}"`
    }
    return lost.length ? { rule: 'words_lost', count: lost.length, words: lost.slice(0, NAMED).map(called) } : null
  } catch {
    // What cannot be looked at is not guessed at, and never stops the preview.
    return null
  }
}
