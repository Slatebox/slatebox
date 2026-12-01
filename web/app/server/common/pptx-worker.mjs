import { Worker } from 'node:worker_threads'
import { pptxBuilder } from '../../imports/api/common/export-pptx.mjs'

// A presentation's PowerPoint file, built in a worker thread: zipping and checksumming up to 12 MB
// of slide pictures in plain JavaScript would otherwise hold the app's event loop (every person's
// DDP, REST and MCP calls on this server) for as long as it takes. The worker runs the very builder
// the browser runs (api/common/export-pptx.mjs): its source is pptxBuilder's own, which reads nothing
// from outside itself, so it needs no file of its own in the Meteor server bundle (the bundle keeps
// no module at a path a worker could load; render-svg.mjs runs its child from a source string too).
// The worker has a small heap, gets at most PPTX_TIMEOUT_MS (or what is left of the export's budget)
// and is terminated when its time is up; the input is refused past PPTX_MAX_INPUT_BYTES.

// The pictures and words one file may carry in: the 12 MB file cap, plus each slide's words.
export const PPTX_MAX_INPUT_BYTES = 13 * 1024 * 1024
// One file is built in at most this long (a 12 MB deck takes well under a second).
export const PPTX_TIMEOUT_MS = 20 * 1000
const HEAP_MB = 128

export class PptxWorkerError extends Error {
  constructor(code, message, details = undefined) {
    super(message)
    this.name = 'PptxWorkerError'
    this.code = code
    if (details) this.details = details
  }
}

export const PPTX_WORKER_SOURCE = `'use strict'
const { parentPort } = require('node:worker_threads')
const { picturesToPptx } = (${pptxBuilder.toString()})()
parentPort.once('message', ({ slides, title, date }) => {
  try {
    const bytes = picturesToPptx(slides, { title, date: date == null ? null : new Date(date) })
    parentPort.postMessage({ ok: true, bytes }, [bytes.buffer])
  } catch (error) {
    parentPort.postMessage({ ok: false, message: String((error && error.message) || error).slice(0, 300) })
  }
})
`

const pictureBytes = (png) => (png && typeof png.byteLength === 'number' ? png.byteLength : 0)
const textBytes = (slide) => ['kicker', 'caption', 'notes'].reduce((sum, key) => sum + String(slide[key] ?? '').length * 3, 0)

/** The input's size as the worker gets it: pictures plus words (UTF-8 at worst). */
export function pptxInputBytes(slides) {
  return (slides || []).reduce((sum, slide) => sum + pictureBytes(slide.png) + textBytes(slide), 0)
}

/**
 * picturesToPptx(slides, { title, date }) in a worker thread. Refuses (PptxWorkerError) with
 * 'too-large' past maxInputBytes, 'timeout' past timeoutMs (the worker is terminated), 'failed' when
 * the builder throws (its message, e.g. a slide that is not a PNG or JPEG) or the worker dies.
 * → Uint8Array (the same bytes picturesToPptx makes in this thread)
 */
export function pptxInWorker(slides, { title = '', date = null, timeoutMs = PPTX_TIMEOUT_MS, maxInputBytes = PPTX_MAX_INPUT_BYTES, source = PPTX_WORKER_SOURCE } = {}) {
  const size = pptxInputBytes(slides)
  if (size > maxInputBytes)
    return Promise.reject(new PptxWorkerError('too-large', 'That presentation is too large to make into a PowerPoint file.', { bytes: size, maxBytes: maxInputBytes }))
  if (!(timeoutMs > 0)) return Promise.reject(new PptxWorkerError('timeout', 'There was no time left to make the PowerPoint file.'))
  return new Promise((resolve, reject) => {
    let done = false
    let timer = null
    const worker = new Worker(source, { eval: true, env: {}, resourceLimits: { maxOldGenerationSizeMb: HEAP_MB, maxYoungGenerationSizeMb: 32 } })
    const finish = (fn, value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      worker.terminate().catch(() => {})
      fn(value)
    }
    timer = setTimeout(() => finish(reject, new PptxWorkerError('timeout', 'Making the PowerPoint file took too long.', { timeoutMs })), timeoutMs)
    worker.once('message', (reply) => {
      if (reply?.ok) finish(resolve, new Uint8Array(reply.bytes.buffer, reply.bytes.byteOffset, reply.bytes.byteLength))
      else finish(reject, new PptxWorkerError('failed', reply?.message || 'The PowerPoint file could not be made.'))
    })
    worker.once('error', (error) => finish(reject, new PptxWorkerError('failed', String(error?.message || error).slice(0, 300))))
    worker.once('exit', (code) => finish(reject, new PptxWorkerError('failed', `The PowerPoint builder stopped (exit ${code}).`)))
    worker.postMessage({ slides, title, date: date instanceof Date && !Number.isNaN(date.getTime()) ? date.getTime() : null })
  })
}
