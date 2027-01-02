// Ask Slatebox's share/present words (web/app/imports/api/common/chat-intents/share-present.mjs): every phrasing the
// owner's list names reaches its row, a drawing about sharing still goes to the drawing, the rows that need Join by
// phone or Live stay quiet where those are off, and every row names a registry action and an agent path (an MCP
// tool, or for a person-only step the reason and the link handoff tool).
import assert from 'node:assert/strict'
import test from 'node:test'
import { matchSharePresent, plainWords, roleOf, roomQuestionOf, SHARE_PRESENT_ROWS } from '../web/app/imports/api/common/chat-intents/share-present.mjs'
import { runOpening, CARD_ACTIONS, openCard } from '../web/app/imports/api/common/chat-intents/share-present-cards.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'

const ALL_ON = { rooms: true, live: true, places: true, sound: true }
const intentOf = (words, here = ALL_ON) => matchSharePresent(words, here)?.intent ?? null

const PHRASINGS = {
  'present.sound': ['turn on the sound', 'make the music warm and slow', 'use glass transition sounds'],
  'share.email': ['share with ana@example.com as editor', 'invite ben@example.org to comment', 'Please share this with ana@example.com'],
  'share.invite': ['invite people', 'share this slate', 'invite my team', 'invite the team', 'invite everyone to this slate'],
  'share.viewLink': ['make a view link', 'create an edit link', 'get a view-only link'],
  'share.copyLink': ['copy the link', 'copy the slate link'],
  'share.private': ['make it private', 'stop sharing'],
  'share.public': ['make it public', 'make this slate public'],
  'share.revoke': ['revoke the link', 'turn off the share link', 'withdraw the link'],
  'share.protect': ['add a password to the link', 'password-protect the link'],
  'present.create': ['make a presentation', 'create a deck', 'Can you make a presentation about our Q3 goals?'],
  'present.here': ['present', 'start presenting', 'present it on this screen'],
  'present.everyone': ['present to everyone here', 'present to everyone', 'present live'],
  'present.next': ['next slide', 'next', 'go to slide 3', 'previous slide'],
  'present.end': ['end the presentation', 'stop presenting'],
  'present.gamma': ['make a Gamma deck', 'make a gamma version'],
  'present.slides': ['make Google Slides', 'export this to Google Slides'],
  'rooms.open': ['let people join by phone', 'open a room', 'let people answer from their phones'],
  'rooms.ask': ['ask the room: are we ready?', 'poll the audience: which option?', 'run a quick pace check'],
  'rooms.results': ['show results', 'show the room results'],
  'rooms.end': ['end the room', 'close the room'],
  'live.start': ['start Live', 'start listening to this call', 'turn on Slatebox Live'],
  'live.zoom': ['invite Slatebox to my Zoom', 'add slatebox to our zoom meeting'],
  'huddle.start': ['start a huddle', 'start a call', 'start a video call', 'hop on a call'],
}

test('every phrasing on the list reaches its row', () => {
  for (const [intent, phrasings] of Object.entries(PHRASINGS))
    for (const words of phrasings) assert.equal(intentOf(words), intent, `"${words}"`)
})

// Added (U4 review, 2026-12-04): more of the ways people say these, each to its row.
const MORE_PHRASINGS = {
  'share.email': ['give ana@example.com edit access', 'email this to ana@example.com', 'add ana@example.com as viewer'],
  'share.invite': ['share with my team', 'share it with everyone', 'open the share dialog'],
  'share.viewLink': ['get me a share link', 'I need a view-only link'],
  'share.protect': ['add an expiry to the link', 'add an end date to the link'],
  'present.slides': ['export to Google Slides', 'save this as Google Slides'],
  'present.gamma': ['export to Gamma'],
  // growth tick 46: the ways people ask for the call agent
  'live.start': ['listen to my call', 'join my meeting', 'join our next call', 'take notes on my call', 'take notes during our meeting',
    'can you take notes on my Teams call?', 'listen to my Google Meet call', 'transcribe my meeting', 'turn this call into a slate', 'sit in on our meeting'],
  'live.zoom': ['take notes on my Zoom', 'take notes on my zoom call', 'join my zoom meeting', 'listen in on our next Zoom'],
}

