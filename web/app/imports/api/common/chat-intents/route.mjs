// The one order Ask Slatebox reads an action said in words, for every chat that takes a message on a slate:
// the slate's own Ask Slatebox (NativeCanvasConversation.jsx ask()) and a board's or workshop's chat
// (workshop/WorkshopConversation.jsx submit()). Owner rule (2026-12-04): everything is conversational,
// everywhere, so "connect PostHog", "import from Canva", "download as PDF", "share with ana@example.com as viewer"
// and "start a vote" answer with the same card on a board as on a plain slate, BEFORE a board edit or a drawing
// (a board must never draft a "PostHog" card).
// MIT, pure (no Meteor): scripts/board-chat-intents.test.mjs.
//
// The order (the same as NativeCanvasConversation ask(), which the test checks):
//   agentConnect agent-connect.mjs matchAgentConnect   → { kind: 'agentConnect', match: { say } } (how to connect an agent over MCP)
//   toolBoard    tool-board.mjs matchToolBoard         → { kind: 'toolBoard', match: { message } } ("a board of my open PRs")
//   import       import-match.mjs matchImportIntent    → { kind: 'import', match }
//   share etc.   share-present.mjs matchSharePresent   → { kind: 'sharePresent', match }
//   facilitation facilitation-match.mjs                → { kind: 'facilitation', match }
//   connect, export (index.mjs matchChatIntent)        → { kind: 'intent', match }
import { matchChatIntent, needsVendors } from './index.mjs'
import { matchAgentConnect } from './agent-connect.mjs'
import { matchToolBoard } from './tool-board.mjs'
import { matchImportIntent } from './import-match.mjs'
import { matchSharePresent } from './share-present.mjs'
import { matchFacilitationIntent } from './facilitation-match.mjs'

export const ROUTE_ORDER = Object.freeze(['agentConnect', 'toolBoard', 'import', 'sharePresent', 'facilitation', 'intent'])

/** Whether the message might name a vendor, so the caller reads the gallery (once) before routing it. */
export const routeNeedsVendors = (message) => needsVendors(message)

// A board's own sentences that the router would otherwise take: a grid sheet prints and saves itself as a PDF
// (grid-chat.mjs "print page 2", "export a PDF"), through the page's print control.
const GRID_PRINT = /\b(?:print|pdf)\b/i

/**
 * The import step, the one both chats read (NativeCanvasConversation ask() and, through routeChatIntent, a board's chat):
 * { kind: 'import', match } or null. match.card names the card (picker, file, google); a tool this server has not
 * turned on (SharePoint and OneDrive while their switch is off) matches with no card and match.say, its plain words
 * (MICROSOFT_CHAT_OFF): said as the reply, with no card and no agent call.
 * ctx: { importSources, importUnavailable, acceptImportCard(name) → boolean }
 */
export function routeImport(message, ctx = {}) {
  const here = ctx || {}
  const match = matchImportIntent(String(message ?? ''), { importSources: here.importSources || [], importUnavailable: here.importUnavailable || [] })
  if (!match) return null
  if (!match.card) return typeof match.say === 'string' && match.say ? { kind: 'import', match } : null
  return typeof here.acceptImportCard !== 'function' || here.acceptImportCard(match.card) ? { kind: 'import', match } : null
}

/**
 * What a chat message asks the router for, or null (the message goes on: a board edit, the library, a drawing).
 * ctx: { origin (this app's, for the MCP address), importSources, importUnavailable, acceptImportCard(name) → boolean, rooms, live, places, links,
 *        vendors, onSlate (the agents invited here: slateAgentsForIntents), shareId, integrations, student (this page has no picture search: no picture card), board (a workshop model, when the chat is a board's), boardOwns(text) → boolean (the board's own sentences read it),
 *        factsHere (the slate's notes carry facts: a fact edit is read only then) }
 * On a board, a slate control (facilitation: "turn on the grid", "set the background to blue") that is also one of the
 * board's own sentences stays the board's (its grid lines, its lanes' colors); connect, import, export, share and present
 * are never board sentences, so they always route.
 */
export function routeChatIntent(message, ctx = {}) {
  const text = String(message ?? '')
  if (!text.trim()) return null
  const here = ctx || {}
  const agent = matchAgentConnect(text, { origin: here.origin })
  if (agent) return { kind: 'agentConnect', match: agent }
  const toolBoard = here.student ? null : matchToolBoard(text)
  if (toolBoard) return { kind: 'toolBoard', match: toolBoard }
  const imported = routeImport(text, here)
  if (imported) return imported
  const shared = matchSharePresent(text, { rooms: Boolean(here.rooms), live: Boolean(here.live), places: here.places, solids: Boolean(here.solids), links: Boolean(here.links) })
  if (shared) return { kind: 'sharePresent', match: shared }
  const facilitation = matchFacilitationIntent(text, { factsHere: Boolean(here.factsHere) })
  if (facilitation) return here.board && typeof here.boardOwns === 'function' && here.boardOwns(text) ? null : { kind: 'facilitation', match: facilitation }
  const intent = matchChatIntent(text, { vendors: here.vendors || [], onSlate: here.onSlate || [], shareId: here.shareId, integrations: here.integrations, student: here.student })
  if (intent) {
    if (here.board?.kind === 'grid' && intent.intent.startsWith('export.') && GRID_PRINT.test(text)) return null
    return { kind: 'intent', match: intent }
  }
  return null
}

const small = (value) => { try { return JSON.stringify(value).length < 20000 } catch { return false } }
const plainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/**
 * A routed turn's card as a chat keeps it on this device (localStorage), checked again when read back, or null:
 * { type: 'intent', intent } | { type: 'import', card } | { type: 'sharePresent', match } | { type: 'card', card } | { type: 'link', shareId }
 */
export function storedRouted(value, storeIntent) {
  if (!plainObject(value)) return null
  if (value.type === 'intent') { const intent = storeIntent(value.intent); return intent ? { type: 'intent', intent } : null }
  if (value.type === 'import') return plainObject(value.card) && typeof value.card.name === 'string' && /^[A-Za-z][A-Za-z-]{0,30}$/.test(value.card.name) && small(value.card) ? { type: 'import', card: value.card } : null
  if (value.type === 'sharePresent') return plainObject(value.match) && typeof value.match.intent === 'string' && small(value.match)
    ? { type: 'sharePresent', match: { intent: value.match.intent.slice(0, 60), params: plainObject(value.match.params) ? value.match.params : {}, typed: value.match.typed !== false } } : null
  if (value.type === 'card') return plainObject(value.card) && typeof value.card.kind === 'string' && small(value.card) ? { type: 'card', card: value.card } : null
  if (value.type === 'link') return typeof value.shareId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value.shareId) ? { type: 'link', shareId: value.shareId } : null
  return null
}
