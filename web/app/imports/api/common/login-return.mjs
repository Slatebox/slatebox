// Where signing in returns a person: to the workshop room they were joining (?room=), to the
// consent page an MCP app sent them to (?oauth=<request id>), to the device sign-in page the
// slatebox command sent them to (?device=<code> or ?device=1), to the invitation to join a moved
// team (?join=<token>, /team-move/join), to Slatebox Live's side panel inside Zoom (?zoom=panel), to
// finishing Add to Slack begun at Slack (?slack=<flow id>, /integrations/slack/installed), to a recipe being built
// from words (?recipe=new&words=…, /recipes/new: slatebox.com's Build it in Slatebox), to Profile
// (?to=profile: the phone app's Delete account, whose browser is never signed in), or to the pay sheet a &pay= link
// asked for (Login.jsx adds billing/pay/pay-url.mjs loginReturn), otherwise home. A login
// link opens in a new tab, so the place is also remembered (thirty minutes, read once). Only
// these shapes of address are ever returned; anything else goes home.
const ROOM = /^[a-f0-9]{10}$/
const REQUEST = /^[0-9a-f]{32}$/
// A device code as /device shows it (server/oauth/device.mjs alphabet).
const DEVICE_CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/
// An invitation to join a moved team (server/team-export/invite.mjs: 32 random bytes, base64url).
const JOIN_TOKEN = /^[A-Za-z0-9_-]{43}$/
// An install begun at Slack, waiting for this browser to sign in (enterprise/server/signin.mjs FLOW_ID).
const INSTALL_FLOW = /^f[A-Za-z0-9_-]{20,64}$/
const KEY = 'slatebox.workshopLogin'
// A recipe's words (and the library item it starts from), as /recipes/new takes them: URL-encoded, at most 2,000 characters of words.
const RECIPE_NEW = /^\/recipes\/new(\?(words=[A-Za-z0-9%._~+!*'()-]{1,6000})?(&?from=[A-Za-z0-9_-]{1,120})?)?$/
/** /recipes/new with its words and the item it starts from, encoded, or null when there is nothing to say. */
export function recipeNewPath(words = '', from = '') {
  const w = String(words || '').slice(0, 2000)
  const f = /^[A-Za-z0-9_-]{1,120}$/.test(from || '') ? from : ''
  const query = [w && `words=${encodeURIComponent(w)}`, f && `from=${f}`].filter(Boolean).join('&')
  return `/recipes/new${query ? `?${query}` : ''}`
}
const LIFETIME_MS = 30 * 60 * 1000

const allowed = (path) =>
  (typeof path === 'string' && (/^\/workshops\?room=[a-f0-9]{10}$/.test(path) || /^\/oauth\/consent\?request=[0-9a-f]{32}$/.test(path) ||
    /^\/device(\?code=[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4})?$/.test(path) ||
    /^\/team-move\/join\?token=[A-Za-z0-9_-]{43}$/.test(path) || path === '/zoom/panel' ||
    /^\/integrations\/slack\/installed\?flow=f[A-Za-z0-9_-]{20,64}$/.test(path) ||
    /^\/profile\?tab=credits&pay=(pro|topup|card|manage)$/.test(path) || path === '/profile' || RECIPE_NEW.test(path)))

export function loginDestination(query) {
  const room = query.get('room')
  if (ROOM.test(room || '')) return `/workshops?room=${room}`
  const request = query.get('oauth')
  if (REQUEST.test(request || '')) return `/oauth/consent?request=${request}`
  const join = query.get('join')
  if (JOIN_TOKEN.test(join || '')) return `/team-move/join?token=${join}`
  // Slatebox Live's side panel inside a Zoom meeting (?zoom=panel): back to the panel
  if (query.get('zoom') === 'panel') return '/zoom/panel'
  // Add to Slack begun at Slack: back to finish it
  const install = query.get('slack')
  if (INSTALL_FLOW.test(install || '')) return `/integrations/slack/installed?flow=${install}`
  // a recipe being built from words: back to it, with its words
  if (query.get('recipe') === 'new') return recipeNewPath(query.get('words') || '', query.get('from') || '')
  // the phone app's Delete account (and its Profile row): Profile, where Delete My Account is. The
  // app's browser starts signed out, and a fresh visit to /profile itself starts a guest instead.
  if (query.get('to') === 'profile') return '/profile'
  const device = query.get('device')
  if (device !== null) {
    const code = deviceCodeFromQuery(new URLSearchParams({ code: device }))
    return code ? `/device?code=${code}` : '/device'
  }
  return '/'
}

// The code in /device?code=, as shown (XXXX-XXXX), from whatever case or spacing was typed; null otherwise.
export function deviceCodeFromQuery(query) {
  const raw = `${query.get('code') || ''}`.toUpperCase().replace(/[\s-]/g, '')
  if (raw.length !== 8) return null
  const shown = `${raw.slice(0, 4)}-${raw.slice(4)}`
  return DEVICE_CODE.test(shown) ? shown : null
}

export function rememberLoginReturn(storage, destination, now) {
  try {
    storage.removeItem(KEY)
    if (allowed(destination)) storage.setItem(KEY, `${destination}|${now}`)
  } catch {
    // Storage blocked (a private window): the person goes home after signing in.
  }
}

export function recalledLoginReturn(storage, now) {
  let saved = ''
  try {
    saved = storage.getItem(KEY) || ''
    storage.removeItem(KEY)
  } catch {
    // Storage blocked: nothing was remembered.
  }
  const cut = saved.lastIndexOf('|')
  const path = saved.slice(0, cut)
  const at = Number(saved.slice(cut + 1))
  // Before this module the key held a bare room id.
  const destination = ROOM.test(path) ? `/workshops?room=${path}` : path
  return allowed(destination) && now - at < LIFETIME_MS ? destination : '/'
}
