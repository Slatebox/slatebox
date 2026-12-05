// Which page /new opens (client/main.jsx CreationEntry). Pure, so the routing is tested in node.
//   'retired'  a hash naming a source that no longer exists (the old Friday sample): back to /new,
//              never "could not be found"
//   'brief'    a hash with a brief or a source that exists: NewCreativeSlate (a brief in plain words opens the start
//              conversation there: briefTalkWords)
//   'first'   the first run (FirstSlate): nobody here has answered it yet, ?again=1, a ?job= deep link, a link
//              that says what they want (?say=, linkedWords), a launch-day welcome (launchWelcome: ?ref=hn or
//              ?ref=producthunt, or arriving from either), or a person who keeps tiles of their own there
//              (profile.startTiles: their talks' tiles, under "Yours")
//   'blank'    a blank slate (GetStarted): they answered before, a member, ?empty=1, or an old template link; or, on a
//              screen wide enough to listen, ?live=start or ?live=zoom (liveLink): a fresh slate that opens Listen to a
//              call by itself (growth tick 46: the site's and the agents' "bring the agent to your call" links)
import { nativeDiagramSources, readCreationBrief } from './native-diagram-brief.mjs'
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
// Control characters go (a line break stays), and the words are cut to the field's 1,200 characters.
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
  return plain.trim().slice(0, LINKED_WORDS_MAX).trim()
}


// A launch-day welcome (Show HN, Product Hunt): someone arriving from one of them, by our own ?ref= tag or by the
// site's address as the referrer, who is not a member and has not had one in this tab, gets one friendly line and goes
// straight to a live example: the team launch plan, built like any first-run job (no agent call, nothing metered).
export const WELCOMED_KEY = 'slatebox.welcomed'
export const LAUNCH_WELCOMES = Object.freeze({
  hn: { name: 'Hacker News', refs: ['hn', 'show-hn', 'showhn', 'hackernews', 'hacker-news'], hosts: ['news.ycombinator.com'] },
  producthunt: { name: 'Product Hunt', refs: ['producthunt', 'product-hunt', 'ph'], hosts: ['producthunt.com', 'www.producthunt.com'] },
})
export const WELCOME_KEYS = Object.freeze(Object.keys(LAUNCH_WELCOMES))
const WELCOME_JOB = Object.freeze({ job: 'ship', with: 'team' })

const hostOf = (referrer) => { try { return new URL(referrer).hostname.toLowerCase() } catch { return '' } }

/**
 * The welcome for this arrival, or null: { key, name, job, with, loading }. welcomed: this tab already had one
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
  return { key, name, ...WELCOME_JOB, loading: `Welcome, ${name}. Opening a live launch plan, no sign-up…` }
}

export function creationRoute({ hash = '', search = '', profileStart = null, member = false, stored = null, tiles = 0, referrer = '', welcomed = false, wide = false }) {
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
  return member || hasStarted(profileStart, stored) ? 'blank' : 'first'
}
