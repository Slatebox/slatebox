// On a page that opens a slate (/new, /canvas/<id>), the slate's chunks are fetched at start, beside the guest and
// the slate being made, instead of in four rounds once the slate is open (imports/api/client/first-load.mjs). The
// canvas page is one of them: public routes never load it. On My Slates, for someone signed in: the list and the canvas.
import { Meteor } from 'meteor/meteor'
import { DRAW_PAGE_CHUNK } from '../imports/api/common/slate-chunks.mjs'
import { AUTH_CHUNKS, HOME_CHUNKS, SLATE_CHUNKS, homeStart, opensHome, opensSlate, prefetchSlateChunks, startPage, startPageFirst } from '../imports/api/client/first-load.mjs'
import { firstPage } from '../imports/api/common/draw-hand-off.mjs'
import { opensStartPage } from '../imports/api/client/start-arrival.mjs'
import { rememberFetches } from '../imports/api/client/sliced-import-meteor'

// Never called: each literal import() tells the bundler this file may load that chunk, so module.prefetch below
// walks the chunk's whole tree (a prefetch by a name the bundler does not know from this file fetched only part of
// it, and a slate opened while that part was in flight failed to load the board's rules). One entry per SLATE_CHUNKS, HOME_CHUNKS and AUTH_CHUNKS id.
export const CHUNK_IMPORTS = {
  '../imports/ui/pages/DrawLink': () => import('../imports/ui/pages/DrawLink'),
  '../imports/ui/pages/FirstSlate': () => import('../imports/ui/pages/FirstSlate'),
  '../imports/ui/components/make/DoorPage': () => import('../imports/ui/components/make/DoorPage'),
  '../imports/ui/pages/Canvas': () => import('../imports/ui/pages/Canvas'),
  '../imports/ui/studioParts': () => import('../imports/ui/studioParts'),
  '../imports/ui/components/CanvasToolbar': () => import('../imports/ui/components/CanvasToolbar'),
  '../imports/ui/pages/NewCreativeSlate': () => import('../imports/ui/pages/NewCreativeSlate'),
  '../imports/ui/pages/MySlates': () => import('../imports/ui/pages/MySlates'),
  '../imports/ui/components/AccountMenu': () => import('../imports/ui/components/AccountMenu'),
  '../imports/ui/components/billing/pay/PaySheetHost': () => import('../imports/ui/components/billing/pay/PaySheetHost'),
  '../imports/ui/components/presence/CanvasPresence': () => import('../imports/ui/components/presence/CanvasPresence'),
  '../imports/ui/components/NativeCanvasConversation': () => import('../imports/ui/components/NativeCanvasConversation'),
  '../imports/ui/components/workshop/WorkshopConversation': () => import('../imports/ui/components/workshop/WorkshopConversation'),
  '../imports/api/common/board-chat.mjs': () => import('../imports/api/common/board-chat.mjs'),
  '../imports/ui/components/UndoRedoControls': () => import('../imports/ui/components/UndoRedoControls'),
  '../imports/ui/components/library/LibraryView': () => import('../imports/ui/components/library/LibraryView'),
  '../imports/ui/pages/Login': () => import('../imports/ui/pages/Login'),
  '../imports/ui/pages/SignUp': () => import('../imports/ui/pages/SignUp'),
  '../imports/ui/common/Register': () => import('../imports/ui/common/Register'),
  'yjs': () => import('yjs'),
  'y-websocket': () => import('y-websocket'),
  'slateboxjs/boards': () => import('slateboxjs/boards'),
  'slateboxjs/workshops/behaviour': () => import('slateboxjs/workshops/behaviour'),
  'slateboxjs/workshops/controls': () => import('slateboxjs/workshops/controls'),
}

Meteor.startup(() => {
  // the app started on /draw by Edit or Share (draw-hand-off.mjs) is on its way to the diagram's slate
  if (firstPage(window)) {
    rememberFetches()
    // its own page in a request of its own, first: the guest and the slate are made while the canvas comes
    prefetchSlateChunks(module, [DRAW_PAGE_CHUNK])
    setTimeout(() => { prefetchSlateChunks(module, SLATE_CHUNKS).catch(() => { /* each loads again when the page asks for it */ }) }, 0)
    return
  }
  // /login and /signup: their form, beside the first render instead of after it
  const auth = AUTH_CHUNKS[window.location.pathname.replace(/\/+$/, '')]
  if (auth) { rememberFetches(); prefetchSlateChunks(module, auth).catch(() => { /* each loads again when the page asks for it */ }) }
  // what the prefetch brings is remembered, so the canvas still runs in slices when the page asks for it (SBRoutes.jsx);
  // a first visit on / goes straight to /new (first-load.mjs homeStart), so it is a slate's page too
  if (opensSlate(window.location.pathname) || homeStart(document, window.location.pathname) || opensHome(window.location.pathname, () => window.localStorage)) rememberFetches()
  const designs = Meteor.settings.public?.design?.on === true
  // a first visit on / goes straight to /new (first-load.mjs homeStart): the same chunks
  const slate = opensSlate(window.location.pathname) || homeStart(document, window.location.pathname)
  // the slate's own files, with the studio's part of the canvas (withStudio.mjs)
  const canvas = () => {
    if (designs) prefetchSlateChunks(module, ['../imports/ui/studioParts']).catch(() => { /* asked for again */ })
    return prefetchSlateChunks(module, SLATE_CHUNKS).catch(() => { /* each loads again when the page asks for it */ })
  }
  // "What should we make?" (designs on) is a part of the start page of its own: it comes first and alone, so on a slow phone it
  // never shares the line with a canvas nobody has asked for yet. The canvas follows once the page
  // stands, while the person looks and types: asked for earlier, all the page's own later imports would wait behind it (startLine).
  // Designs off, the start page's question comes first in the same way, for whoever is asked it (start-arrival.mjs).
  if (slate && opensStartPage(window, { designs })) startPageFirst((ids) => prefetchSlateChunks(module, ids), canvas, startPage, { designs })
  else if (slate) canvas()
  else if (opensHome(window.location.pathname, () => window.localStorage)) prefetchSlateChunks(module, HOME_CHUNKS).catch(() => { /* the same */ })
})
