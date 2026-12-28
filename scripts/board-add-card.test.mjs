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
import { addCardChange, cardWords, isCardAdd, takesNewCards } from '../web/app/imports/api/common/lane-add.mjs'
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
async function opened(t, { board = week(), phone = false, name = null, look = false } = {}) {
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 } })
  t.after(() => context.close())
  const page = await context.newPage(), wrong = []
  page.on('pageerror', (error) => wrong.push(String(error)))
  t.after(() => assert.deepEqual(wrong, [], 'the page threw nothing'))
  await page.goto(`http://127.0.0.1:${listening.address().port}/`)
  await page.evaluate(async ({ board, phone, name, look }) => {
    const [{ Slate }, model, , , { attachLaneAdd }, { addCardChange, takesNewCards, withNewCard }, { ensureBoardChromeStyles }, { columnLayout, workshopStyle }] = await Promise.all([
      import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/rules'), import('slateboxjs/workshops/behaviour'),
      import('/app/imports/ui/components/workshop/laneAdd.mjs'), import('/app/imports/api/common/lane-add.mjs'), import('/app/imports/ui/components/workshop/boardChromeStyles.js'), import('/app/imports/api/common/workshop-look.mjs')])
    ensureBoardChromeStyles()
    let value = board
    if (name) {
      const [{ catalogPreset }, { catalogSamples }] = await Promise.all([import('slateboxjs/catalog'), import('slateboxjs/workshops/samples')])
      value = catalogPreset(name, undefined, catalogSamples)
    }
    value = model.validateWorkshop(look ? model.studioBoard(value) : value)
    const boards = value.kind ? await import('slateboxjs/boards') : null, kit = value.kind ? boards.kitFor(value.kind) : null
    const slate = new Slate(document.getElementById('slate'), { showZoom: false, showUndoRedo: false, showbirdsEye: false, showMultiSelect: false }), sent = [], said = []
    const layout = kit ? boards.boardLayoutFor(innerWidth) : columnLayout(innerWidth, value), style = workshopStyle([], {})
    const live = model.attachWorkshop(slate, value, { origin: { x: 0, y: 0 }, layout, style, ...(kit && { kit }), onSelect() {},
      onChange(_next, change) { sent.push(change); return Promise.resolve(true) } })
    await live.whenDrawn()
    const { x, y, width, height } = live.frame
    if (phone) slate.fitToWidth({ x, y: y - 40, width, height: 100 }, 12, 1)
    else slate.fitToWidth({ x: x - 40, y: y - 40, width: Math.max(width + 80, (height + 80) * innerWidth / innerHeight), height: height + 80 }, 0, 1)
    const adds = attachLaneAdd({ engine: slate, board: live, names: model.workshopNodeIds, kit,
      look: (next, id) => (kit ? kit.notes(next, live.layout, live.origin, style) : model.workshopToSlate(next, { native: true, layout: live.layout, style }).nodes).map((node) => node.options).find((one) => one.id === id),
      refuse: (laneId, reason) => { said.push([laneId, reason]); live.refuse(laneId, reason) },
      add: (laneId, label) => {
        const made = withNewCard(live.value, laneId, label)
        if (made.reason) return made.reason
        live.update(made.workshop)
        sent.push(addCardChange(laneId, label))
        return null
      } })
    adds.draw(true)
    Object.assign(window, { slate, live, adds, sent, said, takesNewCards })
  }, { board, phone, name, look })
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
    editing: document.querySelector('.sb-inline-editor')?.textContent ?? null,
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
  assert.match(now.said[0].join(' '), /^doing .*full/)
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
  assert.equal(boardStepLabel([add], week()), 'Add Call the landlord to Done')
})
