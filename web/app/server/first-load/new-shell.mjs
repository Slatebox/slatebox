// The start page's question, in the served HTML of /new (public routes, 2026-12-11): a first-time visitor reads
// "What should your first slate do?" and the eight jobs the moment the page arrives, instead of the boot splash while
// the app downloads. It is the same words as pages/FirstSlate.jsx (scripts/first-load.test.mjs keeps them
// equal), their own words as a plain form (/new?say=…), and each job a plain link (/new?job=<id>&with=<first answer>,
// the start page's own deep link with the answer a card tap gives), so a click before the app has loaded builds that
// job's board at once.
//
// Shown only to someone the app will show that page to (first-slate-route.mjs creationRoute 'first', for someone
// with no session): no login token, nothing started in this browser, no Save your work return, and nothing in the
// address beyond a site's ref, campaign tags, our probe mark and ad or search click ids (NEW_SHELL_PARAM; / keeps the
// shorter PLAIN_PARAM). Everyone else keeps the boot splash.
// A launch-day welcome (Show HN, Product Hunt) sees it too, greeted by name in its line as the app greets them
// (welcome-start.mjs welcomeLine): since growth/funnel-dropoffs-1216 the app asks them first instead of
// opening "Where Slatebox fits", so they no longer wait on the boot splash for a question the app draws late.
// Hidden by CSS the moment the app draws (#react-target:not(:empty)), as the library's crawlable page is, unless someone
// is typing in it or pressed Enter there: the start page then takes it over (pages/shellHandover.mjs).
//
// app.slatebox.com/ (the site's "Open app", 2026-12-13): a first visit there is sent on to /start and then /new by the
// app (SBRoutes.jsx PrivateRoute, signedOutTarget), so it waited on the whole bundle behind the boot splash before the
// question showed (Lighthouse: no words in the HTML at all). Now / carries the same question (newShellHtml({ home })),
// shown to the same first visit and also not to a member who signed out here (the app sends them to sign in). When it
// shows, it marks the page with where the app goes next (<html data-sb-start="/new?ref=…">: /new with the arrival tags
// the app would keep, sign-out.mjs ARRIVAL_TAGS), and the app goes straight there before it draws anything
// (client/main.jsx HomeStart), fetching the slate's chunks at start as on /new (client/canvas-prefetch.js). The address
// is not changed here: moving it before the page painted (history.replaceState, even a frame later) made Lighthouse
// count the whole 650 KB bundle on the way to the page's largest paint (LCP 4.6 s against 1.35 s, local, 2026-12-13).
// Everyone else on / (a session, a guest, a slate started here) keeps the boot splash, so
// someone signed in never sees the question before My slates.
//
// r2w2-1213 (owner): a visitor with no session on app.slatebox.com/ is sent to /new by the server itself (302,
// homeRedirect), so / never waits on the boot page at all. The server cannot read localStorage, where a Meteor session
// lives, so this browser says it is known with a plain flag cookie (KNOWN_COOKIE, no secret in it): the shell's script
// sets it whenever the browser holds a login token, a slate started here, a signed-out member or a Save your work
// return. A browser without the flag (a member's first visit since this shipped, say) that the redirect sent on is
// sent straight back to / by the same script on /new (FROM_HOME_COOKIE marks that redirect), flagged, so a member
// keeps My slates and sees the redirect at most once.
//
// MIT, runs without Meteor; server/startup.js appends it to the body of /new and /start, and of /.
import { JOBS, STORAGE_KEY, cardAnswer, tileAnswer } from '../../imports/api/common/first-slate.mjs'
import { LAUNCH_WELCOMES, START_SAVE_KEY, WELCOMED_KEY, linkedWords } from '../../imports/api/common/first-slate-route.mjs'
import { ARRIVAL_TAGS, SIGNED_OUT_KEY } from '../../imports/api/common/sign-out.mjs'
import { HOME_START_ATTR } from '../../imports/api/common/home-start.mjs'
import { withoutTrailingSlashes } from '../../imports/api/common/trailing-slashes.mjs'
import { originOf } from '../../imports/api/common/from-our-pages.mjs'
import { MARK, START_TOP, signInHref } from '../../imports/api/common/start-top.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { DOOR, GROUPS, firstMakes, makesIn } from '../../imports/api/common/make/list.mjs'
import { doorHas } from '../../imports/api/common/make/here.mjs'
import { SHELL_SEND_WAIT_MS, EARLY_STYLE, artSheet, doorData, earlyAbove, earlyClip, earlyLine, earlyMore, newShellEarlyScript, underFilters, wellHtml } from './new-shell-early.mjs'

