// Ask Slatebox transcripts for share, present, rooms, Live and the huddle (conversational parity, unit 4): one per
// action. Each says the words, checks the card, presses its buttons and checks which registry actions ran (the same
// ones MCP, exec and the API call) and which steps only the person's screen took. Nothing outward runs before a click.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createConversation } from './share-present-harness.mjs'
import { createRegistry } from '../../web/app/server/actions/registry.mjs'
import huddleLinkActions from '../../web/app/server/actions/huddle-link.mjs'
import { createHuddleLinks } from '../../web/app/server/huddle/link.mjs'
import { API_TOKEN_SCOPES } from '../../web/app/server/api-token-core.mjs'

const LIVE = { sessionId: 'live1', controlKey: 'k'.repeat(64), revision: 1, step: -1, expiresAt: 9e12, steps: 3 }
const ROOM = { roomId: 'room1', status: 'open', seatCount: 0 }

test('1. "share with ana@example.com as editor": a share card; Send runs the email invite', async () => {
  const chat = createConversation({ answers: { 'invites.email': (input) => ({ status: 'sent', email: input.email, role: input.role }) } })
  const card = await chat.say('share with ana@example.com as editor')
  assert.deepEqual([card.kind, card.intent, card.fields], ['share', 'share.email', { email: 'ana@example.com', role: 'edit' }])
  assert.deepEqual(chat.actions(), [], 'no email before Send')
  const sent = await chat.press('send')
  assert.deepEqual(chat.calls, [{ actionId: 'invites.email', input: { shareId: 'share1', email: 'ana@example.com', role: 'edit' } }])
  assert.match(sent.words, /Invite sent to ana@example\.com/)
})

test('2. "make a view link": Create link runs slates.issueInvite, then Copy is offered', async () => {
  const chat = createConversation({ answers: { 'slates.issueInvite': (input) => ({ shareId: 'share1', inviteId: 'a'.repeat(32), role: input.role, url: 'https://app.example/canvas/KEY' }) } })
  const card = await chat.say('make a view link')
  assert.equal(card.fields.role, 'read')
  const ready = await chat.press('create')
  assert.deepEqual(chat.calls[0], { actionId: 'slates.issueInvite', input: { shareId: 'share1', role: 'read' } })
  assert.ok(ready.buttons.find((b) => b.id === 'copy'))
  await chat.press('copy')
  assert.deepEqual(chat.calls[1], { client: 'copy', args: { text: 'https://app.example/canvas/KEY' } })
  // the role picked on the card is the one sent
  const edit = createConversation({ answers: { 'slates.issueInvite': (input) => ({ inviteId: 'b'.repeat(32), role: input.role, url: 'https://app.example/canvas/E' }) } })
  await edit.say('make a view link')
  await edit.press('create', { role: 'edit' })
  assert.equal(edit.calls[0].input.role, 'edit')
})

test('3. "make it public": a confirm card; only Confirm makes it public (Share\'s own link setting, the person\'s click)', async () => {
  const chat = createConversation()
  await chat.say('make it public')
  const asking = await chat.press('confirm')
  assert.deepEqual(asking.buttons.map((b) => b.id), ['yes', 'no'])
  assert.deepEqual(chat.calls, [], 'nothing before Confirm')
  const done = await chat.press('yes')
  assert.deepEqual(chat.steps(), ['makePublic'])
  assert.match(done.words, /public/)
  // Cancel changes nothing
  const other = createConversation()
  await other.say('make it public')
  await other.press('confirm')
  await other.press('no')
  assert.deepEqual(other.calls, [])
})

test('4. "revoke the link": confirm, then slates.revokeInvite', async () => {
  const chat = createConversation({ answers: { 'slates.revokeInvite': { shareId: 'share1', inviteId: 'a'.repeat(32), revoked: true } } })
  await chat.say('revoke the link')
  await chat.press('confirm')
  assert.deepEqual(chat.actions(), [])
  const done = await chat.press('yes')
  assert.deepEqual(chat.calls, [{ actionId: 'slates.revokeInvite', input: { shareId: 'share1' } }])
  assert.match(done.words, /withdrawn/)
})

