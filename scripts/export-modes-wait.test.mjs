// The engine's export modes (slateboxjs exportModes: portable and design-tools files, an a11y title) are a file of their
// own: web/app/imports/ui/common/slatePicture.mjs waits for them before a file in a mode is drawn, and where they cannot
// be fetched it says so (EXPORT_MODES_MISSING, which the export dialog shows) and saves nothing in their place.
//   node --test scripts/export-modes-wait.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { EXPORT_MODES_MISSING, exportModesReady } from '../web/app/imports/ui/common/slatePicture.mjs'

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
