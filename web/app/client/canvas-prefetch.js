// On a page that opens a slate (/new, /canvas/<id>), the slate's chunks are fetched at start, beside the guest and
// the slate being made, instead of in four rounds once the slate is open (imports/api/client/first-load.mjs).
import { Meteor } from 'meteor/meteor'
import { SLATE_CHUNKS, opensSlate, prefetchSlateChunks } from '../imports/api/client/first-load.mjs'

// Never called: each literal import() tells the bundler this file may load that chunk, so module.prefetch below
// walks the chunk's whole tree (a prefetch by a name the bundler does not know from this file fetched only part of
// it, and a slate opened while that part was in flight failed to load the board's rules). One entry per SLATE_CHUNKS id.
export const CHUNK_IMPORTS = {
  '../imports/ui/components/NativeCanvasConversation': () => import('../imports/ui/components/NativeCanvasConversation'),
  '../imports/ui/components/workshop/WorkshopConversation': () => import('../imports/ui/components/workshop/WorkshopConversation'),
  '../imports/api/common/board-chat.mjs': () => import('../imports/api/common/board-chat.mjs'),
  '../imports/ui/components/UndoRedoControls': () => import('../imports/ui/components/UndoRedoControls'),
  '../imports/ui/components/library/LibraryView': () => import('../imports/ui/components/library/LibraryView'),
  'yjs': () => import('yjs'),
  'y-websocket': () => import('y-websocket'),
  'slateboxjs/boards': () => import('slateboxjs/boards'),
  'slateboxjs/workshops/behaviour': () => import('slateboxjs/workshops/behaviour'),
  'slateboxjs/workshops/controls': () => import('slateboxjs/workshops/controls'),
}

Meteor.startup(() => {
  if (opensSlate(window.location.pathname)) prefetchSlateChunks(module, SLATE_CHUNKS).catch(() => { /* each loads again when the page asks for it */ })
})