export const NEW_SHELL_PATHS = Object.freeze(['/new', '/start'])
/** The app's home (My slates), which a first visit only passes through on its way to /new. */
export const HOME_SHELL_PATH = '/'
/**
 * Whether a page's path is the home, served with the question for a first visit (newShellHtml({ home: true })). The
 * server's pathname has its trailing slashes taken off, so the home arrives there as ''.
 */
/** The attribute on <html> that tells the app a first visit on / is going to /new (its value: that address). */
export { HOME_START_ATTR }
export const servesHomeShell = (pathname) => pathname === HOME_SHELL_PATH || pathname === ''
export const NEW_SHELL_WORDS = Object.freeze({
  title: 'What should your first slate do?',
  line: 'Say what you need, or pick a job below. No account needed.',
  say: 'Tell Slatebox what you need',
  make: 'Make it',
  jobs: 'Start from a job',
})
/**
 * The shell's blocks, top to bottom, as the app draws them on a phone (first-slate-route.mjs startOrder, fun 12-14 P1-2):
 * their own words (a plain form: /new?say=…, which the page fills in, linkedWords), then the jobs. Nothing the app adds
 * comes above the jobs on a phone, so nothing moves above them when it takes over.
 */
export const NEW_SHELL_ORDER = Object.freeze(['say', 'jobs'])
/**
 * A job's link: the start page's own deep link with the answer a card tap gives (cardAnswer: the second question's first
 * answer for a job that asks one), so a tap before the app has loaded builds the board at once, as the card does.
 */
export const shellJobHref = (id, answer = cardAnswer(id)) => {
  return '/new?job=' + encodeURIComponent(id) + (answer?.with ? '&with=' + encodeURIComponent(answer.with) : '')
}

/** Whether a page's path (no query, no trailing slash) is served with the shell. */
export const servesNewShell = (pathname) => NEW_SHELL_PATHS.includes(pathname)

const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

// The question is the page's largest paint (LCP), and it has to stay the largest through the hand-off: Chrome takes a
// later paint as the LCP only when it is strictly larger, so the app's own heading, drawn after 1.5 MB of script,
// would become the page's LCP (Lighthouse mobile 9.5 s on TEST, 2026-12-13) whenever the question painted smaller.
// It painted smaller because it painted first in the fallback face (Manrope is font-display: swap and was asked for
// only after fonts.css), 333x76 against the heading's 346x82. So the question:
// - lays out exactly as the page's heading does (NEW_SHELL_LAYOUT: the page's side and top margins, its column and its
//   heading's sizes at each width; scripts/first-load.test.mjs reads them out of pages/FirstSlate.jsx);
// - waits for Manrope itself (its own face, font-display: block, the same file), never painting in another face,
//   and newShellHead() asks for that file from the <head> (not after fonts.css), so the wait is one short request;
// - is a quarter pixel larger than the heading, so the heading never paints larger (no visible difference).
export const NEW_SHELL_FONT = '/fonts/manrope/manrope-latin-wght-normal.woff2'
// px; at widths from 0, 600 and 900 (the theme's sm and md). top is the page's own top margin plus the row of buttons
// above its heading (48 px and a gap of 8, 16 from md), so the question sits where the heading will.
export const NEW_SHELL_LAYOUT = Object.freeze({
  column: 1120,
  side: Object.freeze([16, 24, 48]),
  top: Object.freeze([80, 80, 112]),
  // a finger on a phone: the theme's PHONE_TAP rule (muiThemes.js) makes the row's button 44 px tall, not 48
  tapTop: 76,
  title: Object.freeze([34, 48, 60]),
  lift: 0.25,
})
const L = NEW_SHELL_LAYOUT
// the theme's phone tap query (muiThemes.js PHONE_TAP), so the question moves with the heading on a phone
export const NEW_SHELL_PHONE_TAP = '@media (pointer: coarse) and (max-width:599.95px)'
const at = (i) => `#sb-new{padding:${L.top[i]}px ${L.side[i]}px 64px}#sb-new h1{font-size:${L.title[i] + L.lift}px}`

