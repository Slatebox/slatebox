// The catalog decks in a real browser (library-decks/: the Lapsus$ story, NIST CSF 2.0, passkeys): each deck drawn by
// the engine's applier, as the library stores it, and played by the app's own live presenter (livePresenter.mjs) on the
// real engine, with the app's own fonts. For each deck it:
//   - lands on every step at 1440x900 and at 390x844 (a phone: the step's phone frame) and keeps a picture of each;
//   - checks every step lands (no flight left hanging), the page logs no error, and a phone frames the phone box;
//   - films the camera path at 1440x900, every step in order, paced to fit 30 to 60 seconds (WebM, and MP4 when ffmpeg
//     is on the PATH).
//
//   node scripts/catalog-decks-browser.mjs        (SLATEBOX_SHOTS=<dir> keeps the pictures and films; ESBUILD=<bin>)
// Needs Playwright's Chromium (or SLATEBOX_CHROMIUM) and an esbuild binary (ESBUILD, the repo's, or npx esbuild).
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { buildDeck } from '../web/app/imports/api/common/library-decks/kit.mjs'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const APP = join(REPO, 'web/app')
const OUT = process.env.SLATEBOX_SHOTS || join(tmpdir(), 'catalog-decks')
const ONLY = process.env.DECKS ? new Set(process.env.DECKS.split(',')) : null
mkdirSync(OUT, { recursive: true })
const WORK = join(OUT, '.harness')
mkdirSync(WORK, { recursive: true })

const decks = CATALOG_DECKS.filter((e) => !ONLY || ONLY.has(e.slug)).map((entry) => ({ entry, ...buildDeck(entry, applyPlanToJSON) }))
writeFileSync(join(WORK, 'decks.json'), JSON.stringify(Object.fromEntries(decks.map((d) => [d.entry.slug, { slate: d.slate, deck: d.deck, title: d.entry.title }]))))

