// Smart components in 3D, on the real canvas in Chromium: a real slate with two real boards on it, opened in 3D as the
// page opens it (solidSession.mjs). A board is no note, so 3D had only the notes, and the boards were gone without a word.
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

test('a first and a second board stand in 3D where the canvas draws them, in view, and follow it when they move, change and go', { timeout: 90000, skip: !chromium && 'playwright is not installed' }, async (t) => {
  const server = express()
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><script type="importmap">${JSON.stringify({ imports })}</script><body style="margin:0"><div id="slate" style="width:1200px;height:800px;position:absolute"></div><div id="solid" style="width:1200px;height:800px;position:absolute"></div>`))
  server.use('/app', express.static(app))
  server.use('/engine', express.static(engine))
  const listener = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listener.once('listening', resolve))
  t.after(() => { listener.close(); listener.closeAllConnections() })
  const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } }), broke = []
  page.on('pageerror', (error) => broke.push(error.message))
  await page.goto(`http://127.0.0.1:${listener.address().port}/`)
  const seen = await page.evaluate(async () => {
    const [{ Slate }, { attachWorkshop }, { openSession }, { boardStands, boardsSettled }, { solidEngine }, { mountSolidView }] = await Promise.all([import('slateboxjs'), import('slateboxjs/workshops/model'), import('/app/imports/ui/components/solid/solidSession.mjs'),
      import('/app/imports/ui/common/boardPlaces.mjs'), import('slateboxjs/solid'), import('slateboxjs/solid/view')])
    const note = (id, y) => ({ options: { id, text: id, xPos: 0, yPos: y, width: 200, height: 80, backgroundColor: '#dbeafe' }, relationships: { associations: [] } })
    const model = (title, lanes) => ({ version: 1, title, lanes: lanes.map((id) => ({ id, label: id })), cards: [{ id: 'c1', label: 'Pair more often', laneId: lanes[0] }] })
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('one', 0), note('two', 200)] }))
    const boards = { main: attachWorkshop(slate, model('Retro', ['start', 'stop', 'continue']), { origin: { x: 400, y: 0 } }), b2: attachWorkshop(slate, model('Votes', ['yes', 'no']), { origin: { x: 400, y: 900 }, scope: 'b2' }) }
    await Promise.all(Object.values(boards).map((board) => board.whenDrawn()))
    boardStands(slate, 'main', () => boards.main)
    const away = boardStands(slate, 'b2', () => boards.b2)
    const core = solidEngine({}), asked = [], worker = { builds: 0, build: (request) => { worker.builds += 1; asked.push(structuredClone(request.slate)); return core.build(request) } }
    const session = openSession({ host: document.getElementById('solid'), slate, mount: mountSolidView, engine: worker, run: async () => {}, editable: true, phone: false })
    const { view } = session, rests = async () => { await new Promise((resolve) => { setTimeout(resolve, 150) }); for (let i = 0; i < 200 && (document.querySelector('.sbv')?.dataset.state !== 'still' || view.work.busy); i += 1) await new Promise((resolve) => { setTimeout(resolve, 50) }) }
    const plates = () => view.content.entries.filter(({ flat }) => flat?.reason === 'board').map((entry) => { const { min, max } = view.content.boxOf(entry), [x, y] = entry.at; return [entry.flat.noteId, Math.round(x + min[0]), Math.round(-y + min[1]), Math.round(max[0] - min[0]), Math.round(max[1] - min[1])] })
    const drawn = () => Object.entries(boards).map(([id, { frame }]) => [id, ...[frame.x, frame.y, frame.width, frame.height].map(Math.round)])
    await rests()
    view.view('top')
    await rests()
    const out = { first: [plates(), drawn()], frame: view.frame2d(), names: Object.entries(asked[0]).filter(([key]) => /creative|boards/.test(key)).map(([, record]) => JSON.stringify(record).includes('Pair more often')) }
    window.after = async () => {
      boards.main.update(model('Retro', ['start', 'stop', 'continue', 'thanks']))
      await boards.main.whenDrawn()
      boardsSettled(slate)
      await rests()
      const wider = [plates(), drawn()]
      away()
      await rests()
      return { wider, gone: plates().map(([id]) => id) }
    }
    // Where each board's plate is on the screen, for the picture.
    const at = (x, y) => { const f = view.frame2d(); return [((x - f.x) / f.width) * 1200, ((y - f.y) / f.height) * 800] }
    out.middles = plates().map(([, x, y, w, h]) => [...at(x + w / 2, y + h / 2), ...at(x + w * 0.1, y + h * 0.12)])
    return out
  })
  const [plates, drawn] = seen.first
  assert.deepEqual(plates.map(([id]) => id), ['main', 'b2'])
  assert.deepEqual(plates, drawn, 'each where the canvas has it, its title row included')
  for (const [id, x, y, w, h] of drawn) assert.ok(x >= seen.frame.x && y >= seen.frame.y && x + w <= seen.frame.x + seen.frame.width && y + h <= seen.frame.y + seen.frame.height, `${id} is in view`)
  assert.deepEqual(seen.names, [false, false], 'what is on a board stays in 2D: only its name and its box go to 3D')
  // On the picture: words in the middle of each, on a plate that is not the slate's paper.
  const png = (await page.screenshot()).toString('base64')
  const found = await page.evaluate(async ([data, middles]) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const pen = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 }).getContext('2d')
    pen.drawImage(image, 0, 0)
    const all = (x, y, w, h) => pen.getImageData(x, y, w, h).data
    return middles.map(([x, y, px, py]) => { const near = all(x - 60, y - 20, 120, 40); let dark = 0; for (let i = 0; i < near.length; i += 4) if (near[i] < 130) dark += 1; return { dark, plate: [...all(px, py, 1, 1)].slice(0, 3) } })
  }, [png, seen.middles])
  for (const { dark, plate } of found) { assert.ok(dark > 10, `words on it: ${JSON.stringify(found)}`); assert.ok(plate[2] > plate[0] && plate[0] < 252, `a plate of its own: ${JSON.stringify(found)}`) }
  const { wider, gone } = await page.evaluate(() => window.after())
  assert.deepEqual(wider[0], wider[1], 'a lane more, and it is as wide as the canvas has it')
  assert.ok(wider[0][0][3] > plates[0][3])
  assert.deepEqual(gone, ['main'])
  assert.deepEqual(broke, [])
})
