// The canvas's code ahead of Edit on /draw: which modules the server names and how it serves them
// (server/first-load/slate-code.mjs), and the worker that keeps them (api/client/draw-page/code.entry.mjs). Against a real
// build: scripts/check-client-bundle.mjs; in a browser: scripts/draw-link.spec.mjs 11.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { DRAW_CHUNKS, DRAW_PAGE_CHUNK, SLATE_CHUNKS } from '../web/app/imports/api/common/slate-chunks.mjs'
import versions from '../web/app/packages/dynamic-import/versions-manifest.js'
import { packDrawCode } from '../web/app/scripts/precompress-static.mjs'
import { DRAW_FILES } from '../web/app/server/first-load/draw-files.mjs'
import { SLATE_CODE_PATH, modulesFor, slateCodeHandler, slateCodeOf, takes } from '../web/app/server/first-load/slate-code.mjs'
import { tempDir } from '../packages/slatebox/test/temp-dir.mjs'

const read = (path) => readFileSync(fileURLToPath(new URL(`../web/app/${path}`, import.meta.url)), 'utf8')

// An app's script as Meteor writes one, small: its module system (a module that is only a list is fetched when asked for),
// a package that runs at once, and the app's own files.
const SCRIPT = `!function(){this.Package={}; Package["core-runtime"]={queue(){throw new Error("the real one")}}}();
Package["core-runtime"].queue("meteor",(function(){document.title="ran";throw new Error("ran")}));
Package["core-runtime"].queue("modules-runtime",(function(){
  const files=new Map();let wanted=null
  const put=(tree,at)=>{for(const [name,v] of Object.entries(tree)){if(Array.isArray(v)||typeof v==="function")files.set(at+"/"+name,{list:v,pending:false});else put(v,at+"/"+name)}}
  const find=(from,id)=>{const path=id.startsWith("/")?id:id.startsWith(".")?(from.split("/").slice(0,-1).join("/")+"/"+id).split("/").reduce((at,one)=>one==="."?at:one===".."?at.slice(0,-1):[...at,one],[]).join("/"):"/node_modules/"+id;return ["",".js",".jsx"].map((end)=>path+end).find((one)=>files.has(one))}
  const take=(id)=>{const file=files.get(id);if(!file||!Array.isArray(file.list)||file.pending)return;file.pending=true;(wanted=wanted||{})[id]=1;for(const dep of file.list){const to=find(id,dep);if(to)take(to)}}
  const install=(tree)=>{put(tree,"");return (id)=>{const run=files.get(id).list;run(null,{},{id,prefetch(dep){return new Promise((ok)=>{const to=find(id,dep);if(!to)throw new Error("no "+dep);take(to);ok()}).then(()=>{const now=wanted;wanted=null;return now&&install.fetch(now)})}})}}
  return {export:()=>({meteorInstall:install})}
}));
Package["core-runtime"].queue("ui",(function(){var t=Package.meteor.Meteor,install=Package.modules.meteorInstall;
  var require=install({node_modules:{react:["./scheduler"],scheduler:["./react"],unused:[]}});globalThis.leaked=require("/node_modules/react");t.settings.public.x()}));
var require=Package.modules.meteorInstall({client:{"canvas-prefetch.js":function(){throw new Error("the app ran")},"main.jsx":function(){}},
  imports:{"Canvas.jsx":["react","./note"],"note.js":["./Canvas"],"Draw.jsx":["./note","a:b"],"Other.jsx":[],"here.js":function(){}},node_modules2:{},"x":{}},{});
require("/client/main.jsx");globalThis.leaked=true;`

test('the modules named are those the app would fetch, the first chunk\'s first, and nothing of the app runs', async () => {
  assert.deepEqual(await modulesFor(SCRIPT, ['../imports/Draw', '../imports/Canvas', '../imports/gone', '../imports/here']),
    ['/imports/Draw.jsx', '/imports/note.js', '/imports/Canvas.jsx', '/node_modules/react', '/node_modules/scheduler'])
  assert.equal(globalThis.leaked, undefined)
  await assert.rejects(modulesFor('var x = 1', ['../imports/Draw']), /no module lists/)
  await assert.rejects(modulesFor('syntax error here', ['../imports/Draw']), /no module lists/)
})

