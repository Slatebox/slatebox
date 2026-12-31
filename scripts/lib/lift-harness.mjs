// A page that plays a presentation into 3D, for the checks (present-lift-*.test.mjs): the live presenter and the 3D layer
// from the app's source, the engine's 3D view and its worker, in one bundle, served on this machine and opened in
// Chromium with the graphics of the computer. No Meteor, no server of ours.
//
// The engine's 3D view for presenting (prepare, cast, shot, frameFor) comes from the installed slateboxjs, or, before the
// app is built against such an engine, from a checkout of it: SLATEBOX_SOLID_ENGINE=<engine folder>.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BIG, FIXTURES } from '../lift-fixtures.mjs'
import { findEsbuild } from './esbuild.mjs'
import { closeAll, workFolder } from './work-folder.mjs'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../..')
const APP = join(REPO, 'web/app')
const PRESENT = join(APP, 'imports/ui/components/presentations')
const require = createRequire(import.meta.url)
let chromium = null
try { ({ chromium } = require('playwright')) } catch { /* said below */ }

function engineFiles() {
  const checkout = process.env.SLATEBOX_SOLID_ENGINE
  const installed = realpathSync(join(APP, 'node_modules/slateboxjs'))
  const found = [
    checkout && { view: join(checkout, 'src/solid/view/index.ts'), solid: join(checkout, 'src/solid/index.ts'), modules: join(checkout, 'node_modules') },
    { view: join(installed, 'dist/solid-view.mjs'), solid: join(installed, 'dist/solid.mjs'), modules: join(installed, 'node_modules') },
  ].filter(Boolean).find(({ view }) => existsSync(view) && (view.endsWith('.ts') || /\bframeFor\b/.test(readFileSync(view, 'utf8')) && /presenting/.test(readFileSync(view, 'utf8'))))
  const wasm = found && [join(found.modules, 'manifold-3d/manifold.wasm'), join(installed, 'dist/manifold.wasm'), join(APP, 'node_modules/manifold-3d/manifold.wasm')].find((path) => existsSync(path))
  return found && wasm ? { ...found, wasm } : null
}
export const engine = engineFiles()
export const esbuild = findEsbuild(engine?.modules)
/** Why these checks cannot run here, or false. */
export const missing = !chromium ? 'playwright is not installed' : !engine ? 'the installed slateboxjs has no 3D view for presenting (set SLATEBOX_SOLID_ENGINE to an engine folder that has)' : !esbuild ? 'esbuild is not installed' : false

/** BasePresent.jsx puts these on every svg of the presenter: the checks run under the same rules. */
export function presenterCSS() {
  const source = readFileSync(join(PRESENT, 'BasePresent.jsx'), 'utf8')
  const from = source.indexOf('/* Add global SVG optimization styles */')
  return source.slice(from, source.indexOf('`', from))
}

