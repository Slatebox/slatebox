// Larger files in Import a diagram (2026-12-26): a photo of any size the photo road opens is made smaller in the browser, a
// document or a diagram file may be 20 MB, and it travels as itself (POST /sbupload/import), never as text in a message.
// A server reads only as many at once as it has memory for; a PDF with too many pages is refused before anything is
// charged; what agents send (slates.importDiagram's data) keeps its 5 MB, and no listed tool changes.
// Run: node --import ./scripts/one-engine.mjs --test scripts/bigger-import-files.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createRequire, registerHooks, syncBuiltinESMExports } from 'node:module'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import zlib, { deflateSync } from 'node:zlib'
import { AGENT_READ_EXTENSIONS, IMPORT_ACCEPT, IMPORT_MAX_BYTES, IMPORT_PHOTO_BYTES, IMPORT_PHOTO_EXTENSIONS, IMPORT_TAKES, agentReads, fileTooLarge, pictureTooLong, pngHoldsDrawio } from '../web/app/imports/api/common/diagram-formats.mjs'
import { PHOTO_RULES } from '../web/app/imports/api/common/photos/photos.mjs'
import { importFile } from '../web/app/imports/api/common/chat-intents/import-flow.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { createHands, importRoad } from '../web/app/server/diagram-import/road.mjs'
import { IMPORT_PLACES, LINK_PLACES, createImportPlaces } from '../web/app/server/diagram-import/places.mjs'
import { PDF_PAGES_MOST, pdfPages } from '../web/app/server/diagram-import/pdf-pages.mjs'
import { VISION_LIMITS, readRequest, sourceOf } from '../web/app/server/diagram-import/vision.mjs'
import { withHeldFiles, heldFile } from '../web/app/server/methods/ai/held-file.mjs'
import { problem } from '../web/app/server/actions/errors.mjs'
import { readDiagram } from '../web/app/server/diagram-import/index.mjs'
import { decodeEntities, parseXml } from '../web/app/server/diagram-import/xml.mjs'
import { PHOTO_CLEAN_LIMITS, cleanPhoto } from '../web/app/server/common/photo-clean.mjs'
import { FetchRefused } from '../web/app/server/common/safe-fetch.mjs'
import { writeZip } from '../web/app/server/diagram-import/zip.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const express = require('express')
const { applyPlanToJSON } = require('slateboxjs/operations')
const MB = 1024 * 1024
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const fixture = (name) => readFileSync(new URL(`./fixtures/diagram-import/${name}`, import.meta.url))
const later = (ms) => new Promise((next) => { setTimeout(next, ms) })
const until = async (what) => { for (const end = Date.now() + 20_000; Date.now() < end && !what();) await later(5); assert.ok(what(), String(what)) }

// uploadHeaders reads the login token from Meteor's accounts
registerHooks({ resolve: (specifier, context, next) => (specifier === 'meteor/accounts-base' ? { url: 'data:text/javascript,export const Accounts={_storedLoginToken:()=>"a-login-token-of-ana-1"}', shortCircuit: true } : next(specifier, context)) })
const { howFar, prepareImportFile, sendImport } = await import('../web/app/imports/api/client/importUpload.js')

const PDF = (size = 0, body = '1 0 obj << /Type /Pages /Count 3 /Kids [] >> endobj\n') => {
  const head = Buffer.from(`%PDF-1.7\n${body}`)
  return size > head.length ? Buffer.concat([head, randomBytes(size - head.length)]) : head
}
const FLOW = { title: 'Refunds', summary: 'How a refund goes.', layout: 'as drawn', shapes: [{ id: 'a', text: 'Asks', x: 0, y: 0, width: 100, height: 60 }, { id: 'b', text: 'Paid', x: 300, y: 0, width: 100, height: 60 }], lines: [{ from: 'a', to: 'b' }], questions: [] }
const ana = { kind: 'person', userId: 'ana', scopes: ['slates:write'] }

function world({ read: answer = async () => {}, importPlace, reader = {} } = {}) {
  const asked = []
  const made = []
  const deps = {
    appOrigin: () => 'https://slatebox.test',
    loadUser: async (userId) => ({ _id: userId, orgId: 'org', isAnonymous: userId === 'guest' }),
    generateShareId: async () => 'newshare',
    newId: () => 'slateid',
    saveCore: { create: async ({ row }) => { made.push(row); return { revision: 1 } } },
    applySlateOperationPlanToJSON: applyPlanToJSON,
    operationRuns: { insertAsync: async () => {} },
    ...(importPlace && { importPlace }),
    pictureReader: {
      read: async (principal, request) => { asked.push(request); await answer(request); return { response: { json: { content: [{ type: 'tool_use', name: 'draw_diagram', input: FLOW }] } }, cost: { route: 'allowance', micros: 900 } } },
      clean: async (bytes) => ({ bytes }),
      fetch: async (_url, { maxBytes }) => {
        if (9 * MB > maxBytes) throw Object.assign(new FetchRefused('The file is too large.'), { tooLarge: true, size: 9 * MB })
        return { bytes: PDF(9 * MB), contentType: 'application/pdf' }
      },
      ...reader,
    },
  }
  return { deps, asked, made, registry: createAppRegistry({ deps }) }
}

// ------------------------------------------------------------------ the limits and their words

