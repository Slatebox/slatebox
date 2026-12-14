// web/app/server/common/base64-cache.mjs (Dependabot #111, lru-cache 7 -> 11). lru-cache 11 dropped its
// default export; the class is the named LRUCache. These tests load the cache module, pin its limits, and
// load lru-cache the way the Meteor server does (package.json "main", CommonJS, Babel's default interop),
// where a default import is the whole module object and `new LRU()` throws at server start.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, 'web/app')
const { base64Cache, makeBase64Cache, BASE64_CACHE_OPTIONS } = await import(join(app, 'server/common/base64-cache.mjs'))

test('the cache keeps the limits utils.getBase64 relied on', () => {
  assert.equal(base64Cache.max, 1000)
  assert.equal(base64Cache.maxSize, 100 * 1024 * 1024)
  assert.equal(base64Cache.ttl, 60 * 60 * 1000)
  assert.equal(base64Cache.updateAgeOnGet, true)
  assert.equal(BASE64_CACHE_OPTIONS.sizeCalculation('abcd', 'k'), 5)
})

test('get/set round trip; the oldest entry leaves past the byte limit', () => {
  const cache = makeBase64Cache({ maxSize: 10, max: 10 })
  cache.set('a', 'xxxx') // 5 bytes
  assert.equal(cache.get('a'), 'xxxx')
  cache.set('b', 'yyyy') // 10 bytes in all
  cache.set('c', 'zzzz') // over: 'a' goes
  assert.equal(cache.get('a'), undefined)
  assert.equal(cache.get('c'), 'zzzz')
})

test('an entry expires after its ttl, and a get pushes the expiry out', async () => {
  // Wide margins (200 ms either side) so a loaded box running groups in parallel cannot fire a timer late enough
  // to flip a result. The second get lands 800 ms after the set, past the 600 ms ttl: only updateAgeOnGet keeps it.
  const cache = makeBase64Cache({ ttl: 600 })
  cache.set('k', 'v')
  await new Promise(r => setTimeout(r, 400))
  assert.equal(cache.get('k'), 'v') // updateAgeOnGet: the clock restarts here
  await new Promise(r => setTimeout(r, 400))
  assert.equal(cache.get('k'), 'v')
  await new Promise(r => setTimeout(r, 900))
  assert.equal(cache.get('k'), undefined)
})

test('loaded like the Meteor server (main, CommonJS), a default import is no constructor', () => {
  const dir = join(app, 'node_modules/lru-cache')
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const mod = createRequire(join(app, 'package.json'))(join(dir, pkg.main))
  const interopDefault = mod && mod.__esModule ? mod.default : mod // Babel's _interopRequireDefault
  assert.equal(typeof mod.LRUCache, 'function', 'main exports the named LRUCache')
  assert.throws(() => new interopDefault({ max: 1 }), TypeError)
  assert.doesNotThrow(() => new mod.LRUCache({ max: 1 }))
})

test('server code takes the cache from base64-cache.mjs, never a default lru-cache import', () => {
  const utils = readFileSync(join(app, 'server/methods/utils.js'), 'utf8')
  assert.doesNotMatch(utils, /^import[^\n]*from 'lru-cache'/m)
  assert.match(utils, /import \{ base64Cache \} from '\.\.\/common\/base64-cache\.mjs'/)
  assert.doesNotMatch(readFileSync(join(app, 'server/common/base64-cache.mjs'), 'utf8'), /^import\s+\w+\s+from\s+'lru-cache'/m)
})
