// /new's start stays in small steps (2026-12-22). Three tasks held a phone's main thread for about 0.3 s, all of them code
// being evaluated: the start page's own chunk in one go, @mui/system's index as one step of the start, and the enterprise
// chunk's first modules in the task its answer arrived in. Each now runs in slices. A browser measures the time
// (scripts/boot-tbt-budget.mjs); these count what one step runs, so the work cannot creep back into one step unseen.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInSlices } from '../web/app/imports/api/client/boot-slices.mjs'
import { BOOT_WARM } from '../web/app/imports/api/client/boot-warm.mjs'
import { chunkTurns, isStylesheet, warmOrder } from '../web/app/imports/api/client/sliced-import.mjs'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '../web/app')
const read = (path) => readFileSync(join(app, path), 'utf8')

// The static imports of a module, as the browser build resolves them (a package by its "module" field, else "main").
const ENDS = ['', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.json', '/index.js', '/index.jsx', '/index.mjs']
const fileAt = (base) => ENDS.map((end) => base + end).find((path) => existsSync(path) && statSync(path).isFile()) ?? null
function packageFile(spec) {
  const [, name, rest] = /^((?:@[^/]+\/)?[^/]+)(?:\/(.*))?$/.exec(spec) ?? []
  const root = name && join(app, 'node_modules', name)
  if (!root || !existsSync(join(root, 'package.json'))) return null
  const at = rest ? join(root, rest) : root
  if (rest && fileAt(at) && !existsSync(join(at, 'package.json'))) return fileAt(at)
  if (!existsSync(join(at, 'package.json'))) return null
  const meta = JSON.parse(readFileSync(join(at, 'package.json'), 'utf8'))
  return fileAt(join(at, meta.module || meta.main || 'index.js'))
}
const known = new Map()
function importsOf(file) {
  if (known.has(file)) return known.get(file)
  const found = []
  if (/\.(m?jsx?|cjs|tsx?)$/.test(file)) {
    const source = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const m of source.matchAll(/^\s*(?:import|export)\s*(?:[^'";]*?\s*from\s*)?['"]([^'"]+)['"]/gm)) {
      const spec = m[1]
      const to = spec.startsWith('.') ? fileAt(resolve(dirname(file), spec)) : spec.startsWith('/') ? fileAt(join(app, spec)) : packageFile(spec)
      if (to && !found.includes(to)) found.push(to)
    }
  }
  known.set(file, found)
  return found
}
/** What requiring `file` evaluates now: itself and whatever it imports that has not run (`ran`, added to). */
function evaluates(file, ran) {
  const now = []
  const stack = [file]
  while (stack.length) {
    const at = stack.pop()
    if (ran.has(at)) continue
    ran.add(at)
    now.push(at)
    stack.push(...importsOf(at))
  }
  return now
}
/** How many modules each step of the start evaluates, in order. */
function steps(list) {
  const ran = new Set()
  return list.map((id) => ({ id, modules: evaluates(join(app, id), ran).length }))
}


test('no step of the start runs more than about a hundred modules: @mui/system\'s index comes in parts', () => {
  const all = steps(BOOT_WARM)
  assert.ok(all.reduce((sum, step) => sum + step.modules, 0) > 400, 'the walk reaches the packages')
  // (measured: 241 modules in one step were 21-24 ms of a laptop, 95 of a phone; the largest step is 110 small ones now)
  assert.deepEqual(all.filter((step) => step.modules > 130), [], 'name the parts of this module before it in boot-warm.mjs')
  // the list without the parts is over: the walk sees the step they were made for
  const parts = BOOT_WARM.slice(BOOT_WARM.indexOf('/node_modules/@mui/styled-engine/index.js'), BOOT_WARM.indexOf('/node_modules/@mui/system/esm/index.js'))
  assert.equal(parts.length, 6)
  assert.ok(Math.max(...steps(BOOT_WARM.filter((id) => !parts.includes(id))).map((step) => step.modules)) > 200)
})

test('the start page\'s own code runs in slices: every module of its chunk but the page itself is a step of its own', () => {
  const ran = new Set()
  evaluates(join(app, 'client/main.jsx'), ran)
  const page = join(app, 'imports/ui/pages/FirstSlate.jsx')
  const chunk = evaluates(page, new Set(ran))
  assert.ok(chunk.length > 60 && !ran.has(page), `the walk reaches the chunk (${chunk.length} modules)`)
  const order = warmOrder(Object.fromEntries(chunk.map((file) => [file, { deps: importsOf(file) }])), page, (from, to) => to)
  assert.deepEqual(chunk.filter((file) => !order.includes(file)).map((file) => file.slice(app.length)), ['/imports/ui/pages/FirstSlate.jsx'],
    'a stylesheet or a cycle through the page leaves its modules to run in one go')
  assert.ok(!chunk.some(isStylesheet))
})

test('/new waits for those slices before it draws the start page, and sends someone signed out to sign in without them', () => {
  const main = read('client/main.jsx')
  assert.match(main, /const startPageParts = \(\) => \{ startParts \?\?= slicedImport\(module, '\.\.\/imports\/ui\/pages\/FirstSlate', \(\) => import\('\.\.\/imports\/ui\/pages\/FirstSlate'\), \{ pauseFirst: true \}\); return startParts \}/)
  const entry = main.slice(main.indexOf('function CreationEntry('), main.indexOf('function ServerPageHandOff('))
  assert.match(entry, /if \(route === 'first' && \(mayStart \|\| Meteor\.userId\(\) \|\| Meteor\.loggingIn\(\)\)\) use\(startPageParts\(\)\)\n\s+return <GuestStartGate>/)
  // the same rule as the gate's own (GuestStartGate.jsx): whoever it sends away waits for nothing
  assert.match(read('imports/ui/components/GuestStartGate.jsx'), /if \(!userId && !loggingIn && !mayStart\) return <Navigate/)
})

test('the start page\'s first modules run in a task of their own, never in the one its answer arrives in', async () => {
  const log = []
  const graph = { '/page.jsx': ['/a.mjs', '/b.mjs'], '/a.mjs': [], '/b.mjs': [] }
  const pauses = []
  const before = Object.getOwnPropertyNames(globalThis).includes('window') ? globalThis.window : undefined
  const packages = globalThis.Package
  const install = () => {}
  install.fetch = async () => {}
  globalThis.Package = { modules: { meteorInstall: install } }
  globalThis.window = { scheduler: { yield: () => new Promise((resolve) => { pauses.push(resolve) }) } }
  try {
    const { slicedImport } = await import('../web/app/imports/api/client/sliced-import-meteor.js')
    const mod = {
      prefetch: async () => {
        await install.fetch(Object.fromEntries(Object.entries(graph).map(([id, deps]) => [id, { deps, module: { resolve: (spec) => spec } }])))
        return '/page.jsx'
      },
      require: (id) => log.push(id),
    }
    const page = slicedImport(mod, './page', async () => { log.push('import'); return 'page' }, { pauseFirst: true })
    await new Promise((resolve) => { setTimeout(resolve, 5) })
    assert.deepEqual(log, [], 'fetched and installed; nothing has run')
    assert.equal(pauses.length, 1, 'the thread is given back first')
    pauses.shift()()
    await new Promise((resolve) => { setTimeout(resolve, 5) })
    assert.deepEqual(log, ['/a.mjs', '/b.mjs'])
    pauses.shift()()
    assert.equal(await page, 'page')
    assert.deepEqual(log, ['/a.mjs', '/b.mjs', 'import'])
  } finally {
    if (before === undefined) delete globalThis.window; else globalThis.window = before
    globalThis.Package = packages
  }
})

test('the enterprise chunk stands aside while a page\'s own modules run, then goes on; a page that fails holds nothing', async () => {
  const log = []
  const turns = chunkTurns()
  let at = 0
  const pause = () => new Promise((resolve) => { setImmediate(resolve) })
  const step = (name) => () => { at += 10; log.push(name) }
  const options = { now: () => at, budget: 8, pauseFirst: true }
  const behind = runInSlices(['e1', 'e2', 'e3'].map(step), () => log.push('enterprise'), { ...options, pause: turns.behind(pause, async () => { log.push('drawn') }) })
  while (log.length < 1) await pause()
  const page = turns.first(() => runInSlices(['p1', 'p2', 'p3', 'p4'].map(step), () => { log.push('page'); return 'page' }, { ...options, pause }))
  assert.equal(await page, 'page')
  await behind
  const own = log.slice(log.indexOf('p1'), log.indexOf('page') + 1)
  assert.deepEqual(own, ['p1', 'p2', 'p3', 'p4', 'page'], 'nothing of the other chunk in between')
  assert.deepEqual(log.filter((name) => !own.includes(name)), ['e1', 'drawn', 'e2', 'e3', 'enterprise'], 'it goes on once the page has drawn')
  await assert.rejects(turns.first(async () => { throw new Error('gone') }), /gone/)
  const late = await Promise.race([turns.behind(pause)().then(() => 'on'), new Promise((resolve) => { setTimeout(resolve, 500, 'held') })])
  assert.equal(late, 'on')
  const glue = read('imports/api/client/sliced-import-meteor.js')
  assert.match(glue, /const AFTER_THE_PAGE = '\/enterprise\/client'/)
  assert.match(glue, /id === AFTER_THE_PAGE\s+\? runInSlices\(steps, last, \{ now, pause: turns\.behind\(pause, settled\), hidden, ids, pauseFirst: true \}\)/)
  assert.match(read('client/enterprise.js'), /slicedImport\(module, '\/enterprise\/client'/)
})
