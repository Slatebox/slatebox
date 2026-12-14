// Present polish (v2.21.0 walks, 2026-12-12):
// 1. A kept agent photo note drew as a plain blue box until a reload. Keeping re-adds the note (add_nodes photo) and then
//    writes its other keys (update_nodes), the fill among them; an open canvas draws a fill change by painting the note's
//    shape with the color, over the picture. A note whose picture is its whole face (a photo, a video's poster) is kept
//    with no fill change (suggestions.mjs addNoteOps). Laid out here on the real engine in a real browser.
// 2. On a touch phone the theme's 44px minimum (muiThemes.js PHONE_TAP) won over the presenter bar's sizes: Play became
//    a 36x44 oval and the 32px icons grew to 44. On the bar the icons keep their size and stay round, and the 44px target
//    is an invisible ::before centered on each (presenterBar.mjs). Laid out at 360, 390 and 414 with touch.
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
import { LOGO, PHONE_BAR, PHONE_TAP, TAP, captionPlaceSx, phoneBarSx } from '../web/app/imports/ui/components/presentations/presenterBar.mjs'
import { addNoteOps } from '../web/app/server/agents/suggestions.mjs'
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
function ownerBar({ tapRules = true } = {}) {
  const chrome = { ink: '#fff' }
  const phone = phoneBarSx(chrome)
  if (!tapRules) delete phone[PHONE_TAP]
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
  iconButton('Refine presentation', 'AutoFixHigh'), iconButton('Wear a style', 'Palette'), iconButton('Speaker notes', 'SpeakerNotes'), iconButton('More presenter options', 'MoreHoriz'),
  h(Box, { className: 'sb-presentation-steps', sx: { width: 'auto', minWidth: 52, px: 1.25, height: 32, borderRadius: '999px', bgcolor: '#fff', color: '#000', display: 'flex', alignItems: 'center' } }, '3 / 12')))
}
const page = (body) => `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>body{margin:0;font:400 16px Arial,sans-serif}
.stage{position:relative;width:100vw;height:100vh;overflow:hidden;background:#123}</style></head><body><div class="stage">${renderToStaticMarkup(body)}</div></body></html>`

// Each button's box, its ::before (the tap target) and whether a tap 20px right of its middle (outside a 32px icon,
// inside 44px) reaches it.
const measureButtons = (tab) => tab.evaluate(() => {
  const vw = document.documentElement.clientWidth
  return [...document.querySelectorAll('.sb-presentation-controls .MuiIconButton-root, .sb-presentation-play')].map((el) => {
    const r = el.getBoundingClientRect()
    const before = getComputedStyle(el, '::before')
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    const probe = (dx, dy) => { const at = document.elementFromPoint(cx + dx, cy + dy); return Boolean(at && (at === el || el.contains(at))) }
    return {
      label: el.getAttribute('aria-label'), width: r.width, height: r.height, radius: getComputedStyle(el).borderTopLeftRadius,
      tapWidth: parseFloat(before.width) || 0, tapHeight: parseFloat(before.height) || 0, content: before.content,
      // straight down from the middle, 20px: outside the 32px icon, inside the 44px target, and clear of the neighbors
      reachedBelow: probe(0, 20), inside: r.left >= -0.5 && r.right <= vw + 0.5,
      // the icon's own face, just inside each edge: a neighbor's tap target never takes a tap on it
      faceOwn: [-1, 1].every((side) => probe(side * (r.width / 2 - 1.5), 0)),
    }
  })
})

