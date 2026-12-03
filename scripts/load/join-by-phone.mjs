#!/usr/bin/env node
// Join by phone load test (wave 1, plan R5): one room, N phones (seats) that join, follow the presenter over
// Server-Sent Events, answer a poll, a rating and a pace check, react, ask questions and upvote them. It measures
// how long phones take to see each change (view lag) and recounts every answer the server accepted (lost answers).
// The gate before the switch goes on in Cloud: 1,000 seats, p95 view lag under 1.5 s, no lost answers.
//
// Safe by construction:
//   - refuses Slatebox production (app.slatebox.com, slatebox.com, *.slatebox.team) whatever the flags; other hosts
//     need --allow-host. test.slatebox.com and localhost are allowed.
//   - a hard stop (--max-minutes, 10 by default, 15 at most): the room is ended and every connection closed.
//   - stops early when the server struggles (too many 5xx or network errors), and on Ctrl-C, ending the room.
//   - joins are paced (--join-rate a second); retries honor Retry-After, three at most.
//   - it writes nothing to the slate unless --reveal (the server then draws the last result as notes).
//
// usage: node scripts/load/join-by-phone.mjs --base https://test.slatebox.com --token <host API token>
//          --share <shareId of a slate the token may edit> [--seats 1000] [--json] [--out report.json]
//        see scripts/load/README.md for every flag and the pass criteria.
// Node 22+ (fetch). Exit 0: passed. 1: ran, failed the gate. 2: could not run. 3: stopped early (safety).
// The host's token needs slates:read AND slates:write (TOKEN_SCOPES); the preflight checks both before a room opens.
// A host call the server refuses for the token (401, 403) means the run could not be checked: exit 2, never lost answers.
import { execFile } from 'node:child_process'
import { writeFileSync } from 'node:fs'

// ── Options ──────────────────────────────────────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2)
const opt = (name, def) => {
  const i = argv.indexOf('--' + name)
  return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : def
}
const flag = (name) => argv.includes('--' + name)
const num = (name, def) => {
  const value = Number(opt(name, def))
  if (!Number.isFinite(value)) fatal(`--${name} must be a number`)
  return value
}
function fatal(message) {
  console.error(`join-by-phone: ${message}`)
  process.exit(2)
}

if (flag('help')) {
  console.log('See scripts/load/README.md')
  process.exit(0)
}

const BASE = (opt('base', process.env.BASE || '') || '').replace(/\/+$/, '')
const BASES = (opt('bases', '') || BASE).split(',').map((b) => b.trim().replace(/\/+$/, '')).filter(Boolean)
const TOKEN = opt('token', process.env.SLATEBOX_API_TOKEN || '')
const SHARE = opt('share', process.env.SLATEBOX_LOAD_SHARE || '')
const SEATS = Math.floor(num('seats', 1000))
const TYPED = Math.floor(num('typed', 5))
const JOIN_RATE = num('join-rate', 100)
const JOIN_CONCURRENCY = Math.floor(num('join-concurrency', 50))
const BURST_S = num('burst-seconds', 10)
const CHANGE_SHARE = num('change-share', 0.2)
const REACT_SHARE = num('react-share', 0.5)
const ASKERS = Math.floor(num('askers', Math.min(100, Math.ceil(SEATS / 10))))
const SHOW = Math.floor(num('show', 10))
const GATE_MS = num('gate-ms', 1500)
const WAIT_MS = num('wait', 30) * 1000
const MAX_MINUTES = num('max-minutes', 10)
const MAX_ERRORS = Math.floor(num('max-errors', 200))
const SAMPLE_CMD = opt('sample-cmd', '')
const SAMPLE_EVERY = num('sample-every', 15) * 1000
const LABEL = opt('label', '')
const OUT = opt('out', '')
const JSON_OUT = flag('json')
const REVEAL = flag('reveal')
const END_EXISTING = flag('end-existing')
const ALLOW_HOSTS = (opt('allow-host', '') || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)

// The scopes the host's token needs: slates:write opens the room, runs each step and ends the room; slates:read
// lists the room's questions (the question recount). A token with one of them only cannot check the run.
const TOKEN_SCOPES = ['slates:read', 'slates:write']

// ── Safety checks before anything is sent ────────────────────────────────────────────────────────────────────

const ALLOWED = new Set(['test.slatebox.com', 'localhost', '127.0.0.1', '::1', '[::1]'])
/** Never production: Slatebox Cloud and the customer installs behind the slatebox.team tunnel. */
const isProduction = (host) =>
  ['app.slatebox.com', 'slatebox.com', 'www.slatebox.com'].includes(host) ||
  host.endsWith('.slatebox.team') ||
  host === 'slatebox.team' ||
  (host.endsWith('.slatebox.com') && host !== 'test.slatebox.com')

