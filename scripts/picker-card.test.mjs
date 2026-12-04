// Ask Slatebox's picker card (conversational parity unit 2) and the flow under it (chat-intents/import-flow.mjs):
// the list (thumbnail and title), More with the action's continuation, a pick running the entry's action,
// the keep/discard suggestion it lands as (or a new slate's link), needs_connect handed to the Connect card,
// and empty and error states in plain words. Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/picker-card.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { chatImportSources } from '../enterprise/client/places/chat-import-sources.mjs'
import { importOutcome, loadPicks, morePicks, pickWords, readPickAnswer, readRefusal, runInput, runPick } from '../web/app/imports/api/common/chat-intents/import-flow.mjs'

const { default: PickerCard } = await import('../web/app/imports/ui/components/chat-cards/PickerCard.jsx')
const { chatCard, CHAT_CARDS } = await import('../web/app/imports/ui/components/chat-cards/import-cards.jsx')
const sources = Object.fromEntries(chatImportSources().map((s) => [s.name, s]))
const canva = sources.Canva
const miro = sources.Miro
const zoom = sources.Zoom
const render = (props) => renderToStaticMarkup(React.createElement(PickerCard, { source: canva, call: async () => ({}), shareId: 'shareA', ...props }))

test('the registry draws each card by name, one line each', () => {
  assert.equal(chatCard('picker'), PickerCard)
  assert.deepEqual(Object.keys(CHAT_CARDS), ['picker', 'file', 'google'])
  assert.equal(chatCard('nope'), null)
  assert.equal(chatCard('toString'), null, 'only its own names')
})

test('the list: each item\'s thumbnail (https only) and title, a search box, and More when the action has another page', () => {
  const state = readPickAnswer(canva.shape, { connected: true, status: 'active', designs: [{ id: 'D1', title: 'Launch deck', thumbnail: 'https://x.canva.com/t.png' }, { id: 'D2', title: '', thumbnail: 'http://insecure/t.png' }, { title: 'no id' }], continuation: 'c1' })
  assert.deepEqual(state.items, [{ id: 'D1', title: 'Launch deck', thumbnail: 'https://x.canva.com/t.png' }, { id: 'D2', title: 'Untitled design' }])
  assert.equal(state.more, 'c1')
  const html = render({ initial: state })
  assert.match(html, /<h3[^>]*>Your Canva designs<\/h3>/)
  assert.match(html, /data-picker-item="D1"/)
  assert.match(html, /src="https:\/\/x\.canva\.com\/t\.png"/)
  assert.doesNotMatch(html, /insecure/)
  assert.match(html, /data-picker-search=""/)
  assert.match(html, />More</)
  assert.match(html, /comes in as notes on this slate, to keep or discard/)
  assert.doesNotMatch(html, /\bAI\b/)
  // Miro's and Zoom's answers read through their own shapes: names, topics, dates
  assert.deepEqual(readPickAnswer(miro.shape, { boards: [{ id: 'b1', name: 'Retro', url: 'https://miro.com/app/board/b1/' }] }).items, [{ id: 'b1', title: 'Retro' }])
  const meetings = readPickAnswer(zoom.shape, { meetings: [{ uuid: 'u1', topic: 'Standup', startTime: '2026-12-01T15:00:00Z' }, { uuid: null, topic: 'gone' }] })
  assert.deepEqual([meetings.items, meetings.more], [[{ id: 'u1', title: 'Standup', when: '2026-12-01T15:00:00Z' }], null])
  assert.match(renderToStaticMarkup(React.createElement(PickerCard, { source: zoom, call: async () => ({}), initial: meetings })), /The Slatebox agent builds this slate from the meeting you pick/)
})

test('More calls the pick action with the continuation, joins the next page (each item once), and stops on the last page', async () => {
  const calls = []
  const call = async (method, input) => {
    calls.push([method, input])
    return input.continuation ? { connected: true, status: 'active', designs: [{ id: 'D2', title: 'Two' }, { id: 'D3', title: 'Three' }], continuation: null } : { connected: true, status: 'active', designs: [{ id: 'D1', title: 'One' }, { id: 'D2', title: 'Two' }], continuation: 'c1' }
  }
  const first = await loadPicks(canva, call, { query: '  launch  ' })
  const joined = morePicks(first, await loadPicks(canva, call, { query: 'launch', more: first.more }))
  assert.deepEqual(calls, [['canva.designs', { query: 'launch' }], ['canva.designs', { query: 'launch', continuation: 'c1' }]])
  assert.deepEqual(joined.items.map((i) => i.id), ['D1', 'D2', 'D3'])
  assert.equal(joined.more, null)
  assert.doesNotMatch(render({ initial: joined }), /data-picker-more/)
  // Miro has no pages: More never sends a continuation it does not take
  assert.deepEqual(await loadPicks(miro, async (m, i) => { calls.push([m, i]); return { boards: [] } }, { more: 'x' }).then(() => calls.at(-1)), ['miro.boards', {}])
})

