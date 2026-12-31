// Adding cards on the board itself (web/app/imports/ui/components/workshop/laneAdd.mjs): real presses and real keys on the
// installed engine in Chromium, and what the page sends played by the server's own rules (server/methods/workshop-play.mjs).
// Run: node --import ./scripts/one-engine.mjs --test scripts/board-add-card.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test, { after, before } from 'node:test'
import express from 'express'
import { applyWorkshopEdits, validateWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/rules'
import 'slateboxjs/workshops/behaviour'
import { addCardChange, CARD_HOLDS, cardWords, isCardAdd, newCardId, takesNewCards, wordsLeft } from '../web/app/imports/api/common/lane-add.mjs'
import { boardStepLabel } from '../web/app/imports/api/common/board-undo.mjs'
import { playWorkshopChanges, readWorkshopChanges } from '../web/app/server/methods/workshop-play.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const engine = fileURLToPath(new URL('../web/app/node_modules/slateboxjs/', import.meta.url))
const imports = Object.fromEntries(Object.entries(JSON.parse(readFileSync(engine + 'package.json', 'utf8')).exports)
  .map(([name, entry]) => [`slateboxjs${name.slice(1)}`, entry?.import?.default ?? entry?.import ?? entry])
  .filter(([, file]) => typeof file === 'string' && /\.m?js$/.test(file)).map(([name, file]) => [name, '/engine' + file.slice(1)]))

// A pipeline's kit draws with React and asks process.env which build it is in; a bare page has neither, the app's build has both.
const need = createRequire(new URL('../web/app/package.json', import.meta.url))
const REACT = { react: 'react/cjs/react.production.js', 'react/jsx-runtime': 'react/cjs/react-jsx-runtime.production.js', 'react-dom': 'react-dom/cjs/react-dom.production.js' }
const asModule = (name) => `${name === 'react' ? 'const react = null' : "import react from 'react'"}
const module = { exports: {} };
((module, exports, require) => { ${readFileSync(new URL('../web/app/node_modules/' + REACT[name], import.meta.url), 'utf8')}
})(module, module.exports, () => react)
export default module.exports
export const { ${Object.keys(need(name)).join(', ')} } = module.exports`
for (const name of Object.keys(REACT)) imports[name] = `/${name}.js`

const week = () => validateWorkshop({
  version: 1, title: 'Our week',
  lanes: [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'Doing', capacity: 3 }, { id: 'full', label: 'Review', capacity: 1 }, { id: 'done', label: 'Done' }],
  cards: [{ id: 'a', label: 'Write the weekly update', laneId: 'todo' }, { id: 'b', label: 'Review open requests', laneId: 'todo' }, { id: 'c', label: 'Plan next sprint', laneId: 'doing' },
    { id: 'd', label: 'Check the invoice', laneId: 'full' }],
})

let listening, browser
before(async () => {
  const server = express()
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><script>window.process = { env: { NODE_ENV: 'production' } }</script><script type="importmap">${JSON.stringify({ imports })}</script>
    <style>html,body{margin:0;height:100%}#slate{width:100%;height:100vh;touch-action:none}</style><div id="slate"></div>`))
  for (const name of Object.keys(REACT)) server.get(`/${name}.js`, (_req, res) => res.type('js').send(asModule(name)))
  server.use('/app', express.static(app))
  server.use('/engine', express.static(engine))
  listening = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listening.once('listening', resolve))
  browser = await createRequire(import.meta.url)('playwright').chromium.launch()
})
after(async () => { await browser?.close(); await new Promise((resolve) => { listening.close(resolve); listening.closeAllConnections() }) })