const manifest = [
  { type: 'js', path: 'app.js', hash: 'a'.repeat(40) },
  ...['imports/Draw.jsx', 'imports/note.js', 'imports/Canvas.jsx', 'node_modules/react', 'node_modules/scheduler', 'imports/Other.jsx'].map((path, k) => ({ type: 'dynamic js', path: `dynamic/${path}`, hash: `${k}`.repeat(40) })),
]
const readFile = async (path) => (path === '/build/app.js' ? SCRIPT : `source of ${path}`)
const chunks = ['../imports/Draw', '../imports/Canvas']

test('each line is a module under the version Meteor keeps it by', async () => {
  const { count, body } = await slateCodeOf({ dir: '/build', manifest }, chunks, { readFile })
  assert.equal(count, 5)
  assert.ok(body.endsWith('\n'))
  const rows = body.trim().split('\n').map((line) => JSON.parse(line))
  assert.deepEqual(rows[0], ['0'.repeat(40), 'source of /build/dynamic/imports/Draw.jsx'])
  assert.ok(!body.includes('Other'), 'and no module it would not')
})

async function ask(handler, url, { method = 'GET', headers = { 'accept-encoding': 'gzip, deflate, br' } } = {}) {
  const out = { next: false }
  await handler({ url, method, headers }, { writeHead(status, sent) { Object.assign(out, { status, headers: sent }) }, end(body) { out.body = body } }, () => { out.next = true })
  return out
}

test('served once made, packed and kept for a year; a page of another build gets nothing, and nothing is cached', async () => {
  const key = '1'.repeat(32)
  const errors = []
  let times = 0
  const handler = slateCodeHandler({ builds: () => [{ key, dir: '/build', manifest }], chunks, log: { error: (...words) => errors.push(words) }, make: (build, list) => { times += 1; return slateCodeOf(build, list, { readFile }) } })
  const url = `/draw-link/modules.${key}.js`
  assert.match(url, SLATE_CODE_PATH)
  const [one, two] = await Promise.all([ask(handler, url), ask(handler, `${url}?x`)])
  assert.deepEqual([one.status, two.status, times], [200, 200, 1])
  assert.equal(one.headers['Content-Encoding'], 'br')
  assert.equal(one.headers['Cache-Control'], 'public, max-age=31536000, immutable')
  assert.equal(brotliDecompressSync(one.body).toString().trim().split('\n').length, 5)
  const plain = await ask(handler, url, { headers: { 'accept-encoding': 'gzip, br;q=0' } })
  assert.equal(plain.headers['Content-Encoding'], 'gzip')
  assert.equal(gunzipSync(plain.body).toString(), brotliDecompressSync(one.body).toString())
  assert.equal((await ask(handler, url, { method: 'HEAD' })).body, undefined)
  for (const other of [await ask(handler, `/draw-link/modules.${'2'.repeat(32)}.js`), await ask(handler, url, { headers: {} })]) {
    assert.equal(other.status, 404)
    assert.equal(other.headers['Cache-Control'], 'no-store')
  }
  for (const path of ['/draw', DRAW_FILES.code, '/draw-link/modules.js', `/draw-link/modules.${key}.js/x`, `/x/draw-link/modules.${key}.js`]) assert.equal((await ask(handler, path)).next, true, path)
  assert.equal((await ask(handler, url, { method: 'POST' })).next, true)
  // a script it cannot read: the app fetches its own modules, as it always has
  const broken = slateCodeHandler({ builds: () => [{ key, dir: '/build', manifest }], chunks, log: { error: (...words) => errors.push(words) }, make: async () => { throw new Error('unreadable') } })
  assert.equal((await ask(broken, url)).status, 404)
  assert.equal(errors.length, 1)
})

test('the chunks are the canvas\'s and the page that keeps the diagram, and the app asks for the same', () => {
  assert.deepEqual([...DRAW_CHUNKS], [DRAW_PAGE_CHUNK, ...SLATE_CHUNKS])
  const prefetch = read('client/canvas-prefetch.js')
  for (const id of DRAW_CHUNKS) assert.ok(prefetch.includes(`'${id}': () => import('${id}')`), id)
  assert.match(read('server/main.js'), /^import '\.\/first-load\/slate-code-meteor'$/m)
})

