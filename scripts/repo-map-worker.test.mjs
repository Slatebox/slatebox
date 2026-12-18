// The reader of strangers' repositories runs as one committed file in a process of its own: it is the source as it is
// now, it gets nothing of the server's, and it is ended when its time or its memory is up.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { TARGET, recorded, sources, stamp } from './repo-map-worker.mjs'
import { SCAN, scanApart, spareOf } from '../web/app/server/repo-map/scan.mjs'

const at = { owner: 'a', name: 'b', repo: 'a/b', sha: 'f'.repeat(40), branch: 'main' }
const says = (body) => `const answer = (x) => process.stdout.write(JSON.stringify(x), () => process.exit(0)); ${body}`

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

// (macOS adds __CF..., its shell a count of shells, SHLVL: neither is the server's)
test('the process has no environment, no files and no other programs, and what it answers comes back', async () => {
  process.env.SLATEBOX_TEST_SECRET = 'x'
  const got = await scanApart(says(`
    const tried = (fn) => { try { fn(); return 'allowed' } catch (e) { return e.code } }
    answer({ ok: true, value: { map: {}, env: Object.keys(process.env).filter((k) => !k.startsWith('__CF') && k !== 'SHLVL'), at: repoMapJob.at.repo, deadline: repoMapJob.deadline > Date.now(),
      read: tried(() => require('node:fs').readFileSync('/etc/hosts')), write: tried(() => require('node:fs').writeFileSync('/tmp/repo-map-x', '1')),
      run: tried(() => require('node:child_process').spawnSync('true')), sqlite: tried(() => require('node:sqlite')), thread: tried(() => new (require('node:worker_threads').Worker)('1', { eval: true })) } })`), at)
  delete process.env.SLATEBOX_TEST_SECRET
  assert.deepEqual(got, { map: {}, env: [], at: 'a/b', deadline: true, read: 'ERR_ACCESS_DENIED', write: 'ERR_ACCESS_DENIED', run: 'ERR_ACCESS_DENIED', sqlite: 'ERR_UNKNOWN_BUILTIN_MODULE', thread: 'ERR_ACCESS_DENIED' })
})

test('its processor time is the system\'s own limit, so one left behind by a killed server still ends', { skip: process.platform === 'win32' }, async () => {
  const t = Date.now()
  await assert.rejects(scanApart(says('for(;;){}'), at, { cpuSeconds: 1, hardMs: 20000 }), (e) => e.code === 'too_large' && e.message === 'out of time')
  assert.ok(Date.now() - t < 15000)
})

const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const gone = async (pid) => { for (let i = 0; i < 100 && alive(pid); i++) await new Promise((r) => setTimeout(r, 20)); return !alive(pid) }

test('one that never ends, eats memory, floods its answer, throws or leaves is ended and said as what it is', async () => {
  const t = Date.now()
  let pid = 0
  await assert.rejects(scanApart(says('for(;;){}'), at, { hardMs: 400, memoryOf: (p) => { pid = p; return 0 } }), (e) => e.code === 'too_large')
  assert.ok(Date.now() - t < 3000)
  assert.ok(pid && await gone(pid), 'nothing is left running')
  await assert.rejects(scanApart(says('const a = []; for (;;) a.push(new Array(1e5).fill(Math.random()))'), at, { heapMb: 32, hardMs: 20000 }), (e) => e.code === 'too_large' && e.message === 'out of memory')
  // what a heap limit does not count: the watch on all its memory does
  await assert.rejects(scanApart(says('const a = []; setInterval(() => a.push(Buffer.alloc(1e6, 1)), 1)'), at, { hardMs: 20000, rssMb: 600, memoryOf: () => 601 }), (e) => e.code === 'too_large' && e.message === 'out of memory')
  await assert.rejects(scanApart(says('const b = Buffer.alloc(65536, 97); const go = () => { while (process.stdout.write(b)); process.stdout.once("drain", go) }; go()'), at, { answerBytes: 1e6, hardMs: 20000 }), (e) => e.code === 'too_large' && /answer/.test(e.message))
  const limit = (options) => scanApart(says('answer({ ok: true, value: { map: require("node:v8").getHeapStatistics().heap_size_limit / 1048576 } })'), at, options)
  assert.ok((await limit()).map < 400, 'it has a heap limit of its own')
  assert.ok((await limit({ heapMb: 64 })).map < 200)
  await assert.rejects(scanApart(says('throw new Error("no")'), at), (e) => e.code === 'failed')
  await assert.rejects(scanApart(says('process.exit(0)'), at), (e) => e.code === 'failed')
  await assert.rejects(scanApart(says('process.stdout.write("{", () => process.exit(0))'), at), (e) => e.code === 'failed')
  await assert.rejects(scanApart(says('answer({ ok: true, value: {} })'), at), (e) => e.code === 'failed')
  await assert.rejects(scanApart(says('answer({ ok: false, code: "busy", retryAfter: 60 })'), at), (e) => e.code === 'busy' && e.retryAfter === 60)
  assert.ok(SCAN.heapMb <= 256 && SCAN.rssMb <= 420, 'beside the app in one pod')
})

test('the server going away takes a reading with it', async () => {
  const { spawn } = await import('node:child_process')
  const code = `import { scanApart } from ${JSON.stringify(new URL('../web/app/server/repo-map/scan.mjs', import.meta.url).href)}
    scanApart('for(;;){}', {}, { hardMs: 30000, memoryOf: (p) => { if (!globalThis.said) { globalThis.said = 1; console.log(p); setTimeout(() => process.exit(0), 50) } return 0 } }).catch(() => {})`
  const server = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] })
  const pid = Number(await new Promise((r) => { server.stdout.once('data', (d) => r(String(d))); server.once('exit', () => r(0)) }))
  assert.ok(pid > 1)
  assert.ok(await gone(pid), 'the reader went too')
})

test('when the app needs the rest of the container\'s memory, the reading ends first', async () => {
  await assert.rejects(scanApart(says('setInterval(() => {}, 1000)'), at, { hardMs: 20000, spare: () => 63 }), (e) => e.code === 'no_room')
  const files = (max, current, inactive) => (file) => ({ 'memory.max': `${max}\n`, 'memory.current': `${current}\n`, 'memory.stat': `anon 1\nactive_file 5\ninactive_file ${inactive}\n` })[file]
  const mb = 1048576
  assert.equal(spareOf(files(1536 * mb, 1100 * mb, 80 * mb)), 516)
  assert.equal(spareOf(files('max', 1, 0)), Infinity)
  assert.equal(spareOf(() => { throw new Error('no cgroup') }), Infinity)
  // a production server of Slatebox Cloud rests at about 1,090 MB of its 1,536: it must be able to make a map
  assert.ok(SCAN.needMb <= 1536 - 1090, 'a server at rest has room for a reading')
})
