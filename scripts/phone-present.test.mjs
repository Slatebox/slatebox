// The presenter on a phone (v2.20.0 walks, 2026-12-11):
// 1. At 390 the owner's control bar ran off the screen ("Previous" clipped, the step counter off the right edge). On a
//    phone the bar is icons and a compact counter (presenterBar.mjs): laid out here in a real browser at 360, 390 and
//    414, no part of it is outside the screen, for a styled deck's pill and for a plain deck's bar with its deck tools.
// 2. A board deck on the SVG player lit columns past the right edge at 390. On a phone the player now dims what the
//    camera does not show whole, as the live stage does (cutByScreen, litWithGround `off`).
// 3. A published board deck was not dressed in the presenter's style: the style rides in the publish record
//    (boardStyle) and the published page wears it (publishedBoardStyle, boardDress).
// Run: node --import ./scripts/one-engine.mjs --test scripts/phone-present.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { PHONE_BAR, TAP, phoneBarSx } from '../web/app/imports/ui/components/presentations/presenterBar.mjs'
import { cutByScreen, fitFrame } from '../web/app/imports/ui/components/presentations/presentationFraming.mjs'
import { isPhoneScreen } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { litWithGround } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { WORKSHOP_STYLE, boardDress, boardStyleOf, publishedBoardStyle } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { snapshotDeck } from '../web/app/server/library/snapshot.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const require = createRequire(import.meta.url)
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
let chromium = null
try { ({ chromium } = require('playwright')) } catch { chromium = null }
const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

const mui = (name) => { const m = appRequire(`@mui/material/${name}`); return m.default ?? m }
const icon = (name) => { const m = appRequire(`@mui/icons-material/${name}`); return m.default ?? m }
const [Box, Button, IconButton, Typography, CircularProgress] = ['Box', 'Button', 'IconButton', 'Typography', 'CircularProgress'].map(mui)
const h = React.createElement

