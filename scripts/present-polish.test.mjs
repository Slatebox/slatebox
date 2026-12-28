// Present polish (v2.21.0 walks, 2026-12-12):
// 1. A kept agent photo note drew as a plain blue box until a reload. Keeping re-adds the note (add_nodes photo) and then
//    writes its other keys (update_nodes), the fill among them; an open canvas draws a fill change by painting the note's
//    shape with the color, over the picture. A note whose picture is its whole face (a photo, a video's poster) is kept
//    with no fill change (suggestions.mjs addNoteOps). Laid out here on the real engine in a real browser.
// 2. On a touch phone the presenter bar's buttons are 44px each way (the theme's own size for a finger, muiThemes.js
//    PHONE_TAP) and round, and no button lies on another's taps (presenterBar.mjs). Laid out at 360, 390 and 414 with touch.
// 3. A published deck's logo sat under the caption at 390. The caption keeps clear of it on every width
//    (presenterBar.mjs captionPlaceSx).
// 4. /courses had no <title> of its own: it is "Courses · Slatebox", on the server and once the page runs.
// 5. A test agent's SVG tool was described as "draws notes and lines on the slate"; an SVG picture never comes in.
// Run: node --import ./scripts/one-engine.mjs --test scripts/present-polish.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { CAPTION_BY_CLOSE, LOGO, ONE_ROW, PHONE_BAR, PHONE_TAP, TAP, besidePanelSx, captionPlaceSx, phoneBarSx } from '../web/app/imports/ui/components/presentations/presenterBar.mjs'
import { addNoteOps } from '../web/app/server/agents/suggestions.mjs'
import { sceneLayout } from '../web/app/imports/ui/components/presentations/sceneStops.mjs'
import { DOC_TITLE, PAGE_TITLE } from '../web/app/imports/ui/components/learn/catalog/catalogCopy.mjs'
import { withPageTitle } from '../web/app/server/library/item-meta.mjs'
import { capabilitySummary } from '../enterprise/server/tools.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const require = createRequire(import.meta.url)
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
let chromium = null
try { ({ chromium } = require('playwright')) } catch { chromium = null }
const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const mui = (name) => { const m = appRequire(`@mui/material/${name}`); return m.default ?? m }
const icon = (name) => { const m = appRequire(`@mui/icons-material/${name}`); return m.default ?? m }
const [Box, Button, IconButton, Typography] = ['Box', 'Button', 'IconButton', 'Typography'].map(mui)
const { ThemeProvider, createTheme } = appRequire('@mui/material/styles')
const h = React.createElement

// ---- 1. a kept photo note, drawn live --------------------------------------------------------------------------------

const PICTURE = 'https://files.slatebox.test/2026/12/12/u_owner_a.png'
// A tiny PNG for the picture's address (the browser draws it; its pixels do not matter).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

// A photo note as an agent's suggestion stores it (add_nodes photo through the engine), read back as Keep re-adds it.
function keptPhotoOps() {
  const made = applyPlanToJSON({ options: { id: 's', name: 'Kept' }, nodes: [] }, {
    message: 'A picture', operations: [{ kind: 'add_nodes', count: 1, ids: ['p0'], photo: { url: PICTURE, width: 96, height: 64 }, x: 120, y: 80 }],
  })
  return { node: made.slate.nodes[0], ops: addNoteOps(made.slate.nodes[0]) }
}

