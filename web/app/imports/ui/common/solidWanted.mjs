// When the 3D switch's code is fetched (Canvas.jsx SolidButton): after the board, or at once for somebody who asks for 3D before that:
// by the address, by Shift+3, or by anything on the page that opens it (VIEW_EVENT). The wish is kept in the address, where the
// switch reads it as it is drawn, so an early one isn't lost.
import { afterTheBoard } from '../../api/client/after-the-board.mjs'
import { VIEW_EVENT, address3d, asks3d, typing, viewKey } from '../../api/common/solids/view.mjs'

/** @returns {Promise<void>} once the switch is wanted */
export function solidWanted(win = window, after = afterTheBoard) {
  if (asks3d(win.location.search)) return Promise.resolve()
  return new Promise((resolve) => {
    let over = false, stop = null
    const come = (asked) => {
      if (over) return
      over = true
      stop?.()
      win.removeEventListener(VIEW_EVENT, view)
      win.removeEventListener('keydown', key)
      if (asked) win.history.replaceState(win.history.state, '', address3d(win.location.href, true))
      resolve()
    }
    // React can leave this page before its lazy import resolves. A shortcut on
    // the next page belongs to that page and must leave its URL alone.
    const onCanvas = () => /^\/canvas\/./.test(win.location.pathname)
    const view = (event) => { if (event.detail !== '2d' && onCanvas()) come(true) }
    const key = (event) => {
      if (viewKey(event) !== '3d' || event.defaultPrevented || typing(event.target) || !onCanvas()) return
      event.preventDefault()
      come(true)
    }
    win.addEventListener(VIEW_EVENT, view)
    win.addEventListener('keydown', key)
    stop = after(win, () => come(false))
  })
}
