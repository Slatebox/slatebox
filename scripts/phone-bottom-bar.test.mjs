// The bar under the canvas on a phone: "+ Add", "Ask Slatebox" and Edit or Done stand side by side. At 320px Add covered
// the start of "Ask Slatebox" and Done covered its arrow. The real bar, laid out in Chromium with the app's font.
// Run: node --import ./scripts/one-engine.mjs --test scripts/phone-bottom-bar.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { browserSkip } from './lib/test-skips.mjs'

const { React, chromium, laidOut, load } = await import('./lib/render-in-chromium.mjs')
const { default: CanvasBottomBar } = await load('imports/ui/components/CanvasBottomBar.jsx')
const { default: PhoneModeButton } = await load('imports/ui/components/PhoneModeButton.jsx')
const { default: AddIcon } = await import('app:@mui/icons-material/Add')
const css = readFileSync(new URL('../web/app/imports/ui/components/stylebar/bar.css', import.meta.url), 'utf8')

test('Connecting and its Cancel stand whole over the tools of the smallest phone on its side', () => {
  const sideways = css.match(/@media \(min-width: 520px\) and \(max-height: 419\.95px\) \{ \.sb-line-tool-status\[data-mode='phone'\] \{ bottom: (\d+)px; \} \}/)
  assert.ok(sideways && css.indexOf(sideways[0]) > css.indexOf("[data-mode='phone'] { top: auto; bottom: 176px"), 'after the upright rule')
  // a canvas of 196 px at 568 by 320, a chip of 58, a row of tools that ends 65 over the foot
  assert.ok(Number(sideways[1]) >= 65 + 8 && 196 - Number(sideways[1]) - 58 >= 8)
})
const { default: UndoRedoControls } = await load('imports/ui/components/UndoRedoControls.jsx')
const { cornerPlace } = await load('imports/api/common/corner-model.mjs')
const { raisedOverBar, besideZoom } = await load('imports/api/common/note-style.mjs')
const h = React.createElement

for (const [editing, comment] of [[true, null], [false, null], [false, () => {}]]) test(`${editing ? 'editing' : comment ? 'viewing, with comments' : 'viewing'}: nothing in the bar covers anything else, from 430 down to 320`, { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  // the Add button as AddTools.jsx draws it
  const add = h('button', { type: 'button', className: 'sb-add' }, h(AddIcon, { 'aria-hidden': true }), 'Add')
  const got = await laidOut(h(CanvasBottomBar, { conversation: true, add: editing ? add : null, comment, mode: h(PhoneModeButton, { editing, onChange() {} }) }), [430, 390, 375, 360, 320], () => {
    const bar = document.querySelector('.sb-canvas-bar').getBoundingClientRect()
    const rows = [...document.querySelectorAll('.sb-canvas-bar button')].map((button) => {
      const range = document.createRange()
      range.selectNodeContents(button)
      const words = range.getBoundingClientRect(), box = button.getBoundingClientRect()
      return { name: button.textContent, left: Math.min(box.left, words.left), right: Math.max(box.right, words.right), out: words.left < box.left - 0.5 || words.right > box.right + 0.5, height: box.height, lines: words.height > 30 }
    })
    return { rows, bar: { left: bar.left, right: bar.right } }
  }, { css: `:root{--sb-add:#254b3b;--sb-add-ink:#fff}${css}` })
  for (const [width, { rows, bar }] of Object.entries(got)) {
    assert.deepEqual(rows.map((row) => row.name), [...(editing ? ['Add'] : comment ? ['Comment'] : []), 'Ask Slatebox', editing ? 'Done' : 'Edit'])
    for (const [i, row] of rows.entries()) {
      assert.ok(row.left >= (rows[i - 1]?.right ?? bar.left) + 3.5, `${width}: ${row.name} is clear of what stands before it (${JSON.stringify(rows)})`)
      assert.ok(!row.out && !row.lines && row.height >= 44, `${width}: ${row.name} holds its words on one line, a finger tall`)
    }
    assert.ok(rows.at(-1).right <= bar.right - 3.5, `${width}: the last one ends inside the bar`)
  }
})

