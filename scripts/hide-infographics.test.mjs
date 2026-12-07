// Infographics hidden everywhere with ONE switch (owner 2026-12-07: hidden until the native-slate version lands, then
// back with one switch): Meteor.settings.public.infographics.visible = false. Hidden wins over SLATEBOX_INFOGRAPHICS,
// settings.infographics.on, settings.library.infographics and startGoals.infographic. Nothing is deleted or unpublished:
// an infographic's library page and the API say they are coming back; agents hear the same words; visible again, all
// is as it was.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  INFOGRAPHICS_HIDDEN, INFOGRAPHICS_OFF, infographicsHere, infographicsHiddenHere, infographicsOn, infographicsVisible,
  libraryInfographicsHere, libraryInfographicsOn,
} from '../web/app/imports/api/common/infographics/flag.mjs'
import { infographicStartChipOn } from '../web/app/imports/api/common/start-goals.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { REMOTE_WORK } from './infographic-compile-fixtures.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const hiddenSettings = { public: { infographics: { visible: false } } }
const withMeteor = (settings, fn) => {
  const before = globalThis.Meteor
  globalThis.Meteor = { settings }
  const done = () => { if (before === undefined) delete globalThis.Meteor; else globalThis.Meteor = before }
  try {
    const out = fn()
    if (out && typeof out.then === 'function') return out.finally(done)
    done()
    return out
  } catch (error) { done(); throw error }
}

test('the one switch: visible unless public.infographics.visible is false; hidden wins over every other switch', () => {
  assert.equal(infographicsVisible({}), true)
  assert.equal(infographicsVisible(undefined), true)
  assert.equal(infographicsVisible({ public: { infographics: { visible: true } } }), true)
  assert.equal(infographicsVisible({ public: { infographics: { visible: 'false' } } }), true, 'only a real false hides')
  assert.equal(infographicsVisible(hiddenSettings), false)
  // generation: on by the environment or settings, unless hidden
  assert.equal(infographicsOn({ SLATEBOX_INFOGRAPHICS: '1' }, {}), true)
  assert.equal(infographicsOn({ SLATEBOX_INFOGRAPHICS: '1' }, hiddenSettings), false)
  assert.equal(infographicsOn({}, { ...hiddenSettings, infographics: { on: true } }), false)
  // the library side: on by default, off when hidden
  assert.equal(libraryInfographicsOn({}, {}), true)
  assert.equal(libraryInfographicsOn({}, hiddenSettings), false)
  assert.equal(libraryInfographicsOn({}, { ...hiddenSettings, library: { infographics: true } }), false)
  // as this process sees it (no published flag yet: a plain script reads settings)
  withMeteor(hiddenSettings, () => {
    assert.equal(infographicsHiddenHere(), true)
    assert.equal(infographicsHere(), false)
    assert.equal(libraryInfographicsHere(), false)
  })
  withMeteor({ public: {} }, () => assert.equal(infographicsHiddenHere(), false))
  assert.match(INFOGRAPHICS_HIDDEN, /coming back soon/)
  assert.notEqual(INFOGRAPHICS_HIDDEN, INFOGRAPHICS_OFF)
})

