// The box of something the view makes room for (the cookie notice, the corner dock, a bar, the call's tiles), or null
// while nobody can see it. An ad blocker or a "hide cookie notices" extension hides an element with a style sheet of its
// own (display:none): it is still in the page, but measures 0 by 0 at 0,0, and a board that kept clear of it had no
// canvas left and opened with every note off the screen (2026-12-24). So whatever takes room is measured here.

/** Whether a box has a size and at least part of it is inside the window. */
export function boxOnScreen(box, win = globalThis.window) {
  if (!box || !(box.width > 0) || !(box.height > 0)) return false
  const width = Number(win?.innerWidth), height = Number(win?.innerHeight)
  if (box.right <= 0 || box.bottom <= 0) return false
  return !(width > 0 && box.left >= width) && !(height > 0 && box.top >= height)
}

/**
 * The element's box on the screen, or null when it takes no room: not there, not displayed (0 by 0), outside the window,
 * or visibility:hidden. `waiting`: it is hidden by the app itself for a moment and keeps its place (the cookie notice
 * while another popup has its turn, the zoom control until the slate is drawn), so hidden still counts.
 */
export function shownBox(element, { waiting = false, win = globalThis.window } = {}) {
  if (!element || element.isConnected === false) return null
  const box = element.getBoundingClientRect?.()
  if (!boxOnScreen(box, win)) return null
  if (!waiting) {
    const seen = win?.getComputedStyle?.(element)?.visibility
    if (seen === 'hidden' || seen === 'collapse') return null
  }
  return box
}

/** The cookie notice's box while it is shown or waits for its turn; null once answered, or hidden by anything else. */
export function cookieNoticeBox(doc = globalThis.document) {
  const notice = doc?.querySelector?.('.sb-cookie')
  return shownBox(notice, { waiting: Boolean(notice?.hasAttribute?.('data-cookie-waiting')) })
}