test('one number says how large a file may be; the words say what the window takes and how large the file was', () => {
  assert.equal(IMPORT_MAX_BYTES, 20 * MB)
  assert.equal(IMPORT_PHOTO_BYTES, PHOTO_RULES.maxOpenBytes)
  assert.equal(IMPORT_TAKES, 'Photos up to 80 MB, other files up to 20 MB.')
  assert.match(fileTooLarge(26.31 * MB), /^The file is 26\.4 MB, larger than 20 MB\./)
  assert.match(fileTooLarge(20 * MB + 1), /^The file is 20\.1 MB, larger than 20 MB\./, 'never "20 MB, larger than 20 MB"')
  assert.match(fileTooLarge(6 * MB, 5 * MB), /^The file is 6 MB, larger than 5 MB\./)
  for (const said of [IMPORT_TAKES, fileTooLarge(30 * MB)]) assert.doesNotMatch(said, /\bPro\b|upgrade|plan\b|\bAI\b/i)
  for (const path of ['web/app/imports/ui/components/slate/ImportDiagramDialog.jsx', 'web/app/imports/ui/components/chat-cards/FileImportCard.jsx']) {
    assert.match(read(path), /IMPORT_TAKES/, path)
    assert.doesNotMatch(read(path), /5 MB/, path)
    // the shrinking code comes when a file is chosen, never with the page
    assert.match(read(path), /await import\('[^']*importUpload\.js'\)/, path)
    assert.doesNotMatch(read(path), /^import .*(importUpload|uploadPhoto)/m, path)
  }
})

test('a phone\'s HEIC photo can be chosen, and is read by the agent like any picture', () => {
  for (const ext of ['.heic', '.heif']) assert.ok(IMPORT_PHOTO_EXTENSIONS.includes(ext) && !IMPORT_ACCEPT.includes(ext) && !AGENT_READ_EXTENSIONS.includes(ext), ext)
  assert.equal(agentReads('IMG_0042.HEIC'), true)
})

// ------------------------------------------------------------------ in the browser: what is sent

/** A browser's own drawing, as far as the shrinking code uses it. */
function browser(t, { width = 6000, height = 4000, opens = true, out = 900_000, seeThrough = false } = {}) {
  const drawn = []
  const grounds = []
  const before = { Image: globalThis.Image, document: globalThis.document, create: URL.createObjectURL, revoke: URL.revokeObjectURL }
  globalThis.Image = class { async decode() { if (!opens) throw new Error('cannot'); this.naturalWidth = width; this.naturalHeight = height } }
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
  globalThis.document = { createElement: () => {
    const canvas = { width: 0, height: 0,
      getContext: () => ({ drawImage() { canvas.drawn = true }, fillRect() { canvas.ground = `${this.globalCompositeOperation} ${this.fillStyle}` }, getImageData: () => ({ data: new Uint8ClampedArray([1, 1, 1, seeThrough ? 0 : 255]) }) }),
      toBlob: (done, type) => { const size = typeof out === 'function' ? out(canvas, type) : out; grounds.push(canvas.ground ?? null); drawn.push({ width: canvas.width, height: canvas.height, type }); done(new Blob([new Uint8Array(size)], { type })) } }
    return canvas
  } }
  t.after(() => { globalThis.Image = before.Image; globalThis.document = before.document; URL.createObjectURL = before.create; URL.revokeObjectURL = before.revoke })
  Object.defineProperty(drawn, 'grounds', { value: grounds })
  return drawn
}
const chosen = (name, type, bytes) => new File([bytes], name, { type })

test('a 12 MB photo of a whiteboard is made smaller here: 2560 pixels, the most the agent is ever shown', async (t) => {
  const drawn = browser(t)
  const ready = await prepareImportFile(chosen('board.jpg', 'image/jpeg', new Uint8Array(12 * MB)))
  assert.deepEqual(drawn, [{ width: 2560, height: 1707, type: 'image/jpeg' }])
  assert.deepEqual([ready.name, ready.body.size, ready.shrunk], ['board.jpg', 900_000, true])
})

test('a picture that is small enough goes as it is, so its recorded hash is the file\'s own; one with too many pixels does not', async (t) => {
  let drawn = browser(t)
  for (const [name, type] of [['a.jpg', 'image/jpeg'], ['a.png', 'image/png'], ['a.webp', 'image/webp'], ['a.gif', 'image/gif']]) {
    const file = chosen(name, type, new Uint8Array(3 * MB))
    const ready = await prepareImportFile(file)
    assert.equal(ready.body, file, name)
    assert.equal(ready.shrunk, false)
  }
  assert.equal(drawn.length, 0)
  drawn = browser(t, { width: 12000, height: 9000 })
  assert.equal((await prepareImportFile(chosen('a.jpg', 'image/jpeg', new Uint8Array(4 * MB)))).shrunk, true, '108 megapixels: the server opens 40')
  // one this browser cannot open goes to the server as it is when it is small, and is said plainly when it is not
  browser(t, { opens: false })
  assert.equal((await prepareImportFile(chosen('a.webp', 'image/webp', new Uint8Array(1 * MB)))).shrunk, false)
  await assert.rejects(prepareImportFile(chosen('a.webp', 'image/webp', new Uint8Array(9 * MB))), /a\.webp/)
  await assert.rejects(prepareImportFile(chosen('IMG_1.HEIC', '', new Uint8Array(1 * MB))), /HEIC/)
})

test('a picture is never made smaller than small handwriting can be read: 1800 pixels at the least, else said', async (t) => {
  const drawn = browser(t, { width: 5000, height: 5000, seeThrough: true, out: (canvas) => (canvas.width > 1800 ? 9 * MB : 6 * MB) })
  await prepareImportFile(chosen('a.png', 'image/png', new Uint8Array(12 * MB)))
  assert.deepEqual(drawn, [{ width: 2560, height: 2560, type: 'image/png' }, { width: 1800, height: 1800, type: 'image/png' }], 'what is see-through stays so')
  const more = browser(t, { width: 5000, height: 5000, seeThrough: true, out: 9 * MB })
  await assert.rejects(prepareImportFile(chosen('a.png', 'image/png', new Uint8Array(12 * MB))), /a\.png/)
  assert.deepEqual(more.map((one) => one.width), [2560, 1800])
})

test('a PNG that holds a draw.io diagram goes untouched, whatever it is called and however large', async (t) => {
  const drawn = browser(t)
  const png = fixture('order-flow.drawio.png')
  assert.equal(pngHoldsDrawio(new Uint8Array(png)), true, 'plain bytes, as a browser has them')
  // the same file with 7 MB of picture in it
  const chunk = Buffer.alloc(12 + 7 * MB)
  chunk.writeUInt32BE(7 * MB, 0)
  chunk.write('IDAT', 4, 'latin1')
  const large = Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)])
  assert.equal(pngHoldsDrawio(large), true)
  for (const name of ['order-flow.drawio.png', 'flow.png']) {
    const file = chosen(name, 'image/png', large)
    assert.equal((await prepareImportFile(file)).body, file, name)
  }
  assert.equal(drawn.length, 0)
  assert.equal(pngHoldsDrawio(new Uint8Array([1, 2, 3])), false)
})

test('a document goes as it is up to 20 MB; past that, its real size and what to do', async (t) => {
  const drawn = browser(t)
  for (const [name, type] of [['plan.pdf', 'application/pdf'], ['map.vsdx', ''], ['flow.drawio', ''], ['a.svg', 'image/svg+xml']]) {
    const file = chosen(name, type, new Uint8Array(12 * MB))
    const ready = await prepareImportFile(file)
    assert.equal(ready.body, file)
    assert.equal(ready.shrunk, false)
  }
  assert.equal(drawn.length, 0)
  await assert.rejects(prepareImportFile(chosen('plan.pdf', 'application/pdf', new Uint8Array(21 * MB))), /^Error: The file is 21 MB, larger than 20 MB\. .*(split|fewer pages)/i)
  const vast = { name: 'vast.jpg', type: 'image/jpeg', size: 81 * MB }
  await assert.rejects(prepareImportFile(vast), { message: 'vast.jpg is 81 MB, larger than 80 MB. Save it smaller, then import that.' })
  await assert.rejects(prepareImportFile(chosen('empty.pdf', 'application/pdf', new Uint8Array(0))), /empty/)
})

