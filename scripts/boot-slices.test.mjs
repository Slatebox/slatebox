// The app's start in slices (public pages TBT, 2026-12-11): imports/api/client/boot-slices.mjs, the warm list
// (imports/api/client/boot-warm.mjs) and the entry that runs them (web/app/client/boot.js). Lighthouse on a phone profile
// put /courses, /library and an item's page at TBT 0.8 s, most of it one task: Meteor evaluating every module of the app
// inside the bundle's own script. The same modules now run a few at a time, and Meteor's start waits for the last.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { SLICE_MS, asMainModule, browserPause, missingModule, oneTaskEach, runInSlices } from '../web/app/imports/api/client/boot-slices.mjs'
import { BOOT_WARM } from '../web/app/imports/api/client/boot-warm.mjs'
import { BOOT_BUDGET, blockingTime, layoutShift, overBudget } from './boot-tbt-budget.mjs'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '../web/app')
const read = (path) => readFileSync(join(app, path), 'utf8')

// A clock that each step moves on by what it costs, and a pause that is counted.
function harness(costs = []) {
  let at = 0
  const slices = [[]]
  return {
    now: () => at,
    pause: async () => { slices.push([]) },
    step: (i, cost = costs[i] ?? 1) => () => { at += cost; slices.at(-1).push(i) },
    slices,
  }
}

test('steps run in order, a few to a slice, and the app last in a slice of its own', async () => {
  const h = harness([3, 3, 3, 3, 3, 3, 3])
  const order = []
  const steps = [0, 1, 2, 3, 4, 5, 6].map((i) => () => { h.step(i)(); order.push(i) })
  const result = await runInSlices(steps, () => { order.push('main'); h.slices.at(-1).push('main'); return 'exports' }, { now: h.now, pause: h.pause, budget: 8 })
  assert.equal(result, 'exports')
  assert.deepEqual(order, [0, 1, 2, 3, 4, 5, 6, 'main'])
  // 8 ms a slice: three 3 ms steps reach it, then the thread goes back to the browser
  assert.deepEqual(h.slices, [[0, 1, 2], [3, 4, 5], [6], ['main']])
})

test('the first slice runs at once, inside the script that loads the app; nothing waits for a timer', () => {
  const h = harness()
  const ran = []
  runInSlices([() => ran.push(1), () => ran.push(2)], () => ran.push('main'), { now: h.now, pause: h.pause })
  assert.deepEqual(ran, [1, 2])
  assert.equal(SLICE_MS, 8)
})

test('a page nobody sees yet, or a browser with no way to pause, starts at once', async () => {
  for (const options of [{ pause: null }, { pause: async () => { throw new Error('no pause for a hidden page') }, hidden: () => true }]) {
    const h = harness([20, 20, 20])
    const ran = []
    const done = runInSlices([0, 1, 2].map((i) => () => { h.step(i)(); ran.push(i) }), () => { ran.push('main'); return 1 }, { now: h.now, ...options })
    assert.deepEqual(ran, [0, 1, 2, 'main'], 'all of it in the same task')
    assert.equal(await done, 1)
  }
})

test('a module this build no longer has is skipped; any other error stops the start, as it always did', async () => {
  const missing = Object.assign(new Error("Cannot find module '/node_modules/gone/index.js'"), { code: 'MODULE_NOT_FOUND' })
  assert.ok(missingModule(missing, '/node_modules/gone/index.js'))
  assert.ok(missingModule(new Error("Cannot find module '/imports/old.js'"), '/imports/old.js'))
  // a missing module named inside a module that is there is that module's own error
  assert.ok(!missingModule(new Error("Cannot find module 'left-pad'"), '/imports/ui/Thing.jsx'))
  assert.ok(!missingModule(new TypeError('x is not a function'), '/imports/ui/Thing.jsx'))

  const ran = []
  const ok = await runInSlices([() => { throw missing }, () => ran.push('next')], () => 'main', { ids: ['/node_modules/gone/index.js', '/x'] })
  assert.equal(ok, 'main')
  assert.deepEqual(ran, ['next'])

  let mainRan = false
  await assert.rejects(runInSlices([() => { throw new TypeError('broken module') }], () => { mainRan = true }, { ids: ['/imports/ui/Thing.jsx'] }), /broken module/)
  assert.equal(mainRan, false)
})

test('the pause is a task of its own: scheduler.yield, else a MessageChannel message, never a timer', async () => {
  const yielded = []
  const withYield = browserPause({ scheduler: { yield: async () => { yielded.push(1) } }, setTimeout: () => assert.fail('timer') })
  await withYield()
  assert.deepEqual(yielded, [1])
  const viaChannel = browserPause({ MessageChannel, setTimeout: () => assert.fail('timer') })
  await viaChannel()
  assert.equal(browserPause({}), null)
})

