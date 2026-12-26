// The page's side of the cut-out: it asks this server what the files are, starts the worker when someone presses Cut
// out, and hands it the photo's pixels. The photo is never sent anywhere (public/cutout/worker.mjs).
import { storedPhotoAddress } from '../../../../api/common/stored-photo.mjs'

// Not 'slatebox-…': the offline worker (public/sw.js) clears every store of that name when it is replaced and when
// someone signs out, and these files are large, the same for everyone and nobody's own.
const KEEP = 'cutout-files'
const NO_CARD = (base) => `${base}files/no-card`
// A card that gave out is left alone this long, then tried again: it may only have been busy, or the browser older.
const NO_CARD_MS = 14 * 24 * 60 * 60 * 1000
const fail = (code, message = code) => Object.assign(new Error(message), { code })

async function fetched(address, options) {
  const answer = await fetch(address, options)
  if (!answer.ok) throw fail('picture')
  return answer.blob()
}

/**
 * What a photo is read as: a canvas of it at the size it is cut out at. size: (w, h) → { width, height }. A photo this app
 * keeps on an address a page may show but not read is asked for through the app (stored-photo.mjs).
 */
export async function readPhoto(address, size, { origin = globalThis.location?.origin } = {}) {
  const through = origin && storedPhotoAddress(address, origin)
  const ways = [
    ...(through ? [() => fetched(through, { credentials: 'omit' })] : []),
    () => fetched(address, { mode: 'cors', credentials: 'omit' }),
    // A copy kept from showing it may lack the permission to read it: once more, past the copy.
    () => fetched(address, { mode: 'cors', credentials: 'omit', cache: 'reload' }),
  ]
  for (const way of ways) {
    let blob
    try { blob = await way() } catch { continue }
    return canvasOf(blob, size)
  }
  throw fail(globalThis.navigator?.onLine === false ? 'offline' : 'picture')
}

/** A photo file (a Blob), turned the way it was taken, as a canvas. */
export async function canvasOf(blob, size) {
  let bitmap
  try { bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' }) } catch { throw fail('unread') }
  const { width, height } = size(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return canvas
}

/**
 * base: where this server keeps the cut-out ('/cutout/'). → {
 *   look()              what there is: { ready, files, use, kept } (kept: already on this device)
 *   load(onProgress)    fetches and starts what look() told the size of; → 'gpu' | 'cpu'
 *   cut(canvas)         → { width, height, alpha, colors, kept, parts, ms, use }
 *                       (code 'card' from either: the graphics card could not do it. look() again tells the size of
 *                       doing it without)
 *   close() }
 */
export function createCutter({ base = '/cutout/', use = undefined } = {}) {
  let worker = null
  let files = null
  let best = null
  let count = 0
  let cardless = false // the card gave out on this page: true even where nothing can be kept
  const waiting = new Map()

  async function card() {
    if (use) return use
    if (cardless) return 'cpu'
    try {
      const said = await (await globalThis.caches?.open(KEEP))?.match(NO_CARD(base))
      if (said && Date.now() - Number(await said.text()) < NO_CARD_MS) return 'cpu'
    } catch { /* a private window may refuse */ }
    try {
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
      // The file for a graphics card is in half precision; without that, or with room for less than its largest step
      // needs, the processor does it.
      return adapter?.features.has('shader-f16') && adapter.limits.maxStorageBufferBindingSize >= 134217728 && adapter.limits.maxStorageBuffersPerShaderStage >= 8 ? 'gpu' : 'cpu'
    } catch {
      return 'cpu'
    }
  }

  function start() {
    if (worker) return worker
    worker = new Worker(`${base}worker.mjs`, { type: 'module' })
    worker.onmessage = ({ data }) => {
      const ask = waiting.get(data.id)
      if (!ask) return
      if (data.type === 'progress') { ask.progress?.(data.done, data.total); return }
      waiting.delete(data.id)
      if (data.type === 'error') ask.reject(fail(data.code, data.message))
      else ask.resolve(data)
    }
    worker.onerror = () => {
      for (const ask of waiting.values()) ask.reject(fail('failed'))
      waiting.clear()
      worker = null
    }
    return worker
  }

  const send = (message, hand = [], progress = null) => new Promise((resolve, reject) => {
    const id = ++count
    waiting.set(id, { resolve, reject, progress })
    start().postMessage({ ...message, id }, hand)
  }).catch(async (error) => {
    if (error.code === 'card') {
      // Remembered on this device, so the next photo does not try the card again.
      worker?.terminate()
      worker = null
      best = null
      cardless = true
      try { await (await caches.open(KEEP)).put(NO_CARD(base), new Response(String(Date.now()))) } catch { /* it will be tried again */ }
    }
    throw error
  })

  return {
    async look() {
      let answer
      try { answer = await fetch(`${base}files.json`, { credentials: 'omit' }) } catch { throw fail('offline') }
      if (!answer.ok) throw fail('file')
      files = await answer.json()
      best = await card()
      let kept = false
      try {
        const cache = await globalThis.caches?.open(KEEP)
        const row = files.files.find((f) => f.name === files.sets[best].model)
        kept = Boolean(await cache?.match(`${base}files/${row.name}?v=${row.sha256.slice(0, 12)}`))
      } catch { /* nothing kept */ }
      return { ready: files.ready !== false, files, use: best, kept }
    },
    async load(progress) {
      if (!files) await this.look() // (a download that was stopped starts again with a new cutter)
      const { use: got } = await send({ type: 'load', files, base: `${base}files/`, use: best ?? await card() }, [], progress)
      return got
    },
    async cut(canvas) {
      const bitmap = await createImageBitmap(canvas)
      return send({ type: 'cut', bitmap }, [bitmap])
    },
    close() {
      worker?.terminate()
      worker = null
      for (const ask of waiting.values()) ask.reject(fail('closed'))
      waiting.clear()
    },
  }
}