// (the colors are the app's own, common/muiThemes.js, so nothing changes its look as it takes over)
const STYLE = '<style>'
  + `@font-face{font-family:sb-new-title;font-style:normal;font-weight:200 800;font-display:block;src:url(${NEW_SHELL_FONT}) format("woff2");}`
  + '#sb-new{position:fixed;inset:0;z-index:2;overflow:auto;box-sizing:border-box;background:#f8f7ef;color:#213d32;font:16px/1.5 Manrope,system-ui,sans-serif}'
  + '#sb-new[hidden]{display:none}#sb-new.sb-dark{background:#17251f;color:#f5f3e9}'
  + `#sb-new .sb-new-col{max-width:${L.column}px;margin:0 auto}`
  + '#sb-new h1{margin:0;font-family:sb-new-title,Manrope,system-ui,sans-serif;font-weight:800;letter-spacing:-.035em;line-height:1.05}'
  + '#sb-new .sb-new-line{margin:12px 0 32px;max-width:640px;font-size:17px;color:#53685b}#sb-new.sb-dark .sb-new-line{color:#bdcdbd}'
  + '#sb-new h2{margin:0 0 12px;font-weight:800}'
  // their own words: the page's field and Make it (56 px; Make it under the field on a phone)
  + '#sb-new form{display:flex;flex-wrap:wrap;gap:8px}'
  + '#sb-new .sb-new-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}'
  + '#sb-new input{flex:1 1 240px;min-width:0;box-sizing:border-box;border:1px solid;background:#fffef8;color:inherit;font:inherit}'
  + '#sb-new button{flex:none;min-height:56px;padding:0 24px;border:0;border-radius:28px;background:#254b3b;color:#fff;font:inherit;font-weight:700;cursor:pointer}'
  + '#sb-new.sb-dark input{background:#23362d}#sb-new.sb-dark button{background:#f2ce8b;color:#17251f}'
  + '#sb-new ul{list-style:none;margin:0;padding:0;display:grid}'
  + '#sb-new a{display:block;box-sizing:border-box;border:1px solid #d3d7c9;border-radius:12px;background:#fffef8;color:inherit;text-decoration:none}'
  + '#sb-new.sb-dark a{background:#23362d;border-color:#475e50}#sb-new :focus-visible{outline:3px solid #254b3b;outline-offset:2px}#sb-new.sb-dark :focus-visible{outline-color:#f2ce8b}'
  + '#sb-new .sb-new-job{display:block;font-weight:700}#sb-new .sb-new-job-line{display:block;font-size:14px;color:#53685b}#sb-new.sb-dark .sb-new-job-line{color:#bdcdbd}'
  + at(0)
  + '@media (max-width:599.95px){#sb-new button{width:100%}}'
  + `${NEW_SHELL_PHONE_TAP}{#sb-new{padding-top:${L.tapTop}px}}`
  + `@media (min-width:600px){${at(1)}#sb-new .sb-new-line{font-size:20px}}@media (min-width:900px){${at(2)}}`
  // our mark and Sign in, in the room over the question (L.top): ui/components/start/StartTop.jsx draws them in the same place
  + '#sb-new .sb-new-top{display:flex;align-items:center;justify-content:space-between;height:48px;margin:-56px 0 8px}'
  + '#sb-new .sb-new-top a{display:flex;align-items:center;gap:8px;min-height:44px;border:0;background:none;font-size:23px;font-weight:800;letter-spacing:-.055em}'
  + '#sb-new .sb-new-top a+a{margin-right:-12px;padding:0 12px;font-size:15px;font-weight:600;letter-spacing:0;color:#53685b}#sb-new.sb-dark .sb-new-top a+a{color:#bdcdbd}'
  + `${NEW_SHELL_PHONE_TAP}{#sb-new .sb-new-top{height:44px;margin-top:-52px}}@media (min-width:900px){#sb-new .sb-new-top{margin:-64px 0 16px}}`
  // hidden once the app has drawn, unless someone is in it or sent it: then the start page takes it over (shellHandover.mjs)
  + '#react-target:not(:empty)~#sb-new:not(:focus-within):not([data-sb-sent]){display:none}'
  // and out of the way while the app shows its Try again (StartStalled), whoever is in it: the words stay for Try again
  + '#sb-new[data-sb-stalled]{display:none}'
  + '</style>'

/** For the <head> of /new and /start: the question's face, asked for at once (the question waits for it). */
export const newShellHead = () => `<link rel="preload" href="${NEW_SHELL_FONT}" as="font" type="font/woff2" crossorigin>`

// The tags a visit may carry and still be a plain first visit: the site's ref (a launch-day ref aside) and campaign tags.
const PLAIN_PARAM = '/^(ref|utm_[a-z_]+|fbclid|gclid|msclkid)$/'
const PLAIN_PARAM_RE = new RegExp(PLAIN_PARAM.slice(1, -1))
// /new's question shows for those and for the other tags a plain visit carries that the app never reads: our own probe
// mark (?probe=1, growth.mjs) and the ad and search click ids. The app opens the same start page for each of them
// (creationRoute 'first'), so the question must paint for them too. With the question hidden, the app's heading, drawn
// after the whole bundle, is the page's LCP: Lighthouse mobile 9.4 s on TEST v2.41.1 for /new?probe=1 (r12 walk D),
// against 0.92 s for /new. / keeps PLAIN_PARAM: its hand-off address (ARRIVAL_TAGS) would drop these.
export const NEW_SHELL_PARAM = '/^(ref|utm_[a-z_]+|fbclid|gclid|msclkid|probe|gbraid|wbraid|gad_source|gad_campaignid|dclid|srsltid|twclid|ttclid|li_fat_id|igshid|mc_cid|mc_eid|yclid|_gl)$/'