test('a see-through picture saved as a JPEG lies on white, whatever its name says: black ink stays readable', async (t) => {
  const drawn = browser(t, { seeThrough: true })
  await prepareImportFile(chosen('ink.jpg', 'image/jpeg', new Uint8Array(7 * MB)))
  assert.deepEqual([drawn[0].type, drawn.grounds[0]], ['image/jpeg', 'destination-over #ffffff'])
})

test('what a file holds counts, not its name: a PDF called plan.png goes as the document it is, a picture with a diagram says so', async (t) => {
  const drawn = browser(t, { opens: false })
  const file = chosen('plan.png', 'image/png', PDF(9 * MB))
  assert.equal((await prepareImportFile(file)).body, file)
  assert.equal((await prepareImportFile(chosen('flow.png', 'image/png', fixture('order-flow.drawio.png')))).diagram, true)
  assert.equal(drawn.length, 0)
  // (the window then offers a plain Import: no plan, no agent request)
  assert.match(read('web/app/imports/ui/components/slate/ImportDiagramDialog.jsx'), /const byAgent = Boolean\(file && !ready\?\.diagram && /)
})

test('a screenshot so long that its letters would be gone is refused in words, here and on the server, before the agent is asked', async (t) => {
  const words = 'This picture is 1,200 by 16,000 pixels, too long to read in one piece. Crop it into parts and import them one at a time.'
  assert.equal(pictureTooLong(1200, 16000), words)
  for (const [width, height] of [[4032, 3024], [1170, 2532], [1170, 6000], [2600, 200], [8000, 900], [300, 300]]) assert.equal(pictureTooLong(width, height), null, `${width} x ${height}`)
  const drawn = browser(t, { width: 1200, height: 16000 })
  for (const size of [9 * MB, 1 * MB]) await assert.rejects(prepareImportFile(chosen('page.png', 'image/png', new Uint8Array(size))), { message: words })
  assert.equal(drawn.length, 0)
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(17)])
  png.writeUInt32BE(1200, 16)
  png.writeUInt32BE(16000, 20)
  png.set([8, 2], 24)
  const w = world()
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { fileName: 'page.png', data: png.toString('base64') }), { status: 413, message: words })
  assert.equal(w.asked.length, 0)
})

// ------------------------------------------------------------------ the action

test('a file that came by the page\'s own road may be 20 MB; an agent\'s data keeps 5 MB, and no other caller can hand one in', async () => {
  const w = world()
  const out = await w.registry.run(ana, 'slates.importDiagram', { fileName: 'plan.pdf', planOnly: true }, { inPage: true, file: PDF(12 * MB) })
  assert.equal(out.body.plan.title, 'Refunds')
  assert.equal(out.body.fileSha256.length, 64)
  assert.equal(w.asked[0].prompts[0].content[0].source.data.length, Math.ceil(12 * MB / 3) * 4)
  // without inPage (a token, a script, MCP) there is no such thing as a file
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { fileName: 'plan.pdf', planOnly: true }, { file: PDF(12 * MB) }), { status: 400 })
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { fileName: 'plan.pdf', data: 'JVBERi0=' }, { inPage: true, file: PDF() }), { status: 400 }, 'one of them')
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { fileName: 'plan.pdf' }, { inPage: true, file: PDF(20 * MB + 1) }), { status: 413, code: 'diagram_too_large', message: /20\.1 MB, larger than 20 MB/ })
  const data = PDF(5 * MB + 1000).toString('base64')
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { fileName: 'plan.pdf', data }), { status: 413, message: /^The file is 5\.1 MB, larger than 5 MB\. .*Slatebox/ })
  assert.equal(w.registry.get('slates.importDiagram').input.properties.data.maxLength, 7_000_000)
  assert.equal(w.asked.length, 1)
})

test('a diagram file of 12 MB is read too (a Visio file full of pictures)', async () => {
  const w = world()
  const dot = Buffer.from(`digraph { a -> b }\n${'// a line of remarks\n'.repeat(Math.ceil(12 * MB / 21))}`)
  const out = await w.registry.run(ana, 'slates.importDiagram', { fileName: 'flow.dot' }, { inPage: true, file: dot })
  assert.equal(out.body.notes, 2)
  assert.equal(w.asked.length, 0, 'no agent request')
})

test('20 MB that is no table and no graph is refused early, not put together letter by letter', () => {
  for (const [format, text] of [['lucid', `Id,Name,Line Source,Line Destination\n${'x'.repeat(19 * MB)}`], ['lucid', `Id,Name,Line Source,Line Destination\n"${'""'.repeat(9 * MB)}`], ['lucid', `Id,Name,Line Source,Line Destination\n${','.repeat(19 * MB)}`], ['dot', `digraph { "${'\\"'.repeat(9 * MB)}`]]) {
    const from = performance.now()
    assert.throws(() => readDiagram(format, Buffer.from(text), { maxBytes: IMPORT_MAX_BYTES }), { message: /too long/ })
    assert.ok(performance.now() - from < 400, `${format}: ${Math.round(performance.now() - from)} ms`)
  }
})

test('a link may lead to 20 MB where the server has places for it, and a larger file is not fetched before it has one', async () => {
  const seen = []
  const importPlace = Object.assign(async ({ who, size }, work) => { seen.push([who, size]); return work() }, { link: async (_who, fetch, work) => work(await fetch()) })
  const w = world({ importPlace, reader: { fetch: async (url, { maxBytes }) => { seen.push(maxBytes); return world().deps.pictureReader.fetch(url, { maxBytes }) } } })
  await w.registry.run(ana, 'slates.importDiagram', { url: 'https://example.com/plan.pdf', planOnly: true })
  assert.deepEqual(seen, [5 * MB, ['ana', 9 * MB], 9 * MB])
  await assert.rejects(world().registry.run(ana, 'slates.importDiagram', { url: 'https://example.com/plan.pdf', planOnly: true }), { status: 413, message: /^The file is 9 MB, larger than 5 MB\./ })
  const ends = (size) => world({ importPlace, reader: { fetch: async () => { throw Object.assign(new FetchRefused('The file is too large.'), { tooLarge: true, ...(size && { size }) }) } } })
  await assert.rejects(ends(31 * MB).registry.run(ana, 'slates.importDiagram', { url: 'https://example.com/plan.pdf' }), { status: 413, message: /^The file is 31 MB, larger than 20 MB\. Split it/ })
  await assert.rejects(ends().registry.run(ana, 'slates.importDiagram', { url: 'https://example.com/plan.pdf' }), { status: 413, message: /^The file is larger than 20 MB\. Split it/ })
  const gone = world({ importPlace, reader: { fetch: async () => { throw new FetchRefused('The address answered 404.', 404) } } })
  await assert.rejects(gone.registry.run(ana, 'slates.importDiagram', { url: 'https://example.com/plan.pdf' }), { status: 422, code: 'url_unreadable', message: /404/ })
})

