// The 28 seconds of the plan as a film, made without a screen's clock: the live presenter and the 3D stage draw each
// picture at its own thirtieth of a second, and the sound is worked out from the moves they made. One picture, twice:
// with our sound, and with none.
// Run: SLATEBOX_SOLID_ENGINE=… node --import ./scripts/one-engine.mjs scripts/sound-film.mjs <folder> [--sound-only]
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { bundlePage, missing } from './lib/sound-bundle.mjs'
import { joinSound, pcmToWav } from './lib/sound-join.mjs'
import { stillClock } from './lib/still-clock.mjs'

if (missing) { console.error(missing); process.exit(2) }
const { chromium } = createRequire(import.meta.url)('playwright')
const out = process.argv[2]
if (!out) { console.error('sound-film.mjs <folder>'); process.exit(64) }
mkdirSync(out, { recursive: true })
const FPS = 30, SECONDS = 28, FRAMES = FPS * SECONDS, picture = join(out, 'picture.mp4'), list = join(out, 'moves.json')
/** The presses, in ms: 80 before the camera sets out from the flat slate, while the 3D picture covers it. */
const PRESSES = [[6564.17, 1], [11637.37, 2], [19040.6, 3]]
/** The last chord comes a bar after the drawing lies flat. */
const ENDING = { at: 22200, do: 'finish', lands: 22500 }
/** The music begins so that its F falls into C as the drawing stands. */
const OPENING = { at: 0, do: 'begin', from: 1 }
const made = bundlePage({ face: false })
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--use-angle=metal', '--mute-audio'] })
try {
  const tab = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage()
  tab.on('pageerror', (error) => { console.log('page:', error.message); process.exitCode = 1 })
  if (!process.argv.includes('--sound-only')) {
    await tab.addInitScript(stillClock)
    await tab.goto(`file://${made.file}`)
    await tab.waitForFunction(() => window.room?.isReady)
    await tab.evaluate(async () => {
      await window.room.play('system')
      for (let i = 0; i < 200 && !window.room.lift; i += 1) await new Promise((done) => setTimeout(done, 50))
      if (!window.room.lift || !(await window.room.lift.warm(1)) || !(await window.room.lift.warm(2))) throw new Error('3D did not get ready')
      await new Promise((done) => setTimeout(done, 800))
    })
    const start = await tab.evaluate(() => window.still.hold())
    await tab.evaluate(([presses, start]) => { for (const [ms, step] of presses) window.setTimeout(() => { void window.room.presenter.goTo(step) }, start + ms - performance.now()) }, [PRESSES, start])
    const film = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', picture], { stdio: ['pipe', 'inherit', 'inherit'] })
    const wire = await tab.context().newCDPSession(tab), heights = []
    for (let n = 0; n < FRAMES; n += 1) {
      const height = await tab.evaluate(async (to) => { await window.still.go(to); const stage = window.room.view?.stage; return stage?.moving ? { clock: stage.clock, ms: stage.moving.ms } : null }, start + (n * 1000) / FPS)
      heights.push(height)
      const { data } = await wire.send('Page.captureScreenshot', { format: 'png' })
      if (!film.stdin.write(Buffer.from(data, 'base64'))) await new Promise((done) => { film.stdin.once('drain', done) })
      if (n % 150 === 149) console.log(`${n + 1} of ${FRAMES} pictures`)
    }
    film.stdin.end()
    await new Promise((done) => { film.once('close', done) })
    const moves = await tab.evaluate((start) => window.room.moves.map(({ frames, ...move }) => ({ ...move, at: move.at - start, frames })), start)
    writeFileSync(list, JSON.stringify({ moves, heights: heights.map((one, n) => one && { n, ...one }).filter(Boolean) }))
    await tab.close()
  }
  const { moves } = JSON.parse(readFileSync(list, 'utf8'))
  console.log(moves.map((move) => `${move.kind} at ${move.at.toFixed(1)} for ${move.ms}`).join(', '))
  const events = [
    { at: 5000, do: 'coming', lands: 7500 },
    ...moves.filter(({ kind }) => kind !== 'cut').map(({ frames, ...move }) => ({ ...move, do: 'move', from: frames?.[0], to: frames?.[1] })), 
  ]
  const room = await browser.newPage()
  await room.goto(`file://${made.file}`)
  await room.waitForFunction(() => window.room?.isReady)
  const start = Date.now(), wav = join(out, 'ours.wav'), said = await room.evaluate((asked) => window.room.rendered(asked), { which: 'ours', seconds: SECONDS, events: [OPENING, ...events, ENDING] })
  pcmToWav(said, wav)
  const report = { ours: { ms: Date.now() - start, hits: said.moves, ...joinSound({ picture, wav, out: join(out, 'ours.mp4'), loud: -20 }) } }
  console.log('ours', JSON.stringify(report.ours))
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', picture, '-c', 'copy', '-movflags', '+faststart', join(out, 'silent.mp4')], { stdio: 'inherit' })
  writeFileSync(join(out, 'film.json'), JSON.stringify(report, null, 1))
} finally { await browser.close() }
