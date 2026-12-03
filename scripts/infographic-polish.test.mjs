// PROD 2026-12-03 infographic end-to-end follow-ups: a count the person wrote in their brief is theirs, not an
// unsourced number to approve; a model's reply shows no Markdown marks; a placed look's Keep all clears the bottom edge.
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkFacts, fromBrief, needsApproval, numbersNamed } from '../web/app/server/infographics/facts.mjs'
import { execChat, plainReply } from '../web/app/server/methods/ai/exec-chat.mjs'
import { BOTTOM_ROOM, groupBox, suggestionView, withBottomRoom } from '../web/app/imports/api/common/suggestion-view.mjs'

const SOURCES = [{ id: 's1', kind: 'url', ref: 'https://example.org/water', title: 'Water cycle primer', text: 'Water evaporates, condenses into clouds and falls as rain.' }]

test('numbers the brief names: digits and the words zero to twenty', () => {
  assert.deepEqual(numbersNamed('the water cycle in five steps, top 3'), [3, 5])
  assert.deepEqual(numbersNamed('no numbers here'), [])
})

test('"five steps" and "top 3" from the brief are the person\'s own numbers: sourced, never asked about', () => {
  const brief = 'Make an infographic on the water cycle in five steps, and the top 3 places it rains most'
  const raw = { facts: [
    { id: 'f1', text: 'The water cycle has five steps', display: '5', value: 5, source: 'none' },
    { id: 'f2', text: 'The top 3 rainiest places', display: 'Top 3', value: 3 },
    { id: 'f3', text: 'Five steps', display: '5', value: 5, source: 's1', quote: 'not in the source' },
  ] }
  const sheet = checkFacts(raw, SOURCES, { brief })
  for (const id of ['f1', 'f2', 'f3']) {
    const fact = sheet.facts.find((f) => f.id === id)
    assert.equal(fact.status, 'sourced', id)
    assert.deepEqual(fact.source, { kind: 'person', title: 'Your request' }, id)
  }
  assert.deepEqual(needsApproval(sheet.facts), [])
})

test('a real statistic no source gives is still unsourced, brief or not', () => {
  const brief = 'Make an infographic on remote work in five steps'
  const raw = { facts: [
    { id: 'f1', text: '37% of workers are remote', display: '37%', value: 37, source: 'none' },
    { id: 'f2', text: '5 million remote workers', display: '5 million', value: 5000000, source: 'none' },
  ] }
  const sheet = checkFacts(raw, SOURCES, { brief })
  assert.equal(sheet.facts.find((f) => f.id === 'f1').status, 'unsourced')
  assert.deepEqual(needsApproval(sheet.facts), ['f1', 'f2'].filter((id) => sheet.facts.find((f) => f.id === id).status === 'unsourced'))
  assert.equal(fromBrief({ display: '37%', value: 37 }, brief), false)
  // without a brief, nothing changes
  assert.equal(checkFacts({ facts: [{ id: 'f1', text: 'Five steps', display: '5', value: 5 }] }, SOURCES).facts[0].status, 'unsourced')
})

test('a reply shows no Markdown marks: emphasis and code marks out, words and bullets kept', () => {
  assert.equal(plainReply('**Two numbers** have no source: *37%* and `5 million`. Use them?'), 'Two numbers have no source: 37% and 5 million. Use them?')
  assert.equal(plainReply('## Plan\n* first\n* second'), 'Plan\n- first\n- second')
  assert.equal(plainReply('2 * 3 = 6 and snake_case_name stay'), '2 * 3 = 6 and snake_case_name stay')
})

test('the conversation\'s reply from the model carries no literal **', async () => {
  const out = await execChat({ model: async () => ({ text: '**Two numbers** have no source. Use them?' }), manifest: { methods: [], types: {}, rules: '', errorDeclaration: '' }, tool: {}, shareId: 'board', board: { nodes: [] }, message: 'what is on this slate?', history: [], run: async () => { throw new Error('not run') } })
  assert.equal(out.reply, 'Two numbers have no source. Use them?')
  assert.doesNotMatch(out.reply, /\*\*/)
})

test('a placed look keeps room under its Keep all / Discard all, clear of the window\'s bottom edge', () => {
  const VIEW = { x: 0, y: 0, width: 1255, height: 935, zoom: 1 }
  // Keep all ends 10 slate units above the window's bottom (G1/PROD: 977-999 of 1000 px)
  const group = { frame: { x: 100, y: 100, w: 600, h: 760 }, tag: { x: 100, y: 76, w: 120, h: 20 }, all: { x: 520, y: 897, w: 180, h: 28 } }
  const next = suggestionView(group, VIEW)
  assert.ok(next, 'the view moves so the controls are not at the edge')
  const box = groupBox(group)
  const bottom = next.y + next.height
  assert.ok(bottom >= box.y + box.height + BOTTOM_ROOM - 1e-6, `room under Keep all: ${bottom - (box.y + box.height)}`)
  assert.equal(withBottomRoom(null), null)
  assert.ok(BOTTOM_ROOM >= 48)
})
