// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Live's settings (settings.live, web/app/settings.example.json), read once into one frozen
// shape with every default filled in and every number held to a sane range, so a typo never turns a
// limit off. No secrets live here: providers and keys are AI control's (Listening to calls).
//   enabled            false turns Live off on this server (nothing is registered)
//   on                 the administrator's install switch (Admin › Listening to calls): false refuses
//                      every new session and closes running ones within a minute; Live stays registered
//   zoom.rtms          Zoom's live meeting audio (off until Zoom turns RTMS on for the Slatebox app)
//   zoom.panel         the in-meeting side panel (off until Zoom approves the app's Meetings surface)
//   zoom.import        a past meeting's transcript into a slate (the Zoom scopes held today)
//   zoom.pilot         accounts (email addresses or account ids, at most 50) for whom zoom.rtms and
//                      zoom.panel are on before they are on for everyone: the owner proves the whole
//                      path in their own Zoom account while Zoom reviews the app. An administrator's
//                      stored list replaces the file's; a stored rtms or panel false turns it off too.
//   zoom.installUrl    where "Add Slatebox to Zoom" goes (an https address on zoom.us: the app's
//                      Marketplace page once Zoom published it); none: this server's own install
//                      address (<origin>/connectors/oauth/install/zoom) once its Zoom app is entered in
//                      Integration apps (status.mjs), else no such button
//   limits             sessionMinutes, idleMinutes, perPod, perPerson
//   allowances         Slatebox Cloud's paid plans: proMinutesPerMonth, businessMinutesPerSeatPerMonth,
//                      afterCallWeight (what an imported minute counts as), educationMinutesPerMonth
//                      (verified teachers and staff; null: Pro's), tryMinutes (growth tick 31: a free,
//                      email-confirmed Cloud account's one try of listening, once per account, so people
//                      see the agent build a slate from a call before Pro; 0 turns the try off)
//   dailyBudgetMicros  Slatebox Cloud: what all listening and building may cost in a day (µ$)
//   hold               an administrator's switch: 'none', 'new-sessions' (no new session starts) or
//                      'all' (running sessions also close at the end of their current minute)
//   retentionDays      how long transcripts are kept (0: none)
//   window             how what is heard is cut into windows for the agent (window.mjs): minSeconds
//                      (8) and maxSeconds (15) a window lasts, and pauseMs (1500), the pause that
//                      closes one once minSeconds have passed
// An administrator's stored overrides (SystemSettings 'live', written from Admin) win over the
// settings file for on, allowances, limits, dailyBudgetMicros, hold and retentionDays, through the
// same checks; enabled stays the deployment's. A stored zoom flag can only turn a Zoom piece off:
// a piece is on where the settings file turns it on (once Zoom turned it on for the Slatebox app)
// and the administrator has not turned it off, so no stored value shows a Zoom control early. Every allowance and budget number Live uses is
// read from here: 0 turns that allowance off (the plan gets no listening minutes; a daily budget of 0
// lets no new session start on Cloud).
// Pure.

export const LIVE_DEFAULTS = Object.freeze({
  enabled: true,
  on: true,
  zoom: Object.freeze({ rtms: false, panel: false, import: true }),
  limits: Object.freeze({ sessionMinutes: 180, idleMinutes: 10, perPod: 20, perPerson: 1 }),
  // Owner, 2026-11-29: Pro 5 hours a month, Business 10 hours a seat a month (pooled).
  // educationMinutesPerMonth: verified teachers and staff (owner, 2026-12-03); null is Pro's
  // tryMinutes: a free account's one try (growth tick 31, 2026-12-04). 0 (off) by default in source; Slatebox Cloud
  // sets it to 10 (stored, owner decision 2026-12-04), so the free try is on there. A wiped stored setting falls back
  // to 0; a self-host administrator sets it.
  allowances: Object.freeze({ proMinutesPerMonth: 300, businessMinutesPerSeatPerMonth: 600, afterCallWeight: 0.25, educationMinutesPerMonth: null, tryMinutes: 0 }),
  dailyBudgetMicros: 25_000_000,
  hold: 'none',
  retentionDays: 30,
  window: Object.freeze({ minSeconds: 8, maxSeconds: 15, pauseMs: 1500 }),
})

export const LIVE_HOLDS = Object.freeze(['none', 'new-sessions', 'all'])

