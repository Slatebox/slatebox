// Ask Slatebox: the facts on an infographic slate by words (conversational parity for the Facts and sources panel's Edit and
// Re-lay out from facts). "change the 6 to 7 and cite NIST SP 800-61r3" runs infographics.facts.update and shows the
// before → after with whether the source is confirmed; "update the source for the 2025 fact" asks for the source;
// "re-lay out from facts" runs infographics.relayout (a suggestion). Drawing asks never match; a fact edit is read only on
// a slate whose notes carry facts. Pure: the registry is a fake that records what was called.
// Run: node --test scripts/chat-intents-infographic-facts.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { matchFacilitationIntent } from '../web/app/imports/api/common/chat-intents/facilitation-match.mjs'
import { FACILITATION_ROWS } from '../web/app/imports/api/common/chat-intents/facilitation.mjs'
import { INTENT_ROWS } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { routeChatIntent } from '../web/app/imports/api/common/chat-intents/route.mjs'
import { pressCard, startIntent } from '../web/app/imports/api/common/chat-intents/facilitation-run.mjs'
import { findFact, factWords, sourceFrom } from '../web/app/imports/api/common/chat-intents/infographic-facts.mjs'
import { ROWS } from './conversational-parity.table.mjs'

const HERE = { factsHere: true }

const FACT_PHRASES = [
  'change the 6 to 7 and cite NIST SP 800-61r3',
  'Change 6 to 7.',
  'please update the 62% to 64%',
  'set the number 4 to 5',
  'replace 2025 with 2024',
  'the 6 should be 7, source https://www.nist.gov/cyberframework',
  'update the source for the 2025 fact',
  'change the source of the 6 to https://www.nist.gov/cyberframework',
  'confirm the source for the 4',
  'cite NIST SP 800-61r3 for the 2025 fact',
  'Slatebox, could you fix the citation for the phases fact',
]
const RELAYOUT_PHRASES = [
  're-lay out from facts', 'Re-lay out from the facts.', 'relayout the infographic', 're-layout this infographic from its facts',
  'lay out the infographic again', 'lay the infographic out again from its facts', 'tidy the infographic layout', 'tidy up the infographic',
  'clean up the infographic\'s layout', 'redo the infographic layout', 're-lay out the page from the facts',
]
// drawing asks and look-alikes: never a fact edit or a re-layout, on a slate with facts or without
const DRAWING = [
  'draw a timeline of facts', 'Draw a timeline of the facts about 2025', 'make an infographic about NIST SP 800-61r3', 'make an infographic',
  'draw an infographic of our 2025 numbers', 'add a fact about 2025', 'add a note with the source', 'change the title to Roadmap',
  'change the timeline note to say Q3', 'update the timeline', 'lay out the notes in a grid', 'tidy the layout', 'relayout the slate',
  're-lay out the slate', 'add a source for the diagram', 'add a source note to the slate', 'show the facts', 'what are the facts',
  'change the color to blue', 'draw 6 boxes to 7 circles', 'make 6 notes about risks', 'list sources', 'cite this slate',
]

test('a fact edit said in words is the infographic.fact intent (infographics.facts.update, update_slate_fact)', () => {
  for (const phrase of FACT_PHRASES) {
    const found = matchFacilitationIntent(phrase, HERE)
    assert.ok(found, `"${phrase}" matches`)
    assert.equal(found.intent, 'infographic.fact', `"${phrase}" -> infographic.fact (got ${found.intent})`)
    assert.equal(found.actionId, 'infographics.facts.update')
    assert.equal(found.card, 'fact-change')
    assert.equal(found.mcpTool, 'update_slate_fact')
  }
})

test('re-lay out said in words is the infographic.relayout intent (infographics.relayout, relayout_infographic), on any slate', () => {
  for (const phrase of RELAYOUT_PHRASES) {
    for (const ctx of [HERE, { factsHere: false }, undefined]) {
      const found = matchFacilitationIntent(phrase, ctx)
      assert.ok(found, `"${phrase}" matches`)
      assert.equal(found.intent, 'infographic.relayout', `"${phrase}" -> infographic.relayout (got ${found.intent})`)
      assert.equal(found.actionId, 'infographics.relayout')
      assert.equal(found.mcpTool, 'relayout_infographic')
    }
  }
})

