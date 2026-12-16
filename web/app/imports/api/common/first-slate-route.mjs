// Which page /new opens (client/main.jsx CreationEntry). Pure, so the routing is tested in node.
//   'retired'  a hash naming a source that no longer exists (the old Friday sample): back to /new,
//              never "could not be found"
//   'brief'    a hash with a brief or a source that exists: NewCreativeSlate (a brief in plain words opens the start
//              conversation there: briefTalkWords)
//   'first'   the first run (FirstSlate): nobody here has answered it yet, ?again=1, a ?job= deep link, a link
//              that says what they want (?say=, linkedWords), a launch-day welcome (launchWelcome: ?ref=hn or
//              ?ref=producthunt, or arriving from either), or a person who keeps tiles of their own there
//              (profile.startTiles: their talks' tiles, under "Yours")
//   'saved'    a guest the start page refused who just saved their account (Save your work, /signup?to=start: startSave)
//              and keeps no tile: back to their last slate, or to the start page (StartSaveReturn, startSaveReturn), never
//              a new blank slate. One who keeps tiles goes to the start page ('first'), where they are.
//   'blank'    a blank slate (GetStarted): they answered before, a member, ?empty=1, or an old template link; or, on a
//              screen wide enough to listen, ?live=start or ?live=zoom (liveLink): a fresh slate that opens Listen to a
//              call by itself (growth tick 46: the site's and the agents' "bring the agent to your call" links)
import { nativeDiagramSources, readCreationBrief } from './creation-brief.mjs'
import { FIRST_TEXT_LIMIT, hasStarted, textRoute } from './first-slate.mjs'

const knownSources = new Set([...nativeDiagramSources, 'pilot-budget'])

/**
 * A /new?live= link's ask (growth tick 46): 'start' (Listen to a call) or 'zoom' (Listen to a call on Zoom), else null.
 * The slate it makes carries it on as the canvas's own ?live= (enterprise live-context.js), which opens the dialog, or
 * for a guest the notice whose Sign up opens the free try, once the slate knows what it may offer. The person still tells
 * the room and presses Start: the link never starts listening.
 */
export function liveLink(search = '') {
  const asked = new URLSearchParams(search).get('live')
  return asked === 'start' || asked === 'zoom' ? asked : null
}

/**
 * The words a #brief link hands to the start conversation, or '' (growth tick 43, 2026-12-04). A brief in plain words
 * (a question, "Add an impact x effort board. Which ideas go in Do now?") opens Ask Slatebox with the brief already
 * sent, like words typed on /new (firstSlate.open), never a slate holding the brief as its one note. Steps
 * ("A -> B"), a list, lanes, a named source's drawing or an interactive map (play=1) still draw at once, as before.
 * textTalk: settings.public.start.textTalk (off, every brief draws as before).
 */
export function briefTalkWords(hash = '', { textTalk = false } = {}) {
  if (textTalk !== true || !hash || hash === '#') return ''
  let read
  try { read = readCreationBrief(hash) } catch { return '' }
  if (read.source !== null || read.play || read.brief.length > FIRST_TEXT_LIMIT) return ''
  return textRoute(read.brief) === 'talk' ? read.brief : ''
}

// The words a link carries for "Or say it in your own words" (?say=, or ?q=): an answer engine or an agent hands
// someone a link that continues what they asked (https://app.slatebox.com/new?say=plan%20our%20team%20retro).
// The field is only filled in, never sent: nothing is built or spent until the person presses Make it.
// Control characters go (a line break stays), and the words are cut to the field's 1,200 characters. A trailing
// space or line break in the link becomes one trailing space, so the person can type straight on.
export const LINKED_WORDS_MAX = 1200

export function linkedWords(search = '') {
  let params
  try {
    params = new URLSearchParams(search)
  } catch {
    return ''
  }
  const raw = params.get('say') ?? params.get('q') ?? ''
  const plain = [...raw.replace(/\r\n?/g, '\n')].map((ch) => {
    const code = ch.codePointAt(0)
    return (code < 32 && code !== 10) || code === 127 ? ' ' : ch
  }).join('')
  const words = plain.trimStart()
  const cut = words.slice(0, LINKED_WORDS_MAX).trimEnd()
  // A link that ends in a space ("Make an infographic about ") is asking to be finished: one space stays, so the
  // person's typing starts a new word instead of running into the last one ("abouthow"). Whitespace alone is nothing.
  return cut && words.length <= LINKED_WORDS_MAX && /\s$/.test(words) ? `${cut} ` : cut
}