test('forty links of one person at once: a few are fetched at a time, a large one only when it is its turn', async () => {
  const importPlace = createImportPlaces({ spare: () => Infinity, atRest: () => Infinity, checkMs: 5 })
  for (const size of [4 * MB, 20 * MB]) {
    let [held, most] = [0, 0]
    const w = world({ importPlace, read: async () => { await later(5) }, reader: { fetch: async (_url, { maxBytes }) => {
      if (size > maxBytes) throw Object.assign(new FetchRefused('The file is too large.'), { tooLarge: true, size })
      held += size
      most = Math.max(most, held)
      await later(15)
      held -= size
      return { bytes: PDF(1000), contentType: 'application/pdf' }
    } } })
    const said = await Promise.allSettled(Array.from({ length: 40 }, () => w.registry.run(ana, 'slates.importDiagram', { url: 'https://example.com/plan.pdf', planOnly: true })))
    assert.ok(most <= Math.max(LINK_PLACES.fetches * 5 * MB, 20 * MB), `${most / MB} MB at once`)
    assert.ok(said.some((one) => one.status === 'fulfilled'))
    for (const one of said) if (one.status === 'rejected') assert.deepEqual([one.reason.status, one.reason.code], [503, 'busy'])
  }
  // everybody's together
  let [now, all] = [0, 0]
  await Promise.all(Array.from({ length: 30 }, (_, k) => importPlace.link({ who: `p${k}` }, async () => { now += 1; all = Math.max(all, now); await later(5); now -= 1 }, async () => 'read')))
  assert.equal(all, LINK_PLACES.fetchesOfAll)
})

