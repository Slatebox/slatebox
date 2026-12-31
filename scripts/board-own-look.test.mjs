// A board's cards keep the look the board was made in when something is drawn beside it and the slate is loaded again: the app's own
// board renderer (web/app/imports/ui/components/workshop/boardRender.js) on the installed engine in Chromium, letters measured for real.
// Run: node --import ./scripts/one-engine.mjs --test scripts/board-own-look.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test, { after, before } from 'node:test'
import express from 'express'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { componentPlacing } from '../web/app/imports/api/common/component-add.mjs'
import { CARD_LOOK_SINCE } from '../web/app/imports/api/common/workshop-look.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url)), engine = fileURLToPath(new URL('../web/app/node_modules/slateboxjs/', import.meta.url))
const imports = Object.fromEntries(Object.entries(JSON.parse(readFileSync(engine + 'package.json', 'utf8')).exports)
  .map(([name, entry]) => [`slateboxjs${name.slice(1)}`, entry?.import?.default ?? entry?.import ?? entry])
  .filter(([, file]) => typeof file === 'string' && /\.m?js$/.test(file)).map(([name, file]) => [name, '/engine' + file.slice(1)]))

let listening, browser
before(async () => {
  const server = express()
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><script>window.process = { env: { NODE_ENV: 'production' } }</script><script type="importmap">${JSON.stringify({ imports })}</script>
    <style>html,body{margin:0;height:100%}#slate{width:100%;height:100vh}</style><div id="slate"></div>`))
  server.use('/app', express.static(app, { extensions: ['js', 'mjs'] }))
  server.use('/engine', express.static(engine))
  listening = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listening.once('listening', resolve))
  browser = await createRequire(import.meta.url)('playwright').chromium.launch()
})
after(async () => { await browser?.close(); await new Promise((resolve) => { listening.close(resolve); listening.closeAllConnections() }) })

/** The slate opened afresh: each card as it stands on the canvas, in its column's order. */
async function opened(t, slate) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), wrong = []
  t.after(() => page.close())
  page.on('pageerror', (error) => wrong.push(String(error)))
  await page.goto(`http://127.0.0.1:${listening.address().port}/`)
  const cards = await page.evaluate(async (slate) => {
    const [{ Slate }, { drawSlateBoards }] = await Promise.all([import('slateboxjs'), import('/app/imports/ui/components/workshop/boardRender.js')])
    const canvas = new Slate(document.getElementById('slate'), { showZoom: false, showUndoRedo: false, showbirdsEye: false, showMultiSelect: false, events: { isReadOnly: () => true } })
    await canvas.loadJSON(JSON.stringify(slate))
    await drawSlateBoards(canvas, slate, {})
    await document.fonts.ready
    // (a card grows to its words a moment after it is drawn: read once every height has held still for half a second)
    const heights = () => canvas.nodes.allNodes.map(({ options: o }) => o.height).join()
    for (let last = heights(), still = 0; still < 5; still = heights() === last ? still + 1 : 0) { last = heights(); await new Promise((done) => setTimeout(done, 100)) }
    return canvas.nodes.allNodes.map(({ options: o }) => o).filter(({ id }) => /^card-/.test(id))
      .map((o) => ({ id: o.id, x: o.x, y: o.y, height: o.height, fill: o.backgroundColor, ink: o.fontColor ?? o.foregroundColor, family: o.fontFamily, size: o.fontSize }))
  }, slate)
  assert.deepEqual(wrong, [])
  return cards
}
/** The same cards in the same places and look. (the engine measures a grown card's words to the nearest point or two) */
function same(now, then, which) {
  const rest = (cards) => cards.map(({ height: _height, ...card }) => card)
  assert.deepEqual(rest(now), rest(then), which)
  now.forEach((card, i) => assert.ok(Math.abs(card.height - then[i].height) <= 2, `${which}: ${card.id} is ${card.height} high, was ${then[i].height}`))
}
const over = (cards) => cards.filter((card) => cards.some((next) => next.x === card.x && next.y > card.y && next.y < card.y + card.height)).map(({ id }) => id)

const WORDS = {
  English: { board: ['Launch plan', 'Prepare', 'Launch', 'Done'], cards: ['Decide on the value proposition for the launch', 'Prepare the store listing with new pictures', 'Tell everybody who asked for it'], title: 'PRODUCT LAUNCH PLAN' },
  German: { board: ['Einführungsplan', 'Vorbereitung', 'Einführung', 'Fertig'], cards: ['Alleinstellungsmerkmal gemeinsam festlegen', 'Produktbeschreibung für den Shop vorbereiten', 'Ankündigung an die Bestandskunden verschicken'], title: 'PRODUKTEINFÜHRUNG IM FRÜHJAHR' },
  Spanish: { board: ['Plan de lanzamiento', 'Preparación', 'Lanzamiento', 'Listo'], cards: ['Definir la propuesta de valor', 'Preparar la ficha en tiendas', 'Avisar a los primeros clientes'], title: 'PLAN DE LANZAMIENTO' },
}
const note = (id, text, x, y, more) => ({ options: { id, text, xPos: x, yPos: y, width: 740, height: 116, backgroundColor: '#163b5c', foregroundColor: '#ffffff', fontFamily: 'Inter', fontSize: 26, borderWidth: 0, vectorPath: 'roundedrectangle', ...more }, relationships: { associations: [] } })