test('more ways of saying it reach the same rows', () => {
  for (const [intent, phrasings] of Object.entries(MORE_PHRASINGS))
    for (const words of phrasings) assert.equal(intentOf(words), intent, `"${words}"`)
})

test('an address inside a note to add is a note, not an invite', () => {
  assert.equal(intentOf('add a note saying contact bob@example.com'), null)
  assert.equal(intentOf('share your thoughts on the roadmap'), null)
})

test('the call agent words leave the huddle and drawings alone', () => {
  assert.equal(intentOf('join the call'), 'huddle.start')
  for (const words of ['take notes on the roadmap', 'add notes on our meeting plan', 'draw our meeting flow', 'make notes about the call script'])
    assert.equal(intentOf(words), null, `"${words}"`)
})

test('a drawing about sharing or presenting still goes to the drawing', () => {
  for (const words of ['draw a sharing diagram', 'draw a flowchart of how we present', 'map how people share slates', 'add notes about our presentation plan', 'diagram the call flow', 'sketch a share button'])
    assert.equal(intentOf(words), null, `"${words}"`)
})

test('Join by phone and Live words stay quiet where those are off, and fall through to the drawing', () => {
  for (const words of ['let people join by phone', 'ask the room: ready?', 'show results', 'end the room']) assert.equal(intentOf(words, { rooms: false, live: true }), null, words)
  for (const words of ['start Live', 'invite Slatebox to my Zoom']) assert.equal(intentOf(words, { rooms: true, live: false }), null, words)
  assert.equal(intentOf('make a Gamma deck', { places: false }), null)
  // the rest need nothing turned on
  assert.equal(intentOf('start a huddle', {}), 'huddle.start')
  assert.equal(intentOf('make a view link', {}), 'share.viewLink')
})

test('the words carry their details: an address and a role, a question and its kind, a step, a brief', () => {
  assert.deepEqual(matchSharePresent('share with Ana@Example.com as editor', ALL_ON).params, { email: 'ana@example.com', role: 'edit' })
  assert.equal(matchSharePresent('invite ben@example.org', ALL_ON).params.role, 'view')
  assert.deepEqual(roomQuestionOf('ask the room: are we ready?'), { question: 'Are we ready?', kind: 'poll' })
  assert.equal(roomQuestionOf('ask the room to rate the talk 1 to 5').kind, 'rating')
  assert.equal(roomQuestionOf('ask the room about the pace').kind, 'pulse')
  assert.equal(matchSharePresent('go to slide 3', ALL_ON).params.step, 3) // as the presenter's bar counts it, the opening being 0
  assert.equal(matchSharePresent('previous slide', ALL_ON).params.back, true)
  assert.equal(matchSharePresent('make a presentation about our Q3 goals', ALL_ON).params.brief, 'our Q3 goals')
  assert.equal(roleOf('who can comment'), 'comment')
  assert.equal(plainWords('Hey, can you please make it private?'), 'make it private')
  // "share with" with no address is the plain invite card, not an email
  assert.equal(intentOf('share it with the team'), 'share.invite')
})

