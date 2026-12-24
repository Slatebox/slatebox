// A note double-clicked in 3D opens in 2D to be written in, on the real canvas in Chromium: a real slate, opened in 3D
// as the page opens it (solidSession.mjs), real clicks and real keys. It opened wherever it lay, at the edge or half
// out of sight, and the letters typed while 3D settled were gone.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import express from 'express'

const app = fileURLToPath(new URL('../web/app/', import.meta.url)), engine = fileURLToPath(new URL('../web/app/node_modules/slateboxjs/', import.meta.url))
const imports = Object.fromEntries(Object.entries(JSON.parse(readFileSync(engine + 'package.json', 'utf8')).exports).map(([name, entry]) => [`slateboxjs${name.slice(1)}`, entry?.import?.default ?? entry?.import ?? entry])
  .filter(([, file]) => typeof file === 'string' && /\.m?js$/.test(file)).map(([name, file]) => [name, '/engine' + file.slice(1)]))
let chromium = null
try { ({ chromium } = createRequire(import.meta.url)('playwright')) } catch { /* said below */ }

async function open(t, { width = 1200, height = 800, touch = false, calm = false } = {}) {
  const server = express()
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><script type="importmap">${JSON.stringify({ imports })}</script><link rel="stylesheet" href="/app/imports/ui/components/solid/solid-button.css"><body style="margin:0"><div id="slateCanvas" style="width:${width}px;height:${height}px;position:absolute"></div><div id="solid" style="width:${width}px;height:${height}px;position:absolute"></div><div class="sb-undo-redo" style="position:absolute;left:16px;bottom:16px;width:80px;height:40px"></div>`))
  server.use('/app', express.static(app))
  server.use('/engine', express.static(engine))
  const listener = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listener.once('listening', resolve))
  t.after(() => { listener.close(); listener.closeAllConnections() })
  const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] })
  t.after(() => browser.close())
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: calm ? 'reduce' : 'no-preference', ...(touch && { hasTouch: true, isMobile: true }) }), page = await context.newPage(), broke = []
  page.on('pageerror', (error) => broke.push(error.message))
  await page.goto(`http://127.0.0.1:${listener.address().port}/`)
  await page.evaluate(async (phone) => {
    const [{ Slate }, { openSession }, { solidEngine }, { mountSolidView }] = await Promise.all([import('slateboxjs'), import('/app/imports/ui/components/solid/solidSession.mjs'), import('slateboxjs/solid'), import('slateboxjs/solid/view')])
    const note = (id, x, y, more = {}) => ({ options: { id, text: id, xPos: x, yPos: y, width: 200, height: 100, fontSize: 18, backgroundColor: '#dbeafe', ...more }, relationships: { associations: [] } })
    const slate = new Slate(document.getElementById('slateCanvas'), {})
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('low', 0, 0), note('raised', 700, 420, { solidBase: 260 }), note('turned', 500, 0, { rotate: { rotationAngle: 30 } }), note('locked', 0, 420, { isLocked: true })] }))
    const core = solidEngine({}), worker = { builds: 0, build: (request) => { worker.builds += 1; return core.build(request) } }
    const rests = async () => { for (let i = 0; i < 200; i += 1) { await new Promise((resolve) => { setTimeout(resolve, 100) }); const root = document.querySelector('.sbv'); if (document.documentElement.dataset.sbSolid === 'open' && root.dataset.state === 'still' && Number(root.dataset.tilt) > 5 && !window.session.view.work.busy) return } }
    window.slate = slate
    window.solid = async () => {
      window.left = 0 // the stays that are over
      window.session = openSession({ host: document.getElementById('solid'), slate, mount: mountSolidView, engine: worker, run: async () => {}, editable: true, phone, hear: {
        onSelect: (ids) => window.chosen?.(ids),
        onOpenIn2D: (note) => window.session.leave({ note, write: (id) => slate.getNode(id).editor.startInline({ preventScroll: true }) }).then(() => { window.left += 1 }),
      } })
      await rests()
    }
  }, touch)
  return { page, broke }
}
/** Where the note is seen in 2D, and the box its words are written in. */
const now = (page, id) => page.evaluate((name) => {
  const { slate } = window, o = slate.getNode(name).options, a = slate.worldToClient({ x: o.x, y: o.y }), b = slate.worldToClient({ x: o.x + o.width, y: o.y + o.height }), words = document.querySelector('.sb-inline-editor')?.getBoundingClientRect()
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, zoom: (b.x - a.x) / o.width, words: words && { x: words.x + words.width / 2, y: words.y + words.height / 2 }, text: document.querySelector('.sb-inline-editor')?.textContent ?? null, keyboard: document.activeElement?.className ?? null, left: window.left }
}, id)
const close = (a, b, within = 1) => Math.abs(a - b) <= within