test('a picture of up to 20 MB is cleaned for the agent, behind a link or not; a photo for a note keeps its 8 MB', async () => {
  const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
  const png = await sharp(randomBytes(2100 * 2100 * 3), { raw: { width: 2100, height: 2100, channels: 3 } }).png({ compressionLevel: 0 }).toBuffer()
  assert.ok(png.length > 12 * MB)
  await assert.rejects(cleanPhoto(png), { status: 413, message: 'Photos must be under 8 MB.' })
  const out = await cleanPhoto(png, { limits: { ...PHOTO_CLEAN_LIMITS, maxBytes: IMPORT_MAX_BYTES } })
  assert.deepEqual([out.width, out.type], [2100, 'image/jpeg'])
  // what the server gives the action is made of these
  const reader = read('web/app/server/diagram-import/reader-meteor.js')
  assert.match(reader, /cleanPhoto\(bytes, \{ kinds: PICTURE_KINDS, who, limits: \{ \.\.\.PHOTO_CLEAN_LIMITS, maxBytes: IMPORT_MAX_BYTES \} \}\)/)
  assert.match(reader, /fetch: \(url, \{ maxBytes = IMPORT_LIMITS\.bytes \} = \{\}\) => safeFetch\(url, \{ contentTypes: LINK_TYPES, maxBytes: Math\.min\(maxBytes, IMPORT_MAX_BYTES\),/)
})

// ------------------------------------------------------------------ what a file takes to read

const costOf = (...asked) => new Promise((next, fail) => {
  const child = spawn(process.execPath, ['--import', new URL('./one-engine.mjs', import.meta.url).href, new URL('./import-file-cost.child.mjs', import.meta.url).pathname, ...asked], { stdio: ['ignore', 'pipe', 'inherit'] })
  let out = ''
  child.stdout.on('data', (part) => { out += part })
  child.on('close', (code, signal) => { try { next(JSON.parse(out)) } catch { fail(new Error(`${asked}: ended ${signal ?? code}`)) } })
})

test('no file of 20 MB takes more to read than its place counts on, however it is made', async () => {
  const names = await costOf('--names')
  assert.ok(names.length > 30)
  const over = []
  await Promise.all([0, 1, 2].map(async () => {
    for (let name = names.shift(); name; name = names.shift()) {
      const { peak, ms, said } = await costOf(name, '20')
      if (peak > 20 * IMPORT_PLACES.perByte || ms > 3000) over.push(`${name}: ${peak} MB, ${ms} ms (${said})`)
    }
  }))
  assert.deepEqual(over, [])
})

test('a file of too many elements is refused before any is built; what stands in a comment, a CDATA part or a value is none', () => {
  const reads = (text, maxElements) => parseXml(text, { maxElements })
  const three = '<?xml version="1.0"?><!-- <b><b><b> --><a x="<d><d>" y=\'"><d>\'><![CDATA[<e><e>]]><b/><c>1 &lt; 2</c></a>'
  assert.deepEqual(reads(three, 3).children.map((child) => child.name ?? child), ['<e><e>', 'b', 'c'])
  assert.throws(() => reads(three, 2), { name: 'XmlError', tooLarge: true })
  // (the wrong closing tag stands first: a reader that builds as it goes would have met it before the number)
  assert.throws(() => reads(`<a></x>${'<b/>'.repeat(9)}</a>`, 5), { tooLarge: true })
  assert.throws(() => reads('<a></x></a>', 2), { tooLarge: false, message: /closes something it did not open/ })
  for (const broken of ['<a><!-- <b/><b/></a>', '<a x="<b/><b/></a>', '<a><![CDATA[<b/><b/></a>', '<a><b/></a']) assert.throws(() => reads(broken, 2), { tooLarge: false })
})

test('a real drawing of 20 MB is read: its size is its pictures and its hand-drawn strokes', () => {
  const box = (i) => ({ id: `b${i}`, type: 'rectangle', x: i * 200, y: 0, width: 100, height: 60, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: { type: 3 }, seed: i, version: 1, versionNonce: i, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false })
  const stroke = { type: 'freedraw', id: 's', points: Array.from({ length: 300_000 }, (_, i) => [i / 7, i / 3]) }
  const scene = { type: 'excalidraw', elements: [...Array.from({ length: 900 }, (_, i) => box(i)), stroke], files: { a: { mimeType: 'image/png', dataURL: `data:image/png;base64,${'A'.repeat(8 * MB)}` } } }
  const bytes = Buffer.from(JSON.stringify(scene))
  assert.ok(bytes.length > 17 * MB && bytes.length < IMPORT_MAX_BYTES, String(bytes.length))
  assert.equal(readDiagram('excalidraw', bytes, { maxBytes: IMPORT_MAX_BYTES }).notes.length, 900)
  assert.throws(() => readDiagram('excalidraw', Buffer.from('{"type":"excalidraw","elements":['.padEnd(9000, '['))), { code: 'diagram_too_large', message: 'The file nests too deeply to be a drawing.' })
  assert.throws(() => readDiagram('excalidraw', Buffer.from('{"type":"excalidraw","a":"\\"[[","elements"')), { message: /not JSON/ })
})

test('a long text with entities is decoded a piece at a time, and none is cut in two', () => {
  for (const pad of Array.from({ length: 12 }, (_, i) => i)) {
    const text = `${'x'.repeat(65536 - pad)}&#x10FFFF;&amp;lt;&lt;&#38;amp;& &nope;${'y'.repeat(70_000)}&gt;`
    assert.equal(decodeEntities(text), `${'x'.repeat(65536 - pad)}\u{10FFFF}&lt;<&amp;& &nope;${'y'.repeat(70_000)}>`, String(pad))
  }
})

// ------------------------------------------------------------------ pages

const tree = (count, more = '') => `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Kids [3 0 R 4 0 R] /Resources << /Font << /F1 9 0 R >> >> /Count ${count} /Type /Pages >>\nendobj\n3 0 obj\n<</Type/Pages/Parent 2 0 R/Count ${count - 1}/Kids[]>>\nendobj\n${more}`
const packed = (text) => { const z = deflateSync(Buffer.from(text)); return Buffer.concat([Buffer.from(`7 0 obj\n<< /Type /ObjStm /N 2 /First 10 /Filter /FlateDecode /Length ${z.length} >>\nstream\r\n`), z, Buffer.from('\nendstream\nendobj\n')]) }

test('how many pages a PDF has, from its own count, whether that is plain or packed away; null when it does not say', () => {
  assert.equal(PDF_PAGES_MOST, 100)
  assert.equal(pdfPages(Buffer.from(`%PDF-1.4\n${tree(240)}`)), 240)
  assert.equal(pdfPages(Buffer.concat([Buffer.from('%PDF-1.7\n'), packed('2 0 3 90 << /Type /Pages /Kids [3 0 R] /Count 312 >> << /Type /Page /Parent 2 0 R >>')])), 312)
  // saved again with fewer pages: the old count is still in the file, and never refuses it
  assert.equal(pdfPages(Buffer.from(`%PDF-1.4\n${tree(240)}${tree(12)}`)), 12)
  for (const nothing of ['%PDF-1.7\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF', '%PDF-1.7\n/Type /Pages', '%PDF-1.7\n<< /Type /Pages /Count 200']) assert.equal(pdfPages(Buffer.from(nothing)), null, nothing)
  assert.equal(pdfPages(Buffer.concat([Buffer.from('%PDF-1.7\n7 0 obj << /Type /ObjStm /Filter /FlateDecode >>\nstream\n'), randomBytes(1000), Buffer.from('\nendstream')])), null)
})

test('counting the pages of a file made to be slow or to unpack to a great deal ends soon', () => {
  const bomb = packed(' '.repeat(60 * MB))
  const files = {
    pages: Buffer.from(`%PDF-1.7\n${'/Type /Pages '.repeat(20 * MB / 13)}`),
    open: Buffer.from(`%PDF-1.7\n${'<<'.repeat(6 * MB)}${'/Type /Pages '.repeat(300_000)}${'<<'.repeat(2 * MB)}`),
    closed: Buffer.from(`%PDF-1.7\n${'>>'.repeat(6 * MB)}${'/Type /Pages '.repeat(300_000)}`),
    streams: Buffer.from(`%PDF-1.7\n${'<< /Type /ObjStm >> stream\n'.repeat(20 * MB / 27)}`),
    spaces: Buffer.from(`%PDF-1.7\n${`/Type${' '.repeat(100)}`.repeat(20 * MB / 105)}`),
    bombs: Buffer.concat([Buffer.from('%PDF-1.7\n'), ...Array(200).fill(bomb)]),
  }
  for (const [name, bytes] of Object.entries(files)) {
    const from = performance.now()
    pdfPages(bytes)
    assert.ok(performance.now() - from < 2000, `${name}: ${Math.round(performance.now() - from)} ms`)
  }
})

/** pages: what pdfPages says; searched: the characters gone over for the ends of streams; unpacked: the packed bytes read. */
function workOf(bytes) {
  const { indexOf } = String.prototype
  const { inflateSync } = zlib
  const work = { searched: 0, unpacked: 0 }
  String.prototype.indexOf = function counted(what, at = 0) { // eslint-disable-line no-extend-native
    const found = indexOf.call(this, what, at)
    if (what === 'endstream') work.searched += (found < 0 ? this.length : found) - at
    return found
  }
  zlib.inflateSync = (packed, ...more) => { work.unpacked += packed.length; return inflateSync(packed, ...more) }
  syncBuiltinESMExports()
  try {
    return { pages: pdfPages(bytes), ...work }
  } finally {
    String.prototype.indexOf = indexOf // eslint-disable-line no-extend-native
    zlib.inflateSync = inflateSync
    syncBuiltinESMExports()
  }
}

test('counting the pages goes over a file once for the ends of its streams, and reads its packed data within a limit', () => {
  const stream = '<< /Type /ObjStm /Filter /FlateDecode >>stream\n'
  const open = Buffer.from(`%PDF-1.7\n${stream.repeat(5000)}${' '.repeat(MB)}`)
  assert.ok(workOf(open).searched <= open.length, 'no stream ends')
  const shared = Buffer.concat([open, Buffer.from('endstream')])
  assert.ok(workOf(shared).searched <= shared.length, 'all end at one place')
  // each stream's data runs through all that follow. (A block adds nothing to the checksum of zlib, so each of them unpacks.)
  const M = 65521
  const block = Buffer.concat([Buffer.alloc(690, 94), Buffer.from(stream), Buffer.from([0x78, 0x01])])
  const sum = () => block.reduce((all, byte) => all + byte, 0)
  const weighted = () => block.reduce((all, byte, at) => all + (block.length - at) * byte, block.length)
  for (let over = sum() - M, at = 0; over; at = (at + 1) % 690) { block[at] -= Math.sign(over); over -= Math.sign(over) }
  for (let left = weighted() % M, a = 0; left; a = (a + 1) % 80) { const step = Math.min(left, 600); block[a] -= 1; block[a + step] += 1; left -= step }
  assert.deepEqual([sum() % M, weighted() % M], [0, 0])
  const literal = Buffer.from([0, block.length & 255, block.length >> 8, ~block.length & 255, (~block.length >> 8) & 255])
  const empties = Buffer.concat(Array(200_000).fill(Buffer.from([0, 0, 0, 255, 255])))
  const through = Buffer.concat([Buffer.from('%PDF-1.7\n'), block, ...Array(200).fill(Buffer.concat([literal, block])), empties, Buffer.from([1, 0, 0, 255, 255, 0, 0, 0, 1]), Buffer.from('endstream')])
  const work = workOf(through)
  assert.ok(work.unpacked > 20 * MB && work.unpacked <= 24 * MB + through.length, `${work.unpacked} bytes`)
})

test('an ordinary PDF is read to its last stream, with its lengths written down, kept in objects of their own, or left out', () => {
  const part = (text, length) => { const z = deflateSync(Buffer.from(text)); return Buffer.concat([Buffer.from(`<< /Type /ObjStm /Filter /FlateDecode${length === true ? ` /Length ${z.length}` : length || ''} >>\nstream\r\n`), z, Buffer.from('\nendstream\nendobj\n')]) }
  const page = '<< /Type /Page /Parent 2 0 R >> '
  for (const lengths of [() => true, () => false, (i) => i % 2 === 0, (i) => ` /Length ${i + 1} 0 R`]) {
    const parts = Array.from({ length: 3000 }, (_, i) => part(i === 2999 ? '<< /Type /Pages /Count 312 >>' : page.repeat(1 + (i % 40)), lengths(i)))
    const file = Buffer.concat([Buffer.from('%PDF-1.7\n'), ...parts])
    const work = workOf(file)
    assert.equal(work.pages, 312)
    assert.ok(work.searched <= file.length && work.unpacked <= file.length)
  }
})

test('a PDF with too many pages is refused with the number allowed, before the agent is asked or anything is charged', async () => {
  const w = world()
  const file = Buffer.from(`%PDF-1.4\n${tree(240)}`)
  const refusal = { status: 413, code: 'diagram_too_large', message: 'This PDF has 240 pages. The agent reads up to 100 pages at a time: save the pages that matter as a PDF of their own and import that.' }
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { fileName: 'book.pdf', planOnly: true }, { inPage: true, file }), refusal)
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { fileName: 'book.pdf', data: file.toString('base64') }), refusal)
  assert.equal(w.asked.length, 0)
  assert.equal(sourceOf('document', Buffer.from(`%PDF-1.4\n${tree(100)}`)).kind, 'pdf')
  assert.equal(VISION_LIMITS.bytes, 5 * MB, 'what comes as text in a message')
})

