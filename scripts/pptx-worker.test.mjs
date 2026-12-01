// A presentation's PowerPoint file is built off the app's event loop (W2.4 hardening, 2026-11-30):
// server/common/pptx-worker.mjs runs the browser's own builder (api/common/export-pptx.mjs) in a
// worker thread from pptxBuilder's source, with an input cap and a time cap, so a 12 MB deck never
// holds every other person's calls on that server. The builder stays one shared, pure module.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import { picturesToPptx, pptxBuilder } from '../web/app/imports/api/common/export-pptx.mjs'
import { PPTX_MAX_INPUT_BYTES, PPTX_TIMEOUT_MS, PPTX_WORKER_SOURCE, PptxWorkerError, pptxInputBytes, pptxInWorker } from '../web/app/server/common/pptx-worker.mjs'
import { renderProblem } from '../web/app/server/common/slate-export.mjs'

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const picture = (bytes, seed = 1) => {
  const png = new Uint8Array(bytes)
  png.set(PNG_HEAD)
  for (let i = PNG_HEAD.length; i < png.length; i += 1) png[i] = (i * 31 + seed) & 0xff
  return png
}
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])
const date = new Date(Date.UTC(2026, 10, 30, 12, 0, 0))
const fixture = () => [
  { size: [960, 540], place: { x: 0, y: 0 }, png: picture(2048), kicker: 'Step & <one>', caption: 'Why it matters\nsecond line', notes: 'Pause here.\n\nThen the numbers.', captionAsText: true },
  { size: [960, 540], place: { x: 1, y: 0 }, png: jpeg, kicker: '', caption: '', notes: '' },
  { size: [960, 540], place: { x: 2, y: 0 }, png: picture(4096, 7), caption: 'Ünïcode — ✓', notes: 'é', captionAsText: false },
]

