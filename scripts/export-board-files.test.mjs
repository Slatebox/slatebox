// draw.io and Excalidraw files made in the Export window (SlateExport.jsx), from a real canvas in Chromium: a board's lanes and
// cards are drawn from its own model and are not among the slate's saved notes, so a slate with only a board on it said
// "Add a note first". Every kind of slate gives a file that holds what is on it.
// Run: node --import ./scripts/one-engine.mjs --test scripts/export-board-files.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import express from 'express'
import { slateToDiagram } from '../web/app/imports/api/common/diagram-export/index.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url)), engine = fileURLToPath(new URL('../web/app/node_modules/slateboxjs/', import.meta.url))
const imports = Object.fromEntries(Object.entries(JSON.parse(readFileSync(engine + 'package.json', 'utf8')).exports).map(([name, entry]) => [`slateboxjs${name.slice(1)}`, entry?.import?.default ?? entry?.import ?? entry])
  .filter(([, file]) => typeof file === 'string' && /\.m?js$/.test(file)).map(([name, file]) => [name, '/engine' + file.slice(1)]))
// (a plan's kit draws with React and asks process.env which build it is in; a bare page has neither: scripts/board-add-card.test.mjs)
const need = createRequire(new URL('../web/app/package.json', import.meta.url))
const REACT = { react: 'react/cjs/react.production.js', 'react/jsx-runtime': 'react/cjs/react-jsx-runtime.production.js', 'react-dom': 'react-dom/cjs/react-dom.production.js' }
const asModule = (name) => `${name === 'react' ? 'const react = null' : "import react from 'react'"}
const module = { exports: {} };
((module, exports, require) => { ${readFileSync(app + 'node_modules/' + REACT[name], 'utf8')}
})(module, module.exports, () => react)
export default module.exports
export const { ${Object.keys(need(name)).join(', ')} } = module.exports`
for (const name of Object.keys(REACT)) imports[name] = `/${name}.js`
let chromium = null
try { ({ chromium } = createRequire(import.meta.url)('playwright')) } catch { /* said below */ }

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#0a7"/></svg>'
const note = (id, y, more = {}) => ({ options: { id, text: id, xPos: 0, yPos: y, width: 200, height: 80, backgroundColor: '#dbeafe', ...more }, relationships: { associations: [] } })
const linked = { ...note('Book the hall', 0), relationships: { associations: [{ parentId: 'Book the hall', childId: 'Send the invitations' }] } }
const DESIGN = [note('page', 0, { text: '', isPage: true, width: 600, height: 800, backgroundColor: '#ffffff' }), note('title', 40, { text: 'Summer fair', pageId: 'page', opacity: 0 })]
const DRAWING = [note('sun', 0, { text: '', sbRole: 'art', svgContent: SVG })]
const MIX = [linked, note('Send the invitations', 200), ...DRAWING.map(({ options, relationships }) => ({ options: { ...options, yPos: 420 }, relationships }))]
const RETRO = { version: 1, title: 'Retro', lanes: [{ id: 'start', label: 'Start' }, { id: 'stop', label: 'Stop' }], cards: [{ id: 'c1', label: 'Pair more often', laneId: 'start' }] }
const KINDS = {
  'a board': { boards: ['retro'], says: ['Start', 'Stop', 'Pair more often'] },
  'a plan': { boards: ['launch-plan'] },
  'a pipeline': { boards: ['sales-pipeline'] },
  'a budget': { boards: ['budget'] },
  'a design': { nodes: DESIGN, says: ['Summer fair'] },
  'a drawing': { nodes: DRAWING, only: true },
  'notes, a drawing and two boards': { nodes: MIX, boards: ['retro', 'launch-plan'], says: ['Book the hall', 'Send the invitations', 'Start', 'Pair more often'], lines: 1, left: 1 },
}

