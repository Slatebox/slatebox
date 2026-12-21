// The agent is told to ask for a figure it was not given, or leave it out, and a plan promises only what a board holds (TEST
// walk 2026-12-21: three cards said 47%, 32% and 21%, and a retro was promised voting). Its drawings are in US spelling.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { sayDrafted } from '../web/app/server/exec/conversation.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'

const op = (text, id) => ({ kind: 'add_nodes', count: 1, ids: [id], text, shape: 'roundedrectangle', x: 0, y: 0, width: 200, height: 80 })
const write = (operations, shareId = 's') => ({ method: 'slates.applyOperations', input: { shareId, plan: { message: 'x', operations } }, body: { operations } })
const texts = (said) => said.input.plan.operations.map((o) => o.text)

test('a drawing is in US spelling in the preview and in what Keep saves; the person\'s own words are kept', () => {
  const [said] = sayDrafted([write([op('Help centre: 47% of visits', 'a'), op('Garden Centre', 'b')])], 's', ['a plan for Garden Centre'])
  assert.deepEqual(texts(said), ['Help center: 47% of visits', 'Garden Centre'], 'and nothing is added to a figure')
  assert.equal(said.body.operations[0].text, 'Help center: 47% of visits')
  const [other] = sayDrafted([write([op('Help centre', 'a')], 'other')], 's', [])
  assert.deepEqual(texts(other), ['Help centre'], 'another slate is left alone')
})

test('an edit that finds a note by its words still finds it', () => {
  const run = (slate, operations) => applyPlanToJSON(structuredClone(slate), { message: 'x', operations }, { requireMatches: false }).slate
  const board = run({ options: {}, nodes: [] }, [op('Help centre', 'a'), op('Desk', 'b')])
  const words = board.nodes.map((n) => n.options.text)
  const update = { kind: 'update_nodes', target: { text: 'Help centre', match: 'exact' }, changes: { text: 'Help centre hours' } }
  const [onBoard] = sayDrafted([write([update])], 's', words)
  assert.ok(run(board, onBoard.input.plan.operations).nodes.some((n) => n.options.text === 'Help centre hours'))
  // a note this same plan adds and then connects by its words
  const link = { kind: 'connect_nodes', from: { text: 'Call centre', match: 'contains' }, to: { ids: ['b'] } }
  const [added] = sayDrafted([write([op('Desk', 'b'), op('Call centre team', 'c'), link])], 's', [])
  const after = run({ options: {}, nodes: [] }, added.input.plan.operations)
  assert.ok(after.nodes.some((n) => n.options.text === 'Call center team'))
  assert.equal(after.nodes.flatMap((n) => n.relationships?.associations ?? []).length > 0, true)
})

test('the instructions ask for figures instead of making them up, and a plan promises only what a board holds', () => {
  const never = /never make up a figure/i
  assert.match(promptText('exec.chat.system', { rules: '', shareId: 'demo', hasDeclarations: false, declarations: '', infographics: false }), never)
  assert.match(promptText('workshop.lane.system', { editFormats: 'x' }), never)
  assert.match(promptText('workshop.draft.component'), never)
  for (const body of [promptText('tool.propose_plan', { icons: 'a', maxBoards: 3, kinds: 'component' }), promptText('tool.talk_plan', { icons: 'a', maxBoards: 3, kinds: 'component', infographics: false })]) {
    assert.match(body, /Promise only what a board holds .* Never say it comes with voting.*asked for a vote or a timer, say they can start one on the slate/)
  }
})