// A launch-day welcome (Show HN, Product Hunt): someone arriving from one of them, by our own ?ref= tag or by the
// site's address as the referrer, who is not a member and has not had one in this tab, is greeted by name on the start
// page and asked what their first slate should do, like everyone else; "Where Slatebox fits" (welcome-ecosystem.mjs,
// drawn by the server like any first-run board, no agent call, nothing metered) is one click away, as the page's
// example board (WELCOME_EXAMPLE). Owner 2026-12-06 asked for that page: the team launch plan it opened before told an
// HN reader nothing about Slatebox.
// It no longer opens by itself (growth/funnel-dropoffs-1216): on PROD, 7 days to 2026-12-16, the 18 people whose first
// slate was the welcome page (17 from Product Hunt) built nothing of their own but 1, and none activated or signed up;
// the 38 who answered the question themselves built 13, activated 6 and signed up 5.
export const WELCOMED_KEY = 'slatebox.welcomed'
export const LAUNCH_WELCOMES = Object.freeze({
  hn: { name: 'Hacker News', refs: ['hn', 'show-hn', 'showhn', 'hackernews', 'hacker-news'], hosts: ['news.ycombinator.com'] },
  producthunt: { name: 'Product Hunt', refs: ['producthunt', 'product-hunt', 'ph'], hosts: ['producthunt.com', 'www.producthunt.com'] },
})
export const WELCOME_KEYS = Object.freeze(Object.keys(LAUNCH_WELCOMES))
/** The slate a launch-day welcome opens (server/first-slate-board.mjs welcomeSlateContent). */
export const WELCOME_SLATE = 'ecosystem'

const hostOf = (referrer) => { try { return new URL(referrer).hostname.toLowerCase() } catch { return '' } }

/**
 * The welcome for this arrival, or null: { key, name, slate, loading }. welcomed: this tab already had one
 * (sessionStorage WELCOMED_KEY), so a later "Create slate" in the same visit opens the first run as usual.
 */
export function launchWelcome({ search = '', referrer = '', member = false, welcomed = false } = {}) {
  // their own words (?say=) are the point: they are filled in, and nothing is built for them
  if (member || welcomed || linkedWords(search)) return null
  let ref = ''
  try { ref = (new URLSearchParams(search).get('ref') || '').trim().toLowerCase() } catch { /* no tag */ }
  const host = hostOf(referrer)
  // the site passes a visit from a site on as ref=<its host> (slatebox-home menu.js ref-pass), so a host counts as a tag
  const named = (k, value) => LAUNCH_WELCOMES[k].refs.includes(value) || LAUNCH_WELCOMES[k].hosts.includes(value) || LAUNCH_WELCOMES[k].hosts.includes(`www.${value}`)
  const key = WELCOME_KEYS.find(k => named(k, ref || host))
  if (!key) return null
  const { name } = LAUNCH_WELCOMES[key]
  return { key, name, slate: WELCOME_SLATE, loading: `Welcome, ${name}. Opening a live slate, no sign-up…`,
    line: `Welcome, ${name}. Say what you need, or pick a job below. No account needed.` }
}

/** The start page's example board for a launch-day welcome: it opens "Where Slatebox fits". */
export const WELCOME_EXAMPLE = 'See where Slatebox fits'