test('drawing asks never become a fact edit or a re-layout ("draw a timeline of facts" still draws)', () => {
  for (const phrase of DRAWING) {
    for (const ctx of [HERE, { factsHere: false }, undefined]) {
      const found = matchFacilitationIntent(phrase, ctx)
      assert.ok(!found || !found.intent.startsWith('infographic.'), `"${phrase}" is not a fact command (got ${found?.intent})`)
    }
    assert.equal(routeChatIntent(phrase, { factsHere: true })?.match?.intent?.startsWith('infographic.') ?? false, false, `"${phrase}" routes on`)
  }
  assert.equal(matchFacilitationIntent('change the 6 to 7\nand draw a flow', HERE), null, 'several lines are never a command')
})

test('a fact edit is read only on a slate whose notes carry facts; elsewhere "change the 6 to 7" stays a drawing edit', () => {
  for (const phrase of FACT_PHRASES) {
    assert.equal(matchFacilitationIntent(phrase, { factsHere: false }), null, `"${phrase}" on a plain slate`)
    assert.equal(routeChatIntent(phrase, {}), null, `"${phrase}" in a board's chat (no facts)`)
    assert.equal(routeChatIntent(phrase, { factsHere: true })?.match?.intent, 'infographic.fact', `"${phrase}" routed on a slate with facts`)
  }
  // the slate's own Ask Slatebox says whether its notes carry facts
  const src = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  assert.match(src, /const factsHere=.*slateCarriesFacts\(window\.slate\?\.v2 \?\? window\.slate\) \|\| \(!revising && slateCarriesFacts\(board\)\)/) // Restated (chat that flows, 2026-12-26): while a preview waits, the words are about the preview
  assert.ok(src.includes('matchFacilitationIntent(message,{factsHere})'))
})

test('params: the old number, the new one and the source, as said', () => {
  assert.deepEqual(factWords('change the 6 to 7 and cite NIST SP 800-61r3'), { from: '6', to: '7', source: 'NIST SP 800-61r3' })
  assert.deepEqual(factWords('update the 62% to 64%'), { from: '62%', to: '64%', source: null })
  assert.deepEqual(factWords('replace $4.2M with $4.5M per the IBM report'), { from: '$4.2M', to: '$4.5M', source: 'the IBM report' })
  assert.deepEqual(factWords('update the source for the 2025 fact'), { from: '2025', to: null, source: null })
  assert.deepEqual(factWords('cite NIST SP 800-61r3 for the 2025 fact'), { from: '2025', to: null, source: 'NIST SP 800-61r3' })
  assert.deepEqual(factWords('change the source of the 6 to https://www.nist.gov/cyberframework'), { from: '6', to: null, source: 'https://www.nist.gov/cyberframework' })
  assert.deepEqual(sourceFrom('NIST SP 800-61r3'), { kind: 'doc', title: 'NIST SP 800-61r3' })
  assert.deepEqual(sourceFrom('https://www.nist.gov/cyberframework'), { kind: 'url', ref: 'https://www.nist.gov/cyberframework' })
  assert.deepEqual(sourceFrom('the IBM report (https://www.ibm.com/reports/data-breach)'), { kind: 'url', ref: 'https://www.ibm.com/reports/data-breach', title: 'IBM report' })
  const facts = [{ id: 'a', display: '6', text: 'Functions' }, { id: 'b', display: '207 days', text: 'Days to find a breach' }, { id: 'c', display: '2025', text: 'Year Rev. 3' }, { id: 'd', display: '6', text: 'Steps' }]
  assert.deepEqual(findFact(facts, '207'), { fact: facts[1] }, 'by its digits')
  assert.deepEqual(findFact(facts, '6'), { many: [facts[0], facts[3]] })
  assert.deepEqual(findFact(facts, 'year rev'), { fact: facts[2] }, 'by its words')
  assert.deepEqual(findFact(facts, '61'), {}, 'never a number inside another')
})

