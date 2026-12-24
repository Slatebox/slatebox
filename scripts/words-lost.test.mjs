// A page of a design recolored by chat: words that would be hard to read on the new color are named on the preview, before
// Keep. Words that were as hard to read before, and words on a panel of their own, are not.
// Run: node --import ./scripts/one-engine.mjs --test scripts/words-lost.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { wordsLost } from '../web/app/server/exec/words-lost.mjs'
import { wordsLostLine } from '../web/app/imports/api/common/design/words-lost.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const add = (id, x, y, width, height, style = {}, text = '') => ({ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text, x, y, width, height, style })
const words = (color, more = {}) => ({ backgroundColor: 'transparent', foregroundColor: color, fontSize: 40, design: { page: 'front' }, ...more })
const design = () => applyPlanToJSON({ options: { id: 's' }, nodes: [] }, { message: 'A design', operations: [
  add('front', 0, 0, 1080, 1080, { page: { unit: 'px', w: 1080, h: 1080, name: 'Front' }, backgroundColor: '#1c2458' }),
  add('panel', 100, 700, 800, 200, { backgroundColor: '#1c2458', design: { page: 'front' } }),
  add('meet', 100, 100, 800, 100, words('#ffffff'), 'Meet Noor'),
  add('feet', 100, 250, 800, 100, words('#fff4da'), 'Two left feet'),
  add('faint', 100, 400, 800, 100, words('#1c2458'), 'Never readable'),
  add('safe', 150, 750, 700, 100, words('#ffffff'), 'On its own panel'),
] }).slate.nodes
const recolor = (color, ids = ['front']) => [{ kind: 'update_nodes', target: { ids }, changes: { backgroundColor: color } }]
const writes = (operations, shareId = 'demo') => [{ n: 1, method: 'slates.applyOperations', input: { shareId }, body: { operations } }]

function studio(t, on) {
  const was = process.env.SLATEBOX_DESIGN
  process.env.SLATEBOX_DESIGN = on ? '1' : '0'
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was })
}

test('the words a new page color hides are named; those it does not touch, or that were as hard to read, are not', (t) => {
  studio(t, true)
  const board = { nodes: design() }, lost = (operations, shareId) => wordsLost(board, writes(operations, shareId), 'demo')
  assert.deepEqual(lost(recolor('#ffd9e6')), { rule: 'words_lost', count: 2, words: ['"Meet Noor"', '"Two left feet"'] })
  assert.equal(lost(recolor('#0b3d2e')), null, 'a dark page keeps light words')
  assert.equal(lost(recolor('#ffd9e6', ['panel']))?.words[0], '"On its own panel"', 'a panel behind words counts as a page does')
  assert.equal(lost([...recolor('#ffd9e6'), { kind: 'update_nodes', target: { ids: ['meet', 'feet'] }, changes: { foregroundColor: '#1c2458' } }]), null, 'recolored with the page')
  assert.equal(lost(recolor('#ffd9e6'), 'other'), null, 'another slate')
  assert.equal(wordsLost({ nodes: design().filter((node) => node.options.id !== 'front') }, writes(recolor('#ffd9e6', ['panel'])), 'demo'), null, 'no page, no design')
  assert.equal(lost([{ kind: 'nonsense' }]), null, 'what cannot be read stops nothing')
  studio(t, false)
  assert.equal(lost(recolor('#ffd9e6')), null)
})

test('the line says which, and what to ask for', () => {
  assert.equal(wordsLostLine({ count: 1, words: ['"Meet Noor"'] }), '"Meet Noor" would be hard to read on the color behind it. Ask for another color for it, or for the background.')
  assert.equal(wordsLostLine({ count: 2, words: ['"A"', '"B"'] }), '"A" and "B" would be hard to read on the color behind them. Ask for another color for them, or for the background.')
  assert.match(wordsLostLine({ count: 5, words: ['"A"', '"B"', '"C"'] }), /^"A", "B", "C" and 2 more would be/)
  assert.equal(wordsLostLine(), '')
})

test('the chat\'s own preview carries it, and Keep still saves just what was shown', async (t) => {
  studio(t, true)
  const world = makeExecWorld()
  t.after(() => world.close())
  world.slate('demo').nodes = design()
  const tool = (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(world.exec.manifest).exec)
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool })
  const principal = sessionPrincipal('owner', 'conn-1')
  const code = `await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: ${world.slate('demo').revision ?? 0}, plan: { message: "A pink page", operations: ${JSON.stringify(recolor('#ffd9e6'))} } });`
  const model = async () => ({ toolCall: { name: 'exec', arguments: { intent: 'Recolor the page', code } } })
  const preview = await conversation.preview({ principal, shareId: 'demo', board: structuredClone(world.slate('demo')), message: 'Please make the background of this page a soft pink color', id: 'A'.repeat(17), useAI: true, model })
  assert.deepEqual(preview.warnings, [{ rule: 'words_lost', count: 2, words: ['"Meet Noor"', '"Two left feet"'] }])
  await conversation.keep({ principal, writes: preview.writes, execId: preview.execId })
  const saved = (id) => world.slate('demo').nodes.find((node) => node.options.id === id).options
  assert.deepEqual([saved('front').backgroundColor, saved('meet').foregroundColor], ['#ffd9e6', '#ffffff'])
})
