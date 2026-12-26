// Talks that are films already, made again with sound: each arrival of the camera is held until the next stroke of
// the music (sound/grid.mjs, onBeats), the picture is drawn by the film engine, and the music and effects are worked out from the
// same list of moves. FILM_ENGINE: a checkout of the engine's film branch, whose page takes a film planned elsewhere.
// A sound that is not ours is a piece made for a slate (<SLATEBOX_SOUND_SONGS>/<name>.json, sound-songs.mjs),
// with a set of the bank: lofi@wood. Its film is made for its own beat: one piece for one picture.
// Run: FILM_ENGINE=… FILM_FONTS=… SLATEBOX_SOLID_ENGINE=… node --import ./scripts/one-engine.mjs scripts/sound-talks.mjs <folder> route:tall:28:ours trench:wide:24:ours [--sound-only]
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { landings, onBeats } from '../web/app/imports/ui/components/presentations/sound/grid.mjs'
import { TRAVEL } from '../web/app/imports/ui/components/presentations/sound/effects.mjs'
import { FIRST_LIGHT } from '../web/app/imports/ui/components/presentations/sound/score.mjs'
import { bundlePage, missing } from './lib/sound-bundle.mjs'
import { joinSound, pcmToWav } from './lib/sound-join.mjs'

const [out, ...words] = process.argv.slice(2), asked = words.filter((word) => !word.startsWith('--')), from = process.env.FILM_ENGINE
if (missing || !from) { console.error(missing || 'FILM_ENGINE is not set'); process.exit(2) }
const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync(out, { recursive: true })
const SONGS = process.env.SLATEBOX_SOUND_SONGS, songOf = (word) => { const [name, set = 'slatebox'] = word.split('@'); return SONGS && existsSync(join(SONGS, `${name}.json`)) ? { name, bank: { set }, ...JSON.parse(readFileSync(join(SONGS, `${name}.json`), 'utf8')) } : null }
const songs = Object.fromEntries(asked.flatMap((one) => one.split(':')[3].split('+')).map(songOf).filter(Boolean).map((song) => [song.name, song]))
const PORT = '5497', url = `http://localhost:${PORT}/tests/harness/film/index.html`, BEAT = 60 / FIRST_LIGHT.bpm

