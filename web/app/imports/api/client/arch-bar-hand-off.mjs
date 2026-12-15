// The app takes over the architecture viewer bar the server painted (server/first-load/arch-bar-shell.mjs, app-drawn
// LCP 2026-12-14). Chrome counts a later paint as the page's largest (LCP) when it is larger than anything before it,
// and on a phone the app's own bar was: drawn after the whole app, its words were the LCP at 9.5-11 s. The server's bar
// has the same words in the same place from the first frame; the app keeps that one on screen (no new paint) for
// whoever sees those words (a visitor not signed in), and only draws its own for someone signed in, whose bar may name
// the team and offer to join it.
//
// MIT, no Meteor, no React (scripts/arch-bar-shell.test.mjs).

export const ARCH_BAR_ID = 'sb-arch-bar'
const ADOPTED = 'data-adopted'

/**
 * The server's bar for this slate, shown, now the app's (marked so the hand-off leaves it); else null. A hidden one (a
 * signed-in browser, an embed) or another slate's is not taken.
 */
export function takeServerArchBar(shareId, doc = globalThis.document) {
  const bar = doc?.getElementById?.(ARCH_BAR_ID)
  if (!bar || bar.hidden || !shareId || bar.getAttribute('data-share') !== shareId) return null
  bar.setAttribute(ADOPTED, '')
  return bar
}

/** Takes the server's bar off the page; with `unlessTaken`, only one the app has not taken. */
export function dropServerArchBar(doc = globalThis.document, { unlessTaken = false } = {}) {
  const bar = doc?.getElementById?.(ARCH_BAR_ID)
  if (!bar || (unlessTaken && bar.hasAttribute(ADOPTED))) return false
  bar.remove()
  return true
}

/**
 * Whether the server's bar says what the app would (architecturePublic.view's answer `view`): a slate that opens this
 * way, for someone not in its team, who is not signed in. `undefined`: not answered yet (keep it meanwhile).
 */
export function serverBarHolds(view, { signedOut = false } = {}) {
  if (view === undefined) return true
  return Boolean(view && !view.member && signedOut)
}

// a click the browser should handle itself (a new tab or window, a download)
const ownClick = (event) => event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey

/**
 * The bar's controls, wired: Make and Try go through the app's router (`go(path)`, after `tell(step)`), Close takes the
 * bar away (`close()`). → unwire.
 */
export function wireServerArchBar(bar, { go, tell = () => {}, close }) {
  const make = bar.querySelector('[data-arch-make]')
  const tryIt = bar.querySelector('[data-arch-try]')
  const shut = bar.querySelector('[data-arch-close]')
  const follow = (event) => {
    if (ownClick(event)) return
    event.preventDefault()
    tell('make')
    go(event.currentTarget.getAttribute('href'))
  }
  const onClose = () => close()
  make?.addEventListener('click', follow)
  tryIt?.addEventListener('click', follow)
  shut?.addEventListener('click', onClose)
  return () => {
    make?.removeEventListener('click', follow)
    tryIt?.removeEventListener('click', follow)
    shut?.removeEventListener('click', onClose)
  }
}