// [min, max] for each number: a value outside is the default, never clamped to something unexpected
const RANGES = Object.freeze({
  sessionMinutes: [5, 480], idleMinutes: [1, 60], perPod: [1, 500], perPerson: [1, 5],
  proMinutesPerMonth: [0, 100_000], businessMinutesPerSeatPerMonth: [0, 100_000], afterCallWeight: [0, 1], educationMinutesPerMonth: [0, 100_000], tryMinutes: [0, 120],
  dailyBudgetMicros: [0, 10_000_000_000], retentionDays: [0, 365],
  minSeconds: [3, 60], maxSeconds: [5, 120], pauseMs: [300, 10_000],
})

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function number(value, name, fallback, problems) {
  if (value === undefined || value === null) return fallback
  const [min, max] = RANGES[name]
  const whole = name !== 'afterCallWeight'
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (whole && !Number.isInteger(value))) {
    problems.push(`settings live: ${name} is ${whole ? 'a whole number' : 'a number'} from ${min} to ${max}; the default ${fallback} is used`)
    return fallback
  }
  return value
}

function oneOf(value, name, allowed, fallback, problems) {
  if (value === undefined || value === null) return fallback
  if (!allowed.includes(value)) {
    problems.push(`settings live: ${name} is one of ${allowed.join(', ')}; the default ${fallback} is used`)
    return fallback
  }
  return value
}

function flag(value, name, fallback, problems) {
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'boolean') {
    problems.push(`settings live: ${name} is true or false; the default ${fallback} is used`)
    return fallback
  }
  return value
}

