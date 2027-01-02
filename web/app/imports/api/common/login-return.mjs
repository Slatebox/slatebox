// Where signing in returns a person: to the workshop room they were joining (?room=), to the
// consent page an MCP app sent them to (?oauth=<request id>), to the device sign-in page the
// slatebox command sent them to (?device=<code> or ?device=1), to the invitation to join a moved
// team (?join=<token>, /team-move/join), to Slatebox Live's side panel inside Zoom (?zoom=panel), to
// finishing Add to Slack begun at Slack (?slack=<flow id>, /integrations/slack/installed), to finishing Slatebox
// added from Zoom's side (?zoominstall=<flow id>, /integrations/zoom/installed), to a recipe being set
// up (?install=<key>&i=…|project=…|words=…, /recipes/install/<key>: the install wizard, slatebox.com's Install this
// recipe and Build it in Slatebox), to confirming a school email for free Slatebox Pro for teachers and staff
// (?education=<token> or ?education=1, /education/verify), to a teacher's first run (?to=teach, /teach), to Profile (?to=profile: the phone app's Delete account, whose browser is never
// signed in), to a private slate opened signed out (?slate=<share id>, /canvas/<share id>), or to the pay sheet a &pay= link
// asked for (Login.jsx adds billing/pay/pay-url.mjs loginReturn), otherwise home. A login
// link opens in a new tab, so the place is also remembered (thirty minutes, read once). Only
// these shapes of address are ever returned; anything else goes home.
import { INSTALL_KEY, recipeInstallPath } from './recipe-install-path.mjs'
import { ARRIVAL_TAGS } from './sign-out.mjs'
import { START_PAGE } from './start-top.mjs'
import { INVITATIONS_PATH, invitationAsked, isInvitationPath } from './invitation-link.mjs'

