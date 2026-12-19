// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The chunks a first slate asks for: first the start page's question (/new), the canvas page itself, its toolbar and
// a slate made from a brief (all four load with import() since public routes stopped carrying the engine,
// 2026-12-11), the canvas's presence corner (its own chunk since 2026-12-15), then, in four rounds once it opens, Ask Slatebox, a board's conversation and its chat grammar, the
// live-editing link (yjs, y-websocket), the boards and their rules, Undo/Redo and the board controls, and the library. Paths are relative to
// client/canvas-prefetch.js.
export const SLATE_CHUNKS = Object.freeze([
  '../imports/ui/pages/FirstSlate',
  '../imports/ui/pages/Canvas',
  '../imports/ui/components/CanvasToolbar',
  '../imports/ui/pages/NewCreativeSlate',
  // who's here and the agents on the slate, out of the canvas page's chunk since 2026-12-15 (common/later-parts.mjs)
  '../imports/ui/components/presence/CanvasPresence',
  '../imports/ui/components/NativeCanvasConversation',
  '../imports/ui/components/workshop/WorkshopConversation',
  '../imports/api/common/board-chat.mjs',
  '../imports/ui/components/UndoRedoControls',
  '../imports/ui/components/library/LibraryView',
  'yjs',
  'y-websocket',
  'slateboxjs/boards',
  'slateboxjs/workshops/behaviour',
  'slateboxjs/workshops/controls',
])

/**
 * Edit on a diagram link (/draw): the page that keeps the diagram, then the slate it opens. Fetched ahead of the press
 * (server/first-load/slate-code.mjs), and by the app when they are not here yet (client/canvas-prefetch.js).
 */
export const DRAW_PAGE_CHUNK = '../imports/ui/pages/DrawLink'
export const DRAW_CHUNKS = Object.freeze([DRAW_PAGE_CHUNK, ...SLATE_CHUNKS])
