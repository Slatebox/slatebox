// Stop and resume a course slate (a course IS a slate), for guests and members alike. Pure, so the server
// (enrollments.mjs), the course bar (course-bar.mjs, useCourseBar.jsx), the Continue entries and node tests share one
// answer to:
//   where      the stop a learner is at (a tour stop id: a script step, or a compiler stop such as 'ch-era-1~frame'
//              or '~overview'), the beat of it they were on (camera journeys: a beat id such as 'walk'; none is its
//              rest) and, when they left while exploring, the camera: { slateKey, viewbox }
//   missing    a saved stop gone from the version played: the nearest earlier stop that is still there
//   merge      a guest who signs in to an account that already takes the course: the furthest place by deck index,
//              each component's latest answer (a graded right answer is never replaced by a wrong one), the
//              certificate if either earned it
//   continue   the line a "Continue where you left off" entry shows: the era and the stop
export const STOP_ID = /^[A-Za-z0-9~][A-Za-z0-9_~-]{0,95}$/
export const isStopId = (value) => typeof value === 'string' && STOP_ID.test(value)
const LIMIT = 1e7

/**
 * A camera a learner left at, cleaned: { slateKey, viewbox: { x, y, width, height } } in slate units, or null (no
 * camera: the stop's own framing). Anything else is refused (null): a camera never carries more than a box.
 */
export function cleanCam(cam) {
  if (!cam || typeof cam !== 'object' || Array.isArray(cam)) return null
  const vb = cam.viewbox
  if (!vb || typeof vb !== 'object') return null
  const box = {}
  for (const k of ['x', 'y', 'width', 'height']) {
    const n = Number(vb[k])
    if (typeof vb[k] !== 'number' || !Number.isFinite(n) || Math.abs(n) > LIMIT) return null
    box[k] = Math.round(n * 100) / 100
  }
  if (!(box.width > 0) || !(box.height > 0)) return null
  const slateKey = cam.slateKey == null ? null : String(cam.slateKey)
  if (slateKey !== null && !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(slateKey)) return null
  return { slateKey, viewbox: box }
}

/** A beat id a learner left on (course-journey.mjs: 'walk', 'inspect', 'context'...), cleaned; null for none. */
export const BEAT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/
export const cleanBeat = (beat) => (typeof beat === 'string' && BEAT_ID.test(beat) ? beat : null)

/** The order a version's stops play in: its course slate's tour, else (a course played as a script) its steps. */
export function stopOrder({ tour = null, script = null } = {}) {
  const steps = tour?.steps?.length ? tour.steps : (script?.steps || [])
  return steps.map((s) => s.id)
}

/** Where `at` falls in `order` (-1 when it is not there). */
export const stopIndex = (order, at) => (at ? order.indexOf(at) : -1)

/**
 * The stop to resume at in `order` when `at` may be gone (a newer version, a recompiled course): `at` itself; else the
 * nearest earlier stop of the order `at` was saved in (`from`) that `order` still has; else a compiler stop's own step
 * ('<step>~frame' falls back to '<step>'); else the script step it was saved with (`atStep`); else null (the start).
 */
export function nearestStop(order, at, { from = null, atStep = null } = {}) {
  if (!at && !atStep) return null
  if (at && order.includes(at)) return at
  if (at && Array.isArray(from)) {
    const i = from.indexOf(at)
    for (let j = i - 1; i >= 0 && j >= 0; j -= 1) if (order.includes(from[j])) return from[j]
  }
  const base = String(at || '').split('~')[0]
  if (base && order.includes(base)) return base
  if (atStep && order.includes(atStep)) return atStep
  return null
}

/**
 * The script step a stop stands for (what the server times and counts toward progress): the stop itself when it is a
 * script step, else the nearest script step before it in the tour, else null (the overview, before any step).
 */
export function stepOfStop(order, scriptIds, stopId) {
  const known = scriptIds instanceof Set ? scriptIds : new Set(scriptIds || [])
  if (known.has(stopId)) return stopId
  const i = order.indexOf(stopId)
  for (let j = i - 1; i >= 0 && j >= 0; j -= 1) if (known.has(order[j])) return order[j]
  return null
}

const time = (v) => (v ? new Date(v).getTime() : NaN)
const earliest = (a, b) => (!a ? (b ?? null) : !b ? a : time(a) <= time(b) ? a : b)
const latest = (a, b) => (!a ? (b ?? null) : !b ? a : time(a) >= time(b) ? a : b)

/**
 * Where a merged enrollment stands. `account` and `guest` are enrollments ({ version, at, atStep, cam, updatedAt });
 * `orderOf(version)` is that version's stop order. The newer version is kept (an enrollment only moves forward by
 * choice: latest: true); on it, the furthest stop by deck index wins (the other's stop is found in it, or its nearest
 * earlier one), and its camera and beat come with it (kept only on the very stop of the same version). A tie keeps the
 * most recent place. → { version, at, atStep, cam, beat }
 */
