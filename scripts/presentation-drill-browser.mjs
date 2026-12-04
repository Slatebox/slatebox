// Drill stops in a real browser (course-slate A8): the compiled AI course split per era, and a plain presentation with
// a drill step, played by the live presenter's stack (liveDeckStack.mjs) on the real engine in Chrome. It checks, and
// saves pictures of:
//   - the drill into an era's slate and back out (mid-dive, mid-enter, landed, mid-exit, back on the door);
//   - no route change (the address, history and main-frame navigations are untouched);
//   - the era's JSON is fetched ahead (before its step) and only once for every trip;
//   - ten round trips leave no engine instance behind: heap snapshots after trip 1 and trip 10 hold the same number of
//     SVG roots, SVG elements and canvases, one layer stays in the page and __slateboxInstances holds one engine;
//   - a resume inside an era slate mounts only that slate and drills out to the overview it fetched ahead;
//   - reduced motion shows the next slate at once; a plain presentation drills into a note's slate and back.
// The engine logs debug objects on every note it draws; with an inspector attached (a heap snapshot needs one) Chrome
// keeps every logged object alive, which no visitor has. The page silences console.log/debug/info (errors still count).
//
//   node scripts/presentation-drill-browser.mjs            (SLATEBOX_SHOTS=<dir> keeps the pictures; ESBUILD=<bin>)
// Needs Chrome (Playwright's channel "chrome", or SLATEBOX_CHROMIUM) and an esbuild binary (ESBUILD, else the
// engine's own: slateboxjs/node_modules/.bin/esbuild, else npx esbuild).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse, slateOperations } from '../web/app/imports/api/common/learn/course-compile.mjs'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const APP = join(REPO, 'web/app')
const OUT = process.env.SLATEBOX_SHOTS || join(tmpdir(), 'presentation-drill')
mkdirSync(OUT, { recursive: true })
const WORK = join(OUT, '.harness')
mkdirSync(WORK, { recursive: true })

// ---- the course, compiled and split per era, as the slates the engine loads ----------------------------------------
const AI = LIBRARY_COURSES.find((e) => e.slug === 'ai-2010-2026')
const compiled = compileCourse(AI.script, { path: AI.steps, split: 'era' })
const draw = (slate) => {
  let doc = { options: { name: slate.title, description: '' }, nodes: [] }
  const ops = slateOperations(slate)
  for (let i = 0; i < ops.length; i += 50) doc = applyPlanToJSON(doc, { message: 'drill check', operations: ops.slice(i, i + 50) }, { userMessage: 'drill check', requireMatches: true }).slate
  if (slate.background) doc.options = { ...doc.options, containerStyle: { ...(doc.options.containerStyle || {}), backgroundColor: slate.background } }
  return doc
}
writeFileSync(join(WORK, 'course.json'), JSON.stringify({ root: compiled.tour.steps[0].slate, tour: compiled.tour, slates: Object.fromEntries(compiled.slates.map((s) => [s.key, draw(s)])) }))

