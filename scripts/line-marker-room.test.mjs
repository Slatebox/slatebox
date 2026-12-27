// A marker somebody puts on a line stays with its board: the live room is told nothing of it, on the real canvas in
// Chromium. Who may see it is the server's to say (creativeSlates.state); the room would tell everybody in it.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/line-marker-room.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import express from 'express'

const engine = fileURLToPath(new URL('../web/app/node_modules/slateboxjs/', import.meta.url))
const imports = Object.fromEntries(Object.entries(JSON.parse(readFileSync(engine + 'package.json', 'utf8')).exports).map(([name, entry]) => [`slateboxjs${name.slice(1)}`, entry?.import?.default ?? entry?.import ?? entry])
  .filter(([, file]) => typeof file === 'string' && /\.m?js$/.test(file)).map(([name, file]) => [name, '/engine' + file.slice(1)]))
// the line's kit draws with React and asks process.env which build it is in: a bare page has neither (the app's build puts
// both in), so the page gets React's published files as modules, and a production process.env
const need = createRequire(new URL('../web/app/package.json', import.meta.url))
const REACT = { react: 'react/cjs/react.production.js', 'react/jsx-runtime': 'react/cjs/react-jsx-runtime.production.js', 'react-dom': 'react-dom/cjs/react-dom.production.js' }
const asModule = (name) => `${name === 'react' ? 'const react = null' : "import react from 'react'"}
const module = { exports: {} };
((module, exports, require) => { ${readFileSync(new URL('../web/app/node_modules/' + REACT[name], import.meta.url), 'utf8')}
})(module, module.exports, () => react)
export default module.exports
export const { ${Object.keys(need(name)).join(', ')} } = module.exports`
let chromium = null
try { ({ chromium } = createRequire(import.meta.url)('playwright')) } catch { /* said below */ }

test('a marker dragged along its line is saved by its board and told to nobody in the room; a note is', { timeout: 90000, skip: !chromium && 'playwright is not installed' }, async (t) => {
  const server = express()
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><script>window.process = { env: { NODE_ENV: 'production' } }</script><script type="importmap">${JSON.stringify({ imports: { ...imports, ...Object.fromEntries(Object.keys(REACT).map((name) => [name, `/${name}.js`])) } })}</script><body style="margin:0"><div id="slate" style="width:1200px;height:800px"></div>`))
  for (const name of Object.keys(REACT)) server.get(`/${name}.js`, (_req, res) => res.type('js').send(asModule(name)))
  server.use('/engine', express.static(engine))
  const listener = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listener.once('listening', resolve))
  t.after(() => { listener.close(); listener.closeAllConnections() })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } }), broke = []
  page.on('pageerror', (error) => broke.push(error.message))
  await page.goto(`http://127.0.0.1:${listener.address().port}/`)
  await page.evaluate(async () => {
    // (the board's kit and its rules, as the canvas loads them for a slate that holds a line)
    const [{ Slate }, { attachWorkshop }, { kitFor }] = await Promise.all([import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/boards'), import('slateboxjs/boards/axis'), import('slateboxjs/workshops/behaviour')])
    const set = { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }
    const board = { version: 1, kind: 'axis', title: 'How many?', axis: { scale: 'linear', min: 0, max: 100, unit: 'number', tick: 10, mode: 'estimate' }, lanes: [{ id: 'line', label: 'Your estimate' }, { id: 'side', label: 'Your number' }],
      cards: [{ id: 'guess', label: 'My number', laneId: 'side' }], behaviour: { version: 1, rev: 1, rules: [{ id: 'a', kind: 'answer', on: true, severity: 'warn', set, questions: [{ qid: 'q', type: 'estimate', keyRef: 'k1' }] }] } }
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [{ options: { id: 'plain', text: 'A note', xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }] }))
    window.sent = []; window.saved = []
    const send = slate.collab.send.bind(slate.collab)
    slate.collab.send = (pkg, ...rest) => { window.sent.push(JSON.stringify(pkg)); return send(pkg, ...rest) }
    const live = attachWorkshop(slate, board, { origin: { x: 0, y: 200 }, kit: kitFor('axis'), onChange: (next) => { window.saved.push(next.cards[0]); return true } })
    await live.whenDrawn(); slate.fitToContent(); window.slate = slate
  })
  await page.waitForTimeout(800)
  const at = (id) => page.locator(`[data-node-id="${id}"]`).first().boundingBox()
  const drag = async (id, dx, dy) => { const b = await at(id), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 15 }); await page.mouse.up(); await page.waitForTimeout(1200) }
  const line = await at('column-line'), card = await at('card-guess')
  await drag('card-guess', line.x + line.width * 0.6 - card.x - card.width / 2, line.y + line.height / 2 - card.y - card.height / 2)
  const once = await page.evaluate(() => ({ saved: window.saved.at(-1), sent: window.sent.splice(0) }))
  assert.ok(once.saved?.at > 0 && once.saved.laneId === 'line', `the board has it on its line: ${JSON.stringify(once.saved)}`)
  assert.deepEqual(once.sent, [], 'the room is told nothing')
  await drag('plain', 60, 0)
  assert.ok((await page.evaluate(() => window.sent)).some((pkg) => pkg.includes('plain')), 'a note moved is told, so this would have seen it')
  assert.deepEqual(broke, [], 'nothing broke on the page')
})