/** A phone's canvas with Undo and Redo (the app's own), who's here in its place, and the bar of a note at the foot. */
function Corner() {
  const [canvas, setCanvas] = React.useState(null)
  return h('div', { id: 'slateCanvas', ref: setCanvas, style: { position: 'fixed', inset: '0 0 74px' } },
    canvas && h(UndoRedoControls, { narrow: true, slate: { v2: { element: canvas }, onUndoRedo: () => () => {}, undo() {}, redo() {} } }),
    h('div', { 'data-corner-presence': '', style: { position: 'fixed', width: 46, height: 38 } }),
    h('div', { className: 'sb-style-anchor', style: { position: 'absolute', left: 8, right: 8, bottom: 8 } },
      h('div', { className: 'sb-style-bar', 'data-mode': 'phone', style: { position: 'relative' } }, ['Text', 'Color', 'Style', 'Ask', 'Connect', 'Delete'].map((name) => h('button', { key: name, className: 'sb-btn', style: { height: 52, flex: 1 } }, name)))))
}
test('a note\'s tools at the foot of a phone: Undo and who\'s here stand over them, at 390, 360 and 320, and on its side', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const measure = `(() => {
    const raisedOverBar = ${raisedOverBar}
    const at = (name) => { const { left, top, right, bottom } = document.querySelector(name).getBoundingClientRect(); return { left, top, right, bottom } }
    const rest = (name) => { const up = parseFloat(getComputedStyle(document.querySelector(name)).marginBottom), box = at(name); return { ...box, top: box.top + up, bottom: box.bottom + up } }
    const look = () => ({ bar: at('.sb-style-bar'), undo: at('.sb-undo-redo'), here: at('[data-corner-presence]') })
    const before = look(), by = raisedOverBar({ bar: before.bar, tools: [before.undo, before.here] })
    document.documentElement.style.setProperty('--sb-raised', by + 'px')
    const after = look()
    return { before, after, again: raisedOverBar({ bar: after.bar, tools: [rest('.sb-undo-redo'), rest('[data-corner-presence]')] }), by }
  })()`
  // (jsdom keeps no calc() of a variable in an element's own style: where the two stand is said here, in the app's own words)
  const place = cornerPlace(true), undoFoot = readFileSync(new URL('../web/app/imports/ui/components/UndoRedoControls.jsx', import.meta.url), 'utf8').match(/bottom: narrow \? '([^']+)'/)[1]
  const stand = `:root{--sb-canvas-bottom:74px;--sb-undo-redo-end:54px}.sb-undo-redo{bottom:${undoFoot}}[data-corner-presence]{left:${place.left};bottom:${place.bottom}}`
  const got = await laidOut(h(Corner), [390, 360, 320, 667, 844], measure, { css: stand + css })
  const meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  for (const [width, { before, after, again, by }] of Object.entries(got)) {
    assert.ok(meets(before.bar, before.undo) && meets(before.bar, before.here), `${width}: they have the same corner (${JSON.stringify(before)})`)
    for (const one of [after.undo, after.here]) assert.ok(one.bottom <= after.bar.top - 7.5 && one.top > 0, `${width}: over the tools (${JSON.stringify(after)})`)
    assert.ok(!meets(after.undo, after.here), `${width}: and beside each other`)
    assert.equal(again, by, `${width}: they rest there`)
  }
})

