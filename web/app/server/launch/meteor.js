// Launch-traffic guards (docs/launch-day-runbook.md): the first visit's repeated work kept in memory,
// public files cached by the CDN, and a busy page for new visitors when a server falls behind.
// Raw handlers run before Meteor's compression and its own handlers; this file is imported after
// ./dynamic-import-arch, so a dynamic-import request's build is already pinned when it is keyed.
import http from 'node:http'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { Meteor } from 'meteor/meteor'
import { WebApp } from 'meteor/webapp'
import { createDynamicImportCache } from './dynamic-import-cache.mjs'
import { staticCacheHandler } from './static-cache.mjs'
import { longPathHandler } from './long-path.mjs'
import { busyHandler, createBusyGate } from './busy.mjs'
import { ARCH_HEADER } from '../../imports/api/common/client-arch.mjs'

const envNumber = (name, fallback) => {
  const value = Number.parseInt(process.env[name] ?? '', 10)
  return Number.isFinite(value) ? value : fallback
}

// First: a path longer than any of ours is answered before anything reads it.
WebApp.rawHandlers.use(longPathHandler)

// The busy page: the slowest 1% of event-loop waits over each 2 s window; lagMs 0 turns it off.
const lagMs = envNumber('SLATEBOX_BUSY_LAG_MS', 1000)
const gate = createBusyGate({ lagMs })
if (lagMs > 0) {
  const delay = monitorEventLoopDelay({ resolution: 20 })
  delay.enable()
  let turnedAway = 0
  let wasBusy = false
  // per-pod: samples this server's own event loop
  Meteor.setInterval(() => {
    const p99 = delay.percentile(99) / 1e6
    delay.reset()
    const busy = gate.sample(p99)
    if (busy !== wasBusy) {
      console.warn(`[busy] ${busy ? 'on' : 'off'}: event loop p99 ${Math.round(p99)} ms (limit ${lagMs} ms)${busy ? '' : `, ${turnedAway} page loads shown the busy page`}`) // eslint-disable-line no-console
      if (!busy) turnedAway = 0
      wasBusy = busy
    }
  }, 2000)
  WebApp.rawHandlers.use(busyHandler(gate, { retrySeconds: 10, onTurnedAway: () => { turnedAway += 1 } }))
}

WebApp.rawHandlers.use(staticCacheHandler)

// The dynamic-import answers: on in production (one build per process); SLATEBOX_DYNAMIC_IMPORT_CACHE=0 turns it
// off, =1 turns it on in development too (where a server edit rebuilds the client: restart to see new code).
const port = envNumber('PORT', 0)
const cacheSetting = process.env.SLATEBOX_DYNAMIC_IMPORT_CACHE
if (port && cacheSetting !== '0' && (Meteor.isProduction || cacheSetting === '1')) {
  const host = process.env.BIND_IP && process.env.BIND_IP !== '0.0.0.0' && process.env.BIND_IP !== '::' ? process.env.BIND_IP : '127.0.0.1'
  const fetchUpstream = ({ body, arch, req, bypassHeader, bypassValue }) => new Promise((resolve, reject) => {
    const upstream = http.request({
      host,
      port,
      method: 'POST',
      path: req.url,
      headers: {
        'content-type': req.headers['content-type'] || 'text/plain',
        'content-length': body.length,
        'user-agent': req.headers['user-agent'] || '',
        'accept-encoding': 'identity',
        [ARCH_HEADER]: arch,
        [bypassHeader]: bypassValue,
      },
      timeout: 30000,
    }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
      res.on('error', reject)
    })
    upstream.on('timeout', () => upstream.destroy(new Error('timeout')))
    upstream.on('error', reject)
    upstream.end(body)
  })
  const cache = createDynamicImportCache({ fetchUpstream, archOf: (req) => WebApp.categorizeRequest(req).arch })
  WebApp.rawHandlers.use((req, res, next) => { cache.handle(req, res, next) })
}
