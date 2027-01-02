// Someone who only reads (or comments on) a slate, with the cookie notice not yet answered: from 1000px the slate reaches the
// foot of the window under the notice, and every control over the slate's foot stays free of it. In 33e158355 the page gave
// up the notice's room altogether, and Zoom out, the slider, Zoom in, the percentage and "Comment" lay under the notice. Undo
// and Redo (someone who may comment has them) stay in line with who is here, and what stands on them where it was.
//
// Real layout, in Chromium: the app's own main.css and the reader's rules (readerRoom.mjs), the engine's own zoom control, the canvas page's boxes (Canvas.jsx) and
// the notice where Main.jsx puts it. What counts is what a person can press: the element at each control's middle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { cornerPlace } from '../web/app/imports/api/common/corner-model.mjs'
import { READER_ROOM_CSS } from '../web/app/imports/ui/common/readerRoom.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const { chromium } = createRequire(import.meta.url)('playwright')
const css = read('imports/ui/common/main.css')
const dist = new URL('../web/app/node_modules/slateboxjs/dist/', import.meta.url)
const slider = readFileSync(new URL(readdirSync(dist).find((name) => /^canvas-ZoomSlider-.*\.mjs$/.test(name)), dist), 'utf8')
  .replace(/export\s*\{\s*(\w+) as ZoomSlider\s*\};?/, 'window.ZoomSlider=$1;')
assert.match(slider, /window\.ZoomSlider=/)

// The boxes below are the canvas page's own; the notice's place and the Comment button's are read from the app's files.
const canvas = read('imports/ui/pages/Canvas.jsx')
const AREA = "position: 'relative', flex: '1 1 0', minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column'"
const BODY = "position: 'relative', flex: '1 1 0', minWidth: 0, minHeight: 0, display: 'flex'"
const CANVAS = "position: 'relative', flex: '1 1 0', minWidth: 0, minHeight: 0, overflow: 'hidden'"
for (const style of [`style={{ ${AREA} }}>`, `ref={canvasBody} style={{ ${BODY} }}>`, `ref={canvasRef} style={{ ${CANVAS},`, "{ height: 'calc(100% - 64px)' }"]) assert.ok(canvas.includes(style), style)
assert.match(canvas, /'--sb-canvas-bottom', Math\.max\(0, Math\.round\(innerHeight - box\.bottom\)\) \+ 'px'/)
const inline = (style) => style.replace(/'/g, '').replace(/, (?=[a-zA-Z]+:)/g, ';').replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
const notice = /'&\.sb-cookie': \{\s*position: 'fixed', right: '([^']+)',\s*bottom: '([^']+)'/.exec(read('imports/ui/Main.jsx'))
assert.ok(notice)
const comment = read('imports/ui/components/node/AddCommentButton.jsx')
const commentWidth = Number(/ADD_COMMENT_WIDTH = (\d+)/.exec(comment)[1])
assert.match(comment, /bottom: `calc\(var\(--sb-canvas-bottom, 0px\) \+ \$\{theme\.spacing\(1\)\}\)`/)
// Undo and Redo, in the canvas itself; how far they rise is measured from the canvas's own area
const undo = read('imports/ui/components/UndoRedoControls.jsx')
const undoBottom = Number(/position: 'absolute', zIndex: 1000, left: narrow \? 12 : 16,\s*bottom: narrow \? '[^']+' : (\d+),/.exec(undo)[1])
const foot = /const foot = element(\?[^\n]+)\n/.exec(undo)[1]

const HTML = `<!doctype html><html><head><style>*{box-sizing:border-box}html,body{height:100%;margin:0}</style><style>${css}</style></head><body>
<header style="height:64px"></header>
<div class="sb-canvas-page" style="display:flex;flex-wrap:wrap;width:100%;height:calc(100% - 64px)"><style>${READER_ROOM_CSS}</style><div style="display:flex;height:100%;min-height:0;width:100%">
  <div id="area" style="${inline(AREA)}"><div style="${inline(BODY)}"><div id="slateCanvas" style="${inline(CANVAS)}"><div class="sb-undo-redo" style="position:absolute;left:16px;bottom:${undoBottom}px;width:80px;height:38px"></div></div></div></div>
</div></div>
<div id="here" style="position:fixed;left:104px;bottom:${cornerPlace(false).bottom};width:88px;height:38px"></div>
<button id="comment" style="position:fixed;right:8px;bottom:calc(var(--sb-canvas-bottom,0px) + 8px);width:${commentWidth}px;height:56px;padding:0">Comment</button>
<div class="sb-cookie" style="position:fixed;z-index:1202;right:${notice[1]};bottom:${notice[2]};width:268px;height:52px;background:#fffef8"></div>
</body></html>`

const browser = await chromium.launch()
test.after(() => browser.close())

/** The page as the canvas page keeps it: --sb-canvas-bottom follows the canvas area. */
async function open(width, height) {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.setContent(HTML)
  await page.addScriptTag({ type: 'module', content: slider })
  await page.waitForFunction(() => window.ZoomSlider)
  await page.evaluate(() => {
    const place = () => document.documentElement.style.setProperty('--sb-canvas-bottom', `${Math.max(0, Math.round(innerHeight - document.querySelector('#area').getBoundingClientRect().bottom))}px`)
    place()
    new ResizeObserver(place).observe(document.querySelector('#area'))
    window.zoomControl = new window.ZoomSlider({ element: document.querySelector('#slateCanvas'), getZoom: () => 1 }, { enabled: true })
  })
  return page
}
/** Where the canvas and the pill are, and what a press on the middle of each control would reach. */
const look = (page) => page.evaluate((footOf) => {
  const at = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom } }
  const controls = [...document.querySelectorAll('.slatebox-zoom-slider button,.slatebox-zoom-slider input,.slatebox-zoom-label,#comment')].filter((el) => el.getBoundingClientRect().width)
  const covered = controls.filter((el) => { const r = at(el); return document.elementFromPoint((r.x + r.r) / 2, (r.y + r.b) / 2) !== el }).map((el) => el.getAttribute('aria-label') || el.textContent)
  const [undone, here] = ['.sb-undo-redo', '#here'].map((one) => at(document.querySelector(one)))
  const rise = new Function('element', `return element${footOf}`)(document.querySelector('#slateCanvas')) - undone.y
  return { undo: undone, here, rise, foot: at(document.querySelector('#slateCanvas')).b, pill: at(document.querySelector('.slatebox-zoom-slider')), comment: at(document.querySelector('#comment')), controls: controls.length, covered }
}, foot)
const drawn = async (page) => { await page.evaluate(() => document.documentElement.classList.add('sb-drawn')); await page.waitForTimeout(700) }

