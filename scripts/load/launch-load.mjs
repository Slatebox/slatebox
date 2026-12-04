// Launch-traffic load harness (Show HN / Product Hunt): first visits to /, /new and a public slate,
// as a fresh browser makes them (record-ddp.mjs shows the shape), against TEST only.
//
//   node scripts/load/launch-load.mjs --base https://test.slatebox.com --slate <shareId> \
//     --vus 200 --ramp 30 --hold 60 [--dynamic 0.25] [--watch https://app.slatebox.com/livez]
//
// Each virtual visitor loops: page HTML, the hashed CSS/JS (a 1 KiB range read: enough to see the
// CDN's cache status without pulling megabytes through the tunnel), fonts.css, locale, a share of the
// enterprise dynamic-import fetch (--dynamic), then a DDP connection with the subscriptions and the
// read-only methods the page makes, held a few seconds, then closed. Nothing is written: no guest is
// made, and methods that record a view or a visitor are left out.
// Safety: refuses any base but test.slatebox.com or localhost; stops early when the watched URL (prod
// health) slows past --abort-ms twice in a row, or errors pass 20%.
import { readFileSync } from 'node:fs'
import WebSocket from 'ws'

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]?.startsWith('--') || all[i + 1] === undefined ? 'true' : all[i + 1]]] : acc), []))
const base = (args.base || 'https://test.slatebox.com').replace(/\/$/, '')
if (!/^https:\/\/test\.slatebox\.com$|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) throw new Error(`refusing ${base}: TEST or localhost only`)
const vus = Math.min(Number(args.vus || 50), 400)
const rampS = Number(args.ramp || 20)
const holdS = Number(args.hold || 40)
const slate = args.slate || ''
const dynamicShare = Number(args.dynamic ?? 0.25)
const dynamicBody = args['dynamic-body'] ? readFileSync(args['dynamic-body'], 'utf8') : null
const watch = args.watch || 'https://app.slatebox.com/'
const abortMs = Number(args['abort-ms'] || 3000)
const thinkMs = [Number(args['think-min'] || 3000), Number(args['think-max'] || 8000)]
const mix = (args.mix || 'home:0.4,new:0.3,public:0.3').split(',').map((p) => p.split(':')).map(([k, v]) => [k, Number(v)])