function checkTargets() {
  if (!BASES.length) fatal('--base is required (https://test.slatebox.com, or a local server)')
  if (!TOKEN) fatal(`--token (or SLATEBOX_API_TOKEN) is the host's API token (scopes ${TOKEN_SCOPES.join(' and ')})`)
  if (!SHARE) fatal('--share is the shareId of a slate the token may edit (use a slate made for load runs)')
  for (const base of [BASE || BASES[0], ...BASES]) {
    let url
    try {
      url = new URL(base)
    } catch {
      fatal(`not a URL: ${base}`)
    }
    const host = url.hostname.toLowerCase()
    if (isProduction(host)) fatal(`refusing ${host}: this load test never runs against production`)
    if (!ALLOWED.has(host) && !ALLOW_HOSTS.includes(host)) fatal(`${host} is not test.slatebox.com or localhost; pass --allow-host ${host} if it is a test server you run`)
  }
  if (!Number.isInteger(SEATS) || SEATS < 1 || SEATS > 2000) fatal('--seats is 1 to 2000 (a room seats 2,000 at most)')
  if (TYPED < 0 || TYPED > 8 || TYPED > SEATS) fatal('--typed is 0 to 8: typed codes are limited to 10 a minute per address, and every phone here shares one address')
  if (ASKERS < 0 || ASKERS > 190 || ASKERS > SEATS) fatal('--askers is 0 to 190 (the host\'s question list shows 200)')
  if (SHOW < 0 || SHOW > 12) fatal('--show is 0 to 12 (a phone sees the top 12 questions)')
  if (JOIN_RATE <= 0 || JOIN_RATE > 500) fatal('--join-rate is 1 to 500 a second')
  if (BURST_S < 0 || BURST_S > 60) fatal('--burst-seconds is 0 to 60')
  if (MAX_MINUTES <= 0 || MAX_MINUTES > 15) fatal('--max-minutes is up to 15')
}

/** Every open stream and request needs a file handle: 1,000 phones need about 2,100. */
function checkFileLimit() {
  return new Promise((resolve) => {
    execFile('/bin/sh', ['-c', 'ulimit -n'], (error, stdout) => {
      const limit = String(stdout).trim()
      const need = SEATS * 2 + 100
      if (!error && limit !== 'unlimited' && Number(limit) < need)
        fatal(`this shell allows ${limit} open files and ${SEATS} phones need about ${need}. Run \`ulimit -n ${Math.max(8192, need)}\` first.`)
      resolve()
    })
  })
}

// ── Plumbing ─────────────────────────────────────────────────────────────────────────────────────────────────

const started = Date.now()
const log = (...a) => (JSON_OUT ? console.error : console.log)(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)}s`, ...a)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const pick = (list) => list[Math.floor(Math.random() * list.length)]
const pct = (list, p) => {
  if (!list.length) return null
  const sorted = [...list].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]
}
const stats = (list) => ({ n: list.length, p50: pct(list, 50), p95: pct(list, 95), p99: pct(list, 99), max: list.length ? Math.max(...list) : null })

const errors = { status5xx: 0, network: 0, status429: 0, byCode: {} }
let stopping = null // a reason once the run stops early
const stop = (reason) => {
  if (!stopping) {
    stopping = reason
    log('STOPPING:', reason)
  }
}

async function call(base, path, { method = 'GET', body, seat, bearer, headers = {}, timeoutMs = 20_000 } = {}) {
  if (stopping && !bearer) return { status: 0, body: { error: 'stopping' } }
  let response
  try {
    response = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(seat && { authorization: `Seat ${seat}` }),
        ...(bearer && { authorization: `Bearer ${bearer}` }),
        ...headers,
        'user-agent': 'slatebox-load/1',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    errors.network += 1
    if (errors.network + errors.status5xx > MAX_ERRORS) stop(`more than ${MAX_ERRORS} server or network errors`)
    return { status: 0, body: { error: error.cause?.code || error.name || 'network' } }
  }
  const text = await response.text().catch(() => '')
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {}
  if (response.status >= 500) {
    errors.status5xx += 1
    if (errors.network + errors.status5xx > MAX_ERRORS) stop(`more than ${MAX_ERRORS} server or network errors`)
  }
  if (response.status === 429) errors.status429 += 1
  if (response.status >= 400) {
    const key = `${response.status} ${json?.error?.code || json?.error || json?.code || ''}`.trim()
    errors.byCode[key] = (errors.byCode[key] || 0) + 1
  }
  return { status: response.status, body: json, retryAfter: Number(response.headers.get('retry-after')) || 0 }
}

/** A call retried on 429, 5xx and network errors (three more tries), as the phone page does. */
async function retried(fn, ok = (r) => r.status >= 200 && r.status < 300) {
  let last
  for (let attempt = 0; attempt < 4; attempt += 1) {
    last = await fn()
    if (ok(last) || stopping) return last
    if (last.status !== 429 && last.status < 500 && last.status !== 0) return last
    await sleep(Math.max(last.retryAfter * 1000, 300 * (attempt + 1)) + Math.random() * 200)
  }
  return last
}

/** The run cannot be checked, through no fault of the server under test (a token it refuses): exit 2, not a failed gate. */
class CannotRun extends Error {}

/** Why the server refused the host's token for `doing`, or null when it did not. */
function tokenRefusal(r, doing) {
  if (r.status === 401) return `${doing}: the server did not accept the token (401). Use a live API token for an account that may edit the load slate.`
  if (r.status !== 403) return null
  const scope = r.body?.error?.details?.requiredScope
  if (r.body?.error?.code === 'insufficient_scope')
    return `${doing}: the token lacks the ${scope || 'needed'} scope (403 insufficient_scope). The host's token needs ${TOKEN_SCOPES.join(' and ')}; create one that has both.`
  return `${doing}: the server refused the token (403 ${r.body?.error?.code || ''}). Use a token for an account that may edit the load slate.`.replace(' )', ')')
}

