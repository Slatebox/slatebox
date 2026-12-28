#!/usr/bin/env node
// Capture the share pictures of Slatebox's own presentations (web/app/server/library/presentation-og.mjs,
// presentation-stills.mjs): each deck's first step as it plays at 1200 by 630 on a running app (its player's controls
// hidden), the title band laid over it, written to web/app/private/library-og/<slug>.png with presentations.json
// (slug → { source, title }). Playing a library presentation makes no guest and writes nothing on the server.
//
//   node scripts/presentation-og-capture.mjs --origin https://test.slatebox.com [slug ...]
//
// Run it after a deck's drawing, steps or title change (the server serves a still only while its source matches) and
// against a server that already runs the changed deck. Needs playwright (a Chromium) and sharp.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { builtinDecks, deckSource, STILLS_DIR, STILLS_MANIFEST } from '../web/app/server/library/presentation-stills.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { BUILTIN_LINE, stillBandDocument } from '../web/app/server/library/presentation-og.mjs'
import { loadFaces } from '../web/app/server/learn/course-og.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const privateDir = join(here, '..', 'web', 'app', 'private')
const require = createRequire(join(here, '..', 'web', 'app', 'package.json'))
const sharp = require('sharp')
const { chromium } = await import('playwright')

const args = process.argv.slice(2)
const originAt = args.indexOf('--origin')
const origin = (originAt >= 0 ? args[originAt + 1] : 'https://test.slatebox.com').replace(/\/$/, '')
const only = new Set(args.filter((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--origin'))
const executablePath = process.env.CHROME_PATH || undefined

const decks = builtinDecks().filter((deck) => !only.size || only.has(deck.slug))
const unknown = [...only].filter((slug) => !decks.some((deck) => deck.slug === slug))
if (unknown.length) { console.error(`Not a presentation of ours: ${unknown.join(', ')}`); process.exit(1) }
const manifestPath = join(privateDir, STILLS_MANIFEST)
mkdirSync(join(privateDir, STILLS_DIR), { recursive: true })
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {}
const faces = loadFaces(join(here, '..', 'web', 'app', 'public', 'fonts'))
const HIDE = '[data-made-with], [data-made-with-copy], .sb-presentation-controls, a[aria-label="Slatebox"], :has(> a[aria-label="Slatebox"]), .sbp-credit, [data-library-play-end] { visibility: hidden !important }'

// drawn by the graphics chip where there is one, as in a person's browser: 3D has its light and shadows then
const CHIP = process.platform === 'darwin' ? ['--ignore-gpu-blocklist', '--use-angle=metal'] : ['--enable-unsafe-swiftshader']
const browser = await chromium.launch({ executablePath, args: CHIP })
let failed = 0
for (const deck of decks) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  try {
    await page.goto(`${origin}/library/${deck.slug}/play`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.sb-live-stage', { timeout: 45000 })
    await page.addStyleTag({ content: HIDE })
    // the first step's camera flight and reveal
    await page.waitForTimeout(8000)
    // through the DevTools protocol: page.screenshot waits for every web font, and a deck whose face never settles
    // would never be captured
    const cdp = await context.newCDPSession(page)
    const shot = Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')
    const title = await page.evaluate(() => document.title)
    const steps = await page.evaluate(() => (document.querySelector('[aria-label="Presentation steps"]')?.textContent || '').split('/')[1]?.trim())
    const card = {
      title: deck.title,
      kicker: steps ? `PRESENTATION · ${steps} ${steps === '1' ? 'STEP' : 'STEPS'}` : 'PRESENTATION',
      line: BUILTIN_LINE,
      accent: '#ffd166',
    }
    // a showcase deck opens on its own title card (its style's title step), and so does every deck where the server has 3D
    // on (library-decks/scene.mjs): the band does not say the title twice, nor lie over the opening's words
    const in3D = await page.evaluate(() => window.__meteor_runtime_config__?.PUBLIC_SETTINGS?.solids?.on === true)
    const slim = in3D || showcasePresentations.some((entry) => entry.slug === deck.slug)
    const band = Buffer.from(stillBandDocument(card, { faces, slim }))
    const png = await sharp(shot).composite([{ input: band, top: 0, left: 0 }]).png({ palette: true, quality: 70, effort: 10, dither: 0.5 }).toBuffer()
    writeFileSync(join(privateDir, STILLS_DIR, `${deck.slug}.png`), png)
    manifest[deck.slug] = { source: deckSource(deck.slug, in3D), title: deck.title }
    console.log(`${deck.slug}: ${Math.round(png.length / 1024)} KB (${title})${in3D ? ', told in 3D' : ''}`)
  } catch (error) {
    failed += 1
    console.error(`${deck.slug}: not captured: ${error.message}`)
  } finally {
    await context.close()
  }
}
await browser.close()
writeFileSync(manifestPath, `${JSON.stringify(Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`)
process.exit(failed ? 1 : 0)