// "What should we make?" also opens with a filter or a choice named in the address: the page stands so at once (new-shell-early.mjs)
export const DOOR_PARAM = NEW_SHELL_PARAM.replace('/^(ref|', '/^(ref|group|make|')

/** Where our own start box stands. Not the docs or the blog: words in a link there were not typed by the person (lead, 2026-12-28). */
const OWN_START = Object.freeze(['https://slatebox.com', 'https://www.slatebox.com'])
/**
 * Words written on our own home page and sent there with its button start here at once (owner's lead, 2026-12-28): the person has
 * pressed already. Only when the browser itself says that the visit comes from our own site (Sec-Fetch-Site, which no page can
 * set) and the page it came from is on slatebox.com, which turns nobody else's text into links (from-our-pages.mjs). Nothing in the address says
 * so: the same link from anywhere else fills the box and waits. request: the page request as Meteor hands it on (its headers, and the address's parts by name). → { say, words }, or null.
 */
export function ownVisit(request) {
  const { headers = {}, url } = request ?? {}, query = url?.query ?? {}
  if (headers['sec-fetch-site'] !== 'same-site' || headers['sec-fetch-mode'] !== 'navigate' || headers['sec-purpose'] || headers.purpose) return null
  const say = String(query.say ?? query.q ?? ''), words = linkedWords(`?say=${encodeURIComponent(say)}`).trim()
  return words && OWN_START.includes(originOf(headers.referer)) ? { say, words } : null
}
/** For #sb-new, also while it is hidden: the app starts them for somebody who does not see it (pages/shellHandover.mjs ownWords). */
const ownMark = (visit) => (visit ? ` data-sb-own="${esc(encodeURIComponent(visit.say))}" data-sb-own-words="${esc(visit.words)}"` : '')

/** This browser has had a session (or started something) here: the server keeps / for it (homeRedirect). No secret. */
export const KNOWN_COOKIE = 'sb_known'
/** Set on the redirect from / to /new, for two minutes: /new's script sends a known browser back to / at once. */
export const FROM_HOME_COOKIE = 'sb_from_home'
const KNOWN_MAX_AGE = 400 * 24 * 60 * 60

const cookieNames = (header) => new Set(String(header || '').split(';').map((part) => part.split('=')[0].trim()).filter(Boolean))
/** The launch-day welcomes as the shell's script reads them: each name with its refs and hosts (launchWelcome). */
const welcomeList = () => Object.values(LAUNCH_WELCOMES).map((w) => ({ n: w.name, w: [...w.refs, ...w.hosts] }))

/**
 * Where the server sends a request for / (GET or HEAD) from a browser it does not know (no KNOWN_COOKIE): /new with the
 * arrival tags the app keeps, as the app itself would (SBRoutes PrivateRoute -> signedOutTarget -> /start -> /new), or
 * null to serve / as before. Only a plain first visit: nothing in the address beyond a site's ref and campaign tags
 * (a launch-day welcome too: the app asks it first on /new, like everyone else).
 */
export function homeRedirect({ method = 'GET', pathname = '', search = '', cookie = '', referer = '', fetchMode = '', fetchDest = '' } = {}) {
  if (method !== 'GET' && method !== 'HEAD') return null
  // Only a page load: a fetch of / (the offline worker caching the page, a prefetch) keeps the page and sets no cookie.
  // On TEST v2.28.0 a background fetch of / took the redirect and its two-minute mark, and the next /start a guest
  // opened was sent back to / (engine e2e app-creation). A client that sends no Sec-Fetch headers (curl) is a page load.
  if (fetchMode && fetchMode !== 'navigate') return null
  if (fetchDest && fetchDest !== 'document') return null
  if (!servesHomeShell(pathname)) return null
  if (cookieNames(cookie).has(KNOWN_COOKIE)) return null
  let params
  try { params = new URLSearchParams(search) } catch { return null }
  for (const [key] of params) if (!PLAIN_PARAM_RE.test(key)) return null
  const tags = new URLSearchParams([...params].filter(([key]) => ARRIVAL_TAGS.test(key))).toString()
  return '/new' + (tags ? '?' + tags : '')
}