// a fake registry over one slate's facts
function fakeSlate({ facts, revision = 3, outcome = 'saved' } = {}) {
  const calls = []
  const state = { revision, facts: structuredClone(facts) }
  const call = async (id, input) => {
    calls.push([id, input])
    if (id === 'infographics.facts.get') return { ok: true, shareId: input.shareId, revision: state.revision, facts: structuredClone(state.facts) }
    if (id === 'infographics.facts.update') {
      if (input.expectedRevision !== state.revision) throw Object.assign(new Error('changed'), { error: 'slate_changed', reason: 'The slate changed since you read it.' })
      const fact = state.facts.find((f) => f.id === input.factId)
      const changed = input.display !== undefined && input.display !== fact.display
      if (input.display !== undefined) fact.display = input.display
      if (input.source) { fact.status = 'sourced'; fact.source = input.source } else if (changed) { fact.status = 'changed'; delete fact.source }
      state.revision++
      return { ok: true, shareId: input.shareId, revision: state.revision, outcome, fact: structuredClone(fact), message: `Changed ${fact.id} on 1 notes.` }
    }
    if (id === 'infographics.relayout') return { ok: true, shareId: input.shareId, outcome: 'suggested', message: 'Suggested the page laid out again from its facts (12 notes), to keep or discard.' }
    throw new Error(`unexpected ${id}`)
  }
  return { calls, state, ctx: { shareId: 'nist', typed: true, call, slate: { nodes: [] } } }
}
const NIST = [
  { id: 'f-phases', display: '4', text: 'Phases in the NIST SP 800-61 Rev. 2 incident response life cycle', status: 'sourced', source: { kind: 'url', ref: 'https://csrc.nist.gov/pubs/sp/800/61/r2/final', title: 'NIST SP 800-61 Rev. 2' }, noteIds: ['n1'] },
  { id: 'f-functions', display: '6', text: 'Functions in the NIST Cybersecurity Framework 2.0', status: 'sourced', source: { kind: 'url', ref: 'https://www.nist.gov/cyberframework', title: 'NIST Cybersecurity Framework 2.0' }, noteIds: ['n2'] },
  { id: 'f-rev3', display: '2025', text: 'Year NIST published SP 800-61 Rev. 3', status: 'sourced', source: { kind: 'url', ref: 'https://csrc.nist.gov/pubs/sp/800/61/r3/final', title: 'NIST SP 800-61 Rev. 3' }, noteIds: ['n3', 'n4'] },
]
const said = (phrase) => matchFacilitationIntent(phrase, HERE)
const writes = (calls) => calls.filter(([id]) => id === 'infographics.facts.update')

test('"change the 6 to 7 and cite NIST SP 800-61r3": one infographics.facts.update, a card with before → after and the source confirmed', async () => {
  const { calls, ctx } = fakeSlate({ facts: NIST })
  const out = await startIntent(said('change the 6 to 7 and cite NIST SP 800-61r3'), ctx)
  assert.deepEqual(writes(calls), [['infographics.facts.update', { shareId: 'nist', factId: 'f-functions', expectedRevision: 3, display: '7', source: { kind: 'doc', title: 'NIST SP 800-61r3' } }]])
  assert.equal(out.reply, 'Changed 6 to 7. Source confirmed: NIST SP 800-61r3.')
  assert.equal(out.card.kind, 'fact-change')
  assert.equal(out.card.state, 'done')
  assert.deepEqual([out.card.before.display, out.card.after.display], ['6', '7'])
  assert.deepEqual(out.card.before.source, { title: 'NIST Cybersecurity Framework 2.0', href: 'https://www.nist.gov/cyberframework' })
  assert.deepEqual(out.card.after.source, { title: 'NIST SP 800-61r3' })
  assert.equal(out.card.after.status, 'sourced')
})

