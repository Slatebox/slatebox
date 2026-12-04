// Ask Slatebox's import router (U2; runs before U1's chat-intents/index.mjs matcher in NativeCanvasConversation send()).
// Ask Slatebox's action router (owner, 2026-12-04: "anything the user can do on the slate should be
// conversationally drivable in the Slatebox pane"): plain words matched to a registry action and the chat
// card that runs it, before the drawing fallback in NativeCanvasConversation.jsx send(). Pure data and
// matching (no Meteor, no React), so the tests and the transcript harness drive it directly.
//
// A row: { intent, match(text, ctx) -> params | null  (or patterns: [RegExp]), actionId, card, confirm?,
//   personOnly?, personOnlyReason?, mcpTool }. Any field may be a function of the matched params (an
// import's actionId is the picked source's own pick action). Each area keeps its rows in its own module
// (import.mjs: import pickers); this file only puts them in order and matches.
import { IMPORT_ROWS } from './import.mjs'

export const IMPORT_ROUTER_ROWS = Object.freeze([...IMPORT_ROWS])

const FIELDS = ['intent', 'actionId', 'card', 'confirm', 'personOnly', 'personOnlyReason', 'mcpTool', 'say']

/** The words as matched: one line, spaces collapsed, trimmed, at most 400 characters. */
export const chatWords = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 400)

/**
 * The first row the words (and ctx: { attachment?, importSources? }) match, resolved:
 * { intent, actionId, card, confirm, personOnly, personOnlyReason, mcpTool, params }, or null (the
 * message goes on as before: library, recipe, drawing).
 */
export function matchImportIntent(text, ctx = {}, rows = IMPORT_ROUTER_ROWS) {
  const words = chatWords(text)
  if (!words && !ctx?.attachment) return null
  const matched = (row) => {
    if (typeof row.match === 'function') return row.match(words, ctx || {})
    return (row.patterns || []).some((re) => re.test(words)) ? {} : null
  }
  let params = null
  const row = rows.find((candidate) => {
    params = matched(candidate)
    return Boolean(params)
  })
  if (!row) return null
  const unset = (field) => (field === 'confirm' || field === 'personOnly' ? false : null)
  return FIELDS.reduce((out, field) => {
    const value = typeof row[field] === 'function' ? row[field](params) : row[field]
    return { ...out, [field]: value === undefined ? unset(field) : value }
  }, { params })
}
