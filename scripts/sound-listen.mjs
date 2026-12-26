// A page to listen to music and transition sounds in a talk, with films beside it. It opens from a folder, with no server and
// no network. The music is not ours to put in the repository: it is read from SLATEBOX_SOUND_SONGS (sound-songs.mjs).
// Run: SLATEBOX_SOLID_ENGINE=… SLATEBOX_SOUND_SONGS=… node --import ./scripts/one-engine.mjs scripts/sound-listen.mjs <folder> <songs, as id=Name=About;…> <films, as file=Title=About;…, each with a picture of the same name>
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FIXTURES } from './lift-fixtures.mjs'
import { engine, esbuild, presenterCSS } from './lib/lift-harness.mjs'

const REPO = fileURLToPath(new URL('..', import.meta.url)), APP = join(REPO, 'web/app'), [out, asked = '', films = ''] = process.argv.slice(2)
const work = mkdtempSync(join(tmpdir(), 'sound-listen-')), rows = (text) => text.split(';').filter(Boolean).map((one) => one.split('='))
writeFileSync(join(work, 'worker.mjs'), `
import * as solid from ${JSON.stringify(engine.solid)}
const engine = solid.solidEngine({ kernel: () => solid.loadKernel('data:application/wasm;base64,${readFileSync(engine.wasm).toString('base64')}') })
self.onmessage = async ({ data: { id, op, request } }) => { try { self.postMessage({ id, answer: await engine[op](request) }) } catch (error) { self.postMessage({ id, error: { message: String(error?.message || error) } }) } }
self.postMessage({ ready: true })
`)
const env = { ...process.env, NODE_PATH: [join(APP, 'node_modules'), engine.modules, join(REPO, 'node_modules')].join(':') }
const build = (from, to, format, ...more) => execFileSync(esbuild, [from, '--bundle', `--format=${format}`, `--outfile=${join(work, to)}`, '--minify', '--log-level=error', '--external:module', '--external:node:*', '--define:process.env.NODE_ENV="production"', '--define:import.meta.url="data:"', ...more], { cwd: REPO, env, stdio: 'inherit' })
build(join(work, 'worker.mjs'), 'worker.js', 'iife')
build(join(REPO, 'scripts/lib/sound-listen-app.mjs'), 'app.js', 'esm', `--alias:solid-view=${engine.view}`)
const songs = Object.fromEntries(rows(asked).map(([id, name, about]) => { const { track, data } = JSON.parse(readFileSync(join(process.env.SLATEBOX_SOUND_SONGS, `${id}.json`), 'utf8')); return [id, { name, about, track, data }] }))
const held = { talk: FIXTURES.system(), worker: readFileSync(join(work, 'worker.js')).toString('base64'), songs }
const inside = (text) => text.replace(/<\/(script)/gi, '<\\/$1'), safe = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'listen.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Listen: music and transition sounds</title><link rel="icon" href="data:,"><style>${presenterCSS()}
*{box-sizing:border-box}body{margin:0;background:#f4f5f7;color:#111827;font:400 16px/1.5 system-ui,sans-serif}main{max-width:1120px;margin:0 auto;padding:32px 20px 56px;display:grid;gap:40px}
h1{font-size:30px;line-height:1.2;margin:0}h2{font-size:21px;line-height:1.3;margin:0 0 4px}p{margin:0;color:#4b5563}section{display:grid;gap:14px}section>div>p{max-width:70ch}
#host{position:relative;width:100%;aspect-ratio:16/9;background:#fff;border-radius:16px;overflow:clip;box-shadow:0 1px 3px #0002}
.bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px}button{appearance:none;font:inherit;color:#111827;background:#fff;border:1px solid #d1d5db;border-radius:12px;min-height:44px;padding:8px 16px;cursor:pointer;text-align:left}button:hover{border-color:#6b7280}button:disabled{opacity:.45;cursor:default}button[aria-pressed=true]{background:#111827;border-color:#111827;color:#fff}button b{font-weight:600;display:block}small{display:block;font-size:13px;line-height:1.35;color:#6b7280}button[aria-pressed=true] small{color:#d1d5db}
#music{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}#bank{display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:10px}.set{display:flex;align-items:center;gap:8px;background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:12px 14px}.set>div{flex:1;min-width:0}.set button{padding:8px 12px;font-size:14px}
#where,#level,#say{font-size:14px;color:#4b5563}#say{min-height:21px}.films{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2.4fr);gap:20px;align-items:start}figure{margin:0;display:grid;gap:8px}video{width:100%;border-radius:14px;background:#000;display:block}@media(max-width:720px){.films{grid-template-columns:1fr}#bank{grid-template-columns:1fr}}
</style></head><body><main>
<div><h1>Music and transition sounds, round 3</h1><p>Generated music under a live talk, our own transition sounds, and two films cut to the music.</p></div>
<section><div><h2>1. A live talk</h2><p>Pick the music, then press Next (or the right arrow) whenever you like. While you stay at a step the music goes round, gets thinner, and has faded away after about 80 seconds; your next press brings it back. Change the music in the middle if you like, or turn it down: it starts quieter than in the films, because somebody speaks over it.</p></div>
<div id="music"></div><div id="host"></div><div class="bar"><button id="sound" aria-pressed="false">Turn sound on</button><button id="back">Back</button><button id="next">Next</button><button id="alone">Play by itself</button><button id="quieter">Quieter</button><button id="louder">Louder</button><span id="level"></span><span id="where"></span></div><div id="say" role="status"></div></section>
<section><div><h2>2. The transition sounds</h2><p>All of these are our own. Play lets you hear one: into 3D, across, and back to flat.</p></div><div id="bank"></div></section>
<section><div><h2>3. Two films, two lengths</h2><p>The music is cut to each film, so that every landing falls on a beat and the last chord ends with the picture.</p></div><div class="films">${rows(films).map(([file, title, about]) => `<figure><video controls playsinline preload="metadata" poster="${encodeURI(file.replace(/\.mp4$/, '.jpg'))}" src="${encodeURI(file)}"></video><figcaption><b>${safe(title)}</b><small>${safe(about)}</small></figcaption></figure>`).join('')}</div></section>
</main><script>window.HELD=${inside(JSON.stringify(held))}</script><script type="module">${inside(readFileSync(join(work, 'app.js'), 'utf8'))}</script></body></html>`)