test('the published flags carry the switch to the page (the server publishes on/off from the same settings)', () => {
  // server/infographics/meteor.js keeps public.infographics (visible included) and adds on; library/meteor.js publishes libraryInfographics.on
  assert.match(app('server/infographics/meteor.js'), /Meteor\.settings\.public\.infographics = \{ \.\.\.\(Meteor\.settings\.public\.infographics \|\| \{\}\), on: infographicsOn\(process\.env, Meteor\.settings\) \}/)
  assert.match(app('server/library/meteor.js'), /Meteor\.settings\.public\.libraryInfographics = \{ on: libraryInfographicsOn\(process\.env, Meteor\.settings\) \}/)
  // hidden: the built-ins are left alone at start (never unpublished), so visible again needs nothing
  assert.match(app('server/library/meteor.js'), /export function seedLibraryInfographics\(\) \{\n[^\n]*\n[^\n]*\n\s+if \(infographicsHiddenHere\(\)\) return/)
  // /infographics goes to the library, whose Infographics tab says they are coming back
  assert.match(app('imports/ui/SBRoutes.jsx'), /if \(infographicsHiddenHere\(\)\) return <Navigate to="\/library" replace \/>/)
  assert.match(app('imports/ui/pages/Library.jsx'), /filters\.kind === 'infographic' && infographicsHiddenHere\(\) \? INFOGRAPHICS_HIDDEN/)
})

test('hidden: the start chip is off even where startGoals.infographic is true', () => {
  assert.equal(infographicStartChipOn({ env: 'prod', startGoals: { infographic: true } }), true)
  assert.equal(infographicStartChipOn({ env: 'prod', startGoals: { infographic: true }, infographics: { visible: false } }), false)
  assert.equal(infographicStartChipOn({ env: 'test', infographics: { visible: false, on: true } }), false)
})

test('hidden: infographics.* refuse in words that say they are coming back, and are not listed', async () => {
  const ana = { kind: 'person', userId: 'anaUserIdAAAAAAAA', scopes: [...API_TOKEN_SCOPES] }
  await withMeteor(hiddenSettings, async () => {
    const registry = createAppRegistry()
    assert.equal(registry.available().some((a) => a.id.startsWith('infographics.')), false)
    assert.equal(registry.turnedOn('infographics.create'), false)
    await assert.rejects(registry.run(ana, 'infographics.themes', {}), (error) => error.status === 501 && error.code === 'not_available' && error.message === INFOGRAPHICS_HIDDEN)
  })
  // off but not hidden (a server that never turned them on): the plain words, as before
  await withMeteor({ public: {} }, async () => {
    await assert.rejects(createAppRegistry({ infographics: false }).run(ana, 'infographics.themes', {}), (error) => error.message === INFOGRAPHICS_OFF)
  })
})

test('hidden: the library keeps every infographic but lists none, and its page says they are coming back', async (t) => {
  const flag = { on: true, hidden: false }
  const world = makeExecWorld({ library: { infographics: () => flag.on, infographicsHidden: () => flag.hidden } })
  t.after(() => world.close())
  await world.libraryReady
  world.slates.push({ _id: 'slate-ig', shareId: 'remote', userId: 'owner', lastSaved: 1000,
    options: { name: 'State of Remote Work', description: '', infographic: { v: 1, content: structuredClone(REMOTE_WORK), look: { theme: 'editorial', layout: 'stack', frame: 'portrait' }, sections: { model: { groupId: 'ig-model' } } } },
    nodes: [{ options: { id: 'ig-model--stat-0', text: '62%', xPos: 0, yPos: 0, width: 200, height: 120 }, relationships: { associations: [] } }] })
  const person = (userId) => principalFromUser(world.users.docs.find((user) => user._id === userId), API_TOKEN_SCOPES)
  const run = (principal, id, input) => world.registry.run(principal, id, input, { confirmed: true }).then((result) => result.body)
  const sent = await run(person('owner'), 'library.submit', { kind: 'infographic', shareId: 'remote', summary: 'Most knowledge workers are hybrid now', category: 'make' })
  const { itemId } = sent
  if (sent.status !== 'published' || sent.listing?.state === 'in_review') {
    await run(person('admin'), 'library.review.open', { itemId })
    await run(person('admin'), 'library.review.approve', { itemId })
  }
  await run(person('admin'), 'library.review.feature', { itemId, action: 'index' })
  const visitor = { kind: 'visitor', userId: null, scopes: [] }
  assert.equal((await run(visitor, 'library.list', { kind: 'infographic' })).total, 1)
  const call = await world.serve(t)
  assert.equal((await call('/api/v1/library?kind=infographic')).body.items.length, 1)

  // hidden (the one switch turns both flags: library off and hidden)
  flag.on = false
  flag.hidden = true
  assert.deepEqual(await run(visitor, 'library.list', { kind: 'infographic' }), { items: [], total: 0 })
  assert.ok(!(await run(visitor, 'library.list', {})).items.some((item) => item.id === itemId))
  const listed = await call('/api/v1/library?kind=infographic')
  assert.deepEqual([listed.status, listed.body.items], [200, []])
  assert.ok(!(await call('/api/v1/library')).body.items.some((item) => item.kind === 'infographic'))
  // its page: a friendly note, not "no such item"
  await assert.rejects(run(visitor, 'library.get', { itemId }), { status: 404, code: 'infographics_hidden', message: INFOGRAPHICS_HIDDEN })
  await assert.rejects(run(person('other'), 'library.fork', { itemId }), { status: 404, code: 'infographics_hidden' })
  // nothing was deleted or unpublished
  const kept = world.library.items ? await world.library.items.findOne({ _id: itemId }) : null
  if (kept) assert.equal(kept.status, 'published')

  // visible again: everything as it was
  flag.on = true
  flag.hidden = false
  assert.equal((await run(visitor, 'library.list', { kind: 'infographic' })).total, 1)
  assert.equal((await run(visitor, 'library.get', { itemId })).item.id, itemId)
})
