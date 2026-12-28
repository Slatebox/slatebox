// The app's start in slices (public pages TBT, 2026-12-11): imports/api/client/boot-slices.mjs, the warm list
// (imports/api/client/boot-warm.mjs) and the entry that runs them (web/app/client/boot.js). Lighthouse on a phone profile
// put /courses, /library and an item's page at TBT 0.8 s, most of it one task: Meteor evaluating every module of the app
// inside the bundle's own script. The same modules now run a few at a time, and Meteor's start waits for the last.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { builtinModules, createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { SLICE_MS, asMainModule, browserPause, missingModule, oneTaskEach, runInSlices } from '../web/app/imports/api/client/boot-slices.mjs'
import { BOOT_WARM } from '../web/app/imports/api/client/boot-warm.mjs'
import { BOOT_BUDGET, SERVER_PAGES, blockingTime, largestPaintReasons, layoutShift, middle, overBudget } from './boot-tbt-budget.mjs'
import { importInSlices, isStylesheet, warmOrder } from '../web/app/imports/api/client/sliced-import.mjs'
import { IN_TURNS, nextShown, shownNow } from '../web/app/imports/api/client/in-turns.mjs'
import { BUNDLE_LOADER, PAGEHIDE_FOR_UNLOAD, bundleAfterPaint, bundleTag } from '../web/app/server/first-load/bundle-after-paint.mjs'
import { firstPaintOf } from './public-paint-budget.mjs'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '../web/app')
const repo = resolve(app, '../..')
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

// r9 /new TBT (2026-12-14): the bundle's own script (Meteor's packages and the module table) was already /new's longest
// task, and the start's first slice ran inside it too (its budget and one module more: about 30 ms of a phone's 290).
// The app's start pauses first: nothing of it runs in the script's task; it all still runs, in order.
test('the app\'s start pauses before its first slice: nothing runs in the bundle script\'s own task', async () => {
  const h = harness([2, 2, 2])
  const ran = []
  const done = runInSlices([0, 1, 2].map((i) => () => { h.step(i)(); ran.push(i) }), () => { ran.push('main'); return 'exports' }, { now: h.now, pause: h.pause, budget: 8, pauseFirst: true })
  assert.deepEqual(ran, [], 'nothing in the caller\'s task')
  assert.equal(await done, 'exports')
  assert.deepEqual(ran, [0, 1, 2, 'main'])
  assert.deepEqual(h.slices, [[], [0, 1, 2], []], 'a pause, then the slices as before (the app in a task of its own)')
  // a page nobody sees yet still starts at once
  const hidden = []
  runInSlices([() => hidden.push(1)], () => hidden.push('main'), { now: h.now, pause: h.pause, hidden: () => true, pauseFirst: true })
  assert.deepEqual(hidden, [1, 'main'])
  // the app's entry asks for it
  assert.match(read('client/boot.js'), /ids: BOOT_WARM, pauseFirst: true \}/)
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
  // every package module named is installed in the app (the paths are the app bundle's, so they are read from
  // web/app/node_modules only: a react-dom found further up is another copy, and proves nothing about the app)
  assert.equal(appPackageDir('react-dom'), join(appModules(), 'react-dom'), 'react-dom resolves outside web/app/node_modules: run npm ci in web/app')
  for (const id of BOOT_WARM.filter((x) => x.startsWith('/node_modules/'))) assert.ok(existsSync(join(app, id)), `${id} is installed (run npm ci in web/app)`)
})

// The app's node_modules (its real path), and the directory of a package as the app resolves it, or null.
function appModules() {
  try {
    return realpathSync(join(app, 'node_modules'))
  } catch {
    return join(app, 'node_modules')
  }
}
function appPackageDir(name) {
  try {
    return dirname(createRequire(join(app, 'package.json')).resolve(`${name}/package.json`))
  } catch {
    return null
  }
}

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
  // three runs, the middle one counts: one lucky run no longer passes a page
  assert.equal(middle([412, 230, 424]), 412)
  assert.equal(middle([0.002, 0.2, 0.002]), 0.002)
  assert.equal(middle([5, 1]), 1)
  assert.equal(middle([]), 0)
  const cli = readFileSync(join(repo, 'scripts/boot-tbt-budget.mjs'), 'utf8')
  assert.match(cli, /for \(let i = 0; i < 3; i \+= 1\) runs\.push\(await measure\(browser, origin \+ path\)\)/)
  assert.match(cli, /const counted = \{ tbtMs: middle\(runs\.map\(\(r\) => r\.tbtMs\)\), cls: middle\(runs\.map\(\(r\) => r\.cls\)\), lcpMs: /)
  // the largest paint's time counts only when every run measured one (a budget with lcpMs fails a run without)
  assert.match(cli, /lcpMs: lcps\.length === runs\.length \? middle\(lcps\) : null \}/)
})