/** A page with the board on it, as useWorkshopOnCanvas.js attaches it. */
async function opened(t, { board = week(), phone = false, name = null, look = false, two = false, step = false } = {}) {
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 } })
  t.after(() => context.close())
  const page = await context.newPage(), wrong = []
  page.on('pageerror', (error) => wrong.push(String(error)))
  t.after(() => assert.deepEqual(wrong, [], 'the page threw nothing'))
  await page.goto(`http://127.0.0.1:${listening.address().port}/`)
  await page.evaluate(async ({ board, phone, name, look, two, step }) => {
    const [{ Slate }, model, , , { attachLaneAdd }, { addCardChange, newCardId, takesNewCards, withNewCard }, { ensureBoardChromeStyles }, { columnLayout, workshopStyle }] = await Promise.all([
      import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/rules'), import('slateboxjs/workshops/behaviour'),
      import('/app/imports/ui/components/workshop/laneAdd.mjs'), import('/app/imports/api/common/lane-add.mjs'), import('/app/imports/ui/components/workshop/boardChromeStyles.js'), import('/app/imports/api/common/workshop-look.mjs')])
    ensureBoardChromeStyles()
    let value = board
    if (name) {
      const [{ catalogPreset }, { catalogSamples }] = await Promise.all([import('slateboxjs/catalog'), import('slateboxjs/workshops/samples')])
      value = catalogPreset(name, undefined, catalogSamples)
      // (one column at a time, where a test is about what such a board refuses: fixtures/step-board.mjs, in the page)
      if (step && !value.behaviour.rules.some((rule) => rule.kind === 'path')) value.behaviour.rules.unshift({ id: 'steps', on: true, severity: 'refuse', set: value.behaviour.rules[0].set, kind: 'path', from: 'any', noSkip: true })
    }
    value = model.validateWorkshop(look ? model.studioBoard(value) : value)
    const boards = value.kind ? await import('slateboxjs/boards') : null, kit = value.kind ? boards.kitFor(value.kind) : null
    const slate = new Slate(document.getElementById('slate'), { showZoom: false, showUndoRedo: false, showbirdsEye: false, showMultiSelect: false }), sent = [], said = []
    const layout = kit ? boards.boardLayoutFor(innerWidth) : columnLayout(innerWidth, value), style = workshopStyle([], {})
    const live = model.attachWorkshop(slate, value, { origin: { x: 0, y: 0 }, layout, style, ...(kit && { kit }), onSelect() {}, onRefuse: ({ laneId }) => { if (laneId) window.adds.refused(laneId) },
      onChange(_next, change) { sent.push(change); return Promise.resolve(true) } })
    await live.whenDrawn()
    const { x, y, width, height } = live.frame
    if (phone) slate.fitToWidth({ x, y: y - 40, width, height: 100 }, 12, 1)
    else slate.fitToWidth({ x: x - 40, y: y - 40, width: Math.max(width + 80, (height + 80) * innerWidth / innerHeight), height: height + 80 }, 0, 1)
    const adds = attachLaneAdd({ engine: slate, board: live, names: model.workshopNodeIds, kit,
      look: (next, id) => (kit ? kit.notes(next, live.layout, live.origin, style) : model.workshopToSlate(next, { native: true, layout: live.layout, style }).nodes).map((node) => node.options).find((one) => one.id === id),
      refuse: (laneId, reason) => { said.push([laneId, reason]); live.refuse(laneId, reason) },
      add: (laneId, label) => {
        const cardId = newCardId(), made = withNewCard(live.value, laneId, label, cardId)
        if (made.reason ?? window.away) return made.reason ?? window.away
        live.update(made.workshop)
        sent.push(addCardChange(laneId, label, cardId))
        return null
      } })
    adds.draw(true)
    // somebody else's change, as the page hears of it: the board is drawn anew
    const theirs = (laneId, ...labels) => { for (const label of labels) live.update(withNewCard(live.value, laneId, label, newCardId()).workshop); adds.draw() }
    Object.assign(window, { slate, live, adds, sent, said, takesNewCards, theirs })
    if (two) {
      // a second board from the same preset, beside the first
      const beside = { x: live.frame.x + live.frame.width + 80, y: 0 }, names = model.workshopNodeIds.of('second'), other = model.attachWorkshop(slate, value, { origin: beside, layout, style, scope: 'second', onSelect() {}, onChange: () => Promise.resolve(true) })
      await other.whenDrawn()
      const wrongly = []
      window.second = attachLaneAdd({ engine: slate, board: other, names, kit, look: () => ({}), refuse() {}, add: (laneId, label) => { wrongly.push([laneId, label]); return null } })
      window.second.draw(true)
      window.wrongly = wrongly
    }
  }, { board, phone, name, look, two, step })
  const at = (what, id) => page.evaluate(([what, id]) => {
    const { live, slate } = window
    const el = what === 'button' ? document.querySelector(`[data-add-card="${id}"]`) : slate.nodes.one((what === 'room' ? 'column-' : what + '-') + id)?.svgGroup.node
    if (!el) return null
    const seen = () => (what === 'button' ? el.querySelector('rect') : el).getBoundingClientRect()
    // a column below the screen is brought into view, as a finger would
    const off = seen(), low = what === 'room' ? off.bottom - 6 : off.y + off.height / 2
    if (low < 60 || low > innerHeight - 60) slate.panBy({ x: 0, y: slate.clientToWorld({ x: 0, y: low }).y - slate.clientToWorld({ x: 0, y: innerHeight / 2 }).y })
    const box = seen()
    // the free room low in the column, clear of the button
    return { x: box.x + box.width / 2, y: what === 'room' ? box.bottom - 6 : box.y + box.height / 2, width: box.width, height: box.height, held: live.value.cards.length }
  }, [what, id])
  const press = async (what, id) => { const spot = await at(what, id); await (phone ? page.touchscreen.tap(spot.x, spot.y) : page.mouse.click(spot.x, spot.y)); return spot }
  const state = () => page.evaluate(() => ({ lanes: window.live.value.lanes.map((lane) => lane.label), notes: window.slate.nodes.allNodes.length, sent: window.sent, said: window.said, value: window.live.value,
    open: document.querySelector('.sb-new-card') ? { lane: document.querySelector('.sb-new-card').getAttribute('aria-label'), focused: document.activeElement === document.querySelector('.sb-new-card') } : null,
    editing: document.querySelector('.sb-inline-editor')?.textContent ?? null, says: document.querySelector('.sb-new-card-say')?.textContent ?? null,
    at: document.activeElement?.getAttribute('data-add-card') ?? null,
    buttons: [...document.querySelectorAll('[data-add-card]')].map((one) => one.getAttribute('data-add-card')) }))
  return { page, at, press, state, words: (value) => Object.fromEntries(value.lanes.map((lane) => [lane.id, value.cards.filter((card) => card.laneId === lane.id).map((card) => card.label)])) }
}
/** The board the server makes of what the page sent. */
const played = (board, sent) => {
  const got = playWorkshopChanges(board, readWorkshopChanges(JSON.parse(JSON.stringify(sent))))
  assert.equal(got.refused, undefined, JSON.stringify(got.refused))
  return got.workshop
}

