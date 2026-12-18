// The reader of strangers' repositories runs as one committed file in a thread of its own: it is the source as it is
// now, it gets nothing of the server's, and it is ended when its time or its memory is up.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { TARGET, recorded, sources, stamp } from './repo-map-worker.mjs'
import { scanInWorker } from '../web/app/server/repo-map/scan.mjs'

const at = { owner: 'a', name: 'b', repo: 'a/b', sha: 'f'.repeat(40), branch: 'main' }
const says = (body) => `const { parentPort, workerData } = require('node:worker_threads'); ${body}`

test('private/repo-map/worker.cjs is made from the source as it is now (node scripts/repo-map-worker.mjs --write)', () => {
  assert.equal(recorded(), stamp())
  assert.ok(sources().some((f) => f.endsWith('repo-map/map.mjs')) && !sources().some((f) => f.includes('/enterprise/')))
})

test('the bundle runs nothing of a repository: no shell, no file written, no eval, one host', () => {
  const code = readFileSync(TARGET, 'utf8')
  assert.doesNotMatch(code, /child_process|writeFile|new Function\(|\beval\(|require\("node:fs"\)|require\("fs"\)/)
  const hosts = new Set([...code.matchAll(/host:\s*([A-Z_a-z"'.]+)/g)].map((m) => m[1]))
  assert.deepEqual([...hosts], ['GIT_HOST'])
})

test('the thread has no environment, and what it answers comes back', async () => {
  process.env.SLATEBOX_TEST_SECRET = 'x'
  const got = await scanInWorker(says('parentPort.postMessage({ ok: true, value: { env: Object.keys(process.env), at: workerData.at.repo } })'), at)
  assert.deepEqual(got, { env: [], at: 'a/b' })
  delete process.env.SLATEBOX_TEST_SECRET
})

test('one that never ends, eats memory, throws or leaves is ended and said as what it is', async () => {
  const t = Date.now()
  await assert.rejects(scanInWorker(says('for(;;){}'), at, { hardMs: 300 }), (e) => e.code === 'too_large')
  assert.ok(Date.now() - t < 3000)
  await assert.rejects(scanInWorker(says('const a = []; for (;;) a.push(new Array(1e5).fill(Math.random()))'), at, { heapMb: 32, hardMs: 20000 }), (e) => e.code === 'too_large' && e.message !== 'out of time')
  const limit = (options) => scanInWorker(says('parentPort.postMessage({ ok: true, value: require("node:v8").getHeapStatistics().heap_size_limit / 1048576 })'), at, options)
  assert.ok(await limit() < 800, 'the thread has a heap limit of its own')
  assert.ok(await limit({ heapMb: 32 }) < 200)
  await assert.rejects(scanInWorker(says('throw new Error("no")'), at), (e) => e.code === 'failed')
  await assert.rejects(scanInWorker(says('process.exit(0)'), at), (e) => e.code === 'failed')
  await assert.rejects(scanInWorker(says('parentPort.postMessage({ ok: false, code: "empty" })'), at), (e) => e.code === 'empty')
})