export function creationRoute({ hash = '', search = '', profileStart = null, member = false, stored = null, tiles = 0, referrer = '', welcomed = false, wide = false, startSave = false }) {
  if (hash && hash !== '#') {
    const source = new URLSearchParams(hash.replace(/^#/, '')).get('source')
    return source !== null && !knownSources.has(source) ? 'retired' : 'brief'
  }
  const params = new URLSearchParams(search)
  // Listen to a call is a desktop control: on a phone the link is the plain /new
  if (wide === true && liveLink(search)) return 'blank'
  if (params.has('template') || params.has('templateId') || params.get('empty') === '1') return 'blank'
  if (params.get('again') === '1' || params.has('job') || params.get('talk') === '1' || linkedWords(search)) return 'first'
  if (launchWelcome({ search, referrer, member, welcomed })) return 'first'
  if (Number.isInteger(tiles) && tiles > 0) return 'first'
  // (member or not yet: the account's save can reach /new before the page hears the guest is a member)
  if (startSave === true) return 'saved'
  return member || hasStarted(profileStart, stored) ? 'blank' : 'first'
}

// Save your work from the start page (growth, 2026-12-05): a guest the start page's free build or talk refused makes the
// account at /signup?to=start and comes back to /new (login-return.mjs). That return is remembered in this tab (sessionStorage,
// thirty minutes, read once: Google, GitHub and Microsoft sign-in leave the page and come back), so /new knows it and
// does not open a new blank slate for someone with no tile (creationRoute 'saved').
export const START_SAVE_KEY = 'slatebox.startSave'
const START_SAVE_MS = 30 * 60 * 1000
/** Remembers that this tab is saving a guest's account from the start page. */
export function markStartSave(storage, now = Date.now()) {
  try { storage.setItem(START_SAVE_KEY, String(now)) } catch { /* storage blocked: /new opens as usual */ }
}
/** Whether this tab is coming back from Save your work on the start page (within thirty minutes); read only. */
export function hasStartSave(storage, now = Date.now()) {
  let at = NaN
  try { at = Number(storage.getItem(START_SAVE_KEY)) } catch { /* storage blocked */ }
  return Number.isFinite(at) && at > 0 && now - at >= 0 && now - at < START_SAVE_MS
}
/** Forgets it, once /new has used it. */
export function forgetStartSave(storage) {
  try { storage.removeItem(START_SAVE_KEY) } catch { /* storage blocked */ }
}
/** Where that return goes for someone with no tile: their last slate, else the start page (?again=1 keeps it there). */
export function startSaveReturn({ lastShareId = null } = {}) {
  return typeof lastShareId === 'string' && /^[A-Za-z0-9]{1,40}$/.test(lastShareId) ? `/canvas/${lastShareId}` : '/new?again=1'
}

// The start page's two other ways in (posture 2026-12-11, fun P2-6): visitors from slatebox.com/courses/ or
// /presentations/ landed on eight business boards. "Learn something" opens the library's courses; "Make a presentation"
// opens an empty slate on its goal (posture 2026-12-13, fun P2-3): /new?empty=1&goal=presentation makes the slate and Ask
// Slatebox opens on Make a presentation's own question ("What's it about?…", start-goals.mjs), so the visitor names the
// topic and nothing else.
export const START_EXTRAS = Object.freeze({
  learn: Object.freeze({ id: 'learn', title: 'Learn something', line: 'Short courses you play on a slate, with a badge at the end.', to: '/library?kind=course' }),
  present: Object.freeze({ id: 'present', title: 'Make a presentation', line: 'Name a topic and Slatebox makes the slides.', to: '/new?empty=1&goal=presentation' }),
})

/**
 * The order of the two extra tiles: the one a visitor came for first (?ref=courses or ?ref=presentations: the site tags
 * its links to /new), else learn then present. The referrer is not read: slatebox.com sends only its origin
 * (strict-origin-when-cross-origin), so its path never reaches here. → ['learn', 'present'] | ['present', 'learn']
 */
export function startExtras({ search = '' } = {}) {
  let ref = ''
  try { ref = String(new URLSearchParams(search).get('ref') || '').toLowerCase() } catch { /* a bad query: no ref */ }
  return /^present/.test(ref) ? ['present', 'learn'] : ['learn', 'present']
}

/**
 * The start page's blocks, top to bottom (fun 12-14 P1-2): 'say' (their own words), 'jobs' (the eight jobs), 'extras'
 * (Learn something and Make a presentation) and 'quick' (the quick runs under Learn something). On a phone the jobs
 * come right under their own words, as the served page draws them (new-shell.mjs NEW_SHELL_ORDER), so "pick a job
 * below" has one to pick on the first screen and nothing moves above them when the app takes over; only a visitor sent
 * by slatebox.com/courses (?ref=courses) gets the quick runs first. Wider screens keep the two tiles above the jobs.
 */
export function startOrder({ search = '', phone = false } = {}) {
  let ref = ''
  try { ref = String(new URLSearchParams(search).get('ref') || '').toLowerCase() } catch { /* a bad query: no ref */ }
  return phone && ref !== 'courses' ? ['say', 'jobs', 'extras', 'quick'] : ['say', 'extras', 'quick', 'jobs']
}

// A goal a link opens the empty slate on (posture 2026-12-13, fun P2-3): /new?empty=1&goal=<id> makes a blank slate
// (creationRoute 'blank', GetStarted) whose Ask Slatebox opens on that goal's question (start-goals.mjs, an ask goal), as
// if the person had picked it on the first turn. Only the goals here: an infographic's waits behind its own switch.
export const LINKED_GOALS = Object.freeze(['presentation', 'course'])

/** The goal a /new link asks for (?goal=), or null. */
export function goalLink(search = '') {
  let goal = ''
  try { goal = String(new URLSearchParams(search).get('goal') || '').trim().toLowerCase() } catch { /* a bad query: none */ }
  return LINKED_GOALS.includes(goal) ? goal : null
}