for (const phone of [false, true]) {
  const where = phone ? 'on a phone' : 'on a laptop'
  test(`${where} every column that takes a card shows how to add one, and Enter adds one after the other`, { timeout: 60000 }, async (t) => {
    const { page, at, press, state, words } = await opened(t, { phone })
    assert.deepEqual((await state()).buttons, ['todo', 'doing', 'done'], 'a full column offers none')
    if (phone) for (const id of ['todo', 'doing', 'done']) { const { width, height } = await at('button', id); assert.ok(width >= 44 && height >= 36, `${id}: ${width} by ${height}`) }
    await press('button', 'doing')
    assert.deepEqual((await state()).open, { lane: 'New card in Doing', focused: true })
    await page.keyboard.type('Call the landlord')
    await page.keyboard.press('Enter')
    assert.deepEqual((await state()).open, { lane: 'New card in Doing', focused: true }, 'the next one is open')
    await page.keyboard.type('Pay the invoice')
    await page.keyboard.press('Enter')
    const now = await state()
    assert.deepEqual(words(now.value).doing, ['Plan next sprint', 'Call the landlord', 'Pay the invoice'])
    assert.deepEqual([now.open, now.buttons], [null, ['todo', 'done']], 'Doing holds three: it is full, and offers none')
    assert.deepEqual(now.lanes, ['To do', 'Doing', 'Review', 'Done'])
    assert.deepEqual(played(week(), now.sent), now.value, 'the server makes the same board')
  })

  test(`${where} a press on a column's free room opens a card there; Escape leaves nothing; its name is not touched`, { timeout: 60000 }, async (t) => {
    const { page, press, state, words } = await opened(t, { phone }), before = await state()
    await press('room', 'done')
    await page.waitForTimeout(600) // longer than the engine waits before it takes a press on a column for its name
    assert.equal((await state()).open?.lane, 'New card in Done')
    await page.keyboard.type('Draft, then dropped')
    await page.keyboard.press('Escape')
    const after = await state()
    assert.deepEqual([after.value, after.notes, after.sent, after.open], [before.value, before.notes, [], null])
    await page.waitForTimeout(600)
    await press('room', 'done')
    assert.equal((await state()).open?.lane, 'New card in Done', 'it opens again')
    await page.keyboard.type('Call the landlord')
    assert.equal((await state()).editing, 'Call the landlord')
    // words are not lost by a press elsewhere
    await press('room', 'todo')
    const kept = await state()
    assert.deepEqual(words(kept.value).done, ['Call the landlord'])
    assert.deepEqual([kept.lanes, kept.open], [['To do', 'Doing', 'Review', 'Done'], null])
  })
}

test('a full column says why, and what is typed then goes nowhere, least of all into its name', { timeout: 60000 }, async (t) => {
  const { page, press, state } = await opened(t)
  await press('room', 'full')
  await page.waitForTimeout(600)
  await page.keyboard.type('Call the landlord')
  await page.keyboard.press('Enter')
  const now = await state()
  assert.match(now.said[0]?.join(' ') ?? '', /^full .*Review.* full: it holds 1 card/)
  assert.deepEqual([now.lanes, now.sent, now.value], [['To do', 'Doing', 'Review', 'Done'], [], week()])
})

test('a press on a column\'s name still takes its new name', { timeout: 60000 }, async (t) => {
  const { page, press, state } = await opened(t)
  await press('lane', 'done')
  await page.keyboard.type('!')
  await page.keyboard.press('Enter')
  assert.deepEqual((await state()).sent, [{ rename: { laneId: 'done', label: 'Done!' } }])
})