test('a new number with no source is flagged; Confirm source on the card gives it one (source only, the number stays)', async () => {
  const { calls, ctx } = fakeSlate({ facts: NIST })
  const out = await startIntent(said('change the 6 to 7'), ctx)
  assert.equal(out.card.after.status, 'changed')
  assert.equal(out.reply, 'Changed 6 to 7. Its source is not confirmed yet: add it on the card.')
  const empty = await pressCard(out.card, { button: 'confirm', values: { sourceUrl: '', sourceTitle: '' } }, ctx)
  assert.equal(empty.reply, 'Give the source first: its address or its title.')
  const bad = await pressCard(out.card, { button: 'confirm', values: { sourceUrl: 'nist.gov', sourceTitle: '' } }, ctx)
  assert.equal(bad.reply, 'A source address starts with http:// or https://.')
  assert.equal(writes(calls).length, 1, 'neither refusal wrote')
  const done = await pressCard(out.card, { button: 'confirm', values: { sourceUrl: 'https://csrc.nist.gov/pubs/sp/800/61/r3/final', sourceTitle: 'NIST SP 800-61r3', display: '9' } }, ctx)
  assert.deepEqual(writes(calls)[1][1], { shareId: 'nist', factId: 'f-functions', expectedRevision: 4, source: { kind: 'url', ref: 'https://csrc.nist.gov/pubs/sp/800/61/r3/final', title: 'NIST SP 800-61r3' } })
  assert.equal(done.card.after.status, 'sourced')
  assert.equal(done.card.after.display, '7')
  assert.match(done.reply, /^Changed the source of 7\. Source confirmed: NIST SP 800-61r3\.$/)
})

test('"update the source for the 2025 fact": asks for the source first (nothing written), then Confirm source saves it', async () => {
  const { calls, ctx } = fakeSlate({ facts: NIST })
  const out = await startIntent(said('update the source for the 2025 fact'), ctx)
  assert.equal(writes(calls).length, 0)
  assert.equal(out.card.state, 'ask')
  assert.equal(out.card.factId, 'f-rev3')
  assert.equal(out.card.draft.sourceUrl, 'https://csrc.nist.gov/pubs/sp/800/61/r3/final')
  assert.equal(out.reply, 'Where does 2025 come from? Give its source, then confirm it.')
  const done = await pressCard(out.card, { button: 'confirm', values: { sourceUrl: 'https://doi.org/10.6028/NIST.SP.800-61r3', sourceTitle: 'NIST SP 800-61r3' } }, ctx)
  assert.deepEqual(writes(calls)[0][1], { shareId: 'nist', factId: 'f-rev3', expectedRevision: 3, source: { kind: 'url', ref: 'https://doi.org/10.6028/NIST.SP.800-61r3', title: 'NIST SP 800-61r3' } })
  assert.equal(done.card.after.status, 'sourced')
  const cancel = await pressCard(out.card, { button: 'cancel' }, ctx)
  assert.deepEqual([cancel.reply, cancel.closed], ['Nothing changed.', true])
})

test('a number no fact shows (or more than one shows) asks which fact; Save on the pick changes the one picked', async () => {
  const { calls, ctx } = fakeSlate({ facts: NIST })
  const out = await startIntent(said('change the 8 to 9'), ctx)
  assert.equal(writes(calls).length, 0)
  assert.equal(out.reply, 'No fact on this slate shows "8". Pick the one to change.')
  assert.equal(out.card.state, 'pick')
  assert.deepEqual(out.card.facts.map((f) => f.id), ['f-phases', 'f-functions', 'f-rev3'])
  assert.equal(out.card.draft.display, '9')
  const done = await pressCard(out.card, { button: 'save', values: { factId: 'f-phases', display: '5', sourceUrl: '', sourceTitle: '' } }, ctx)
  assert.deepEqual(writes(calls)[0][1], { shareId: 'nist', factId: 'f-phases', expectedRevision: 3, display: '5' })
  assert.equal(done.card.after.status, 'changed')
  const two = fakeSlate({ facts: [...NIST, { ...NIST[1], id: 'f-other', text: 'Other' }] })
  const many = await startIntent(said('change the 6 to 7'), two.ctx)
  assert.equal(many.reply, 'More than one fact shows "6". Pick the one to change.')
  assert.deepEqual(many.card.facts.map((f) => f.id), ['f-functions', 'f-other'])
})