/**
 * A host call (/api/v1) that must succeed. A refusal of the token throws CannotRun, so a host read the token may not
 * make is never counted as answers that went missing (an empty list read as "nothing arrived"); any other failure
 * throws, which stops the run early.
 */
async function hostOk(doing, path, body, method) {
  const r = await host(path, body, method)
  const refused = tokenRefusal(r, doing)
  if (refused) throw new CannotRun(refused)
  if (r.status < 200 || r.status >= 300) throw new Error(`${doing}: ${r.status} ${JSON.stringify(r.body)}`)
  return r
}

const host = (path, body, method = body === undefined ? 'GET' : 'POST') =>
  retried(() => call(BASE || BASES[0], '/api/v1' + path, { method, body, bearer: TOKEN, timeoutMs: 60_000 }))

/**
 * Ends a room. Ending is destructive, so on Cloud an API token's call is held for a yes (409 confirmation_required,
 * server/exec/gate.mjs directCall). Running this script is that yes, for the room it opened, or the room on the load
 * slate it was told to end (--end-existing): it sends the same call again once with the confirmation (Slatebox-Confirm),
 * as the self-host Cloud client does (server/selfhost-options/cloud-client.mjs). The hold is bound to the call, not to
 * a key, and a key would need an idempotency store the local test server does not have.
 */
async function hostEnd(id) {
  const send = (headers = {}) =>
    retried(() => call(BASE || BASES[0], `/api/v1/rooms/${id}/end`, { method: 'POST', body: {}, bearer: TOKEN, headers, timeoutMs: 30_000 }))
  const first = await send()
  const confirmationId = first.status === 409 && first.body?.error?.code === 'confirmation_required' ? first.body.error.details?.confirmationId : null
  if (!confirmationId) return first
  // The 409 was the hold, not a failure of the run.
  errors.byCode['409 confirmation_required'] -= 1
  if (!errors.byCode['409 confirmation_required']) delete errors.byCode['409 confirmation_required']
  return send({ 'slatebox-confirm': confirmationId })
}

async function pool(items, n, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length && !stopping) {
      const i = next++
      out[i] = await fn(items[i], i)
    }
  }))
  return out
}

// ── One phone's stream ───────────────────────────────────────────────────────────────────────────────────────

/**
 * Follows the room over SSE, reconnecting like the phone page (3 s, then longer). Keeps its recent views and answers
 * waitFor(test, since): the ms from since until a view passing test arrived (null: never, within --wait).
 */