test('typing with one card selected writes it anew, one letter too; a double press on free room makes one empty card and no note', { timeout: 60000 }, async (t) => {
  const { page, at, press, state } = await opened(t)
  await press('card', 'b')
  await page.waitForTimeout(500)
  await page.keyboard.type('Call the landlord')
  assert.equal((await state()).editing, 'Call the landlord', 'no word hangs on the old ones')
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[data-drop-cues], [data-drop-cues-top]')].filter((one) => getComputedStyle(one).visibility !== 'hidden').length), 0, 'no column is lit for a card being written')
  await page.keyboard.press('Enter')
  assert.deepEqual((await state()).sent.map((change) => change.rename), [{ cardId: 'b', label: 'Call the landlord' }])
  await press('card', 'a')
  await page.waitForTimeout(500)
  await page.keyboard.type('X')
  await page.keyboard.press('Enter')
  assert.deepEqual((await state()).sent.at(-1).rename, { cardId: 'a', label: 'X' })
  // a press on another column while writing keeps the words, and the card where it is
  await press('card', 'a')
  await page.waitForTimeout(500)
  await page.keyboard.type('Y')
  await press('room', 'done')
  await page.waitForTimeout(600)
  const held = (await state()).value.cards.find((card) => card.id === 'a')
  assert.deepEqual([held.label, held.laneId], ['Y', 'todo'])
  await press('card', 'a')
  await page.waitForTimeout(500)
  await page.keyboard.type('Z')
  await page.keyboard.press('Enter')
  // a card just written is not in hand any more, typed on or double pressed: a press on a column does not send it there
  await page.waitForTimeout(100)
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-drop-cues]').length), 0)
  const twice = await at('card', 'c')
  await page.mouse.dblclick(twice.x, twice.y)
  await page.waitForTimeout(500)
  await page.keyboard.type('Plan the summer')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(100)
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-drop-cues]').length), 0)
  assert.deepEqual((await state()).sent.at(-1).rename, { cardId: 'c', label: 'Plan the summer' })
  const before = await state(), spot = await at('room', 'done')
  await page.mouse.dblclick(spot.x, spot.y)
  await page.waitForTimeout(600)
  const now = await state()
  assert.deepEqual([now.open, now.notes, now.value], [{ lane: 'New card in Done', focused: true }, before.notes, before.value])
})

test('a card picked up by a press still goes to the column pressed next, and no button stands in its way', { timeout: 60000 }, async (t) => {
  const { page, press, state, words } = await opened(t)
  await press('card', 'a')
  await page.waitForSelector('[data-drop-cues]', { state: 'attached' })
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-add-card]')).visibility), 'hidden')
  await press('room', 'done')
  await page.waitForTimeout(600)
  const now = await state()
  assert.deepEqual([words(now.value).done, now.open], [['Write the weekly update'], null])
})

test('moving the canvas from a column adds nothing; a view-only board and one with a proposal offer nothing', { timeout: 60000 }, async (t) => {
  const { page, at, press, state } = await opened(t), spot = await at('room', 'done')
  await page.mouse.move(spot.x, spot.y)
  await page.mouse.down()
  await page.mouse.move(spot.x - 60, spot.y - 30, { steps: 4 })
  await page.mouse.up()
  assert.equal((await state()).open, null)
  await page.evaluate(() => { window.slate.clearSelection(); window.adds.draw(false) })
  assert.deepEqual((await state()).buttons, [])
  await press('room', 'done')
  assert.equal((await state()).open, null)
  await page.evaluate(() => { window.adds.draw(true); window.adds.destroy() })
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-lane-add]').length), 0)
})

test('on a phone the card being written stands above the keyboard; words stay when somebody else fills the column first', { timeout: 60000 }, async (t) => {
  const { page, press, state } = await opened(t, { phone: true })
  await press('button', 'doing')
  await page.setViewportSize({ width: 390, height: 420 }) // what a keyboard leaves
  await page.waitForTimeout(300)
  const box = await page.evaluate(() => { const { top, bottom } = document.querySelector('.sb-new-card').getBoundingClientRect(); return { top, bottom, high: window.visualViewport.height } })
  assert.ok(box.top >= 0 && box.bottom <= box.high, JSON.stringify(box))
  await page.keyboard.type('Call the landlord')
  await page.evaluate(async () => {
    const { withNewCard } = await import('/app/imports/api/common/lane-add.mjs')
    for (const label of ['One', 'Two']) window.live.update(withNewCard(window.live.value, 'doing', label).workshop)
    window.adds.draw()
  })
  await page.keyboard.press('Enter')
  const now = await state()
  assert.deepEqual([now.editing, now.sent], ['Call the landlord', []])
  assert.match(now.says, /full/)
  assert.deepEqual(now.said, [], 'under the card, and not a second time behind it')
})

