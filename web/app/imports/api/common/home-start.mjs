// MIT, no Meteor: read by the server's page (server/first-load/new-shell.mjs) and the browser (client/main.jsx,
// client/canvas-prefetch.js, through api/client/first-load.mjs). It lives in common/ because Meteor leaves any
// client/ folder out of the server's bundle.
// app.slatebox.com/ for a first visit (2026-12-13): the server shows the start page's question there and marks <html>
// with where the app goes next (server/first-load/new-shell.mjs): /new, with the arrival tags. The app goes straight
// there before it draws (client/main.jsx HomeStart) and fetches the slate's chunks at start, as on /new.
export const HOME_START_ATTR = 'data-sb-start'
/** The address a first visit on / goes to (only /new, with its query), or null. */
export function homeStart(doc = null, pathname = '') {
  if (pathname !== '/' && pathname !== '') return null
  let to = null
  try { to = doc?.documentElement?.getAttribute?.(HOME_START_ATTR) ?? null } catch { return null }
  return typeof to === 'string' && /^\/new(\?[^#]*)?$/.test(to) ? to : null
}

