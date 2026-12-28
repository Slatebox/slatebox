// What this browser knows about a visit to /new before anyone is signed in: client/main.jsx chooses the page by it, and
// client/canvas-prefetch.js the order its code comes in, so both read it here.
import { homeStart } from '../common/home-start.mjs'
import { WELCOMED_KEY, creationRoute, hasStartSave } from '../common/first-slate-route.mjs'
import { STORAGE_KEY } from '../common/first-slate-stored.mjs'

export const storedStart = (win = window) => { try { return win.localStorage.getItem(STORAGE_KEY) } catch { return null } }
// Where this visit came from, and whether this tab already had a launch-day welcome (first-slate-route.mjs launchWelcome).
export const arrival = (win = window) => {
  let welcomed = false
  try { welcomed = win.sessionStorage.getItem(WELCOMED_KEY) === '1' } catch { /* no storage: welcomed once a page load */ }
  return { referrer: win.document.referrer, welcomed }
}
// back from Save your work on the start page, in this tab (first-slate-route.mjs markStartSave)
export const savingFromStart = (win = window) => { try { return hasStartSave(win.sessionStorage) } catch { return false } }
// Wide enough for Listen to a call (the theme's md breakpoint, as ListenButton hides it below): /new?live= (liveLink).
export const wideScreen = (win = window) => { try { return win.matchMedia('(min-width: 900px)').matches } catch { return false } }

/**
 * Whether this page opens on the start page: /new or /start (a first visit on / too). Where designs are on that is everyone;
 * where they are off, only someone with no session who has not answered its question. With a session the answer is on the
 * account, which is not known yet: false, so a blank slate never waits for a page nobody sees.
 */
export function opensStartPage(win = window, { designs = false } = {}) {
  const { pathname = '', hash = '', search = '' } = win.location ?? {}
  const home = homeStart(win.document, pathname)
  if (!home && !/^\/(?:new|start)\/?$/.test(pathname)) return false
  if (designs) return true
  try { if (win.localStorage.getItem('Meteor.loginToken')) return false } catch { /* storage blocked: nobody is signed in */ }
  const at = home ? { hash: '', search: home.slice('/new'.length) } : { hash, search }
  return creationRoute({ ...arrival(win), ...at, stored: storedStart(win), wide: wideScreen(win), startSave: savingFromStart(win) }) === 'first'
}