// The owner's bar as BasePresent.jsx lays it out (its sx, its classes) with PresentSlate.jsx's presenter tools in it:
// a styled deck (chrome: the floating pill) or a plain one (deck tools: settings, versions, publish).
function ownerBar({ chrome, planning = false, ready = false, phoneRules = true }) {
  const iconButton = (label, Icon) => h(IconButton, { 'aria-label': label, key: label, sx: { color: '#fff' } }, h(icon(Icon)))
  const sx = {
    position: 'absolute', bottom: 0, left: 0, right: 0, margin: '0 auto', width: 'fit-content', maxWidth: '100%', boxSizing: 'border-box',
    zIndex: 10, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 1,
    bgcolor: chrome ? 'rgba(0,0,0,0.38)' : '#333', px: 1, pr: 1.5, pt: 1, pb: 0.5,
    ...(chrome && {
      bottom: { xs: 10, sm: 16 }, py: 0.5, pl: 0.75, pr: 0.75, gap: 0.5, flexWrap: 'nowrap', borderRadius: '999px',
      maxWidth: 'calc(100% - 20px)', boxShadow: 'none', '& .MuiIconButton-root': { color: '#fff', p: 1 },
    }),
    ...(phoneRules ? phoneBarSx(chrome) : {}),
  }
  const tools = chrome
    ? [iconButton('Refine presentation', 'AutoFixHigh'), h(Box, { component: 'span', key: 'style', sx: phoneRules ? { [PHONE_BAR]: { display: 'none' } } : null }, iconButton('Wear a style', 'Palette')), iconButton('Speaker notes', 'SpeakerNotes'), iconButton('More presenter options', 'MoreHoriz')]
    : [iconButton('Refine presentation', 'AutoFixHigh'), iconButton('Speaker notes', 'SpeakerNotes'), iconButton('Presentation Settings', 'Settings'),
      h(Button, { key: 'v', variant: 'outlined', size: 'small', sx: { color: '#fff' } }, 'Version 3 of 3'),
      h(Button, { key: 'p', size: 'small', sx: { color: '#fff' } }, 'Publish to anyone with the link')]
  return h(Box, { className: 'sb-presentation-controls', sx },
    h(Button, { className: 'sb-presentation-play', 'aria-label': 'Play presentation', variant: 'contained', sx: { minWidth: 'auto', width: chrome ? 40 : 48, height: chrome ? 40 : 48, borderRadius: '50%', p: 0 } }, h(icon('PlayArrow'))),
    h(Box, { className: 'sb-presentation-nav', sx: { display: 'flex', gap: 1 } }, iconButton('Previous', 'NavigateBefore'), iconButton('Next', 'NavigateNext')),
    planning && h(Box, { key: 'plan', sx: { display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0, whiteSpace: 'nowrap', color: '#fff' } },
      h(CircularProgress, { size: 14, color: 'inherit' }),
      h(Typography, { variant: 'caption', sx: { display: { xs: 'none', sm: 'inline' } } }, 'Planning with Slatebox…'),
      h(Typography, { variant: 'caption', sx: { display: { xs: 'inline', sm: 'none' } } }, 'Planning…')),
    ready && h(Box, { key: 'ready', sx: { display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0, whiteSpace: 'nowrap', color: '#fff' } },
      h(Typography, { variant: 'caption', sx: { whiteSpace: 'nowrap' } }, "Slatebox's plan is ready"),
      h(Button, { size: 'small', variant: 'outlined', color: 'inherit', sx: { minWidth: 0, py: 0, lineHeight: 1.6 } }, 'Use it')),
    ...tools,
    h(Box, { className: 'sb-presentation-steps', sx: { width: chrome ? 'auto' : 56, minWidth: chrome ? 52 : undefined, px: chrome ? 1.25 : 0, height: chrome ? 32 : 56, fontSize: chrome ? 13 : undefined, fontWeight: chrome ? 700 : undefined, borderRadius: chrome ? '999px' : '50%', bgcolor: '#fff', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' } }, '12 / 12'))
}
const page = (bar) => `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>body{margin:0;font:400 16px Arial,sans-serif}
.stage{position:relative;width:100vw;height:100vh;overflow:hidden;background:#123}</style></head><body><div class="stage">${renderToStaticMarkup(bar)}</div></body></html>`

// Every part of the bar (and the bar) inside the screen: { outside: [what is not] }.
async function measure(tab) {
  return tab.evaluate(() => {
    const bar = document.querySelector('.sb-presentation-controls')
    const vw = document.documentElement.clientWidth
    const vh = document.documentElement.clientHeight
    const parts = [bar, ...bar.querySelectorAll('*')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
    const outside = parts.filter((el) => { const r = el.getBoundingClientRect(); return r.left < -0.5 || r.right > vw + 0.5 || r.top < -0.5 || r.bottom > vh + 0.5 })
      .map((el) => el.getAttribute('aria-label') || el.className.baseVal || String(el.className).split(' ').find((c) => c.startsWith('sb-')) || el.tagName)
    const row = (sel) => document.querySelector(sel)?.getBoundingClientRect()
    const buttons = [...bar.querySelectorAll('.MuiIconButton-root, .sb-presentation-play')].map((el) => [el.getAttribute('aria-label'), el.getBoundingClientRect()]).filter(([, r]) => r.width > 0)
    const small = buttons.filter(([, r]) => r.width < 44 || r.height < 44).map(([name]) => name)
    const over = buttons.flatMap(([a, p], i) => buttons.slice(i + 1).filter(([, q]) => Math.min(p.right, q.right) > Math.max(p.left, q.left) && Math.min(p.bottom, q.bottom) > Math.max(p.top, q.top)).map(([b]) => `${a} on ${b}`))
    return { outside, small, over, height: bar.getBoundingClientRect().height, play: row('.sb-presentation-play')?.width, steps: row('.sb-presentation-steps')?.height }
  })
}

const WIDTHS = [360, 390, 414]
const CASES = [
  { name: 'a styled deck', chrome: { ink: '#fff' } },
  { name: 'a styled deck while it is planned', chrome: { ink: '#fff' }, planning: true },
  { name: 'a styled deck with its plan ready', chrome: { ink: '#fff' }, ready: true },
  { name: 'a plain deck with its deck tools', chrome: null },
]

test('the owner\'s presenter bar fits a phone at 360, 390 and 414: no control outside the screen', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const browser = await chromium.launch()
  try {
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
      const tab = await context.newPage()
      for (const one of CASES) {
        await tab.setContent(page(ownerBar(one)))
        const got = await measure(tab)
        assert.deepEqual(got.outside, [], `${one.name} at ${width}px: outside the screen`)
        assert.deepEqual([got.small, got.over], [[], []], `${one.name} at ${width}px: every button is a finger's size, none on another`)
        assert.equal(got.steps, 28, `${one.name} at ${width}px: the counter is a compact pill`)
        // the owner's everyday bar (Play, Previous, Next, the three tools, the counter) is one row on a phone
        if (one.chrome && !one.planning && !one.ready) assert.ok(got.height <= 54, `${one.name} at ${width}px: one row (${got.height}px)`)
      }
      await context.close()
    }
    // Revert check: without the phone rules the styled deck's bar runs off the screen, as the walk found: the everyday
    // bar at 360, and at 390 once the plan's status joins it.
    const context = await browser.newContext({ viewport: { width: 360, height: 844 }, isMobile: true, hasTouch: true })
    const tab = await context.newPage()
    await tab.setContent(page(ownerBar({ chrome: { ink: '#fff' }, phoneRules: false })))
    assert.ok((await measure(tab)).outside.length > 0, 'the bar without its phone rules overflows a 360 screen')
    await tab.setViewportSize({ width: 390, height: 844 })
    await tab.setContent(page(ownerBar({ chrome: { ink: '#fff' }, planning: true, phoneRules: false })))
    assert.ok((await measure(tab)).outside.length > 0, 'the planning bar without its phone rules overflows a 390 screen')
    // and a wide screen keeps its full-size bar
    await tab.setViewportSize({ width: 1280, height: 800 })
    await tab.setContent(page(ownerBar({ chrome: { ink: '#fff' } })))
    const wide = await measure(tab)
    assert.deepEqual(wide.outside, [])
    assert.equal(wide.play, 40, 'a wide screen keeps the 40px Play')
    await context.close()
  } finally {
    await browser.close()
  }
})

test('the bar\'s phone rules: below 600px, spread last on BasePresent\'s bar, whose parts carry the classes they size', () => {
  assert.equal(PHONE_BAR, '@media (max-width: 599.95px)')
  const rules = phoneBarSx({ ink: '#fff' })[PHONE_BAR]
  assert.equal(rules.flexWrap, 'wrap', 'a row that cannot fit wraps, never runs off the screen')
  assert.deepEqual([rules['& .MuiIconButton-root'].width, rules['& .MuiIconButton-root'].height, rules['& .sb-presentation-play'].width], ['44px', '44px', '44px'])
  assert.equal(TAP, 44)
  assert.equal(phoneBarSx(null)[PHONE_BAR].borderRadius, undefined, 'a plain bar keeps its own corners')
  const base = app('imports/ui/components/presentations/BasePresent.jsx')
  assert.match(base, /\.\.\.phoneBarSx\(chrome, \{ roomy \}\),\n\s+\}\}\n\s+>/, 'the phone rules come last in the bar\'s sx')
  assert.match(base, /const roomy = !renderCustomControls\n/, 'the published player\'s own bar (no presenter tools) is the roomy one')
  // the published player's bar: Play and the icons 48px each way on a phone, no hidden target needed
  const roomy = phoneBarSx(null, { roomy: true })[PHONE_BAR]
  assert.equal(roomy['& .MuiIconButton-root'].width, '48px')
  assert.equal(roomy['& .MuiIconButton-root'].height, '48px')
  assert.equal(roomy['& .sb-presentation-play'].width, '48px')
  // Wear a style: off the live talk's bar on a phone, and behind More there
  const present = app('imports/ui/components/PresentSlate.jsx')
  assert.match(present, /sx=\{liveDeck \? \{ \[PHONE_BAR\]: \{ display: 'none' \} \} : null\}>\n\s+<IconButton\n\s+aria-label="Wear a style"/)
  assert.match(present, /data-present-style-more [^\n]+\n\s+sx=\{\{ display: 'none', gridColumn: '1 \/ -1', justifySelf: 'start', color: '#fff', \[PHONE_BAR\]: \{ display: 'inline-flex' \} \}\}>Wear a style</)
  assert.match(base, /className="sb-presentation-play"/)
  assert.match(base, /<Box className="sb-presentation-nav" sx=\{\{ display: 'flex', gap: 1 \}\}>/)
  assert.match(base, /<Tooltip title=\{pages \? 'Pages' : 'Presentation steps'\}>\n\s+<Box\n\s+className="sb-presentation-steps"/)
})

// A board of three lanes side by side, as the SVG player's layout has it: each lane a column (a ground) with its
// heading (a label, no fill) at the top and two cards in it.
function board() {
  const boxes = new Map()
  const labels = new Set()
  ;['a', 'b', 'c'].forEach((lane, i) => {
    const x = 40 + i * 320
    boxes.set(`lane-${lane}`, { x, y: 40, width: 300, height: 700 })
    boxes.set(`head-${lane}`, { x: x + 20, y: 60, width: 260, height: 50 })
    labels.add(`head-${lane}`)
    boxes.set(`card-${lane}1`, { x: x + 20, y: 140, width: 260, height: 120 })
    boxes.set(`card-${lane}2`, { x: x + 20, y: 300, width: 260, height: 120 })
  })
  return { boxes, labels }
}
const frameOf = (box) => ({ centerX: box.x + box.width / 2, centerY: box.y + box.height / 2, width: box.width, height: box.height, rotation: 0 })

test('the SVG player on a phone: a board step lights its lane, and the columns past the right edge stay dim', () => {
  const { boxes, labels } = board()
  const step = ['head-a', 'card-a1', 'card-a2']
  // the step's notes, as goToView frames them, on a 390 phone with the narrative over the top and the controls below
  const frame = frameOf({ x: 60, y: 60, width: 260, height: 360 })
  const here = { width: 390, height: 844, top: 72, bottom: 56 }
  assert.equal(isPhoneScreen({ w: here.width, h: here.height }), true)
  const cut = cutByScreen(boxes, frame, fitFrame(frame, here), here)
  for (const id of ['head-b', 'card-b1', 'head-c', 'lane-c']) assert.ok(cut.has(id), `${id} is cut at 390`)
  for (const id of step) assert.ok(!cut.has(id), `${id} is on screen`)
  const litIds = step.filter((id) => !cut.has(id))
  const lit = litWithGround(litIds, boxes, { labels, off: cut })
  // the step's lane stays lit as the ground of its cards; the neighbor lanes' headings are not lit as the row's labels
  assert.deepEqual([...lit].sort(), ['card-a1', 'card-a2', 'head-a', 'lane-a'])
  // the next lane's heading lies on a panel of its own, so on a wide screen it isn't lit with the row either
  assert.ok(!litWithGround(step, boxes, { labels }).has('head-b'))
  // Revert check: where no panel lies under the headings, without `off` the next one, past the right edge, is lit with the row (the walk's bug).
  const bare = new Map([...boxes].filter(([id]) => !id.startsWith('lane-')))
  assert.ok(litWithGround(step, bare, { labels }).has('head-b'))
  assert.ok(!litWithGround(step, bare, { labels, off: cut }).has('head-b'))
  // A wide screen is not a phone: the player lights the step as before.
  assert.equal(isPhoneScreen({ w: 1440, h: 900 }), false)
  // a rotated single note is straightened by the camera and measured turned the same way
  const turned = { x: 400, y: 400, width: 200, height: 100 }
  const level = cutByScreen(new Map([['n', turned]]), { ...frameOf(turned), rotation: 90 }, fitFrame({ ...frameOf(turned), width: 100, height: 200 }, here), here)
  assert.equal(level.size, 0)
})

test('the SVG player\'s wiring: a phone measures its room, cuts, and lights only what it shows whole', () => {
  const base = app('imports/ui/components/presentations/BasePresent.jsx')
  assert.match(base, /const cut = isPhoneScreen\(\{ w: here\.width, h: here\.height \}\) \? cutByScreen\(boxes, frame, fitFrame\(frame, here\), here\) : null/)
  assert.match(base, /const litIds = cut \? point\.nodeIds\.filter\(\(nodeId\) => !cut\.has\(String\(nodeId\)\)\) : point\.nodeIds/)
  assert.match(base, /const shown = litWithGround\(litIds, boxes, \{ labels, off: cut \}\)\n\s+litIds\.forEach\(\(nodeId\) => \{/)
  assert.match(base, /const own = new Set\(litIds\.map\(String\)\)/)
})

test('a published board deck wears the presenter\'s style: carried in the publish record, applied by the player', () => {
  // the publish record keeps a known style with player chrome, only for a deck over the slate's drawing
  assert.equal(publishedBoardStyle(WORKSHOP_STYLE), WORKSHOP_STYLE)
  assert.equal(publishedBoardStyle(boardStyleOf(null)), WORKSHOP_STYLE)
  assert.equal(publishedBoardStyle('no-such-style'), null)
  assert.equal(publishedBoardStyle({ id: WORKSHOP_STYLE }), null, 'an id, never an object as sent')
  assert.equal(publishedBoardStyle(WORKSHOP_STYLE, { direction: {}, style: 'x' }), null, 'a deck with its own look wears that')
  assert.ok(boardDress(publishedBoardStyle(WORKSHOP_STYLE)), 'the player dresses the stage, caption and controls in it')
  // a library copy of the published deck keeps it too
  assert.equal(snapshotDeck({ name: 'Board', viewpoints: [], boardStyle: WORKSHOP_STYLE, userId: 'u1' }).boardStyle, WORKSHOP_STYLE)

  const presenter = app('imports/ui/components/PresentSlate.jsx')
  assert.match(presenter, /boardStyle: curPresentation\.deckLook \? null : curPresentation\.boardStyle \?\? null,/, 'the presenter sends the dress it wears')
  const server = app('server/methods/presentations.js')
  assert.match(server, /check\(boardStyle, Match\.Maybe\(String\)\)/)
  assert.match(server, /const dress = publishedBoardStyle\(boardStyle, look\)/)
  assert.match(server, /\$unset: \{ imageUrl: '', imageWidth: '', imageHeight: '', \.\.\.\(dress \? \{\} : \{ boardStyle: '' \}\)[,} ]/)
  assert.match(server, /\.\.\.\(dress \? \{ boardStyle: dress \} : \{\}\),/)
  const player = app('imports/ui/components/PresentPublishedSlate.jsx')
  assert.match(player, /boardStyle: styled \? null : publishedBoardStyle\(pinnedPrezi\.boardStyle\),/, 'the published page puts it on the stage (BasePresent boardDress)')
  assert.match(app('imports/ui/components/presentations/BasePresent.jsx'), /const dress = isLive \? null : boardDress\(curPresentation\.boardStyle\)/)
})
