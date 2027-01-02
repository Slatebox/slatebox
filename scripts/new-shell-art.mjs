// The little pictures of "What should we make?" for the served /new (web/app/server/first-load/new-shell.mjs): the app's own
// drawings (imports/ui/components/make/art.jsx) as plain SVG, so a choice has its picture before any of the app has loaded.
//   node scripts/new-shell-art.mjs           writes web/app/server/first-load/new-shell-art.mjs
//   node scripts/new-shell-art.mjs --check   says whether it is still the same (scripts/new-shell-early.test.mjs asks too)
import './pay-sheet-render-hooks.mjs'
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const FILE = new URL('../web/app/server/first-load/new-shell-art.mjs', import.meta.url)

/** Every drawing's inside (its <svg> and its field go: the page has the well), smaller, the same to look at. */
export async function shellArt() {
  const { renderToStaticMarkup } = await import(pathToFileURL(appRequire.resolve('react-dom/server')).href).then((m) => m.default ?? m)
  const { ART } = await import('../web/app/imports/ui/components/make/art.jsx')
  return Object.fromEntries(Object.entries(ART).map(([id, drawing]) => {
    const svg = renderToStaticMarkup(drawing)
    const inside = /^<svg [^>]*><rect width="160" height="90"[^>]*><\/rect>([\s\S]*)<\/svg>$/.exec(svg)
    if (!inside) throw new Error(`${id} is not drawn as the others are`)
    return [id, inside[1].replace(/><\/(rect|path|circle|ellipse|line|polygon|polyline)>/g, '/>').replace(/\d+\.\d{3,}/g, (n) => String(Number(Number(n).toFixed(2)))).replace(/(\.\d*?[1-9])0+(?!\d)/g, '$1').replace(/\.0+(?!\d)/g, '').replace(/(?<![\d.])0\.(?=\d)/g, '.')]
  }))
}
export const shellArtSource = (art) => '// Written by scripts/new-shell-art.mjs from imports/ui/components/make/art.jsx: change it there, then run that script.\n'
  + `export const SHELL_ART = Object.freeze({\n${Object.entries(art).map(([id, svg]) => `  ${JSON.stringify(id)}: ${JSON.stringify(svg).replace(/\\"/g, '"').replace(/^"|"$/g, "'")},`).join('\n')}\n})\n`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = shellArtSource(await shellArt())
  if (process.argv.includes('--check')) { const same = readFileSync(FILE, 'utf8') === source; console.log(same ? 'the same' : 'art.jsx has changed: run node scripts/new-shell-art.mjs'); process.exitCode = same ? 0 : 1 } else { writeFileSync(FILE, source); console.log(`${source.length} characters`) }
}
