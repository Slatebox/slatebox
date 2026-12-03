// Server cost of a first visit's dynamic-import fetch, without and with the cache in front
// (web/app/server/launch/dynamic-import-cache.mjs). The stand-in does what Meteor's handler does per
// request: parse the tree, build the answer (JSON.stringify(tree, null, 2), as dynamic-import does,
// from a cached copy of the module sources) and gzip it on the way out, as webapp's compression does.
//
//   node scripts/load/dynamic-import-bench.mjs <request-body.json> <answer.json> [requests=300] [concurrency=20]
//
// The two files come from one real first visit: record-ddp.mjs shows the request; the answer is that
// request posted once with accept-encoding identity.
import http from 'node:http'
import { createGzip } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { createDynamicImportCache, DYNAMIC_IMPORT_PATH } from '../../web/app/server/launch/dynamic-import-cache.mjs'

const [bodyFile, answerFile, requestsArg = '300', concurrencyArg = '20'] = process.argv.slice(2)
if (!bodyFile || !answerFile) throw new Error('usage: dynamic-import-bench.mjs <request-body> <answer> [requests] [concurrency]')
const requestBody = readFileSync(bodyFile)
const sources = JSON.parse(readFileSync(answerFile, 'utf8')) // Meteor keeps the module sources in memory too
const requests = Number(requestsArg)
const concurrency = Number(concurrencyArg)

function meteorLike(req, res) {
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => {
    JSON.parse(Buffer.concat(chunks))
    const tree = JSON.stringify(sources, null, 2)
    const gzip = /gzip/.test(req.headers['accept-encoding'] || '')
    res.writeHead(200, { 'Content-Type': 'application/json', ...(gzip ? { 'Content-Encoding': 'gzip' } : {}) })
    if (!gzip) return res.end(tree)
    const z = createGzip()
    z.pipe(res)
    z.end(tree)
    return undefined
  })
}

async function start(withCache) {
  let server
  const fetchUpstream = ({ body, req, bypassHeader, bypassValue }) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: server.address().port, method: 'POST', path: req.url, headers: { 'content-length': body.length, 'accept-encoding': 'identity', [bypassHeader]: bypassValue } }, (res) => {
      const out = []
      res.on('data', (c) => out.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(out) }))
    })
    r.on('error', reject)
    r.end(body)
  })
  const cache = createDynamicImportCache({ fetchUpstream, archOf: () => 'web.browser' })
  server = http.createServer((req, res) => (withCache ? cache.handle(req, res, () => meteorLike(req, res)) : meteorLike(req, res)))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { port: server.address().port, close: () => new Promise((resolve) => server.close(resolve)), cache }
}

const agent = new http.Agent({ keepAlive: true, maxSockets: concurrency })
function post(port) {
  return new Promise((resolve, reject) => {
    const t = performance.now()
    const r = http.request({ host: '127.0.0.1', port, method: 'POST', path: DYNAMIC_IMPORT_PATH, agent, headers: { 'content-type': 'text/plain', 'accept-encoding': 'gzip', 'content-length': requestBody.length } }, (res) => {
      let n = 0
      res.on('data', (c) => { n += c.length })
      res.on('end', () => resolve({ ms: performance.now() - t, bytes: n }))
    })
    r.on('error', reject)
    r.end(requestBody)
  })
}

async function run(withCache) {
  const s = await start(withCache)
  await post(s.port) // warm: the first answer is always Meteor's
  const cpu0 = process.cpuUsage()
  const t0 = performance.now()
  const times = []
  let next = 0
  let bytes = 0
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < requests) { next += 1; const r = await post(s.port); times.push(r.ms); bytes = r.bytes }
  }))
  const seconds = (performance.now() - t0) / 1000
  const cpu = process.cpuUsage(cpu0)
  await s.close()
  times.sort((a, b) => a - b)
  return {
    mode: withCache ? 'with cache' : 'Meteor alone',
    perSecond: Math.round(requests / seconds),
    p50: Math.round(times[Math.floor(times.length / 2)]),
    p95: Math.round(times[Math.floor(times.length * 0.95)]),
    cpuMsPerRequest: +((cpu.user + cpu.system) / 1000 / requests).toFixed(1),
    gzipBytes: bytes,
  }
}

const before = await run(false)
const after = await run(true)
console.log(JSON.stringify({ requests, concurrency, answerBytes: JSON.stringify(sources, null, 2).length, before, after }, null, 2))
agent.destroy()