test('a pick runs the entry\'s action with the item, on this slate, as suggestions; the outcome keeps Keep and Discard in the chat', async () => {
  const calls = []
  const call = async (method, input) => { calls.push([method, input]); return { ok: true, outcome: 'suggested', suggestions: [{ actionId: 'act-9' }], notes: 3, lines: 1, message: 'Canva: 3 notes and 1 line, suggested on the slate to keep or discard.' } }
  const outcome = await runPick(canva, { id: 'D1', title: 'Launch deck' }, call, { shareId: 'shareA' })
  assert.deepEqual(calls, [['canva.importDesign', { design: 'D1', shareId: 'shareA', suggest: true }]])
  assert.deepEqual(outcome, { kind: 'suggestion', actionId: 'act-9', reply: 'Canva: 3 notes and 1 line, suggested on the slate to keep or discard.' })
  assert.deepEqual(runInput(miro, { id: 'b1' }, { shareId: 'shareA' }), { board: 'b1', shareId: 'shareA', suggest: true })
  assert.deepEqual(runInput(zoom, { id: 'u1' }, { shareId: 'shareA' }), { uuid: 'u1', shareId: 'shareA' }, 'a Zoom meeting builds the slate (one undo per update): no suggest')
  assert.deepEqual(runInput(canva, { id: 'D1' }), { design: 'D1' }, 'no slate: a new private slate')
  // a new slate: its link
  assert.deepEqual(importOutcome({ ok: true, shareId: 'newOne', url: 'https://app.slatebox.com/canvas/newOne', message: 'Launch deck is a new slate.' }, { shareId: 'shareA' }), { kind: 'slate', shareId: 'newOne', url: 'https://app.slatebox.com/canvas/newOne', reply: 'Launch deck is a new slate.' })
  // saved here where suggestions are not available: said, nothing to keep
  assert.equal(importOutcome({ ok: true, shareId: 'shareA', message: 'Canva: 3 notes.' }, { shareId: 'shareA' }).kind, 'added')
  // a Zoom meeting with no slate open: said, nothing called
  const none = []
  assert.equal((await runPick(zoom, { id: 'u1' }, async (...a) => none.push(a), {})).kind, 'error')
  assert.deepEqual(none, [])
})

test('needs_connect (an answer, or a refusal on pick) hands the card to the Connect card; not set up says so', async () => {
  const ConnectCard = (props) => React.createElement('div', { 'data-connect-card': props.cardId, 'data-state': props.state, 'data-again': String(props.again) }, props.message || '')
  for (const answer of [{ connected: false, status: 'not_connected', designs: [] }, { connected: false, status: 'needs_sign_in', designs: [] }]) {
    const state = readPickAnswer(canva.shape, answer)
    assert.equal(state.kind, 'connect')
    const html = render({ initial: state, ConnectCard })
    assert.match(html, /data-connect-card="canva" data-state="connect"/)
    assert.match(html, new RegExp(`data-again="${answer.status === 'needs_sign_in'}"`))
    assert.doesNotMatch(html, /data-picker-list/)
  }
  assert.deepEqual(readRefusal({ error: 'needs_connect', reason: 'Connect Canva first.' }), { kind: 'connect', message: 'Connect Canva first.', again: false, code: 'needs_connect' })
  assert.equal(readRefusal({ error: 'not-connected' }).kind, 'connect', 'Live\'s own word')
  assert.equal(readRefusal({ error: 'not_configured', reason: 'Miro is not set up on this server yet.' }).kind, 'unset')
  assert.equal(readRefusal({ error: 'import-off' }).kind, 'unset')
  assert.equal(readRefusal({ error: 'canva_license', reason: 'Canva refuses premium elements.' }).message, 'Canva refuses premium elements.')
  // refused when picking (the connection lapsed in between): the card turns into the Connect card's state
  const lapsed = await runPick(canva, { id: 'D1', title: 'x' }, async () => { throw { error: 'needs_sign_in', reason: 'Connect Canva again.' } }, { shareId: 'shareA' })
  assert.deepEqual([lapsed.kind, lapsed.again], ['connect', true])
  // no Connect card registered yet: the card's own plain way there (Integrations, or the tool's own sign-in)
  assert.match(render({ initial: readPickAnswer(canva.shape, { connected: false, status: 'not_connected', designs: [] }) }), /Connect Canva<\/a>/)
  const unset = render({ initial: readPickAnswer(canva.shape, { connected: false, status: 'not_configured', designs: [], message: 'Canva is not set up on this server yet.' }) })
  assert.match(unset, /data-picker-unset="">Canva is not set up on this server yet\./)
  assert.doesNotMatch(unset, /<a /, 'nothing to click through to')
})

test('empty and error states read in plain words', () => {
  assert.match(render({ initial: readPickAnswer(canva.shape, { connected: true, status: 'active', designs: [] }) }), /data-picker-empty="">No Canva designs yet\./)
  assert.equal(pickWords(miro, { kind: 'ready' }, { query: 'retro' }).empty, 'No Miro boards match "retro".')
  assert.match(render({ initial: { kind: 'loading', items: [], more: null, message: null, again: false } }), /Looking for your Canva designs…/)
  const failed = render({ initial: { kind: 'error', items: [], more: null, message: 'Canva asked Slatebox to slow down. Try again in a minute.', again: false } })
  assert.match(failed, /role="alert">Canva asked Slatebox to slow down/)
  assert.match(failed, />Try again</)
  assert.equal(readPickAnswer(canva.shape, null).message, 'That did not work. Try again.')
})
