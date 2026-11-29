// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Live's settings (settings.live, web/app/settings.example.json), read once into one frozen
// shape with every default filled in and every number held to a sane range, so a typo never turns a
// limit off. No secrets live here: providers and keys are AI control's (Listening to calls).
//   enabled            false turns Live off on this server (nothing is registered)
//   zoom.rtms          Zoom's live meeting audio (off until Zoom turns RTMS on for the Slatebox app)
//   zoom.panel         the in-meeting side panel (off until Zoom approves the app's Meetings surface)
//   zoom.import        a past meeting's transcript into a slate (the Zoom scopes held today)
//   limits             sessionMinutes, idleMinutes, perPod, perPerson
//   allowances         Slatebox Cloud's paid plans: proMinutesPerMonth, businessMinutesPerSeatPerMonth,
//                      afterCallWeight (what an imported minute counts as)
//   dailyBudgetMicros  Slatebox Cloud: what all listening and building may cost in a day (µ$)
//   retentionDays      how long transcripts are kept (0: none)
// Pure.

export const LIVE_DEFAULTS = Object.freeze({
  enabled: true,
  zoom: Object.freeze({ rtms: false, panel: false, import: true }),
  limits: Object.freeze({ sessionMinutes: 180, idleMinutes: 10, perPod: 20, perPerson: 1 }),
  allowances: Object.freeze({ proMinutesPerMonth: 600, businessMinutesPerSeatPerMonth: 1200, afterCallWeight: 0.25 }),
  dailyBudgetMicros: 25_000_000,
  retentionDays: 30,
})

// [min, max] for each number: a value outside is the default, never clamped to something unexpected
const RANGES = Object.freeze({
  sessionMinutes: [5, 480], idleMinutes: [1, 60], perPod: [1, 500], perPerson: [1, 5],
  proMinutesPerMonth: [0, 100_000], businessMinutesPerSeatPerMonth: [0, 100_000], afterCallWeight: [0, 1],
  dailyBudgetMicros: [0, 10_000_000_000], retentionDays: [0, 365],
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

function flag(value, name, fallback, problems) {
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'boolean') {
    problems.push(`settings live: ${name} is true or false; the default ${fallback} is used`)
    return fallback
  }
  return value
}

/**
 * settings: Meteor.settings. → { enabled, zoom, limits, allowances, dailyBudgetMicros, retentionDays,
 * problems: [sentence] } (problems: what was not taken, said once at start)
 */
export function liveConfig(settings = {}) {
  const raw = isObject(settings?.live) ? settings.live : {}
  const problems = []
  const zoomIn = isObject(raw.zoom) ? raw.zoom : {}
  const limitsIn = isObject(raw.limits) ? raw.limits : {}
  const allowancesIn = isObject(raw.allowances) ? raw.allowances : {}
  const d = LIVE_DEFAULTS
  const out = {
    enabled: flag(raw.enabled, 'enabled', d.enabled, problems),
    zoom: Object.freeze({
      rtms: flag(zoomIn.rtms, 'zoom.rtms', d.zoom.rtms, problems),
      panel: flag(zoomIn.panel, 'zoom.panel', d.zoom.panel, problems),
      import: flag(zoomIn.import, 'zoom.import', d.zoom.import, problems),
    }),
    limits: Object.freeze(Object.fromEntries(Object.entries(d.limits).map(([name, fallback]) => [name, number(limitsIn[name], name, fallback, problems)]))),
    allowances: Object.freeze(Object.fromEntries(Object.entries(d.allowances).map(([name, fallback]) => [name, number(allowancesIn[name], name, fallback, problems)]))),
    dailyBudgetMicros: number(raw.dailyBudgetMicros, 'dailyBudgetMicros', d.dailyBudgetMicros, problems),
    retentionDays: number(raw.retentionDays, 'retentionDays', d.retentionDays, problems),
  }
  return Object.freeze({ ...out, problems: Object.freeze(problems) })
}