/** The middleware: a 302 to homeRedirect's address, never cached, marking the redirect (FROM_HOME_COOKIE); else next(). */
export function homeRedirectHandler() {
  return (req, res, next) => {
    const url = String(req.originalUrl || req.url || '')
    const at = url.indexOf('?')
    const to = homeRedirect({
      method: req.method, pathname: withoutTrailingSlashes(String(req.path ?? url.split('?')[0])), search: at < 0 ? '' : url.slice(at),
      cookie: req.headers?.cookie || '', referer: req.headers?.referer || req.headers?.referrer || '',
      fetchMode: req.headers?.['sec-fetch-mode'] || '', fetchDest: req.headers?.['sec-fetch-dest'] || '',
    })
    if (!to) return next()
    const secure = req.secure || String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'
    res.statusCode = 302
    res.setHeader('Location', to)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Cookie')
    res.setHeader('Set-Cookie', `${FROM_HOME_COOKIE}=1; Path=/; Max-Age=120; SameSite=Lax${secure ? '; Secure' : ''}`)
    return res.end()
  }
}

/**
 * Bare /canvas (no slate named; r10 walk, 2026-12-14): the canvas route had nothing to open, so a fresh guest waited
 * 4.6 s on a blank page (TEST v2.39.0, PROD v2.38.0) with only the cookie notice painted. There is no slate to show, so
 * the server sends the browser to /new, the start page (its question painted from the HTML), with the same query, as
 * a 302 before Meteor serves anything: no app script decides it. GET and HEAD only; /canvas/<id> is never touched.
 * The app does the same on a client-side visit (SBRoutes.jsx CanvasForSlate). → '/new…' | null
 */
export function bareCanvasRedirect({ method = 'GET', pathname = '', search = '' } = {}) {
  if (method !== 'GET' && method !== 'HEAD') return null
  if (withoutTrailingSlashes(String(pathname)) !== '/canvas') return null
  const query = String(search || '').replace(/^\?/, '')
  return '/new' + (query ? '?' + query : '')
}

/** The middleware: a 302 to bareCanvasRedirect's address, never cached; else next(). */
export function bareCanvasRedirectHandler() {
  return (req, res, next) => {
    const url = String(req.originalUrl || req.url || '')
    const at = url.indexOf('?')
    const to = bareCanvasRedirect({ method: req.method, pathname: String(req.path ?? url.split('?')[0]), search: at < 0 ? '' : url.slice(at) })
    if (!to) return next()
    res.statusCode = 302
    res.setHeader('Location', to)
    res.setHeader('Cache-Control', 'no-store')
    return res.end()
  }
}

/**
 * The script that shows the shell, ES5, run as the page is parsed (before any app script). home: on /, where it also
 * stays hidden for a member who signed out here or any Meteor login token (a namespaced one too), and, once shown,
 * marks the page with where the app goes next (HOME_START_ATTR: /new with the arrival tags).
 */
export { SHELL_SEND_WAIT_MS }

