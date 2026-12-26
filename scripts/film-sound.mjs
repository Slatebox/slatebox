// The sound of a film that goes to each thing: its camera's moves and its calls in, a WAV out. No model is asked and nothing is fetched:
// the music is a piece of the bank (api/common/bank-pieces.mjs), the rest is computed by the player a talk has (sound/player.mjs).
//
//   const film = await openFilmSound({ bank, browser, esbuild })
//     bank      the folder with bank.json and its .pack files (scripts/sound-bank-make.mjs). Without it, or without the file, only ours
//     browser   a Chromium of playwright's that is open already; else one is opened       esbuild   the path of one, if not this repo's
//   film.pick({ title, texts, seed, before, school }) → { piece, set, by }          by: what to say of it, or null for our own
//   film.choose({ title, texts, seed, before, school }, { lead, legs, fps }, { most: 34 }) → { piece, set, by, plan }
//     the same, and fitted: the first piece of the row with which the film is no longer than `most` seconds (slow music adds more)
//   film.fit({ lead, legs, fps }, piece) → the plan with each landing on a stroke (lib/film-beats.mjs). Draw the picture by it
//   await film.sound({ piece, set, plan, airs, words }) → { wav, loud, peak, landings, credit }
//     legs also take: size 0..1 (how much of a move it is), side -1..1 (to which side), counts (true: a number counts up to this landing)
//     airs: [{ at, air: { name }, motions: [{ name }] }]     words: [{ at, until }] seconds in which there is much to read
//   await film.close()
//
// From a shell: node scripts/film-sound.mjs <plan.json> <out.wav> [--bank <folder>]     plan.json: { piece, set, lead, legs, fps, airs, words }
// A film for a page about schools takes school: true, and gets our own score: Google's music is not for places where children are.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MADE_WITH, pickSound, pieceOf, standIn, subjectOf } from '../web/app/imports/api/common/bank-pieces.mjs'
import { SCORES } from '../web/app/imports/ui/components/presentations/sound/score.mjs'
import { loudnessOf } from '../web/app/server/sound/measure.mjs'
import { openBank } from './lib/bank-folder.mjs'
import { onStrokes } from './lib/film-beats.mjs'
import { wavOf } from './lib/sound-measures.mjs'

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = join(HERE, '..')
/** How loud a film is, in LUFS, and the most a peak may have, in dB: what the places that show films play at. */
export const FILM = Object.freeze({ loud: -16, peak: -1.5 })
/** Held under that by this much, in dB: encoding adds a little. */
const SPARE = 1.2
const run = (work) => { let step = work.next(); while (!step.done) step = work.next(); return step.value }
const builders = [process.env.SLATEBOXJS_DIR && join(process.env.SLATEBOXJS_DIR, 'node_modules/.bin/esbuild'), join(REPO, 'node_modules/.bin/esbuild'), join(REPO, 'web/app/node_modules/slateboxjs/node_modules/.bin/esbuild')].filter(Boolean)

/** To its loudness, and no peak over the limit: held back for the few thousandths of a second it lasts, beginning a little before it. */
export function mastered({ left, right, rate }, { loud = FILM.loud, peak = FILM.peak - SPARE } = {}) {
  const most = 10 ** (peak / 20), ahead = Math.round(0.004 * rate), back = 1 - Math.exp(-1 / (0.08 * rate))
  let gain = loud - run(loudnessOf({ left, right, rate })).loud, out = null
  // holding peaks back makes it a little softer: once more with that much added
  for (let turn = 0; turn < 3; turn += 1) {
    const much = 10 ** (gain / 20), size = left.length, need = new Float32Array(size)
    for (let i = 0; i < size; i += 1) need[i] = Math.min(1, most / (much * Math.max(Math.abs(left[i]), Math.abs(right[i]), 1e-9)))
    // the least that is needed in the next few thousandths of a second, let go slowly; its mean over as long a time is down when the peak comes
    const held = new Float32Array(size), line = []
    for (let i = size - 1; i >= 0; i -= 1) { while (line.length && need[line.at(-1)] >= need[i]) line.pop(); line.push(i); while (line[0] > i + ahead) line.shift(); held[i] = need[line[0]] }
    for (let i = 1; i < size; i += 1) held[i] = Math.min(held[i], held[i - 1] + (1 - held[i - 1]) * back)
    out = { left: new Float32Array(size), right: new Float32Array(size), rate }
    let sum = held[0] * (ahead + 1)
    for (let i = 0; i < size; i += 1) { if (i) sum += held[i] - held[Math.max(0, i - ahead - 1)]; const g = much * Math.min(need[i], sum / (ahead + 1)); out.left[i] = left[i] * g; out.right[i] = right[i] * g }
    const got = run(loudnessOf(out)); if (Math.abs(got.loud - loud) < 0.1) break
    gain += loud - got.loud
  }
  return out
}

