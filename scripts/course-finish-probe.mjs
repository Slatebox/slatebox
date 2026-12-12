#!/usr/bin/env node
// The course finish-line probe (2026-12-13: 23 humans have taken a Slatebox course, none finished). It answers one
// question: can a learner get from the first stop of a quick run to its finale, and how long does that take?
//
//   On TEST (or a local app) it WALKS one quick run as a fresh probe guest, through the app's real methods over DDP,
//   as the player sends them: learn.enroll, then each stop opened with learn.courseStep (in the run's played order,
//   course-opening.mjs openingFirst), each lesson kept on screen past the read time with heartbeats, each board answered
//   right with learn.respond (the answers worked out here from the course's own compile, as the server compiles the
//   same script). It reports the time to the finale, stop by stop, and whether the run's finale was reached with the
//   progress carried (no badge: the badge needs the full course). It makes ONE guest account on that server and
//   nothing else.
//
//   On PROD it is READ-ONLY and never walks: GETs of the course page and the quick run's address (each must answer
//   200), and the run's plan from the course's own compile (stops as a learner counts them, lessons, the read-time
//   floor). No account, no enrollment, no answer, nothing written.
//
//   node scripts/course-finish-probe.mjs                                   (TEST, security-awareness, walks)
//   node scripts/course-finish-probe.mjs --course incident-response
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 node scripts/course-finish-probe.mjs
//   node scripts/course-finish-probe.mjs --origin https://app.slatebox.com  (PROD: read-only, no walk)
//   --json prints the result as JSON. Exit 1 when a check fails.
import { pathToFileURL } from 'node:url'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { QUICK_LIMITS, quickRunPath, quickTour } from '../web/app/imports/api/common/learn/course-quick.mjs'
import { openingFirst } from '../web/app/imports/api/common/learn/course-opening.mjs'
import { orderedPoint } from '../web/app/imports/api/common/learn/course-bar.mjs'
import { stopComponent } from '../web/app/imports/api/common/learn/course-play.mjs'
import { READ_DWELL_SECONDS } from '../web/app/imports/api/common/learn/course-model.mjs'
import { groupedCount } from '../web/app/imports/api/common/learn/course-finish.mjs'

export const PROBE_DEFAULTS = Object.freeze({ origin: 'https://test.slatebox.com', course: 'security-awareness', heartbeatMs: 7_000 })