test('a press on what lies over a column is its own: no card opens under a bar, the zoom buttons or Undo, and the view stays', { timeout: 60000 }, async (t) => {
  for (const phone of [true, false]) {
    const { page, at, state } = await opened(t, { phone })
    const press = (x, y) => (phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
    for (const name of ['sb-keep-bar', 'slatebox-zoom-slider', 'sb-undo-redo']) {
      const { x, y } = await at('room', 'todo')
      const view = () => page.evaluate(() => { const { x, y, width, height } = window.slate.canvas.viewbox(); return [x, y, width, height] })
      // over the column's free room: a button, and beside it words of the same bar
      await page.evaluate(([name, x, y]) => {
        window.pressed = 0
        const over = Object.assign(document.createElement('section'), { className: name, id: 'over', innerHTML: '<button type="button" style="width:44px;height:44px;padding:0">Keep</button><span style="display:inline-block;width:60px;height:44px">1 change</span>' })
        const host = window.slate.element.getBoundingClientRect()
        over.style.cssText = `position:absolute;z-index:1000;left:${x - host.left - 22}px;top:${y - host.top - 22}px;width:110px;height:44px;display:flex`
        over.querySelector('button').addEventListener('click', () => { window.pressed++ })
        window.slate.element.append(over)
      }, [name, x, y])
      const was = await view()
      for (const [what, dx] of [['its button', 0], ['its words', 50]]) {
        await press(x + dx, y)
        const { open, editing } = await state()
        assert.deepEqual([open, editing, await page.evaluate(() => window.pressed), await view()], [null, null, 1, was], `${name}, ${what}, ${phone ? 'phone' : 'laptop'}`)
      }
      await page.evaluate(() => document.getElementById('over').remove())
      // the same place with nothing over it still opens one
      await press(x, y)
      assert.equal((await state()).open?.focused, true, `${name}: the free room itself`)
      await page.keyboard.press('Escape')
    }
  }
})

test('on a phone the line under a card that is too long ends clear of the zoom bar and of Undo', { timeout: 60000 }, async (t) => {
  const { page, press } = await opened(t, { phone: true })
  // the two as the app has them on a phone: 12 px in from the canvas's sides and its foot
  await page.evaluate(() => { for (const [name, place] of [['slatebox-zoom-slider', 'right:12px;width:42px;height:202px'], ['sb-undo-redo', 'left:12px;width:46px;height:98px']]) window.slate.element.append(Object.assign(document.createElement('div'), { className: name, style: `position:absolute;bottom:12px;${place};z-index:1000` })) })
  const meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  for (const id of ['todo', 'doing', 'done']) {
    // as a phone shows a board: the column as wide as the screen, 24 px each side; its button low, where a thumb reaches it
    await page.evaluate((id) => {
      const { slate } = window, { x, y, width } = slate.nodes.one('column-' + id).options
      slate.fitToWidth({ x, y, width, height: 10 }, (24 * width) / 342, Infinity)
      const { top } = document.querySelector(`[data-add-card="${id}"] rect`).getBoundingClientRect()
      slate.panBy({ x: 0, y: slate.clientToWorld({ x: 0, y: top }).y - slate.clientToWorld({ x: 0, y: 700 }).y })
    }, id)
    await press('button', id)
    await page.keyboard.type('Call the landlord about the heating in the back room before the first cold days of the year')
    const { say, card, over, words } = await page.evaluate(() => {
      const at = (el) => { const { left, top, right, bottom } = el.getBoundingClientRect(); return { left, top, right, bottom } }
      return { words: document.querySelector('.sb-new-card-say').textContent, say: at(document.querySelector('.sb-new-card-say')), card: at(document.querySelector('.sb-new-card')), over: [...document.querySelectorAll('.slatebox-zoom-slider, .sb-undo-redo')].map(at) }
    })
    assert.match(words, /of 80 characters/)
    for (const box of over) assert.ok(!meets(say, box) && !meets(card, box), `${id}: ${JSON.stringify({ say, card, box })}`)
    assert.ok(card.top >= 0 && say.bottom <= 844, JSON.stringify({ say, card }))
    await page.keyboard.press('Escape')
  }
})

test('the button is a button for the keyboard, and in no file made of the slate', { timeout: 60000 }, async (t) => {
  const { page, state } = await opened(t)
  await page.focus('[data-add-card="done"]')
  await page.keyboard.press('Enter')
  assert.equal((await state()).open?.lane, 'New card in Done')
  await page.keyboard.press('Escape')
  assert.equal(await page.getAttribute('[data-add-card="done"]', 'aria-label'), 'Add a card to Done')
  const file = await page.evaluate(async () => { return window.slate.svg() })
  assert.ok(file.includes('Plan next sprint') && !file.includes('Add a card'))
})

test('every ready-made board with columns takes a card this way, in the old look and the new, and the server agrees', { timeout: 120000 }, async (t) => {
  const { catalog, catalogPreset } = await import('slateboxjs/catalog'), { catalogSamples } = await import('slateboxjs/workshops/samples')
  const names = catalog.map(({ id }) => id).filter((id) => takesNewCards(catalogPreset(id, undefined, catalogSamples)))
  assert.deepEqual(names, ['now-next-later', 'pros-cons', 'must-should-could', 'retro', 'triage', 'team-board', 'sales-pipeline'])
  for (const name of names) for (const look of [false, true]) {
    const { page, press, state } = await opened(t, { name, look }), before = await state()
    assert.ok(before.buttons.length >= 2, name)
    for (const rule of before.value.behaviour?.rules ?? []) if (rule.kind === 'bin') assert.ok(!before.buttons.includes(rule.lane), `${name}: its bin asks for no cards`)
    const lane = before.buttons.at(-1)
    await press('button', lane)
    await page.keyboard.type('Call the landlord')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    const now = await state()
    assert.equal(now.value.cards.filter((card) => card.laneId === lane && card.label === 'Call the landlord').length, 1, `${name}: ${lane}`)
    assert.deepEqual(played(before.value, now.sent), now.value, name)
    await page.close()
  }
})

test('the server takes one card with its words on a board of columns, and nothing else sent that way', () => {
  const add = addCardChange('done', 'Call the landlord')
  assert.equal(playWorkshopChanges(week(), [add]).workshop.cards.at(-1).label, 'Call the landlord')
  assert.match(playWorkshopChanges(week(), [addCardChange('full', 'One too many')]).refused.reason, /full/)
  const check = applyWorkshopEdits(week(), []).workshop ?? week()
  for (const edits of [[...add.edits, ...add.edits], [{ ...add.edits[0], allowedLanes: [] }], [{ ...add.edits[0], label: '  ' }], [{ ...add.edits[0], label: 'x'.repeat(201) }], [{ ...add.edits[0], lane: 'Done' }],
    [{ kind: 'remove_card', card: { id: 'a' } }]]) {
    assert.equal(isCardAdd(edits), false)
    assert.equal(playWorkshopChanges(check, [{ edits }]).refused.reason, 'This workshop is played by moves and renames.')
  }
  const quiz = { ...week(), quiz: { mode: 'practice', tray: 'todo', questions: [] } }
  assert.equal(takesNewCards(quiz), false)
  assert.equal(cardWords('  two\n lines  '), 'two lines')
  assert.equal(cardWords('x'.repeat(300)).length, 300, 'words are never cut in silence')
  // the length a card holds is the engine's
  assert.equal(playWorkshopChanges(week(), [addCardChange('done', 'x'.repeat(CARD_HOLDS))]).refused, undefined)
  assert.match(playWorkshopChanges(week(), [addCardChange('done', 'x'.repeat(CARD_HOLDS + 1))]).refused.reason, /80 characters/)
  assert.deepEqual([70, 71, 80, 81].map((n) => wordsLeft('x'.repeat(n))), [null, { over: false, text: '71 of 80 characters' }, { over: false, text: '80 of 80 characters' }, { over: true, text: '81 of 80 characters. Make it shorter to add it.' }])
  assert.equal(boardStepLabel([addCardChange('done', 'Call the landlord', newCardId())], week()), 'Add Call the landlord to Done')
})

test('a card is one card by its own name: sent twice it is added once, and two people adding at once keep theirs apart', () => {
  const mine = addCardChange('done', 'Call the landlord', newCardId()), theirs = addCardChange('done', 'Water the plants', newCardId())
  const send = (board, ...changes) => { const got = playWorkshopChanges(board, readWorkshopChanges(JSON.parse(JSON.stringify(changes)))); assert.equal(got.refused, undefined); return got.workshop }
  const once = send(week(), mine)
  assert.deepEqual(send(once, mine), once, 'delivered twice')
  const renamed = send(once, { rename: { cardId: mine.cardId, label: 'Call the owner' } })
  assert.deepEqual(send(renamed, mine), renamed, 'and after it was renamed')
  // the teammate's card came first; what I then do to mine reaches mine
  const both = send(send(week(), theirs), mine, { cardId: mine.cardId, laneId: 'todo' }, { rename: { cardId: mine.cardId, label: 'Mine' } })
  const said = (id) => both.cards.filter((card) => card.laneId === id).map((card) => card.label)
  assert.deepEqual([said('done'), said('todo').at(-1)], [['Water the plants'], 'Mine'])
  assert.equal(new Set(Array.from({ length: 2000 }, newCardId)).size, 2000)
  assert.equal(both.cards.every((card) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(card.id)), true)
})

for (const phone of [false, true]) {
  const where = phone ? 'on a phone' : 'on a laptop'
  test(`${where} a teammate's cards, in this column or another, leave the card being written as it is, with the caret in it`, { timeout: 60000 }, async (t) => {
    const { page, press, state, words } = await opened(t, { phone })
    await press('button', 'todo')
    for (const [word, lane, theirs] of [['Call ', 'done', ['One']], ['the ', 'done', ['Two', 'Three']], ['landlord ', 'todo', ['Four']], ['about ', 'doing', ['Five', 'Six']], ['May', 'todo', ['Seven']]]) {
      await page.keyboard.type(word)
      await page.evaluate(([lane, theirs]) => window.theirs(lane, ...theirs), [lane, theirs])
      assert.deepEqual((await state()).open, { lane: 'New card in To do', focused: true }, `after ${theirs}`)
    }
    assert.deepEqual([(await state()).sent, (await state()).editing], [[], 'Call the landlord about May'])
    await page.keyboard.press('Enter')
    const now = await state()
    assert.deepEqual(words(now.value).todo.slice(-3), ['Four', 'Seven', 'Call the landlord about May'])
    assert.equal(now.sent.length, 1)
  })

  test(`${where} a card that is not taken stays open with every word, however it is left, and says why`, { timeout: 90000 }, async (t) => {
    const { page, press, state, words } = await opened(t, { phone }), long = 'Call the landlord about the lease and the water bill and the broken window in the back', other = 'Ask Ana for the keys'
    const leave = { enter: () => page.keyboard.press('Enter'), tab: () => page.keyboard.press('Tab'), elsewhere: () => press('room', 'todo'), 'the keyboard put away': () => page.evaluate(() => document.activeElement.blur()) }
    await press('button', 'doing')
    await page.keyboard.type(long.slice(0, 70))
    assert.equal((await state()).says, '')
    await page.keyboard.type(long.slice(70, 76))
    assert.equal((await state()).says, '76 of 80 characters')
    await page.keyboard.type(long.slice(76))
    assert.match((await state()).says, new RegExp(`^${long.length} of 80 characters`))
    for (const [how, go] of Object.entries(leave)) {
      await go()
      const now = await state()
      assert.deepEqual([now.editing, now.sent, now.says.slice(0, 10)], [long, [], `${long.length} of 80 c`], `too long, left by ${how}`)
    }
    // it is written on, and shorter it goes
    await page.evaluate(() => { document.querySelector('.sb-new-card').focus(); getSelection().selectAllChildren(document.querySelector('.sb-new-card')) })
    await page.keyboard.type(other)
    assert.equal((await state()).says, '')
    // the column fills up meanwhile
    await page.evaluate(() => window.theirs('doing', 'One', 'Two'))
    for (const [how, go] of Object.entries(leave)) {
      await go()
      const now = await state()
      assert.deepEqual([now.editing, now.sent], [other, []], `a full column, left by ${how}`)
      assert.match(now.says, /full/)
    }
    // a press on another column's button does not throw the words away either
    await press('button', 'done')
    assert.deepEqual([(await state()).open, (await state()).editing], [{ lane: 'New card in Doing', focused: true }, other])
    await page.keyboard.press('Escape')
    assert.equal((await state()).open, null)
    // offline
    await page.evaluate(() => { window.away = 'You are offline.' })
    await press('button', 'done')
    await page.keyboard.type(other)
    await press('room', 'todo')
    assert.deepEqual([(await state()).editing, (await state()).says], [other, 'You are offline.'])
    await page.evaluate(() => { window.away = null })
    await press('room', 'todo')
    assert.deepEqual([words((await state()).value).done, (await state()).open], [[other], null])
  })

  test(`${where} a card the server did not take opens again with its words, one after the other, beside the one being written`, { timeout: 60000 }, async (t) => {
    const { page, press, state } = await opened(t, { phone })
    await press('button', 'done')
    await page.evaluate(() => window.adds.giveBack('doing', 'First'))
    assert.deepEqual([(await state()).open, (await state()).editing], [{ lane: 'New card in Doing', focused: true }, 'First'], 'an empty card makes way')
    await page.evaluate(() => { window.adds.giveBack('full', 'Second', 'Review is full.'); window.adds.giveBack('done', 'Third') })
    assert.equal((await state()).editing, 'First', 'one with words does not')
    await page.keyboard.press('Escape')
    assert.deepEqual([(await state()).open, (await state()).editing], [{ lane: 'New card in Review', focused: true }, 'Second'], 'a full column too')
    assert.deepEqual([(await state()).says, (await state()).said], ['Review is full.', []], 'with the reason, said once')
    await page.keyboard.press('Escape')
    assert.equal((await state()).editing, 'Third')
    await page.keyboard.press('Enter')
    assert.deepEqual((await state()).sent.map((change) => change.edits[0].label), ['Third'])
  })
}

test('two boards made from one preset: a button is its own board\'s, by key and by press', { timeout: 60000 }, async (t) => {
  const { page, state } = await opened(t, { two: true })
  assert.equal(await page.locator('[data-add-card="done"]').count(), 2)
  for (const how of ['key', 'press']) {
    // the first board's is the one further left (the layer used last lies on top, so the order in the page says nothing)
    const spot = await page.evaluate((how) => {
      const [button] = [...document.querySelectorAll('[data-add-card="done"]')].sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x)
      if (how === 'key') button.focus()
      const { x, y, width, height } = button.getBoundingClientRect()
      return { x: x + width / 2, y: y + height / 2 }
    }, how)
    if (how === 'key') await page.keyboard.press('Enter')
    else await page.mouse.click(spot.x, spot.y)
    await page.keyboard.type(`By ${how}`)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
  }
  assert.deepEqual([(await state()).sent.map((change) => change.edits[0].label), await page.evaluate(() => window.wrongly)], [['By key', 'By press'], []])
})