test('5. "make a presentation": presentations.create, and its steps as the preview with Keep and Present', async () => {
  const chat = createConversation({ answers: { 'presentations.create': { presentationId: 'p1', link: 'https://app.example/canvas/share1?present=1', steps: [{ caption: 'Why now' }, { caption: 'The plan' }] } } })
  const card = await chat.say('make a presentation about Q3 goals')
  assert.deepEqual(chat.calls, [{ actionId: 'presentations.create', input: { shareId: 'share1', brief: 'Q3 goals' } }])
  assert.deepEqual(card.data.steps, ['Why now', 'The plan'])
  assert.deepEqual(card.buttons.map((b) => b.id), ['keep', 'here', 'everyone'])
  await chat.press('here')
  assert.deepEqual(chat.steps(), ['presentHere'])
})

test('6. "present to everyone here" starts it live; "next slide" moves; "end the presentation" ends', async () => {
  let revision = 1
  const chat = createConversation({ answers: {
    'presentations.live.start': { ...LIVE },
    'presentations.live.move': (input) => ({ sessionId: 'live1', revision: ++revision, step: input.step, expiresAt: 9e12 }),
    'presentations.live.end': { ended: true },
  } })
  const live = await chat.say('present to everyone here')
  assert.deepEqual(chat.actions(), ['presentations.live.start'])
  assert.match(live.words, /whole slate/)
  const moved = await chat.say('next slide')
  assert.deepEqual(chat.calls[1], { actionId: 'presentations.live.move', input: { shareId: 'share1', sessionId: 'live1', controlKey: LIVE.controlKey, revision: 1, step: 0 } })
  assert.match(moved.words, /step 1 of 3/)
  await chat.press('next')
  assert.deepEqual([chat.calls[2].input.step, chat.calls[2].input.revision], [1, 2])
  const ended = await chat.say('end the presentation')
  assert.deepEqual(chat.actions(), ['presentations.live.start', 'presentations.live.move', 'presentations.live.move', 'presentations.live.end'])
  assert.equal(chat.calls[3].input.revision, 3)
  assert.match(ended.words, /ended/)
  assert.equal(chat.session.live, null)
  // with nothing live, "next slide" offers to start rather than moving anything
  const idle = await chat.say('next slide')
  assert.deepEqual(idle.buttons.map((b) => b.id), ['start'])
  assert.equal(chat.actions().length, 4)
})

test('7. "make a Gamma deck": the Present menu\'s place card (Approve happens on its own card)', async () => {
  const chat = createConversation()
  const card = await chat.say('make a Gamma deck')
  assert.deepEqual([card.kind, card.data.place, card.data.want], ['place', 'present.menu', 'gamma'])
  assert.deepEqual(chat.calls, [])
  assert.equal((await createConversation().say('make Google Slides')).data.want, 'slides')
})

test('8. "let people join by phone": rooms.open and the room card (QR, code, join card, lock, end with confirm)', async () => {
  const chat = createConversation({ answers: { 'rooms.open': { room: ROOM, code: 'K7Q-4MZ', link: 'https://app.example/j/K7Q4MZ#k=x' }, 'rooms.showJoinCard': { room: ROOM }, 'rooms.end': { room: { ...ROOM, status: 'ended' } } } })
  const card = await chat.say('let people join by phone')
  assert.deepEqual(chat.calls, [{ actionId: 'rooms.open', input: { shareId: 'share1' } }])
  assert.deepEqual([card.kind, card.data.code, card.data.link], ['room', 'K7Q-4MZ', 'https://app.example/j/K7Q4MZ#k=x'])
  assert.deepEqual(card.buttons.map((b) => b.id), ['joinCard', 'lock', 'end'])
  await chat.press('joinCard')
  // the code and link rooms.open answered: the server keeps only their hashes and refuses the card without them
  assert.deepEqual(chat.calls[1], { actionId: 'rooms.showJoinCard', input: { roomId: 'room1', code: 'K7Q-4MZ', link: 'https://app.example/j/K7Q4MZ#k=x' } })
  await chat.press('end')
  assert.equal(chat.actions().length, 2, 'End asks first')
  await chat.press('yes')
  assert.deepEqual(chat.calls[2], { actionId: 'rooms.end', input: { roomId: 'room1' } })
  // where Join by phone is off, the words go on to the drawing
  assert.deepEqual(await createConversation({ here: { rooms: false } }).say('let people join by phone'), { drawing: true })
})

