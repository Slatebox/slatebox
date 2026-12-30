// Which branch only says the title again (second-title.mjs). The names are those of real answers on TEST, 2026-12-30.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { secondTitles, withoutSecondTitle } from '../web/app/server/methods/ai/second-title.mjs'

const one = (id, description, ...parentCategoryIds) => ({ id, description, parentCategoryIds })
const hub = (name) => ({ categories: [one('c1', name, 'main')], notes: [one('n1', 'First', 'c1'), one('n2', 'Second', 'category_c1')] })
const out = (args, title) => secondTitles(args, title).map((each) => each.description)

test('the one branch everything hangs on, named like the whole, is a second title', () => {
  for (const [title, name] of [['Web Shop Diagram', 'Web Shop'], ['Home Network Diagram', 'Home Network'], ['Water Cycle in Four Parts', 'The Water Cycle'], ['Kaffeemaschine Diagramm', 'Kaffeemaschine'],
    ['Company Org Chart', 'Org Chart'], ['Esquema de una tienda', 'La tienda'], ['How Solar Panels Power a House', 'Solar Panels Power a House'], ['Order\nPack Ship Flow', 'Order, Pack, Ship Flow']]) assert.deepEqual(out(hub(name), title), [name], title)
  assert.deepEqual(withoutSecondTitle(hub('Web Shop'), 'Web Shop Diagram'), { categories: [], notes: [one('n1', 'First', 'main'), one('n2', 'Second', 'main')] })
})

test('a real part is never taken for one', () => {
  for (const [title, name] of [['Coffee Machine', 'Coffee'], ['Reducing Customer Churn', 'Customer Support'], ['Sales Team', 'Marketing'], ['Principal', 'Deputy Principal']]) assert.deepEqual(out(hub(name), title), [], name)
  // the first step of a flow, named like the flow: the next step hangs on it, or it stands beside the others
  const flow = { categories: [one('c1', 'Refund request', 'main'), one('c2', 'Check', 'c1'), one('c3', 'Pay', 'c2')], notes: [one('n1', 'By mail', 'c1')] }
  assert.deepEqual(out(flow, 'Refund Request Flow'), [])
  assert.deepEqual(out({ categories: [one('c1', 'Refund request', 'main'), one('c2', 'Check', 'main'), one('c3', 'Pay', 'main')] }, 'Refund Request Flow'), [])
  assert.deepEqual(out({ categories: [one('c1', 'Web Shop', 'main'), one('c2', 'Warehouse', 'main')], notes: [one('n1', 'Orders', 'c1')] }, 'Web Shop Diagram'), [])
})

test('the first step of a chain stays, also with map, chart or flow in its name', () => {
  const chain = (name) => ({ categories: [one('c1', name, 'main'), one('c2', 'Check', 'c1'), one('c3', 'Pay', 'c2'), one('c4', 'Close', 'c3')], notes: [one('n1', 'By mail', 'c1')] })
  for (const [title, name] of [['Value Stream Mapping', 'Map the value stream'], ['Customer Journey Mapping Process', 'Map the customer journey'], ['Weekly Cash Flow Review', 'Review cash flow'], ['Patient Charting Workflow', 'Chart the patient'],
    ['Data Flow Audit', 'Map data flow'], ['Refund Request Flow', 'Refund request flow starts'], ['Data Flow', 'Map data']]) assert.deepEqual(out(chain(name), title), [], name)
  assert.deepEqual(out(chain('Web Shop Diagram'), 'The Web Shop Flow'), ['Web Shop Diagram'], 'the whole, called a drawing')
})

test('what hung on a second title hangs on the title, whatever the agent gave that branch', () => {
  for (const parents of [[], ['none'], ['root'], undefined]) {
    const args = { categories: [{ id: 'c1', description: 'Web Shop', parentCategoryIds: parents }], notes: [one('n1', 'Cart', 'c1'), one('n2', 'Pay', 'c1')] }
    assert.deepEqual(withoutSecondTitle(args, 'Web Shop Diagram').notes.map((note) => note.parentCategoryIds), [['main'], ['main']], JSON.stringify(parents))
  }
})

test('beside other branches only the title word for word, or a long one with nothing on it', () => {
  const beside = (name) => ({ categories: [one('c1', name, 'main'), one('c2', '1 Order', 'main'), one('c3', '2 Pack', 'c2')] })
  assert.deepEqual([out(beside('Order Pack Ship'), 'Order Pack Ship Flow'), out(beside('Order'), 'Order')], [['Order Pack Ship'], ['Order']])
})

test('a drawing of the title alone keeps its note, and without a title of ours nothing is looked at', () => {
  assert.deepEqual(out({ notes: [one('n1', 'Pets', 'main')] }, 'Pets'), [])
  for (const title of [undefined, '', ' \n']) assert.deepEqual(out(hub('Web Shop'), title), [])
  for (const args of [null, {}, { notes: 'words' }, { notes: [null, { id: 'n1' }] }]) assert.deepEqual(secondTitles(args, 'Pets'), [])
})
