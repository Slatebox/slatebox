// The fonts stylesheet under a name that changes with its content (speed P2-5, posture-1213 "Server load").
// client/main.html links it on every page, so it blocks the first paint; under a plain name the CDN and browsers
// could keep it only an hour (server/launch/static-cache.mjs). Named fonts.<10 hex of its sha-256>.css it is kept a
// year, immutable: a changed stylesheet is a new name.
//
// web/app/public/fonts/fonts.css stays the source (and keeps its plain name for what links it from outside the page:
// the self-host image test, exports, the infographic export). After editing it, run:
//   node scripts/fonts-css-hash.mjs
// which writes the hashed copy beside it, removes the old copy and points client/main.html at the new name.
// scripts/fonts-css-hash.test.mjs fails until that is done.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const FONTS_DIR = fileURLToPath(new URL('../web/app/public/fonts/', import.meta.url))
export const MAIN_HTML = fileURLToPath(new URL('../web/app/client/main.html', import.meta.url))
export const HASHED_FONTS_CSS = /^fonts\.[0-9a-f]{10}\.css$/

/** fonts.<first 10 hex of sha-256>.css for this stylesheet text. */
export function hashedFontsCssName(text) {
  return `fonts.${createHash('sha256').update(text).digest('hex').slice(0, 10)}.css`
}

/** The page's fonts link href in main.html's text (or null). */
export function linkedFontsCss(html) {
  return /<link rel="stylesheet" href="(\/fonts\/fonts(?:\.[0-9a-f]{10})?\.css)" \/>/.exec(html)?.[1] ?? null
}

function main() {
  const css = readFileSync(`${FONTS_DIR}fonts.css`)
  const name = hashedFontsCssName(css)
  for (const old of readdirSync(FONTS_DIR).filter((file) => HASHED_FONTS_CSS.test(file) && file !== name)) rmSync(`${FONTS_DIR}${old}`)
  writeFileSync(`${FONTS_DIR}${name}`, css)
  const html = readFileSync(MAIN_HTML, 'utf8')
  const href = linkedFontsCss(html)
  if (!href) throw new Error('client/main.html has no <link rel="stylesheet" href="/fonts/fonts….css" />')
  writeFileSync(MAIN_HTML, html.replace(`href="${href}"`, `href="/fonts/${name}"`))
  console.log(`/fonts/${name}`)
}

if (import.meta.url === `file://${process.argv[1]}`) main()