test('9. "ask the room: are we ready?": rooms.ask (opened in the room), then Reveal', async () => {
  const chat = createConversation({ answers: {
    'rooms.open': { room: ROOM, code: 'K7Q-4MZ', link: 'https://app.example/j/K' },
    'rooms.ask': { askId: 'ask12345', stepIndex: 0, kind: 'poll', publicPart: {}, noteIds: {} },
    'rooms.openActivity': { room: ROOM },
    'rooms.reveal': { room: ROOM, results: { responders: 3, rows: [{ label: 'Yes', count: 2 }, { label: 'No', count: 1 }] }, noteIds: ['n1'], drawn: true },
  } })
  await chat.say('let people join by phone')
  const card = await chat.say('ask the room: are we ready?')
  assert.deepEqual(card.fields, { question: 'Are we ready?', kind: 'poll', options: ['Yes', 'No', 'Not sure'] })
  const asked = await chat.press('ask')
  assert.deepEqual(chat.calls.slice(1).map((c) => [c.actionId, c.input]), [
    ['rooms.ask', { shareId: 'share1', kind: 'poll', publicPart: { question: 'Are we ready?', options: ['Yes', 'No', 'Not sure'] } }],
    ['rooms.openActivity', { roomId: 'room1', askId: 'ask12345' }],
  ])
  assert.deepEqual(asked.buttons.map((b) => b.id), ['reveal'])
  const shown = await chat.press('reveal')
  assert.deepEqual(chat.calls.at(-1), { actionId: 'rooms.reveal', input: { roomId: 'room1' } })
  assert.match(shown.words, /3 answers\. Yes: 2, No: 1/)
})

test('10. "start Live": the Live card; nothing listens until the click opens Listen to a call (its Start runs live.open)', async () => {
  const chat = createConversation()
  const card = await chat.say('start Live')
  assert.deepEqual([card.kind, card.buttons.map((b) => b.id)], ['live', ['listen', 'zoom']])
  assert.deepEqual(chat.calls, [])
  await chat.press('listen')
  assert.deepEqual(chat.calls, [{ client: 'liveOpen', args: { shareId: 'share1', source: 'dock' } }])
  const zoom = createConversation()
  await zoom.say('invite Slatebox to my Zoom')
  await zoom.press('zoom')
  assert.deepEqual(zoom.steps(), ['liveZoom'])
  // no registry action runs from the card itself: live.open is the person's own, in Listen to a call
  assert.deepEqual([...chat.actions(), ...zoom.actions()], [])
})

test('11. "start a huddle": huddle.link and the huddle card; Join call is the person\'s click', async () => {
  const chat = createConversation({ answers: { 'huddle.link': { available: true, shareId: 'share1', url: 'https://app.example/canvas/share1?huddle=join', open: true, mode: 'voice', people: 2, joinsOnClick: true } } })
  const card = await chat.say('start a huddle')
  assert.deepEqual(chat.calls, [{ actionId: 'huddle.link', input: { shareId: 'share1' } }])
  assert.match(card.words, /2 people in it/)
  assert.deepEqual(chat.steps(), [], 'not joined yet')
  await chat.press('join')
  assert.deepEqual(chat.steps(), ['huddleJoin'])
})