// ---- the page --------------------------------------------------------------------------------------------------------
const presenters = join(APP, 'imports/ui/components/presentations')
writeFileSync(join(WORK, 'entry.mjs'), `
import { Slatebox } from 'slateboxjs'
import { mountPresentation } from ${JSON.stringify(join(presenters, 'liveDeckStack.mjs'))}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
window.drillHarness = {
  async course({ start = 0, reduced = false, latency = 150 } = {}) {
    window.player?.destroy()
    const data = window.courseData || (window.courseData = await (await fetch('course.json')).json())
    window.loads = []; window.steps = []
    window.player = await mountPresentation({
      host: document.getElementById('host'), Slatebox, deck: data.tour, slateJSON: structuredClone(data.slates[data.root]), reduced, start,
      loadSlate: async (key) => { window.loads.push(key); await wait(latency); return structuredClone(data.slates[key]) },
      onStep: (e) => window.steps.push({ index: e.index, flying: e.flying }),
    })
    await window.player.goTo(start, { instant: true })
  },
  async plain() {
    window.player?.destroy()
    const note = (id, text, x, y, w, h, bg) => ({ options: { id, text, xPos: x, yPos: y, width: w, height: h, vectorPath: 'roundedrectangle', backgroundColor: bg, foregroundColor: '#ffffff', fontSize: 28 }, relationships: { associations: [] } })
    const slates = {
      platform: { options: { name: 'Platform', containerStyle: { backgroundColor: '#f6f3ea' } }, nodes: [note('api', 'API service', 0, 0, 360, 200, '#2b6cb0'), note('db', 'Database', 560, 0, 360, 200, '#2f855a'), note('web', 'Web app', 280, -320, 360, 200, '#805ad5')] },
      apiInside: { options: { name: 'API internals', containerStyle: { backgroundColor: '#e8f0fb' } }, nodes: [note('auth', 'Auth', 0, 0, 320, 180, '#1a365d'), note('routes', 'Routes', 420, 0, 320, 180, '#2c5282'), note('jobs', 'Jobs', 210, 260, 320, 180, '#2a4365')] },
    }
    const step = (box, extra = {}) => ({ layout: 'group', box, lit: 'all', own: [], hide: [], camera: { fill: 0.8, roll: 0 }, reveal: 'fade', duration: 3200, kicker: '', narrative: '', nodeIds: [], ...extra })
    const deck = { version: 5, style: null, decor: [], stack: { root: 'platform' }, steps: [
      step({ x: 0, y: -320, width: 920, height: 520 }), step({ x: 0, y: 0, width: 360, height: 200 }),
      step({ x: 0, y: 0, width: 740, height: 440 }, { slate: 'apiInside', via: 'drill', drill: { from: 'platform', to: 'apiInside', note: 'api' } }),
      step({ x: 560, y: 0, width: 360, height: 200 }),
    ] }
    window.loads = []; window.steps = []
    window.player = await mountPresentation({
      host: document.getElementById('host'), Slatebox, deck, slateJSON: slates.platform,
      loadSlate: async (key) => { window.loads.push(key); await wait(100); return structuredClone(slates[key]) },
    })
    await window.player.goTo(0, { instant: true })
  },
}
window.harnessReady = true
`)
writeFileSync(join(WORK, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Drill stops</title><link rel="icon" href="data:,"><style>html,body{margin:0;height:100%;background:#111}#host{position:fixed;inset:0;overflow:hidden}</style></head><body><div id="host"></div><script type="module" src="entry.js"></script></body></html>')
const engineDir = realpathSync(join(APP, 'node_modules/slateboxjs'))
const esbuild = process.env.ESBUILD || [join(REPO, 'node_modules/.bin/esbuild'), join(engineDir, 'node_modules/.bin/esbuild')].find((p) => existsSync(p))
const bundleArgs = ['entry.mjs', '--bundle', '--format=esm', '--outfile=entry.js', '--log-level=warning']
const env = { ...process.env, NODE_PATH: join(APP, 'node_modules') }
if (esbuild) execFileSync(esbuild, bundleArgs, { cwd: WORK, env, stdio: 'inherit' })
else execFileSync('npx', ['--yes', 'esbuild', ...bundleArgs], { cwd: WORK, env, stdio: 'inherit' })

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' }
const server = createServer((req, res) => {
  const path = join(WORK, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html')
  if (!path.startsWith(WORK) || !existsSync(path)) { res.writeHead(404); res.end(); return }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' })
  res.end(readFileSync(path))
}).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const origin = `http://127.0.0.1:${server.address().port}`

// ---- the checks -------------------------------------------------------------------------------------------------------
const launch = process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : { channel: 'chrome' }
const browser = await chromium.launch(launch)
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const page = await ctx.newPage()
await page.addInitScript(() => { console.log = () => {}; console.debug = () => {}; console.info = () => {} })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
let navigations = 0
page.on('framenavigated', (f) => { if (f === page.mainFrame()) navigations += 1 })
const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const go = (i) => page.evaluate((n) => window.player.goTo(n), i)
const start = (i) => page.evaluate((n) => { window.moving = window.player.goTo(n) }, i)
const landed = () => page.evaluate(() => window.moving)
const open = async () => { await page.goto(`${origin}/index.html`); await page.waitForFunction(() => window.harnessReady) }
const results = { checks: {}, heap: {} }

try {
  await open()
  const navBase = navigations
  await page.evaluate(() => window.drillHarness.course())
  const tour = compiled.tour.steps
  const IN = tour.findIndex((s) => s.via === 'drill' && s.drill && !s.drill.exit)
  const CHILD = tour[IN].slate
  const ROOT = tour[0].slate
  const href0 = await page.evaluate(() => location.href)
  const hist0 = await page.evaluate(() => history.length)
  await sleep(600)
  await shot('01-course-overview')
  for (let i = 1; i < IN; i++) await go(i)
  await sleep(400)
  await shot('02-door-stop-before-drill')
  assert.ok(await page.evaluate((k) => window.loads.includes(k), CHILD), 'the era slate is fetched before its step')
  await start(IN); await sleep(200); await shot('03-drill-in-mid-dive'); await sleep(330); await shot('04-drill-in-mid-enter'); await landed(); await sleep(500)
  await shot('05-era-slate-landed')
  const afterIn = await page.evaluate(() => ({ key: window.player.slateKey(), layers: window.player.layers(), shown: [...document.querySelectorAll('.sbp-layer')].filter((l) => !l.hasAttribute('data-hidden')).map((l) => l.dataset.slateKey) }))
  assert.deepEqual(afterIn, { key: CHILD, layers: [ROOT, CHILD], shown: [CHILD] }, 'the era over the overview, the overview kept alive and hidden')
  await go(IN + 1); await sleep(500); await shot('06-era-next-stop')
  await go(IN); await start(IN - 1); await sleep(220); await shot('07-drill-out-mid-exit'); await landed(); await sleep(500)
  await shot('08-back-on-overview-door')
  assert.deepEqual(await page.evaluate(() => ({ key: window.player.slateKey(), layers: window.player.layers(), canvases: document.querySelectorAll('.sbp-layer').length })), { key: ROOT, layers: [ROOT], canvases: 1 })
  results.checks.noRouteChange = { sameHref: (await page.evaluate(() => location.href)) === href0, history: [hist0, await page.evaluate(() => history.length)], navigations: navigations - navBase }
  assert.deepEqual(results.checks.noRouteChange, { sameHref: true, history: [hist0, hist0], navigations: 0 }, 'no route change')

  async function heap() {
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('HeapProfiler.enable')
    for (let i = 0; i < 4; i++) await cdp.send('HeapProfiler.collectGarbage')
    const chunks = []
    cdp.on('HeapProfiler.addHeapSnapshotChunk', (e) => chunks.push(e.chunk))
    await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false })
    const usage = await cdp.send('Runtime.getHeapUsage')
    await cdp.detach()
    const s = JSON.parse(chunks.join(''))
    const f = s.snapshot.meta.node_fields, types = s.snapshot.meta.node_types[0], w = f.length
    const iT = f.indexOf('type'), iN = f.indexOf('name')
    const out = { svgRoots: 0, svgElements: 0, canvases: 0, contexts2d: 0, usedSize: usage.usedSize }
    for (let n = 0; n < s.nodes.length; n += w) {
      if (types[s.nodes[n + iT]] !== 'native') continue
      const name = s.strings[s.nodes[n + iN]]
      if (name === 'blink::SMILTimeContainer') out.svgRoots += 1
      else if (name === 'blink::UniqueElementData') out.svgElements += 1
      else if (name === '<canvas>') out.canvases += 1
      else if (name === 'CanvasRenderingContext2D') out.contexts2d += 1
    }
    return out
  }
  const trip = async () => { await go(IN); await go(IN - 1) }
  await trip()
  results.heap.afterTrip1 = await heap()
  for (let t = 2; t <= 10; t++) await trip()
  results.heap.afterTrip10 = await heap()
  results.heap.stack = await page.evaluate(() => window.player.stats())
  results.heap.instances = await page.evaluate(() => (window.__slateboxInstances || []).length)
  results.heap.layers = await page.evaluate(() => document.querySelectorAll('.sbp-layer').length)
  for (const k of ['svgRoots', 'svgElements', 'canvases', 'contexts2d']) assert.equal(results.heap.afterTrip10[k], results.heap.afterTrip1[k], `${k}: the same after ten round trips as after one`)
  assert.equal(results.heap.stack.alive, 1)
  assert.equal(results.heap.stack.mounted - results.heap.stack.destroyed, 1)
  assert.equal(results.heap.instances, 1, 'one engine instance registered')
  assert.equal(results.heap.layers, 1)
  assert.equal(await page.evaluate((k) => window.loads.filter((x) => x === k).length, CHILD), 1, 'the era fetched once for every trip')

  await open()
  const at = IN + 3
  await page.evaluate((s) => window.drillHarness.course({ start: s }), at)
  await sleep(600)
  await shot('09-resume-inside-era-slate')
  results.checks.resume = await page.evaluate(() => ({ key: window.player.slateKey(), layers: window.player.layers(), index: window.player.index(), landed: window.steps.filter((e) => !e.flying).map((e) => e.index) }))
  assert.deepEqual(results.checks.resume, { key: CHILD, layers: [CHILD], index: at, landed: [at] }, 'a resume mounts only the era and lands on the stop')
  for (let i = at - 1; i >= IN - 1; i--) await go(i)
  await sleep(500)
  await shot('10-resume-then-drill-out-to-overview')
  assert.deepEqual(await page.evaluate(() => window.player.layers()), [ROOT])

  await open()
  await page.evaluate((s) => window.drillHarness.course({ start: s, reduced: true }), IN - 1)
  await go(IN)
  await sleep(400)
  await shot('11-reduced-motion-era-slate')
  assert.deepEqual(await page.evaluate(() => window.player.layers()), [ROOT, CHILD])

  await open()
  await page.evaluate(() => window.drillHarness.plain())
  await sleep(400); await shot('12-plain-overview')
  await go(1); await sleep(300); await shot('13-plain-api-note')
  assert.deepEqual(await page.evaluate(() => window.loads), ['apiInside'], 'the API slate fetched ahead')
  await start(2); await sleep(200); await shot('14-plain-drill-mid-dive'); await landed(); await sleep(400); await shot('15-plain-inside-api-slate')
  assert.equal(await page.evaluate(() => window.player.slateKey()), 'apiInside')
  await start(3); await sleep(200); await shot('16-plain-drill-out-mid-exit'); await landed(); await sleep(400); await shot('17-plain-back-to-database')
  assert.deepEqual(await page.evaluate(() => window.player.layers()), ['platform'])
  assert.deepEqual(errors, [], 'no page errors')
  results.ok = true
} finally {
  results.errors = errors
  writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 2))
  await browser.close()
  server.close()
}
console.log(JSON.stringify(results, null, 2))
console.log(`pictures: ${OUT}`)