function follow(seat, roomId) {
  const state = { views: [], latest: null, firstAt: null, error: null, drops: 0, renewals: 0, reactions: 0, gone: null, controller: null, done: false }
  const waiters = new Set()
  const settle = (waiter, value) => {
    clearTimeout(waiter.timer)
    waiters.delete(waiter)
    waiter.resolve(value)
  }
  state.waitFor = (test, since, timeoutMs = WAIT_MS) =>
    new Promise((resolve) => {
      const hit = state.views.find((v) => v.at >= since - 60_000 && test(v))
      if (hit) return resolve(Math.max(0, hit.at - since))
      if (state.done) return resolve(null)
      const waiter = { test, since, resolve }
      waiter.timer = setTimeout(() => settle(waiter, null), timeoutMs)
      waiters.add(waiter)
    })
  const seen = (entry) => {
    state.views.push(entry)
    // Bounded: the recent views are all a check looks back at.
    if (state.views.length > 200) state.views.splice(0, 100)
    state.latest = entry
    state.firstAt ??= entry.at
    for (const waiter of [...waiters]) if (waiter.test(entry)) settle(waiter, Math.max(0, entry.at - waiter.since))
  }
  ;(async () => {
    for (let attempt = 0; !state.done && !stopping; attempt += 1) {
      state.controller = new AbortController()
      try {
        const response = await fetch(`${seat.base}/j/api/rooms/${roomId}/feed`, {
          headers: { authorization: `Seat ${seat.token}`, 'user-agent': 'slatebox-load/1' },
          signal: state.controller.signal,
        })
        if (response.status !== 200) {
          state.error = `feed ${response.status}`
          await response.body?.cancel().catch(() => {})
          if (response.status === 401 || response.status === 404 || response.status === 410) break
        } else {
          attempt = 0
          const decoder = new TextDecoder()
          let buffer = ''
          for await (const chunk of response.body) {
            buffer += decoder.decode(chunk, { stream: true })
            let cut
            while ((cut = buffer.indexOf('\n\n')) >= 0) {
              const block = buffer.slice(0, cut)
              buffer = buffer.slice(cut + 2)
              const event = /^event: (.*)$/m.exec(block)?.[1]
              const data = /^data: (.*)$/m.exec(block)?.[1]
              if (!event || !data) continue
              if (event === 'view') {
                const view = JSON.parse(data)
                seen({
                  at: Date.now(),
                  rev: view.rev,
                  status: view.status,
                  activityId: view.activity?.id || null,
                  responders: view.activity?.responders || 0,
                  questions: (view.questions || []).map((q) => q.id),
                })
              } else if (event === 'token') {
                seat.token = JSON.parse(data).seatToken
                state.renewals += 1
              } else if (event === 'reactions') {
                state.reactions += Object.values(JSON.parse(data).counts || {}).reduce((a, b) => a + b, 0)
              } else if (event === 'gone') {
                state.gone = JSON.parse(data).reason || 'gone'
                state.done = true
              }
            }
          }
        }
      } catch (error) {
        if (error.name === 'AbortError') break
        state.error = error.cause?.code || error.message
      }
      if (state.done || stopping) break
      state.drops += 1
      await sleep(Math.min(3000 * (attempt + 1), 15_000))
    }
    state.done = true
    for (const waiter of [...waiters]) settle(waiter, null)
  })()
  state.close = () => {
    state.done = true
    state.controller?.abort()
  }
  return state
}

/** For every stream: the ms from since until it showed a view passing test (null: never). */
const seenBy = (list, since, test) => Promise.all(list.map((s) => s.waitFor(test, since)))

// ── The run ──────────────────────────────────────────────────────────────────────────────────────────────────

const report = {
  label: LABEL || null,
  base: BASE || BASES[0],
  bases: BASES,
  seats: SEATS,
  startedAt: new Date(started).toISOString(),
  room: null,
  couldNotRun: null, // why the run could not be checked (the server refused the host's token); exit 2
  join: null,
  streams: null,
  activities: [],
  questions: null,
  reactions: { sent: 0, accepted: 0, refused: 0, seenPerStream: null },
  reveal: null,
  errors,
  samples: [],
  gate: null,
  pass: false,
  stoppedEarly: null,
}
let roomId = null
let streams = []

async function sampler() {
  if (!SAMPLE_CMD) return () => {}
  const take = () =>
    execFile('/bin/sh', ['-c', SAMPLE_CMD], { timeout: 10_000 }, (error, stdout) => {
      report.samples.push({ at: Math.round((Date.now() - started) / 1000), out: error ? `error: ${error.message}` : String(stdout).trim().slice(0, 4000) })
    })
  take()
  const handle = setInterval(take, SAMPLE_EVERY)
  return () => {
    clearInterval(handle)
    take()
  }
}

async function preflight() {
  for (const base of BASES) {
    const probe = await call(base, '/j/api/join', { method: 'POST', body: {} })
    if (probe.status === 404 && probe.body?.error === 'ROOMS_OFF') fatal(`Join by phone is off on ${base} (SLATEBOX_ROOMS / settings.rooms.on). Turn it on there first.`)
    if (probe.status !== 400) fatal(`${base}/j/api/join answered ${probe.status} ${JSON.stringify(probe.body)}; expected 400 invalid_request (is this build the Join by phone train?)`)
  }
  await checkTokenScopes()
  // The probes' own 400s are not the run's.
  errors.byCode = {}
}

/**
 * The token holds every scope the run uses (TOKEN_SCOPES), checked before a room opens. Each scope is probed with a
 * host call of the run on a room that does not exist: the server checks the token's scope before it looks for the
 * room, so 403 insufficient_scope means the token lacks it, and 404 means it has it. Nothing is changed.
 */
