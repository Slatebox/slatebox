// One HTML file with the picker of transition sounds, working: scripts/lib/sound-bank-picker-app.jsx and all it needs.
// Run: node scripts/lib/sound-bank-picker.mjs <out.html>
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { esbuild } from './sound-bank-render.mjs'

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = join(HERE, '../..')
export function pickerPage() {
  const file = join(mkdtempSync(join(tmpdir(), 'sound-picker-')), 'page.js')
  // the app's own React, not a second one from the root of the repository
  const own = ['react', 'react-dom'].map((name) => `--alias:${name}=${join(REPO, 'web/app/node_modules', name)}`)
  execFileSync(esbuild, [join(HERE, 'sound-bank-picker-app.jsx'), '--bundle', '--format=iife', '--minify', `--outfile=${file}`, '--log-level=error', '--define:process.env.NODE_ENV="production"', ...own], { cwd: REPO, stdio: 'inherit', env: { ...process.env, NODE_PATH: join(REPO, 'web/app/node_modules') } })
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Transition sounds</title><link rel="icon" href="data:,"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:12px;box-sizing:border-box;background:#dfe3ea}</style></head><body><div id="root"></div><script>${readFileSync(file, 'utf8').replace(/<\/(script)/gi, '<\\/$1')}</script></body></html>`
}
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(process.argv[2], pickerPage())