test('draw.io and Excalidraw: a board, a plan, a design, a drawing and a mix each give a file with what is on them, or say why not', { timeout: 120000, skip: !chromium && 'playwright is not installed' }, async (t) => {
  const server = express()
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><script>window.process = { env: { NODE_ENV: 'production' } }</script><script type="importmap">${JSON.stringify({ imports })}</script><body style="margin:0"><div id="slate" style="width:1200px;height:800px"></div></body>`))
  for (const name of Object.keys(REACT)) server.get(`/${name}.js`, (_req, res) => res.type('js').send(asModule(name)))
  server.use('/app', express.static(app))
  server.use('/engine', express.static(engine))
  const listener = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listener.once('listening', resolve))
  t.after(() => { listener.close(); listener.closeAllConnections() })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  for (const [kind, { nodes = [], boards = [], says = [], lines = 0, left = 0, only = false }] of Object.entries(KINDS)) {
    await t.test(kind, async () => {
      const page = await browser.newPage({ viewport: { width: 1200, height: 800 } }), broke = []
      page.on('pageerror', (error) => broke.push(error.message))
      await page.goto(`http://127.0.0.1:${listener.address().port}/`)
      const { file, saved, drawn, moved, ghost } = await page.evaluate(async ({ nodes, boards, RETRO }) => {
        const [{ Slate }, model, , { catalogPreset }, { catalogSamples }, kits, { notesForFile }] = await Promise.all([import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/behaviour'),
          import('slateboxjs/catalog'), import('slateboxjs/workshops/samples'), import('slateboxjs/boards'), import('/app/imports/ui/common/everyNote.mjs')])
        const slate = new Slate(document.getElementById('slate'), {})
        await slate.loadJSON(JSON.stringify({ options: { name: 'Ours' }, nodes }))
        const live = boards.map((name, i) => {
          const value = model.validateWorkshop(name === 'retro' ? RETRO : catalogPreset(name, undefined, catalogSamples)), kit = value.kind ? kits.kitFor(value.kind) : null
          return model.attachWorkshop(slate, value, { origin: { x: 400, y: i * 1400 }, ...(i && { scope: `b${i + 1}` }), ...(kit && { kit, layout: kits.boardLayoutFor(1200) }) })
        })
        await Promise.all(live.map((board) => board.whenDrawn()))
        const read = () => structuredClone(notesForFile(slate))
        const out = { file: read(), saved: JSON.parse(slate.exportJSON()).nodes.length, drawn: slate.nodes.allNodes.length }
        // a card moved a moment ago is where it is now
        if (boards[0] === 'retro') {
          live[0].update({ ...RETRO, cards: [{ ...RETRO.cards[0], laneId: 'stop' }] })
          await live[0].whenDrawn()
          out.moved = read()
        }
        // a preview that waits for Keep is in no picture, and in no file
        const asked = slate.governanceOf
        slate.governanceOf = function (one) { return one.options.id === slate.nodes.allNodes[0].options.id ? { capabilities: { exportable: false } } : asked?.call(this, one) ?? null }
        out.ghost = [slate.nodes.allNodes[0].options.id, read().nodes.map(({ options }) => options.id)]
        return out
      }, { nodes, boards, RETRO })
      assert.deepEqual(broke, [])
      assert.equal(file.nodes.length, drawn, 'every note that is drawn')
      if (boards.length) assert.ok(drawn > saved, 'more than what is saved: a board draws its own')
      for (const format of ['drawio', 'excalidraw']) {
        if (only) {
          // these files have no place for a drawing: said so, never "Add a note first"
          assert.throws(() => slateToDiagram({ ...file, shareId: 'S1' }, format), ({ code, pictures, message }) => code === 'diagram_empty' && pictures === 1 && /has only drawings or pictures\. Save it as an SVG or a PNG\.$/.test(message))
          continue
        }
        const out = slateToDiagram({ ...file, shareId: 'S1' }, format)
        assert.equal(out.warnings.filter((words) => /^1 drawing or picture without words is left out/.test(words)).length, left)
        assert.ok(out.notes > 0, `${format}: ${out.notes} notes`)
        assert.equal(out.lines, lines, format)
        for (const words of says) assert.ok(out.content.includes(words), `${format} says ${words}`)
      }
      if (moved) {
        const at = (json, id) => json.nodes.find(({ options }) => options.id === id).options.xPos
        const card = file.nodes.find(({ options }) => options.text === 'Pair more often').options.id
        assert.ok(at(moved, card) > at(file, card), 'the card is in its new lane')
      }
      assert.ok(!ghost[1].includes(ghost[0]) && ghost[1].length > 0 === drawn > 1, 'what is only shown is left out')
      await page.close()
    })
  }
})