test('after Escape and Tab the keyboard stands on that column\'s button, also when the board is drawn anew', { timeout: 60000 }, async (t) => {
  const { page, press, state, words } = await opened(t)
  await press('button', 'done')
  await page.keyboard.type('Dropped')
  await page.keyboard.press('Escape')
  assert.deepEqual([(await state()).at, (await state()).sent], ['done', []])
  await page.evaluate(() => window.theirs('todo', 'One'))
  assert.equal((await state()).at, 'done')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Kept')
  await page.keyboard.press('Tab')
  assert.deepEqual([(await state()).at, words((await state()).value).done, (await state()).open], ['done', ['Kept'], null])
})

test('a dot of the pen in a column is the pen\'s: no card opens, on the free room or on the button', { timeout: 60000 }, async (t) => {
  const { page, press, state } = await opened(t), before = (await state()).notes
  await page.evaluate(async () => { const { startInkTool } = await import('slateboxjs'); window.pen = startInkTool(window.slate, {}) })
  await press('room', 'done')
  await press('button', 'done')
  assert.equal((await state()).open, null)
  assert.equal((await state()).notes, before + 2, 'two dots')
  await page.evaluate(() => window.pen.stop())
  await press('button', 'todo')
  assert.equal((await state()).open?.lane, 'New card in To do')
})