/** talks: other slates to play, by name: { slate, deck, step }. */
export async function openHarness({ args = [], big = false, talks = null } = {}) {
  const { work, remove } = workFolder('present-lift-')
  mkdirSync(work, { recursive: true })
  const fixtures = talks || Object.fromEntries(Object.entries(big ? BIG : FIXTURES).map(([name, make]) => [name, make()]))
  writeFileSync(join(work, 'fixtures.json'), JSON.stringify(fixtures))
  cpSync(engine.wasm, join(work, 'manifold.wasm'))
  writeFileSync(join(work, 'worker.mjs'), `
import * as solid from ${JSON.stringify(engine.solid)}
const engine = solid.solidEngine({ kernel: () => solid.loadKernel(new URL('manifold.wasm', self.location.href).href) })
self.onmessage = async ({ data: { id, op, request } }) => {
  try { self.postMessage({ id, answer: await engine[op](request) }) } catch (error) { self.postMessage({ id, error: { message: String(error?.message || error) } }) }
}
self.postMessage({ ready: true })
`)
  writeFileSync(join(work, 'entry.mjs'), `
import { Slatebox } from 'slateboxjs'
import { mountPresentation } from ${JSON.stringify(join(PRESENT, 'liveDeckStack.mjs'))}
import * as times from ${JSON.stringify(join(PRESENT, 'livePresenter.mjs'))}
import { mountLift } from ${JSON.stringify(join(PRESENT, 'liftStage.mjs'))}
import { deckPdfBytes, deckSlideImages, presentationSteps } from ${JSON.stringify(join(APP, 'imports/ui/components/slate/slatePdf.js'))}
import { mountSolidView } from ${JSON.stringify(engine.view)}
import { createSolidEngine } from ${JSON.stringify(join(APP, 'imports/api/client/solidEngine.mjs'))}
window.times = times
// (this page's worker is a module: the bundle below is written as one)
const engineAt = (worker) => createSolidEngine({ files: { worker }, WorkerClass: class extends Worker { constructor(url) { super(url, { type: 'module' }) } } })
/** The pages a browser puts in a presentation's PDF, as pictures, and the PDF's page count. flat: with no step in 3D. */
window.pages = async (name, { flat = false } = {}) => {
  const { slate: drawn, deck } = (await (await fetch('fixtures.json')).json())[name], slate = JSON.stringify(drawn) // (text, as Export hands it over: stageCopy.mjs)
  await window.play(name, { lift: false })
  const engine = document.querySelector('.sbp-host').sbpSlate
  // an export reads the editor's slate, where nothing is dimmed or kept for its step
  engine.canvas.node.querySelectorAll('g[data-node-id], [data-source-node-id]').forEach((el) => { el.style.opacity = '' })
  const row = { viewpoints: deck.steps, deck, style: deck.style }
  const steps = await presentationSteps({ shareId: 's', slateJSON: slate, call: async () => ({ presentations: [row] }) })
  steps.forEach((step, index) => { delete step.lifted; if (!flat && deck.steps[index].lift) step.lifted = { index, deck, slateJSON: slate, load } })
  const pictures = await deckSlideImages(engine, steps)
  return { pictures: pictures.map(({ image }) => image), pages: (await deckPdfBytes(engine, steps)).pages, left: document.querySelectorAll('[data-lift]').length }
}
const load = async () => ({ mountLift, mountView: mountSolidView, engine: engineAt('worker.js') })
window.play = async (name, { reduced = false, lift = true, start = 0, slow = 0, broken = false, refused = false, calm = false, look = null, picture = null, rolls = null } = {}) => {
  window.player?.destroy()
  const { slate, deck, step } = (await (await fetch('fixtures.json')).json())[name]
  if (picture) slate.nodes.forEach((node) => { if (node.options.image) node.options.image = picture })
  if (calm) deck.steps.forEach((each) => { if (each.lift) each.lift.calm = true })
  if (look) deck.steps.forEach((each) => { if (each.lift) each.lift.look = look })
  if (rolls) deck.steps.forEach((each, k) => { each.camera = { ...each.camera, roll: rolls[k] || 0 } })
  window.events = []; window.lifts = []; window.loads = 0
  window.player = await mountPresentation({
    host: document.getElementById('host'), Slatebox, deck, slateJSON: slate, reduced,
    onStep: ({ index, flying }) => window.events.push({ index, flying, at: performance.now() }),
    lift: lift && {
      load: async () => {
        window.loads += 1
        if (refused) throw new Error('no_webgl')
        if (slow) await new Promise((r) => setTimeout(r, slow))
        return { mountLift, mountView: (host, options) => (window.view = mountSolidView(host, options)), engine: engineAt(broken ? 'missing.js' : 'worker.js') }
      },
      onLift: (event) => window.lifts.push(event),
    },
  })
  await window.player.goTo(start, { instant: true })
  return { step, steps: deck.steps.length, lifts: deck.steps.map((each) => Boolean(each.lift)) }
}
window.isReady = true
`)
  writeFileSync(join(work, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/fonts/fonts.css"><style>html,body{margin:0;height:100%;background:#111}#host{position:fixed;inset:0;overflow:clip}${presenterCSS()}</style></head><body><div id="host"></div><script type="module" src="entry.js"></script></body></html>`)
  const env = { ...process.env, NODE_PATH: [join(APP, 'node_modules'), engine.modules, join(REPO, 'node_modules')].join(':') }
  execFileSync(esbuild, ['entry.mjs', 'worker.mjs', '--bundle', '--format=esm', '--outdir=.', '--log-level=error', '--external:module', '--external:node:*', '--define:process.env.NODE_ENV="production"'], { cwd: work, env, stdio: 'inherit' })
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' }
  const server = createServer((req, res) => {
    // the app's own fonts, as client/main.html links them: without them the words come from a font host, in other weights
    const asked = new URL(req.url, 'http://x').pathname
    if (/^\/fonts\/[\w./-]+$/.test(asked) && !asked.includes('..') && existsSync(join(APP, 'public', asked))) {
      res.writeHead(200, { 'content-type': asked.endsWith('.css') ? 'text/css' : 'font/woff2' })
      res.end(readFileSync(join(APP, 'public', asked)))
      return
    }
    const path = join(work, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html')
    if (!path.startsWith(work) || !existsSync(path)) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' })
    res.end(readFileSync(path))
  }).listen(0, '127.0.0.1')
  await new Promise((done) => server.once('listening', done))
  const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), ...args] })
  const errors = []
  async function page({ width = 1440, height = 810, scale = 1, init = null } = {}) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale })
    const tab = await context.newPage()
    tab.on('pageerror', (error) => errors.push(String(error)))
    tab.on('console', (message) => { if (process.env.LIFT_DEBUG && message.type() !== 'log') console.log(`[page] ${message.text()}`) })
    if (init) await tab.addInitScript(init)
    await tab.goto(`http://127.0.0.1:${server.address().port}/index.html`)
    await tab.waitForFunction(() => window.isReady)
    return tab
  }
  /** Whether this browser draws WebGL2 with a graphics chip, not in software. */
  const probe = await page()
  const renderer = await probe.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); return gl ? gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) : '' })
  await probe.context().close()
  return { page, renderer, errors, work, close: () => closeAll({ browser, server, remove }) }
}

