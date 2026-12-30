// The engine's export modes (slateboxjs exportModes: portable and design-tools files, an a11y title) are a file of their
// own: web/app/imports/ui/common/slatePicture.mjs waits for them before a file in a mode is drawn, and where they cannot
// be fetched it says so (EXPORT_MODES_MISSING, which the export dialog shows) and saves nothing in their place.
//   node --test scripts/export-modes-wait.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

// The engine these tests' exports ask for the modes: a stand-in whose file comes late, or does not come.
const engine = (globalThis.exportModesEngine = { order: [], fails: false })
registerHooks({ resolve(name, context, next) {
  if (name !== 'slateboxjs') return next(name, context)
  const code = `export async function loadExportModes() { const e = globalThis.exportModesEngine; await new Promise((ok) => setTimeout(ok, 20)); if (e.fails) throw new Error('Failed to fetch dynamically imported module'); e.order.push('modes') }`
  return { url: `data:text/javascript,${encodeURIComponent(code)}`, format: 'module', shortCircuit: true }
} })
const { EXPORT_MODES_MISSING, exportModesReady, slatePng, slateSvg } = await import('../web/app/imports/ui/common/slatePicture.mjs')

test('a file in a mode waits for the export modes before it is drawn', async () => {
  const order = []
  const load = async () => async () => { await new Promise((ok) => setTimeout(ok, 20)); order.push('modes') }
  for (const opts of [{ mode: 'portable' }, { mode: 'designTools' }, { a11y: { title: 'Plan' } }]) {
    order.length = 0
    await exportModesReady(opts, { load })
    order.push('drawn')
    assert.deepEqual(order, ['modes', 'drawn'], JSON.stringify(opts))
  }
})

test('a canvas file never waits, and never asks for them', async () => {
  let asked = 0
  const load = async () => { asked++; return async () => {} }
  for (const opts of [undefined, {}, { mode: 'canvas' }, { frame: { x: 0, y: 0, width: 10, height: 10 } }]) await exportModesReady(opts, { load })
  assert.equal(asked, 0)
})

test('modes that cannot be fetched are said in plain words; asked again, they are fetched again', async () => {
  let tries = 0
  const load = async () => async () => { tries++; if (tries === 1) throw new Error('Failed to fetch dynamically imported module') }
  await assert.rejects(exportModesReady({ mode: 'portable' }, { load }), (e) => e.reason === EXPORT_MODES_MISSING && e.message === EXPORT_MODES_MISSING)
  assert.match(EXPORT_MODES_MISSING, /nothing was saved/)
  assert.match(EXPORT_MODES_MISSING, /Try again/)
  await exportModesReady({ mode: 'portable' }, { load })
  assert.equal(tries, 2)
  // An engine without them (an older slateboxjs, where they are in the main file): nothing to wait for.
  await exportModesReady({ mode: 'portable' }, { load: async () => undefined })
})

test('SVG and PNG in a mode: the slate is drawn after the modes are here, and not at all where they cannot be fetched', async (t) => {
  const page = globalThis.document
  t.after(() => { if (page === undefined) delete globalThis.document; else globalThis.document = page })
  // The slate gives no picture: only when it is asked for one counts here.
  const slate = { svg: () => { engine.order.push('drawn'); return '' }, png: () => { engine.order.push('drawn'); return '' } }
  for (const [name, file] of [['SVG', slateSvg], ['PNG', slatePng]]) {
    // A PNG is drawn by the engine alone where there is no page.
    globalThis.document = { querySelectorAll: () => [], styleSheets: [] }
    engine.fails = false
    engine.order.length = 0
    await file(slate, { mode: 'portable' })
    assert.deepEqual(engine.order.slice(0, 2), ['modes', 'drawn'], name)
    engine.fails = true
    engine.order.length = 0
    await assert.rejects(file(slate, { mode: 'portable' }), (e) => e.reason === EXPORT_MODES_MISSING, name)
    assert.deepEqual(engine.order, [], `${name}: nothing is drawn`)
  }
})

test('a file in a mode is asked for only where it goes through slatePicture.mjs, and the canvas hands it on there', () => {
  const app = join(dirname(fileURLToPath(import.meta.url)), '../web/app')
  const code = (dir) => readdirSync(join(app, dir), { recursive: true }).filter((f) => /\.(mjs|jsx?|tsx?)$/.test(f) && !f.includes('node_modules')).map((f) => join(dir, f))
  const asks = [...code('imports'), ...code('client'), ...code('server')].filter((f) => /\bmode: *['"`](portable|designTools)\b/.test(readFileSync(join(app, f), 'utf8')))
  // A new place: send it through slateSvg or slatePng, which wait, and name it here. (designSvg.mjs draws the design file
  // itself, and the dialog asks it straight: it waits on its own, as the test after this one tries.)
  assert.deepEqual(asks, ['imports/ui/common/designSvg.mjs', 'imports/ui/components/infographics/InfographicExportCard.jsx'])
  const card = readFileSync(join(app, asks[1]), 'utf8')
  assert.doesNotMatch(card, /\.(svg|png)\(|exportSVG/, 'the card draws nothing itself: it asks the canvas (onExport)')
  const canvas = readFileSync(join(app, 'imports/ui/pages/Canvas.jsx'), 'utf8')
  assert.match(canvas, /type === 'svg'\) return slateSvg\(s, opts\)/)
  assert.match(canvas, /type === 'png'\) return slatePng\(s, opts, cb\)/)
})

test('the dialog\'s own way to an SVG for design tools waits for the modes too, and says it where they cannot be fetched', async () => {
  const { designSvg } = await import('../web/app/imports/ui/common/designSvg.mjs')
  const order = [], slate = { nodes: { allNodes: [] } }
  const engineModule = (fails) => ({ loadExportModes: async () => { await new Promise((ok) => setTimeout(ok, 20)); if (fails) throw new Error('Failed to fetch dynamically imported module'); order.push('modes') }, exportSVGReport: () => { order.push('drawn'); return null } })
  await assert.rejects(designSvg(slate, {}, { engineModule: engineModule(false), pictures: {} }), /nothing to export yet/)
  assert.deepEqual(order, ['modes', 'drawn'])
  order.length = 0
  await assert.rejects(designSvg(slate, {}, { engineModule: engineModule(true), pictures: {} }), (e) => e.reason === EXPORT_MODES_MISSING)
  assert.deepEqual(order, [], 'nothing is drawn')
})