/** What the player is told of a film: every way there, how far it goes, and to which side. */
export function eventsOf(film, moves, { bar = 0, closes = 0 } = {}) {
  const [first] = moves.filter(({ kind }) => kind === 'lift')
  // a piece that was made begins so far into a bar that a bar line falls where the drawing stands
  const events = [{ at: 0, do: 'begin', from: bar ? Math.ceil(first.beat / bar) - first.beat / bar : 3 }, { at: Math.max(1, (first.beat - 2.5) * 1000), do: 'coming', lands: first.beat * 1000, exact: true }]
  for (const { stop, kind, at, seconds, hit, beat } of moves) {
    const a = film.beats[stop - 1].keys.at(-1), b = film.beats[stop].keys[0], half = Math.exp((a[3] + b[3]) / 2), wide = half * 2 * (film.width / film.height), turn = (((a[4] + b[4]) / 2) * Math.PI) / 180
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]], side = (dx * Math.cos(turn) + dy * Math.sin(turn)) / wide, way = Math.hypot(dx, dy) / Math.max(wide, half * 2), travel = film.beats[stop].travel
    const size = Math.min(1, Math.hypot((2 * way) / 3, (b[3] - a[3]) / Math.LN2 / 2, (b[4] - a[4]) / 60, (b[5] - a[5]) / 60))
    // a way across is the camera's own from end to end: the length that puts its part of a move where the way is
    const ms = kind === 'move' ? (seconds / TRAVEL.move[1]) * 1000 : seconds * 1000
    events.push({ at: at * 1000, do: 'move', kind, ms, size, side: Math.max(-1, Math.min(1, side * 1.6)), by: 'move', airy: kind === 'lift' ? 0 : -5, travel: kind === 'move' ? undefined : [0, travel / seconds], hit: hit * 1000, heard: beat * 1000 })
  }
  const last = moves.at(-1)
  events.push({ at: last.at * 1000 + 100, do: 'finish', lands: last.beat * 1000, exact: true, ...(closes ? { bars: closes } : {}) })
  return events
}

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--config', 'tests/harness/film/vite.config.ts'], { cwd: from, env: { ...process.env, PORT }, stdio: ['ignore', 'ignore', 'inherit'] })
const made = bundlePage({ face: false, songs })
let browser
try {
  browser = await chromium.launch({ channel: 'chromium', args: ['--ignore-gpu-blocklist', '--use-angle=metal', '--mute-audio'] })
  const room = await browser.newPage()
  await room.goto(`file://${made.file}`)
  await room.waitForFunction(() => window.room?.isReady)
  for (const one of asked) {
    const [slate, shape, seconds, sounds] = one.split(':'), song = songOf(sounds), beat = song ? 60 / song.track.bpm : BEAT, bar = song ? 4 * beat : 0, name = `${slate}-${shape}${song ? `-${song.name}` : ''}`, picture = join(out, `${name}-picture.mp4`), list = join(out, `${name}.json`)
    if (!process.argv.includes('--sound-only')) {
      for (let i = 0; ; i += 1) { try { if ((await fetch(url)).ok) break } catch { /* not up yet */ } if (i > 150) throw new Error('the film page did not start'); await new Promise((done) => { setTimeout(done, 200) }) }
      const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } })
      page.on('pageerror', (error) => console.log('page:', error.message.slice(0, 300)))
      await page.goto(url)
      await page.waitForFunction(() => window.film?.ready, null, { timeout: 60000 })
      const was = await page.evaluate((how) => window.film.plan(how), { slate, shape, seconds: Number(seconds) }), { film, moves, added, closes } = onBeats(was, song ? { beat, strokes: 1, bar } : { beat: BEAT, strokes: FIRST_LIGHT.strokes, ring: 1.6 })
      const { film: _film, hashes: _hashes, ...facts } = await page.evaluate((how) => window.film.make(how), { slate, shape, film })
      writeFileSync(picture, Buffer.from(await page.evaluate(() => window.film.base64()), 'base64'))
      const { marks: _marks, colors: _colors, ...read } = await page.evaluate(() => window.film.back())
      writeFileSync(list, JSON.stringify({ film, moves, added, closes, facts, read, was: { seconds: was.seconds, hits: landings(was).map(({ hit }) => hit) } }))
      console.log(name, JSON.stringify({ seconds: film.seconds, added: +added.toFixed(2), problems: facts.problems, frames: read.count, wrongPlace: read.wrongPlace.length }))
      await page.close()
    }
    const { film, moves, closes } = JSON.parse(readFileSync(list, 'utf8'))
    console.log('  ', moves.map(({ kind, shot, hit, beat }) => `${kind} ${shot} seen ${(Math.ceil(hit * film.fps - 1e-6) / film.fps).toFixed(3)} heard ${beat.toFixed(3)}`).join(' | '))
    for (const sound of sounds.split('+')) {
      const [which] = sound.split('@'), bank = songOf(sound)?.bank
      const wav = join(out, `${name}-${which}.wav`), said = await room.evaluate((how) => window.room.rendered(how), { which, seconds: film.seconds, events: eventsOf(film, moves, { bar, closes }), stays: true, bank })
      pcmToWav(said, wav)
      const facts = { hits: said.moves, ...joinSound({ picture, wav, out: join(out, `${name}-${which}.mp4`), loud: -20 }) }
      writeFileSync(join(out, `${name}-${which}.json`), JSON.stringify(facts, null, 1))
      console.log('  ', which, JSON.stringify({ ...facts, hits: facts.hits.length }))
    }
  }
} finally { await browser?.close(); server.kill() }