test('12. MCP: get_huddle_link and live.startLink answer URLs for the person to open', async (t) => {
  const deps = {
    huddleLinks: createHuddleLinks({ openCall: async () => null, configured: () => null, appOrigin: () => 'https://app.example' }),
    authorizeTokenForSlate: async (token, shareId) => ({ slate: { _id: 's1', shareId }, authorized: true, access: {} }),
    appOrigin: () => 'https://app.example',
  }
  const registry = createRegistry({ actions: huddleLinkActions, scopes: ['slates:read'], deps, logFailure: () => {} })
  const tool = registry.list().find((a) => a.tool?.name === 'get_huddle_link')
  const huddle = (await registry.run({ kind: 'agent', userId: 'ana', tokenId: 't', tokenName: 'Claude', scopes: ['slates:read'] }, tool.id, { shareId: 'share1' })).body
  assert.equal(huddle.url, 'https://app.example/canvas/share1?huddle=join')
  // live.startLink is enterprise code (Slatebox Live): its own test runs it with the enterprise resolver
  // (scripts/live-start-link.test.mjs); here, its declaration
  let liveActions
  try {
    ;({ liveActions } = await import('../../enterprise/server/live/actions.mjs'))
  } catch {
    t.diagnostic('enterprise resolver not loaded: live.startLink is covered by scripts/live-start-link.test.mjs')
    return
  }
  const live = createRegistry({ actions: liveActions(() => ({ status: async () => ({ available: true, plan: 'pro', minutesLeft: 60 }) })), scopes: API_TOKEN_SCOPES, deps, logFailure: () => {} })
  const link = (await live.run({ kind: 'agent', userId: 'ana', tokenId: 't', tokenName: 'Claude', scopes: ['live:read'] }, 'live.startLink', { shareId: 'share1' })).body
  assert.deepEqual([link.url, link.entitled], ['https://app.example/canvas/share1?live=start', true])
})

// Added (U4 review, 2026-12-04): words that did not come from the person typing them (an agent's starter, a library
// entry's add message, the voice agent, a brief) open the same card, but nothing runs until the person presses it.
test('13. words from an agent or a slate never run anything as the card opens', async () => {
  const { openCard, runOpening, press, createCardSession } = await import('../../web/app/imports/api/common/chat-intents/share-present-cards.mjs')
  const { matchSharePresent } = await import('../../web/app/imports/api/common/chat-intents/share-present.mjs')
  const here = { rooms: true, live: true, places: true }
  for (const words of ['present to everyone here', 'let people join by phone', 'make a presentation', 'start a huddle', 'show the results']) {
    const calls = []
    const run = async (actionId, input) => { calls.push({ actionId, input }); return {} }
    const session = createCardSession()
    session.room = ROOM
    const card = await runOpening(openCard(matchSharePresent(words, here), { shareId: 'share1', session, typed: false }), { run, client: async () => {}, session })
    assert.deepEqual(calls, [], `"${words}": nothing runs as the card opens`)
    assert.equal(card.buttons[0].id, 'go', words)
    await press(card, 'go', { run, client: async () => {}, session })
    assert.equal(calls.length, 1, `"${words}": the person's press runs it once`)
  }
  // typed by the person, the same words run as the card opens (they asked outright)
  const chat = createConversation({ answers: { 'presentations.live.start': { ...LIVE } } })
  await chat.say('present to everyone here')
  assert.deepEqual(chat.actions(), ['presentations.live.start'])
})

test('14. "stop presenting" with nothing presented from here offers nothing to start', async () => {
  const chat = createConversation()
  const card = await chat.say('stop presenting')
  assert.equal(card.done, true)
  assert.deepEqual(card.buttons, [])
  assert.deepEqual(chat.actions(), [])
})

test('the drawing still gets a drawing about sharing', async () => {
  assert.deepEqual(await createConversation().say('draw a sharing diagram'), { drawing: true })
})
