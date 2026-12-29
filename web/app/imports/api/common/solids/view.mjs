// The ways into 3D and back, of a size the canvas can hold before 3D's own code is here (ui/components/solid/wanted.mjs); page.mjs
// hands them on. Pure: no canvas, no Meteor, no engine.

/** Where the page asks for 3D and says it is in it: ?view=3d. */
export const VIEW_PARAM = 'view'
export const asks3d = (search) => new URLSearchParams(search || '').get(VIEW_PARAM) === '3d'
/** The same address with ?view=3d put on it or taken off. */
export function address3d(href, on) {
  const url = new URL(href)
  if (on) url.searchParams.set(VIEW_PARAM, '3d')
  else url.searchParams.delete(VIEW_PARAM)
  return url.pathname + url.search + url.hash
}
/** Anything on the page that opens 3D says so with this (a note's 3D panel, "Join in 3D", Ask Slatebox). detail: '3d' or '2d'. */
export const VIEW_EVENT = 'slatebox:solid-view'

export { viewKey } from './keys.mjs'

/** Whether a key pressed there is a letter of somebody's text, or a dialog's or a menu's own. */
export const typing = (el) => Boolean(el?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="menu"]'))
