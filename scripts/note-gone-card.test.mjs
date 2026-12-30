// A card somebody writes in goes with its board's own drawing, field and all (a teammate deleted the card, its lane or the board).
// The field goes on at the same place, in a note only this page has (web/app/imports/api/client/noteGone.js). A real slate and a
// real board on the real canvas, in Chromium, with real keys.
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
const need = { timeout: 90000, skip: !chromium && 'playwright is not installed' }
const FIELD = '.sb-inline-editor', WORDS = 'Ship on Monday'

/** A slate with a note and a board of two lanes; the room is only listened to. `answering`: a learner's page. */
async function open(t, { answering = false } = {}) {
  const server = express()
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><script type="importmap">${JSON.stringify({ imports })}</script><div id="slate" style="width:1200px;height:800px"></div>`))
  server.use('/app', express.static(app))
  server.use('/engine', express.static(engine))
  const listener = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listener.once('listening', resolve))
  t.after(() => { listener.close(); listener.closeAllConnections() })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } }), broke = []
  page.on('pageerror', (error) => broke.push(error.message))
  await page.goto(`http://127.0.0.1:${listener.address().port}/`)
  await page.evaluate(async (learner) => {
    const [{ Slate }, { attachWorkshop, workshopFreeSpot }, , { followGone }] = await Promise.all([import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/behaviour'), import('/app/imports/api/client/noteGone.js')])
    const set = { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }
    const board = { version: 1, title: 'Plan', lanes: [{ id: 'now', label: 'Now' }, { id: 'later', label: 'Later' }, { id: 'done', label: 'Done' }],
      cards: [{ id: 'alpha', label: 'Alpha', laneId: 'now' }, { id: 'beta', label: 'Beta', laneId: 'later' }],
      ...(learner && { quiz: { mode: 'practice', tray: 'now', questions: [{ qid: 'q1', prompt: 'Which?', lanes: ['later', 'done'], cards: ['beta'] }] }, behaviour: { version: 1, rev: 1, rules: [{ id: 'w', kind: 'write', on: true, severity: 'warn', set, card: 'alpha', maxChars: 280 }] } }) }
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify({ options: { id: 's' }, nodes: [{ options: { id: 'plain', text: 'A note', xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }] }))
    window.sent = []; window.asked = []; window.board = board; window.slate = slate
    slate.collab.send = (packages) => { window.sent.push(...[packages].flat()) }
    window.live = attachWorkshop(slate, board, { origin: { x: 0, y: 200 }, answering: learner, onChange: () => true })
    await window.live.whenDrawn(); slate.fitToContent()
    window.gone = followGone({ slate, changed: (one) => window.asked.push(one) })
    window.gone.boards.set('main', (box) => {
      const on = window.live && (window.live.frame ?? window.live.bounds), x = box.x + box.width / 2, y = box.y + box.height / 2
      return on && x >= on.x && x <= on.x + on.width && y >= on.y && y <= on.y + on.height ? workshopFreeSpot({ ...box, x: on.x + on.width + 32 }, [], 1) : null
    })
    window.without = (ids, lanes = []) => ({ ...window.board, lanes: window.board.lanes.filter(({ id }) => !lanes.includes(id)), cards: window.board.cards.filter(({ id }) => !ids.includes(id)) })
  }, answering)
  await page.waitForTimeout(900)
  const at = async (id) => { const b = await page.locator(`[data-node-id="${id}"]`).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
  return {
    page, broke, at,
    async write(id, words = WORDS) {
      const { x, y } = await at(id)
      await page.mouse.dblclick(x, y)
      await page.locator(FIELD).waitFor({ timeout: 5000 })
      if (words) { await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(words) }
    },
    field: () => page.evaluate((one) => document.querySelector(one)?.textContent ?? null, FIELD),
    asked: () => page.evaluate(() => window.asked.map((one) => one && { who: one.who, copyOnly: Boolean(one.copyOnly) })),
    /** The slate's own notes as a save sends them (saveSlateLite.js exportForSave; a board's are never among them). */
    saved: () => page.evaluate(() => { const all = JSON.parse(window.slate.exportJSON()); window.slate.triedOn?.forEach((each) => each(all)); return all.nodes.map(({ options }) => ({ text: options.text, x: Math.round(options.xPos), y: Math.round(options.yPos) })).filter(({ text }) => text !== 'A note') }),
    sent: () => page.evaluate(() => window.sent.map(({ type, data }) => [type, [data.nodeOptions].flat()[0]?.text ?? null])),
  }
}

for (const [what, take] of [['the card', () => window.live.update(window.without(['alpha']))], ['its lane', () => window.live.update(window.without(['alpha'], ['now']))], ['the whole board', () => { window.live.destroy(); window.live = null }]]) {
  test(`${what} goes while somebody writes in the card: the words stay in their field, in no save; Keep mine makes a note of them, one step`, need, async (t) => {
    const { page, broke, at, write, field, asked, saved, sent } = await open(t)
    const look = (id) => page.evaluate((one) => { const o = window.slate.getNode(one).options; return { paper: o.backgroundColor, font: o.fontFamily, size: o.fontSize, edge: [o.borderColor, o.borderWidth], shadow: o.filters?.vect ?? null } }, id)
    const round = (id) => page.evaluate((one) => document.querySelector(`[data-node-id="${one}"] path`)?.getAttribute('d').match(/[QCA]/gi)?.length ?? 0, id)
    const card = await look('card-alpha')
    assert.ok(await round('card-alpha') > 0, 'the card has round corners')
    await write('card-alpha')
    const was = await at('card-alpha')
    await page.evaluate(take)
    await page.waitForTimeout(500)
    assert.equal(await field(), WORDS)
    assert.deepEqual(await asked(), [{ who: null, copyOnly: false }])
    const held = await at(await page.evaluate(() => window.gone.held()))
    assert.ok(Math.hypot(held.x - was.x, held.y - was.y) < 3, `the field stands where it stood: ${JSON.stringify([was, held])}`)
    await page.keyboard.type(' at noon')
    assert.equal(await field(), `${WORDS} at noon`, 'the next letter goes in after the last')
    assert.deepEqual([await saved(), await sent()], [[], []], 'nobody else has it, and no save')
    const spot = await page.evaluate(() => { const o = window.slate.getNode(window.gone.held()).options, b = window.live && (window.live.frame ?? window.live.bounds); return { x: Math.round(o.xPos ?? o.x), y: Math.round(o.yPos ?? o.y), past: b && Math.round(b.x + b.width) } })
    assert.equal(await page.evaluate(() => window.gone.keep()), true)
    await page.waitForTimeout(500)
    const [kept, ...more] = await saved()
    assert.deepEqual([kept?.text, more.length], [`${WORDS} at noon`, 0])
    const note = await page.evaluate(() => JSON.parse(window.slate.exportJSON()).nodes.map(({ options }) => options.id).find((id) => id.startsWith('kept-')))
    assert.deepEqual(await look(note), card, 'the note looks as the card did')
    assert.ok(await round(note) > 0, 'and has its round corners')
    if (spot.past === null) assert.deepEqual([kept.x, kept.y], [spot.x, spot.y], 'no board there any more: at its place')
    else assert.ok(kept.x >= spot.past, `past the board: ${JSON.stringify([kept, spot])}`)
    assert.deepEqual((await sent()).filter(([type]) => type === 'onNodeAdded'), [['onNodeAdded', `${WORDS} at noon`]])
    await page.evaluate(() => window.slate.undo())
    await page.waitForTimeout(500)
    assert.deepEqual(await saved(), [], 'one Undo takes it away again')
    assert.deepEqual(broke, [])
  })
}

test('nothing typed: the card goes, and nothing is asked', need, async (t) => {
  const { page, broke, write, field, asked, saved } = await open(t)
  await write('card-alpha', '')
  await page.evaluate(() => window.live.update(window.without(['alpha'])))
  await page.waitForTimeout(500)
  assert.deepEqual([await field(), await asked(), await saved(), broke], [null, [], [], []])
})

test('let go: the words are handed back and no note stays; closed by a press elsewhere: kept', need, async (t) => {
  const { page, broke, write, field, saved, sent } = await open(t)
  await write('card-alpha')
  await page.evaluate(() => window.live.update(window.without(['alpha'])))
  await page.waitForTimeout(500)
  assert.equal(await page.evaluate(() => window.gone.letGo()), WORDS)
  await page.waitForTimeout(300)
  assert.deepEqual([await field(), await saved(), await sent()], [null, [], []])
  await write('card-beta', 'Beta, better')
  await page.evaluate(() => window.live.update(window.without(['alpha', 'beta'])))
  await page.waitForTimeout(500)
  await page.mouse.click(1150, 20)
  await page.waitForTimeout(500)
  assert.deepEqual([await field(), (await saved()).map(({ text }) => text), broke], [null, ['Beta, better'], []])
  assert.deepEqual(await sent(), [['onNodeAdded', 'Beta, better']], 'the others get the note, and nothing of one they do not have')
})

test('the card is back (whoever deleted it took that back): its field goes on in it, and nothing is asked any more', need, async (t) => {
  const { page, broke, write, field, asked, saved } = await open(t)
  await write('card-alpha')
  await page.evaluate(() => window.live.update(window.without(['alpha'])))
  await page.waitForTimeout(500)
  await page.evaluate(async () => { window.live.update(window.board); await window.live.whenDrawn(); await window.gone.drawn() })
  await page.waitForTimeout(500)
  assert.equal(await field(), WORDS)
  assert.deepEqual([await page.evaluate(() => window.gone.held()), (await asked()).at(-1), await saved(), broke], [null, null, [], []])
  assert.equal(await page.evaluate(() => window.slate.takeInlineDraft()?.id), 'card-alpha')
})

test('a board taken down to be drawn again: no note is said to be deleted', need, async (t) => {
  const { page, write, asked, saved } = await open(t)
  await write('card-alpha')
  await page.evaluate(() => { const done = window.gone.redraws(); window.live.destroy(); done() })
  await page.waitForTimeout(500)
  assert.deepEqual([await asked(), await saved()], [[], []])
})

test('a learner\'s own answer, kept for them alone, is never put on the slate: only copied', need, async (t) => {
  const { page, broke, write, asked, saved, sent } = await open(t, { answering: true })
  await write('card-alpha', 'My own answer')
  await page.evaluate(() => window.live.update({ ...window.without(['alpha']), behaviour: undefined }))
  await page.waitForTimeout(500)
  assert.deepEqual(await asked(), [{ who: null, copyOnly: true }])
  assert.equal(await page.evaluate(() => window.gone.keep()), false)
  await page.mouse.click(1150, 20)
  await page.waitForTimeout(500)
  assert.deepEqual([await saved(), await sent()], [[], []], 'a press elsewhere shares nothing')
  assert.equal(await page.evaluate(() => window.gone.letGo()), 'My own answer')
  assert.deepEqual([await saved(), await sent(), broke], [[], [], []])
})