for (const [width, height] of [[1440, 900], [1280, 720], [1024, 768]]) {
  test(`${width}: a reader's slate reaches the foot, and its zoom control and Comment stand clear of the cookie notice`, async () => {
    const page = await open(width, height)
    const before = await look(page)
    await drawn(page)
    const got = await look(page)
    assert.equal(got.foot, height, 'no empty strip under the slate')
    assert.equal(got.controls, 6)
    assert.deepEqual(got.covered, [])
    assert.ok(got.pill.r <= got.comment.x, 'the two stand side by side')
    for (const one of ['pill', 'comment', 'undo', 'here', 'rise']) assert.deepEqual(got[one], before[one], `${one} stays in place as the slate is drawn`)
    assert.equal(got.undo.b, got.here.b, 'Undo and Redo in line with who is here')
    // answered: the room goes, and the controls stand at the foot again
    // (with the next picture that is drawn: a machine that draws six a second needs longer for it than a fixed moment)
    await page.evaluate(() => new Promise((done) => {
      document.querySelector('.sb-cookie').remove()
      requestAnimationFrame(() => requestAnimationFrame(done))
    }))
    const after = await look(page)
    assert.deepEqual([after.foot, height - after.pill.b, height - after.undo.b, height - after.here.b, height - after.comment.b, after.covered], [height, 21, 21, 21, 8, []])
    assert.equal(after.rise, got.rise, 'what stands on Undo and Redo keeps its distance')
    await page.close()
  })
}

test('narrower than 1000px the slate still ends above the notice, and nothing is covered', async () => {
  for (const [width, height] of [[960, 800], [700, 900]]) {
    const page = await open(width, height)
    await drawn(page)
    const got = await look(page)
    assert.deepEqual([got.foot, got.covered], [height - 80, []], String(width))
    await page.close()
  }
})