// The window's timing is the deployment's (the file only). A window never lasts less than it may
// close at: maxSeconds below minSeconds takes both defaults.
function windowOf(raw, problems) {
  const d = LIVE_DEFAULTS.window
  let minSeconds = number(raw.minSeconds, 'minSeconds', d.minSeconds, problems)
  let maxSeconds = number(raw.maxSeconds, 'maxSeconds', d.maxSeconds, problems)
  const pauseMs = number(raw.pauseMs, 'pauseMs', d.pauseMs, problems)
  if (maxSeconds < minSeconds) {
    problems.push(`settings live: window.maxSeconds is at least window.minSeconds; the defaults ${d.minSeconds} and ${d.maxSeconds} are used`)
    minSeconds = d.minSeconds
    maxSeconds = d.maxSeconds
  }
  return Object.freeze({ minSeconds, maxSeconds, pauseMs })
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{1,63}$/
const ACCOUNT_ID = /^[A-Za-z0-9_-]{6,64}$/
export const ZOOM_PILOT_MAX = 50

// zoom.pilot: email addresses (lowercase) and account ids; anything else is left out and said once
function pilotOf(value, where, problems) {
  if (value === undefined || value === null) return null
  if (!Array.isArray(value) || value.length > ZOOM_PILOT_MAX) {
    problems.push(`${where}: zoom.pilot is a list of at most ${ZOOM_PILOT_MAX} email addresses or account ids; none is used`)
    return null
  }
  const out = []
  for (const entry of value) {
    const text = typeof entry === 'string' ? entry.trim() : ''
    if (EMAIL.test(text)) out.push(text.toLowerCase())
    else if (ACCOUNT_ID.test(text)) out.push(text)
    else problems.push(`${where}: zoom.pilot has an entry that is not an email address or an account id; it is left out`)
  }
  return [...new Set(out)]
}

// zoom.installUrl: an https address on zoom.us, or none
function installUrlOf(value, where, problems) {
  if (value === undefined || value === null || value === '') return null
  try {
    const url = new URL(String(value))
    if (url.protocol === 'https:' && /(^|\.)zoom\.us$/i.test(url.hostname) && String(value).length <= 500) return url.toString()
  } catch { /* said below */ }
  problems.push(`${where}: zoom.installUrl is an https address on zoom.us; none is used`)
  return null
}

/**
 * Which Zoom pieces are on for one person: on for everyone, or for the pilot's accounts (by id or
 * by a confirmed email address). → { rtms, panel, import, pilot } (pilot: on only through the pilot)
 */
export function zoomFor(cfg, { userId = null, emails = [] } = {}) {
  const zoom = cfg?.zoom || {}
  const pilot = cfg?.zoomPilot || { list: [], rtms: false, panel: false }
  const listed = Boolean(pilot.list?.length) && ((userId && pilot.list.includes(userId)) || emails.some((e) => typeof e === 'string' && pilot.list.includes(e.toLowerCase())))
  const rtms = Boolean(zoom.rtms) || (listed && pilot.rtms)
  const panel = Boolean(zoom.panel) || (listed && pilot.panel)
  return { rtms, panel, import: Boolean(zoom.import), pilot: Boolean(rtms && panel && !(zoom.rtms && zoom.panel)) }
}

/** Whether any Zoom stream may be taken here at all (for everyone, or for the pilot's accounts). */
export const zoomStreamsAllowed = (cfg) => Boolean(cfg?.zoom?.rtms) || Boolean(cfg?.zoomPilot?.list?.length && cfg.zoomPilot.rtms)

/** The confirmed email addresses of a user document (the pilot matches only these). */
export const confirmedEmails = (user) => (Array.isArray(user?.emails) ? user.emails.filter((e) => e && e.verified === true && typeof e.address === 'string').map((e) => e.address.toLowerCase()) : [])

// what an administrator may store over the settings file (Admin › Listening to calls)
export const STORED_KEYS = Object.freeze(['allowances', 'limits', 'dailyBudgetMicros', 'hold', 'retentionDays', 'on', 'zoom'])
export const ZOOM_FLAGS = Object.freeze(['rtms', 'panel', 'import'])

/**
 * settings: Meteor.settings; stored: the administrator's overrides (SystemSettings 'live', or null).
 * → { enabled, on, zoom, zoomFile, zoomPilot, zoomInstallUrl, limits, allowances, dailyBudgetMicros, hold, retentionDays, window,
 * problems: [sentence] } (problems: what was not taken, said once at start; zoomFile: the settings
 * file's Zoom flags, which the administrator's can only turn off)
 */
export function liveConfig(settings = {}, stored = null) {
  const raw = isObject(settings?.live) ? settings.live : {}
  const over = isObject(stored) ? stored : {}
  const problems = []
  const zoomIn = isObject(raw.zoom) ? raw.zoom : {}
  const zoomOver = isObject(over.zoom) ? over.zoom : {}
  const d = LIVE_DEFAULTS
  // the file's value through its checks, then the stored one through the same checks over it
  const layered = (group, name, fallback) => {
    const fromFile = number(isObject(raw[group]) ? raw[group][name] : undefined, name, fallback, problems)
    const storedProblems = []
    const out = number(isObject(over[group]) ? over[group][name] : undefined, name, fromFile, storedProblems)
    problems.push(...storedProblems.map((line) => line.replace('settings live:', 'stored live:')))
    return out
  }
  const top = (name, read) => {
    const fromFile = read(raw[name], d[name], problems)
    const storedProblems = []
    const out = read(over[name], fromFile, storedProblems)
    problems.push(...storedProblems.map((line) => line.replace('settings live:', 'stored live:')))
    return out
  }
  const zoomFile = Object.freeze(Object.fromEntries(ZOOM_FLAGS.map((name) => [name, flag(zoomIn[name], `zoom.${name}`, d.zoom[name], problems)])))
  const zoom = Object.freeze(Object.fromEntries(ZOOM_FLAGS.map((name) => {
    const storedProblems = []
    const stored = flag(zoomOver[name], `zoom.${name}`, true, storedProblems)
    problems.push(...storedProblems.map((line) => line.replace('settings live:', 'stored live:')))
    return [name, zoomFile[name] && stored]
  })))
  // the pilot: the stored list replaces the file's; the administrator's rtms or panel false turns it off
  const filePilot = pilotOf(zoomIn.pilot, 'settings live', problems)
  const storedPilotProblems = []
  const storedPilot = pilotOf(zoomOver.pilot, 'stored live', storedPilotProblems)
  problems.push(...storedPilotProblems)
  const storedFlag = (name) => zoomOver[name] !== false
  const zoomPilot = Object.freeze({ list: Object.freeze(storedPilot ?? filePilot ?? []), rtms: storedFlag('rtms'), panel: storedFlag('panel') })
  const fileUrl = installUrlOf(zoomIn.installUrl, 'settings live', problems)
  const storedUrlProblems = []
  const storedUrl = zoomOver.installUrl === undefined ? undefined : installUrlOf(zoomOver.installUrl, 'stored live', storedUrlProblems)
  problems.push(...storedUrlProblems)
  const zoomInstallUrl = storedUrl === undefined || (storedUrl === null && storedUrlProblems.length) ? fileUrl : storedUrl
  const out = {
    enabled: flag(raw.enabled, 'enabled', d.enabled, problems),
    on: top('on', (value, fallback, list) => flag(value, 'on', fallback, list)),
    zoom,
    zoomFile,
    zoomPilot,
    zoomInstallUrl,
    limits: Object.freeze(Object.fromEntries(Object.entries(d.limits).map(([name, fallback]) => [name, layered('limits', name, fallback)]))),
    allowances: Object.freeze(Object.fromEntries(Object.entries(d.allowances).map(([name, fallback]) => [name, layered('allowances', name, fallback)]))),
    dailyBudgetMicros: top('dailyBudgetMicros', (value, fallback, list) => number(value, 'dailyBudgetMicros', fallback, list)),
    hold: top('hold', (value, fallback, list) => oneOf(value, 'hold', LIVE_HOLDS, fallback, list)),
    retentionDays: top('retentionDays', (value, fallback, list) => number(value, 'retentionDays', fallback, list)),
    window: windowOf(isObject(raw.window) ? raw.window : {}, problems),
  }
  return Object.freeze({ ...out, problems: Object.freeze(problems) })
}
