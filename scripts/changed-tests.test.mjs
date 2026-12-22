// The ship preflight's test selection (scripts/changed-tests.mjs, posture-1213 coverage P2-5).
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { nodeSuites, runTests, selectTests } from './changed-tests.mjs'

/** A small repo: { path: text }, package.json given as an object. */
function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), 'slatebox-changed-tests-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), typeof text === 'string' ? text : JSON.stringify(text))
  }
  return root
}

const repo = () => fixture({
  'package.json': { scripts: {
    'test:a': 'node --import ./scripts/hook.mjs --test scripts/a.test.mjs scripts/b.test.mjs scripts/sub/*.test.mjs --test-concurrency=1',
    'test:c': 'node --test scripts/c.test.mjs scripts/a.test.mjs',
    'test:c:live': 'node --test scripts/live.test.mjs',
    'test:pkg': 'cd packages/x && node --test test/*.test.mjs',
    'test:other': 'playwright test',
  } },
  'scripts/hook.mjs': '',
  'scripts/helper.mjs': "export { core } from '../web/app/server/rooms/core.mjs'\n",
  'scripts/a.test.mjs': "import { core } from './helper.mjs'\n",
  'scripts/b.test.mjs': "import x from '../enterprise/server/thing.mjs'\nconst text = readFileSync(app('server/methods/users.js'))\n",
  'scripts/c.test.mjs': "const shape = read('server/x.json')\nconst other = 'enterprise/server/meteor.js'\n",
  'scripts/live.test.mjs': "import '../web/app/server/rooms/core.mjs'\n",
  'scripts/sub/d.test.mjs': "import '/imports/api/common/flag.mjs'\n",
  'web/app/server/rooms/core.mjs': "import { limits } from './limits.mjs'\nexport const core = limits\n",
  'web/app/server/rooms/limits.mjs': 'export const limits = 1\n',
  'web/app/server/methods/users.js': '',
  'web/app/server/meteor.js': '',
  'web/app/imports/api/common/flag.mjs': '',
  'enterprise/server/thing.mjs': "import '/server/rooms/limits.mjs'\n",
  'enterprise/server/meteor.js': '',
})

const files = (chosen) => chosen.map((t) => t.file).sort()

