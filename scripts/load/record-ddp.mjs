// Records what a fresh browser does on a first visit: requests (with cache status) and the DDP
// frames the client sends, so launch-load.mjs can replay the same subscriptions without a browser.
// Usage: node scripts/load/record-ddp.mjs https://test.slatebox.com/canvas/<shareId> [out.json]
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'

const url = process.argv[2]
const out = process.argv[3]
if (!url) throw new Error('usage: record-ddp.mjs <url> [out.json]')
const browser = await chromium.launch()
const context = await browser.newContext()
const page = await context.newPage()
const sent = []
const requests = []
page.on('websocket', (ws) => ws.on('framesent', (f) => { if (typeof f.payload === 'string') sent.push(f.payload) }))
page.on('response', async (r) => {
  const h = r.headers()
  let bytes = null
  try { bytes = Number(h['content-length']) || (await r.body()).length } catch { bytes = null }
  requests.push({ url: r.url(), status: r.status(), cf: h['cf-cache-status'] || null, cache: h['cache-control'] || null, bytes })
})
const started = Date.now()
await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 })
const loadedMs = Date.now() - started
await page.waitForTimeout(3000)
await browser.close()
const frames = sent.flatMap((s) => { try { const a = JSON.parse(s); return (Array.isArray(a) ? a : [a]).map((x) => (typeof x === 'string' ? JSON.parse(x) : x)) } catch { return [] } })
const result = { url, loadedMs, subs: frames.filter((f) => f.msg === 'sub').map((f) => ({ name: f.name, params: f.params })), methods: frames.filter((f) => f.msg === 'method').map((f) => ({ method: f.method, params: f.params })), requests }
if (out) writeFileSync(out, JSON.stringify(result, null, 2))
console.log(JSON.stringify({ url, loadedMs, subs: result.subs.map((s) => s.name), methods: result.methods.map((m) => m.method), requests: requests.length, bytes: requests.reduce((n, r) => n + (r.bytes || 0), 0) }))