// The built worker, with a network and an IndexedDB of our own.
async function bring({ message, files = {}, hang = null, kept = [] }) {
  const asked = []
  const store = new Map(kept.map((version) => [version, '']))
  const request = (result) => { const one = { result }; setImmediate(() => one.onsuccess?.()); return one }
  const db = { objectStoreNames: [], transaction: (_, mode) => {
    const write = { objectStore: () => ({ get: (key) => request(store.has(key) ? { version: key } : undefined), put: ({ version, source }) => { store.set(version, source) } }) }
    if (mode === 'readwrite') setImmediate(() => write.oncomplete())
    return write
  } }
  let closed
  const over = new Promise((resolve) => { closed = resolve })
  const context = vm.createContext({ AbortController, TextDecoder, URL, setImmediate, close: () => closed(),
    indexedDB: { open: (...database) => { asked.push(database.join(' ')); return request(db) } },
    fetch: async (url, { priority, signal }) => {
      asked.push(`${priority} ${url}`)
      if (!(url in files)) return new Response('', { status: 404 })
      if (url !== hang) return new Response(files[url])
      return new Response(new ReadableStream({ start(at) { at.enqueue(new TextEncoder().encode(files[url])); signal.addEventListener('abort', () => at.error(new Error('stopped'))) } }))
    } })
  context.self = context
  vm.runInContext(read(`public${DRAW_FILES.code}`), context)
  context.onmessage({ data: message })
  return { asked, store, over, send: (data) => context.onmessage({ data }) }
}
const KEY = 'c'.repeat(32)
const MODULES = `/draw-link/modules.${KEY}.js`
const message = { scripts: ['https://app.example/a.js'], key: KEY }
const files = { 'https://app.example/a.js': 'throw new Error("the app ran")', [`/__meteor__/dynamic-import/versions/${KEY}.json`]: '{}', [MODULES]: `["v1","é one"]\n["v2","two"]\n` }

test('the worker keeps the modules where Meteor looks, at low priority, once, and runs none of it', async () => {
  const first = await bring({ message, files })
  await first.over
  assert.deepEqual(first.asked, ['low https://app.example/a.js', `low /__meteor__/dynamic-import/versions/${KEY}.json`, 'MeteorDynamicImportCache 2', `low ${MODULES}`])
  assert.deepEqual([...first.store], [['v1', 'é one'], ['v2', 'two'], [`slate-code ${KEY}`, '']])
  // Meteor's own names for them
  const cache = read('packages/dynamic-import/cache.js')
  assert.ok(cache.includes('idb.open("MeteorDynamicImportCache", 2)') && cache.includes('sourcesByVersion: { keyPath: "version" }'))
  // all here already: not asked for again
  const again = await bring({ message, files, kept: [`slate-code ${KEY}`] })
  await again.over
  assert.ok(!again.asked.includes(`low ${MODULES}`))
  // no such build any more, no network: nothing, quietly
  await (await bring({ message, files: {} })).over
})

test('told to stop at Edit, it keeps what came and lets the app fetch the rest', async () => {
  const cut = `["v1","one"]\n${Array.from({ length: 60 }, (_, k) => `["m${k}","x"]\n`).join('')}["v2","tw`
  const part = await bring({ message, files: { ...files, [MODULES]: cut }, hang: MODULES })
  while (part.store.size < 61) await new Promise((resolve) => { setImmediate(resolve) }) // eslint-disable-line no-await-in-loop
  part.send({ stop: true })
  await part.over
  assert.equal(part.store.size, 61)
  assert.ok(!part.store.has('v2') && !part.store.has(`slate-code ${KEY}`))
})

test('the app\'s once-a-browser emptying of its modules is done before any comes ahead, or Edit throws them all away', () => {
  const page = read('imports/api/client/draw-page/page.entry.mjs')
  const purge = page.indexOf('await purgeModuleCacheOnce(')
  assert.ok(purge > 0 && purge < page.indexOf('new Worker(page.dataset.code)'))
  assert.match(page, /import \{ purgeModuleCacheOnce \} from '..\/..\/common\/client-arch.mjs'/, 'the app\'s own, so the app then finds it done')
})

