// Two launch papercuts a Hacker News visitor on a phone meets first (2026-12-06 audit):
//  (a) the canvas header cut the slate's name to its first letter ("W…" for "Where Slatebox fits" at 390px), next to
//      the 44px phone buttons. On a phone the name must be read: laid out here in a real browser with the app's own
//      main.css and font, at 390, 360 and 320, it shows whole (on one line or two), and nothing spills out of the row.
//  (b) on a course stop the check strip said how to answer under its status ("Drag the answer chip into the column you
//      choose, then Submit.") right above the board's own instruction line ("Drag your answer into a column"): the
//      docked strip keeps that how-to line for a screen reader only, at every width.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { browserSkip } from './lib/test-skips.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const app = (path) => readFileSync(`${root}web/app/${path}`, 'utf8')
const require = createRequire(import.meta.url)

let chromium = null
try { ({ chromium } = require('playwright')) } catch { chromium = null }

// The header row as CanvasToolbar.jsx draws it below 1000px for a guest on a phone (no build bar): ≡, the name (with
// its presence line) and the cog, Present, Share, Send feedback, the account. MUI's own button sizes stand in for
// emotion's styles; main.css is the app's file, unchanged.
const header = (name) => `
<div class="sb-board-toolbar sb-board-toolbar-narrow">
  <button class="MuiButtonBase-root MuiIconButton-root sb-board-nav" aria-label="Open menu"><svg width="24" height="24"></svg></button>
  <a class="sb-board-brand"><img alt=""></a>
  <div class="sb-board-name">
    <button class="MuiButtonBase-root sb-board-title"><div style="display:flex;flex-direction:column;min-width:0;align-items:flex-start"><strong>${name}</strong><small class="sb-board-presence">Private</small></div></button>
    <span class="sb-board-cog-wrap"><button class="MuiButtonBase-root MuiIconButton-root sb-board-cog" aria-label="Slate settings and actions"><svg width="20" height="20"></svg></button></span>
  </div>
  <div class="sb-board-builder"></div>
  <button class="MuiButtonBase-root MuiButton-root MuiButton-outlined sb-present-narrow" aria-label="Present"><span class="MuiButton-startIcon"><svg width="20" height="20"></svg></span><span class="sb-btn-text">Present</span></button>
  <button class="MuiButtonBase-root MuiButton-root MuiButton-contained">Share</button>
  <button class="MuiButtonBase-root MuiIconButton-root" data-feedback-button="dialog" aria-label="Send feedback"><svg width="20" height="20"></svg></button>
  <button class="MuiButtonBase-root" aria-label="Account, Guest" style="width:40px;height:40px;border-radius:50%"></button>
</div>`

const font = readFileSync(`${root}web/app/public/brand/ArchivoNarrow-Bold.ttf`).toString('base64')
const page = (name) => `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
@font-face{font-family:"Archivo Narrow";font-weight:700;src:url("data:font/ttf;base64,${font}")}
body{margin:0;font:400 15px Arial,sans-serif}
button{font:inherit;color:inherit;background:none;border:0;margin:0;cursor:pointer}
.MuiButtonBase-root{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box}
.MuiIconButton-root{padding:8px;border-radius:50%}
.MuiButton-root{min-width:64px;padding:5px 15px;font:600 15px Arial,sans-serif;line-height:1.75}
.MuiButton-outlined{border:1px solid}
.MuiButton-startIcon{display:inherit;margin-right:8px;margin-left:-4px}
${app('imports/ui/common/main.css')}
</style></head><body>${header(name)}</body></html>`

const NAMES = ['Where Slatebox fits', 'Untitled slate', 'Launch plan for the mobile app']

test('a phone header shows the slate name readably at 390 and 360 (never "W…")', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const browser = await chromium.launch()
  try {
    for (const width of [390, 360, 320]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
      const tab = await context.newPage()
      for (const name of NAMES) {
        await tab.setContent(page(name))
        await tab.evaluate(() => document.fonts.ready)
        const got = await tab.evaluate(() => {
          const strong = document.querySelector('.sb-board-name strong')
          const bar = document.querySelector('.sb-board-toolbar')
          const r = strong.getBoundingClientRect()
          const line = parseFloat(getComputedStyle(strong).lineHeight)
          const lines = Math.round(r.height / line)
          const end = Math.max(...[...bar.children].map((el) => el.getBoundingClientRect().right))
          const present = document.querySelector('.sb-present-narrow')
          return {
            width: r.width, lines,
            cutX: strong.scrollWidth > strong.clientWidth + 1, cutY: strong.scrollHeight > strong.clientHeight + line / 2, // (a descender may pass the box by a pixel or two)
            spills: bar.scrollWidth > bar.clientWidth || end > bar.getBoundingClientRect().right + 0.5,
            presentShown: getComputedStyle(present).display !== 'none', present: present.getBoundingClientRect().width,
            // a word that stands on two lines is broken inside itself
            broken: [...strong.textContent.matchAll(/\S+/g)].filter((word) => {
              const range = document.createRange()
              range.setStart(strong.firstChild, word.index)
              range.setEnd(strong.firstChild, word.index + word[0].length)
              return range.getClientRects().length > 1
            }).map(([word]) => word),
            font: getComputedStyle(strong).fontFamily, fontReady: document.fonts.check('700 16px "Archivo Narrow"'),
          }
        })
        const at = `${name} at ${width}px`
        assert.ok(got.fontReady, 'the app font is loaded')
        assert.equal(got.spills, false, `${at}: the row holds every control`)
        assert.ok(got.presentShown && got.present >= 44, `${at}: Present stays, a finger's size (${got.present}px)`)
        assert.ok(got.lines <= 2, `${at}: two lines at most (${got.lines})`)
        // a short name reads whole; a long one is cut only after two lines of a readable width
        if (name.length <= 20) assert.ok(!got.cutX && !got.cutY, `${at}: the name reads whole (${JSON.stringify(got)})`)
        if (!got.cutY) assert.deepEqual(got.broken, [], `${at}: no word is cut in two`)
        if (width >= 360) assert.ok(got.width >= 72, `${at}: the name has room to be read (${Math.round(got.width)}px)`)
      }
      await context.close()
    }
  } finally {
    await browser.close()
  }
})

test('the phone header source: Present as its icon with its name, Send feedback still in the canvas menu', () => {
  const bar = app('imports/ui/components/CanvasToolbar.jsx')
  assert.match(bar, /className="sb-present-narrow"[^>]*startIcon=\{<PlayArrow \/>\} aria-label="Present"/)
  assert.match(bar, /<span className="sb-btn-text">Present<\/span><\/Button>\n\s*: <ButtonGroup/)
  const css = app('imports/ui/common/main.css')
  assert.match(css, /\.sb-board-toolbar:not\(:has\(\[data-build-bar\]\)\) \[data-feedback-button\]\{display:none\}/)
  assert.match(app('imports/ui/Main.jsx'), /<HelpMenu onDone=\{closeCanvasNav\} \/>/, 'the canvas menu keeps Help and support (Send feedback)')
})

test('a course stop never shows the how-to line twice: the docked strip keeps it for a screen reader only', () => {
  const strip = app('imports/ui/components/learn/CheckBar.jsx')
  assert.match(strip, /const howTo = hintOnly && !wrong \? \(docked \? HIDDEN : phoneLine\) : null/)
  assert.match(strip, /\.\.\.howTo \}\} data-check-said=""/)
  // a grade, a not-quite line, a turn just made or a refusal still shows at every width
  assert.doesNotMatch(strip, /hintOnly && !wrong && phoneLine/)
})