export function newShellScript({ home = false, own = null, line = NEW_SHELL_WORDS.line, door = false } = {}) {
  return '<script>(function(){'
    + 'var el=document.getElementById("sb-new");if(!el)return;'
    + 'try{'
    // a known browser (a session, a slate started here, a member who signed out, a Save your work return) is flagged for
    // the server (KNOWN_COOKIE); sent here by the server's redirect from / (FROM_HOME_COOKIE), it goes straight back to /
    + 'var K=false;try{'
    + `K=!!(localStorage.getItem("Meteor.loginToken")||localStorage.getItem(${JSON.stringify(STORAGE_KEY)})||localStorage.getItem(${JSON.stringify(SIGNED_OUT_KEY)})==="1"||sessionStorage.getItem(${JSON.stringify(START_SAVE_KEY)}));`
    + 'for(var j=localStorage.length;j--;){if(/^Meteor\\.loginToken/.test(localStorage.key(j)||""))K=true}'
    + '}catch(e){}'
    + 'var Z=location.protocol==="https:"?"; Secure":"";'
    + `if(K)document.cookie="${KNOWN_COOKIE}=1; Path=/; Max-Age=${KNOWN_MAX_AGE}; SameSite=Lax"+Z;`
    + `if(/(^|; )${FROM_HOME_COOKIE}=/.test(document.cookie)){document.cookie="${FROM_HOME_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax"+Z;if(K){location.replace("/"+location.search+location.hash);return}}`
    + 'if(location.hash&&location.hash!=="#")return;'
    + 'var s=new URLSearchParams(location.search),ok=true;'
    // words sent on our own home page (ownVisit): shown as sent, for this one opening; a reload or Back only fills the box
    + (!own ? '' : 'try{if(el.getAttribute("data-sb-own")===encodeURIComponent(s.get(s.has("say")?"say":"q")||"")&&performance.getEntriesByType("navigation")[0].type==="navigate")el.sbOwn=true}catch(e){}')
    + `s.forEach(function(v,k){if(!${home ? PLAIN_PARAM : door ? DOOR_PARAM : NEW_SHELL_PARAM}.test(k)${!own ? '' : '&&!(el.sbOwn&&/^(say|q)$/.test(k))'})ok=false});`
    + 'if(!ok)return;'
    + `if(localStorage.getItem("Meteor.loginToken")||localStorage.getItem(${JSON.stringify(STORAGE_KEY)}))return;`
    + `if(sessionStorage.getItem(${JSON.stringify(START_SAVE_KEY)}))return;`
    + (home ? `if(localStorage.getItem(${JSON.stringify(SIGNED_OUT_KEY)})==="1")return;`
      // counted down, so the script holds no angle bracket (it sits in the page's HTML)
      + 'for(var i=localStorage.length;i--;){if(/^Meteor\\.loginToken/.test(localStorage.key(i)||""))return}' : '')
    + 'if(localStorage.getItem("mui-mode")==="dark")el.className="sb-dark";'
    // a launch-day welcome, once a tab (WELCOMED_KEY), by its ref or else the page it came from: greeted by name, as the
    // app's line greets them (welcome-start.mjs welcomeLine); counted down, so the script holds no angle bracket
    + `var W=${JSON.stringify(welcomeList())},g=(s.get("ref")||"").trim().toLowerCase(),wd=false;`
    + 'if(!g){try{g=new URL(document.referrer).hostname.toLowerCase()}catch(e){}}'
    + `try{wd=sessionStorage.getItem(${JSON.stringify(WELCOMED_KEY)})==="1"}catch(e){}`
    + 'var p=el.querySelector&&el.querySelector(".sb-new-line");'
    + `if(g&&!wd&&p)for(var w=W.length;w--;){if(W[w].w.indexOf(g)!==-1||W[w].w.indexOf("www."+g)!==-1){p.textContent="Welcome, "+W[w].n+". "+${JSON.stringify(line)};break}}`
    + 'el.hidden=false'
    + (home ? `;var t=new URLSearchParams();s.forEach(function(v,k){if(${ARRIVAL_TAGS}.test(k))t.append(k,v)});`
      + `var q=t.toString();document.documentElement.setAttribute(${JSON.stringify(HOME_START_ATTR)},"/new"+(q?"?"+q:""))` : '')
    + ';'
    + '}catch(e){}'
    + '})()</script>'
}

// What only the page of jobs has: a job is a 64 px row on a phone, as the page's job cards are.
const JOBS_STYLE = '<style>'
  + '#sb-new h2{font-size:20px;letter-spacing:-.02em;line-height:1.25}#sb-new form{margin:0 0 24px}'
  + '#sb-new input{min-height:56px;padding:0 14px;border-color:#c4c8bb;border-radius:12px}#sb-new.sb-dark input{border-color:#475e50}'
  + '#sb-new ul{gap:8px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}#sb-new li a{min-height:64px;padding:12px}'
  + '@media (min-width:600px){#sb-new h2{font-size:24px}#sb-new ul{gap:12px}#sb-new li a{padding:14px 16px}}'
  + '</style>'