test('on a phone in the old look long words are seen whole while they are typed', { timeout: 60000 }, async (t) => {
  const { page, press } = await opened(t, { phone: true, name: 'team-board' })
  await press('button', 'todo')
  await page.keyboard.type('Call the landlord about the lease and the water bill and the broken window')
  const { cut, box } = await page.evaluate(() => { const card = document.querySelector('.sb-new-card'), range = document.createRange(); range.selectNodeContents(card); const a = range.getBoundingClientRect(), b = card.getBoundingClientRect(); return { cut: Math.max(b.top - a.top, a.bottom - b.bottom), box: b.height } })
  assert.ok(cut <= 0, `${cut} px of the words lie outside their card (${box} high)`)
})

test('a press that ends the writing of a card never carries it off, however slow the computer', { timeout: 90000 }, async (t) => {
  const { page, at, press, state } = await opened(t), cdp = await page.context().newCDPSession(page)
  for (const rate of [1, 6, 20]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    for (const how of ['typed', 'double pressed']) {
      const spot = await at('card', 'a')
      if (how === 'typed') await page.mouse.click(spot.x, spot.y)
      else await page.mouse.dblclick(spot.x, spot.y)
      await page.waitForTimeout(500)
      await page.keyboard.type('Y')
      assert.equal((await state()).editing, 'Y')
      const away = await at('room', 'done')
      // down and up in one breath
      await page.mouse.move(away.x, away.y)
      await Promise.all([page.mouse.down(), page.mouse.up()])
      await page.waitForTimeout(600)
      const held = (await state()).value.cards.find((card) => card.id === 'a')
      assert.deepEqual([held.label, held.laneId, (await state()).open], ['Y', 'todo', null], `${how}, ${rate} times slower`)
      await press('card', 'a')
      await page.waitForTimeout(500)
      await page.keyboard.type('X')
      await page.keyboard.press('Enter')
      const next = await at('room', 'done')
      await Promise.all([page.mouse.move(next.x, next.y), page.mouse.down(), page.mouse.up()])
      await page.waitForTimeout(500)
      assert.equal((await state()).value.cards.find((card) => card.id === 'a').laneId, 'todo', `after Enter, ${rate} times slower`)
      await page.keyboard.press('Escape')
    }
  }
})