export function mergePlace(account, guest, orderOf) {
  const version = Math.max(account.version || 0, guest.version || 0)
  const order = orderOf(version) || []
  const placeIn = (e) => {
    const at = e.version === version ? (order.includes(e.at) ? e.at : nearestStop(order, e.at, { atStep: e.atStep })) : nearestStop(order, e.at, { from: orderOf(e.version) || null, atStep: e.atStep })
    const exact = at === e.at && e.version === version
    return { at, index: stopIndex(order, at), cam: exact ? (e.cam || null) : null, beat: exact ? cleanBeat(e.beat) : null, atStep: e.atStep ?? null, updatedAt: e.updatedAt }
  }
  const a = placeIn(account)
  const g = placeIn(guest)
  let win = a
  if (g.index > a.index) win = g
  else if (g.index === a.index && time(g.updatedAt) > time(a.updatedAt)) win = g
  return { version, at: win.at ?? null, atStep: win.at === null ? null : (win.atStep ?? null), cam: win.cam, ...(win.beat && { beat: win.beat }) }
}

/**
 * One enrollment of two (a guest's folded into the account's): the place (mergePlace), every stop seen, the time on
 * each step added up, the earliest start, the old copies both came from, and which enrollments are in it already (cameWith: a
 * hand-over that broke off is asked for again, and adds none twice). The clock stops (open: null).
 */
export function mergeEnrollment(account, guest, orderOf) {
  const place = mergePlace(account, guest, orderOf)
  const times = { ...(account.times || {}) }
  for (const [k, ms] of Object.entries(guest.times || {})) times[k] = (times[k] || 0) + (Number(ms) || 0)
  return {
    ...place,
    seen: [...new Set([...(account.seen || []), ...(guest.seen || [])])],
    times,
    open: null,
    startedAt: earliest(account.startedAt, guest.startedAt),
    migratedFrom: [...new Set([...(account.migratedFrom || []), ...(guest.migratedFrom || [])])],
    ...(guest._id && { cameWith: [...new Set([...(account.cameWith || []), guest._id])] }),
  }
}

/**
 * One answer of two to the same component (or question): the latest, except a graded right answer is never replaced
 * by a wrong one. The first answer and when it came are the earlier row's; the changes add up. `account` keeps its id
 * and owner (the caller sets them). → the row to keep
 */
export function pickAnswer(account, guest) {
  if (!account) return guest ? { ...guest } : null
  if (!guest) return { ...account }
  const rightWrong = (x, y) => x.correct === true && y.correct === false
  let win
  if (rightWrong(account, guest)) win = account
  else if (rightWrong(guest, account)) win = guest
  else win = time(guest.answeredAt) > time(account.answeredAt) ? guest : account
  const first = time(guest.firstAt) < time(account.firstAt) ? guest : account
  return {
    ...win,
    firstAt: earliest(account.firstAt, guest.firstAt), firstAnswer: first.firstAnswer ?? null, firstCorrect: first.firstCorrect ?? null,
    changes: (account.changes || 0) + (guest.changes || 0) + 1,
    answeredAt: win.answeredAt, msOnStep: win.msOnStep ?? account.msOnStep ?? guest.msOnStep ?? null,
  }
}

/** A certificate either enrollment earned is kept; the first completion stands. */
export function mergeAward(account = {}, guest = {}) {
  return { credentialId: account?.credentialId ?? guest?.credentialId ?? null, completedAt: earliest(account?.completedAt, guest?.completedAt) }
}

/** The later of two moments (an enrollment's last move). */
export const laterOf = latest

/**
 * The place a "Continue where you left off" entry names: the stop's era and the stop itself. `tour` (a course slate's
 * stops: { id, era, kind, title }) or `script` (steps), `eras` the script's eras. → { stopId, index, of, era: { id,
 * title, span } | null, stop: string, text: 'Deep learning takes off · AlexNet wins ImageNet', palette } | null
 */
export function continuePlace({ tour = null, script = null, eras = [], at = null } = {}) {
  const steps = tour?.steps?.length ? tour.steps : (script?.steps || [])
  if (!at || !steps.length) return null
  let index = steps.findIndex((s) => s.id === at)
  if (index < 0) {
    const near = nearestStop(steps.map((s) => s.id), at)
    index = near ? steps.findIndex((s) => s.id === near) : -1
  }
  if (index < 0) return null
  const stop = steps[index]
  const list = Array.isArray(eras) ? eras : []
  const e = list.find((x) => x.id === stop.era) || null
  const era = e && e.id !== 'opening' ? { id: e.id, title: e.title || '', span: e.span || '' } : null
  const said = ['frame', 'door', 'overview'].includes(stop.kind) ? '' : String(stop.title || '').trim()
  const words = said && said !== era?.title ? said : (stop.kind === 'overview' ? 'The overview' : era ? 'The era opens' : 'The start')
  // the era's colors (the opening's too), so an entry wears the course's look, not the app's
  const pal = e?.palette && typeof e.palette === 'object' ? { bg: e.palette.bg, bg2: e.palette.bg2, ink: e.palette.ink, accent: e.palette.accent, muted: e.palette.muted } : null
  return { stopId: stop.id, index, of: steps.length, era, stop: words, text: [era?.title, words].filter(Boolean).join(' · '), palette: pal }
}