// "What should we make?" (designs on, ui/components/make/DoorPage.jsx): the same question, box, filters and first eight
// choices the app draws, in the same places and the same words from the same list. A choice is a plain link: a board is
// made at once, as a press on it is; the rest open the page with it picked. The pictures are the app's own (new-shell-art.mjs),
// and with script every press, filter and message is taken here and waits for the app (new-shell-early.mjs).
const DOOR_STYLE = '<style>'
  + '#sb-new .sb-new-line{margin-bottom:24px}'
  + '#sb-new form{position:relative;align-items:flex-end;margin:0 0 16px}#sb-new input{min-height:58px;border-color:#53685b;border-radius:28px;padding:0 18px;font-size:17px}#sb-new.sb-dark input{border-color:#bdcdbd}'
  // (as ui/components/make/MakeGroups.jsx lays them out: six stand three to a row on a phone, fewer share their row)
  + '#sb-new .sb-new-groups{display:grid;grid-template-columns:repeat(3,auto);gap:6px;min-height:32px;margin-bottom:12px}#sb-new .sb-new-few{display:flex;flex-wrap:wrap}#sb-new .sb-new-groups a{box-sizing:border-box;flex:1 0 auto;min-height:32px;padding:0 5px;text-align:center;white-space:nowrap;border-radius:16px;font-size:13px;line-height:30px;background:none}#sb-new .sb-new-groups a[aria-current]{padding:0 4px;background:#254b3b;color:#fff;border-color:#254b3b}#sb-new.sb-dark .sb-new-groups a[aria-current]{background:#f2ce8b;color:#17251f}'
  + '#sb-new ul{gap:12px;grid-auto-rows:1fr;grid-template-columns:repeat(2,minmax(0,1fr))}#sb-new li a{height:100%;padding:8px}'
  + '#sb-new .sb-new-well{display:block;aspect-ratio:16/9;border-radius:8px}'
  + '#sb-new .sb-new-job{padding:8px 6px 0;font-size:15px;line-height:23px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}#sb-new .sb-new-job-line{padding:1px 6px 6px;font-size:13px;line-height:1.4}'
  + '@media (max-width:379.95px){#sb-new .sb-new-groups{gap:4px}#sb-new .sb-new-few a{min-width:28%}}@media (pointer:coarse){#sb-new .sb-new-groups a{min-height:44px;line-height:42px;border-radius:22px}}'
  + '@media (min-width:600px){#sb-new form{flex-wrap:nowrap}#sb-new .sb-new-groups{display:flex;flex-wrap:wrap}#sb-new .sb-new-groups a{flex:none;padding:0 12px}#sb-new .sb-new-groups a[aria-current]{padding:0 11px}#sb-new .sb-new-job{font-size:17px}#sb-new .sb-new-job-line{font-size:14px}}@media (min-width:900px){#sb-new ul{grid-template-columns:repeat(4,minmax(0,1fr))}}'
  // a filter's choices (ui/components/make/MakeTile.jsx small and wide: a line with its picture beside the name on a phone)
  + '#sb-new .sb-new-text{display:block;min-width:0}#sb-new h2[data-new-fresh]{font-size:18px;line-height:26px;letter-spacing:-.015em}'
  + '#sb-new ul.sb-new-small{gap:8px}#sb-new .sb-new-small a,#sb-new .sb-new-lone a{display:flex;align-items:center}#sb-new .sb-new-small .sb-new-well{flex:none;width:64px}#sb-new .sb-new-small .sb-new-text{flex:1}'
  + '#sb-new .sb-new-small .sb-new-job{padding:0 6px;font-size:14px;line-height:1.3;white-space:normal}#sb-new .sb-new-small .sb-new-job-line{display:none}'
  + '#sb-new ul.sb-new-lone{grid-template-columns:minmax(0,1fr)}#sb-new .sb-new-lone a{gap:4px}#sb-new .sb-new-lone .sb-new-well{flex:none;width:112px}#sb-new .sb-new-lone .sb-new-job{padding-top:0}#sb-new .sb-new-lone .sb-new-job-line{padding-bottom:0}#sb-new .sb-new-hint{display:none!important}'
  + '@media (max-width:379.95px){#sb-new .sb-new-small .sb-new-well{width:36px}}'
  + '@media (min-width:600px){#sb-new ul.sb-new-small{gap:12px;grid-template-columns:repeat(4,minmax(0,1fr))}#sb-new .sb-new-small a{display:block}#sb-new .sb-new-small .sb-new-well{width:auto}#sb-new .sb-new-small .sb-new-job{padding-top:6px;font-size:15px;line-height:21px;white-space:nowrap}#sb-new .sb-new-small .sb-new-job-line{display:block;font-size:13px;padding-bottom:4px}'
  + '#sb-new .sb-new-lone a{gap:12px}#sb-new .sb-new-lone .sb-new-well{width:160px}#sb-new .sb-new-hint{display:block!important}}@media (min-width:900px){#sb-new ul.sb-new-small{grid-template-columns:repeat(6,minmax(0,1fr))}}'
  + '#sb-new form input{padding-left:55px}#sb-new input::placeholder{color:#53685b;opacity:1}#sb-new.sb-dark input::placeholder{color:#bdcdbd}'
  + '#sb-new form .sb-new-clip{position:absolute;left:7px;top:7px;width:44px;min-height:44px;height:44px;padding:12px;background:none;color:#53685b}#sb-new.sb-dark form .sb-new-clip{background:none;color:#bdcdbd}#sb-new .sb-new-clip svg{display:block;width:20px;height:20px;fill:currentColor}'
  + '#sb-new:not([data-sb-make]) input:placeholder-shown~button{background:rgba(0,0,0,.12);color:rgba(0,0,0,.26)}#sb-new.sb-dark:not([data-sb-make]) input:placeholder-shown~button{background:rgba(255,255,255,.12);color:rgba(255,255,255,.3)}'
  + `${NEW_SHELL_PHONE_TAP}{#sb-new form button{min-height:44px}}`
  + '</style>'