test('every row names its action, card and agent path; person-only rows say why', () => {
  const registry = createAppRegistry({ solids: true, sound: true }) // 3D and sound are on: their rows and their cards' actions are here
  const tools = new Set(registry.list().map((action) => action.tool?.name).filter(Boolean))
  const intents = new Set()
  for (const row of SHARE_PRESENT_ROWS) {
    assert.ok(!intents.has(row.intent), `${row.intent} is listed once`)
    intents.add(row.intent)
    assert.ok(row.patterns.length > 0 && row.patterns.every((re) => re instanceof RegExp), row.intent)
    assert.match(row.actionId, /^[a-z][A-Za-z]*(\.[a-zA-Z]+)+$/, row.intent)
    assert.ok(['share', 'present', 'place', 'room', 'roomAsk', 'live', 'huddle', 'links'].includes(row.card), row.intent)
    assert.match(row.mcpTool, /^[a-z_]+$/, row.intent)
    if (row.personOnly) assert.ok(row.personOnlyReason?.length > 40, `${row.intent} says why only the person may`)
    // a row that runs a core registry action names that action's own tool (live.* and places.* are enterprise)
    const action = registry.get(row.actionId)
    if (action) assert.equal(action.tool?.name, row.mcpTool, `${row.intent}: ${row.actionId}'s tool`)
    else assert.ok(/^(client\.|live\.|places\.)/.test(row.actionId), `${row.intent}: ${row.actionId} is a registry action, a client step or an enterprise action`)
    if (!row.actionId.startsWith('live.') && !row.actionId.startsWith('places.')) assert.ok(tools.has(row.mcpTool), `${row.intent}: ${row.mcpTool} is a tool here`)
  }
  for (const intent of Object.keys(PHRASINGS)) assert.ok(intents.has(intent), intent)
})

test('every action a card runs is a registry action an agent can also reach (or the owner\'s own Send)', () => {
  const registry = createAppRegistry({ solids: true, sound: true }) // 3D and sound are on: their rows and their cards' actions are here
  for (const id of CARD_ACTIONS) {
    const action = registry.get(id)
    assert.ok(action, id)
    if (['invites.approveEmail', 'invites.declineEmail'].includes(id)) assert.deepEqual(action.principals, ['person'], `${id} is the owner's click only`)
    else assert.ok(action.principals.includes('agent') && action.mounts.http, `${id} has its MCP/exec/API door`)
  }
})

test('the cards open as the rows ask: confirm where it widens or ends something, never an outward send on open', () => {
  const here = { shareId: 'share1' }
  for (const [intent, phrasings] of Object.entries(PHRASINGS)) {
    const card = openCard(matchSharePresent(phrasings[0], ALL_ON), here)
    assert.ok(card, intent)
    // an email, joining a call and starting Live never run on open
    if (card.autoRun) assert.ok(!['invites.email', 'live.open', 'live.zoom.prepare'].includes(card.autoRun.actionId), intent)
  }
  for (const words of ['make it public', 'revoke the link', 'make it private']) {
    const card = openCard(matchSharePresent(words, ALL_ON), here)
    assert.ok(card.buttons.find((b) => b.id === 'confirm').confirm, words)
  }
})

test('a guest\'s presentation card offers what runs without an account: Keep and Present here', async () => {
  const match = { intent: 'present.create', params: { brief: 'volcanoes' } }, answer = { presentationId: 'd', link: 'l', steps: [{ caption: 'One' }, { caption: 'Two' }], checklist: { coaching: [{ id: 'hero', ask: 'Open with one big number?' }] } }
  const shown = async (here) => runOpening(openCard(match, { shareId: 's', ...here }), { run: async () => answer })
  const guest = await shown({ guest: true }), member = await shown({})
  assert.deepEqual([guest.buttons.map(({ id }) => id), guest.data.coaching, guest.words], [['keep', 'here'], [], '2 steps, saved for you. Present it here.'])
  assert.deepEqual([member.buttons.map(({ id }) => id), member.data.coaching.length], [['keep', 'here', 'everyone'], 1])
})

// fun P2-6 (2026-12-13): withdrawing the link of a public slate leaves it public, and the card says so.
test('Withdraw link on a public slate: the words say it is still public, never "private again"', async () => {
  const { settle } = await import('../web/app/imports/api/common/chat-intents/share-present-cards.mjs')
  const link = { id: 'c1', title: 'Link ready', data: { shareId: 's1' }, buttons: [] }
  const shared = settle(link, 'slates.revokeInvite', { shareId: 's1', inviteId: 'a'.repeat(32), revoked: true, public: true })
  assert.doesNotMatch(shared.words, /private again/)
  assert.equal(shared.words, 'The link is withdrawn. The slate is still public; make it private in Share.')
  const closed = settle(link, 'slates.revokeInvite', { shareId: 's1', inviteId: 'a'.repeat(32), revoked: true })
  assert.equal(closed.words, 'The link is withdrawn. The slate is private again.')
})