test('in the dark theme the button, its ring and the card being written read well on the columns, which stay light', { timeout: 60000 }, async (t) => {
  for (const look of [true, false]) {
    const { page, press } = await opened(t, { name: 'team-board', look })
    await page.evaluate(async () => { const { themeCanvas } = await import('/app/imports/ui/common/canvasTheme.mjs'); themeCanvas(document.getElementById('slate'), { mode: 'dark' }) })
    await page.waitForTimeout(100)
    const contrast = () => page.evaluate(() => {
      const light = (color) => { const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map((n) => { const v = n / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
      const ground = (id) => { const [, hex] = /^#(.{6})$/.exec(window.slate.nodes.one('column-' + id).options.backgroundColor); return `rgb(${[0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)).join()})` }
      const least = (color, id) => { const [a, b] = [light(color), light(ground(id))].sort((p, q) => q - p); return (a + 0.05) / (b + 0.05) }
      const buttons = [...document.querySelectorAll('[data-add-card]')].map((one) => [one.getAttribute('data-add-card'), least(getComputedStyle(one.querySelector('text')).fill, one.getAttribute('data-add-card'))])
      const card = document.querySelector('.sb-new-card'), at = document.activeElement?.closest?.('[data-add-card]')
      return { buttons, card: card && least(getComputedStyle(card).outlineColor, 'todo'), ring: at && least(getComputedStyle(at.querySelector('rect')).stroke, at.getAttribute('data-add-card')) }
    })
    const rest = await contrast()
    assert.equal(rest.buttons.length, 4)
    for (const [id, is] of rest.buttons) assert.ok(is >= 4.5, `${look} ${id}: ${is.toFixed(1)}`)
    await press('button', 'todo')
    const writing = await contrast()
    assert.ok(writing.card >= 3, `${look} the card's edge: ${writing.card}`)
    await page.keyboard.press('Escape')
    const { ring } = await contrast()
    assert.ok(ring >= 3, `${look} the ring: ${ring}`)
  }
})

test('while a column says why it took no card, its button is not written over it; a moment later it is back', { timeout: 60000 }, async (t) => {
  const { page, at, press, state } = await opened(t, { name: 'team-board', look: true, step: true })
  await press('button', 'todo')
  await page.keyboard.type('Call the landlord')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  const card = await at('card', (await state()).value.cards[0].id), done = await at('room', 'done')
  await page.mouse.move(card.x, card.y)
  await page.mouse.down()
  await page.mouse.move(card.x + 40, card.y, { steps: 4 })
  await page.mouse.move(done.x, done.y - 40, { steps: 12 })
  await page.mouse.up()
  const shown = () => page.evaluate(() => getComputedStyle(document.querySelector('[data-add-card="done"]')).visibility)
  assert.equal((await state()).value.cards[0].laneId, 'todo', 'one column at a time: the board did not take it')
  assert.equal(await shown(), 'hidden')
  await page.waitForTimeout(2000)
  assert.equal(await shown(), 'visible')
})