test('Keep re-adds a photo or video note with no fill change, so an open canvas does not paint over its picture', () => {
  const { node, ops } = keptPhotoOps()
  assert.equal(node.options.backgroundColor, '#7aa2c8', 'the stored note has the engine\'s default fill under its picture')
  assert.deepEqual(ops[0].photo, { url: PICTURE, width: 96, height: 64 })
  for (const op of ops.slice(1)) {
    assert.equal(op.changes?.backgroundColor, undefined, 'no fill change after the add')
    assert.equal(op.changes?.opacity, undefined, 'nor the default opacity (it rides in the same package)')
  }
  // its other keys still come along (the border, the words' look)
  assert.equal(ops[1].changes.borderColor, '#333333')
  // a video note too: its poster is its face
  const video = addNoteOps({ options: { id: 'v', xPos: 0, yPos: 0, width: 320, height: 180, text: '', backgroundColor: '#111111', opacity: 1, image: 'https://i.ytimg.com/vi/abc/hq.jpg', media: { url: 'https://www.youtube.com/watch?v=abc', provider: 'youtube', id: 'abc' } } })
  assert.ok(video[0].media)
  for (const op of video.slice(1)) assert.equal(op.changes?.backgroundColor, undefined)
  // a see-through photo keeps its opacity (the person chose it)
  const faint = addNoteOps({ ...node, options: { ...node.options, opacity: 0.5 } })
  assert.equal(faint[1].changes.opacity, 0.5)
  // a plain note keeps its fill
  const plain = addNoteOps({ options: { id: 'n', xPos: 0, yPos: 0, width: 160, height: 80, text: 'Hi', backgroundColor: '#ffcc00' } })
  assert.equal(plain[1].changes.backgroundColor, '#ffcc00')
})

