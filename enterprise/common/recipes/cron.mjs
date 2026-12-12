// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Five-field cron (minute hour day-of-month month day-of-week) and its next time after a moment,
// in a time zone, with Intl alone (no dependency). Browser-safe: the recipe form shows the next run
// with the same code the scheduler uses.
//   *  a,b  a-b  */n  a-b/n  names (jan..dec, sun..sat), 7 is Sunday too.
// As in classic cron, when both day-of-month and day-of-week are restricted a day matches either.

const FIELDS = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12, names: ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] },
  { name: 'weekday', min: 0, max: 7, names: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] },
]

export class CronError extends Error {
  constructor(message) {
    super(message)
    this.name = 'CronError'
    this.status = 400
    this.code = 'bad_cron'
  }
}

function valueOf(raw, field) {
  const text = String(raw).toLowerCase()
  if (field.names) {
    const at = field.names.indexOf(text)
    if (at >= 0) return at + (field.name === 'month' ? 1 : 0)
  }
  if (!/^\d{1,2}$/.test(text)) throw new CronError(`The ${field.name} field has "${raw}", which is not a number.`)
  const value = Number(text)
  if (value < field.min || value > field.max) throw new CronError(`The ${field.name} field goes from ${field.min} to ${field.max}.`)
  return value
}

function parseField(text, field) {
  const values = new Set()
  for (const part of text.split(',')) {
    if (!part) throw new CronError(`The ${field.name} field has an empty item.`)
    const [range, stepText] = part.split('/')
    const step = stepText === undefined ? 1 : Number(stepText)
    if (!Number.isInteger(step) || step < 1 || step > field.max) throw new CronError(`The ${field.name} field has a step that is not a whole number.`)
    let from
    let to
    if (range === '*') {
      from = field.min
      to = field.name === 'weekday' ? 6 : field.max
    } else if (range.includes('-')) {
      const [a, b] = range.split('-')
      from = valueOf(a, field)
      to = valueOf(b, field)
      if (to < from) throw new CronError(`The ${field.name} field has a range that runs backward.`)
    } else {
      from = valueOf(range, field)
      to = stepText === undefined ? from : field.max
    }
    for (let v = from; v <= to; v += step) values.add(field.name === 'weekday' && v === 7 ? 0 : v)
  }
  return values
}

/** A parsed expression: { minute, hour, day, month, weekday: Set<number>, dayAny, weekdayAny, source }. */
export function parseCron(expression) {
  if (typeof expression !== 'string') throw new CronError('A schedule is five fields: minute hour day month weekday.')
  const parts = expression.trim().split(/\s+/)
  if (parts.length !== 5) throw new CronError('A schedule is five fields: minute hour day month weekday.')
  const out = { source: parts.join(' ') }
  FIELDS.forEach((field, k) => {
    out[field.name] = parseField(parts[k], field)
  })
  out.dayAny = parts[2] === '*'
  out.weekdayAny = parts[4] === '*'
  return out
}

export const isValidCron = (expression) => {
  try {
    parseCron(expression)
    return true
  } catch {
    return false
  }
}

const formatters = new Map()
function formatterFor(tz) {
  if (!formatters.has(tz)) {
    formatters.set(tz, new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short',
    }))
  }
  return formatters.get(tz)
}
const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

/**
 * The wall-clock parts of an instant in a time zone. UTC is read from the Date itself: every recipe's manifest checks
 * its schedules in UTC when it is defined (manifest.mjs, shortestGapMinutes over a week), in the browser too, and
 * through Intl that was about 1,000 formatToParts calls, a 50 ms task on a phone as the enterprise chunk loaded
 * (public pages TBT 4, 2026-12-13). The same parts as Intl gives for 'UTC' (scripts/recipe-cron.test.mjs).
 */
export function localParts(ms, tz = 'UTC') {
  if (tz === 'UTC') {
    const d = new Date(ms)
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), weekday: d.getUTCDay() }
  }
  const parts = {}
  for (const { type, value } of formatterFor(tz).formatToParts(new Date(ms))) parts[type] = value
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour) % 24, minute: Number(parts.minute), weekday: WEEKDAYS[parts.weekday] }
}

export function isValidTimeZone(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false
  try {
    formatterFor(tz)
    return true
  } catch {
    return false
  }
}

const MINUTE = 60_000

function dayMatches(cron, p) {
  const byDay = cron.day.has(p.day)
  const byWeekday = cron.weekday.has(p.weekday)
  if (cron.dayAny && cron.weekdayAny) return true
  if (cron.dayAny) return byWeekday
  if (cron.weekdayAny) return byDay
  return byDay || byWeekday
}