test('the browser budget fails a page served with its words whose largest paint ends up the app\'s (/new LCP, 2026-12-13)', () => {
  const server = { startTime: 190, from: 'server', label: 'h1#sb-new-title' }
  const app = { startTime: 814, from: 'app', label: 'h1' }
  // as Lighthouse saw /new on TEST: the question, then the app's heading drawn larger after the script
  assert.deepEqual(largestPaintReasons([server, app], { serverPage: true }), ["largest paint is the app's h1 at 814 ms, not the server's words"])
  assert.deepEqual(largestPaintReasons([{ startTime: 120, from: 'app', label: 'p#sb-boot-line' }, server], { serverPage: true }), [], 'the splash first, the words last')
  // a page that showed no words of its own (a returning visitor's /new): the app's paint is all there is
  assert.deepEqual(largestPaintReasons([app], { serverPage: false }), [])
  assert.deepEqual(largestPaintReasons([], { serverPage: true }), [])
  // r12 walk D (2026-12-14): /new?probe=1 served the question and kept it hidden, so the app's heading was the LCP (9.4 s)
  assert.deepEqual(largestPaintReasons([app], { serverPage: false, served: true }), ["the server's words were served but stayed hidden, so the largest paint is the app's h1 at 814 ms"])
  assert.deepEqual(largestPaintReasons([server], { serverPage: true, served: true }), [])
  const cli = readFileSync(join(repo, 'scripts/boot-tbt-budget.mjs'), 'utf8')
  assert.match(cli, /window\.__boot\.served = Boolean\(words\)/)
  assert.match(cli, /largestPaintReasons\(seen\.paints, \{ serverPage: seen\.serverPage, served: seen\.served \}\)/)
  assert.match(cli, /observe\(\{ type: 'largest-contentful-paint', buffered: true \}\)/)
  // a slate's shell is the server's words too (canvas phone LCP, 2026-12-14)
  assert.deepEqual([...SERVER_PAGES], ['sb-ssr', 'sb-new', 'sb-canvas', 'sb-draw', 'sb-auth'])
  assert.match(cli, /from: el\?\.closest\?\.\(selector\) \? 'server' : 'app'/)
  assert.match(cli, /\}, SERVER_SELECTOR\)/)
  assert.match(cli, /document\.getElementById\('sb-ssr'\) \|\| document\.getElementById\('sb-new'\) \|\| document\.getElementById\('sb-canvas'\)/)
  assert.match(cli, /const paint = \[\.\.\.new Set\(runs\.flatMap\(\(r\) => r\.paint\)\)\]\n\s+if \(paint\.length\) reasons\.push\(\.\.\.paint\)/, 'any run whose largest paint is the app\'s fails the page')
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
  assert.match(still, /still = await inTurn\(\(\) => \(gone \? null : drawStill\(el, slate, \{ slice: STILL_SLICE, frame: stepPicture\(body\)\?\.frame \}\)\)\)/)
  assert.match(still, /export const STILL_SLICE = 2\n/)
})

test('a library picture asks the engine for two notes a slice (a line is ~13 ms at 4x CPU), and the engine cuts a big slate that way', async () => {
  // public pages TBT 4 (2026-12-13): at 24 notes a slice, one slice of a slate with lines was a 0.1-0.25 s task.
  const { STILL_SLICE } = { STILL_SLICE: Number(/export const STILL_SLICE = (\d+)\n/.exec(read('imports/ui/components/library/gallery/LibraryStill.jsx'))[1]) }
  assert.ok(STILL_SLICE >= 1 && STILL_SLICE <= 3, `a picture draws at most 3 notes a task (STILL_SLICE ${STILL_SLICE})`)
  // The engine's renderStill({ slice }) loads stillSlices(slate, slice) one after another, yielding between them.
  const { stillSlices, yieldToPage } = await import('slateboxjs/boards/still')
  assert.equal(typeof yieldToPage, 'function')
  const nodes = Array.from({ length: 60 }, (_, i) => ({ options: { id: 'n' + i }, relationships: { associations: i ? [{ parent: { id: 'n0' }, child: { id: 'n' + i } }] : [] } }))
  const slices = stillSlices({ options: { name: 'big' }, nodes }, 24)
  assert.ok(slices.length >= 3, 'a 60-note slate is at least three slices of 24')
  assert.ok(slices.every((piece) => piece.nodes.length <= 24))
  assert.equal(new Set(slices.flatMap((piece) => piece.nodes.map((node) => node.options.id))).size, 60, 'every note is in a slice')
  assert.equal(slices[0].options?.name, 'big', 'the first slice carries the slate options')
  assert.equal(stillSlices({ options: {}, nodes: nodes.slice(0, 10) }, 24).length, 1, 'a small slate stays one slice')
  const pairs = stillSlices({ options: { name: 'big' }, nodes }, STILL_SLICE)
  assert.ok(pairs.every((piece) => piece.nodes.length <= STILL_SLICE))
  assert.equal(new Set(pairs.flatMap((piece) => piece.nodes.map((node) => node.options.id))).size, 60, 'every note is in a slice at the app\'s size too')
})

test('every library still is drawn by LibraryStill (renderStill in slices): My library, the review queue and the publish dialog too', () => {
  const preview = read('imports/ui/components/library/LibraryPreview.jsx')
  assert.match(preview, /import LibraryStill from '\.\/gallery\/LibraryStill'/)
  assert.match(preview, /<LibraryStill itemId=\{[^}]+\}[^>]*content=\{shown\}/)
  assert.doesNotMatch(preview, /import SnapSlate|<SnapSlate/, 'no whole interactive canvas drawn in one go for a picture')
  assert.match(preview, /structuredClone\(loaded\)/, 'the slate being published is copied, never drawn in place')
  for (const page of ['pages/MyLibrary.jsx', 'pages/LibraryReview.jsx', 'components/library/PublishDialog.jsx']) assert.match(read('imports/ui/' + page), /<LibraryPreview /, page)
  assert.match(read('imports/ui/components/library/gallery/LibraryCard.jsx'), /<LibraryStill /)
  assert.match(read('imports/ui/pages/LibraryItem.jsx'), /<LibraryStill /)
})

