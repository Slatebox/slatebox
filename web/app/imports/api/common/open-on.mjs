// A slate may name the note a phone opens on (`options.openOn`, a note's id): several pages side by side are too small
// to read on a phone when the whole slate is framed, so the phone shows that note's full width instead, from its top
// (slateboxjs Slate.fitToWidth). The design starters name their first page (library-designs/kit.mjs finishStarter). A
// wider window frames the whole slate as always, and so does a slate whose named note is gone. The canvas
// (client/createSlate.js), the library's live slate (LibraryLiveSlate.jsx) and the server's first view of a public slate
// (server/first-load/canvas-shell-board.mjs) all ask here. Pure: no Meteor, no DOM.
import { isPhoneView } from './workshop-phone-view.mjs'

/** Room each side of the note, in slate units. */
export const OPEN_ON_PAD = 40

/** The box of the note a stored slate opens on, or null: none named, or no such note on it. */
export function openOnRegion(slate) {
  const id = slate?.options?.openOn
  if (typeof id !== 'string' || !id) return null
  const o = (Array.isArray(slate.nodes) ? slate.nodes : []).find((node) => node?.options?.id === id)?.options
  const region = o && { x: Number(o.x ?? o.xPos), y: Number(o.y ?? o.yPos), width: Number(o.width), height: Number(o.height) }
  return region && Object.values(region).every(Number.isFinite) && region.width > 0 && region.height > 0 ? region : null
}

/** How to show a stored slate's opening note on this canvas (`engine`), or null when the whole slate is framed as usual. */
export function phoneOpening(engine, stored) {
  const width = engine?.element?.clientWidth
  const region = width && isPhoneView(width) && typeof engine.fitToWidth === 'function' ? openOnRegion(stored) : null
  return region && (() => engine.fitToWidth(region, OPEN_ON_PAD, 1))
}
