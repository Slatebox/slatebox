// The app's header names a slate the way the server's shell said it would, until the app has loaded the slate (canvas
// hand-off CLS, 2026-12-16). The canvas page's header (CanvasToolbar.jsx) mounts before the slate has loaded, and said
// 'Untitled slate' with no line under it; at the hand-off it became the slate's name with 'Public' under it, and on a
// phone the name grew from one line to two and Sign in moved 72 px (CLS 0.002 at the moment the shell went, in every
// slow run). The server's shell (server/first-load/canvas-shell.mjs shellHeaderOf) carries the header's words for its
// own slate: the stored name and who may see it. The header shows those until the slate has loaded and the page is
// drawn, so the header's first frame is already its last.
//
// MIT, no Meteor, no React (scripts/canvas-handoff-cls.test.mjs).
import { pageDrawn } from './page-drawn.mjs'

export const CANVAS_SHELL_ID = 'sb-canvas'
const VISIBILITY = Object.freeze({
  private: Object.freeze({ isPrivate: true, isUnlisted: false, isPublic: false }),
  unlisted: Object.freeze({ isPrivate: false, isUnlisted: true, isPublic: false }),
  public: Object.freeze({ isPrivate: false, isUnlisted: false, isPublic: true }),
})

/** The slate's share id in a canvas page's path (/canvas/<id>, /canvas/<id>/<note>), else null. */
export function canvasShareId(pathname) {
  const parts = String(pathname ?? '').split('/')
  if (parts[0] !== '' || parts[1] !== 'canvas' || parts.length < 3 || parts.length > 4) return null
  return /^[A-Za-z0-9_-]{1,80}$/.test(parts[2]) && parts[2] !== 'new' ? parts[2] : null
}

/**
 * The shell's words for the header of the slate at `pathname`: { name, privacy } (privacy as Canvas.jsx keeps it in
 * slatePrivacy), or null: no shell, another slate's, or once the page is drawn and the app has loaded the slate itself
 * (`loaded`). The shell stays in the page after the hand-off (hidden by CSS), so both are asked.
 */
export function serverShellHeader(pathname, { loaded = false, doc = globalThis.document } = {}) {
  const share = canvasShareId(pathname)
  if (!share || (loaded && pageDrawn(doc))) return null
  const shell = doc?.getElementById?.(CANVAS_SHELL_ID)
  if (!shell?.getAttribute || shell.getAttribute('data-share') !== share) return null
  const name = shell.getAttribute('data-name') ?? ''
  const privacy = VISIBILITY[shell.getAttribute('data-visibility')] ?? {}
  return { name, privacy }
}

/** Whether Canvas.jsx has said who may see the slate (it keeps {} until it has loaded one). */
export const hasPrivacy = (privacy) => Boolean(privacy) && Object.values(privacy).some((value) => value !== undefined && value !== null)
