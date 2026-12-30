// The ship preflight's test selection (scripts/changed-tests.mjs, posture-1213 coverage P2-5).
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { foldersRead, nodeSuites, redLines, runTests, selectTests } from './changed-tests.mjs'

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

test('the app\'s own checks are chosen as well: by what they import, by what they read, and when they changed; red when they end with an error', async () => {
  const root = fixture({
    'package.json': { scripts: { 'test:a': 'node --test scripts/a.test.mjs' } },
    'scripts/a.test.mjs': '',
    'web/app/package.json': { scripts: {
      'test:caption': 'node scripts/test-caption.mjs', 'test:frame': 'node scripts/test-frame.mjs', 'test:gone': 'node scripts/test-gone.mjs',
      'test:service:live': 'node scripts/test-service.mjs', 'eval:model': 'node scripts/eval-model.mjs', start: 'meteor run',
    } },
    'web/app/scripts/test-caption.mjs': "import assert from 'node:assert/strict'\nimport plan from '../imports/ui/plan.mjs'\nassert.equal(plan, 'First idea')\n",
    'web/app/scripts/test-frame.mjs': "import { readFileSync } from 'node:fs'\nreadFileSync(new URL('../imports/ui/Frame.jsx', import.meta.url), 'utf8')\n",
    'web/app/scripts/test-service.mjs': "import '../imports/ui/plan.mjs'\n",
    'web/app/scripts/eval-model.mjs': "import '../imports/ui/plan.mjs'\n",
    'web/app/imports/ui/plan.mjs': "export { words as default } from './words.mjs'\n",
    'web/app/imports/ui/words.mjs': "export const words = 'First idea — with 1 related note'\n",
    'web/app/imports/ui/Frame.jsx': '',
  })
  try {
    assert.deepEqual(nodeSuites(root).map(({ name }) => name), ['test:a', 'web:test:caption', 'web:test:frame'])
    const chosen = selectTests({ root, changed: ['web/app/imports/ui/words.mjs'] })
    assert.deepEqual(chosen, [{ suite: 'web:test:caption', flags: [], file: 'web/app/scripts/test-caption.mjs', why: 'imports web/app/imports/ui/words.mjs' }])
    assert.deepEqual(files(selectTests({ root, changed: ['web/app/imports/ui/Frame.jsx'] })), ['web/app/scripts/test-frame.mjs'])
    assert.deepEqual(files(selectTests({ root, changed: ['web/app/scripts/test-frame.mjs'] })), ['web/app/scripts/test-frame.mjs'])
    assert.deepEqual((await runTests(chosen, { root, log: () => {} })).failed, ['web:test:caption'])
    writeFileSync(join(root, 'web/app/imports/ui/words.mjs'), "export const words = 'First idea'\n")
    assert.deepEqual((await runTests(chosen, { root, log: () => {} })).failed, [])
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

test('a change reaches the tests that read its folder, by the folders their text and their helpers name', () => {
  const root = fixture({
    'package.json': { scripts: { 'test:r': 'node --test scripts/*.test.mjs' } },
    // from the root, from web/app, from its own place, as a glob with braces, through a helper, through git
    'scripts/root.test.mjs': "const FOLDERS = ['web/app/server', 'enterprise']\nfor (const name of readdirSync(join(root, dir))) {}\n",
    'scripts/app.test.mjs': "const walk = (dir) => readdirSync(join(app, dir))\nwalk('imports/ui')\n",
    'scripts/own.test.mjs': "readdirSync(new URL('../web/app/private/icons/', import.meta.url))\n",
    'scripts/glob.test.mjs': "globSync('web/app/{imports,client}/**/*.{js,jsx}', { cwd: root })\n",
    'scripts/helped.test.mjs': "import { every } from './lib/every.mjs'\n",
    'scripts/lib/every.mjs': "export const every = () => readdirSync('enterprise/recipes')\n",
    'scripts/git.test.mjs': "execFileSync('git', ['ls-files', 'web/app/client'], { cwd: root })\n",
    // which folder cannot be told: '.' and '..' name no folder of the repo
    'scripts/untold.test.mjs': "for (const name of readdirSync(new URL('..', import.meta.url))) if (name !== '.') {}\n",
    // names a folder and lists none
    'scripts/plain.test.mjs': "const place = 'web/app/server'\n",
    'web/app/server/a.js': '', 'web/app/imports/ui/A.jsx': '', 'web/app/imports/api/b.js': '', 'web/app/client/c.js': '',
    'web/app/private/icons/x.svg': '', 'enterprise/recipes/r.mjs': '',
  })
  try {
    const reached = (...changed) => files(selectTests({ root, changed })).map((file) => file.slice('scripts/'.length, -'.test.mjs'.length))
    // files no test has heard of: new ones
    assert.deepEqual(reached('web/app/server/teams/new.js'), ['root', 'untold'])
    assert.deepEqual(reached('web/app/imports/ui/New.jsx'), ['app', 'glob', 'untold'])
    assert.deepEqual(reached('web/app/imports/api/new.js'), ['glob', 'untold'])
    assert.deepEqual(reached('web/app/client/new.js'), ['git', 'glob', 'untold'])
    assert.deepEqual(reached('enterprise/recipes/new.mjs'), ['helped', 'root', 'untold'])
    // of any kind: a folder's pictures, templates and texts count too
    assert.deepEqual(reached('web/app/private/icons/new.svg'), ['own', 'untold'])
    assert.deepEqual(reached('web/app/server-notes/new.js'), ['untold'], 'a folder is not the start of another one\'s name')
    assert.deepEqual(reached(), [])
    const why = Object.fromEntries(selectTests({ root, changed: ['web/app/server/teams/new.js'] }).map((t) => [t.file, t.why]))
    assert.deepEqual(why, { 'scripts/root.test.mjs': 'reads the folder web/app/server', 'scripts/untold.test.mjs': 'reads folders its text does not name' })
    assert.equal(foldersRead('scripts/plain.test.mjs', { root }), null)
    assert.deepEqual([...foldersRead('scripts/untold.test.mjs', { root })], [])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('a folder outside the repo is not one a test reads, and any doubt is a yes', () => {
  const listing = (...lines) => `${lines.join('\n')}\n`
  const root = fixture({
    'package.json': { scripts: { 'test:r': 'node --test scripts/*.test.mjs' } },
    // a helper that looks for a program in the home folder; a parameter of the same name further down says nothing about it
    'scripts/finds.mjs': listing('export function find() {', "  const tools = join(homedir(), '.meteor/tools')", '  for (const version of readdirSync(tools)) {',
      '    const dir = join(tools, version)', '    for (const one of existsSync(dir) ? readdirSync(dir) : []) return one', '  }', '}', 'export async function stop(child, dir) {', '  rmSync(dir)', '}'),
    'scripts/database.test.mjs': "import { find } from './finds.mjs'\nconst reads = 'web/app/server'\n",
    'scripts/temporary.test.mjs': listing("const dir = mkdtempSync(join(tmpdir(), 'a-'))", "readdirSync(dir)", "const app = 'web/app/server'"),
    'scripts/awaited.test.mjs': listing("const dir = await mkdtemp(join(tmpdir(), 'a-'))", "await readdir(dir)", "const app = 'web/app/server'"),
    'scripts/package.test.mjs': listing("const dist = new URL('../web/app/node_modules/engine/dist/', import.meta.url)", "readdirSync(dist).map((name) => 'web/app/server')"),
    // what is done with the names afterwards says nothing about the folder
    'scripts/filtered.test.mjs': "readdirSync(join(root, 'web/app/server')).filter((name) => !name.includes('node_modules'))\n",
    // the temporary folder of another block, a parameter, a let: each can be any folder
    'scripts/block.test.mjs': listing("const dir = join(root, 'web/app/server')", 'function other() {', "  const dir = mkdtempSync('a-')", '}', 'readdirSync(dir)'),
    'scripts/given.test.mjs': listing("const dir = mkdtempSync('a-')", 'const walk = (dir) => readdirSync(dir)', "walk('web/app/server')"),
    'scripts/later.test.mjs': listing("let dir = mkdtempSync('a-')", "dir = 'web/app/server'", 'readdirSync(dir)'),
    // a test in a folder of its own that lists that folder names no path
    'scripts/kept/own.test.mjs': listing('const here = dirname(fileURLToPath(import.meta.url))', 'readdirSync(here)'),
    'web/app/server/a.js': '', 'scripts/kept/a.json': '',
  })
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { 'test:r': 'node --test scripts/*.test.mjs scripts/kept/own.test.mjs' } }))
    const reached = (path) => files(selectTests({ root, changed: [path] })).map((file) => file.slice('scripts/'.length, -'.test.mjs'.length))
    assert.deepEqual(reached('web/app/server/new.js'), ['block', 'filtered', 'given', 'later'])
    assert.deepEqual(reached('scripts/kept/new.txt'), ['kept/own'])
    for (const name of ['database', 'temporary', 'awaited', 'package']) assert.equal(foldersRead(`scripts/${name}.test.mjs`, { root }), null, name)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('a test that reads every file of a kind says so, and a change to one of them reaches it', () => {
  const root = repo()
  try {
    writeFileSync(join(root, 'scripts/sub/d.test.mjs'), '// reads every file with: Meteor.methods(\n')
    writeFileSync(join(root, 'web/app/server/methods/users.js'), 'Meteor.methods({})\n')
    const by = (file) => selectTests({ root, changed: [file] }).find((test) => test.file === 'scripts/sub/d.test.mjs')?.why
    assert.equal(by('web/app/server/methods/users.js'), 'reads every file with Meteor.methods( (web/app/server/methods/users.js)')
    assert.equal(by('web/app/server/meteor.js'), undefined)
  } finally { rmSync(root, { recursive: true, force: true }) }
  // on this repo: a new Meteor method in an old file runs the coverage gate before the ship, not after it
  assert.ok(selectTests({ changed: ['web/app/server/methods/colors.js'] }).some((test) => test.file === 'scripts/agent-coverage.test.mjs'))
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

test('a test file that runs over its limit is ended with everything it started and is red by name, never green', { timeout: 60_000 }, async () => {
  const root = fixture({
    'package.json': { scripts: {} },
    // passes its one test, then never ends: a child it started (a database that never answered) keeps it open
    'scripts/stuck.test.mjs': "import { test } from 'node:test'\nimport { spawn } from 'node:child_process'\nimport { writeFileSync } from 'node:fs'\nconst child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })\nwriteFileSync('child.pid', String(child.pid))\ntest('passes, then hangs', () => {})\n",
    'scripts/fine.test.mjs': "import { test } from 'node:test'\ntest('fine', () => {})\n",
  })
  try {
    const log = []
    const started = Date.now()
    const suite = (file) => ({ suite: 'test:held', flags: [], file })
    const { failed } = await runTests([suite('scripts/stuck.test.mjs'), suite('scripts/fine.test.mjs')], { root, jobs: 1, fileLimitMs: 3000, log: (line) => log.push(line) })
    assert.ok(Date.now() - started < 30_000, 'the run ended soon after the limit')
    assert.deepEqual(failed, ['test:held'], log.join('\n'))
    const said = log.join('\n')
    // the suite goes on and says how it went: its counts, not a run that was stopped
    assert.match(said, /^FAIL test:held: 2 file\(s\), \d+ passed, \d+ failed/m)
    assert.match(said, /scripts\/stuck\.test\.mjs ran over its limit \(3 s\) and was ended/)
    const pid = Number(readFileSync(join(root, 'child.pid'), 'utf8'))
    let alive = true
    for (let i = 0; i < 50 && alive; i++) { try { process.kill(pid, 0); await new Promise((r) => setTimeout(r, 100)) } catch { alive = false } }
    assert.equal(alive, false, 'the child it started was ended with it')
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

test('which test is red stands first, however much the suite prints, and all it printed is kept', async () => {
  const root = fixture({
    'package.json': { scripts: {} },
    'scripts/loud.test.mjs': "import { test } from 'node:test'\nimport assert from 'node:assert'\nfor (let i = 0; i < 60; i += 1) { console.log('Error: Not implemented: getContext ' + i); console.error('Error: Too many images ' + i) }\n"
      + "test('fine', () => {})\nfor (let i = 0; i < 45; i += 1) test('red number ' + i, () => assert.equal(i, -1))\ntest('the one they look for', () => assert.equal('was this', 'wanted that'))\n",
    'kept/old.log': 'three weeks old',
    'kept/mine.txt': 'not a log',
  })
  const old = Date.now() / 1000 - 21 * 86_400
  for (const name of ['old.log', 'mine.txt']) utimesSync(join(root, 'kept', name), old, old)
  try {
    const log = []
    const { failed, red } = await runTests([{ suite: 'test:loud', flags: [], file: 'scripts/loud.test.mjs' }], { root, keep: join(root, 'kept'), log: (line) => log.push(line) })
    assert.deepEqual(failed, ['test:loud'])
    assert.equal(red['test:loud'].length, 46)
    assert.ok(red['test:loud'].includes('the one they look for'))
    const lines = log[1].split('\n').map((line) => line.trim())
    assert.deepEqual(lines.slice(0, 46), red['test:loud'].map((name) => `✖ ${name}`), 'every red name, once, before anything else')
    assert.equal(lines.length, 46 + 40 + 1)
    assert.match(lines[46], /AssertionError/, 'then what they said, before the noise')
    const kept = /^all it printed: (.+)$/.exec(lines.at(-1))[1]
    const whole = readFileSync(kept, 'utf8')
    assert.ok(whole.includes('getContext 59') && whole.includes('Too many images 59') && whole.includes('wanted that'))
    assert.deepEqual(readdirSync(join(root, 'kept')).map((name) => join(root, 'kept', name)).sort(), [kept, join(root, 'kept/mine.txt')].sort(), 'an old one is gone, what is no log stays')
    // a run that never came to its tests has no such names: what it said is shown, and a file ended over its limit is one
    assert.deepEqual(redLines({ stderr: 'Error: cannot start\nplain' }), { names: [], lines: ['Error: cannot start'] })
    assert.deepEqual(redLines({ over: ['scripts/stuck.test.mjs ran over its limit'] }).lines, ['✖ scripts/stuck.test.mjs ran over its limit'])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('on this repo: a change to the rooms server core reaches its server tests; static-cache reaches the cache tests', () => {
  const rooms = files(selectTests({ changed: ['web/app/server/rooms/core.mjs'] }))
  for (const file of ['scripts/rooms-server.test.mjs', 'scripts/rooms-http.integration.test.mjs']) assert.ok(rooms.includes(file), file)
  const cache = files(selectTests({ changed: ['web/app/server/launch/static-cache.mjs'] }))
  for (const file of ['scripts/launch-hardening.test.mjs', 'scripts/fonts-css-hash.test.mjs']) assert.ok(cache.includes(file), file)
})

test('on this repo: a change to the automatic plan of a presentation reaches the app\'s own check of its captions', () => {
  const reached = files(selectTests({ changed: ['web/app/imports/ui/components/presentations/presentationPlan.mjs'] }))
  for (const file of ['web/app/scripts/test-presentation-fallback.mjs', 'scripts/presentation-plan.test.mjs']) assert.ok(reached.includes(file), file)
})

test('on this repo: a new file reaches the rules kept over every file of its folder', () => {
  const reached = (path) => files(selectTests({ changed: [path] }))
  const server = reached('web/app/server/teams/a-new-file.js')
  for (const file of ['scripts/server-timers.test.mjs', 'scripts/module-name-case.test.mjs', 'scripts/no-import-meta-server.test.mjs', 'scripts/db-scans.test.mjs']) assert.ok(server.includes(file), file)
  assert.ok(reached('enterprise/server/a-new-file.js').includes('scripts/server-timers.test.mjs'))
  assert.ok(reached('web/app/imports/ui/components/A-new-file.jsx').includes('scripts/dialog-button-order.test.mjs'))
  // tests that only look for a database to start read no folder of the repo; those always chosen stay few
  assert.equal(foldersRead('scripts/audit-store.test.mjs'), null)
  assert.ok(reached('a-new-folder/a-new-file.txt').length <= 6, reached('a-new-folder/a-new-file.txt').join(', '))
})
