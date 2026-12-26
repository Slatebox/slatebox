// Cuts a photo's subject out of its background, in this browser, off the page's own thread. Everything it loads comes
// from this server (/cutout/files/), and the photo goes nowhere: it arrives as pixels and leaves as pixels.
// Started only when someone presses Cut out (imports/ui/components/design/cutout/engine.mjs says what to send).
//
// In:  { type: 'load', id, files, base, use }   use: 'gpu' | 'cpu', the one whose size was shown (engine.mjs look())
//      { type: 'cut', id, bitmap }              an ImageBitmap, handed over
// Out: { type: 'progress', id, done, total }    bytes
//      { type: 'ready', id, use }
//      { type: 'cut', id, width, height, alpha, colors, kept, parts, ms }
//      { type: 'error', id, code, message }     code: offline | file | card | memory | failed
import { unpack } from './pack.mjs'
import { cleanEdges, findParts, keepClear, nearColors, share, toAlpha, toInput } from './pixels.mjs'

const KEEP = 'cutout-files' // engine.mjs says why it is not 'slatebox-…'
let engine = null // { ort, session, use, size }

const fail = (code, message) => Object.assign(new Error(message), { code })

async function digest(bytes) {
  // (only on https and localhost; a server on a plain http address has none, and the size is still checked)
  if (!self.crypto?.subtle) return null
  return [...new Uint8Array(await self.crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** One of our files: from this device when it is kept here, else from the server; checked, then kept. */
async function file(row, base, tell) {
  const url = `${base}${row.name}?v=${row.sha256.slice(0, 12)}`
  let kept = null
  try { kept = await self.caches?.open(KEEP) } catch { /* a private window may refuse */ }
  const had = await kept?.match(url).catch(() => null)
  if (had) {
    const bytes = new Uint8Array(await had.arrayBuffer())
    if (bytes.length === row.bytes) { tell(row.bytes); return bytes }
    await kept.delete(url).catch(() => {})
  }
  let answer
  try { answer = await fetch(url) } catch { throw fail('offline', 'The cut-out files could not be fetched.') }
  if (!answer.ok || !answer.body) throw fail('file', `${row.name}: ${answer.status}`)
  const bytes = new Uint8Array(row.bytes)
  const reader = answer.body.getReader()
  let at = 0
  for (;;) {
    let step
    try { step = await reader.read() } catch { throw fail('offline', 'The connection was lost.') }
    if (step.done) break
    if (at + step.value.length > row.bytes) throw fail('file', `${row.name} is larger than it should be`)
    bytes.set(step.value, at)
    at += step.value.length
    tell(step.value.length)
  }
  if (at !== row.bytes) throw fail('file', `${row.name} is not whole`)
  const sum = await digest(bytes)
  if (sum && sum !== row.sha256) throw fail('file', `${row.name} is not the file it should be`)
  await kept?.put(url, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {})
  return bytes
}

/** Files of an earlier version go: nothing asks for them again, and they are large. */
async function tidy(files, base) {
  const now = new Set(files.files.map((row) => new URL(`${base}${row.name}?v=${row.sha256.slice(0, 12)}`, self.location.origin).href))
  const kept = await self.caches.open(KEEP)
  for (const { url } of await kept.keys()) if (new URL(url).searchParams.has('v') && !now.has(url)) await kept.delete(url)
}

async function load({ id, files, base, use }) {
  const gpu = use === 'gpu'
  const set = files.sets[gpu ? 'gpu' : 'cpu']
  if (engine?.use === (gpu ? 'gpu' : 'cpu')) return engine
  const rows = [set.model, set.wasm].map((name) => files.files.find((f) => f.name === name))
  const total = rows.reduce((sum, r) => sum + r.bytes, 0)
  let done = 0
  let told = 0
  const tell = (n) => {
    done += n
    if (done === total || done - told > total / 200) { told = done; self.postMessage({ type: 'progress', id, done, total }) }
  }
  const [model, wasm] = await Promise.all(rows.map((r) => file(r, base, tell)))
  await tidy(files, base).catch(() => {})
  const address = (name) => new URL(`${base}${name}?v=${files.files.find((f) => f.name === name).sha256.slice(0, 12)}`, self.location.origin).href
  const ort = await import(address(set.runtime))
  ort.env.logLevel = 'error'
  ort.env.wasm.wasmBinary = wasm
  ort.env.wasm.wasmPaths = { mjs: address(set.glue) }
  // More than one thread needs a page set apart from every other site, which this one is not.
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, self.navigator.hardwareConcurrency || 1) : 1
  let parts = unpack(model)
  let session
  try {
    session = await ort.InferenceSession.create(parts.graph, {
      executionProviders: [gpu ? 'webgpu' : 'wasm'],
      externalData: [{ path: 'weights', data: parts.weights }],
      graphOptimizationLevel: 'all',
    })
  } finally {
    parts = null
  }
  engine = { ort, session, use: gpu ? 'gpu' : 'cpu', size: set.size }
  return engine
}

function pixelsOf(bitmap, w, h) {
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h).data
}

async function cut({ id, bitmap }) {
  const began = performance.now()
  const { width, height } = bitmap
  const n = engine.size
  const view = pixelsOf(bitmap, n, n)
  const input = new engine.ort.Tensor('float32', toInput(view, n), [1, 3, n, n])
  const answer = await engine.session.run({ photo: input })
  const map = Float32Array.from(await answer.alpha.getData())
  answer.alpha.dispose?.()
  if (map.some((v) => Number.isNaN(v))) throw fail('failed', 'The answer was not a number.')
  const thought = performance.now()
  const colors = new Uint8ClampedArray(pixelsOf(bitmap, width, height))
  bitmap.close()
  const alpha = keepClear(toAlpha(map, n, width, height), colors)
  cleanEdges(colors, alpha, width, height, nearColors(view, map, n), n)
  const found = findParts(map, n)
  self.postMessage({
    type: 'cut', id, width, height, use: engine.use, alpha, colors, kept: share(map), parts: found,
    ms: { model: Math.round(thought - began), rest: Math.round(performance.now() - thought) },
  }, [alpha.buffer, colors.buffer, found.labels.buffer])
}

const codeOf = (error) => (error?.code && typeof error.code === 'string' ? error.code
  : /alloc|memory|out of|RangeError/i.test(`${error?.name} ${error?.message}`) ? 'memory' : 'failed')

let using = null
let line = Promise.resolve()
self.onmessage = ({ data }) => {
  // one thing at a time, in the order asked
  line = line.then(async () => {
    try {
      if (data.type === 'load') {
        using = data.use
        await load(data)
        self.postMessage({ type: 'ready', id: data.id, use: engine.use })
      } else if (data.type === 'cut') {
        await cut(data)
      }
    } catch (error) {
      // A graphics card that cannot hold it, or gives out part way (a phone's often does). Doing it without the card
      // takes other files, so nothing more is fetched here: the page says their size first.
      const code = using === 'gpu' && !['offline', 'file'].includes(error?.code) ? 'card' : codeOf(error)
      self.postMessage({ type: 'error', id: data.id, code, message: String(error?.message || error).slice(0, 300) })
    }
  })
}