// ------------------------------------------------------------------ memory: the file is held once

test('while the agent reads a file, the request copied around holds a short name in its place; the provider gets the file', async (t) => {
  const { sdkChatRequest } = require(new URL('../web/app/server/methods/ai/sdk-chat.cjs', import.meta.url).pathname)
  const base64 = randomBytes(300_000).toString('base64')
  const request = readRequest({ source: { kind: 'pdf', base64 }, instructions: 'only page 2' })
  const seen = []
  const server = http.createServer((req, res) => { const parts = []; req.on('data', (d) => parts.push(d)); req.on('end', () => { seen.push(Buffer.concat(parts).toString()); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ id: 'x', created: 1, model: 'm', choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })) }) })
  await new Promise((next) => { server.listen(0, '127.0.0.1', next) })
  t.after(() => server.close())
  let name
  await withHeldFiles(request, async (light) => {
    assert.ok(JSON.stringify(light.prompts).length < 5000, 'light to copy')
    assert.equal(light.system, request.system)
    name = light.prompts[0].content[0].source.data
    assert.equal(heldFile(name), base64)
    const body = JSON.parse(JSON.stringify({ model: 'm', messages: light.prompts, max_tokens: 10 }))
    await sdkChatRequest({ provider: 'connection', endpoint: `http://127.0.0.1:${server.address().port}/v1/chat/completions`, apiKey: 'k', body, functions: request.functions })
  })
  assert.ok(seen[0].includes(base64), 'sent whole')
  assert.ok(!seen[0].includes(name))
  assert.equal(heldFile(name), name, 'let go of when the reading ended')
  assert.equal(request.prompts[0].content[0].source.data, base64, 'the request itself is not changed')
  await assert.rejects(withHeldFiles(request, async (light) => { name = light.prompts[0].content[0].source.data; throw new Error('no') }), /no/)
  assert.equal(heldFile(name), name)
  assert.match(read('web/app/server/diagram-import/reader-meteor.js'), /withHeldFiles\(request/)
})

test('two of the largest files at once on a server, one of one person\'s; the others wait, and are told when it is too long', async () => {
  const place = createImportPlaces({ spare: () => Infinity, atRest: () => Infinity, checkMs: 5, waitMs: 400 })
  const running = new Set()
  let most = 0
  let end
  const gate = new Promise((next) => { end = next })
  const work = (who) => place({ who, size: 20 * MB }, async () => { running.add(who); most = Math.max(most, running.size); await gate; running.delete(who); return who })
  // (the second comes a while after the first, and still goes beside it)
  const first = [work('ana')]
  await until(() => running.size === 1)
  first.push(work('bo'))
  await until(() => running.size === 2)
  const late = work('cy')
  await assert.rejects(late, { status: 503, code: 'busy', retryAfter: 20, message: /^Many large files are being read right now\. / })
  // small ones go beside them
  for (const who of ['di', 'ana']) assert.equal(await place({ who, size: 5 * MB }, async () => 'read'), 'read', 'what Slatebox always took')
  end()
  assert.deepEqual(await Promise.all(first), ['ana', 'bo'])
  assert.equal(most, 2)
  assert.ok(IMPORT_PLACES.room <= 450 * MB && IMPORT_PLACES.perByte >= 11, 'measured: a 20 MB file takes about 217 MB while it is read')
})

test('a server with no memory to spare says so instead of falling over', async () => {
  const short = createImportPlaces({ spare: () => 100 * MB, atRest: () => Infinity, checkMs: 5, aloneMs: 40, waitMs: 400 })
  await assert.rejects(short({ who: 'ana', size: 20 * MB }, async () => 'read'), { status: 503, code: 'busy' })
  assert.equal(await short({ who: 'ana', size: 2 * MB }, async () => 'read'), 'read')
  // one so small that it never will have the room
  const tiny = createImportPlaces({ spare: () => 100 * MB, atRest: () => 100 * MB, checkMs: 5 })
  await assert.rejects(tiny({ who: 'ana', size: 20 * MB }, async () => 'read'), { status: 413, code: 'diagram_too_large', message: /^This server has too little memory to read a file of 20 MB\./ })
  await assert.rejects(short({ who: 'ana', size: 1 * MB }, async () => { throw problem(422, 'diagram_invalid', 'no') }), { status: 422 })
})

// ------------------------------------------------------------------ the road

