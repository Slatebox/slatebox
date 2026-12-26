// A page to hear the ready moods, each calm and full, and to mark the ones you like. One file, opened from a folder, with no
// server and no network. The music is not ours to put in the repository: it is read from a folder of WAV files with the names
// of the moods (rain.wav), measured and cut as the server does it (server/sound/track.mjs), and only those two parts are kept.
// Run: node scripts/sound-moods.mjs <folder for the page> <folder of the WAV files>
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { packSound } from '../web/app/imports/api/common/sound-pack.mjs'
import { musicPlan, VIBES } from '../web/app/imports/api/common/music-wish.mjs'
import { AROUND, cutTrack } from '../web/app/server/sound/cut.mjs'
import { measured } from '../web/app/server/sound/measure.mjs'
import { readWav } from '../web/app/server/sound/wav.mjs'
import { esbuild } from './lib/lift-harness.mjs'

const REPO = fileURLToPath(new URL('..', import.meta.url)), [out, wavs] = process.argv.slice(2), work = mkdtempSync(join(tmpdir(), 'sound-moods-'))
execFileSync(esbuild, [join(REPO, 'scripts/lib/sound-moods-app.mjs'), '--bundle', '--format=iife', `--outfile=${join(work, 'app.js')}`, '--minify', '--log-level=error'], { cwd: REPO, stdio: 'inherit' })
/** The calm part and the fullest one of a finished piece, packed. */
function calmAndFull(wav, order) {
  const sound = readWav(wav), said = measured(sound, order)
  if (!said.ok) throw new Error(`refused: ${said.why}`)
  const { left, right, rate, bpm, parts } = cutTrack(sound, said.track), bar = 240 / bpm, kept = parts.filter(({ kind }) => kind === 'calm' || kind === 'full')
  const long = kept.map(({ bars }) => Math.ceil((bars * bar + 2 * AROUND) * rate)), size = long.reduce((sum, n) => sum + n, 0), two = [new Float32Array(size), new Float32Array(size)], cut = []
  let to = 0, most = 0
  for (const [k, { at, notes, ...one }] of kept.entries()) {
    const from = Math.round((at - AROUND) * rate)
    for (const [n, side] of [left, right].entries()) for (let i = 0; i < long[k]; i += 1) { two[n][to + i] = side[from + i] ?? 0; most = Math.max(most, Math.abs(two[n][to + i])) }
    cut.push({ ...one, at: at + (to - from) / rate, notes }); to += long[k]
  }
  const down = most > 0.94 ? 0.94 / most : 1
  for (const side of two) for (let i = 0; i < size; i += 1) side[i] *= down
  const work = packSound({ left: two[0], right: two[1], rate })
  let step = work.next()
  while (!step.done) step = work.next()
  return { track: { bpm, parts: cut, frames: step.value.frames, loud: said.track.loud + 20 * Math.log10(down) }, data: Buffer.from(step.value.data).toString('base64') }
}
const moods = VIBES.map((one) => ({ ...one, ...calmAndFull(readFileSync(join(wavs, `${one.id}.wav`)), musicPlan(one.wish)) }))
const inside = (text) => text.replace(/<\/(script)/gi, '<\\/$1'), safe = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const card = ({ id, name, about, wish, track }) => `<article id="${id}"><header><h2>${safe(name)}</h2><button class="like" data-like="${id}" aria-pressed="false" aria-label="Mark ${safe(name)} as a favorite"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 20.3 4.6 13a4.9 4.9 0 0 1 0-7 4.9 4.9 0 0 1 7 0l.4.5.4-.5a4.9 4.9 0 0 1 7 0 4.9 4.9 0 0 1 0 7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg></button></header><p class="wish">“${safe(wish)}”</p><p class="about">${safe(about)}. ${Math.round(track.bpm)} beats a minute.</p><div class="two"><button data-play="calm" data-mood="${id}" aria-pressed="false" aria-label="Play ${safe(name)}, calm">Calm</button><button data-play="full" data-mood="${id}" aria-pressed="false" aria-label="Play ${safe(name)}, full">Full</button></div></article>`
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'listen.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Listen: eight moods</title><link rel="icon" href="data:,"><style>
*{box-sizing:border-box}body{margin:0;background:#f4f5f7;color:#111827;font:400 16px/1.5 system-ui,sans-serif}main{max-width:1160px;margin:0 auto;padding:40px 20px 56px;display:grid;gap:24px}
h1{font-size:30px;line-height:1.2;margin:0 0 8px}h2{font-size:18px;line-height:1.3;margin:0}p{margin:0}.lead{color:#4b5563;max-width:68ch}
.bar{position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:12px 0;background:#f4f5f7}#count,#say{font-size:14px;color:#4b5563}#say{flex:1 1 220px;min-height:21px}
button{appearance:none;font:inherit;font-weight:600;color:#111827;background:#fff;border:1px solid #d1d5db;border-radius:12px;min-height:44px;padding:8px 16px;cursor:pointer}button:hover:enabled{border-color:#6b7280}button:disabled{opacity:.45;cursor:default}button[aria-pressed=true]{background:#111827;border-color:#111827;color:#fff}button:focus-visible{outline:3px solid #2563eb;outline-offset:2px}
.all{display:grid;grid-template-columns:repeat(auto-fill,minmax(262px,1fr));gap:16px}article{display:flex;flex-direction:column;gap:8px;background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:18px}article.on{border-color:#111827;box-shadow:0 0 0 1px #111827}
article header{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px}.like{display:grid;place-items:center;width:44px;padding:0;margin:0 -8px 0 0;border-color:transparent;background:none;color:#6b7280}.like[aria-pressed=true]{background:none;border-color:transparent;color:#dc2626}
.wish{font-size:16px}.about{font-size:14px;color:#4b5563}.two{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:auto;padding-top:8px}@media(max-width:720px){.all{grid-template-columns:1fr}main{padding-top:24px}#say{flex-basis:100%}}
</style></head><body><main>
<div><h1>Eight moods</h1><p class="lead">Each piece was made from the words in quotes. Calm is what plays while the slate lies flat, and Full is what plays in 3D. Press the other one while it plays: it comes in at the next bar. Press the heart on the ones you like.</p></div>
<div class="bar"><button id="stop">Stop</button><button id="copy">Copy my favorites</button><span id="count"></span><span id="say" role="status"></span></div>
<div class="all">${moods.map(card).join('')}</div>
</main><script>window.HELD=${inside(JSON.stringify(moods.map(({ id, name, track, data }) => ({ id, name, track, data }))))}</script><script>${inside(readFileSync(join(work, 'app.js'), 'utf8'))}</script></body></html>`)
console.log(`${join(out, 'listen.html')} (${(readFileSync(join(out, 'listen.html')).length / 1e6).toFixed(1)} MB)`)
