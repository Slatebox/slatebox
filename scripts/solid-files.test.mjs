// The files 3D runs in (scripts/solid-files.mjs): made from the engine that is installed, small enough, served for a year
// under a name of their own, and asked for only by a page that opens 3D. And the page's end of the worker
// (imports/api/client/solidEngine.mjs) over the real worker file.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import vm from 'node:vm'
import { asModule, engineDir, engineFiles, PRIVATE, PUBLIC, stale, stamp } from './solid-files.mjs'
import { SOLID_FILES, SOLID_FILES_BEFORE, SOLID_SOURCES } from '../web/app/imports/api/common/solids/files.mjs'
import { EXPORT_FILE_TYPES } from '../web/app/server/actions/export-files.mjs'
import { SOLID_FILE_FORMATS } from '../web/app/imports/api/common/solids/formats.mjs'
import { createSolidEngine, SOLID_FILES_GONE, SOLID_TOO_LONG } from '../web/app/imports/api/client/solidEngine.mjs'
import { HASHED_CACHE, publicFileCacheControl } from '../web/app/server/launch/static-cache.mjs'
import { solidNote } from './solid-world.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const publicFile = (url) => readFileSync(join(PUBLIC, url.split('/').pop()))

test('the committed worker files are made from the installed engine and the entries as they are now', async () => {
  assert.deepEqual(await stale(), [], 'node scripts/solid-files.mjs --write')
  assert.equal(SOLID_SOURCES, stamp())
  // every chunk the engine's 3D asks for is in the stamp, so none of it can change unseen
  const names = engineFiles().map((file) => file.split('/').pop())
  assert.ok(names.includes('solid.cjs') && names.includes('manifold.wasm') && names.some((name) => name.startsWith('solid-kernel-')), names.join())
})

test('the first open in 3D is within 300 KB gzip: the view and the worker (the kernel only for a shape that needs it)', () => {
  const gz = (bytes) => gzipSync(bytes, { level: 9 }).length
  const worker = gz(publicFile(SOLID_FILES.worker))
  const view = gz(readFileSync(join(engineDir(), 'dist/solid-view.mjs')))
  assert.ok(worker + view <= 300 * 1024, `${worker} + ${view}`)
  assert.ok(worker <= 95 * 1024, `the worker is ${worker}`)
})

test('the workers leave out what only a page asks the engine for, and an engine file written another way stops the making', () => {
  for (const file of [publicFile(SOLID_FILES.worker), readFileSync(join(PRIVATE, 'worker.cjs'))]) assert.doesNotMatch(String(file), /millimetre/)
  assert.equal(asModule('const a=1,b=require("./k.cjs");exports.One=a;exports.two=b;', '/dist'), 'const a=1,b=require("/dist/k.cjs");\nexport { a as One, b as two }\n')
  assert.throws(() => asModule('module.exports={a:1};', '/dist'), /asModule/)
})

test('the files are named by their content and kept a year; anything else under /solid/ is not', () => {
  for (const url of Object.values(SOLID_FILES)) assert.equal(publicFileCacheControl(url), HASHED_CACHE, url)
  for (const url of ['/solid/worker.js', '/solid/other.0123456789.js', '/solid/worker.0123456789.wasm', '/solid/']) assert.equal(publicFileCacheControl(url), null, url)
  assert.ok(SOLID_FILES_BEFORE.length <= 3)
})

test('no page asks for a 3D file, or holds the engine\'s 3D, before someone opens 3D', () => {
  const holds = []
  // 3D's own folder loads when 3D is opened (client-lazy-modules.test.mjs holds the switch to that): nothing outside it
  // imports it but the two small doors that fetch the rest.
  const OWN = 'imports/ui/components/solid/', DOORS = new Set(['SolidButton', 'LazySolidExport'])
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) { if (!['node_modules', 'public', 'private', 'tests'].includes(name) && !name.startsWith('.')) walk(path); continue }
      if (!/\.(m?js|jsx)$/.test(name) || name.endsWith('.entry.mjs')) continue
      const text = readFileSync(path, 'utf8')
      // a static import of the engine's 3D puts it in the bundle every page loads
      const file = path.slice(app.length)
      if (file.startsWith(OWN)) continue
      if (/^\s*(?:import|export)\b[^('"]*['"]slateboxjs\/solid(?:\/view)?['"]/m.test(text)) holds.push(file)
      for (const [, part] of text.matchAll(/^\s*(?:import|export)\b[^('"]*['"]\.[^'"]*\/solid\/([\w-]+)/gm)) if (!DOORS.has(part)) holds.push(`${file}: ${part}`)
    }
  }
  for (const dir of ['client', 'imports']) walk(join(app, dir))
  assert.deepEqual(holds, [])
})

test('the formats and types the app lists are the engine\'s', () => {
  const { SOLID_FORMATS } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/solid')
  assert.deepEqual([...SOLID_FILE_FORMATS].sort(), Object.keys(SOLID_FORMATS).sort())
  for (const { extension, mimeType } of Object.values(SOLID_FORMATS)) assert.equal(EXPORT_FILE_TYPES[extension], mimeType, extension)
})

// ---- the page's end --------------------------------------------------------------------------------