async function road(t, { run, over = {} } = {}) {
  const w = world()
  const calls = []
  const registry = { ...w.registry, run: (principal, id, input, options) => { calls.push({ principal, id, input, options }); return run ? run(principal, input, options) : w.registry.run(principal, id, input, options) } }
  const app = express()
  app.post('/sbupload/import', importRoad({
    signedInUser: async (req) => { const token = req.get('x-slatebox-login-token'); return token === 'a-login-token-of-ana-1' ? { _id: 'ana' } : token === 'guest' ? { _id: 'guest' } : null },
    loadUser: async (id) => ({ _id: id, isAnonymous: id === 'guest' }), registry, scopes: ['slates:write'],
    place: (who, work) => work(), ...over,
  }))
  const server = http.createServer(app)
  await new Promise((next) => { server.listen(0, '127.0.0.1', next) })
  t.after(() => { server.closeAllConnections(); server.close() })
  return { ...w, calls, url: `http://127.0.0.1:${server.address().port}/sbupload/import` }
}
const send = (r, file, input, more = {}) => sendImport({ name: file.name, body: file, shrunk: false }, input, { to: r.url, fetcher: fetch, ...more })

test('the page sends the file as it is, and hears what slates.importDiagram answers', async (t) => {
  const r = await road(t)
  const out = await send(r, chosen('план.pdf', 'application/pdf', PDF(12 * MB)), { fileName: 'план.pdf', planOnly: true, instructions: 'Nur die Schritte für „Zahlung“ 🙂' })
  assert.equal(out.plan.title, 'Refunds')
  assert.equal(out.mode, 'save')
  const [call] = r.calls
  assert.equal(call.id, 'slates.importDiagram')
  assert.deepEqual([call.principal.kind, call.principal.userId], ['person', 'ana'])
  assert.deepEqual(call.input, { fileName: 'план.pdf', planOnly: true, instructions: 'Nur die Schritte für „Zahlung“ 🙂' })
  assert.equal(call.options.inPage, true)
  assert.equal(call.options.file.length, 12 * MB)
})

test('a refusal reaches the page as the method\'s own would: its code, its words, its details', async (t) => {
  const r = await road(t, { run: async () => { throw problem(402, 'agent_allowance', 'You have used your free agent requests for today.', { details: { pay: 'credits' } }) } })
  await assert.rejects(send(r, chosen('a.pdf', 'application/pdf', PDF()), { fileName: 'a.pdf' }), { error: 'agent_allowance', reason: 'You have used your free agent requests for today.', details: { status: 402, details: { pay: 'credits' } } })
  const broken = await road(t, { run: async () => { throw new Error('secret words of the server') } })
  await assert.rejects(send(broken, chosen('a.pdf', 'application/pdf', PDF()), { fileName: 'a.pdf' }), (e) => e.details.status === 500 && !/secret/.test(e.reason))
  // a card in the chat reads it as it reads the method's
  const said = await importFile({ name: 'a.pdf', send: (input) => send(r, chosen('a.pdf', 'application/pdf', PDF()), input) }, () => { throw new Error('not by a message') }, { shareId: 'board' })
  assert.deepEqual(said, { kind: 'error', reply: 'You have used your free agent requests for today.' })
  assert.deepEqual(r.calls.at(-1).input, { fileName: 'a.pdf', shareId: 'board', suggest: true })
})