test('Accept-Encoding is read by its commas and semicolons: ordinary headers, and thousands of spaces in no time', () => {
  for (const header of ['br', 'gzip, deflate, br', 'gzip, br;q=1.0', 'BR ; Q=0.5', ' br ;q=0.1, gzip']) assert.equal(takes(header, 'br'), true, header)
  for (const header of ['', undefined, 'gzip', 'br;q=0', 'br ; q=0.0', 'brotli', 'x-br', 'gzip;q=1, br;q=0']) assert.equal(takes(header, 'br'), false, String(header))
  assert.equal(takes(`br, ${'x'.repeat(196)}`, 'br'), true)
  assert.equal(takes(`br, ${'x'.repeat(197)}`, 'br'), false, 'over 200 letters')
  const from = performance.now()
  for (const header of [`br${' '.repeat(300_000)}x`, `br;${' '.repeat(300_000)}x`, `br${'; '.repeat(150_000)}`]) takes(header, 'br')
  assert.ok(performance.now() - from < 500, `${Math.round(performance.now() - from)} ms`)
})

// Finding and packing them held a server for 2.8 s at the first request after every start (2026-12-22): the image's build
// does it now, and the server only reads the file.
test('the image\'s build packs them for every browser build, and the server serves that file without making anything', async () => {
  const programs = tempDir('draw-code-')
  for (const arch of ['web.browser', 'web.browser.legacy']) {
    const dir = join(programs, arch)
    for (const file of manifest) {
      mkdirSync(join(dir, file.path, '..'), { recursive: true })
      writeFileSync(join(dir, file.path), file.type === 'js' ? SCRIPT : `source of ${arch} ${file.path}`)
    }
    // each build's own versions, so its own key
    writeFileSync(join(dir, 'program.json'), JSON.stringify({ manifest: manifest.map((file) => (arch === 'web.browser' ? file : { ...file, hash: [...file.hash].reverse().join('').replace(/^./, 'f') })) }))
  }
  mkdirSync(join(programs, 'server'))
  const written = await packDrawCode(programs, chunks)
  assert.deepEqual(written.map((one) => [one.arch, one.count]), [['web.browser', 5], ['web.browser.legacy', 5]])

  // as slate-code-meteor.js names the running builds
  const builds = ['web.browser', 'web.browser.legacy'].map((arch) => {
    const dir = join(programs, arch)
    const running = JSON.parse(readFileSync(join(dir, 'program.json'), 'utf8')).manifest
    return { dir, manifest: running, key: versions.versionsOf(running).key }
  })
  assert.notEqual(builds[0].key, builds[1].key)
  const handler = slateCodeHandler({ builds: () => builds, chunks, make: async () => { throw new Error('made while a visitor waits') }, log: { error: (_, message) => assert.fail(message) } })
  for (const build of builds) {
    const { body } = await slateCodeOf(build, chunks)
    const br = await ask(handler, `/draw-link/modules.${build.key}.js`)
    const gzip = await ask(handler, `/draw-link/modules.${build.key}.js`, { headers: { 'accept-encoding': 'gzip' } })
    assert.deepEqual([br.status, gzip.status, br.headers['Content-Encoding'], gzip.headers['Content-Encoding']], [200, 200, 'br', 'gzip'])
    assert.equal(brotliDecompressSync(br.body).toString(), body)
    assert.equal(gunzipSync(gzip.body).toString(), body)
  }
  // a build in which it finds nothing stops there, not at a visitor's request
  await assert.rejects(packDrawCode(programs, ['../imports/gone']), /no modules found for \/draw/)
  assert.ok(readdirSync(join(programs, 'server')).length === 0)
})

test('both images run that step on the finished bundle', () => {
  for (const file of ['../web/Dockerfile', '../self-host/Dockerfile']) assert.match(readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8'), /^\s*(RUN|&&)?.*node .*precompress-static\.mjs .*bundle\/programs/m, file)
})
