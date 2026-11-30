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
//   limits             sessionMinutes, idleMinutes, perPod, perPerson
//   allowances         Slatebox Cloud's paid plans: proMinutesPerMonth, businessMinutesPerSeatPerMonth,
//                      afterCallWeight (what an imported minute counts as)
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
  allowances: Object.freeze({ proMinutesPerMonth: 300, businessMinutesPerSeatPerMonth: 600, afterCallWeight: 0.25 }),
  dailyBudgetMicros: 25_000_000,
  hold: 'none',
  retentionDays: 30,
  window: Object.freeze({ minSeconds: 8, maxSeconds: 15, pauseMs: 1500 }),
})

export const LIVE_HOLDS = Object.freeze(['none', 'new-sessions', 'all'])

// [min, max] for each number: a value outside is the default, never clamped to something unexpected
const RANGES = Object.freeze({
  sessionMinutes: [5, 480], idleMinutes: [1, 60], perPod: [1, 500], perPerson: [1, 5],
  proMinutesPerMonth: [0, 100_000], businessMinutesPerSeatPerMonth: [0, 100_000], afterCallWeight: [0, 1],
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

// what an administrator may store over the settings file (Admin › Listening to calls)
export const STORED_KEYS = Object.freeze(['allowances', 'limits', 'dailyBudgetMicros', 'hold', 'retentionDays', 'on', 'zoom'])
export const ZOOM_FLAGS = Object.freeze(['rtms', 'panel', 'import'])

/**
 * settings: Meteor.settings; stored: the administrator's overrides (SystemSettings 'live', or null).
 * → { enabled, on, zoom, zoomFile, limits, allowances, dailyBudgetMicros, hold, retentionDays, window,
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
  const out = {
    enabled: flag(raw.enabled, 'enabled', d.enabled, problems),
    on: top('on', (value, fallback, list) => flag(value, 'on', fallback, list)),
    zoom,
    zoomFile,
    limits: Object.freeze(Object.fromEntries(Object.entries(d.limits).map(([name, fallback]) => [name, layered('limits', name, fallback)]))),
    allowances: Object.freeze(Object.fromEntries(Object.entries(d.allowances).map(([name, fallback]) => [name, layered('allowances', name, fallback)]))),
    dailyBudgetMicros: top('dailyBudgetMicros', (value, fallback, list) => number(value, 'dailyBudgetMicros', fallback, list)),
    hold: top('hold', (value, fallback, list) => oneOf(value, 'hold', LIVE_HOLDS, fallback, list)),
    retentionDays: top('retentionDays', (value, fallback, list) => number(value, 'retentionDays', fallback, list)),
    window: windowOf(isObject(raw.window) ? raw.window : {}, problems),
  }
  return Object.freeze({ ...out, problems: Object.freeze(problems) })
}