test('on a touch phone the bar\'s icons stay round at their size, and each still takes a 44px tap (360, 390, 414)', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const browser = await chromium.launch()
  try {
    for (const width of [360, 390, 414]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
      const tab = await context.newPage()
      assert.equal(await tab.evaluate(() => matchMedia('(pointer: coarse)').matches), true, 'a touch screen')
      await tab.setContent(page(ownerBar()))
      const buttons = await measureButtons(tab)
      assert.equal(buttons.length, 7)
      for (const b of buttons) {
        const size = b.label === 'Play presentation' ? 36 : 32
        assert.deepEqual([b.width, b.height], [size, size], `${b.label} at ${width}px: a ${size}px circle, not an oval`)
        assert.equal(b.radius, '50%', `${b.label}: round`)
        assert.deepEqual([b.tapWidth, b.tapHeight], [TAP, TAP], `${b.label} at ${width}px: a 44px tap target`)
        assert.equal(b.content, '""', 'the target draws nothing')
        assert.ok(b.reachedBelow, `${b.label} at ${width}px: a tap past its icon, inside 44px, reaches it`)
        assert.ok(b.faceOwn, `${b.label} at ${width}px: a tap on its own face, by either edge, is its own (not a neighbor's)`)
        assert.ok(b.inside, `${b.label} at ${width}px: inside the screen`)
      }
      // the everyday bar is one row
      const height = await tab.evaluate(() => document.querySelector('.sb-presentation-controls').getBoundingClientRect().height)
      assert.ok(height <= 48, `one row at ${width}px (${height}px)`)
      // Revert check: without the bar's touch rules the theme's minimum wins, and Play is a 36x44 oval (the walk).
      await tab.setContent(page(ownerBar({ tapRules: false })))
      const old = await measureButtons(tab)
      const play = old.find((b) => b.label === 'Play presentation')
      assert.deepEqual([play.width, play.height], [36, 44], `the old Play at ${width}px was an oval`)
      assert.equal(old.find((b) => b.label === 'Next').width, 44, 'and the icons grew to 44')
      await context.close()
    }
    // A wide screen with a mouse: none of it applies.
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const tab = await context.newPage()
    await tab.setContent(page(ownerBar()))
    const wide = await measureButtons(tab)
    assert.equal(wide.find((b) => b.label === 'Play presentation').width, 40)
    assert.equal(wide.find((b) => b.label === 'Next').tapWidth, 0, 'no tap target off a phone')
    await context.close()
  } finally {
    await browser.close()
  }
})

test('the bar\'s touch rules use the app theme\'s touch-phone query and size, and sit inside the bar\'s phone rules', () => {
  const theme = app('imports/ui/common/muiThemes.js')
  assert.ok(theme.includes(`export const PHONE_TAP = '${PHONE_TAP}'`), 'the same query as the theme')
  assert.ok(theme.includes(`export const PHONE_TAP_MIN = ${TAP}`), 'the same size as the theme')
  const rules = phoneBarSx(null)
  assert.ok(rules[PHONE_BAR], 'the phone rules are unchanged')
  assert.equal(rules[PHONE_TAP]['& .MuiIconButton-root, & .sb-presentation-play'].minHeight, 0)
  assert.equal(rules[PHONE_TAP]['& .MuiIconButton-root::before, & .sb-presentation-play::before'].width, `${TAP}px`)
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

test('BasePresent places the caption with captionPlaceSx, by whether its logo shows', () => {
  const base = app('imports/ui/components/presentations/BasePresent.jsx')
  assert.match(base, /const logoShown = !isEditable && !curPresentation\.isEmbedded/)
  assert.match(base, /\{logoShown && \(\n\s+<Box\n\s+className="sb-presentation-logo"/)
  assert.match(base, /top: LOGO\.top,\n\s+left: LOGO\.left,\n\s+width: `\$\{LOGO\.width\}px`,/)
  assert.match(base, /top: \{ xs: 8, sm: 12 \},\n\s+\.\.\.captionPlaceSx\(logoShown\),/)
})

// ---- 4. /courses has a title of its own ----------------------------------------------------------------------------

test('/courses is titled "Courses · Slatebox" on the server and in the page', () => {
  assert.equal(DOC_TITLE, `${PAGE_TITLE} · Slatebox`)
  assert.equal(DOC_TITLE, 'Courses · Slatebox')
  // as Library and My courses name theirs
  assert.match(app('imports/ui/pages/Library.jsx'), /document\.title = 'Library · Slatebox'/)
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