// The engine's own browser build, served at http://engine.test/, on a page with one slate.
const engineDist = join(realpathSync(fileURLToPath(new URL('../web/app/node_modules/slateboxjs', import.meta.url))), 'dist')
async function engineTab(browser) {
  const tab = await browser.newPage()
  const errors = []
  tab.on('pageerror', (error) => errors.push(error.message))
  await tab.route('https://files.slatebox.test/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }))
  await tab.route('http://engine.test/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/') {
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="margin:0"><div id="app" style="width:1000px;height:700px"></div>
<script type="module">import SlateboxJS, { SlateOperations } from '/dist/slateboxjs.mjs'; window.SlateboxJS = SlateboxJS; window.SlateOperations = SlateOperations; window.engineReady = true</script></body>` })
    }
    if (!path.startsWith('/dist/') || path.includes('..')) return route.fulfill({ status: 404, body: '' })
    const file = join(engineDist, path.slice('/dist/'.length))
    return route.fulfill({ contentType: extname(file) === '.css' ? 'text/css' : 'text/javascript', body: readFileSync(file) })
  })
  await tab.goto('http://engine.test/')
  await tab.waitForFunction(() => window.engineReady === true)
  return { tab, errors }
}

// Keep as an open canvas draws it (executeSlateOperations: SlateOperations.applySlateOperations, a run the server holds),
// then how the note's shape is filled.
const keepOnCanvas = (tab, ops) => tab.evaluate(async (operations) => {
  document.querySelector('#app').innerHTML = ''
  const slate = window.SlateboxJS('#app', { viewPort: { originalWidth: 1000, originalHeight: 700 }, panZoom: { enabled: false } })
  await new Promise((done) => setTimeout(done, 200))
  const run = window.SlateOperations.applySlateOperations(slate, { message: 'Keep', operations }, { replay: true, send: false })
  await run.applied
  await new Promise((done) => setTimeout(done, 200))
  const node = (slate.v2 ?? slate).nodes.one('p0')
  const shape = node?.contentPath ?? node?.backgroundRect
  const fill = String(shape?.attr?.('fill') ?? '')
  const pattern = /^url\(#(.+)\)$/.exec(fill)?.[1]
  const image = pattern ? document.getElementById(pattern)?.querySelector('image') : null
  return { found: Boolean(node), fill, picture: image?.getAttribute('href') || image?.getAttribute('xlink:href') || null }
}, ops)

test('a kept photo note draws its picture on an open canvas at once, not a blue box (real engine, real browser)', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const browser = await chromium.launch()
  try {
    const { tab, errors } = await engineTab(browser)
    const { ops } = keptPhotoOps()
    const kept = await keepOnCanvas(tab, ops)
    assert.equal(kept.found, true)
    assert.match(kept.fill, /^url\(#/, `the note is filled with its picture (fill ${kept.fill})`)
    assert.equal(kept.picture, PICTURE)
    // The fill change Keep used to send once painted the note blue over its picture (the walk). Since engine-lean
    // (slateboxjs faaba6a9, Node.applyShapeFill) the engine draws the picture again on any new fill, so even that old
    // operation keeps the picture: two guards now (addNoteOps drops the fill, tested above; the engine keeps the picture).
    const old = ops.map((op) => (op.kind === 'update_nodes' ? { ...op, changes: { ...op.changes, backgroundColor: '#7aa2c8', opacity: 1 } } : op))
    const before = await keepOnCanvas(tab, old)
    assert.match(before.fill, /^url\(#/, `a fill change keeps the picture in the engine too (fill ${before.fill})`)
    assert.equal(before.picture, PICTURE)
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})

// ---- 2. the presenter bar's buttons on a touch phone ----------------------------------------------------------------

// The app's theme's touch-phone rule (muiThemes.js), which the bar's buttons meet.
const appTheme = () => createTheme({
  components: {
    MuiButton: { styleOverrides: { root: { borderRadius: 24, [PHONE_TAP]: { minHeight: TAP } } } },
    MuiIconButton: { styleOverrides: { root: { [PHONE_TAP]: { minWidth: TAP, minHeight: TAP } } } },
  },
})

// The owner's styled-deck bar as BasePresent.jsx lays it out (the pill, Play, Previous and Next, the presenter's tools).
function ownerBar({ rules = true } = {}) {
  const chrome = { ink: '#fff' }
  const phone = rules ? phoneBarSx(chrome) : {}
  const iconButton = (label, Icon) => h(IconButton, { 'aria-label': label, key: label, sx: { color: '#fff' } }, h(icon(Icon)))
  return h(ThemeProvider, { theme: appTheme() }, h(Box, {
    className: 'sb-presentation-controls',
    sx: {
      position: 'absolute', bottom: 10, left: 0, right: 0, margin: '0 auto', width: 'fit-content', maxWidth: 'calc(100% - 20px)', boxSizing: 'border-box',
      display: 'flex', flexWrap: 'nowrap', justifyContent: 'center', alignItems: 'center', gap: 0.5, bgcolor: 'rgba(0,0,0,0.38)',
      py: 0.5, pl: 0.75, pr: 0.75, borderRadius: '999px', '& .MuiIconButton-root': { color: '#fff', p: 1 },
      ...phone,
    },
  },
  h(Button, { className: 'sb-presentation-play', 'aria-label': 'Play presentation', variant: 'contained', sx: { minWidth: 'auto', width: 40, height: 40, borderRadius: '50%', p: 0 } }, h(icon('PlayArrow'))),
  h(Box, { className: 'sb-presentation-nav', sx: { display: 'flex', gap: 1 } }, iconButton('Previous', 'NavigateBefore'), iconButton('Next', 'NavigateNext')),
  iconButton('Refine presentation', 'AutoFixHigh'), iconButton('Speaker notes', 'SpeakerNotes'), iconButton('More presenter options', 'MoreHoriz'),
  h(Box, { className: 'sb-presentation-steps', sx: { width: 'auto', minWidth: 52, px: 1.25, height: 32, borderRadius: '999px', bgcolor: '#fff', color: '#000', display: 'flex', alignItems: 'center' } }, '3 / 12')))
}
const page = (body) => `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>body{margin:0;font:400 16px Arial,sans-serif}
.stage{position:relative;width:100vw;height:100vh;overflow:hidden;background:#123}</style></head><body><div class="stage">${renderToStaticMarkup(body)}</div></body></html>`

// Each button's box, and whether a tap 20px from its middle, each way, is its own.
const measureButtons = (tab) => tab.evaluate(() => {
  const vw = document.documentElement.clientWidth
  return [...document.querySelectorAll('.sb-presentation-controls .MuiIconButton-root, .sb-presentation-play')].map((el) => {
    const r = el.getBoundingClientRect()
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    const probe = (dx, dy) => { const at = document.elementFromPoint(cx + dx, cy + dy); return Boolean(at && (at === el || el.contains(at))) }
    return {
      label: el.getAttribute('aria-label'), width: r.width, height: r.height, radius: getComputedStyle(el).borderTopLeftRadius,
      own: [[0, 20], [0, -20], [20, 0], [-20, 0]].every(([dx, dy]) => probe(dx, dy)), inside: r.left >= -0.5 && r.right <= vw + 0.5,
    }
  })
})

test('on a touch phone the bar\'s buttons are 44px each way, round, and each keeps its own taps (360, 390, 414)', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const browser = await chromium.launch()
  try {
    for (const width of [360, 390, 414]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
      const tab = await context.newPage()
      assert.equal(await tab.evaluate(() => matchMedia('(pointer: coarse)').matches), true, 'a touch screen')
      await tab.setContent(page(ownerBar()))
      const buttons = await measureButtons(tab)
      assert.equal(buttons.length, 6)
      for (const b of buttons) {
        assert.deepEqual([b.width, b.height], [TAP, TAP], `${b.label} at ${width}px: a finger's size, and a circle`)
        assert.equal(b.radius, '50%', `${b.label}: round`)
        assert.ok(b.own, `${b.label} at ${width}px: every tap on it is its own`)
        assert.ok(b.inside, `${b.label} at ${width}px: inside the screen`)
      }
      // the everyday bar is one row
      const height = await tab.evaluate(() => document.querySelector('.sb-presentation-controls').getBoundingClientRect().height)
      assert.ok(height <= 54, `one row at ${width}px (${height}px)`)
      // Revert check: without the bar's phone rules Play is a narrow oval, pressed together by the others.
      await tab.setContent(page(ownerBar({ rules: false })))
      const play = (await measureButtons(tab)).find((b) => b.label === 'Play presentation')
      assert.ok(play.width < TAP, `Play without them at ${width}px: ${play.width}`)
      await context.close()
    }
    // A wide screen with a mouse: none of it applies.
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const tab = await context.newPage()
    await tab.setContent(page(ownerBar()))
    const wide = await measureButtons(tab)
    assert.equal(wide.find((b) => b.label === 'Play presentation').width, 40)
    assert.equal(wide.find((b) => b.label === 'Next').width, 40)
    await context.close()
  } finally {
    await browser.close()
  }
})

test('beside the open scene panel the bar keeps to its room: the chip that says who directed it waits behind More on a small laptop', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const base = app('imports/ui/components/presentations/BasePresent.jsx')
  assert.match(base, /\.\.\.\(asked\?\.bar && \{ left: asked\.bar\.left, .+ \.\.\.besidePanelSx\(asked\.bar\.width\) \}\),/)
  assert.match(app('imports/ui/components/PresentSlate.jsx'), /label="Directed by Slatebox" className="sb-presentation-plan-chip"/)
  const part = (className, width) => h(Box, { key: className, className, sx: { width, height: 48, flexShrink: 0 } })
  const browser = await chromium.launch()
  try {
    for (const width of [900, 930, 1024, 1100, 1180, 1280, 1440]) {
      const { bar } = sceneLayout({ width, height: 800 })
      const tab = await browser.newPage({ viewport: { width, height: 800 } })
      const measure = async (rules) => {
        // (Play, back and next, the wand, the style, the switch of the step, the sound, the notes, More and the count, as wide as they are there)
        await tab.setContent(page(h(Box, { className: 'sb-bar', sx: { position: 'absolute', left: bar.left, width: 'fit-content', transform: `translateX(calc(${bar.width / 2}px - 50%))`, bottom: bar.bottom, display: 'flex', flexWrap: 'nowrap', gap: 1, px: 0.75, py: 0.75, ...rules } },
          part('play', 48), part('nav', 88), part('sb-presentation-plan-chip', 140), part('wand', 40), part('style', 40), part('step', 158), part('speaker', 40), part('music', 40), part('notes', 40), part('more', 40), part('count', 62))))
        return tab.evaluate(() => { const r = document.querySelector('.sb-bar').getBoundingClientRect(); return { left: r.left, right: r.right, chip: document.querySelector('.sb-presentation-plan-chip').getBoundingClientRect().width > 0 } })
      }
      const at = await measure(besidePanelSx(bar.width))
      assert.ok(at.left >= bar.left && at.right <= bar.left + bar.width, `${width}px: from ${at.left} to ${at.right}, its room is ${bar.left} to ${bar.left + bar.width}`)
      assert.equal(at.chip, bar.width >= 840, `${width}px: the chip shows where there is room`)
      // Revert check: with the chip it lay over the panel, and its Play was cut off
      if (width === 1100) { const was = await measure({}); assert.ok(was.left < bar.left && was.right > bar.left + bar.width, 'the old bar') }
      await tab.close()
    }
  } finally {
    await browser.close()
  }
})

test('on a window as narrow as 600px the bar beside the open scene panel is one row, with every button in sight', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  assert.match(app('imports/ui/components/PresentSlate.jsx'), /<Box data-present-3d sx=/)
  const browser = await chromium.launch(), at = (name, width, more) => h(Box, { key: name, className: name, ...more, sx: { width, height: 48, flexShrink: 0 } })
  try {
    for (const width of [600, 640, 699]) {
      const { bar } = sceneLayout({ width, height: 800 }), tab = await browser.newPage({ viewport: { width, height: 800 } })
      const measure = async (rules) => {
        await tab.setContent(page(h(Box, { className: 'sb-bar', sx: { position: 'absolute', left: bar.left, width: 'fit-content', maxWidth: '100%', boxSizing: 'border-box', transform: `translateX(calc(${bar.width / 2}px - 50%))`, bottom: bar.bottom, display: 'flex', gap: 1, ...ONE_ROW, flexWrap: 'nowrap', px: 0.75, py: 0.75, ...rules } },
          at('sb-tool', 48), h(Box, { key: 'nav', className: 'sb-presentation-nav', sx: { display: 'flex', flexShrink: 0, gap: 1 } }, at('sb-tool', 40), at('sb-tool', 40)),
          ...['wand', 'style'].map((key) => h(React.Fragment, { key }, at('sb-tool', 40))), at('sb-tool', 158, { 'data-present-3d': '' }),
          ...['speaker', 'notes', 'more'].map((key) => h(React.Fragment, { key }, at('sb-tool', 40))), h(Box, { key: 'count', className: 'sb-presentation-steps sb-tool', sx: { width: 50, height: 50, flexShrink: 0, boxSizing: 'border-box' } }, '1 / 3'))))
        return tab.evaluate(() => [...document.querySelectorAll('.sb-tool')].map((tool) => { const r = tool.getBoundingClientRect(); return [r.left, r.right] }))
      }
      const good = (tools) => tools.every(([left, right], k) => left >= bar.left && right <= bar.left + bar.width && (!k || left >= tools[k - 1][1]))
      const now = await measure(besidePanelSx(bar.width))
      assert.ok(good(now), `${width}px: ${JSON.stringify(now)}`)
      // Revert check: the tools of the step asked for a row of their own, where there is one row, and Play was off the screen
      assert.ok(!good(await measure({})), `${width}px: the old bar`)
      await tab.close()
    }
  } finally {
    await browser.close()
  }
})

test('the bar\'s size for a finger is the app theme\'s', () => {
  const theme = app('imports/ui/common/muiThemes.js')
  assert.ok(theme.includes(`export const PHONE_TAP = '${PHONE_TAP}'`), 'the same query as the theme')
  assert.ok(theme.includes(`export const PHONE_TAP_MIN = ${TAP}`), 'the same size as the theme')
  assert.equal(phoneBarSx(null)[PHONE_BAR]['& .sb-presentation-play'].height, `${TAP}px`)
})

// ---- 3. the published deck's logo and its caption -------------------------------------------------------------------

// BasePresent.jsx's logo box and caption (its sx), with a long caption.
function stage({ logoShown, place = captionPlaceSx(logoShown) }) {
  return h(React.Fragment, null,
    logoShown && h(Box, { className: 'sb-presentation-logo', sx: { position: 'absolute', top: LOGO.top, left: LOGO.left, width: `${LOGO.width}px`, height: '45px', backgroundColor: '#fff', borderRadius: '4px', zIndex: 10 } }),
    h(Box, { className: 'sb-caption', sx: { position: 'absolute', top: { xs: 8, sm: 12 }, ...place, boxSizing: 'border-box', bgcolor: '#fff', p: { xs: 1, sm: 1.5 }, zIndex: 9, borderRadius: 2 } },
      h(Typography, { variant: 'h4', align: 'center', sx: { fontSize: 'clamp(16px, 2vw, 32px)' } }, 'Each team owns one lane, and every card moves left to right as the work moves forward')))
}
const measureStage = (tab) => tab.evaluate(() => {
  const box = (sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r && { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width } }
  return { logo: box('.sb-presentation-logo'), caption: box('.sb-caption'), vw: document.documentElement.clientWidth }
})
const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

test('a published deck\'s caption keeps clear of its logo at 360, 390, 414, 768, 1280 and 1440', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const browser = await chromium.launch()
  try {
    for (const width of [360, 390, 414, 768, 1280, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, ...(width < 600 && { isMobile: true, hasTouch: true }) })
      const tab = await context.newPage()
      await tab.setContent(page(stage({ logoShown: true })))
      const { logo, caption, vw } = await measureStage(tab)
      assert.ok(!overlaps(logo, caption), `at ${width}px the caption (${caption.left}-${caption.right}) is clear of the logo (${logo.left}-${logo.right})`)
      assert.ok(caption.left >= logo.right + 8 - 0.5 || caption.top >= logo.bottom, `a gap after the logo at ${width}px`)
      assert.ok(caption.right <= vw - 12 + 0.5, `inside the screen at ${width}px`)
      assert.ok(caption.width <= 900.5)
      // wide enough to read on a phone, and centered on the screen when that leaves the logo clear
      if (width < 600) assert.ok(caption.width >= vw - 80 - 0.5, `the caption takes the room it has at ${width}px (${caption.width})`)
      if (width >= 1100) assert.ok(Math.abs((caption.left + caption.right) / 2 - vw / 2) < 1, `centered at ${width}px`)
      // with no logo (the editor, an embed) the caption is as before: 12px a side, centered
      await tab.setContent(page(stage({ logoShown: false })))
      const bare = await measureStage(tab)
      assert.ok(Math.abs((bare.caption.left + bare.caption.right) / 2 - vw / 2) < 1)
      assert.ok(Math.abs(bare.caption.width - Math.min(900, vw - 24)) < 1)
      // Revert check: at a phone's width the old place (no room for the logo) put the caption over it (the walk).
      if (width < 600) {
        await tab.setContent(page(stage({ logoShown: true, place: captionPlaceSx(false) })))
        const old = await measureStage(tab)
        assert.ok(overlaps(old.logo, old.caption), `the old caption sat over the logo at ${width}px`)
      }
      await context.close()
    }
  } finally {
    await browser.close()
  }
})

