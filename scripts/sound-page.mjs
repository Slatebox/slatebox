// A page to listen on: a small talk that goes into 3D, with our own music and effects or none, to be changed
// in the middle of it. Everything is in one file, which is opened in your browser.
// Run: SLATEBOX_SOLID_ENGINE=<engine folder> node --import ./scripts/one-engine.mjs scripts/sound-page.mjs [--out=page.html]
import { execFileSync } from 'node:child_process'
import { copyFileSync } from 'node:fs'
import { bundlePage, missing } from './lib/sound-bundle.mjs'

if (missing) { console.error(missing); process.exit(2) }
const made = bundlePage(), out = process.argv.find((word) => word.startsWith('--out='))?.slice(6)
if (out) copyFileSync(made.file, out); else execFileSync('open', [made.file])
console.log(`${out || made.file} (${(made.html.length / 1e6).toFixed(1)} MB)`)