test('a note double-clicked in 3D is in the middle of the free room in 2D, its words open and every letter kept', { timeout: 120000, skip: !chromium && 'playwright is not installed' }, async (t) => {
  const { page, broke } = await open(t)
  const middle = { x: 600, y: 400 }
  for (const [id, turned] of [['raised'], ['turned', true]]) {
    await page.evaluate(() => window.solid())
    const spot = await find(page, id)
    await page.mouse.dblclick(spot.x, spot.y)
    await page.keyboard.type('Kept')
    const going = await now(page, id)
    assert.deepEqual([going.text, going.left], ['Kept', 0], 'typed on the way')
    await page.waitForFunction(() => window.left === 1)
    const there = await now(page, id)
    assert.ok(close(there.x, middle.x) && close(there.y, middle.y), JSON.stringify(there))
    assert.ok(there.zoom >= 0.6 && there.zoom <= 1.5, JSON.stringify(there))
    assert.ok(close(there.words.x, there.x, turned ? 3 : 1) && close(there.words.y, there.y, turned ? 3 : 1), JSON.stringify(there))
    await page.keyboard.type(' all')
    await page.keyboard.press('Enter')
    assert.equal(await page.evaluate((name) => window.slate.getNode(name).options.text, id), 'Kept all')
  }
  // Enter on the chosen note does the same; nothing of the way there is a step to undo.
  await page.evaluate(() => { window.slate.selectNodes([window.slate.getNode('low')]); return window.solid() })
  const steps = await page.evaluate(() => window.slate.undoRedo?.undoStack?.length ?? null)
  await page.evaluate(() => { window.session.select(['low']); document.querySelector('.sbv').focus() })
  await page.keyboard.press('Enter')
  await page.keyboard.type('By key')
  await page.waitForFunction(() => window.left === 1)
  const keyed = await now(page, 'low')
  assert.ok(close(keyed.x, middle.x) && close(keyed.y, middle.y) && keyed.text === 'By key', JSON.stringify(keyed))
  assert.equal(await page.evaluate(() => window.slate.undoRedo?.undoStack?.length ?? null), steps)
  await page.keyboard.press('Escape')
  // A locked note opens no words, as in 2D, and is centered all the same.
  await page.evaluate(() => window.solid())
  const lock = await find(page, 'locked')
  await page.mouse.dblclick(lock.x, lock.y)
  await page.waitForFunction(() => window.left === 1)
  const locked = await now(page, 'locked')
  assert.ok(close(locked.x, middle.x) && close(locked.y, middle.y) && locked.text === null, JSON.stringify(locked))
  assert.deepEqual(broke, [])
})

test('on a phone, tapped twice: over the keyboard to come, and the finger does not take the words away again', { timeout: 120000, skip: !chromium && 'playwright is not installed' }, async (t) => {
  const { page, broke } = await open(t, { width: 390, height: 780, touch: true, calm: true })
  await page.evaluate(() => window.solid())
  const spot = await find(page, 'raised')
  await page.touchscreen.tap(spot.x, spot.y)
  await page.touchscreen.tap(spot.x, spot.y)
  await page.waitForFunction(() => window.left === 1)
  await page.waitForTimeout(400)
  const there = await now(page, 'raised')
  assert.ok(close(there.x, 195) && there.y > 100 && there.y < 780 - 400, JSON.stringify(there))
  assert.ok(there.zoom >= 0.6 && there.keyboard === 'sb-inline-editor' && there.text === 'raised', JSON.stringify(there))
  assert.deepEqual(broke, [])
})

/** The stage as SolidStage has it: the view, and the note's card at a phone's foot once a note is chosen. */
async function withCard(t, calm) {
  const { page, broke } = await open(t, { width: 390, height: 780, touch: true, calm })
  await page.addStyleTag({ url: '/app/imports/ui/components/solid/solid.css' })
  await page.evaluate(async () => {
    const { letSecondTapThrough, pressed } = await import('/app/imports/ui/components/solid/secondTap.mjs'), host = document.getElementById('solid'), stage = document.createElement('div')
    stage.className = 'sb-solid-stage'
    stage.dataset.phone = ''
    host.replaceWith(stage)
    host.className = 'sb-solid-host'
    stage.append(host)
    stage.addEventListener('pointerdown', (event) => pressed(stage, event), true)
    window.picked = []
    window.chosen = (ids) => {
      window.picked.push(ids.join())
      if (ids.length) letSecondTapThrough(stage)
      document.querySelector('.sb-solid-foot')?.remove()
      if (ids.length) requestAnimationFrame(() => stage.insertAdjacentHTML('beforeend', '<div class="sb-solid-foot" style="left:0;right:0;padding:0;height:600px"><input type="range" min="0" max="120" value="40" style="width:100%;height:100%;margin:0" /></div>'))
    }
  })
  const slider = () => page.evaluate(() => { const box = document.querySelector('.sb-solid-foot input')?.getBoundingClientRect(); return box && { value: document.querySelector('.sb-solid-foot input').value, left: box.left, top: box.top, right: box.right, bottom: box.bottom } })
  await page.evaluate(() => window.solid())
  return { page, broke, slider }
}