/** A Worker that runs the committed file as a browser would (its own global, no document), and counts what it fetches. */
function browser() {
  const made = []
  class Worker {
    constructor(url) {
      this.url = url
      this.fetched = []
      this.asked = []
      made.push(this)
      const self = {
        location: { href: 'https://slatebox.test' + url },
        postMessage: (data) => setImmediate(() => this.dead || this.onmessage?.({ data: structuredClone(data) })),
      }
      const fetch = async (address) => {
        this.fetched.push(address)
        const { buffer, byteOffset, byteLength } = publicFile(new URL(address).pathname)
        return { ok: true, status: 200, arrayBuffer: async () => buffer.slice(byteOffset, byteOffset + byteLength) }
      }
      this.self = self
      vm.runInNewContext(publicFile(url).toString(), { self, fetch, URL, TextEncoder, TextDecoder, WebAssembly, console, setTimeout, clearTimeout, structuredClone, performance, Uint8Array, Uint32Array, Float32Array, Float64Array, ArrayBuffer })
    }
    postMessage(data) { this.asked.push(data); setImmediate(() => this.dead || this.self.onmessage({ data })) }
    terminate() { this.dead = true }
  }
  return { Worker, made }
}
const plate = (id, x = 0, more = {}) => solidNote(id, { xPos: x, yPos: 0, width: 200, height: 100, ...more })
const slate = (...nodes) => ({ options: { space3d: { v: 1, mmPerUnit: 0.1 } }, nodes })
const hole = (id, x, more = {}) => solidNote(id, { xPos: x, yPos: 25, width: 50, height: 50, vectorPath: 'ellipse', solidKind: 'cut', ...more })
const JOINED = { groupId: 'g' }

test('the page\'s engine: nothing is asked for until 3D is used, one worker does the work, and the kernel comes only with a shape that needs it', async () => {
  const { Worker, made } = browser()
  const engine = createSolidEngine({ WorkerClass: Worker })
  assert.equal(made.length, 0)
  const first = await engine.build({ slate: slate(plate('a'), hole('h', 25)) })
  assert.deepEqual(first.parts.map((part) => part.id), ['a'])
  assert.equal(made.length, 1)
  assert.equal(made[0].url, SOLID_FILES.worker)
  assert.deepEqual(made[0].fetched, [], 'a plate with a hole needs no kernel')
  // two ovals grouped and overlapping cannot be joined exactly: the kernel joins them
  const curved = await engine.build({ slate: slate(plate('a', 0, { vectorPath: 'ellipse', ...JOINED }), plate('b', 90, { vectorPath: 'ellipse', ...JOINED })) })
  assert.equal(curved.parts.length, 1)
  assert.deepEqual(made[0].fetched, ['https://slatebox.test' + SOLID_FILES.manifold])
  assert.equal((await engine.check({ slate: slate(plate('a')), for: 'cad' })).size.x, 20)
  assert.match(Buffer.from((await engine.write({ slate: slate(plate('a')), format: 'step', name: 'A' })).bytes).toString(), /^ISO-10303-21;/)
  assert.equal(made.length, 1)
  engine.destroy()
  await assert.rejects(engine.check({ slate: slate(plate('a')), for: 'cad' }), { code: 'solid_closed' })
})

test('the page\'s engine: a refusal keeps its name and its issues across the worker', async () => {
  const { Worker } = browser()
  const { isSolidRefusal } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/solid')
  const engine = createSolidEngine({ WorkerClass: Worker })
  const error = await engine.write({ slate: { nodes: [plate('a')] }, format: 'step', name: 'A' }).then(() => null, (each) => each)
  assert.ok(isSolidRefusal(error))
  assert.equal(error.issues.find((issue) => issue.level === 'stop').code, 'scale_needed')
})

test('the page\'s engine: a worker that dies is replaced, and the view is told what is gone, with revs still counting up', async () => {
  const { Worker, made } = browser()
  const engine = createSolidEngine({ WorkerClass: Worker })
  await engine.build({ slate: slate(plate('a'), plate('b', 300)) })
  const second = await engine.build({ slate: slate(plate('a'), plate('b', 320)), changed: ['b'] })
  assert.deepEqual(second.parts.map((part) => part.id), ['b'])
  const lost = engine.build({ slate: slate(plate('a')), changed: ['b'] })
  made[0].onerror({ message: 'out of memory' })
  await assert.rejects(lost, { code: 'solid_too_long', message: SOLID_TOO_LONG })
  const third = await engine.build({ slate: slate(plate('a')), changed: ['b'] })
  assert.equal(made.length, 2)
  assert.deepEqual([third.parts.map((part) => [part.id, Boolean(part.mesh)]), third.removed], [[['a', true]], ['b']])
  assert.ok(third.rev > second.rev)
  const fourth = await engine.build({ slate: slate(plate('a'), plate('c', 300)), changed: ['c'] })
  assert.deepEqual([fourth.parts.map((part) => part.id), fourth.removed], [['c'], []])
  assert.ok(fourth.rev > third.rev)
})

test('the page\'s engine: a worker file that is gone says to reload, and work that never ends is given up', async () => {
  class Gone { constructor() { setImmediate(() => this.onerror({})) } postMessage() {} terminate() {} }
  await assert.rejects(createSolidEngine({ WorkerClass: Gone }).build({ slate: slate() }), { code: 'solid_files_gone', message: SOLID_FILES_GONE })
  class Slow { constructor() { setImmediate(() => this.onmessage({ data: { ready: true } })) } postMessage() {} terminate() { this.ended = true } }
  await assert.rejects(createSolidEngine({ WorkerClass: Slow, patienceMs: 30 }).build({ slate: slate() }), { code: 'solid_too_long' })
})
