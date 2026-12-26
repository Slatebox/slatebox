// One HTML file that plays a presentation with sound: the presenter, the 3D stage, its worker, and the talk, all
// inside it. It opens by itself, with no server and no network.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FIXTURES } from '../lift-fixtures.mjs'
import { engine, esbuild, missing, presenterCSS } from './lift-harness.mjs'

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = join(HERE, '../..'), APP = join(REPO, 'web/app')
export { missing }

export function bundlePage({ face = true, talks = { system: FIXTURES.system() }, songs = {} } = {}) {
  const work = mkdtempSync(join(tmpdir(), 'talk-sound-')), base64 = (path) => readFileSync(path).toString('base64')
  writeFileSync(join(work, 'worker.mjs'), `
import * as solid from ${JSON.stringify(engine.solid)}
const engine = solid.solidEngine({ kernel: () => solid.loadKernel('data:application/wasm;base64,${base64(engine.wasm)}') })
self.onmessage = async ({ data: { id, op, request } }) => {
  try { self.postMessage({ id, answer: await engine[op](request) }) } catch (error) { self.postMessage({ id, error: { message: String(error?.message || error) } }) }
}
self.postMessage({ ready: true })
`)
  const env = { ...process.env, NODE_PATH: [join(APP, 'node_modules'), engine.modules, join(REPO, 'node_modules')].join(':') }
  const build = (from, to, ...more) => execFileSync(esbuild, [from, '--bundle', '--format=iife', `--outfile=${join(work, to)}`, '--minify', '--log-level=error', '--external:module', '--external:node:*', '--define:process.env.NODE_ENV="production"', '--define:import.meta.url="data:"', ...more], { cwd: REPO, env, stdio: 'inherit' })
  build(join(work, 'worker.mjs'), 'worker.js')
  build(join(HERE, 'sound-page-app.mjs'), 'app.js', `--alias:solid-view=${engine.view}`)
  const held = { talks, songs, worker: base64(join(work, 'worker.js')) }, inside = (text) => text.replace(/<\/(script)/gi, '<\\/$1')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>A presentation with sound</title><link rel="icon" href="data:,"><style>
html,body{margin:0;height:100%;background:#fff}#host{position:fixed;inset:0;overflow:clip}${presenterCSS()}
#bar{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;padding:8px;border-radius:14px;background:#111827ee;color:#fff;font:500 14px/1.2 system-ui,sans-serif;z-index:20;width:max-content;box-sizing:border-box;max-width:96vw;flex-wrap:wrap;justify-content:center}
#bar button{appearance:none;border:0;border-radius:9px;min-height:36px;padding:0 13px;font:inherit;color:#fff;background:#ffffff1f;cursor:pointer}#bar button[aria-pressed=true]{background:#fde68a;color:#111827}#bar button:disabled{opacity:.4}
#bar i{width:1px;height:22px;background:#ffffff33}#say{position:fixed;left:50%;top:16px;transform:translateX(-50%);font:500 13px/1.4 system-ui,sans-serif;color:#fff;background:#111827ee;border-radius:10px;padding:7px 12px;z-index:20;width:max-content;max-width:92vw;text-align:center}#say:empty{display:none}
#cover{position:fixed;inset:0;z-index:30;display:grid;place-items:center;background:#ffffffd9;cursor:pointer;font:500 18px/1.6 system-ui,sans-serif;color:#111827;text-align:center}#cover b{display:block;font-size:30px}
</style></head><body><div id="host"></div>${face ? `<div id="say" role="status"></div><div id="bar"><button data-key="ArrowLeft" aria-label="Back">&larr;</button><button data-key="ArrowRight" aria-label="Next">&rarr;</button><i></i><button data-which="ours">1 Ours</button><button data-which="silent">2 Silent</button><i></i><button data-key="p">Play by itself (P)</button><button data-key="m" data-mute>Mute (M)</button></div><div id="cover"><div><b>Click to begin</b><p>Then press the right arrow. The sound starts quietly.</p></div></div>` : ''}<script>window.HELD=${inside(JSON.stringify(held))}</script><script>${inside(readFileSync(join(work, 'app.js'), 'utf8'))}</script></body></html>`
  const file = join(work, 'page.html')
  writeFileSync(file, html)
  return { file, html, work }
}