test('suites: node --test runs only, their flags kept, globs expanded; live, container and package-local suites left out', () => {
  const root = repo()
  try {
    assert.deepEqual(nodeSuites(root), [
      { name: 'test:a', flags: ['--import', './scripts/hook.mjs', '--test-concurrency=1'], files: ['scripts/a.test.mjs', 'scripts/b.test.mjs', 'scripts/sub/d.test.mjs'] },
      { name: 'test:c', flags: [], files: ['scripts/c.test.mjs', 'scripts/a.test.mjs'] },
    ])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('a change reaches the tests that import it, through helpers, relative or Meteor root paths', () => {
  const root = repo()
  try {
    // limits.mjs: core.mjs imports it (a.test via helper), enterprise/thing.mjs imports it by /server/ (b.test)
    const chosen = selectTests({ root, changed: ['web/app/server/rooms/limits.mjs'] })
    assert.deepEqual(files(chosen), ['scripts/a.test.mjs', 'scripts/b.test.mjs'])
    const a = chosen.find((t) => t.file === 'scripts/a.test.mjs')
    assert.equal(a.suite, 'test:a', 'a test in two suites runs once, with the first suite\'s flags')
    assert.deepEqual(a.flags, ['--import', './scripts/hook.mjs', '--test-concurrency=1'])
    assert.equal(a.why, 'imports web/app/server/rooms/limits.mjs')
    assert.deepEqual(files(selectTests({ root, changed: ['web/app/imports/api/common/flag.mjs'] })), ['scripts/sub/d.test.mjs'])
    // the live suite's test is never chosen
    assert.ok(!files(selectTests({ root, changed: ['web/app/server/rooms/core.mjs'] })).includes('scripts/live.test.mjs'))
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('a change reaches the tests that name it by path, and a test that changed runs itself', () => {
  const root = repo()
  try {
    assert.deepEqual(files(selectTests({ root, changed: ['web/app/server/methods/users.js'] })), ['scripts/b.test.mjs'])
    const named = selectTests({ root, changed: ['enterprise/server/meteor.js'] })
    assert.deepEqual(files(named), ['scripts/c.test.mjs'])
    assert.equal(named[0].why, 'names enterprise/server/meteor.js')
    // 'server/x.json' is not 'server/x.js'; web/app/server/meteor.js is named inside 'enterprise/server/meteor.js' (chosen: safe side)
    assert.deepEqual(files(selectTests({ root, changed: ['web/app/server/x.js'] })), [])
    assert.deepEqual(files(selectTests({ root, changed: ['web/app/server/meteor.js'] })), ['scripts/c.test.mjs'])
    assert.deepEqual(selectTests({ root, changed: ['scripts/c.test.mjs'] }).map((t) => [t.file, t.why]), [['scripts/c.test.mjs', 'changed']])
    assert.deepEqual(selectTests({ root, changed: ['README.md', 'docs/x.png'] }), [])
    assert.deepEqual(selectTests({ root, changed: [] }), [])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('the run: one node --test per suite with its flags; a red test is a failed run', async () => {
  const root = fixture({
    'package.json': { scripts: {} },
    'scripts/hook.mjs': 'globalThis.hooked = true\n',
    'scripts/ok.test.mjs': "import { test } from 'node:test'\nimport assert from 'node:assert'\ntest('hooked', () => assert.equal(globalThis.hooked, true))\n",
    'scripts/red.test.mjs': "import { test } from 'node:test'\nimport assert from 'node:assert'\ntest('red', () => assert.equal(1, 2))\n",
  })
  try {
    const log = []
    const green = await runTests([{ suite: 'test:a', flags: ['--import', './scripts/hook.mjs'], file: 'scripts/ok.test.mjs' }], { root, log: (line) => log.push(line) })
    assert.deepEqual(green.failed, [])
    assert.match(log[0], /^ok {3}test:a: 1 file\(s\), 1 passed, 0 failed/)
    const red = await runTests([
      { suite: 'test:a', flags: ['--import', './scripts/hook.mjs'], file: 'scripts/ok.test.mjs' },
      { suite: 'test:b', flags: [], file: 'scripts/red.test.mjs' },
    ], { root, log: (line) => log.push(line) })
    assert.deepEqual(red.failed, ['test:b'])
    assert.ok(log.some((line) => /^FAIL test:b: 1 file\(s\), 0 passed, 1 failed/.test(line)))
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('suites run side by side, every one of them, and one that is stopped or cannot start is a failed run', async () => {
  const meet = (own, other) => `import { test } from 'node:test'\nimport { existsSync, writeFileSync } from 'node:fs'\ntest('meets ${other}', async () => {\n  writeFileSync('${own}.here', '')\n  for (let i = 0; i < 400 && !existsSync('${other}.here'); i++) await new Promise((go) => setTimeout(go, 25))\n  if (!existsSync('${other}.here')) throw new Error('alone')\n})\n`
  const root = fixture({
    'package.json': { scripts: {} },
    'scripts/one.test.mjs': meet('one', 'two'),
    'scripts/two.test.mjs': meet('two', 'one'),
    'scripts/three.test.mjs': "import { test } from 'node:test'\ntest('three', () => {})\n",
    'scripts/stopped.mjs': "process.kill(process.pid, 'SIGKILL')\n",
  })
  try {
    const log = []
    const suite = (name, file, flags = []) => ({ suite: name, flags, file })
    const met = await runTests([suite('test:one', 'scripts/one.test.mjs'), suite('test:two', 'scripts/two.test.mjs'), suite('test:three', 'scripts/three.test.mjs')], { root, jobs: 2, log: (line) => log.push(line) })
    assert.deepEqual(met.failed, [], log.join('\n'))
    assert.deepEqual(log.map((line) => /test:\w+/.exec(line)[0]).sort(), ['test:one', 'test:three', 'test:two'])
    const stopped = await runTests([suite('test:stopped', 'scripts/three.test.mjs', ['--import', './scripts/stopped.mjs']), suite('test:three', 'scripts/three.test.mjs')], { root, jobs: 2, log: () => {} })
    assert.deepEqual(stopped.failed, ['test:stopped'])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('a suite that is red beside others runs once more alone, and that run decides', async () => {
  const root = fixture({
    'package.json': { scripts: {} },
    // red the first time it runs, green after: what a clock of a few seconds does on a busy machine
    'scripts/crowded.test.mjs': "import { test } from 'node:test'\nimport assert from 'node:assert'\nimport { existsSync, writeFileSync } from 'node:fs'\ntest('crowded', () => { const before = existsSync('ran.here'); writeFileSync('ran.here', ''); assert.ok(before) })\n",
    'scripts/broken.test.mjs': "import { test } from 'node:test'\nimport assert from 'node:assert'\ntest('broken', () => assert.equal(1, 2))\n",
    'scripts/fine.test.mjs': "import { test } from 'node:test'\ntest('fine', () => {})\n",
  })
  try {
    const log = []
    const suite = (name) => ({ suite: `test:${name}`, flags: [], file: `scripts/${name}.test.mjs` })
    const { failed } = await runTests([suite('crowded'), suite('broken'), suite('fine')], { root, jobs: 3, log: (line) => log.push(line) })
    assert.deepEqual(failed, ['test:broken'], log.join('\n'))
    const said = log.join('\n')
    assert.match(said, /^FAIL test:crowded: /m, 'the first red run is told, not hidden')
    assert.match(said, /^ok {3}test:crowded \(again, alone\): /m)
    assert.match(said, /^changed-tests: test:crowded was red beside other suites and green alone: crowded$/m, 'the test keeps its name in the ship report')
    assert.match(said, /^FAIL test:broken \(again, alone\): /m)
    assert.ok(!/^changed-tests: test:broken/m.test(said))
    assert.ok(!/test:fine \(again/.test(said), 'a green suite runs once')
    // one suite at a time is already alone: a red one is red, with no second try
    rmSync(join(root, 'ran.here'))
    assert.deepEqual((await runTests([suite('crowded'), suite('fine')], { root, jobs: 1, log: () => {} })).failed, ['test:crowded'])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('on this repo: a change to the rooms server core reaches its server tests; static-cache reaches the cache tests', () => {
  const rooms = files(selectTests({ changed: ['web/app/server/rooms/core.mjs'] }))
  for (const file of ['scripts/rooms-server.test.mjs', 'scripts/rooms-http.integration.test.mjs']) assert.ok(rooms.includes(file), file)
  const cache = files(selectTests({ changed: ['web/app/server/launch/static-cache.mjs'] }))
  for (const file of ['scripts/launch-hardening.test.mjs', 'scripts/fonts-css-hash.test.mjs']) assert.ok(cache.includes(file), file)
})