// Meteor's loader (core-runtime load-js-image.js) waits for an eager module whose exports carry an own
// `__reifyAsyncModule` and a `then` (checkAsyncModule), and runs Meteor.startup only after it settles.
const checkAsyncModule = (exports) => Boolean(exports && typeof exports === 'object' && Object.prototype.hasOwnProperty.call(exports, '__reifyAsyncModule') && typeof exports.then === 'function')

test('the entry exports the start as a module Meteor waits for', async () => {
  const start = asMainModule(Promise.resolve('main exports'))
  assert.ok(checkAsyncModule(start))
  assert.equal(Object.keys(start).length, 0, 'not enumerable')
  assert.equal(await start, 'main exports')
  // the installed Meteor still waits that way (where this machine has it)
  const root = join(homedir(), '.meteor/packages/core-runtime')
  const release = read('.meteor/release').trim()
  if (existsSync(root) && /^METEOR@3\./.test(release)) {
    const versions = readdirSync(root).filter((v) => /^\d/.test(v) && existsSync(join(root, v, 'web.browser/load-js-image.js')))
    for (const v of versions) {
      const loader = readFileSync(join(root, v, 'web.browser/load-js-image.js'), 'utf8')
      assert.match(loader, /hasOwn\.call\(exports, '__reifyAsyncModule'\)/, `core-runtime ${v} checks __reifyAsyncModule`)
      assert.match(loader, /exports\.then\(function \(exports\)/, `core-runtime ${v} waits on the main module`)
      assert.match(loader, /waitUntilAllLoaded/, `core-runtime ${v}: Meteor.startup waits for the loader`)
    }
  }
})

test('client/boot.js is the entry: the build pin and the engine stylesheet first, the warm list, then client/main.jsx', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.meteor.mainModule.client, 'client/boot.js')
  const boot = read('client/boot.js')
  const order = ["require('./arch-pin')", "require('slateboxjs/dist/slateboxjs.css')", "require('../imports/api/client/boot-slices.mjs')", "require('../imports/api/client/boot-warm.mjs')", "() => require('./main.jsx')"]
  let at = -1
  for (const part of order) {
    const found = boot.indexOf(part)
    assert.ok(found > at, `${part} in order in client/boot.js`)
    at = found
  }
  // plain CommonJS: its exports are the start itself
  assert.doesNotMatch(boot, /^\s*(import|export)\s/m)
  assert.match(boot, /module\.exports = asMainModule\(runInSlices\(/)
  // client/main.jsx still pins the build first and loads the engine's stylesheet before the app's
  const main = read('client/main.jsx').split('\n').filter((line) => /^import /.test(line))
  assert.deepEqual(main.slice(0, 2), ["import './arch-pin'", "import 'slateboxjs/dist/slateboxjs.css'"])
})

// What client/main.jsx reaches by static imports (as scripts/client-lazy-modules.test.mjs walks it).
const extensions = ['', '.js', '.jsx', '.mjs', '.ts', '.tsx', '/index.js', '/index.jsx']
// the app's browser field (./imports/ui/router.js is router.browser.js in a browser)
const browserField = Object.fromEntries(Object.entries(JSON.parse(read('package.json')).browser || {}).map(([from, to]) => [join(app, from), join(app, to)]))
const fileOf = (base) => {
  const found = extensions.map((ext) => base + ext).find((path) => existsSync(path) && statSync(path).isFile())
  return browserField[found] ?? found
}
function reach(entry) {
  const files = new Set()
  const styles = new Set()
  const queue = [entry]
  while (queue.length) {
    const at = queue.pop()
    if (files.has(at)) continue
    files.add(at)
    const source = readFileSync(at, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const [, spec] of source.matchAll(/^\s*(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gm)) {
      if (spec.endsWith('.css')) { styles.add(spec); continue }
      if (!spec.startsWith('.') && !spec.startsWith('/imports/')) continue
      const found = fileOf(spec.startsWith('/') ? join(app, spec) : join(dirname(at), spec))
      if (found && /\.(m?js|jsx|tsx?)$/.test(found)) queue.push(found)
    }
  }
  return { files, styles }
}

test('the warm list: modules client/main.jsx loads anyway, in its order, none bringing a stylesheet or the shell early', () => {
  assert.ok(BOOT_WARM.length >= 40, 'the costly modules are named')
  assert.equal(new Set(BOOT_WARM).size, BOOT_WARM.length, 'each once')
  const shell = reach(join(app, 'client/main.jsx'))
  const ownIds = BOOT_WARM.filter((id) => !id.startsWith('/node_modules/'))
  assert.ok(ownIds.length >= 10)
  for (const id of BOOT_WARM) {
    assert.match(id, /^\/(node_modules|imports)\//, `${id}: an absolute module id`)
    assert.doesNotMatch(id, /\.(css|json|html)$/, `${id} is code`)
    assert.doesNotMatch(id, /^\/node_modules\/meteor\//, `${id}: Meteor's packages load before the app`)
  }
  for (const id of ownIds) {
    const path = join(app, id)
    assert.ok(existsSync(path), `${id} exists`)
    assert.ok(shell.files.has(path), `${id} is reached by client/main.jsx (warming it adds nothing to the first load)`)
    const below = reach(path)
    assert.deepEqual([...below.styles], [], `${id} brings a stylesheet: warmed early, it would change the order of the page's styles`)
    for (const shellPart of ['imports/ui/Main.jsx', 'imports/ui/App.jsx', 'imports/ui/SBRoutes.jsx', 'client/main.jsx']) {
      assert.ok(!below.files.has(join(app, shellPart)), `${id} reaches ${shellPart}`)
    }
  }
  // where the app's packages are installed, every package module named is there too
  if (existsSync(join(app, 'node_modules/react-dom/package.json'))) {
    for (const id of BOOT_WARM.filter((x) => x.startsWith('/node_modules/'))) assert.ok(existsSync(join(app, id)), `${id} is installed`)
  }
})

// The budget, counted without a browser: each warmed module costs what it cost in the profile the list was made from
// (at most 26 ms at 4x CPU, about 7 ms on a laptop), so no slice of the start runs much past SLICE_MS on a laptop, and
// on a phone (4x) none reaches the 50 ms + one module a long task blocks for. scripts/boot-tbt-budget.mjs measures it
// in a browser against a running build.
test('no slice of the start is a long task: at most the budget plus one module', async () => {
  const laptopMs = BOOT_WARM.map((id) => (/growth\.mjs$/.test(id) ? 6.6 : /InputBase|AccountMenu|confirm\/index|atoms|models/.test(id) ? 2.7 : 1.2))
  let at = 0
  const slices = [0]
  await runInSlices(laptopMs.map((cost) => () => { at += cost; slices[slices.length - 1] += cost }), () => {}, {
    now: () => at, pause: async () => { slices.push(0) }, budget: SLICE_MS,
  })
  const longest = Math.max(...slices)
  assert.ok(longest <= SLICE_MS + Math.max(...laptopMs), `longest slice ${longest} ms`)
  assert.ok(longest * 4 < 50 + 4 * Math.max(...laptopMs), 'on a phone, under a long task plus one module')
  assert.ok(slices.length >= 10, `the start is spread over ${slices.length} slices`)
})

test('the browser budget adds up as Lighthouse does: time past 50 ms per long task, the worst window of shifts', () => {
  assert.deepEqual(BOOT_BUDGET, { tbtMs: 300, cls: 0.1 })
  assert.equal(blockingTime([{ duration: 600 }, { duration: 49 }, { duration: 80 }]), 580)
  assert.equal(blockingTime([]), 0)
  // two windows (a gap over 1 s): the larger counts; a shift after input never does
  assert.equal(layoutShift([{ startTime: 100, value: 0.05 }, { startTime: 600, value: 0.04 }, { startTime: 3000, value: 0.06 }, { startTime: 3100, value: 0.5, hadRecentInput: true }]), 0.09)
  assert.deepEqual(overBudget({ tbtMs: 300, cls: 0.1 }), [])
  assert.deepEqual(overBudget({ tbtMs: 820, cls: 0.111 }), ['TBT 820 ms > 300 ms', 'CLS 0.111 > 0.1'])
})

test('library pictures draw one at a time, each in a task of its own', async () => {
  const log = []
  const run = oneTaskEach(async () => { log.push('pause') })
  const a = run(() => { log.push('a'); return 1 })
  const b = run(() => { log.push('b'); throw new Error('b failed') })
  const c = run(() => { log.push('c'); return 3 })
  assert.equal(await a, 1)
  await assert.rejects(b, /b failed/)
  assert.equal(await c, 3, 'a failed picture never stops the next')
  assert.deepEqual(log, ['pause', 'a', 'pause', 'b', 'pause', 'c'])
  const still = readFileSync(join(app, 'imports/ui/components/library/gallery/LibraryStill.jsx'), 'utf8')
  assert.match(still, /const inTurn = oneTaskEach\(\)/)
  assert.match(still, /still = await inTurn\(\(\) => \(gone \? null : drawStill\(el, slate\)\)\)/)
})
