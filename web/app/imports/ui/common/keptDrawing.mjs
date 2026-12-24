// What the page does as a drawing previewed in Ask Slatebox is kept (Canvas.jsx, beside a board and without one). The
// server saved it, SlateOperationListener draws it here as one step its person can undo, and the view stays with it:
// the page is never opened again for it.
import { voiceIsLive } from '../voice/voiceReload'

/**
 * `kept`: what .keep answered ({ revisions, nativeConversationRevision }). `keepView`: useConversationPreview's.
 * `holdRevision(revision)`: the page has this revision of the conversation now. `giveScreen()`: Ask Slatebox closes.
 *
 * On a phone the sheet gives the screen to a flyer or another page just kept, as it does to a board, and to a drawing too
 * small to read above it; not while something waits in the conversation (`stay`: a presentation to make) or they are
 * talking with the agent there.
 */
export default function keptDrawing(kept, { slate, stay = false, keepView, holdRevision, giveScreen }) {
  if (slate && Number.isInteger(kept.nativeConversationRevision)) {
    // It fences this page's autosave from now on, and is not "a teammate's" newer drawing.
    slate.nativeConversationRevision = kept.nativeConversationRevision
    holdRevision(kept.nativeConversationRevision)
  }
  const drawn = keepView()
  if (!(drawn?.page || drawn?.small) || stay || window.innerWidth >= 600 || voiceIsLive()) return
  giveScreen()
}