test('a second tap that lands on the card the first one brought up is the note’s, and moves nothing on the card', { timeout: 120000, skip: !chromium && 'playwright is not installed' }, async (t) => {
  // One after the other as a slow hand taps, and not on the same pixel. With less motion and without.
  for (const [wait, off, calm] of [[90, 0, true], [90, 0, false], [200, 6, true], [400, 16, false]]) {
    const { page, broke, slider } = await withCard(t, calm), when = `after ${wait} ms${calm ? ', with less motion' : ''}`, spot = await find(page, 'raised')
    await page.touchscreen.tap(spot.x, spot.y)
    await page.waitForTimeout(wait)
    const under = await slider()
    assert.ok(under && under.left < spot.x && under.right > spot.x + off && under.top < spot.y && under.bottom > spot.y, 'the card is over the note: ' + JSON.stringify([under, spot]))
    await page.touchscreen.tap(spot.x + off, spot.y)
    assert.equal((await slider()).value, '40', `the slider ${when}`)
    await page.waitForFunction(() => window.left === 1, null, { timeout: 10000 })
    await page.waitForTimeout(400)
    assert.equal((await now(page, 'raised')).text, 'raised', `its words are open ${when}`)
    assert.deepEqual(broke, [])
  }
  const { page, broke, slider } = await withCard(t, true)
  // A quick press somewhere else on the card is nobody's: not the card's, and not that of a note behind it.
  const spot = await find(page, 'raised'), behind = await find(page, 'locked')
  await page.evaluate(() => { window.picked = [] })
  await page.touchscreen.tap(spot.x, spot.y)
  await page.waitForTimeout(120)
  const card = await slider()
  assert.ok(Math.hypot(behind.x - spot.x, behind.y - spot.y) > 40 && behind.x > card.left && behind.x < card.right && behind.y > card.top && behind.y < card.bottom, 'another note is behind the card: ' + JSON.stringify([behind, spot, card]))
  await page.touchscreen.tap(behind.x, behind.y)
  await page.waitForTimeout(500)
  assert.deepEqual([await page.evaluate(() => window.picked), (await slider()).value, await page.evaluate(() => window.left)], [['raised'], '40', 0])
  await page.evaluate(() => { window.session.select([]); document.querySelector('.sb-solid-foot')?.remove() })
  await page.waitForTimeout(600)
  // One tap alone: the keyboard has the card at once, a finger a moment later.
  await page.touchscreen.tap(spot.x, spot.y)
  await page.waitForSelector('.sb-solid-foot')
  await page.focus('.sb-solid-foot input')
  await page.keyboard.press('ArrowRight')
  assert.equal((await slider()).value, '41')
  await page.waitForTimeout(700)
  await page.touchscreen.tap(330, 500)
  assert.ok(Number((await slider()).value) > 80, 'the card answers a finger again')
  assert.equal(await page.evaluate(() => window.left), 0)
  assert.deepEqual(broke, [])
})

test('words that do not open keep nobody in 3D', { timeout: 120000, skip: !chromium && 'playwright is not installed' }, async (t) => {
  const { page, broke } = await open(t, { calm: true })
  await page.evaluate(() => { window.slate.getNode('raised').editor.startInline = () => { throw new Error('no words') }; return window.solid() })
  const spot = await find(page, 'raised')
  await page.mouse.dblclick(spot.x, spot.y)
  await page.waitForFunction(() => window.left === 1, null, { timeout: 10000 })
  const there = await now(page, 'raised')
  assert.ok(close(there.x, 600) && close(there.y, 400), JSON.stringify(there))
  assert.deepEqual(broke, [])
})

/** A place on the screen where 3D has this note under the pointer. */
async function find(page, id) {
  const at = await page.evaluate((name) => {
    const { view } = window.session, box = document.querySelector('.sbv').getBoundingClientRect(), seen = []
    for (let y = 4; y < box.height; y += 8) for (let x = 4; x < box.width; x += 8) if (view.content.find(view.sight({ x, y }), view.camera.rise)?.ids[0] === name) seen.push({ x, y })
    const x = seen.reduce((sum, one) => sum + one.x, 0) / seen.length, y = seen.reduce((sum, one) => sum + one.y, 0) / seen.length
    return seen.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]
  }, id)
  assert.ok(at, `${id} is not on the screen in 3D`)
  return at
}
