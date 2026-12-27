// A note's link to a web page, followed. The address was written by whoever made the note (the style bar takes http and
// https only, but a slate can be saved by a program), so only an address that opens a page, a mail or a phone call is
// followed, and the page it opens gets no hold on this one (noopener). MIT; runs in the browser and in tests.

import CONSTANTS from './constants.js'

const OPENS = new Set(['http:', 'https:', 'mailto:', 'tel:'])

/** The address a link's data opens (one without a scheme is read from `base`, as window.open reads it), or null. */
export function webAddress(data, base) {
  if (typeof data !== 'string' || !data.trim()) return null
  try {
    const url = new URL(data.trim(), base || undefined)
    return OPENS.has(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

// A slate's address on another server: it may be one of a team that moved here (server/team-export/moved-links.mjs).
const SLATE_THERE = /^https?:\/\/[^/?#]+\/canvas\/[0-9a-f]{10}(?=$|[/?#])/
/** ask(address) → the path that slate is opened at here, or null: the server's answer (team-export/meteor.js), null where there is no
 * server. Set here and not by the app's start: this comes with the parts that show links, never in a page's first load. */
export const movedHere = { ask: globalThis.Meteor?.callAsync ? (address) => globalThis.Meteor.callAsync(CONSTANTS.methods.slates.movedHere, address) : null }

// The tab is opened at once, in the press itself (a browser refuses one opened later), and goes on when the server has answered.
async function openMoved(address, win, patience = 3000) {
  const page = win.open('about:blank', '_blank')
  if (!page) return
  page.opener = null
  const path = await Promise.race([Promise.resolve(address).then(movedHere.ask).catch(() => null), new Promise((done) => { setTimeout(done, patience, null) })])
  if (page.closed) return // (the person closed it before the answer)
  page.location.replace(typeof path === 'string' && path.startsWith('/canvas/') ? new URL(path, win.location.href).href : address)
}

/**
 * The engine's onFollowLink for a web link: opens it in a new tab, or does nothing for an address that is not one.
 * → true when the link was a web link (the engine does nothing more), false for any other kind.
 */
export function followWebLink(link, win = globalThis.window) {
  if (link?.type !== 'url') return false
  const address = webAddress(link.data, win?.location?.href)
  if (address && movedHere.ask && SLATE_THERE.test(address) && new URL(address).origin !== new URL(win.location.href).origin) openMoved(address, win)
  else if (address) win.open(address, '_blank', 'noopener')
  return true
}