/** The share of a screenshot's pixels within `near` of each color ('#rrggbb'). */
export async function sharesOf(tab, picture, colors, near = 2) {
  return tab.evaluate(async ({ picture, colors, near }) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const pen = canvas.getContext('2d')
    pen.drawImage(bitmap, 0, 0)
    const { data } = pen.getImageData(0, 0, bitmap.width, bitmap.height)
    const asked = colors.map((color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)))
    const count = asked.map(() => 0)
    for (let i = 0; i < data.length; i += 4) asked.forEach((rgb, k) => { if (rgb.every((part, c) => Math.abs(part - data[i + c]) <= near)) count[k] += 1 })
    return count.map((n) => n / (data.length / 4))
  }, { picture: picture.toString('base64'), colors, near })
}

/** How two screenshots differ: { same: share within 8 of 255, far: share over 48, most }. rect: only there. */
export async function compare(tab, a, b, { rect = null, near = 8, far = 48 } = {}) {
  return tab.evaluate(async ({ a, b, rect, near, far }) => {
    const read = async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const pen = canvas.getContext('2d')
      pen.drawImage(bitmap, 0, 0)
      const r = rect || { x: 0, y: 0, width: bitmap.width, height: bitmap.height }
      return pen.getImageData(r.x, r.y, r.width, r.height).data
    }
    const [x, y] = [await read(a), await read(b)]
    let same = 0, apart = 0, most = 0
    for (let i = 0; i < x.length; i += 4) {
      const d = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]))
      if (d <= near) same += 1
      if (d > far) apart += 1
      if (d > most) most = d
    }
    return { same: same / (x.length / 4), far: apart / (x.length / 4), most }
  }, { a: a.toString('base64'), b: b.toString('base64'), rect, near, far })
}

/** For a page's checks: what is on screen, read every frame: the flat canvas, the 3D one, how far it leans. */
export async function reads(tab) {
  await tab.evaluate(() => {
    window.look = () => {
      const [roll, wrap] = [document.querySelector('.sbp-roll:not([data-lift-words])'), document.querySelector('[data-lift]')]
      const view = wrap?.querySelector('[data-tilt]')
      return {
        flat: Boolean(roll) && roll.style.visibility !== 'hidden', solid: wrap && wrap.style.visibility !== 'hidden' ? Number(getComputedStyle(wrap).opacity) : 0,
        tilt: Number(view?.dataset.tilt || 0), moving: view?.dataset.state === 'moving',
      }
    }
    window.until = async (is, ms = 12000) => { const end = performance.now() + ms; while (performance.now() < end) { if (is()) return true; await new Promise((r) => requestAnimationFrame(r)) } return false }
    window.risen = () => window.until(() => window.player.lifted() && !window.look().flat && !window.look().moving && window.look().tilt > 5)
    window.settled = () => window.until(() => !window.player.lifted?.() && window.look().flat && window.look().solid === 0)
    window.record = () => { const frames = []; let on = true; const each = (at) => { if (!on) return; frames.push({ at, ...window.look() }); requestAnimationFrame(each) }; requestAnimationFrame(each); return () => { on = false; return frames } }
  })
}