// The presenter's caption and the button that closes, which floats over the stage's corner: where PresenterFrame.jsx puts it
// and what it says to the caption, alone or with words beside it (a live presentation).
const frameSource = app('imports/ui/components/presentations/PresenterFrame.jsx')
test('the presenter\'s words keep clear of the button that closes, alone, with words beside it, and beside the open panel', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const [, live, alone] = frameSource.match(/\.\.\.\(immersive && \(status \? \{ ('--sb-caption-top': '\d+px') \} : \{ ('--sb-caption-sides': '\d+px') \}\)\)/)
  assert.match(frameSource, /top: \{ xs: 8, sm: 'var\(--sb-stage-top, 12px\)' \}, right: \{ xs: 8, sm: 'var\(--sb-stage-right, 12px\)' \}/)
  const said = (words) => Object.fromEntries([words.split(': ').map((part) => part.replaceAll("'", ''))])
  const browser = await chromium.launch()
  try {
    for (const width of [360, 390, 600, 768, 1000, 1024, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 844 } })
      const tab = await context.newPage()
      const edge = width < 600 ? 8 : 12
      const boxes = async (vars, buttonWidth, sx) => {
        await tab.setContent(page(h(Box, { sx: { position: 'absolute', inset: 0, ...vars } },
          h(Box, { className: 'sb-close', sx: { position: 'absolute', top: edge, right: edge, width: buttonWidth, height: 36 } }),
          h(Box, { className: 'sb-caption', sx: { position: 'absolute', ...captionPlaceSx(false), ...sx, boxSizing: 'border-box', p: { xs: 1, sm: 1.5 } } }, h(Typography, { variant: 'h4', align: 'center', sx: { fontSize: 'clamp(16px, 2vw, 32px)' } }, 'Each team owns one lane, and every card moves left to right as the work moves forward')))))
        return tab.evaluate(() => ['.sb-close', '.sb-caption'].map((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }))
      }
      for (const [vars, buttonWidth] of [[said(alone), 36], [said(live), 236]]) {
        const [close, words] = await boxes(vars, buttonWidth, CAPTION_BY_CLOSE)
        assert.ok(!overlaps(close, words), `at ${width}px the words (${words.left}-${words.right}, from ${words.top}) are clear of the button (from ${close.left}, to ${close.bottom})`)
        assert.ok(words.right - words.left >= Math.min(900, width - 112) - 0.5 && Math.abs((words.left + words.right) / 2 - width / 2) < 1, 'as wide as there is room, centered')
      }
      // Revert check: where the caption sat before, it lay under the button on any screen under 1000px
      if (width < 1000) { const [close, words] = await boxes(said(alone), 36, { top: { xs: 8, sm: 12 } }); assert.ok(overlaps(close, words), `the old place at ${width}px`) }
      await context.close()
    }
  } finally {
    await browser.close()
  }
})