test('who sends it, how large it is and what is asked are settled before the file is read', async (t) => {
  const r = await road(t, { over: { place: () => { throw new Error('nothing was to be read') } } })
  const post = (headers, body = PDF()) => fetch(r.url, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', ...headers }, body })
  const ok = { 'X-Slatebox-Login-Token': 'a-login-token-of-ana-1' }
  const asked = (value) => ({ 'X-Slatebox-Import': Buffer.from(JSON.stringify(value)).toString('base64url') })
  const codeOf = async (response) => [response.status, (await response.json()).error.error]
  assert.deepEqual(await codeOf(await post({ ...asked({ fileName: 'a.pdf' }) })), [401, 'sign_in'])
  assert.equal((await post({ 'X-Slatebox-Login-Token': 'guest', ...asked({ fileName: 'a.pdf' }) })).status, 403)
  assert.deepEqual(await codeOf(await post({ ...ok, ...asked({ fileName: 'a.pdf' }) }, new Uint8Array(20 * MB + 1))), [413, 'diagram_too_large'])
  for (const wrong of [{ data: 'JVBERi0=' }, { text: 'x' }, { url: 'https://example.com/a.png' }, { draft: { shapes: [] } }, { fileName: 'a.pdf', other: 1 }, [], 'x', { fileName: { $ne: 1 } }])
    assert.deepEqual(await codeOf(await post({ ...ok, ...asked(wrong) })), [400, 'invalid_request'], JSON.stringify(wrong))
  assert.equal((await post({ ...ok, 'X-Slatebox-Import': '%%%' })).status, 400)
  assert.equal((await post({ ...ok, ...asked({ fileName: 'a.pdf' }) }, new Uint8Array(0))).status, 422)
  assert.equal(r.calls.length, 0)
})

test('a file that comes in pieces, its size not said, is read whole, and refused past 20 MB', async (t) => {
  const r = await road(t)
  const pieces = (parts) => new Promise((next, fail) => {
    const q = http.request(r.url, { method: 'POST', headers: { 'X-Slatebox-Login-Token': 'a-login-token-of-ana-1', 'X-Slatebox-Import': Buffer.from('{"fileName":"a.pdf","planOnly":true}').toString('base64url') } }, (res) => { const out = []; res.on('data', (d) => out.push(d)); res.on('end', () => next([res.statusCode, JSON.parse(Buffer.concat(out).toString())])) })
    q.on('error', fail)
    for (const part of parts) q.write(part)
    q.end()
  })
  const file = PDF(3 * MB)
  const [status, out] = await pieces([file.subarray(0, 1000), file.subarray(1000)])
  assert.deepEqual([status, out.result.plan.title], [200, 'Refunds'])
  assert.ok(r.calls[0].options.file.equals(file))
  const [refused, said] = await pieces(Array(21).fill(Buffer.alloc(MB)))
  assert.deepEqual([refused, said.error.error], [413, 'diagram_too_large'])
  assert.equal(r.calls.length, 1)
})

test('a small file never waits for the large ones, not for other people\'s and not for one\'s own', async (t) => {
  let end
  const gate = new Promise((next) => { end = next })
  t.after(() => end())
  const place = createImportPlaces({ spare: () => Infinity, atRest: () => Infinity, checkMs: 5 })
  const r = await road(t, { run: async (principal, input) => { if (input.name === 'large') await gate; return { status: 200, body: { ok: true, name: input.name } } }, over: { place, signedInUser: async (req) => ({ _id: req.get('x-slatebox-login-token') }), loadUser: async (id) => ({ _id: id }), inHand: createHands({ large: { waitMs: 300 } }) } })
  const by = (who, size, name) => send(r, chosen('a.pdf', 'application/pdf', PDF(size)), { fileName: 'a.pdf', name }, { headers: () => ({ 'X-Slatebox-Login-Token': who }) })
  const large = ['a', 'b', 'c', 'd', 'e'].map((who) => by(who, 20 * MB, 'large'))
  await until(() => r.calls.length === 2) // (two are read, three wait to be; the room is full)
  await later(200)
  await assert.rejects(by('f', 20 * MB, 'large'), { error: 'busy' }, 'the room for large ones is full')
  const from = performance.now()
  for (const who of ['f', 'a', 'c']) for (const size of [18, 50_000, 5 * MB]) assert.equal((await by(who, size, 'small')).name, 'small', `${who}: ${size}`)
  assert.ok(performance.now() - from < 5000)
  // a small one the agent is still reading holds up nobody's next one either
  const first = by('g', 1000, 'large')
  assert.equal((await by('g', 18, 'small')).name, 'small')
  end()
  assert.equal((await Promise.all([...large, first])).length, 6)
})

test('five large files at once are all read, though the agent takes a minute and a half for each', () => {
  // two at a time: the fifth waits for two others
  assert.ok(IMPORT_PLACES.waitMs >= 3 * 90_000)
  assert.match(read('web/app/server/diagram-import/road.mjs'), /room: 5 \* IMPORT_MAX_BYTES, atOnce: 1, waitMs: 300_000/)
})

test('a file canceled while it waits for its turn is let go of: the agent is not asked', async (t) => {
  let end
  const gate = new Promise((next) => { end = next })
  t.after(() => end())
  const left = []
  const r = await road(t, { over: { place: async ({ who }, work) => { left.push(who); await gate; return work() } } })
  const stop = new AbortController()
  const sent = send(r, chosen('a.pdf', 'application/pdf', PDF(6 * MB)), { fileName: 'a.pdf', planOnly: true }, { signal: stop.signal })
  await until(() => left.length === 1)
  stop.abort()
  await assert.rejects(sent, { error: 'canceled' })
  await later(100)
  end()
  await later(100)
  assert.equal(r.calls.length, 0)
  await assert.rejects(send(r, chosen('a.pdf', 'application/pdf', PDF()), { fileName: 'a.pdf' }, { signal: stop.signal }), { error: 'canceled' })
  assert.equal(left.length, 1)
})

test('the page shows how far a file is', () => {
  assert.deepEqual(howFar(3 * MB, 18 * MB), { share: 1 / 6, words: 'Sent 3 of 18 MB' })
  assert.deepEqual(howFar(18 * MB, 18 * MB), { share: 1, words: 'Sent. Reading it can take a few minutes.' })
  assert.deepEqual(howFar(MB, MB), { share: 1, words: 'Sent. Reading it…' })
})

test('the app gives the road the places, and no account that is switched off', () => {
  const mount = read('web/app/server/actions/mount.js')
  assert.match(mount, /deps\.importPlace = createImportPlaces\(\)\n/)
  assert.match(mount, /app\.post\('\/sbupload\/import', importRoad\(\{[^}]*place: deps\.importPlace,/)
  assert.match(mount, /app\.post\('\/sbupload\/import'[\s\S]{0,300}isDisabled: \{ \$ne: true \}/)
})

test('an answer that takes longer than a proxy waits is kept alive, and still reads as one answer or one refusal', async (t) => {
  const over = { quietMs: 40, beatMs: 20 }
  const slow = await road(t, { over, run: async () => { await later(200); return { status: 200, body: { ok: true, plan: { title: 'Late' } } } } })
  const at = performance.now()
  const raw = await fetch(slow.url, { method: 'POST', headers: { 'X-Slatebox-Login-Token': 'a-login-token-of-ana-1', 'X-Slatebox-Import': Buffer.from('{"fileName":"a.pdf"}').toString('base64url') }, body: PDF() })
  assert.ok(performance.now() - at < 180, 'its head came before the answer')
  assert.equal(raw.status, 200)
  assert.match(raw.headers.get('cache-control'), /no-transform/)
  assert.match(raw.headers.get('content-type'), /application\/json/)
  const text = await raw.text()
  assert.match(text, /^ {2,}\{/)
  assert.equal(JSON.parse(text).result.plan.title, 'Late')
  const refused = await road(t, { over, run: async () => { await later(150); throw problem(503, 'agent_unavailable', 'Try again in a moment.') } })
  await assert.rejects(send(refused, chosen('a.pdf', 'application/pdf', PDF()), { fileName: 'a.pdf' }), { error: 'agent_unavailable', reason: 'Try again in a moment.' })
})

test('where the road is not there (an older server in a rolling release, a proxy that takes less), a small file goes as before', async (t) => {
  const wall = (status) => async () => new Response('<html>no</html>', { status, headers: { 'Content-Type': 'text/html' } })
  const calls = []
  const call = async (method, input) => { calls.push([method, input]); return { ok: true } }
  const small = chosen('a.pdf', 'application/pdf', PDF())
  for (const status of [404, 405, 413]) assert.deepEqual(await send({}, small, { fileName: 'a.pdf' }, { fetcher: wall(status), call }), { ok: true })
  assert.deepEqual(calls[0], ['slates.importDiagram', { fileName: 'a.pdf', data: PDF().toString('base64') }])
  const shell = async () => new Response('<html>the app</html>', { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
  assert.deepEqual(await send({}, small, { fileName: 'a.pdf' }, { fetcher: shell, call }), { ok: true })
  assert.equal(calls.length, 4)
  await assert.rejects(send({}, chosen('a.pdf', 'application/pdf', PDF(12 * MB)), { fileName: 'a.pdf' }, { fetcher: wall(413), call }), { reason: /12 MB.*5 MB/ })
  // one the agent may be reading already is never sent twice
  for (const status of [502, 504, 500]) await assert.rejects(send({}, small, { fileName: 'a.pdf' }, { fetcher: wall(status), call }), { reason: /could not be sent|no answer/ })
  const cutOff = async () => new Response('   ', { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } })
  await assert.rejects(send({}, small, { fileName: 'a.pdf' }, { fetcher: cutOff, call }), { reason: /no answer/ })
  await assert.rejects(send({}, small, { fileName: 'a.pdf' }, { fetcher: async () => { throw new TypeError('Failed to fetch') }, call }), { reason: /connection/ })
  assert.equal(calls.length, 4)
})

test('the largest Word file is read by its words alone', () => {
  const docx = writeZip([{ name: 'word/document.xml', data: Buffer.from('<w:document><w:body><w:p><w:r><w:t>One step</w:t></w:r></w:p></w:body></w:document>') }, { name: 'word/media/image1.png', data: randomBytes(12 * MB) }])
  assert.deepEqual(sourceOf('document', docx, { maxBytes: IMPORT_MAX_BYTES }), { kind: 'text', text: 'One step' })
  assert.throws(() => sourceOf('document', docx), { code: 'diagram_too_large' })
})