// The @mui/material barrel (its index) evaluates every MUI component the app has not run yet: on /new that was 0.13 s of
// one 0.2 s task at 4x CPU, the first-run page's chunk importing { Box, Button, ... } from '@mui/material'. The first
// page and the public pages import each component by its own path (public pages TBT 4, 2026-12-13).
function staticReach(entries) {
  const exts = ['', '.js', '.jsx', '.mjs', '/index.js', '/index.jsx', '/index.mjs']
  const resolveLocal = (from, spec) => {
    if (!spec.startsWith('.') && !spec.startsWith('/')) return null
    const base = spec.startsWith('/') ? join(app, spec) : resolve(dirname(from), spec)
    for (const ext of exts) if (existsSync(base + ext) && statSync(base + ext).isFile()) return base + ext
    return null
  }
  const seen = new Set()
  const stack = entries.map((entry) => join(app, entry))
  while (stack.length) {
    const file = stack.pop()
    if (seen.has(file)) continue
    seen.add(file)
    const src = readFileSync(file, 'utf8')
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g)) {
      const to = resolveLocal(file, m[1] || m[2])
      if (to) stack.push(to)
    }
  }
  return [...seen]
}

test('the first page and the public pages never import the @mui/material barrel', () => {
  const entries = ['client/main.jsx', 'imports/ui/pages/FirstSlate.jsx', 'imports/ui/pages/Library.jsx', 'imports/ui/pages/LibraryItem.jsx', 'imports/ui/pages/Courses.jsx', 'imports/ui/pages/CoursePlayer.jsx']
  const reached = staticReach(entries)
  assert.ok(reached.length > 150, `the walk reaches the pages' files (${reached.length})`)
  assert.ok(reached.some((file) => file.endsWith('components/ConversationPanel.jsx')), 'the first page reaches the conversation panel')
  const barrel = reached.filter((file) => /from\s+['"]@mui\/material['"]/.test(readFileSync(file, 'utf8'))).map((file) => file.slice(app.length + 1))
  assert.deepEqual(barrel, [], 'import each component from @mui/material/<Name>')
})

// ---------- A page's chunk and the enterprise chunk evaluated in slices (public pages TBT 3, 2026-12-12) ----------
// imports/api/client/sliced-import.mjs (the order and the fallbacks) and sliced-import-meteor.js (Meteor's fetch hook).
// After the start ran in slices, what still blocked a phone for long on /courses, /library and a course page was each
// chunk evaluated in one go: the page's own (about 0.2 s at 4x CPU) and, once the page had drawn, the enterprise chunk
// (0.45-0.55 s, 625 modules, 342 of them Node's crypto polyfill for one hash nobody in a browser calls).

// A small module system that evaluates as Meteor's does: a module's imports first, in the order it names them (each
// once), then its own body. `graph` maps an id to the ids it imports; evaluation order is recorded.
function moduleSystem(graph) {
  const done = new Set()
  const order = []
  const require = (id) => {
    if (done.has(id)) return id
    done.add(id) // a cycle sees the module as started, as reify's live bindings do
    for (const dep of graph[id] || []) require(dep)
    order.push(id)
    return id
  }
  return { require, order }
}
// What Meteor hands its fetch hook for a chunk: every module fetched, with the specs it imports ('./x' style here)
const fetchedOf = (graph, only = Object.keys(graph)) => Object.fromEntries(only.map((id) => [id, { deps: (graph[id] || []).map((dep) => `spec:${dep}`) }]))
const resolveSpec = (from, spec) => spec.replace(/^spec:/, '')

test('a chunk is warmed in the order the import would run it: imports first, in order, the entry left for the import', () => {
  const graph = {
    '/page.jsx': ['/node_modules/react/index.js', '/card.jsx', '/model.mjs', '/hero.jsx'],
    '/card.jsx': ['/model.mjs', '/copy.mjs', '/node_modules/@mui/material/Box/index.js'],
    '/model.mjs': ['/copy.mjs', '/rules.mjs'],
    '/rules.mjs': [],
    '/copy.mjs': ['/data/package.json'],
    '/hero.jsx': ['/node_modules/@mui/material/Box/index.js', '/art.mjs'],
    '/art.mjs': [],
    '/data/package.json': [],
    '/node_modules/@mui/material/Box/index.js': [],
  }
  // react is part of the app already: not fetched with the chunk
  const order = warmOrder(fetchedOf(graph), '/page.jsx', resolveSpec)
  assert.deepEqual(order, ['/data/package.json', '/copy.mjs', '/rules.mjs', '/model.mjs', '/node_modules/@mui/material/Box/index.js', '/card.jsx', '/art.mjs', '/hero.jsx'])
  // warming then importing runs every module in exactly the order the plain import does, one module a step
  const plain = moduleSystem(graph)
  plain.require('/node_modules/react/index.js') // the app's own, evaluated before
  plain.require('/page.jsx')
  const sliced = moduleSystem(graph)
  sliced.require('/node_modules/react/index.js')
  for (const id of order) {
    const before = sliced.order.length
    sliced.require(id)
    assert.deepEqual(sliced.order.slice(before), [id], `warming ${id} runs ${id} alone`)
  }
  sliced.require('/page.jsx')
  assert.deepEqual(sliced.order, plain.order)
})

test('a cycle is warmed by the module the import enters it by; a stylesheet and whatever reaches it are left to the import', () => {
  const graph = {
    '/enterprise/client/index.jsx': ['/a.jsx', '/b.jsx', '/model.mjs', '/c.mjs'],
    '/a.jsx': ['/a.css', '/leaf.mjs'],
    '/b.jsx': ['/a.jsx', '/other.mjs'],
    '/model.mjs': ['/rules.mjs'],
    '/rules.mjs': ['/model.mjs', '/other.mjs'], // a cycle: warmed by rules.mjs, it would be entered at the wrong end
    '/c.mjs': ['/c.json', '/model.mjs'],
    '/a.css': [], '/leaf.mjs': [], '/other.mjs': [], '/c.json': [],
  }
  const order = warmOrder(fetchedOf(graph), '/enterprise/client/index.jsx', resolveSpec)
  // the cycle is warmed by model.mjs, the module the import enters it by, once other.mjs (which rules.mjs imports) has run
  assert.deepEqual(order, ['/leaf.mjs', '/other.mjs', '/model.mjs', '/c.json', '/c.mjs'])
  const sliced = moduleSystem(graph)
  for (const id of order.slice(0, 2)) sliced.require(id)
  sliced.require('/model.mjs')
  assert.deepEqual(sliced.order, ['/leaf.mjs', '/other.mjs', '/rules.mjs', '/model.mjs'], 'the cycle in the import\'s own order')
  assert.ok(isStylesheet('/x.css') && isStylesheet('/x.scss') && !isStylesheet('/x.mjs'))
  // a root not in the fetch (already loaded): nothing to warm; an import a module names that Meteor cannot resolve: skipped
  assert.deepEqual(warmOrder(fetchedOf(graph), '/elsewhere.jsx', resolveSpec), [])
  assert.deepEqual(warmOrder({ '/r.jsx': { deps: ['./gone'] }, '/x.mjs': {} }, '/r.jsx', () => { throw new Error('missing') }), [])
  // a deep chain does not overflow the stack
  const deep = Object.fromEntries(Array.from({ length: 20000 }, (_, i) => [`/m${i}.mjs`, i < 19999 ? [`/m${i + 1}.mjs`] : []]))
  assert.equal(warmOrder(fetchedOf(deep), '/m0.mjs', resolveSpec).length, 19999)
})

const reaches = (graph, from, to) => {
  const seen = new Set([from]); const queue = [from]
  while (queue.length) { const at = queue.pop(); for (const dep of graph[at] || []) { if (dep === to) return true; if (!seen.has(dep)) { seen.add(dep); queue.push(dep) } } }
  return false
}

test('on 4,000 random module graphs: without cycles the import\'s exact order; with them, each step one module or one cycle, whole', () => {
  let seed = 12112026
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n }
  for (let round = 0; round < 4000; round += 1) {
    const acyclic = round % 2 === 0
    const size = 2 + rand(30)
    const ids = Array.from({ length: size }, (_, i) => (rand(12) === 0 && i > 0 ? `/m${i}.css` : `/m${i}.mjs`))
    const graph = Object.fromEntries(ids.map((id, i) => [id, id.endsWith('.css') ? [] : Array.from({ length: rand(5) }, () => {
      const j = acyclic ? i + 1 + rand(Math.max(1, size - i - 1)) : rand(size)
      return ids[Math.min(j, size - 1)]
    }).filter((dep) => dep !== id)]))
    // part of the app already, evaluated before, with all it imports (an app module never waits on a chunk)
    const loaded = []
    const load = (id) => { if (loaded.includes(id)) return; loaded.push(id); graph[id].forEach(load) }
    ids.filter((id, i) => i > 0 && rand(8) === 0).forEach(load)
    if (loaded.includes(ids[0])) continue
    const fetched = fetchedOf(graph, ids.filter((id) => !loaded.includes(id)))
    const plain = moduleSystem(graph)
    const sliced = moduleSystem(graph)
    for (const id of loaded) { plain.require(id); sliced.require(id) }
    plain.require(ids[0])
    const order = warmOrder(fetched, ids[0], resolveSpec)
    for (const id of order) {
      const before = sliced.order.length
      sliced.require(id)
      const step = sliced.order.slice(before)
      assert.equal(step.at(-1), id, `round ${round}: warming ${id} ends with ${id}`)
      assert.ok(!step.includes(ids[0]) && !step.some((m) => m.endsWith('.css')), `round ${round}: never the root or a stylesheet`)
      // whole: what each module of the step imports from outside the step had run before it
      for (const m of step) assert.ok(graph[m].every((dep) => step.includes(dep) || sliced.order.indexOf(dep) < before), `round ${round}: ${m} with an import not yet run`)
      // a step is one module, or one cycle whose every member reaches the others
      if (step.length > 1) for (const m of step) assert.ok(step.includes(id) && reaches(graph, m, id) && reaches(graph, id, m), `round ${round}: ${m} and ${id} in one cycle`)
    }
    sliced.require(ids[0])
    assert.deepEqual([...sliced.order].sort(), [...plain.order].sort(), `round ${round}: the same modules run`)
    if (acyclic && !ids.some((id) => id.endsWith('.css'))) assert.deepEqual(sliced.order, plain.order, `round ${round}: ${JSON.stringify(graph)}`)
  }
})

test('importInSlices: fetch without running, warm in slices, then the import; any doubt is the plain import', async () => {
  const log = []
  let watcher = null
  const graph = { '/p.jsx': ['/q.mjs', '/r.mjs'], '/q.mjs': [], '/r.mjs': [] }
  const result = await importInSlices({
    load: async () => { log.push('import'); return { default: 'Page' } },
    prefetch: async () => { watcher(fetchedOf(graph)); log.push('prefetched'); return '/p.jsx' },
    watch: (fn) => { watcher = fn; log.push('watch'); return () => { watcher = null; log.push('unwatch') } },
    require: (id) => log.push(`require ${id}`),
    resolve: resolveSpec,
    slices: async (steps, last, ids) => { log.push(`slices ${ids.join(',')}`); for (const step of steps) step(); return last() },
  })
  assert.deepEqual(result, { default: 'Page' })
  assert.deepEqual(log, ['watch', 'prefetched', 'unwatch', 'slices /q.mjs,/r.mjs', 'require /q.mjs', 'require /r.mjs', 'import'])

  // the plain import: no prefetch (no Meteor), a watch that cannot start, a prefetch that throws or fails, nothing new fetched
  const plain = async (options) => {
    let imported = 0
    const value = await importInSlices({ load: async () => { imported += 1; return 'ns' }, require: () => assert.fail('nothing warmed'), slices: async () => assert.fail('no slices'), ...options })
    assert.equal(value, 'ns'); assert.equal(imported, 1)
  }
  const watch = () => () => {}
  await plain({})
  await plain({ prefetch: async () => '/p.jsx', watch: () => null })
  await plain({ prefetch: () => { throw new Error('no prefetch') }, watch })
  await plain({ prefetch: async () => { throw new Error('offline') }, watch })
  await plain({ prefetch: async () => '/p.jsx', watch }) // already fetched (a prefetch at start): nothing to warm
})

test('pages a link brings people to and the enterprise chunk import in slices; Meteor still hands its fetch hook what it needs', () => {
  const routes = read('imports/ui/SBRoutes.jsx')
  for (const page of ['Library', 'LibraryItem', 'Courses']) {
    assert.match(routes, new RegExp(`const ${page} = lazy\\(\\(\\) => slicedImport\\(module, '\\./pages/${page}', \\(\\) => import\\('\\./pages/${page}'\\)\\)\\)`), page)
  }
  assert.match(read('client/enterprise.js'), /load: \(\) => slicedImport\(module, '\/enterprise\/client', \(\) => import\('\/enterprise\/client'\)\)/)
  const glue = read('imports/api/client/sliced-import-meteor.js')
  assert.match(glue, /Package\?\.modules\?\.meteorInstall/)
  assert.match(glue, /return askAgain\(\(\) => original\.apply\(this, args\)\)/, 'every fetch passes through unchanged, and a lost one is asked again (chunk-retry.mjs)')
  // the installed Meteor (where this machine has it): prefetch hands fetch each module's deps and its module object,
  // answers the entry's absolute id, and dynamic-import sets the fetch hook on meteorInstall
  const root = join(homedir(), '.meteor/packages')
  for (const [pkg, file, patterns] of [
    ['modules-runtime', 'web.browser-legacy/packages/modules-runtime.js', [/deps: Object\.keys\(file\.deps\)/, /module: file\.module,/, /resolve\(toBeFetched && install\.fetch\(toBeFetched\)\)/, /return absChildId;/]],
    ['dynamic-import', 'web.browser/client.js', [/meteorInstall\.fetch = function \(ids\)/]],
  ]) {
    if (!existsSync(join(root, pkg))) continue
    for (const v of readdirSync(join(root, pkg)).filter((name) => /^\d/.test(name) && existsSync(join(root, pkg, name, file)))) {
      const source = readFileSync(join(root, pkg, v, file), 'utf8')
      for (const pattern of patterns) assert.match(source, pattern, `${pkg} ${v}: ${pattern}`)
    }
  }
})

// What the enterprise chunk reaches by static imports (enterprise/ names the app's files from its root, '/imports/…').
function reachAll(entry) {
  const files = new Set()
  const builtins = []
  const queue = [entry]
  while (queue.length) {
    const at = queue.pop()
    if (files.has(at)) continue
    files.add(at)
    const source = readFileSync(at, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const [, spec] of source.matchAll(/^\s*(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gm)) {
      if (spec.startsWith('node:') || builtinModules.includes(spec.split('/')[0])) { builtins.push(`${at.replace(repo + '/', '')} → ${spec}`); continue }
      if (!spec.startsWith('.') && !spec.startsWith('/imports/') && !spec.startsWith('/enterprise/')) continue
      const found = fileOf(spec.startsWith('/') ? join(app, spec) : join(dirname(at), spec)) ?? fileOf(spec.startsWith('/enterprise/') ? join(repo, spec) : '')
      if (found && /\.(m?js|jsx|tsx?)$/.test(found)) queue.push(found)
    }
  }
  return { files, builtins }
}

test('the enterprise chunk names no Node module: in a browser build each brings its polyfill (crypto alone was 342 modules)', () => {
  const entry = join(repo, 'enterprise/client/index.jsx')
  if (!existsSync(entry)) return // an MIT-only checkout
  const { files, builtins } = reachAll(entry)
  assert.ok(files.size > 100, `the walk reaches the chunk (${files.size} files)`)
  assert.ok(files.has(join(repo, 'enterprise/recipes/_shared/render-input.mjs')), 'the recipe catalog reaches the render input check')
  assert.deepEqual(builtins, [])
  // text.mjs keeps its hashes (servers only) and still offers https, from the module the browser loads
  const text = readFileSync(join(repo, 'enterprise/recipes/_shared/text.mjs'), 'utf8')
  assert.match(text, /import \{ createHash \} from 'node:crypto'/)
  assert.match(text, /export \{ https \} from '\.\/https\.mjs'/)
  assert.ok(!files.has(join(repo, 'enterprise/recipes/_shared/text.mjs')))
})

// ---------- The page first, then the app (server/first-load/bundle-after-paint.mjs) ----------
// Lighthouse put /library and a course page at LCP 0.8-1.5 s on one run and 4.4 s on the next: when the bundle was in
// before the first paint, the browser ran it first, and the simulation charged its whole download to the paint. A
// deferred script did not help (already in, it runs as soon as the page is parsed, still before the first paint).

// The loader run against a small document: tags, readyState, frames and timers under the test's control.
function loaderDocument({ readyState = 'loading', visibility = 'visible', frames = true } = {}) {
  const appended = []
  const listeners = {}
  const timers = []
  const rafs = []
  const removed = []
  const parent = { removeChild: (el) => removed.push(el.getAttribute('src')) }
  const tags = [
    { attrs: { src: '/abc.js?meteor_js_resource=true', integrity: 'sha512-S1', crossorigin: 'anonymous' } },
    { attrs: { src: '/def.js?meteor_js_resource=true' } },
  ].map((t) => ({ parentNode: parent, getAttribute: (name) => t.attrs[name] ?? null }))
  const document = {
    readyState,
    visibilityState: visibility,
    documentElement: { hasAttribute: () => false }, // (a page that holds the app back: draw-page.test.mjs)
    querySelectorAll: (selector) => (selector === 'script[data-sb-bundle]' ? tags : []),
    createElement: () => ({}),
    addEventListener: (type, fn) => { listeners[type] = fn },
    body: { appendChild: (el) => appended.push(el) },
  }
  const scope = { document, setTimeout: (fn, ms) => timers.push({ fn, ms }), ...(frames ? { requestAnimationFrame: (fn) => rafs.push(fn) } : {}) }
  const code = BUNDLE_LOADER.replace(/^<script>|<\/script>$/g, '')
  // eslint-disable-next-line no-new-func
  new Function(...Object.keys(scope), code)(...Object.values(scope))
  return { appended, removed, listeners, timers, rafs, document }
}

test('the page names its bundle in inert tags, and the loader asks for it once the page has painted, in order', () => {
  const js = Object.freeze([{ url: '/abc.js?meteor_js_resource=true', sri: 'S1' }, { url: '/def.js?meteor_js_resource=true' }])
  const data = { js, dynamicBody: '<main id="sb-ssr"><h1>Library</h1></main>', bundledJsCssUrlRewriteHook: (url) => `https://cdn.example${url}`, sriMode: 'anonymous' }
  assert.equal(bundleAfterPaint(data, 'web.browser'), true)
  assert.deepEqual(data.js, [], 'Meteor writes no tag that runs before the first paint')
  assert.equal(js.length, 2, "the build's own list is left as it was (it is shared by every request)")
  assert.ok(data.dynamicBody.startsWith('<main id="sb-ssr"><h1>Library</h1></main>'), 'after the served page')
  assert.deepEqual(data.dynamicBody.match(/<script type="text\/plain"[^>]*><\/script>/g), [
    '<script type="text/plain" data-sb-bundle src="https://cdn.example/abc.js?meteor_js_resource=true" integrity="sha512-S1" crossorigin="anonymous"></script>',
    '<script type="text/plain" data-sb-bundle src="https://cdn.example/def.js?meteor_js_resource=true"></script>',
  ])
  assert.ok(data.dynamicBody.trimEnd().endsWith(BUNDLE_LOADER), 'the loader last')
  // the ship's check and the warm-up still read the bundle's address in the page (src="/<hash>.js…")
  assert.match(data.dynamicBody, /src="https:\/\/cdn\.example\/abc\.js\?meteor_js_resource=true"/)
  // the legacy build too; Cordova (loads from the device), an empty list and no data are left alone
  const legacy = { js: [{ url: '/l.js?meteor_js_resource=true' }] }
  assert.equal(bundleAfterPaint(legacy, 'web.browser.legacy'), true)
  assert.match(legacy.dynamicBody, /<script type="text\/plain" data-sb-bundle src="\/l\.js\?meteor_js_resource=true"><\/script>/)
  const cordova = { js: [{ url: '/c.js' }] }
  assert.equal(bundleAfterPaint(cordova, 'web.cordova'), false)
  assert.equal(cordova.js.length, 1)
  assert.equal(bundleAfterPaint({ js: [] }, 'web.browser'), false)
  assert.equal(bundleAfterPaint(null, 'web.browser'), false)
  // an attribute can never be broken out of
  assert.equal(bundleTag({ url: '/x.js?a=1&b="2"' }), '<script type="text/plain" data-sb-bundle src="/x.js?a=1&amp;b=&quot;2&quot;"></script>')
  // the served page: nothing that runs waits in front of the first paint (public-paint-budget's reading)
  const page = `<!DOCTYPE html><html><head><link rel="stylesheet" href="/app.css?meteor_css_resource=true"></head><body>${data.dynamicBody}<script type="text/javascript">__meteor_runtime_config__ = {}</script></body></html>`
  assert.deepEqual(firstPaintOf(page).blocking, ['/app.css?meteor_css_resource=true'])
  const bare = `<!DOCTYPE html><html><head></head><body>${bundleTag({ url: '/abc.js' })}<script type="text/javascript" src="/plain.js"></script></body></html>`
  assert.deepEqual(firstPaintOf(bare).blocking, ['/plain.js'], 'the inert tag blocks nothing; a plain script still does')
})

// 'Permissions policy violation: unload is not allowed in this document.' on every page (r15 walk, PROD v2.43.0 and
// v2.44.0): SockJS, bundled in Meteor's socket-stream-client, adds an unload listener on window as the bundle loads.
// The loader turns that into a pagehide listener that runs only when the page really goes (not into the bfcache).
function fakeWindow() {
  const listeners = []
  const win = {}
  const proto = {
    addEventListener(type, fn, opts) { if (this !== win) throw new TypeError('Illegal invocation'); listeners.push({ type, fn, opts }) },
    removeEventListener(type, fn) { const i = listeners.findIndex((l) => l.type === type && l.fn === fn); if (i !== -1) listeners.splice(i, 1) },
  }
  Object.setPrototypeOf(win, proto)
  const fire = (type, event = {}) => listeners.filter((l) => l.type === type).forEach((l) => (typeof l.fn === 'function' ? l.fn.call(win, event) : l.fn.handleEvent(event)))
  return { win, listeners, fire }
}

test('the loader turns an unload listener on window into pagehide (not into the bfcache), before the bundle runs', () => {
  assert.ok(BUNDLE_LOADER.startsWith(`<script>${PAGEHIDE_FOR_UNLOAD}`), 'first in the loader: in place before any bundle file runs')
  const { win, listeners, fire } = fakeWindow()
  new Function('window', PAGEHIDE_FOR_UNLOAD)(win) // eslint-disable-line no-new-func
  const calls = []
  const sockjs = function (e) { calls.push(['fn', this === win, e.persisted]) }
  // SockJS's own call (utils/event.js attachEvent: global.addEventListener('unload', fn, false))
  win.addEventListener('unload', sockjs, false)
  win.addEventListener('unload', sockjs, false)
  assert.deepEqual(listeners.map((l) => l.type), ['pagehide'], 'no unload listener reaches the browser, and one stand-in per listener')
  fire('pagehide', { persisted: true })
  assert.deepEqual(calls, [], 'entering the back/forward cache is not leaving')
  fire('pagehide', { persisted: false })
  assert.deepEqual(calls, [['fn', true, false]])
  // a listener object, and removing one
  const obj = { handleEvent: (e) => calls.push(['obj', e.persisted]) }
  win.addEventListener('unload', obj)
  fire('pagehide', { persisted: false })
  assert.deepEqual(calls.slice(-2), [['fn', true, false], ['obj', false]])
  win.removeEventListener('unload', sockjs)
  win.removeEventListener('unload', obj)
  assert.deepEqual(listeners, [])
  // everything else is untouched: other types (pagehide, beforeunload, load) go straight through, with their options
  const other = () => {}
  win.addEventListener('beforeunload', other, true)
  win.addEventListener('pagehide', other)
  assert.deepEqual(listeners.map((l) => [l.type, l.fn === other, l.opts]), [['beforeunload', true, true], ['pagehide', true, undefined]])
  win.removeEventListener('pagehide', other)
  assert.deepEqual(listeners.map((l) => l.type), ['beforeunload'])
  // without a window (a worker, the server's tests) it does nothing
  assert.doesNotThrow(() => new Function('window', PAGEHIDE_FOR_UNLOAD)(undefined)) // eslint-disable-line no-new-func
  // as SockJS would add it before the shim (the page as it was): the browser gets 'unload'
  const bare = fakeWindow()
  bare.win.addEventListener('unload', sockjs, false)
  assert.deepEqual(bare.listeners.map((l) => l.type), ['unload'])
})

test('the loader: after the page is parsed and the next frame has painted; at once in a hidden tab; never twice', () => {
  // parsing: nothing yet; parsed: waits for a frame, then a task after it (the paint), then the scripts in order
  const doc = loaderDocument()
  assert.equal(doc.appended.length, 0)
  assert.equal(typeof doc.listeners.DOMContentLoaded, 'function', 'waits for the page (and Meteor\'s runtime config) to be parsed')
  doc.listeners.DOMContentLoaded()
  assert.equal(doc.appended.length, 0, 'not before the frame')
  assert.equal(doc.rafs.length, 1)
  doc.rafs[0]()
  assert.equal(doc.appended.length, 0, 'not inside the frame either: the paint comes first')
  const afterFrame = doc.timers.find((t) => t.ms === 0)
  afterFrame.fn()
  assert.deepEqual(doc.appended.map((s) => [s.src, s.async, s.integrity ?? null, s.crossOrigin ?? null]), [
    ['/abc.js?meteor_js_resource=true', false, 'sha512-S1', 'anonymous'],
    ['/def.js?meteor_js_resource=true', false, null, null],
  ])
  // each inert tag goes once its real script is in: the live page holds one tag per bundle file, as before (browser
  // checks count script[src*="/<hash>.js"])
  assert.deepEqual(doc.removed, ['/abc.js?meteor_js_resource=true', '/def.js?meteor_js_resource=true'])
  // the backstop timer (a frame that never comes) does not load the app a second time
  doc.timers.find((t) => t.ms === 1000).fn()
  assert.equal(doc.appended.length, 2)
  // a tab opened in the background has no frames: at once; so does a browser without requestAnimationFrame
  for (const options of [{ readyState: 'interactive', visibility: 'hidden' }, { readyState: 'complete', frames: false }]) {
    const quick = loaderDocument(options)
    assert.equal(quick.appended.length, 2, JSON.stringify(options))
  }
})

test('the server registers it for every page, before the routes start', () => {
  const main = read('server/main.js')
  assert.match(main, /import '\.\/first-load\/bundle-after-paint-meteor'/)
  assert.match(read('server/first-load/bundle-after-paint-meteor.js'), /WebAppInternals\.registerBoilerplateDataCallback\('slatebox\/bundle-after-paint', \(request, data, arch\) => bundleAfterPaint\(data, arch\)\)/)
  // Meteor's own template (where installed) still writes data.js as plain tags after dynamicBody
  const root = join(homedir(), '.meteor/packages/boilerplate-generator')
  if (existsSync(root)) {
    for (const v of readdirSync(root).filter((name) => existsSync(join(root, name, 'web.browser/template-web.browser.js')))) {
      const template = readFileSync(join(root, v, 'web.browser/template-web.browser.js'), 'utf8')
      assert.match(template, /\.\.\.\(js \|\| \[\]\)\.map\(file =>/, `boilerplate-generator ${v} writes data.js`)
    }
  }
})

// ---------- Long lists drawn a few at a time (imports/api/client/in-turns.mjs, imports/ui/common/useInTurns.js) ----------
// /library drew its first 25 cards in one commit (0.38 s at 4x CPU), /courses its 43 course cards.

test('a long list: the first screen at once, then a few more a turn, never fewer than were drawn', () => {
  assert.deepEqual(IN_TURNS, { first: 4, step: 4 })
  // the first draw: the first screen (or all of a short list); nothing before the list is here
  assert.equal(shownNow(0, 25), 4)
  assert.equal(shownNow(0, 3), 3)
  assert.equal(shownNow(0, 0), 0)
  assert.equal(shownNow(0, 7, { first: 2 }), 2)
  // turn by turn to the end, and a list that grows (Show more) goes on from where it was
  const turns = [shownNow(0, 25)]
  while (turns.at(-1) < 25) turns.push(nextShown(turns.at(-1), 25))
  assert.deepEqual(turns, [4, 8, 12, 16, 20, 24, 25])
  assert.equal(shownNow(25, 37), 25)
  assert.equal(nextShown(25, 37), 29)
  assert.equal(nextShown(5, 3), 3, 'a list that got shorter')
  assert.equal(nextShown(2, 9, 0), 3, 'always at least one more')
})

test('the library cards, the course shelves and a course page\'s lower part are drawn in turns', () => {
  const hook = read('imports/ui/common/useInTurns.js')
  assert.match(hook, /startTransition\(\(\) => setTurns\(/, 'each turn a transition React can pause')
  assert.match(hook, /pause\(\)\.then\(/, 'after the browser has had the thread back')
  assert.match(hook, /: total$/m, 'with no way to pause, all at once')
  const library = read('imports/ui/pages/Library.jsx')
  assert.match(library, /const cardsShown = useInTurns\(list\.items\.length, key\)/)
  assert.match(library, /list\.items\.slice\(0, cardsShown\)\.map\(item => <LibraryCard/)
  const courses = read('imports/ui/pages/Courses.jsx')
  assert.match(courses, /home && shelves\.slice\(0, shelvesShown\)\.map/)
  assert.match(courses, /\.slice\(0, cardsShown\)\.map\(\(course\) => <CourseCard/)
  const course = read('imports/ui/components/learn/coursePage/CoursePage.jsx')
  assert.match(course, /\{belowFold && <CourseKeepGoing item=\{item\} look=\{look\} \/>\}/)
  // the server's page still gives way only once the page has drawn its first screen
  assert.match(library, /useEffect\(\(\) => \{ if \(listed\) markPageDrawn\(\) \}, \[listed\]\)/)
  assert.match(courses, /useEffect\(\(\) => \{ if \(shown\) markPageDrawn\(\) \}, \[shown\]\)/)
})

test('a picture\'s engine chunks run in a task of their own, apart from the drawing (the canvas alone is 0.1 s at 4x)', () => {
  const render = read('imports/ui/components/workshop/boardRender.js')
  assert.match(render, /const apart = \(load\) => \(\) => load\(\)\.then\(\(module\) => \(pause \? pause\(\)\.then\(\(\) => module\) : module\)\)/)
  for (const loader of ['model', 'boards', 'nest', 'grid', 'axis', 'behaviour']) assert.match(render, new RegExp(`\\n  ${loader}: apart\\(\\(\\) => import\\(`), loader)
  // (the canvas brings the sticky note's own shape, in the same task)
  assert.match(render, /\n  Slate: apart\(\(\) => Promise\.all\(\[import\('slateboxjs'\), import\('\.\.\/\.\.\/\.\.\/api\/client\/stickyShape'\)\]\)\.then\(/)
})