test('the builder reads nothing from outside itself, so its source alone builds the same file (what the worker runs)', () => {
  // A fresh context has the language's own globals and only the one host global the builder uses.
  // (Its date is made in that context, as the worker makes its own: a Date is checked by instanceof.)
  const context = { TextEncoder }
  const { picturesToPptx: isolated } = runInNewContext(`(${pptxBuilder.toString()})()`, context)
  const isolatedDate = runInNewContext(`new Date(${date.getTime()})`, context)
  assert.deepEqual(Buffer.from(isolated(fixture(), { title: 'Deck', date: isolatedDate })), Buffer.from(picturesToPptx(fixture(), { title: 'Deck', date })))
  assert.deepEqual(Buffer.from(isolated(fixture(), { title: '' })), Buffer.from(picturesToPptx(fixture(), { title: '' })))
  assert.ok(PPTX_WORKER_SOURCE.includes(pptxBuilder.toString()), 'the worker runs pptxBuilder\'s own source')
  // The worker needs no file of its own: the Meteor server bundle keeps no module at a path one could load.
  const source = readFileSync(new URL('../web/app/server/common/pptx-worker.mjs', import.meta.url), 'utf8')
  assert.match(source, /new Worker\(source, \{ eval: true/)
  assert.doesNotMatch(source, /import\.meta\.url|__dirname|new URL\(/)
})

// Object spread and rest inside an object literal: the forms Meteor's server Babel rewrites into a call to a
// helper (_objectSpread, _objectWithoutProperties) defined OUTSIDE the function. The worker runs the function's
// source alone, so such a call is "not defined" there (2026-11-30: found by running the builder taken out of a built
// server bundle; every export would have failed with export_failed). Spread in arrays and calls is left alone.
export function objectSpreads(source) {
  const found = []
  const stack = []
  let quote = null
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (quote) {
      if (c === '\\') { i++; continue }
      if (quote === '`' && c === '$' && source[i + 1] === '{') { stack.push('${'); i++; quote = null; continue }
      if (c === quote) quote = null
      continue
    }
    if (c === "'" || c === '"' || c === '`') { quote = c; continue }
    if (c === '/' && source[i + 1] === '/') { while (i < source.length && source[i] !== '\n') i++; continue }
    if (c === '/' && /[(,=:[!&|?{};]$/.test(source.slice(0, i).trimEnd())) {
      // A regular expression literal: skip it, classes and escapes included, so its quotes open no string.
      let inClass = false
      for (i++; i < source.length; i++) {
        if (source[i] === '\\') { i++; continue }
        if (source[i] === '[') inClass = true
        else if (source[i] === ']') inClass = false
        else if (source[i] === '/' && !inClass) break
      }
      continue
    }
    if (c === '{' || c === '[' || c === '(') stack.push(c)
    else if (c === '}' || c === ']' || c === ')') { const open = stack.pop(); if (open === '${') quote = '`' }
    else if (c === '.' && source.startsWith('...', i)) { if (stack[stack.length - 1] === '{') found.push(source.slice(Math.max(0, i - 20), i + 20)); i += 2 }
  }
  return found
}

test('the builder spreads no object, so the server bundle keeps it whole (no compiler helper from outside it)', () => {
  assert.deepEqual(objectSpreads('const a = { ...b, c }'), ['const a = { ...b, c }'])
  assert.deepEqual(objectSpreads('const { a, ...rest } = b'), ['const { a, ...rest } = b'])
  assert.deepEqual(objectSpreads('f([...a, ...b], ...c); `${[...d]}`; const e = { f: [...g] }'), [])
  assert.equal(objectSpreads("const q = s.replace(/['\"`]/g, ''); const r = { ...q }").length, 1, 'a quote inside a regular expression opens no string')
  assert.deepEqual(objectSpreads(pptxBuilder.toString()), [])
})

test('the worker makes the same bytes as the builder in this thread', async () => {
  const inThread = picturesToPptx(fixture(), { title: 'Deck', date })
  const inWorker = await pptxInWorker(fixture(), { title: 'Deck', date })
  assert.ok(inWorker instanceof Uint8Array)
  assert.deepEqual(Buffer.from(inWorker), Buffer.from(inThread))
  assert.deepEqual(Buffer.from(await pptxInWorker(fixture(), { title: 'Deck' })), Buffer.from(picturesToPptx(fixture(), { title: 'Deck' })))
})

test('a builder error comes back as a plain refusal, and the worker is gone', async () => {
  await assert.rejects(pptxInWorker([{ size: [960, 540], png: Uint8Array.from([1, 2, 3]) }]),
    (error) => error instanceof PptxWorkerError && error.code === 'failed' && /PNG or a JPEG/.test(error.message))
  await assert.rejects(pptxInWorker([]), (error) => error instanceof PptxWorkerError && error.code === 'failed')
  assert.equal(renderProblem(new PptxWorkerError('failed', 'x')).status, 500)
})

test('past its time the worker is terminated and the export is refused as too slow', async () => {
  const started = Date.now()
  // A builder that never answers: the cap, not the builder, ends it.
  await assert.rejects(pptxInWorker(fixture(), { timeoutMs: 300, source: 'while (true) {}' }),
    (error) => error instanceof PptxWorkerError && error.code === 'timeout')
  assert.ok(Date.now() - started < 3000, 'refused at its cap, not after the builder')
  await assert.rejects(pptxInWorker(fixture(), { timeoutMs: 0 }), (error) => error.code === 'timeout')
  const refusal = renderProblem(new PptxWorkerError('timeout', 'x'))
  assert.equal(refusal.status, 503)
  assert.equal(refusal.code, 'too_slow')
  assert.ok(PPTX_TIMEOUT_MS <= 60 * 1000, 'inside the export budget')
})

test('an input past the cap is refused before any worker starts', async () => {
  const big = [{ size: [960, 540], png: picture(PPTX_MAX_INPUT_BYTES + 1), notes: '' }]
  assert.ok(pptxInputBytes(big) > PPTX_MAX_INPUT_BYTES)
  await assert.rejects(pptxInWorker(big, { source: 'throw new Error("no worker should start")' }),
    (error) => error instanceof PptxWorkerError && error.code === 'too-large' && error.details.maxBytes === PPTX_MAX_INPUT_BYTES)
  await assert.rejects(pptxInWorker(fixture(), { maxInputBytes: 100 }), (error) => error.code === 'too-large')
  const refusal = renderProblem(new PptxWorkerError('too-large', 'x', { bytes: 1, maxBytes: 0 }))
  assert.equal(refusal.status, 413)
  assert.equal(refusal.code, 'too_large')
})

test('the event loop keeps turning while a 12 MB deck is built', async () => {
  // 11 slides of 1 MB pictures: the largest deck the export lets through.
  const slides = Array.from({ length: 11 }, (_, i) => ({ size: [960, 540], png: picture(1024 * 1024, i), notes: `Slide ${i + 1}` }))
  let last = Date.now()
  let longest = 0
  let ticks = 0
  const timer = setInterval(() => {
    const now = Date.now()
    longest = Math.max(longest, now - last)
    last = now
    ticks += 1
  }, 5)
  try {
    const bytes = await pptxInWorker(slides, { title: 'Big' })
    assert.ok(bytes.length > 11 * 1024 * 1024)
  } finally {
    clearInterval(timer)
  }
  assert.ok(ticks >= 2, `the timer ran while the deck was built (${ticks} ticks)`)
  // Copying the pictures to the worker is the only work on this thread: far below a stall.
  assert.ok(longest < 250, `no turn of the loop waited ${longest} ms`)
})

test('the server builds a PowerPoint file only through the worker, inside what is left of the export budget', () => {
  // (exportDeckFile's own run through the worker: presentation-pptx.test.mjs, which draws real slates.)
  const slateExport = readFileSync(new URL('../web/app/server/common/slate-export.mjs', import.meta.url), 'utf8')
  assert.match(slateExport, /buildPptx = pptxInWorker/)
  assert.match(slateExport, /await buildPptx\(pictures, \{ title, date, timeoutMs: Math\.min\(PPTX_TIMEOUT_MS, deadline - now\(\)\) \}\)/)
  assert.doesNotMatch(slateExport, /picturesToPptx\(/, 'the server never builds a PowerPoint file on its own thread')
})
