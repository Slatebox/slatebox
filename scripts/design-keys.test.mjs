// What a note is in a design (note keys page and design) belongs to the design studio: while it is off, no schema, list of
// keys or read names them and a plan that sets either is refused; what is stored stays. On, all of it is there.
// Run: node --import ./scripts/one-engine.mjs --test scripts/design-keys.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON, describeOperations, NODE_KEYS } from 'slateboxjs/operations'
import { slateComponentsFor } from '../web/app/server/actions/slate-schemas.mjs'
import { describedHere, designKeysRefusal, namesDesign, splitRunDesign, withoutDesignKeys } from '../web/app/server/common/design-fields.mjs'
import { stepFields } from '../web/app/server/common/merged-fields.mjs'
import { createSlateReader } from '../web/app/server/slate-read.mjs'

const note = (id, style) => ({ kind: 'add_nodes', ids: [id], count: 1, text: 'x', shape: 'rectangle', x: 0, y: 0, width: 480, height: 672, style })
const plan = (...operations) => ({ message: 'x', operations })
const PAGE = { unit: 'in', w: 5, h: 7, name: 'Front' }
const named = (value) => /"(?:page|design)":\{[^}]*(?:finished size|part in a design|null)/.test(JSON.stringify(value))

test('off: no schema and no list of keys names them; on, both do', () => {
  assert.ok('page' in NODE_KEYS && 'design' in NODE_KEYS, 'the engine has them')
  const off = slateComponentsFor({ design: false }), on = slateComponentsFor({ design: true })
  const keys = (components) => { const found = []; const walk = (value) => { if (!value || typeof value !== 'object') return; if (!Array.isArray(value) && value.fontFamily) found.push(Object.keys(value)); Object.values(value).forEach(walk) }; walk(components); return found }
  assert.ok(keys(off).length > 2)
  for (const list of keys(off)) assert.ok(!list.includes('page') && !list.includes('design'), list.join())
  assert.ok(keys(on).some((list) => list.includes('page') && list.includes('design')))
  const said = describeOperations()
  assert.ok(named(said))
  assert.ok(!named(describedHere(said, { design: false })))
  assert.equal(describedHere(said, { design: true }), said, 'the same object when nothing is left out')
  // a map that is not a note's keeps its page
  const other = { properties: { page: { type: 'integer' }, design: { type: 'string' } } }
  assert.equal(withoutDesignKeys(other), other)
})

test('off: a plan that sets either is refused, wherever it says it; on, it goes on', () => {
  for (const one of [note('a', { page: PAGE }), { kind: 'update_nodes', target: { ids: ['a'] }, changes: { design: { part: 'Headline' } } }, { kind: 'add_nodes', nodes: [{ text: 'x', style: { design: null } }] }, { kind: 'add_nodes', page: PAGE }]) {
    assert.ok(namesDesign(plan(one)))
    assert.equal(designKeysRefusal(plan(one), false).status, 501)
    assert.equal(designKeysRefusal(plan(one), true), null)
  }
  assert.equal(designKeysRefusal(plan(note('a', { opacity: 1 })), false), null)
})

test('off: a read of a note that is a page says nothing of it, and a field asked for by name is refused in words', async () => {
  const slate = { _id: 's', shareId: 's', revision: 0, ...applyPlanToJSON({ options: { name: 'x' }, nodes: [] }, plan(note('a', { page: PAGE, design: { part: 'Front page' } }))).slate }
  const reader = (design) => createSlateReader({ listComments: async () => [], findPresentation: async () => null, appOrigin: () => 'https://a.test', embedOrigin: () => 'https://a.test', design: () => design })
  const access = { role: 'EDIT', canEdit: true, isOwner: true }
  const [off] = (await reader(false)(slate, access)).nodes, [on] = (await reader(true)(slate, access)).nodes
  assert.ok(!('page' in off) && !('design' in off))
  assert.deepEqual([on.page, on.design], [PAGE, { part: 'Front page' }])
  assert.deepEqual({ ...on, page: undefined, design: undefined }, { ...off, page: undefined, design: undefined })
  await assert.rejects(async () => reader(false)(slate, access, { fields: 'page' }), (error) => /the design studio is off/.test(error.message) && !/, (?:page|design)[,.]/.test(error.message))
})

test('a saved run that says them is kept twice; one that does not is as it was', () => {
  const full = plan(note('a', { page: PAGE }), { kind: 'update_nodes', target: { ids: ['a'] }, changes: { design: { part: 'x' } } }, { kind: 'update_nodes', target: { ids: ['a'] }, changes: { text: 'y', page: null } })
  const kept = splitRunDesign(full)
  assert.equal(kept.fullPlan, full)
  const { style: _style, ...bare } = note('a')
  assert.deepEqual(kept.plan.operations, [bare, { kind: 'update_nodes', target: { ids: ['a'] }, changes: { text: 'y' } }])
  const plain = plan(note('a', { opacity: 1 }))
  assert.deepEqual(splitRunDesign(plain), { plan: plain })
})

test('an undo of a page takes it back one field at a time, a look whole', () => {
  const look = { name: 'Night', tokens: { ink: '#ffffff' } }
  assert.deepEqual(stepFields({ ...PAGE, look }, PAGE, { ...PAGE, name: 'Mine', look: structuredClone(look) }), { change: { look: null }, left: [] })
  assert.deepEqual(stepFields({ ...PAGE, look }, PAGE, { ...PAGE, look: { ...look, name: 'Other' } }), { change: null, left: ['look'] })
  assert.deepEqual(stepFields(PAGE, null, PAGE).change, { unit: null, w: null, h: null, name: null })
})