/** Several styles as one. */
const one = (...styles) => styles.join('').replaceAll('</style><style>', '')
/** The row over the question: plain links, before any script (new-shell-early.mjs keeps the words). query: the address's parts by name. */
const topHtml = (query) => `<div class="sb-new-top"><a href="${START_TOP.home}" data-new-top="home"><svg viewBox="${MARK.box}" width="31" height="31" fill="${MARK.fill}" aria-hidden="true"><path d="${MARK.path}"/></svg>${START_TOP.brand}</a>`
  + `<a href="${esc(signInHref(query))}" data-new-top="sign-in">${START_TOP.signIn}</a></div>`
/** A choice's link before the app is here: a board as a press makes it, anything else picked on the page. */
export const doorHref = (row) => (row.opens === 'job' ? shellJobHref(row.id, tileAnswer(row.id)) : '/new?make=' + encodeURIComponent(row.id))
function doorShellHtml({ home, on, own, query }) {
  const rows = firstMakes({ on })
  const tiles = rows.map((row) => `<li><a href="${esc(doorHref(row))}" data-new-make="${esc(row.id)}">${wellHtml(row.id)}`
    + `<span class="sb-new-text"><span class="sb-new-job">${esc(row.label)}</span><span class="sb-new-job-line">${esc(row.line)}</span></span></a></li>`).join('')
  const here = GROUPS.filter(({ id }) => id === 'all' || makesIn(id, on).length)
  const groups = here.map(({ id, label }) => `<a href="/new${id === 'all' ? '' : '?group=' + id}" data-new-group="${id}"${id === 'all' ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')
  return `${one(STYLE, DOOR_STYLE, EARLY_STYLE)}<main id="sb-new"${ownMark(own)} hidden aria-labelledby="sb-new-title"><div class="sb-new-col">${topHtml(query)}`
    + `<h1 id="sb-new-title">${esc(DOOR.question)}</h1><p class="sb-new-line">${esc(DOOR.line)}</p>${earlyAbove()}`
    + `<form action="/new" method="get" data-new-say=""><label class="sb-new-vh" for="sb-new-say">${esc(DOOR.question)}</label>`
    + `${earlyClip()}<input id="sb-new-say" name="say" type="text" required enterkeyhint="go" autocomplete="off" placeholder="${esc(DOOR.hint)}" data-short="${esc(DOOR.hintShort)}">`
    + `<button type="submit">${esc(DOOR.make)}</button></form>`
    + `<nav class="sb-new-groups${here.length === 6 ? '' : ' sb-new-few'}" aria-label="Show">${groups}</nav>${earlyLine()}<h2 data-new-fresh hidden>${esc(DOOR.fresh)}</h2>`
    + `${artSheet(rows)}<ul>${tiles}</ul><ul data-new-under hidden></ul>${earlyMore()}</div>${artSheet(underFilters(on), rows)}</main>${newShellScript({ home, own, line: DOOR.line, door: true })}${newShellEarlyScript(doorData(on), own)}`
}

/** The shell: its style, the hidden <main> with the question, their own words and the jobs, and the script that shows it. own: ownVisit's. query: the address's parts by name. */
export function newShellHtml({ home = false, door = designHere(), own = null, query = {} } = {}) {
  if (door) return doorShellHtml({ home, own, query, on: { ...doorHas(), designs: true } })
  const jobs = JOBS.map((job) => `<li><a href="${esc(shellJobHref(job.id))}" data-new-job="${esc(job.id)}">`
    + `<span class="sb-new-job">${esc(job.title)}</span><span class="sb-new-job-line">${esc(job.line)}</span></a></li>`).join('')
  return `${one(STYLE, JOBS_STYLE, EARLY_STYLE)}<main id="sb-new"${ownMark(own)} hidden aria-labelledby="sb-new-title"><div class="sb-new-col">${topHtml(query)}`
    + `<h1 id="sb-new-title">${esc(NEW_SHELL_WORDS.title)}</h1><p class="sb-new-line">${esc(NEW_SHELL_WORDS.line)}</p>${earlyAbove()}`
    + `<form action="/new" method="get" data-new-say=""><label class="sb-new-vh" for="sb-new-say">${esc(NEW_SHELL_WORDS.say)}</label>`
    + `<input id="sb-new-say" name="say" type="text" required enterkeyhint="go" autocomplete="off" placeholder="${esc(NEW_SHELL_WORDS.say)}">`
    + `<button type="submit">${esc(NEW_SHELL_WORDS.make)}</button></form>`
    + `<h2>${esc(NEW_SHELL_WORDS.jobs)}</h2>${earlyLine()}<ul>${jobs}</ul></div></main>${newShellScript({ home, own })}${newShellEarlyScript(null, own)}`
}