/** Where a walk may make its one guest: TEST and a local app. Anything else (PROD) is read-only. */
export function canWalk(origin) {
  let host = ''
  try { host = new URL(String(origin)).hostname } catch { return false }
  return ['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host)
}

/** The course's own compile, its boards and answer keys, and its quick run as played. → null for an unknown course. */
export function coursePlan(slug) {
  const entry = LIBRARY_COURSES.find((e) => e.slug === slug)
  if (!entry) return null
  const compiled = compileCourse(entry.script, { path: entry.steps })
  const quick = quickTour(compiled.tour, entry.script)
  if (!quick) return { entry, compiled, played: null }
  const played = openingFirst(quick, { from: compiled.tour })
  const lessons = played.steps.filter((s) => isLesson(entry, s)).length
  return {
    entry, compiled, played,
    stops: groupedCount(played.steps), screens: played.steps.length, lessons,
    // the least time the server counts the run in: each lesson on screen for the read time
    floorSeconds: lessons * READ_DWELL_SECONDS,
  }
}

/** A stop the server times as a lesson read (an exhibit or chapter standing for a read step of the path). */
export function isLesson(entry, stop) {
  return Boolean(stop?.pathStepId && ['exhibit', 'chapter'].includes(stop.kind) && entry.steps.find((s) => s.stepId === stop.pathStepId)?.kind === 'read')
}

/** The right answer to a stop's board, as the player sends it (learn-course-finish-line.spec.mjs's). */
export function rightAnswer(stop, model, keys) {
  if (stop.kind === 'reflect') return { text: 'I will check the sender before I click.' }
  const rule = model.behaviour?.rules?.find((r) => r.kind === 'answer')
  if (model.kind === 'axis' && !rule) return { t: 'values', at: { me: 72 } }
  if (model.rank && !rule) return { t: 'order', order: model.cards.map((c) => c.id) }
  const q = rule?.questions?.[0]
  const key = q && keys?.[q.keyRef]
  if (q?.type === 'place') return { t: 'values', at: { ...key.at } }
  if (q?.type === 'estimate') return model.axis.range ? { t: 'ranges', at: { guess: [key.value - 1, key.value + 1] } } : { t: 'values', at: { guess: key.value } }
  if (q?.type === 'tree') return { t: 'parents', parent: { ...key.parent } }
  if (q?.type === 'slot') return { placements: Object.entries(key.slot).map(([laneId, cardId]) => ({ cardId, laneId, index: 0 })) }
  if (!rule) return { placements: [{ cardId: model.quiz.questions[0].cards[0], laneId: model.quiz.questions[0].lanes[0], index: 0 }] }
  const out = []
  for (const qq of model.quiz.questions) {
    const k = keys[rule.questions.find((x) => x.qid === qq.qid).keyRef]
    if (k.lane) out.push({ cardId: qq.cards[0], laneId: k.lane, index: 0 })
    else if (k.lanes && Array.isArray(k.lanes)) k.lanes.forEach((laneId) => out.push({ cardId: qq.cards[qq.lanes.indexOf(laneId)], laneId, index: 0 }))
    else if (k.order) k.order.forEach((cardId, j) => out.push({ cardId, laneId: qq.lanes[j], index: 0 }))
    else Object.entries(k.pairs).forEach(([cardId, laneId]) => out.push({ cardId, laneId, index: 0 }))
  }
  return { placements: out }
}

/**
 * Walk the quick run of `slug` on a server through `call(method, input)` (a DDP method call as the signed-in probe
 * guest). `sleep(ms)` waits (the server's clock must move: lessons count after READ_DWELL_SECONDS on screen);
 * `now()` reads the time; `limit` stops after that many screens (a learner who leaves mid-way: the tests' resume).
 * → { ok, slug, stops, screens, lessons, ms, perStop: [{ id, kind, ms }], progress, problems }
 */
export async function walkQuickRun({ call, slug = PROBE_DEFAULTS.course, sleep, now = Date.now, heartbeatMs = PROBE_DEFAULTS.heartbeatMs, limit = Infinity, log = () => {} }) {
  const plan = coursePlan(slug)
  if (!plan) return { ok: false, slug, problems: [`no built-in course called ${slug}`] }
  const problems = []
  const started = now()
  const state = await call('learn.enroll', { itemId: slug })
  const itemId = state?.item?.id
  const full = state?.slates?.tour
  const quick = full && quickTour(full, state.script)
  if (!itemId || !quick) return { ok: false, slug, problems: ['the server offers no quick run for this course'] }
  const played = openingFirst(quick, { from: full })
  const stepIds = new Set((state.script?.steps || []).map((s) => s.id))
  const boards = new Map(plan.compiled.slates.flatMap((s) => s.boards.map((b) => [b.id, b])))
  const keysOf = (id) => { for (const slate of Object.values(plan.compiled.keys)) if (slate[id]) return slate[id]; return null }
  const answered = new Set(Object.keys(state.components || {}))
  const perStop = []
  let progress = state.progress || null
  for (let i = 0; i < Math.min(played.steps.length, limit); i += 1) {
    const stop = played.steps[i]
    const at = now()
    log(`${i + 1}/${played.steps.length} ${stop.id}`)
    // the player never saves the quick run's finale as the place: reaching it is the finish
    if (stop.quickFinale) { perStop.push({ id: stop.id, kind: 'finale', ms: 0 }); break }
    const { stopId, stepId } = orderedPoint(played, full, i, stepIds)
    const open = await call('learn.courseStep', { itemId, stepId: stepId || stopId, stopId, event: 'open' })
    progress = open?.progress || progress
    if (isLesson(plan.entry, stop)) {
      // on screen past the read time, with the player's heartbeat: the server counts it on its own clock
      const until = at + (READ_DWELL_SECONDS + 2) * 1000
      while (now() < until) {
        await sleep(Math.min(heartbeatMs, Math.max(1, until - now())))
        const stay = await call('learn.courseStep', { itemId, stepId: stepId || stopId, stopId, event: 'stay' })
        progress = stay?.progress || progress
      }
    }
    const id = stopComponent(played, i)
    if (id && stop.kind !== 'finale' && !answered.has(id)) {
      const board = boards.get(id)
      if (!board) { problems.push(`${stop.id}: board ${id} is not in this checkout's compile (TEST runs another version?)`); continue }
      const out = await call('learn.respond', { itemId, componentId: id, stepId: stop.id, answer: rightAnswer(stop, board.model, keysOf(id)) })
      if (stop.gate?.need === 'passed' && out?.correct === false) problems.push(`${stop.id}: the right answer was graded wrong`)
      answered.add(id)
      progress = out?.progress || progress
    }
    perStop.push({ id: stop.id, kind: stop.kind, ms: now() - at })
  }
  const after = await call('learn.course', { itemId })
  progress = after?.progress || progress
  const reached = perStop.at(-1)?.kind === 'finale'
  if (!reached && limit === Infinity) problems.push('the walk never reached the quick run\'s finale')
  if (progress?.complete) problems.push('the quick run completed the course: the badge should need the full course')
  if (!(Number(progress?.percent) > 0)) problems.push('no progress carried into the full course')
  const stops = groupedCount(played.steps)
  if (stops > QUICK_LIMITS.under) problems.push(`${stops} stops: a quick run reaches its finale in ${QUICK_LIMITS.under} or fewer`)
  return {
    ok: problems.length === 0, slug, stops, screens: played.steps.length, lessons: plan.lessons, ms: now() - started,
    perStop, progress: progress && { percent: progress.percent, complete: Boolean(progress.complete), done: progress.done, required: progress.required }, problems,
  }
}

/**
 * The read-only checks (any server, PROD included): the course page and the quick run's address answer 200, and the
 * run's plan. `getStatus(url)` → HTTP status (a GET; 0 when unreachable). → { ok, checks: [{ id, ok, detail }], plan }
 */
export async function readOnlyChecks({ getStatus, origin, slug = PROBE_DEFAULTS.course }) {
  const base = String(origin).replace(/\/+$/, '')
  const checks = []
  const check = (id, ok, detail) => { checks.push({ id, ok: Boolean(ok), detail }) }
  const plan = coursePlan(slug)
  check('course', Boolean(plan?.played), plan ? (plan.played ? `${slug}: a quick run of ${plan.stops} stops (${plan.screens} screens), ${plan.lessons} lessons, at least ${plan.floorSeconds} s` : `${slug} has no quick run`) : `no built-in course called ${slug}`)
  if (plan?.played) check('quick-length', plan.stops <= QUICK_LIMITS.under, `${plan.stops} stops to the finale (at most ${QUICK_LIMITS.under})`)
  for (const [id, path] of [['course-page', `/library/${encodeURIComponent(slug)}`], ['quick-run', quickRunPath(slug)]]) {
    let status = 0
    try { status = await getStatus(base + path) } catch { status = 0 }
    check(id, status === 200, `GET ${path} → ${status || 'unreachable'}`)
  }
  return { ok: checks.every((c) => c.ok), checks, plan: plan?.played ? { stops: plan.stops, screens: plan.screens, lessons: plan.lessons, floorSeconds: plan.floorSeconds } : null }
}

/** The probe: read-only checks everywhere, then the walk where a walk is allowed (TEST, local). */
export async function probeFinishLine({ origin = PROBE_DEFAULTS.origin, slug = PROBE_DEFAULTS.course, getStatus, guestCall = null, sleep, now = Date.now, log = () => {} }) {
  const read = await readOnlyChecks({ getStatus, origin, slug })
  if (!canWalk(origin)) return { ok: read.ok, origin, slug, mode: 'read-only', read, walk: null }
  if (!guestCall) return { ok: false, origin, slug, mode: 'walk', read, walk: { ok: false, problems: ['no way to sign in a probe guest'] } }
  const call = await guestCall()
  const walk = await walkQuickRun({ call, slug, sleep, now, log })
  return { ok: read.ok && walk.ok, origin, slug, mode: 'walk', read, walk }
}

const seconds = (ms) => `${Math.round((Number(ms) || 0) / 100) / 10} s`

/** The result as lines for a terminal. */
export function reportLines(result) {
  const out = [`course finish-line probe: ${result.slug} on ${result.origin} (${result.mode})`]
  for (const c of result.read?.checks || []) out.push(`${c.ok ? 'ok  ' : 'FAIL'} ${c.id}: ${c.detail}`)
  const w = result.walk
  if (w) {
    if (w.perStop) for (const s of w.perStop) out.push(`     ${s.kind.padEnd(10)} ${s.id.padEnd(32)} ${seconds(s.ms)}`)
    if (Number.isFinite(w.ms)) out.push(`${w.ok ? 'ok  ' : 'FAIL'} time-to-finish: ${seconds(w.ms)} for ${w.stops} stops (${w.screens} screens, ${w.lessons} lessons); progress ${w.progress?.percent ?? '?'}%, badge ${w.progress?.complete ? 'EARNED (wrong)' : 'still needs the full course'}`)
    for (const p of w.problems || []) out.push(`FAIL ${p}`)
  } else {
    out.push('     walk: skipped (read-only here: walks run on TEST or a local app)')
  }
  out.push(result.ok ? 'PASS' : 'FAIL')
  return out
}

async function main(argv) {
  const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null }
  const origin = (arg('--origin') || process.env.SLATEBOX_ORIGIN || PROBE_DEFAULTS.origin).replace(/\/+$/, '')
  const slug = arg('--course') || PROBE_DEFAULTS.course
  const getStatus = async (url) => (await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'slatebox-finish-probe' } })).status
  const guestCall = async () => {
    const { connect } = await import('./ddp-client.mjs')
    const client = await connect(origin)
    const { token } = await client.call('users.createAnonymous', {})
    await client.call('login', { resume: token })
    let n = 0
    return (method, input) => client.call(method, input, { idempotencyKey: `finish-probe-${Date.now()}-${n += 1}` })
  }
  const result = await probeFinishLine({
    origin, slug, getStatus, guestCall, sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    log: argv.includes('--verbose') ? (line) => console.error(line) : () => {},
  })
  if (argv.includes('--json')) console.log(JSON.stringify(result, null, 2))
  else console.log(reportLines(result).join('\n'))
  const { closeAll } = await import('./ddp-client.mjs')
  closeAll()
  return result.ok ? 0 : 1
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => { console.error(error?.message || error); process.exit(1) })
}
