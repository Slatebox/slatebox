// Ask Slatebox's facilitation router (U5; runs before the U1 chat-intents/index.mjs matcher in NativeCanvasConversation send()).
// Ask Slatebox's action router (conversational parity): what a message asks Slatebox to DO on the slate
// (start a vote, delete this slate, sync with Linear...), read from data rows before the drawing model
// sees it. A row names the registry action it runs, so a chat path and the matching MCP tool, exec
// method and /api/v1 route are one action. No match: the message goes on to the usual routes.
//
// Row shape: { intent, match(words, raw) -> params|null  (or patterns: [RegExp]), actionId, card,
//   confirm?, personOnly?, personOnlyReason?, mcpTool }.
// Each unit owns its row module; this file only orders them. (U5 added this file with its own rows
// because the U1 router had not landed yet: U1's index takes its place and keeps facilitation.mjs.)
import { FACILITATION_ROWS, commandWords } from './facilitation.mjs'

export const ROW_MODULES = Object.freeze([
  { id: 'facilitation', rows: FACILITATION_ROWS },
])

export const FACILITATION_ROUTER_ROWS = Object.freeze(ROW_MODULES.flatMap((module) => module.rows.map((row) => ({ ...row, module: module.id }))))

const MAX_WORDS = 400

function paramsOf(row, words, raw, ctx) {
  if (typeof row.match === 'function') return row.match(words, raw, ctx) ?? null
  for (const pattern of row.patterns || []) {
    const m = words.match(pattern)
    if (m) return { ...(m.groups || {}) }
  }
  return null
}

/**
 * The action a message asks for, or null. Long messages and several lines are never commands (a
 * pasted outline, a description to draw), so they go on to the drawing model as they always did.
 * ctx (optional): { factsHere } false on a slate whose notes carry no facts, so a fact edit ("change the 6 to 7")
 * stays a drawing edit there (infographic-facts.mjs).
 */
export function matchFacilitationIntent(message, ctx = {}) {
  const raw = String(message ?? '')
  if (!raw.trim() || raw.length > MAX_WORDS || /\n/.test(raw.trim())) return null
  const words = commandWords(raw)
  if (!words) return null
  for (const row of FACILITATION_ROUTER_ROWS) {
    const params = paramsOf(row, words, raw, ctx || {})
    if (!params) continue
    const { match: _m, patterns: _p, ...rest } = row
    return { ...rest, params }
  }
  return null
}
