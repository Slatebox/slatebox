// The canvas page's presence, one chunk (canvas lazy panels, 2026-12-15; common/later-parts.mjs): agents on the slate
// (their cursors, frames and suggestions: AgentPresenceListener) and the corner's pill of who's here (CornerPresence).
// Fetched with the canvas (first-load.mjs SLATE_CHUNKS), run once the canvas page asks for it.
export { default as AgentPresenceListener } from '../AgentPresenceListener'
export { default as CornerPresence } from './CornerPresence'
// an agent's change to a board's cards, in one line with Undo (AgentBoardMoves.jsx)
export { default as AgentBoardMoves } from './AgentBoardMoves'
// the words of a field that was open as the page went away, given back (TypedWords.jsx)
export { default as TypedWords } from './TypedWords'
// a note others deleted while this person writes in it: Keep mine, or Let it go (NoteGone.jsx)
export { default as NoteGone } from './NoteGone'