export { recipeInstallPath }
const ROOM = /^[a-f0-9]{10}$/
const REQUEST = /^[0-9a-f]{32}$/
// A device code as /device shows it (server/oauth/device.mjs alphabet).
const DEVICE_CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/
// An invitation to join a moved team (server/team-export/invite.mjs: 32 random bytes, base64url).
const JOIN_TOKEN = /^[A-Za-z0-9_-]{43}$/
// An install begun at Slack, waiting for this browser to sign in (enterprise/server/signin.mjs FLOW_ID).
const INSTALL_FLOW = /^f[A-Za-z0-9_-]{20,64}$/
// A school email link's token (server/education/verify.mjs: 32 random bytes, base64url).
const EDUCATION_TOKEN = /^[A-Za-z0-9_-]{43}$/
const KEY = 'slatebox.workshopLogin'
// A Join by phone room that asks people to sign in (?phone=<CODE>): back to its page, /j/<CODE>
// (imports/api/common/rooms/code.mjs alphabet). That page is not part of the app: Login.jsx loads it in full.
const PHONE_CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/
const PHONE_PAGE = /^\/j\/[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/
// A project that was shared with an address or a course assigned to one, opened before the address was confirmed: back to it.
const PROJECT_PAGE = /^\/projects\/[A-Za-z0-9_-]{1,80}(\/[A-Za-z0-9_-]{1,80})?(\?tab=(recipes|course|files|slates))?$/
/** Whether a place to return to is Join by phone's own page (a full page load, not the app's router). */
export const outsideApp = (path) => typeof path === 'string' && PHONE_PAGE.test(path)
// A recipe being set up, as the install wizard takes it: /recipes/install/<key> (a built-in recipe, a library
// item, new or pick), with the setup under way (i), the project it goes in, or its words (URL-encoded, at most
// 2,000 characters). Nothing else rides along.
const INSTALL_PART = "(i=[A-Za-z0-9_-]{22,64}|project=[A-Za-z0-9]{1,40}|words=[A-Za-z0-9%._~+!*'()-]{1,6000})"
const RECIPE_INSTALL = new RegExp(`^/recipes/install/[A-Za-z0-9_-]{1,120}(\\?${INSTALL_PART}(&${INSTALL_PART}){0,2})?$`)
const LIFETIME_MS = 30 * 60 * 1000
// A Living architecture slate opened from GitHub whose viewer asked to join its team (?arch=<share id>):
// back to the slate, where the request is sent (imports/ui/components/ArchitectureViewerBar.jsx).
const ARCH_SLATE = /^[A-Za-z0-9_-]{1,80}$/
const ARCH_JOIN = /^\/canvas\/[A-Za-z0-9_-]{1,80}\?join=1$/
// A library course a guest was taking when they made an account (?course=<slug>&step=<stop>, course-play.mjs
// courseSignupPath): back into the course at that stop, their progress with them (learn.claimGuest).
// A slate opened signed out that this person may not open as they are (?slate=<share id>): back to it after signing in.
const SLATE_ID = /^[A-Za-z0-9_-]{1,80}$/
// With ?p=, the project link it was opened by: kept on this device only, never in the sign-in page's address (loginQueryFor).
const SLATE_PAGE = /^\/canvas\/([A-Za-z0-9_-]{1,80})(\?p=[A-Za-z0-9_-]{16,64})?$/
const COURSE_SLUG = /^[A-Za-z0-9_-]{1,120}$/
const COURSE_STOP = /^[A-Za-z0-9_.~-]{1,120}$/
const COURSE_PLAY = /^\/library\/[A-Za-z0-9_-]{1,120}\/play(\?step=[A-Za-z0-9_.~-]{1,120})?$/
/** The sign-in page's address for asking to join the team of an architecture slate. */
export const archJoinLoginPath = (shareId) => (ARCH_SLATE.test(String(shareId || '')) ? `/login?arch=${shareId}` : '/login')

// The link a refusal hands an agent for a connected app missing a permission (server/actions/registry.mjs
// lacksScopeText): Profile → Developer starts that app's Update access once the person is signed in.
const CONNECTION_ID = /^[A-Za-z0-9_-]{1,64}$/
const ALLOW_SCOPE = /^slates:(read|write|share|delete)$/
const UPDATE_ACCESS = /^\/profile\?tab=developer&update=[A-Za-z0-9_-]{1,64}(&allow=slates:(read|write|share|delete))?$/

/** Where an update-access link (?update=<connection>&allow=<scope>) goes once signed in; null when it is not one. */
export function updateAccessReturn(query) {
  const id = query.get('update')
  if (!CONNECTION_ID.test(id || '')) return null
  const allow = query.get('allow')
  return `/profile?tab=developer&update=${id}${ALLOW_SCOPE.test(allow || '') ? `&allow=${allow}` : ''}`
}

/** The sign-in page for an update-access link opened signed out (a guest on /profile): back to it after. */
export function updateAccessLoginPath(query) {
  const back = updateAccessReturn(query)
  return back ? `/login?${back.slice('/profile?tab=developer&'.length)}` : null
}

// the pay sheet, as pay-url.mjs loginReturn writes it: the pane, and the plan or the team's balance it was opened for
const PAY_SHEET = /^(\/profile\?tab=credits&pay=(pro(&plan=(monthly|yearly))?|topup(&wallet=team)?|card|manage)|\/team\?pay=business(&plan=(monthly|yearly))?)$/

const allowed = (path) =>
  (typeof path === 'string' && (UPDATE_ACCESS.test(path) || /^\/workshops\?room=[a-f0-9]{10}$/.test(path) || /^\/oauth\/consent\?request=[0-9a-f]{32}$/.test(path) ||
    /^\/device(\?code=[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4})?$/.test(path) ||
    /^\/team-move\/join\?token=[A-Za-z0-9_-]{43}$/.test(path) || path === '/zoom/panel' || path === '/new' || path === START_PAGE ||
    /^\/integrations\/(slack|zoom)\/installed\?flow=f[A-Za-z0-9_-]{20,64}$/.test(path) ||
    PAY_SHEET.test(path) || path === '/profile' || path === '/profile?tab=sign-in' || RECIPE_INSTALL.test(path) ||
    /^\/tips\/[a-f0-9]{48}$/.test(path) || ARCH_JOIN.test(path) || SLATE_PAGE.test(path) || PHONE_PAGE.test(path) || COURSE_PLAY.test(path) || /^\/education\/verify(\?token=[A-Za-z0-9_-]{43})?$/.test(path) || path === '/teach' || path === '/lti/rejoin' || path === INVITATIONS_PATH || isInvitationPath(path) || PROJECT_PAGE.test(path)))

/**
 * The sign-in page's query that comes back to a place (a recipe being set up, a slate), for a link to
 * /login/<email> made somewhere else (an account that already exists, met while making one): '' otherwise.
 */
export function loginQueryFor(path) {
  // An MCP app's consent page (an account made from it that already existed signs in and goes back to it).
  const consent = typeof path === 'string' && /^\/oauth\/consent\?request=([0-9a-f]{32})$/.exec(path)
  if (consent) return `oauth=${consent[1]}`
  const slate = typeof path === 'string' && SLATE_PAGE.exec(path)
  if (slate) return `slate=${slate[1]}`
  if (typeof path !== 'string' || !RECIPE_INSTALL.test(path)) return ''
  const [where, query = ''] = path.split('?')
  return `install=${where.slice('/recipes/install/'.length)}${query ? `&${query}` : ''}`
}

/**
 * The plain sign-in page's query, for somebody whose words wait on the start page (words: start-top.mjs signInWords): back to
 * them. Any other query as it is: it says itself what they came for.
 */
export function withTypedWords(query, words) {
  if (!words || [...query.keys()].some((key) => !ARRIVAL_TAGS.test(key))) return query
  const back = new URLSearchParams(query)
  back.set('to', 'start')
  return back
}

export function loginDestination(query) {
  const room = query.get('room')
  if (ROOM.test(room || '')) return `/workshops?room=${room}`
  const phone = query.get('phone')
  if (PHONE_CODE.test(phone || '')) return `/j/${phone}`
  const request = query.get('oauth')
  if (REQUEST.test(request || '')) return `/oauth/consent?request=${request}`
  // an agent's update-access link opened signed out: back to Profile → Developer to allow it
  const update = updateAccessReturn(query)
  if (update) return update
  const join = query.get('join')
  if (JOIN_TOKEN.test(join || '')) return `/team-move/join?token=${join}`
  // Slatebox Live's side panel inside a Zoom meeting (?zoom=panel): back to the panel
  if (query.get('zoom') === 'panel') return '/zoom/panel'
  // Add to Slack begun at Slack: back to finish it
  const install = query.get('slack')
  if (INSTALL_FLOW.test(install || '')) return `/integrations/slack/installed?flow=${install}`
  // Slatebox added from Zoom's side (the Zoom App Marketplace): back to finish it
  const zoomInstall = query.get('zoominstall')
  if (INSTALL_FLOW.test(zoomInstall || '')) return `/integrations/zoom/installed?flow=${zoomInstall}`
  // a recipe being set up: back to its wizard, where it was
  const recipe = query.get('install')
  if (INSTALL_KEY.test(recipe || '')) return recipeInstallPath(recipe, { i: query.get('i'), project: query.get('project'), words: query.get('words') })
  // the sign-in links Build it in Slatebox made before the wizard (?recipe=new&words=…&from=<library item>):
  // that item's wizard, else built from those words
  if (query.get('recipe') === 'new') return recipeInstallPath(INSTALL_KEY.test(query.get('from') || '') ? query.get('from') : 'new', { words: INSTALL_KEY.test(query.get('from') || '') ? null : query.get('words') || null })
  // an architecture slate whose team the person asked to join: back to it, to send the request
  const arch = query.get('arch')
  if (ARCH_SLATE.test(arch || '')) return `/canvas/${arch}?join=1`
  // a private slate opened signed out (an agent's link, no-access.mjs noAccessFor): back to it once signed in
  const tip = query.get('tip')
  if (/^[a-f0-9]{48}$/.test(tip || '')) return '/tips/' + tip
  const slate = query.get('slate')
  if (SLATE_ID.test(slate || '')) return `/canvas/${slate}`
  // a library course taken as a guest: back into it at the stop they were on
  const course = query.get('course')
  if (COURSE_SLUG.test(course || '')) return `/library/${course}/play${COURSE_STOP.test(query.get('step') || '') ? `?step=${query.get('step')}` : ''}`
  // a school email link opened while signed out: back to finish it; ?education=1: start there
  const education = query.get('education')
  if (EDUCATION_TOKEN.test(education || '')) return `/education/verify?token=${education}`
  if (education === '1') return '/education/verify'
  // the phone app's Delete account (and its Profile row): Profile, where Delete My Account is. The
  // app's browser starts signed out, and a fresh visit to /profile itself starts a guest instead.
  if (query.get('to') === 'profile') return '/profile'
  // a teacher's first run (/teach: a live poll, a lesson slate, a course), asked for signed out
  if (query.get('to') === 'teach') return '/teach'
  // the link in a team invitation's mail, opened signed out: back to it, to join or decline (?to=: mails of before it had a page)
  const invitation = invitationAsked(query)
  if (invitation) return invitation
  if (query.get('to') === 'invitations') return INVITATIONS_PATH
  // an account a school's LMS opened, set up again for its address: back to joining the two (imports/ui/lti)
  if (query.get('to') === 'school') return '/lti/rejoin'
  // a guest the start page's free build or talk refused (Save your work): back to /new, where their tiles wait
  if (query.get('to') === 'start') return '/new'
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

// Whose place it is, when it's remembered for one address (a sign-in link or a new password on its way there): a short
// mark of the address, never the address itself. Only an account with that address is brought to the place.
const FOR = `${KEY}.for`
const markOf = (address) => {
  let mark = 0x811c9dc5
  for (const char of String(address).trim().toLowerCase()) mark = Math.imul(mark ^ char.codePointAt(0), 0x01000193) >>> 0
  return mark.toString(36)
}
const fresh = (at, now) => now - at >= 0 && now - at < LIFETIME_MS

/** address: the one a mail is on its way to, when this waits for that mail. '/' forgets what was remembered. */
export function rememberLoginReturn(storage, destination, now, address) {
  try {
    storage.removeItem(KEY)
    storage.removeItem(FOR)
    if (!allowed(destination)) return
    if (address) storage.setItem(FOR, markOf(address))
    storage.setItem(KEY, `${destination}|${now}`)
  } catch {
    // Storage blocked (a private window): the person goes home after signing in.
  }
}

/**
 * The sign-in page's place for a slate, with the project link it was opened by when this device remembers it
 * (rememberLoginReturn): the page's own address names the slate only. Any other place as it is.
 */
export function withRememberedLink(destination, storage, now) {
  if (!SLATE_PAGE.test(destination || '')) return destination
  try {
    const saved = storage.getItem(KEY) || ''
    const cut = saved.lastIndexOf('|')
    const path = saved.slice(0, cut)
    return path.startsWith(`${destination}?p=`) && SLATE_PAGE.test(path) && fresh(Number(saved.slice(cut + 1)), now) ? path : destination
  } catch {
    return destination
  }
}

// An account arrives in parts: right after signing in the page has it without its addresses.
const addressesKnown = (user) => Array.isArray(user?.emails)

/**
 * Waits until the page has the addresses of the account that just signed in (account() reads it), when the place kept here
 * belongs to one address: recalledLoginReturn can't tell whose it is before. Not at all for any other place, and five seconds
 * at most.
 */
export async function untilPlaceCanBeChecked(storage, account, { limit = 5000, every = 50, pause = (ms) => new Promise((done) => { setTimeout(done, ms) }) } = {}) {
  let owner = null
  try { owner = storage.getItem(KEY) && storage.getItem(FOR) } catch { /* Storage blocked: nothing was remembered. */ }
  if (!owner) return
  // eslint-disable-next-line no-await-in-loop
  for (let waited = 0; waited < limit && !addressesKnown(account()); waited += every) await pause(every)
}

/** When the place kept here was remembered; NaN: none is. */
export function rememberedAt(storage) {
  try { return Number(/\|(\d+)$/.exec(storage.getItem(KEY) || '')?.[1] ?? NaN) } catch { return NaN }
}

/**
 * Where the person who just signed in goes, read once: user is their account, for a place that belongs to one address. One
 * whose addresses the page doesn't have yet goes home, and the place stays for its half hour: nobody has used it.
 */
export function recalledLoginReturn(storage, now, user) {
  let saved = ''
  let owner = null
  try {
    saved = storage.getItem(KEY) || ''
    owner = storage.getItem(FOR)
    if (saved && owner && !addressesKnown(user)) return '/'
    storage.removeItem(KEY)
    storage.removeItem(FOR)
  } catch {
    // Storage blocked: nothing was remembered.
  }
  const cut = saved.lastIndexOf('|')
  const path = saved.slice(0, cut)
  const at = Number(saved.slice(cut + 1))
  // Before this module the key held a bare room id.
  const destination = ROOM.test(path) ? `/workshops?room=${path}` : path
  if (owner && !(user?.emails || []).some((entry) => entry?.address && markOf(entry.address) === owner)) return '/'
  return allowed(destination) && fresh(at, now) ? destination : '/'
}

/**
 * The sign-in page's "Create an account": /signup with the same query, so a new account comes back to where
 * signing in would have (an MCP app's consent, the pay sheet, a workshop room...). Before 2026-12-03 it was plain
 * /signup and someone sent by Claude or ChatGPT without an account lost the connection. SignUp.jsx reads the query
 * back through loginDestination and loginReturn, which only ever return the shapes listed above.
 */
export function signupPath(query) {
  const search = query ? String(query) : ''
  return search ? `/signup?${search}` : '/signup'
}
