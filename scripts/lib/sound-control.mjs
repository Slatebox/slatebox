// One HTML file with the presenter's sound button, working: sound-control-app.jsx and all it needs.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { esbuild } from './sound-bank-render.mjs'

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = join(HERE, '../..')
export function controlPage() {
  const file = join(mkdtempSync(join(tmpdir(), 'sound-control-')), 'page.js')
  const own = ['react', 'react-dom'].map((name) => `--alias:${name}=${join(REPO, 'web/app/node_modules', name)}`)
  execFileSync(esbuild, [join(HERE, 'sound-control-app.jsx'), '--bundle', '--format=iife', '--minify', `--outfile=${file}`, '--log-level=error', '--loader:.js=jsx', '--jsx=automatic', '--define:process.env.NODE_ENV="production"', ...['meteor', 'random'].map((name) => `--alias:meteor/${name}=${join(HERE, 'sound-control-meteor.mjs')}`), ...own], { cwd: REPO, stdio: 'inherit', env: { ...process.env, NODE_PATH: join(REPO, 'web/app/node_modules') } })
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sound</title><link rel="icon" href="data:,"><style>body{margin:0;min-height:100vh;background:#dfe3ea;font-family:system-ui,sans-serif}</style></head><body><div id="root"></div><script>${readFileSync(file, 'utf8').replace(/<\/(script)/gi, '<\\/$1')}</script></body></html>`
}
