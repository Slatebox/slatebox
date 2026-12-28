// Plays presentations of the library with the sound somebody signed out hears, in Chromium, and says how it is: every move and when its
// landing is heard, how loud the whole is, whether anything is silent or too loud. Writes a WAV of each into a folder.
//   node --import ./scripts/one-engine.mjs scripts/library-sound.mjs <folder> <slug>...     (EARLY=<step>:<ms> Next pressed early; BACK=<step>; TALKS=<checkout>)
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { engine, esbuild, missing, presenterCSS } from './lib/lift-harness.mjs'
import { wavOf } from './lib/made-piece.mjs'
import { asSlateSound } from '../web/app/imports/api/common/item-sound.mjs'
import { soundOfSlug } from '../web/app/server/library/gallery-sounds.mjs'
import { loudnessOf } from '../web/app/server/sound/measure.mjs'

if (missing) throw new Error(missing)
const HERE = dirname(fileURLToPath(import.meta.url)), REPO = join(HERE, '..'), APP = join(REPO, 'web/app'), [out, ...slugs] = process.argv.slice(2), run = (work) => { let step = work.next(); while (!step.done) step = work.next(); return step.value }
const from = (path) => import(pathToFileURL(join(process.env.TALKS ?? REPO, 'web/app/imports/api/common', path)).href)
const { applyPlanToJSON } = await import(createRequire(join(APP, 'package.json')).resolve('slateboxjs/operations'))
const [{ LIBRARY_TALKS }, { CATALOG_DECKS }, { buildDeck }] = [await from('library-talks/index.mjs'), await from('library-decks/index.mjs'), await from('library-decks/kit.mjs')]
const talks = Object.fromEntries(slugs.map((slug) => {
  const entry = [...LIBRARY_TALKS, ...CATALOG_DECKS].find((one) => one.slug === slug)
  if (!entry) throw new Error(`${slug}: none of ${[...LIBRARY_TALKS, ...CATALOG_DECKS].map((one) => one.slug).join(' ')}`)
  const { slate, deck } = entry.build ? entry.build(applyPlanToJSON) : buildDeck(entry, applyPlanToJSON), { piece, own, ...sound } = soundOfSlug(slug)
  return [slug, { slate, deck, sound: asSlateSound({ ...sound, piece: own }) }]
}))
const work = mkdtempSync(join(tmpdir(), 'library-sound-')), base64 = (path) => readFileSync(path).toString('base64')
writeFileSync(join(work, 'worker.mjs'), `
import * as solid from ${JSON.stringify(engine.solid)}
const engine = solid.solidEngine({ kernel: () => solid.loadKernel('data:application/wasm;base64,${base64(engine.wasm)}') })
self.onmessage = async ({ data: { id, op, request } }) => { try { self.postMessage({ id, answer: await engine[op](request) }) } catch (error) { self.postMessage({ id, error: { message: String(error?.message || error) } }) } }
self.postMessage({ ready: true })
`)
const env = { ...process.env, NODE_PATH: [join(APP, 'node_modules'), engine.modules, join(REPO, 'node_modules')].join(':') }
const build = (what, to, ...more) => execFileSync(esbuild, [what, '--bundle', '--format=iife', `--outfile=${join(work, to)}`, '--minify', '--log-level=error', '--external:module', '--external:node:*', '--define:process.env.NODE_ENV="production"', '--define:import.meta.url="data:"', ...more], { cwd: REPO, env, stdio: 'inherit' })
build(join(work, 'worker.mjs'), 'worker.js'); build(join(HERE, 'lib/library-sound-app.mjs'), 'app.js', `--alias:solid-view=${engine.view}`)
const inside = (text) => text.replace(/<\/(script)/gi, '<\\/$1')
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Library sound</title><link rel="icon" href="data:,"><style>html,body{margin:0;height:100%}#host{position:fixed;inset:0;overflow:clip}${presenterCSS()}</style></head><body><div id="host"></div><script>window.HELD=${inside(JSON.stringify({ talks, worker: base64(join(work, 'worker.js')) }))}</script><script>${inside(readFileSync(join(work, 'app.js'), 'utf8'))}</script></body></html>`
const { chromium } = createRequire(import.meta.url)('playwright'), browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] })
mkdirSync(out, { recursive: true })
const floats = (text) => { const raw = Buffer.from(text, 'base64'); return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)) }, early = Object.fromEntries((process.env.EARLY ?? '').split(',').filter(Boolean).map((one) => { const [step, ms] = one.split(':'); return [step, +ms] }))
for (const slug of slugs) {
  const tab = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage(), errors = []
  tab.on('pageerror', (error) => errors.push(error.message))
  await tab.route('http://localhost:9/**', (route) => route.fulfill({ contentType: 'text/html', body: html })); await tab.goto('http://localhost:9/'); await tab.waitForFunction(() => window.isReady)
  const got = await tab.evaluate(([name, how]) => window.playOne(name, how), [slug, { early, back: process.env.BACK ?? null }]), left = floats(got.left), right = floats(got.right), { rate } = got
  const { loud, peak } = run(loudnessOf({ left, right, rate })), hop = Math.round(rate / 10), quiet = []; let still = 0, longest = 0, where = 0
  for (let i = 0; i + hop <= left.length; i += hop) { let sum = 0; for (let k = i; k < i + hop; k += 1) sum += left[k] ** 2 + right[k] ** 2; const db = 10 * Math.log10(sum / hop / 2 + 1e-12); quiet.push(db); still = db < -66 ? still + 1 : 0; if (still > longest) { longest = still; where = (i / rate) } }
  writeFileSync(join(out, `${slug}.wav`), wavOf({ left, right, rate })); writeFileSync(join(out, `${slug}.json`), JSON.stringify({ slug, own: talks[slug].sound.piece, plays: got.plays, loud, peak, longest: longest / 10, where, gaps: got.gaps, went: got.went, moves: got.moves, levels: quiet.map((db) => +db.toFixed(1)), errors }, null, 1))
  const off = got.moves.filter(({ kind, heard }) => ['lift', 'move', 'settle'].includes(kind) && heard).map(({ heard, seen }) => heard - seen)
  console.log(`${slug.padEnd(28)} ${talks[slug].sound.piece.padEnd(14)} ${(left.length / rate).toFixed(0)} s  ${loud.toFixed(1)} LUFS  peak ${peak.toFixed(1)}  longest silence ${(longest / 10).toFixed(1)} s at ${where.toFixed(0)}  ${got.moves.length} moves  heard after seen ${off.length ? `${Math.min(...off)} to ${Math.max(...off)} ms` : '-'}  breaks ${got.gaps}  errors ${errors.length}`)
  await tab.context().close()
}
await browser.close()
