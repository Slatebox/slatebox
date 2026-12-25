// A small talk plays on the live stage only when the slate as it is stored and as the page sent it show the same
// (server/methods/same-copy.mjs). The page's export names what a stored note leaves to the canvas, so the comparison knows what
// the canvas fills in: held here to the real canvas, in Chromium. If this turns red after the engine changed one of those
// values, small talks play their drawing instead of the stage: change the value in same-copy.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import express from 'express'
import { NODE_KEYS } from 'slateboxjs/operations'
import { playerSlateCopy } from '../web/app/server/methods/presentationDeck.mjs'
import { sameCopy } from '../web/app/server/methods/same-copy.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url)), engine = fileURLToPath(new URL('../web/app/node_modules/slateboxjs/', import.meta.url))
const imports = Object.fromEntries(Object.entries(JSON.parse(readFileSync(engine + 'package.json', 'utf8')).exports).map(([name, entry]) => [`slateboxjs${name.slice(1)}`, entry?.import?.default ?? entry?.import ?? entry])
  .filter(([, file]) => typeof file === 'string' && /\.m?js$/.test(file)).map(([name, file]) => [name, '/engine' + file.slice(1)]))
let chromium = null
try { ({ chromium } = createRequire(import.meta.url)('playwright')) } catch { /* said below */ }

const slateOf = (more = {}, line = null) => ({ options: { name: 'Plan' }, nodes: [
  { options: { id: 'a', text: 'First', xPos: 10, yPos: 20, width: 200, height: 90, ...more }, relationships: { associations: line ? [{ parentId: 'a', childId: 'b', ...line }] : [] } },
  { options: { id: 'b', text: 'Second', xPos: 400, yPos: 20, width: 200, height: 90, backgroundColor: '#dbeafe' } }] })
const copyOf = (slate) => playerSlateCopy(slate, { solids: true })
const drawing = {}
NODE_KEYS.artwork.store(drawing, { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10z" fill="#123456"/></svg>' })

test('the page\'s own export of a slate shows the same as the stored slate, however little a note was stored with', { timeout: 90000, skip: !chromium && 'playwright is not installed' }, async (t) => {
  const server = express()
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><script type="importmap">${JSON.stringify({ imports })}</script><div id="slate" style="width:900px;height:600px"></div>`))
  server.use('/app', express.static(app))
  server.use('/engine', express.static(engine))
  const listener = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listener.once('listening', resolve))
  t.after(() => { listener.close(); listener.closeAllConnections() })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  for (const [what, stored] of Object.entries({
    'nothing but words and a place': slateOf(), 'a line': slateOf({}, {}), 'a line with words': slateOf({}, { label: 'yes', lineColor: '#ff0000' }), 'its words\' color': slateOf({ foregroundColor: '#aabbcc' }),
    turned: slateOf({ rotate: { rotationAngle: 12 } }), locked: slateOf({ isLocked: true }), 'a drawing': slateOf(drawing), 'a shape': slateOf({ shape: 'ellipse', vectorPath: 'ellipse', shapeHint: 'ellipse', borderWidth: 0, borderStyle: 'dashed' }),
    'a gradient, a shadow, a glow, lines': slateOf({ fillGradient: { type: 'linear', angle: 45, stops: [{ offset: 0, color: '#FF0000' }, { offset: 1, color: '#0000ff' }] }, elevation: 'e2', glow: { color: '#00ff00', radius: 9, opacity: 1 }, textLines: [{ fontSize: 40 }] }),
    'a rounded note, stored without the name the canvas gives its shape': slateOf({ shape: 'roundedrectangle', vectorPath: 'roundedrectangle' }), 'a shape stored under its older name alone': slateOf({ shapeHint: 'ellipse' }),
    'a background': { ...slateOf(), options: { name: 'Plan', containerStyle: { backgroundColor: '#fafafa' } } },
  })) {
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${listener.address().port}/`)
    const [talk, whole] = await page.evaluate(async (json) => {
      const [{ Slate }, { stageCopy }, { defaultContainerStyle }] = await Promise.all([import('slateboxjs'), import('/app/imports/ui/components/presentations/stageCopy.mjs'), import('/app/imports/api/common/slateBackground.mjs')])
      const slate = new Slate(document.getElementById('slate'), { containerStyle: defaultContainerStyle() }) // (as createSlate.js opens it)
      await slate.loadJSON(json)
      return [stageCopy(slate), slate.exportJSON()]
    }, JSON.stringify(stored))
    await page.close()
    assert.ok(sameCopy(copyOf(stored), copyOf(JSON.parse(talk))), `${what}: ${copyOf(stored)} is not ${copyOf(JSON.parse(talk))}`)
    assert.equal(copyOf(JSON.parse(whole)), copyOf(JSON.parse(talk)), `${what}: once the page has saved it, to the letter`)
  }
})

test('any other difference is one', () => {
  const copy = copyOf(slateOf({ backgroundColor: '#ffffff' }, {}))
  assert.ok(sameCopy(copy, copyOf(slateOf({ backgroundColor: '#ffffff' }, { lineWidth: 3 }))))
  for (const other of [slateOf({ backgroundColor: '#fffffe' }, {}), slateOf({ backgroundColor: '#ffffff' }), slateOf({ backgroundColor: '#ffffff', fontSize: 15 }, {}), slateOf({ backgroundColor: '#ffffff', solidThickness: 9 }, {}), slateOf({ backgroundColor: '#ffffff', elevation: 'e1' }, {}),
    slateOf({ backgroundColor: '#ffffff' }, { lineWidth: 4 }), { ...slateOf({ backgroundColor: '#ffffff' }, {}), nodes: slateOf({ backgroundColor: '#ffffff' }, {}).nodes.toReversed() }]) {
    assert.equal(sameCopy(copy, copyOf(other)), false)
    assert.equal(sameCopy(copyOf(other), copy), false)
  }
  assert.equal(sameCopy(copy, null), false)
  assert.equal(sameCopy(null, null), false)
})