const wallKey = (p) => `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`

// DST, as cron has always done it: a time the clocks skip (02:30 on the spring-forward night) runs once,
// at the first minute after the skip; a time that comes twice (01:30 on the fall-back night) runs once,
// the first time. A schedule that names every hour (every 15 minutes) keeps running by the clock.
function secondTime(cron, t, p, tz) {
  if (cron.hour.size >= 24) return false
  const key = wallKey(p)
  return [30, 60, 120].some((back) => wallKey(localParts(t - back * MINUTE, tz)) === key)
}
function skippedHere(cron, t, p, tz) {
  const q = localParts(t - MINUTE, tz)
  const now = p.hour * 60 + p.minute
  const before = q.day === p.day ? q.hour * 60 + q.minute : -1
  if (before === now - 1 || before >= now) return false
  for (let w = before + 1; w < now; w += 1) if (cron.hour.has(Math.floor(w / 60)) && cron.minute.has(w % 60)) return true
  return false
}

/**
 * The first minute strictly after `from` that the expression names, in `tz`, as a Date; null when
 * none falls within about 4 years (a "31 feb" that never comes). DST-safe (secondTime, skippedHere).
 */
export function nextAfter(expression, tz = 'UTC', from = Date.now()) {
  const cron = typeof expression === 'string' ? parseCron(expression) : expression
  if (!isValidTimeZone(tz)) throw new CronError('That time zone is not known.')
  let t = Math.floor((from instanceof Date ? from.getTime() : Number(from)) / MINUTE) * MINUTE + MINUTE
  const limit = t + 4 * 366 * 24 * 60 * MINUTE
  for (let guard = 0; t < limit && guard < 200000; guard += 1) {
    const p = localParts(t, tz)
    if (cron.month.has(p.month) && dayMatches(cron, p) && skippedHere(cron, t, p, tz)) return new Date(t)
    if (!cron.month.has(p.month) || !dayMatches(cron, p)) {
      // to the next local midnight (re-read after: a DST day is 23 or 25 hours)
      t += ((23 - p.hour) * 60 + (60 - p.minute)) * MINUTE
      continue
    }
    if (!cron.hour.has(p.hour)) {
      t += (60 - p.minute) * MINUTE
      continue
    }
    if (!cron.minute.has(p.minute)) {
      // straight to the next minute it names in this hour, else to the top of the next hour, when the clock reads
      // exactly that there (no change of the clocks between, so no minute skipped could be one the walk stops at);
      // else one minute, as before (Chatham's clocks change at :45). 2026-12-11: walking minute by minute cost a phone
      // 0.6 s at each page's start, checking the recipes' schedules.
      let m = p.minute + 1
      while (m < 60 && !cron.minute.has(m)) m += 1
      const to = t + (m - p.minute) * MINUTE
      const q = localParts(to, tz)
      const landed = m < 60
        ? q.day === p.day && q.hour === p.hour && q.minute === m
        : q.minute === 0 && q.hour === (p.hour + 1) % 24
      t = landed ? to : t + MINUTE
      continue
    }
    if (secondTime(cron, t, p, tz)) {
      t += MINUTE
      continue
    }
    return new Date(t)
  }
  return null
}

/** The shortest gap between two runs, in minutes, over the next week: the 15-minute floor's check. */
export function shortestGapMinutes(expression, tz = 'UTC', from = Date.now()) {
  const cron = parseCron(expression)
  let at = nextAfter(cron, tz, from)
  let best = Infinity
  for (let k = 0; at && k < 200; k += 1) {
    const next = nextAfter(cron, tz, at)
    if (!next) break
    best = Math.min(best, (next - at) / MINUTE)
    if (next - from > 7 * 24 * 60 * MINUTE) break
    at = next
  }
  return best
}

/**
 * The shortest gap, in minutes, between runs of several schedules together ([{ cron, tz }]): a week
 * of their times, merged. Two schedules at the same minute run once (the queue folds them).
 */
export function shortestGapAcross(schedules, from = Date.now()) {
  const times = new Set()
  for (const { cron: expression, tz = 'UTC' } of schedules || []) {
    const cron = parseCron(expression)
    let at = nextAfter(cron, tz, from)
    for (let k = 0; at && k < 700 && at - from <= 7 * 24 * 60 * MINUTE; k += 1) {
      times.add(Number(at))
      at = nextAfter(cron, tz, at)
    }
  }
  const sorted = [...times].sort((a, b) => a - b)
  let best = Infinity
  for (let k = 1; k < sorted.length; k += 1) best = Math.min(best, (sorted[k] - sorted[k - 1]) / MINUTE)
  return best
}