test('BasePresent places the caption with captionPlaceSx, by whether its logo shows', () => {
  const base = app('imports/ui/components/presentations/BasePresent.jsx')
  assert.match(base, /const logoShown = !isEditable && !curPresentation\.isEmbedded/)
  assert.match(base, /\{logoShown && \(\n\s+<Box\n\s+className="sb-presentation-logo"/)
  assert.match(base, /top: LOGO\.top,\n\s+left: LOGO\.left,\n\s+width: `\$\{LOGO\.width\}px`,/)
  // on the live stage the words stand at the foot, over the controls, where no logo is; over the slate's drawing at the top, clear of it
  assert.match(base, /isLive \? \{ bottom: `\$\{Number\(wordsFrom \+ WORDS_OFF\)\}px`, \.\.\.captionPlaceSx\(false\) \}/)
  assert.match(base, /: \{ top: \{ xs: 8, sm: 12 \}, \.\.\.captionPlaceSx\(logoShown\), \.\.\.\(isEditable && CAPTION_BY_CLOSE\) \}/)
})

// ---- 4. /courses has a title of its own ----------------------------------------------------------------------------

test('/courses is titled "Courses · Slatebox" on the server and in the page', () => {
  assert.equal(DOC_TITLE, `${PAGE_TITLE} · Slatebox`)
  assert.equal(DOC_TITLE, 'Courses · Slatebox')
  // as Library and My courses name theirs
  assert.match(app('imports/ui/pages/Library.jsx'), /document\.title = LIBRARY_DOC_TITLE \}/)
  assert.match(app('imports/ui/pages/Courses.jsx'), /useEffect\(\(\) => \{ document\.title = DOC_TITLE \}, \[\]\)/)
  // the server's page (what a crawler, a share preview and the browser tab read before the app runs)
  const startup = app('server/startup.js')
  assert.match(startup, /import \{ DOC_TITLE as COURSES_DOC_TITLE \} from '\.\.\/imports\/ui\/components\/learn\/catalog\/catalogCopy\.mjs'/)
  const block = startup.slice(startup.indexOf("if (pathname === '/courses') {"))
  assert.match(block.slice(0, block.indexOf('return')), /pageTitles\.set\(sink\.request, COURSES_DOC_TITLE\)/)
  assert.equal(withPageTitle('<meta charset="utf-8"><title>Slatebox</title>', DOC_TITLE), '<meta charset="utf-8"><title>Courses · Slatebox</title>')
})

// ---- 5. an SVG tool's words ------------------------------------------------------------------------------------------

test('an agent\'s SVG tool is not said to draw notes and lines: its SVG pictures are left out', () => {
  const tool = (name, description = '') => ({ name, title: '', description, group: 'lookup' })
  const lands = (t) => capabilitySummary([t]).lookups[0].lands
  for (const name of ['get_svg', 'svg_picture', 'render_svg_chart', 'export_diagram_svg']) {
    assert.equal(lands(tool(name)), 'adds notes; its SVG pictures are left out', name)
    assert.doesNotMatch(lands(tool(name)), /draws notes and lines/, name)
  }
  // a diagram tool still draws, a picture tool still adds pictures, a search still cites
  assert.equal(lands(tool('mermaid_render')), 'draws notes and lines on the slate')
  assert.equal(lands(tool('get_png_picture')), 'adds picture notes')
  assert.equal(lands(tool('web_search')), 'adds notes with sources')
  assert.equal(lands(tool('status', 'Returns an SVG badge')), 'adds notes; its SVG pictures are left out', 'by its description when its name says nothing')
})