async function checkTokenScopes() {
  const probeRoom = 'loadScopeProbe0000'
  const probes = [
    { scope: 'slates:read', doing: 'listing the room\'s questions (the question recount)', path: `/rooms/${probeRoom}/questions` },
    { scope: 'slates:write', doing: 'running the room\'s steps', path: `/rooms/${probeRoom}/activity/close`, body: {} },
  ]
  const lacking = []
  for (const probe of probes) {
    const r = await host(probe.path, probe.body)
    if (r.status === 401) fatal(tokenRefusal(r, 'checking the token'))
    // Any other answer (404 not_found for the made-up room) means the scope is there; the run's own calls judge the rest.
    if (r.status === 403 && r.body?.error?.code === 'insufficient_scope') lacking.push(`${r.body.error.details?.requiredScope || probe.scope} (${probe.doing})`)
  }
  if (lacking.length)
    fatal(`the host's token lacks ${lacking.join(' and ')}. It needs ${TOKEN_SCOPES.join(' and ')}: create a token that has both, for an account that may edit the load slate.`)
}

async function openRoom() {
  const body = { shareId: SHARE, settings: { use: 'presentation', maxSeats: Math.min(SEATS + 10, 2000) }, caption: 'Load test: please wait' }
  let opened = await host('/rooms', body)
  // Errors answer {error: {code, message, details}} (server/actions/errors.mjs).
  const openId = opened.status === 409 && opened.body?.error?.code === 'room_open' ? opened.body.error.details?.roomId : null
  if (openId) {
    if (!END_EXISTING) fatal(`the slate already has room ${openId} open. Pass --end-existing to end it (only on a slate made for load runs).`)
    log('ending the room already open on the slate', openId)
    const ended = await hostEnd(openId)
    if (ended.status !== 200 && ended.status !== 201) fatal(`ending room ${openId}: ${ended.status} ${JSON.stringify(ended.body)}`)
    opened = await host('/rooms', body)
  }
  const refused = tokenRefusal(opened, 'opening the room')
  if (refused) fatal(refused)
  if (opened.status !== 201 && opened.status !== 200) fatal(`opening the room: ${opened.status} ${JSON.stringify(opened.body)}`)
  roomId = opened.body.room.roomId
  const code = opened.body.code
  const k = new URL(opened.body.link).hash.replace(/^#k=/, '')
  report.room = { roomId, maxSeats: body.settings.maxSeats }
  log('room', roomId, 'open')
  return { code, k }
}

async function joinAll({ code, k }) {
  const t0 = Date.now()
  const latency = []
  const failures = {}
  const interval = 1000 / JOIN_RATE
  let nextSlot = Date.now()
  const seats = await pool(Array.from({ length: SEATS }, (_, i) => i), JOIN_CONCURRENCY, async (i) => {
    // Paced: one join every 1/join-rate seconds, however many are in flight.
    const slot = nextSlot
    nextSlot = Math.max(nextSlot + interval, Date.now())
    if (slot > Date.now()) await sleep(slot - Date.now())
    const base = BASES[i % BASES.length]
    const typed = i < TYPED
    // A typed code is what a person types: the code alone. Everyone else scanned the QR (the code and #k).
    const body = typed ? { code: code.toLowerCase().replace('-', ' ') } : { code, k }
    const sent = Date.now()
    const joined = await retried(() => call(base, '/j/api/join', { method: 'POST', body }), (r) => r.status === 201)
    if (joined.status !== 201) {
      const key = `${joined.status} ${joined.body?.error?.code || joined.body?.error || ''}`.trim()
      failures[key] = (failures[key] || 0) + 1
      return { i, base, typed, error: key }
    }
    latency.push(Date.now() - sent)
    const seat = { i, base, typed, token: joined.body.seatToken, seatAt: Date.now() }
    // The phone opens the room's stream as soon as it has a seat.
    seat.stream = follow(seat, joined.body.roomId)
    return seat
  })
  const joined = seats.filter((s) => s?.token)
  report.join = {
    joined: joined.length,
    typed: joined.filter((s) => s.typed).length,
    typedAsked: TYPED,
    failures,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    latency: stats(latency),
  }
  log('joined', joined.length, 'of', SEATS, `(${report.join.typed} by typed code) in`, report.join.seconds, 's', Object.keys(failures).length ? failures : '')
  return joined
}

async function waitForStreams(joined) {
  const deadline = Date.now() + WAIT_MS
  while (!stopping && Date.now() < deadline && joined.some((s) => !s.stream.latest && !s.stream.done)) await sleep(50)
  const firstView = joined.filter((s) => s.stream.firstAt).map((s) => s.stream.firstAt - s.seatAt)
  report.streams = { following: joined.filter((s) => s.stream.latest).length, firstView: stats(firstView) }
  log('streams following', report.streams.following, 'of', joined.length)
}

const ACTIVITIES = [
  {
    kind: 'poll',
    publicPart: { question: 'Load test: which option?', options: ['Alpha', 'Bravo', 'Charlie', 'Delta'] },
    answer: () => {
      const c = Math.floor(Math.random() * 4)
      return { response: { choices: [c] }, rows: [c] }
    },
  },
  {
    kind: 'rating',
    publicPart: { question: 'Load test: how was it?', low: 'Not good', high: 'Great' },
    answer: () => {
      const v = 1 + Math.floor(Math.random() * 5)
      return { response: { value: v }, rows: [v - 1] }
    },
  },
  {
    kind: 'pulse',
    publicPart: { question: 'Load test: how is the pace?' },
    answer: () => {
      const i = Math.floor(Math.random() * 3)
      return { response: { value: ['slow', 'right', 'fast'][i] }, rows: [i] }
    },
  },
]
const REACTION_KEYS = ['like', 'love', 'laugh', 'clap', 'wow', 'think']

async function runActivity(joined, def, stepIndex) {
  const activityId = `load${stepIndex}${Date.now().toString(36)}`
  const caption = `Load test step ${stepIndex + 1}`
  const live = joined.filter((s) => !s.stream.done)
  // The presenter moves on: a new step with a question. Follow lag = the host's call sent -> each phone shows it.
  const openedAt = Date.now()
  await hostOk(`opening the ${def.kind}`, `/rooms/${roomId}/activity`, { kind: def.kind, activityId, stepIndex, caption, publicPart: def.publicPart })
  const followLag = await seenBy(live.map((s) => s.stream), openedAt, (v) => v.activityId === activityId)
  const result = { kind: def.kind, activityId, followLag: stats(followLag.filter((v) => v !== null)), followMissed: followLag.filter((v) => v === null).length }

  // Answers: every seat answers once, spread over the burst window; some change their mind; some react.
  const final = new Map() // seat index -> rows of its last accepted answer
  const ambiguous = new Set()
  const postLatency = []
  const lagWaits = []
  let firstAcked = 0
  let failed = 0
  let changes = 0
  const burstStart = Date.now()
  await Promise.all(live.map(async (seat) => {
    await sleep(Math.random() * BURST_S * 1000)
    if (stopping) return
    const reacting = Math.random() < REACT_SHARE
    if (reacting) react(seat)
    const send = async (answer) => {
      const sent = Date.now()
      const res = await retried(() => call(seat.base, `/j/api/rooms/${roomId}/respond`, { method: 'POST', seat: seat.token, body: { activityId, response: answer.response } }))
      if (res.status === 200) {
        postLatency.push(Date.now() - sent)
        final.set(seat.i, answer.rows)
        ambiguous.delete(seat.i)
        return true
      }
      // A network error may or may not have reached the server: that seat's count cannot be checked.
      if (res.status === 0 || res.status >= 500) ambiguous.add(seat.i)
      return false
    }
    const first = def.answer()
    if (!(await send(first))) {
      failed += 1
      return
    }
    firstAcked += 1
    const target = firstAcked
    lagWaits.push(seat.stream.waitFor((v) => v.activityId === activityId && v.responders >= target, Date.now()))
    if (Math.random() < CHANGE_SHARE) {
      await sleep(1000 + Math.random() * 2000)
      if (await send(def.answer())) changes += 1
    }
  }))
  result.answered = firstAcked
  result.changes = changes
  result.failedPosts = failed
  result.ambiguous = ambiguous.size
  result.burstSeconds = Math.round((Date.now() - burstStart) / 100) / 10
  result.postLatency = stats(postLatency)

  // View lag (per first answer): its POST answered -> its own phone shows at least that many responders.
  const viewLag = await Promise.all(lagWaits)
  result.viewLagAll = viewLag.filter((v) => v !== null)
  result.viewLag = stats(result.viewLagAll)
  result.neverSeen = viewLag.filter((v) => v === null).length

  // The recount: closing counts every seat's answer again, and that count is the result.
  const closed = await hostOk(`closing the ${def.kind} (its recount)`, `/rooms/${roomId}/activity/close`, {})
  const counted = closed.body.results.rows.map((r) => r.count)
  const expected = counted.map(() => 0)
  for (const rows of final.values()) for (const r of rows) expected[r] += 1
  result.recount = { responders: closed.body.results.responders, rows: counted, expectedRows: expected }
  result.mismatch = counted.map((c, i) => ({ row: closed.body.results.rows[i].label, accepted: expected[i], counted: c })).filter((r) => r.accepted !== r.counted)
  // lost: accepted answers the recount does not have (ambiguous seats may add, never remove).
  result.lost = Math.max(0, final.size - closed.body.results.responders)
  result.extra = Math.max(0, closed.body.results.responders - final.size - ambiguous.size)
  log(def.kind, `answered ${firstAcked}/${live.length}`, `changes ${changes}`, `lost ${result.lost}`, `view lag p95 ${result.viewLag.p95} ms`, `follow p95 ${result.followLag.p95} ms`)
  return result
}

function react(seat) {
  report.reactions.sent += 1
  call(seat.base, `/j/api/rooms/${roomId}/react`, { method: 'POST', seat: seat.token, body: { reaction: pick(REACTION_KEYS) } }).then((r) => {
    if (r.status === 202) report.reactions.accepted += 1
    else report.reactions.refused += 1
  })
}

async function runQuestions(joined) {
  const live = joined.filter((s) => !s.stream.done)
  const askers = live.slice(0, ASKERS)
  const asked = new Map() // question id -> seat index
  let askAmbiguous = 0
  await Promise.all(askers.map(async (seat, n) => {
    await sleep(Math.random() * BURST_S * 1000)
    const res = await retried(() => call(seat.base, `/j/api/rooms/${roomId}/ask`, { method: 'POST', seat: seat.token, body: { text: `Load test question number ${n + 1}, can you say more about that?` } }))
    if (res.status === 201) asked.set(res.body.id, seat.i)
    else if (res.status === 0 || res.status >= 500) askAmbiguous += 1
  }))
  // A moderated room (the default): every question waits for the host.
  // The host's list is the recount: a list the server would not give is an unchecked run, never 100 lost questions.
  const listed = await hostOk('listing the room\'s questions (the question recount)', `/rooms/${roomId}/questions`)
  if (!Array.isArray(listed.body?.questions)) throw new Error(`listing the room's questions: no list in ${JSON.stringify(listed.body)}`)
  const pending = listed.body.questions.filter((q) => asked.has(q.id))
  const result = { asked: askers.length, accepted: asked.size, ambiguous: askAmbiguous, listed: pending.length, lostAsks: asked.size - pending.length }

  // The host shows the first few; follow lag = the last show sent -> each phone has them all.
  const toShow = pending.slice(0, SHOW).map((q) => q.id)
  let showAt = Date.now()
  for (const id of toShow) {
    showAt = Date.now()
    await hostOk('showing a question', `/rooms/${roomId}/questions/${id}`, { status: 'shown' })
  }
  if (toShow.length) {
    const shownLag = await seenBy(live.map((s) => s.stream), showAt, (v) => toShow.every((id) => v.questions.includes(id)))
    result.showLag = stats(shownLag.filter((v) => v !== null))
    result.showMissed = shownLag.filter((v) => v === null).length

    // Every phone upvotes one shown question, spread over the burst window.
    const accepted = new Map(toShow.map((id) => [id, 0]))
    let upAmbiguous = 0
    let upFailed = 0
    await Promise.all(live.map(async (seat) => {
      await sleep(Math.random() * BURST_S * 1000)
      const id = pick(toShow)
      const res = await retried(() => call(seat.base, `/j/api/rooms/${roomId}/questions/${id}/upvote`, { method: 'POST', seat: seat.token, body: { up: true } }))
      if (res.status === 200 && res.body?.changed) accepted.set(id, accepted.get(id) + 1)
      else if (res.status === 0 || res.status >= 500) upAmbiguous += 1
      else upFailed += 1
    }))
    const after = await hostOk('listing the room\'s questions (the upvote recount)', `/rooms/${roomId}/questions`)
    if (!Array.isArray(after.body?.questions)) throw new Error(`listing the room's questions: no list in ${JSON.stringify(after.body)}`)
    const votes = new Map(after.body.questions.map((q) => [q.id, q.upvotes]))
    const upMismatch = toShow.map((id) => ({ id, accepted: accepted.get(id), counted: votes.get(id) ?? null })).filter((r) => r.accepted !== r.counted)
    result.upvotes = { accepted: [...accepted.values()].reduce((a, b) => a + b, 0), failed: upFailed, ambiguous: upAmbiguous, mismatch: upMismatch }
  }
  log('questions', `asked ${result.accepted}/${result.asked}`, `listed ${result.listed}`, result.upvotes ? `upvotes ${result.upvotes.accepted}, mismatched ${result.upvotes.mismatch.length}` : '')
  return result
}

async function endRoom() {
  if (!roomId) return
  const ended = await hostEnd(roomId)
  log('room ended', ended.status)
  report.room.ended = ended.status
  if (ended.status !== 200 && ended.status !== 201) {
    report.room.endError = ended.body?.error || ended.body
    log(`THE ROOM IS STILL OPEN (${roomId}): ending it answered ${ended.status}. End it in the app, or run again with --end-existing.`)
  }
}

function gate() {
  const allLag = report.activities.flatMap((a) => a.viewLagAll || [])
  const followP95 = Math.max(...report.activities.map((a) => a.followLag.p95 ?? Infinity), report.questions?.showLag?.p95 ?? 0)
  const lost = report.activities.reduce((n, a) => n + a.lost + a.mismatch.length, 0) + (report.questions?.lostAsks || 0) + (report.questions?.upvotes?.mismatch.length || 0)
  const checks = {
    everyoneJoined: report.join?.joined === SEATS,
    everyoneFollowing: report.streams?.following === SEATS,
    everyoneAnswered: report.activities.length === ACTIVITIES.length && report.activities.every((a) => a.answered === SEATS),
    noLostAnswers: lost === 0,
    nothingUncheckable: report.activities.every((a) => a.ambiguous === 0 && a.extra === 0),
    everyPhoneSawEveryChange: report.activities.every((a) => a.neverSeen === 0 && a.followMissed === 0) && !report.questions?.showMissed,
    viewLagP95: allLag.length > 0 && pct(allLag, 95) < GATE_MS,
    followLagP95: Number.isFinite(followP95) && followP95 < GATE_MS,
    no5xx: errors.status5xx === 0,
  }
  report.gate = { gateMs: GATE_MS, viewLag: stats(allLag), followLagP95: Number.isFinite(followP95) ? followP95 : null, lost, checks }
  for (const a of report.activities) delete a.viewLagAll
  return Object.values(checks).every(Boolean)
}

function finish(code) {
  report.stoppedEarly ||= stopping
  report.finishedAt = new Date().toISOString()
  report.seconds = Math.round((Date.now() - started) / 1000)
  if (streams.length) {
    report.reactions.seenPerStream = stats(streams.map((s) => s.reactions))
    report.streamsAtEnd = {
      drops: streams.reduce((n, s) => n + s.drops, 0),
      renewals: streams.reduce((n, s) => n + s.renewals, 0),
      toldRoomEnded: streams.filter((s) => s.gone === 'room_ended').length,
      errors: streams.filter((s) => s.error).length,
    }
  }
  for (const s of streams) s.close()
  const text = JSON.stringify(report, null, JSON_OUT ? 0 : 2)
  if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
  console.log(text)
  if (!JSON_OUT) log(report.couldNotRun ? `COULD NOT RUN: ${report.couldNotRun}` : report.pass ? 'PASS' : stopping ? `STOPPED EARLY: ${stopping}` : 'FAIL', report.gate ? JSON.stringify(report.gate.checks) : '')
  else if (report.couldNotRun) console.error(`join-by-phone: could not run: ${report.couldNotRun}`)
  // Open sockets would keep the process alive.
  setTimeout(() => process.exit(code), 200).unref()
  process.exitCode = code
}

async function main() {
  checkTargets()
  await checkFileLimit()
  await preflight()
  // Stop at --max-minutes; a minute later, end the room and leave even if a call is still hanging.
  const hardStop = setTimeout(() => stop(`--max-minutes ${MAX_MINUTES} reached`), MAX_MINUTES * 60_000)
  const lastStop = setTimeout(() => cleanup(3), MAX_MINUTES * 60_000 + 60_000)
  hardStop.unref()
  lastStop.unref()
  let stopSampling = () => {}
  let cleaned = false
  const cleanup = async (code) => {
    if (cleaned) return
    cleaned = true
    clearTimeout(hardStop)
    clearTimeout(lastStop)
    await endRoom().catch(() => {})
    await sleep(1500)
    stopSampling()
    finish(code)
  }
  process.on('SIGINT', () => {
    stop('interrupted')
    cleanup(3)
  })
  process.on('SIGTERM', () => {
    stop('terminated')
    cleanup(3)
  })
  stopSampling = await sampler()
  try {
    const join = await openRoom()
    const joined = await joinAll(join)
    streams = joined.map((s) => s.stream)
    await waitForStreams(joined)
    for (let i = 0; i < ACTIVITIES.length && !stopping; i += 1) report.activities.push(await runActivity(joined, ACTIVITIES[i], i))
    if (!stopping && (ASKERS > 0 || SHOW > 0)) report.questions = await runQuestions(joined)
    if (!stopping && REVEAL) {
      const at = Date.now()
      const revealed = await host(`/rooms/${roomId}/reveal`, {})
      report.reveal = { status: revealed.status, ms: Date.now() - at, notes: revealed.body?.noteIds?.length ?? null, error: revealed.status >= 300 ? revealed.body : undefined }
      log('reveal', revealed.status, `${report.reveal.ms} ms`)
    }
  } catch (error) {
    // The server refused the host's token mid-run: nothing was checked, so no gate is judged (exit 2).
    if (error instanceof CannotRun) {
      report.couldNotRun = error.message
      report.pass = null
      return cleanup(2)
    }
    stop(error.message)
  }
  if (stopping) {
    report.stoppedEarly = stopping
    gate()
    return cleanup(3)
  }
  report.pass = gate()
  return cleanup(report.pass ? 0 : 1)
}

main().catch((error) => {
  console.error(error.stack || error.message)
  process.exit(2)
})