for (const [language, words] of Object.entries(WORDS)) {
  test(`${language}: a board, a drawing beside it, loaded again: the cards are as they were and none lies over the next`, async (t) => {
    const board = validateWorkshop({ version: 1, title: words.board[0], lanes: words.board.slice(1).map((label, i) => ({ id: 'l' + i, label })), cards: words.cards.map((label, i) => ({ id: 'c' + i, label, laneId: 'l0' })) })
    const made = componentPlacing({ nodes: [] }, board)
    const slate = { created: CARD_LOOK_SINCE + 864e5, options: { name: words.board[0], workshopOrigin: made.origin }, nodes: [], creative: made.set.creative }
    const before = await opened(t, slate)
    assert.equal(before.length, 3)
    assert.deepEqual(over(before), [])
    // what is drawn comes on the board's right, its title first (as the slate stores it)
    const drawn = [note('title', words.title, 1340, -4), note('step', words.cards[0], 1340, 180, { width: 220, backgroundColor: '#dff1e4', foregroundColor: '#0f172a', fontSize: 17 })]
    const old = structuredClone(slate)
    delete old.creative.cards // (every board stored until 2026-12-31)
    for (const [which, one] of Object.entries({ 'made now': slate, 'made before': old })) {
      const again = await opened(t, { ...one, nodes: drawn })
      assert.deepEqual(over(again), [], `${which}: a card lies over the next`)
      same(again, before, which)
    }
  })
}

test('a board put beside notes that were there wears their colors in its own letters, and keeps them when one is drawn first', async (t) => {
  const mine = note('mine', 'Our colors', 0, 40, { width: 220, backgroundColor: '#ffd1dc', foregroundColor: '#222222', fontSize: 34 })
  const board = validateWorkshop({ version: 1, title: 'Ours', lanes: [{ id: 'a', label: 'To do' }, { id: 'b', label: 'Done' }], cards: WORDS.German.cards.map((label, i) => ({ id: 'c' + i, label, laneId: 'a' })) })
  const made = componentPlacing({ nodes: [mine] }, board), slate = { created: CARD_LOOK_SINCE + 864e5, options: { name: 'Ours', workshopOrigin: made.origin }, nodes: [mine], creative: made.set.creative }
  const before = await opened(t, slate)
  assert.deepEqual([...new Set(before.map((card) => card.fill))], ['#ffd1dc'])
  const alone = await opened(t, { ...slate, nodes: [], creative: componentPlacing({ nodes: [] }, board).set.creative }), letters = (cards) => cards.map(({ family, size }) => [family, size])
  assert.deepEqual(letters(before), letters(alone))
  before.forEach((card, i) => assert.ok(card.height <= alone[i].height + 2, `${card.id} is no taller for it`))
  assert.deepEqual(over(before), [])
  same(await opened(t, { ...slate, nodes: [note('title', 'PLAN', 1600, 0), mine] }), before, 'a title drawn first')
})

test('a board stored beside notes that were there stays as it is: its long cards do not grow over each other', async (t) => {
  const mine = note('mine', 'Our notes', 0, 40, { width: 220, height: 80, backgroundColor: '#dff1e4', foregroundColor: '#0f172a', fontSize: 16 })
  const long = ['Presentar recomendaciones de accesibilidad a la comunidad', 'Vérifier les caractéristiques environnementales du produit', 'Datenschutzfolgenabschätzung mit der Rechtsabteilung abstimmen', 'Write down what we learned and tell everybody who asked for it this quarter, ok?']
  const board = validateWorkshop({ version: 1, title: 'Long', lanes: [{ id: 'a', label: 'To do' }, { id: 'b', label: 'Done' }], cards: long.map((label, i) => ({ id: 'c' + i, label, laneId: 'a' })) })
  const made = componentPlacing({ nodes: [mine] }, board), slate = { created: CARD_LOOK_SINCE + 864e5, options: { name: 'Long', workshopOrigin: made.origin }, nodes: [mine], creative: made.set.creative }
  delete slate.creative.cards
  for (const nodes of [[mine], [note('title', 'PLAN', 1600, 0), mine]]) {
    const cards = await opened(t, { ...slate, nodes })
    assert.deepEqual(over(cards), [])
    assert.deepEqual([...new Set(cards.map((card) => `${card.fill} ${card.family}`))], ['#dff1e4 Inter'])
    assert.equal(cards[0].size, 16)
  }
})
