// The same on the real canvas, in Chromium: a real slate and a real board that shows a note once it is answered, read as
// 3D reads it, worked out in 3D, and copied for the stage of a talk (solid-hidden.test.mjs has the rest).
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

test('a reader has the note in 3D from the moment the board shows it, who may edit has it all along, and a file and a talk wait for the answer', { timeout: 90000, skip: !chromium && 'playwright is not installed' }, async (t) => {
  const server = express()
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><script type="importmap">${JSON.stringify({ imports })}</script><div id="slate" style="width:900px;height:600px"></div>`))
  server.use('/app', express.static(app))
  server.use('/engine', express.static(engine))
  const listener = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listener.once('listening', resolve))
  t.after(() => { listener.close(); listener.closeAllConnections() })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  for (const readOnly of [true, false]) {
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${listener.address().port}/`)
    const seen = await page.evaluate(async (reader) => {
      const [{ Slate }, { attachWorkshop }, , { liveSlate }, { hideInFiles, hiddenSettled, unseenUntilDrawn, boardDrawn }, { waitingOn }, { stageCopy }, solid] = await Promise.all([import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/behaviour'),
        import('/app/imports/ui/components/solid/liveSlate.mjs'), import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/api/common/waiting-notes.mjs'), import('/app/imports/ui/components/presentations/stageCopy.mjs'), import('slateboxjs/solid')])
      const note = (id, text, y, lines = []) => ({ options: { id, text, xPos: 0, yPos: y, width: 200, height: 80, backgroundColor: '#dbeafe' }, relationships: { associations: lines } })
      const model = (at) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId: at }], quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
        behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
      const slate = new Slate(document.getElementById('slate'), {}), { resolveSolids } = await solid.loadSolids()
      unseenUntilDrawn([{ id: 'main', notes: ['answer'] }], slate)
      await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 'Your turn', 0, [{ id: 'l', parentId: 'intro', childId: 'answer' }]), note('answer', 'Forty-two', 200)] }))
      const [view, file] = [liveSlate(slate), liveSlate(slate, { forFile: true })]
      const told = [], heard = { view: 0, file: 0 }
      view.watch(() => { heard.view += 1 })
      file.watch(() => { heard.file += 1 })
      const settled = async (ms = 300) => { await new Promise((resolve) => { setTimeout(resolve, ms) }) }
      const say = (when) => {
        const has = (live) => { const { nodes } = live.get(); return [resolveSolids(live.get()).solids.some(({ name }) => name === 'Forty-two'), JSON.stringify(nodes).includes('answer')] }
        told.push([when, has(view), has(file), stageCopy(slate).includes('Forty-two'), { ...heard }])
      }
      say('before its board is drawn')
      const live = attachWorkshop(slate, model('tray'), { origin: { x: 400, y: 0 }, readOnly: reader })
      let ids = waitingOn(model('tray'))
      hideInFiles(slate, 'main', () => ids)
      await boardDrawn('main', slate, live)
      await settled()
      say('not answered')
      live.update(model('yes'))
      ids = waitingOn(model('yes'))
      hiddenSettled(slate)
      await settled()
      say('answered')
      return told
    }, readOnly)
    await page.close()
    // [in the view: a solid, named at all], [in a file: the same], on the stage of a talk
    const [out, there] = [[false, false], [true, true]]
    assert.deepEqual(seen.map(([when, view, file, stage]) => [when, view, file, stage]), [['before its board is drawn', out, out, false], ['not answered', readOnly ? out : there, out, false], ['answered', there, there, true]], readOnly ? 'a reader' : 'who may edit')
    assert.deepEqual(seen.at(-1)[4], { view: 1, file: 1 }, 'each is told once, the moment it changes')
  }
})