test('a slate that moved on is read again once; a slate with no facts says so; a refusal is said in its words', async () => {
  const moved = fakeSlate({ facts: NIST })
  const realCall = moved.ctx.call
  let first = true
  moved.ctx.call = async (id, input) => {
    if (id === 'infographics.facts.update' && first) { first = false; moved.state.revision = 8; return realCall(id, input) }
    return realCall(id, input)
  }
  const out = await startIntent(said('change the 4 to 5'), moved.ctx)
  assert.equal(out.card.after.display, '5')
  assert.deepEqual(writes(moved.calls).map(([, input]) => input.expectedRevision), [3, 8])
  const none = fakeSlate({ facts: [] })
  const empty = await startIntent(said('change the 6 to 7'), none.ctx)
  assert.equal(empty.reply, 'This slate has no cited facts to change. Facts come with a slate made as an infographic.')
  assert.equal(empty.card, null)
  const hidden = { shareId: 'x', typed: true, call: async () => { throw Object.assign(new Error('x'), { error: 'not_implemented', reason: 'Infographics are coming back soon. Until then, ask for a slate or a presentation.' }) } }
  const refused = await startIntent(said('change the 6 to 7'), hidden)
  assert.deepEqual([refused.reply, refused.failed], ['Infographics are coming back soon. Until then, ask for a slate or a presentation.', true])
})

test('words the person did not type wait on a Confirm card; Confirm runs the change as said', async () => {
  const { calls, ctx } = fakeSlate({ facts: NIST })
  const held = await startIntent(said('change the 6 to 7 and cite NIST SP 800-61r3'), { ...ctx, typed: false })
  assert.equal(calls.length, 0)
  assert.equal(held.card.kind, 'confirm')
  assert.equal(held.card.title, 'Change a fact on this slate?')
  const ran = await pressCard(held.card, { button: 'confirm' }, ctx)
  assert.equal(writes(calls).length, 1)
  assert.equal(ran.card.after.display, '7')
  // asking for a source writes nothing, so it needs no Confirm
  const asked = await startIntent(said('update the source for the 2025 fact'), { ...ctx, typed: false })
  assert.equal(asked.card.state, 'ask')
  const relayout = await startIntent(said('re-lay out from facts'), { ...ctx, typed: false })
  assert.equal(relayout.card.kind, 'confirm')
})

test('"re-lay out from facts": infographics.relayout, a card that says it is a suggestion to keep or discard', async () => {
  const { calls, ctx } = fakeSlate({ facts: NIST })
  const out = await startIntent(said('tidy the infographic layout'), ctx)
  assert.deepEqual(calls, [['infographics.relayout', { shareId: 'nist' }]])
  assert.equal(out.card.kind, 'infographic-relayout')
  assert.equal(out.card.outcome, 'suggested')
  assert.match(out.reply, /suggestion\. Keep or discard it on the slate: nothing changes until you keep it\.$/)
  assert.doesNotMatch(out.reply, /\bAI\b/)
  const notOne = { shareId: 'p', typed: true, call: async () => { throw Object.assign(new Error('x'), { error: 'no_infographic', reason: 'This slate was not made as an infographic, so it has no facts to lay out again from.' }) } }
  const refused = await startIntent(said('re-lay out from facts'), notOne)
  assert.equal(refused.reply, 'This slate was not made as an infographic, so it has no facts to lay out again from.')
})

test('parity: both rows are in Ask Slatebox, the menus table names them with their MCP tools, and the chat has their cards', () => {
  for (const [intent, actionId, mcpTool, card] of [['infographic.fact', 'infographics.facts.update', 'update_slate_fact', 'fact-change'], ['infographic.relayout', 'infographics.relayout', 'relayout_infographic', 'infographic-relayout']]) {
    const row = INTENT_ROWS.find((r) => r.intent === intent)
    assert.ok(row && FACILITATION_ROWS.includes(row), `${intent} is an Ask Slatebox row the facilitation router reads`)
    assert.deepEqual([row.actionId, row.mcpTool, row.card], [actionId, mcpTool, card])
    const menu = ROWS.find((r) => r.actionId === actionId)
    assert.ok(menu, `${actionId} has a row in the menus table`)
    assert.deepEqual([menu.askIntent, menu.mcpTool, menu.card], [intent, mcpTool, card])
    assert.equal(menu.pending, undefined)
  }
  const cards = readFileSync(new URL('../web/app/imports/ui/components/chat-cards/FacilitationCards.jsx', import.meta.url), 'utf8')
  assert.match(cards, /'fact-change': FactChangeCard/)
  assert.match(cards, /'infographic-relayout': InfographicRelayoutCard/)
  assert.match(cards, /data-fact-before=\{before\.display\} data-fact-after=\{after\.display\}/)
})