const samples = new Map()
const errors = new Map()
const cache = new Map()
const note = (name, ms) => { if (!samples.has(name)) samples.set(name, []); samples.get(name).push(ms) }
const fail = (name, why) => { const k = `${name}: ${String(why).slice(0, 80)}`; errors.set(k, (errors.get(k) || 0) + 1) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const now = () => performance.now()
let stopping = false
let stopReason = ''
let visits = 0
let assetPaths = null

// A browser carries the ingress's sticky cookie from the page to its assets; a request without it gets a
// Set-Cookie back, which the CDN never caches. Each visitor keeps its own (jar), as a browser would.
// headersOnly: time to the headers, then the body is dropped (the 2 MB bundle is the CDN's to serve;
// its cache status is what is measured, not roscoe's downlink).
async function timed(name, url, init = {}, { keepBody = false, jar = null, headersOnly = false } = {}) {
  const t = now()
  try {
    const res = await fetch(url, { redirect: 'manual', ...init, headers: { 'accept-encoding': 'gzip, br', 'user-agent': 'slatebox-launch-load/1 (test only)', ...(jar?.cookie ? { cookie: jar.cookie } : {}), ...(init.headers || {}) } })
    const set = res.headers.get('set-cookie')
    if (jar && set) jar.cookie = set.split(';')[0]
    const body = headersOnly ? (await res.body?.cancel(), '') : keepBody ? await res.text() : (await res.arrayBuffer(), '')
    note(name, now() - t)
    const cf = res.headers.get('cf-cache-status')
    if (cf) cache.set(`${name} ${cf}`, (cache.get(`${name} ${cf}`) || 0) + 1)
    if (res.status >= 400) fail(name, res.status)
    return { res, body }
  } catch (error) { fail(name, error.cause?.code || error.message); return null }
}

function ddp(subs, methods, holdMs, jar) {
  return new Promise((resolve) => {
    const t = now()
    const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/websocket`, { headers: { 'user-agent': 'slatebox-launch-load/1 (test only)', ...(jar?.cookie ? { cookie: jar.cookie } : {}) } })
    const pending = new Map()
    let id = 0
    let done = false
    const finish = (why) => { if (done) return; done = true; if (why) fail('ddp', why); try { ws.close() } catch {} ; resolve() }
    const timer = setTimeout(() => finish(pending.size ? `timeout (${[...pending.values()][0].name})` : null), holdMs + 15000)
    ws.on('open', () => ws.send(JSON.stringify({ msg: 'connect', version: '1', support: ['1', 'pre2', 'pre1'] })))
    ws.on('error', (e) => { clearTimeout(timer); finish(e.code || e.message) })
    ws.on('close', () => { clearTimeout(timer); finish(pending.size ? 'closed early' : null) })
    ws.on('message', (raw) => {
      const m = JSON.parse(raw)
      if (m.msg === 'ping') return ws.send(JSON.stringify({ msg: 'pong', id: m.id }))
      if (m.msg === 'connected') {
        note('ddp connect', now() - t)
        for (const s of subs) { const k = String(++id); pending.set(k, { name: `sub ${s.name}`, t: now() }); ws.send(JSON.stringify({ msg: 'sub', id: k, name: s.name, params: s.params })) }
        for (const c of methods) { const k = String(++id); pending.set(k, { name: `method ${c.method}`, t: now() }); ws.send(JSON.stringify({ msg: 'method', id: k, method: c.method, params: c.params })) }
        if (!pending.size) setTimeout(() => finish(), holdMs)
        return
      }
      const settle = (k, bad) => {
        const p = pending.get(k); if (!p) return
        pending.delete(k); note(p.name, now() - p.t); if (bad) fail(p.name, bad)
        if (!pending.size) { note('ddp all ready', now() - t); setTimeout(() => finish(), holdMs) }
      }
      if (m.msg === 'ready') for (const k of m.subs) settle(k)
      else if (m.msg === 'nosub') settle(m.id, m.error?.error || 'nosub')
      else if (m.msg === 'result') settle(m.id, m.error ? (m.error.error || 'error') : null)
    })
  })
}

const homeSubs = [{ name: 'meteor.loginServiceConfiguration', params: [] }, { name: 'meteor_autoupdate_clientVersions', params: [] }]
const homeMethods = (path) => [{ method: 'universe.i18n.setServerLocaleForConnection', params: ['en-US'] }, { method: 'videoHelpGuides.get', params: [{ path }] }]
let slateId = null
function publicPlan() {
  const subs = [...homeSubs, ...['slates.presentationState', 'votes.forSlate', 'ideas.forSlate', 'agentPresence.forSlate', 'agentSuggestions.forSlate'].map((name) => ({ name, params: [slate] })), { name: 'slateOperationRuns', params: [slate, { revision: 0 }] }, { name: 'me', params: [] }, { name: 'slateAccess', params: [{}] }, { name: 'messages', params: [{ types: ['system'] }] }]
  // shareableSlate is left out: for a visitor who is not signed in it never becomes ready (it returns null).
  if (slateId) subs.push({ name: 'comments', params: [{ slateId }] })
  // read-only: slates.open reads the slate; madeWith.status and the help guides read settings.
  return { subs, methods: [...homeMethods('/canvas'), { method: 'madeWith.status', params: [] }, { method: 'slates.open', params: [{ shareId: slate }] }] }
}

async function visit(kind, jar) {
  const path = kind === 'home' ? '/' : kind === 'new' ? '/new' : `/canvas/${slate}`
  const page = await timed(`GET ${kind} html`, base + path, {}, { keepBody: true, jar })
  if (!page) return
  if (!assetPaths) {
    const js = page.body.match(/\/[0-9a-f]{40}\.js\?meteor_js_resource=true/)?.[0]
    const css = page.body.match(/\/[0-9a-f]{40}\.css\?meteor_css_resource=true/)?.[0]
    assetPaths = { js, css }
  }
  const o = { jar }
  await Promise.all([
    assetPaths.js && timed('GET bundle js (headers)', base + assetPaths.js, {}, { ...o, headersOnly: true }),
    assetPaths.css && timed('GET bundle css', base + assetPaths.css, {}, o),
    timed('GET fonts.css', `${base}/fonts/fonts.css`, {}, o),
  ])
  await Promise.all([timed('GET locale', `${base}/universe/locale/en-US?ts=1`, {}, o), timed('GET sockjs info', `${base}/sockjs/info?t=${Date.now()}`, {}, o)])
  if (dynamicBody && Math.random() < dynamicShare) await timed('POST dynamic-import (enterprise)', `${base}/__meteor__/dynamic-import/fetch`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: dynamicBody }, o)
  const plan = kind === 'public' ? publicPlan() : { subs: homeSubs, methods: homeMethods(path) }
  await ddp(plan.subs, plan.methods, 2000 + Math.random() * 4000, jar)
  visits += 1
}

function pick() { let r = Math.random() * mix.reduce((n, [, w]) => n + w, 0); for (const [k, w] of mix) { if ((r -= w) <= 0) return k } return mix[0][0] }

async function vu(n) {
  await sleep((rampS * 1000 * n) / vus)
  const jar = { cookie: null }
  while (!stopping) {
    let kind = pick()
    if (kind === 'public' && !slate) kind = 'home'
    await visit(kind, jar)
    await sleep(thinkMs[0] + Math.random() * (thinkMs[1] - thinkMs[0]))
  }
}

async function watchdog() {
  let slow = 0
  while (!stopping) {
    const t = now()
    try { const r = await fetch(watch, { headers: { 'user-agent': 'slatebox-launch-load/1 watchdog' } }); await r.arrayBuffer(); const ms = now() - t; note('WATCH prod', ms); slow = ms > abortMs ? slow + 1 : 0 } catch { slow += 1 }
    if (slow >= 2) { stopping = true; stopReason = `watched ${watch} slow twice (> ${abortMs} ms)` }
    const total = [...samples.values()].reduce((n, xs) => n + xs.length, 0)
    const errs = [...errors.values()].reduce((n, x) => n + x, 0)
    if (total > 200 && errs / total > 0.2) { stopping = true; stopReason = `errors ${errs}/${total}` }
    await sleep(2000)
  }
}

const q = (xs, p) => xs[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))]
async function main() {
  if (slate) {
    const probe = await new Promise((resolve) => {
      const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/websocket`)
      ws.on('open', () => ws.send(JSON.stringify({ msg: 'connect', version: '1', support: ['1'] })))
      ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.msg === 'connected') ws.send(JSON.stringify({ msg: 'method', id: '1', method: 'slates.open', params: [{ shareId: slate }] })); if (m.msg === 'result') { ws.close(); resolve(m.result) } })
      ws.on('error', () => resolve(null))
    })
    const row = Array.isArray(probe) ? probe[0] : probe
    slateId = row?.slateBase?._id || row?._id || null
  }
  const started = Date.now()
  console.error(`launch-load: ${vus} visitors over ${rampS}s, hold ${holdS}s, ${base}, slate ${slate || '-'} (${slateId || 'id unknown'})`)
  const w = watchdog()
  setTimeout(() => { stopping = true }, (rampS + holdS) * 1000)
  await Promise.all(Array.from({ length: vus }, (_, n) => vu(n)))
  await w
  const seconds = (Date.now() - started) / 1000
  const rows = [...samples.entries()].map(([name, xs]) => { xs.sort((a, b) => a - b); return { name, n: xs.length, p50: Math.round(q(xs, 50)), p95: Math.round(q(xs, 95)), p99: Math.round(q(xs, 99)), max: Math.round(xs.at(-1)) } }).sort((a, b) => b.p95 - a.p95)
  const report = { base, vus, seconds: Math.round(seconds), visits, visitsPerSecond: +(visits / seconds).toFixed(2), stopReason: stopReason || null, rows, errors: Object.fromEntries(errors), cache: Object.fromEntries(cache) }
  console.log(JSON.stringify(report, null, 2))
}
main()