/** This repo's, or the one of the place it is called from. */
function playwright() { try { return createRequire(import.meta.url)('playwright') } catch { return createRequire(join(process.cwd(), 'x.js'))('playwright') } }

export async function openFilmSound({ bank: folder = null, browser = null, esbuild = builders.find(existsSync), rate = 48000 } = {}) {
  const bank = folder ? openBank(folder) : null, there = bank ? bank.ids : [], room = mkdtempSync(join(tmpdir(), 'film-sound-')), file = join(room, 'page.js')
  if (!esbuild) throw new Error('esbuild is not here: set SLATEBOXJS_DIR, or give esbuild.')
  try { execFileSync(esbuild, [join(HERE, 'lib/film-sound-page.mjs'), '--bundle', '--format=iife', `--outfile=${file}`, '--log-level=error'], { cwd: REPO, stdio: ['ignore', 'ignore', 'inherit'] }) } catch (error) { rmSync(room, { recursive: true, force: true }); throw error }
  const code = readFileSync(file, 'utf8')
  rmSync(room, { recursive: true, force: true })
  const mine = browser ? null : await playwright().chromium.launch({ args: ['--mute-audio'] }), tab = await (browser ?? mine).newPage(), errors = []
  tab.on('pageerror', (error) => errors.push(error.message))
  await tab.setContent('<!doctype html><title>sound</title>'); await tab.addScriptTag({ content: code })
  const floats = (text) => { const raw = Buffer.from(text, 'base64'); return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)) }
  /** A made piece that is not in the folder is ours that stands in for it. */
  const real = (piece) => (pieceOf(piece)?.by === 'made' && !there.includes(piece) ? standIn(piece) : pieceOf(piece) ? piece : standIn(null))
  const film = {
    pieces: there,
    pick({ title = '', texts = [], seed = title, before = [], school = false, not = [] } = {}) { const { piece, set } = pickSound({ subject: subjectOf({ title, texts }), seed, before, made: school ? false : there.filter((id) => !not.includes(id)) }); return { piece, set, by: pieceOf(piece).by === 'made' ? MADE_WITH : null } },
    choose(words, told, { most = 34 } = {}) {
      const not = [], tried = []
      for (;;) {
        const one = film.pick({ ...words, not }), plan = film.fit(told, one.piece)
        tried.push({ ...one, plan })
        if (plan.seconds <= most + 1e-6) return tried.at(-1)
        // ours is the last one there is: then the one that makes it longest by the least
        if (!one.by) return tried.reduce((best, had) => (had.plan.seconds < best.plan.seconds ? had : best))
        not.push(one.piece)
      }
    },
    fit(told, piece) {
      const id = real(piece), made = pieceOf(id).by === 'made' ? bank.entry(id) : null
      return { ...onStrokes(told, made ? { bpm: made.track.bpm, strokes: made.landings } : { bpm: SCORES[id].bpm, strokes: [0, 2] }), piece: id }
    },
    async sound({ piece = null, set = 'slatebox', plan, airs = [], words = [], only = null, raw = false }) {
      const id = real(plan.piece ?? piece), made = pieceOf(id).by === 'made', pack = made ? { track: bank.entry(id).track, data: bank.data(id).toString('base64') } : null
      const said = await tab.evaluate((how) => window.filmSound(how), { piece: id, effects: typeof set === 'string' ? { set } : set, plan, airs, words, pack, only, rate })
      if (errors.length) throw new Error(errors[0])
      const drawn = { left: floats(said.left), right: floats(said.right), rate }, done = raw ? drawn : mastered(drawn), { loud, peak } = run(loudnessOf(done))
      return { ...done, wav: wavOf(done.left, done.right, rate), loud, peak, landings: said.moves, piece: id, credit: made ? MADE_WITH : null }
    },
    async close() { await tab.close(); await mine?.close() },
  }
  return film
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [plan, out] = process.argv.slice(2), at = process.argv.indexOf('--bank')
  if (!plan || !out) { console.error('Usage: node scripts/film-sound.mjs <plan.json> <out.wav> [--bank <folder>]'); process.exit(1) }
  const { piece, set, airs, words, ...told } = JSON.parse(readFileSync(plan, 'utf8')), film = await openFilmSound({ bank: at > 0 ? process.argv[at + 1] : null })
  try { const fitted = film.fit(told, piece), { wav, loud, peak, credit, piece: played } = await film.sound({ set, plan: fitted, airs, words }); writeFileSync(out, wav); console.log(JSON.stringify({ piece: played, credit, loud: +loud.toFixed(1), peak: +peak.toFixed(1), plan: fitted }, null, 1)) } finally { await film.close() }
}