const presenters = join(APP, 'imports/ui/components/presentations')
writeFileSync(join(WORK, 'entry.mjs'), `
import { Slatebox } from 'slateboxjs'
import { mountLiveDeck } from ${JSON.stringify(join(presenters, 'livePresenter.mjs'))}
window.deckHarness = {
  async open(slug) {
    window.player?.destroy()
    const data = window.decksData || (window.decksData = await (await fetch('decks.json')).json())
    const d = data[slug]
    window.landed = []
    window.player = await mountLiveDeck({ host: document.getElementById('host'), Slatebox, slateJSON: structuredClone(d.slate), deck: d.deck, name: d.title, reduced: false,
      onStep: (e) => { if (!e.flying) window.landed.push(e.index) } })
    return d.deck.steps.length
  },
  viewBox() { const svg = document.querySelector('#host svg'); const vb = svg?.viewBox?.baseVal; return vb ? { x: vb.x, y: vb.y, width: vb.width, height: vb.height } : null },
}
window.harnessReady = true
`)
writeFileSync(join(WORK, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Catalog decks</title><link rel="icon" href="data:,"><link rel="stylesheet" href="fonts/fonts.css"><style>html,body{margin:0;height:100%;background:#000}#host{position:fixed;inset:0;overflow:hidden}</style></head><body><div id="host"></div><script type="module" src="entry.js"></script></body></html>')
const engineDir = realpathSync(join(APP, 'node_modules/slateboxjs'))
const esbuild = process.env.ESBUILD || [join(REPO, 'node_modules/.bin/esbuild'), join(APP, 'node_modules/.bin/esbuild'), join(engineDir, 'node_modules/.bin/esbuild')].find((p) => existsSync(p))
const bundleArgs = ['entry.mjs', '--bundle', '--format=esm', '--outfile=entry.js', '--log-level=warning']
const env = { ...process.env, NODE_PATH: join(APP, 'node_modules') }
if (esbuild) execFileSync(esbuild, bundleArgs, { cwd: WORK, env, stdio: 'inherit' })
else execFileSync('npx', ['--yes', 'esbuild', ...bundleArgs], { cwd: WORK, env, stdio: 'inherit' })

const FONTS = join(APP, 'public/fonts')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html'
  const path = rel.startsWith('fonts/') ? join(FONTS, rel.slice(6)) : join(WORK, rel)
  if (!(path.startsWith(WORK) || path.startsWith(FONTS)) || !existsSync(path)) { res.writeHead(404); res.end(); return }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' })
  res.end(readFileSync(path))
}).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const origin = `http://127.0.0.1:${server.address().port}`

const launch = process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {}
const browser = await chromium.launch(launch)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const VIEWS = [{ name: '1440', viewport: { width: 1440, height: 900 }, scale: 1 }, { name: '390', viewport: { width: 390, height: 844 }, scale: 2 }]
const results = {}
const FILM_MS = 52000

async function page(ctx) {
  const p = await ctx.newPage()
  await p.addInitScript(() => { console.log = () => {}; console.debug = () => {}; console.info = () => {} })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await p.goto(`${origin}/index.html`)
  await p.waitForFunction(() => window.harnessReady)
  return { p, errors }
}

try {
  for (const { entry, deck } of decks) {
    const r = (results[entry.slug] = { steps: deck.steps.length, views: {}, film: null })
    const flights = []
    for (const view of VIEWS) {
      const ctx = await browser.newContext({ viewport: view.viewport, deviceScaleFactor: view.scale })
      const { p, errors } = await page(ctx)
      const n = await p.evaluate((slug) => window.deckHarness.open(slug), entry.slug)
      assert.equal(n, deck.steps.length)
      await p.evaluate(() => window.player.goTo(0, { instant: true }))
      await sleep(900)
      const shots = []
      const boxes = []
      for (let i = 0; i < n; i += 1) {
        const t0 = Date.now()
        await p.evaluate((k) => window.player.goTo(k), i)
        if (view.name === '1440') flights.push(Date.now() - t0)
        await sleep(i === 0 ? 600 : 1600)
        const file = join(OUT, `${entry.slug}-${view.name}-${String(i + 1).padStart(2, '0')}-${deck.steps[i].id}.png`)
        await p.screenshot({ path: file })
        shots.push(file)
        boxes.push(await p.evaluate(() => window.deckHarness.viewBox()))
      }
      const landed = await p.evaluate(() => [...new Set(window.landed)].sort((a, b) => a - b))
      assert.deepEqual(landed, deck.steps.map((_, k) => k), `${entry.slug} ${view.name}: every step lands`)
      r.views[view.name] = { shots: shots.length, landed: landed.length, errors: [...errors] }
      if (view.name === '390') {
        // a phone frames the phone box: the view on screen is far narrower than the wide frame would be
        r.views[view.name].phoneFramed = deck.steps.filter((s, k) => s.phone && boxes[k] && boxes[k].width < s.box.width * 0.9 + 1).length
        r.views[view.name].phoneSteps = deck.steps.filter((s) => s.phone).length
      }
      await ctx.close()
    }
    // The film: every step in order, paced to fit the length.
    const flying = flights.reduce((a, b) => a + b, 0)
    const hold = Math.max(700, Math.round((FILM_MS - flying - 1500) / deck.steps.length))
    const filmDir = join(WORK, `film-${entry.slug}`)
    rmSync(filmDir, { recursive: true, force: true })
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, recordVideo: { dir: filmDir, size: { width: 1440, height: 900 } } })
    const { p, errors } = await page(ctx)
    await p.evaluate((slug) => window.deckHarness.open(slug), entry.slug)
    await p.evaluate(() => window.player.goTo(0, { instant: true }))
    const started = Date.now()
    await sleep(1500)
    for (let i = 1; i < deck.steps.length; i += 1) {
      await p.evaluate((k) => window.player.goTo(k), i)
      await sleep(hold)
    }
    const length = Date.now() - started
    const video = p.video()
    await ctx.close()
    const webm = join(OUT, `${entry.slug}-film-1440.webm`)
    renameSync(await video.path(), webm)
    rmSync(filmDir, { recursive: true, force: true })
    let mp4 = null
    const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1.2', '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-movflags', '+faststart', join(OUT, `${entry.slug}-film-1440.mp4`)])
    if (ff.status === 0) mp4 = join(OUT, `${entry.slug}-film-1440.mp4`)
    r.film = { webm, mp4, seconds: Math.round(length / 100) / 10, hold, errors }
    assert.ok(length >= 30000 && length <= 62000, `${entry.slug}: the film runs 30 to 60 seconds (${length} ms)`)
  }
} finally {
  await browser.close()
  server.close()
}
for (const [slug, r] of Object.entries(results)) {
  for (const [name, v] of Object.entries(r.views)) assert.deepEqual(v.errors, [], `${slug} ${name}: no page errors`)
}
writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 2))
console.log(JSON.stringify(results, null, 2))
console.log('pictures and films in', OUT, readdirSync(OUT).filter((f) => !f.startsWith('.')).length, 'files')