// The small map lay over Ask, Connect, Copy and Delete of a note at the right of an 844 by 390 phone: it was put away up to 700 px wide only.
test('on a phone there is no small map over a note\'s tools, upright and on its side; a tablet and a small window keep it', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const main = ['main', 'canvas-foot'].map((name) => readFileSync(new URL(`../web/app/imports/ui/common/${name}.css`, import.meta.url), 'utf8')).join('\n')
  const browser = await chromium.launch()
  try {
    const wide = async (width, height, finger = true) => {
      const context = await browser.newContext({ viewport: { width, height }, isMobile: finger, hasTouch: finger }), page = await context.newPage()
      await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>${main}</style></head><body><div class="sb-board-toolbar"></div><div id="slateCanvas" style="position:fixed;inset:64px 0 56px"><div class="slateboxjs-birdseye" style="position:absolute;top:10px;right:10px;width:240px;height:180px"></div></div></body></html>`)
      const got = await page.evaluate(() => document.querySelector('.slateboxjs-birdseye').getBoundingClientRect().width)
      await context.close()
      return got
    }
    for (const [width, height] of [[390, 844], [320, 568], [568, 320], [667, 375], [844, 390], [932, 430]]) assert.equal(await wide(width, height), 0, `${width} by ${height}`)
    assert.ok(await wide(1024, 768) > 0, 'a tablet'); assert.ok(await wide(844, 700, false) > 0, 'a small window'); assert.ok(await wide(1280, 560, false) > 0, 'a low window with a mouse')
  } finally { await browser.close() }
})

// An agent's new slate on the smallest phone on its side: "See the whole slate" lay on the bar, over whose changes wait and how many.
test('with the cookie notice up on a 568 by 320 phone, "See the whole slate" waits while the bar asks', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const sheet = readFileSync(new URL('../web/app/imports/ui/components/suggestions/keep-bar.css', import.meta.url), 'utf8')
  const browser = await chromium.launch()
  try {
    const seen = async ({ width = 568, height = 320, notice = true, asks = true }) => {
      const page = await browser.newPage({ viewport: { width, height } })
      await page.setContent(`<!doctype html><style>${sheet}</style><div id="slateCanvas" ${asks ? 'data-keep-bar="on"' : ''}></div><div data-corner-dock-item style="position:fixed;left:16px;top:90px"><button data-see-whole="start">See the whole slate</button></div>${notice ? `<div data-cookie-notice ${notice === 'waits' ? 'data-cookie-waiting' : ''}><button>Got it</button></div>` : ''}`)
      const visible = await page.locator('[data-see-whole]').isVisible()
      // (its box in the corner took the finger still while only the button was unseen)
      assert.equal(await page.evaluate(() => Boolean(document.elementFromPoint(24, 100)?.closest('[data-corner-dock-item]'))), visible, 'what is not seen takes no press')
      await page.close()
      return visible
    }
    assert.equal(await seen({}), false, 'both of them have no room')
    assert.equal(await seen({ notice: false }), true, 'the notice answered, there is room again')
    assert.equal(await seen({ notice: 'waits' }), true, 'a notice that waits its turn takes none')
    assert.equal(await seen({ asks: false }), true, 'nothing asks')
    for (const [width, height] of [[667, 375], [844, 390], [320, 568], [390, 844]]) assert.equal(await seen({ width, height }), true, `${width} by ${height}: room for both`)
  } finally { await browser.close() }
})

// More of a line on a phone: the zoom column lay over its right edge (half of "Keep mine" in the Security panel), and the card about two
// people over its middle, each until it was closed (walked 2027-01-02).
test('an open popover of the bar on a phone has the zoom bar and the growth card wait; a call stays in sight, and so does all of it on a computer', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const browser = await chromium.launch()
  try {
    const seen = async (width, open) => {
      const page = await browser.newPage({ viewport: { width, height: 844 } })
      const at = (what, z) => `style="position:fixed;${what};z-index:${z}"`
      await page.setContent(`<!doctype html><style>${css}</style><div id="slateCanvas"><div class="sb-style-layer">${open ? '<div class="sb-pop" style="left:76px;top:388px;width:280px;height:300px">More</div>' : ''}</div><div class="slatebox-zoom-slider" ${at('right:12px;top:574px;width:42px;height:202px', 1000)}>+</div></div>
        <div data-corner-dock-item data-growth-card="together" ${at('left:12px;top:504px;width:312px;height:170px', 1200)}>2 people</div><div data-corner-dock-item data-call ${at('left:12px;top:690px;width:60px;height:40px', 1200)}>Call</div>`)
      const got = await page.evaluate(() => ['.slatebox-zoom-slider', '[data-growth-card]', '[data-call]'].map((one) => getComputedStyle(document.querySelector(one)).visibility))
      await page.close()
      return got
    }
    assert.deepEqual(await seen(390, true), ['hidden', 'hidden', 'visible'])
    assert.deepEqual(await seen(390, false), ['visible', 'visible', 'visible'], 'closed, they are back')
    assert.deepEqual(await seen(1440, true), ['visible', 'visible', 'visible'])
  } finally { await browser.close() }
})

// The zoom bar lay over the right end of a note's tools, where Delete is (12 px from the canvas's right and foot, 42 wide, 202 high).
const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height })
const zoomAt = (canvas) => box(canvas.right - 54, canvas.bottom - 214, 42, 202)
// A phone on its side: how wide, where the canvas ends, the zoom row's left and width, the bar's top; then where the bar comes to stand, and its width when it must share.
const SIDEWAYS = [[568, 264, 319, 233, 194, 8, 303], [667, 319, 408, 243, 249, 8, 392], [844, 334, 585, 243, 264, 169, null]]
test('a note\'s tools move beside the zoom bar, share the room there is, or stand over it', () => {
  const at = (width, wide, buttons, more = {}) => {
    const canvas = box(0, 64, width, 700), zoom = zoomAt(canvas), place = { left: Math.max(8, Math.min((width - wide) / 2, width - 8 - wide)), top: canvas.bottom - 70, below: true }
    const to = besideZoom({ place, bar: { width: wide, height: 62, least: () => buttons * 40 + 10 }, canvas, zoom, ...more }), mine = box(to.left, to.top, to.room ?? wide, 62)
    if (!more.words) assert.ok(mine.right <= zoom.left - 8 || mine.bottom <= zoom.top - 8, `${width}, ${buttons}: ${JSON.stringify(mine)}`)
    assert.ok(mine.left >= 8 && mine.top >= canvas.top + 8)
    return { ...to, place }
  }
  assert.equal(at(390, 351, 6).room, 320)
  assert.equal(at(390, 374, 7).room, 320)
  assert.equal(at(360, 344, 6).room, 290)
  assert.equal(at(320, 304, 6).room, 250)
  assert.deepEqual([at(320, 304, 7).room, at(320, 304, 7).top], [null, 764 - 214 - 8 - 62], 'seven buttons would be under 40 px: over the zoom bar')
  assert.equal(at(390, 300, Infinity).room, null, 'a bar that fits only moves'); assert.equal(at(390, 300, Infinity).left, 390 - 54 - 8 - 300)
  assert.ok(at(390, 351, Infinity).top < 764 - 214, 'one whose buttons cannot share less room stands over it')
  // on its side: one row at the foot, the bar only moves to the left
  const side = box(0, 0, 667, 268), row = box(667 - 16 - 190, 268 - 15 - 44, 190, 44), moved = besideZoom({ place: { left: 158, top: 198 }, bar: { width: 351, height: 62, least: () => 250 }, canvas: side, zoom: row })
  assert.deepEqual([moved.left, moved.top, moved.room], [461 - 8 - 351, 198, null])
  // with Copy the bar is 408 wide: the canvas, the bar's place and the zoom row as they stand in the app (small note in the middle, bar under it)
  for (const [width, foot, zoomLeft, zoomWide, top, left, room] of SIDEWAYS) for (const from of [8, (width - 408) / 2, width - 8 - 408]) {
    const zoom = box(zoomLeft, foot - 65, zoomWide, 50), to = besideZoom({ place: { left: from, top, below: true }, bar: { width: 408, height: 62, least: () => 290 }, canvas: box(0, 64, width, foot - 64), zoom })
    assert.ok(to.left + (to.room ?? 408) <= zoom.left - 8 && to.left >= 8, `${width} from ${from}: ${JSON.stringify(to)}`)
    assert.deepEqual([to.top, to.room], [top, room], `${width} from ${from}: at the foot still, as narrow as it must be`)
    assert.equal(to.left, Math.min(from, left), `${width} from ${from}`)
  }
  // nothing in the way, nothing changes; and the words being typed are never covered for it
  const free = { left: 20, top: 100, below: false }
  assert.deepEqual(besideZoom({ place: free, bar: { width: 351, height: 62, least: () => 250 }, canvas: box(0, 64, 390, 700), zoom: box(336, 550, 42, 202) }), { ...free, room: null })
  assert.deepEqual(besideZoom({ place: free, bar: { width: 351, height: 62, least: () => 250 }, canvas: box(0, 64, 390, 700), zoom: null }), { ...free, room: null })
  const typed = at(320, 304, 7, { words: box(40, 400, 200, 120) })
  assert.equal(typed.top, typed.place.top, 'over the zoom bar are the words: it stays')
  // a phone's Keep all and Discard all, one bar over Undo and beside the zoom bar, ends higher than the zoom bar: over that too
  for (const keep of [box(12, 540, 246, 104), box(12, 500, 246, 144)]) {
    const both = at(320, 304, 7, { keepClear: [keep] })
    assert.ok(both.top + 62 <= keep.top - 8 && both.top + 62 <= 550 - 8, JSON.stringify({ both, keep }))
  }
  assert.equal(at(390, 351, 6, { keepClear: [box(12, 540, 300, 104)] }).room, 320, 'one that is not in its way changes nothing')
})
/** The bar of a note as NoteBar.jsx draws it on a phone, at the foot, with the room the app gives it. */
const Six = ({ names }) => h('div', { id: 'slateCanvas', style: { position: 'fixed', inset: '0 0 74px' } }, h('div', { className: 'sb-style-anchor', style: { position: 'absolute', left: 8, bottom: 8 } },
  h('div', { className: 'sb-style-bar', 'data-mode': 'phone', style: { position: 'relative', width: 'max-content' } }, names.map((name) => h('button', { key: name, type: 'button', className: 'sb-btn sb-phone-btn' }, h(AddIcon), name)))))
/** The bar put where the app puts it beside the zoom control `zoom` (said of `canvas`), and how each button stands then. */
const beside = (zoom) => `(() => {
    const besideZoom = ${besideZoom}
    const bar = document.querySelector('.sb-style-bar'), size = bar.getBoundingClientRect(), canvas = document.querySelector('#slateCanvas').getBoundingClientRect()
    const zoom = ${zoom}
    const least = () => { bar.style.setProperty('--sb-bar-room', 'max-content'); const { width } = bar.getBoundingClientRect(); bar.style.removeProperty('--sb-bar-room'); return Math.ceil(width) }
    const to = besideZoom({ place: { left: size.left, top: size.top }, bar: { width: size.width, height: size.height, least }, canvas, zoom })
    if (to.room) bar.style.setProperty('--sb-bar-room', to.room + 'px')
    const now = bar.getBoundingClientRect()
    return { zoom, to, natural: size.width, bar: { left: now.left, right: now.right, height: now.height, was: size.height }, buttons: [...bar.children].map((button) => {
      const range = document.createRange(); range.selectNodeContents(button)
      const words = range.getBoundingClientRect(), at = button.getBoundingClientRect()
      return { name: button.textContent, left: at.left, right: at.right, width: at.width, height: at.height, out: Math.max(at.left - words.left, words.right - at.right) }
    }) }
  })()`
test('on its side, with Copy: seven tools at the foot, clear of the zoom row, each can be read and pressed', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const rows = Object.fromEntries(SIDEWAYS.map(([width, , left, wide]) => [width, [left, wide]]))
  const got = await laidOut(h(Six, { names: ['Text', 'Color', 'Style', 'Ask', 'Connect', 'Copy', 'Delete'] }), Object.keys(rows).map(Number), beside(`(([left, wide]) => ({ left, right: left + wide, top: canvas.bottom - 65, bottom: canvas.bottom - 15 }))(${JSON.stringify(rows)}[innerWidth])`), { css })
  for (const [width, , , , , , room] of SIDEWAYS) {
    const { zoom, to, bar, natural, buttons } = got[width], said = `${width}: ${JSON.stringify({ to, natural, bar, buttons })}`
    assert.equal(to.room, room, said); assert.equal(bar.height, bar.was, said)
    assert.ok(to.left + (to.room ?? natural) <= zoom.left - 7.5, said)
    for (const [i, one] of buttons.entries()) assert.ok(one.width >= 39.5 && one.height >= 44 && one.out <= 0.5 && (!i || one.left >= buttons[i - 1].right - 0.5) && one.right <= bar.right + 0.5, `${one.name}: ${said}`)
  }
})
for (const names of [['Text', 'Color', 'Style', 'Ask', 'Connect', 'Delete'], ['Text', 'Color', 'Style', 'Ask', 'Connect', 'Copy', 'Delete'], ['Text', 'Color', 'Replace', 'Style', 'Ask', 'Connect', 'Delete']]) test(`${names.length} tools${names.includes('Copy') ? ' with Copy' : ''} beside the zoom bar: each can be read and pressed`, { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const got = await laidOut(h(Six, { names }), [390, 375, 360, 320], beside('{ left: canvas.right - 54, right: canvas.right - 12, top: canvas.bottom - 214, bottom: canvas.bottom - 12 }'), { css })
  for (const [width, { zoom, to, bar, natural, buttons }] of Object.entries(got)) {
    assert.equal(to.top < zoom.top, names.length === 7 && width < 375, `${width}: beside the zoom bar wherever every word is whole there`)
    const said = `${width}: ${JSON.stringify({ to, natural, bar, buttons })}`
    assert.equal(bar.height, bar.was, `the narrower bar is as high: ${said}`)
    if (to.top < zoom.top) { assert.equal(to.room, null, said); continue }
    assert.ok((to.room ? bar.right : to.left + natural) <= zoom.left - 7.5, `clear of the zoom bar: ${said}`)
    for (const [i, one] of buttons.entries()) assert.ok(one.width >= 39.5 && one.height >= 44 && one.out <= 0.5 && (!i || one.left >= buttons[i - 1].right - 0.5) && one.right <= bar.right + 0.5, `${one.name}: ${said}`)
  }
})
