// What the agent is given of a talk (imports/api/common/talk-sent.mjs): a flyer told in short messages is told whole, a wish that
// is done is not brought up again, and what had to stay behind is said. Through the server's own methods, as Meteor runs them
// (scripts/meteor-stubs.mjs). What the two pages send: chat-revise-render.test.mjs.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
const realFetch = globalThis.fetch
globalThis.fetch = async (url) => { throw new Error(`no network in this test (${String(url).slice(0, 80)})`) }
test.after(() => { globalThis.fetch = realFetch })
const asked = [], drafts = []
meteor.mock('sharp', { default: () => { throw new Error('no images here') } })
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/methods/ai/req', { default: async (options) => { asked.push(options); return { abort: true, abortMessage: 'no model in this test' } } })
await import('../web/app/server/methods/canvas-conversation.js')
await import('../web/app/server/methods/native-conversation.js')
const { TALK_ROOM, isTalk, talkSent } = await import('../web/app/imports/api/common/talk-sent.mjs')
const { keptReply } = await import('../web/app/imports/api/common/chat-words.mjs')

const { db, Meteor } = meteor
globalThis.Meteor = Meteor
test.after(() => { delete globalThis.Meteor })
const call = (name, ...args) => meteor.call(name, { userId: 'ana', connection: { id: 'c1', clientAddress: '203.0.113.9', httpHeaders: {} } }, ...args)
beforeEach(async () => {
  meteor.resetDb()
  asked.length = 0
  drafts.length = 0
  meteor.methods.set('workshops.account', async () => ({ canGenerate: true }))
  meteor.methods.set('workshops.draft', async (brief) => { drafts.push(brief); return null })
  await db.users.insertOne({ _id: 'ana', isAnonymous: false, profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.slates.insertOne({ _id: 'd1', shareId: 'share1', userId: 'ana', orgId: null, nodes: [], options: { name: 'Mine' }, revision: 0 })
})

const NOTED = 'Got it. What else should be on it?'
const turn = (message, reply = NOTED) => ({ message, reply })
/** What the agent is given for `message` after `talk`: the turns as they stand, and the request itself. */
async function given(talk, message) {
  await call('canvasConversation.preview', 'share1', message, talk).catch((error) => { assert.notEqual(error.error, 'invalid-turn', error.reason) })
  assert.ok(asked.length > 0, 'the agent was asked')
  const said = asked[0].prompts.map(({ content }) => (typeof content === 'string' ? content : JSON.stringify(content)))
  return { all: said.join('\n'), request: JSON.parse(said.at(-1)), turns: asked[0].prompts.slice(0, -1) }
}
const COOK_OFF = ['We are planning the Maple Street chili cook-off', 'It is on Saturday, October 9', 'from 2 to 6 pm', 'at Lincoln Park, 210 Elm Avenue', 'Entry is $5, questions to Dana at 555-0142']
const FACTS = ['Maple Street chili cook-off', 'Saturday, October 9', 'from 2 to 6 pm', '210 Elm Avenue', '$5', '555-0142']
const missing = (facts, text) => facts.filter((fact) => !text.includes(fact))

test('six facts told in five messages: six reach the agent', async () => {
  const { all, request } = await given(talkSent(COOK_OFF.map((said) => turn(said))), 'Draw the flyer')
  assert.deepEqual(missing(FACTS, all), [])
  assert.equal(request.earlierLeftOut, undefined)
})

test('told in eleven short messages, the first ones reach it too', async () => {
  const more = ['Bring your own bowl', 'There is a prize for the hottest chili', 'Kids eat free', 'Parking is behind the library', 'If it rains we move to the gym', 'Setup starts at noon']
  const { all, request } = await given(talkSent([...COOK_OFF, ...more].map((said) => turn(said))), 'Draw the flyer')
  assert.deepEqual(missing([...FACTS, ...more], all), [])
  assert.equal(request.earlierLeftOut, undefined, 'nothing stayed behind')
})

test('a wish that is done is not brought up again', async () => {
  const done = keptReply({ format: 'design', title: 'bake sale flyer' })
  const before = [turn('We have a bake sale on March 6'), turn('Make a flyer for the bake sale', done)]
  const facts = [...COOK_OFF, 'Bring your own bowl', 'Kids eat free'].map((said) => turn(said))
  const { all, request, turns } = await given(talkSent([...before, ...facts]), 'Draw the flyer')
  assert.deepEqual(missing(FACTS, all), [])
  assert.doesNotMatch(all, /bake sale/i)
  assert.equal(turns.length, 14)
  assert.match(request.earlierLeftOut, /finished and on the slate/, 'told that there was more, and where to look for it')
  // among the six newest it goes along as before, with the words that say it is done
  const near = await given(talkSent([...before, ...facts.slice(0, 2)]), 'Draw the flyer')
  assert.ok(near)
  assert.deepEqual(talkSent([...before, ...facts.slice(0, 2)])[1].reply, done)
})

test('every way of saying that something is on the slate counts as done', () => {
  const said = [
    keptReply({ format: 'design', title: 'flyer' }), keptReply({ what: ['The title is blue.'] }), keptReply({ tell: 'A flyer with your six facts' }),
    keptReply({ drawing: { change: true }, labels: ['a quokka'] }), keptReply({ drawing: {}, labels: ['a quokka'] }), keptReply({ mode: 'play', labels: ['A', 'B'] }),
  ]
  for (const reply of said) {
    const talk = [turn('an old wish', reply), ...Array.from({ length: 8 }, (_, i) => turn(`fact ${i}`))]
    assert.equal(talkSent(talk).length, 8, reply)
  }
  assert.equal(talkSent([turn('an old wish', keptReply({ format: 'design', title: '“Ready?” flyer' })), ...Array.from({ length: 8 }, (_, i) => turn(`fact ${i}`))]).length, 8, 'a question mark in a name asks nothing')
  for (const reply of [NOTED, 'Discarded. Nothing was added.', 'It would add a flyer. Keep it?', 'Added to my notes: June 5. What time?', 'Set the date first?', 'Updated: Saturday, not Sunday. What else should be on it?']) {
    assert.equal(talkSent([turn('an old wish', reply), ...Array.from({ length: 8 }, (_, i) => turn(`fact ${i}`))]).length, 9, reply)
  }
})

test('too much to send: the answers get shorter first, no word of theirs is cut, and the agent is told', async () => {
  const long = (n) => `Part ${n}: ${`word${n} `.repeat(1000).slice(0, 5900)} end${n}`
  const answers = Array.from({ length: 7 }, (_, i) => turn(long(i), 'An answer. '.repeat(350)))
  const fits = talkSent(answers, { room: 46000 })
  assert.deepEqual(fits.map(({ message }) => message), answers.map(({ message }) => message), 'all their words, once the answers are short')
  assert.ok(fits[0].reply.length <= 120)
  const talk = Array.from({ length: 12 }, (_, i) => turn(long(i)))
  const sent = talkSent(talk)
  assert.ok(isTalk(sent))
  assert.ok(sent.length >= 6 && sent.length < 12)
  assert.deepEqual(sent.map(({ message }) => message), talk.slice(-sent.length).map(({ message }) => message), 'whole messages, the newest')
  const { all, request } = await given(sent, 'Draw the flyer')
  assert.ok(all.includes('end11') && all.includes('Part 11'))
  assert.match(request.earlierLeftOut, /not here/)
  assert.match(request.earlierLeftOut, /ask/)
})

test('facts told before a piece that is finished: the agent knows there was more, and where it is', async () => {
  const changes = ['bigger title', 'blue', 'no border', 'a chili on it', 'smaller price', 'move the date up'].map((said) => turn(said, 'Done. The title is changed.'))
  const { request } = await given(talkSent([...COOK_OFF.map((said) => turn(said)), turn('make the flyer', 'Added the flyer.'), ...changes]), 'Now draw an invitation with all of that')
  assert.match(request.earlierLeftOut, /look for what it needs on the slate/)
})

test('a talk whose beginning this device no longer holds says so, unless that part was done', () => {
  const talk = Array.from({ length: 40 }, (_, i) => turn(`fact ${i}`))
  assert.equal(talkSent(talk, { lost: true })[0].cut, 'long')
  const more = talkSent([turn('the first'), ...talk])
  assert.deepEqual([more.length, more[0].cut, isTalk(more)], [40, 'long', true])
  assert.equal(talkSent([...talk.slice(0, 20), turn('make it', 'Added the flyer.'), ...talk.slice(21)], { lost: true })[0].cut, 'done')
  assert.equal(talkSent(talk.slice(0, 3))[0].cut, undefined)
  assert.deepEqual(talkSent([]), [])
})

test('a page still open from before is taken as it was, and more than the room is refused', async () => {
  const longest = Array.from({ length: 6 }, () => turn('🎉'.repeat(6000), 'y'.repeat(4000)))
  assert.equal(isTalk(longest), true)
  assert.equal(talkSent(longest).length, 6, 'the six newest go along whatever their length')
  await given(longest, 'Draw the flyer')
  const over = Array.from({ length: 9 }, () => turn('x'.repeat(6000)))
  assert.ok(9 * 6000 > TALK_ROOM)
  for (const bad of [over, Array.from({ length: 41 }, () => turn('a')), [turn('x'.repeat(6401))], [turn('a', 'y'.repeat(4001))], [null], [{ message: 'a' }], 'talk']) {
    for (const name of ['canvasConversation.preview', 'nativeCanvas.preview']) await assert.rejects(call(name, 'share1', 'Draw the flyer', bad), (error) => error.error === 'invalid-turn')
  }
})

test('a board drafted from a talk is given all of it too', async () => {
  const told = ['The team is Dana, Lee and Priya', 'We ship on Friday, March 5', 'The API is done', 'The docs are half written and Lee has them', 'Priya waits for the security review, which takes until Wednesday', 'Dana does the release notes', 'Support needs two days of notice', 'The status page has to change as well']
  await call('nativeCanvas.preview', 'share1', 'Make a workshop with lanes for our launch', talkSent(told.map((said) => turn(said)))).catch(() => {})
  assert.equal(drafts.length, 1, 'the agent was asked for a board')
  assert.deepEqual(missing(told, drafts[0]), [])
  assert.ok(drafts[0].endsWith('Request: Make a workshop with lanes for our launch'))
})

test('a board is drafted with what the agent asked, so that a short answer keeps its meaning', async () => {
  await call('nativeCanvas.preview', 'share1', 'Make a workshop with lanes for our launch', talkSent([turn('A board for our release', 'How many lanes do you want?'), turn('three', 'Which month?'), turn('March', 'Noted.')])).catch(() => {})
  assert.equal(drafts[0], 'Earlier: A board for our release\nAsked: How many lanes do you want?\nEarlier: three\nAsked: Which month?\nEarlier: March\nRequest: Make a workshop with lanes for our launch')
})

test('a board drafted from a talk that does not fit: whole messages, the newest, and the line that says so in full', async () => {
  for (const long of [150, 154, 163, 171, 190]) {
    drafts.length = 0
    await call('nativeCanvas.preview', 'share1', 'Make a workshop with lanes for our launch', talkSent(Array.from({ length: 39 }, (_, i) => turn(`fact ${i} `.padEnd(long, 'x'), 'Noted.')))).catch(() => {})
    const lines = drafts[0].split('\n')
    assert.match(lines[0], /^The beginning of this conversation was too long/, `${long} characters each`)
    for (const line of lines.slice(1, -1)) assert.equal(line.length, long + 9)
    assert.ok(lines.at(-2).startsWith('Earlier: fact 38 '))
    assert.ok(drafts[0].length <= 6400)
  }
})

test('a line said beside the canvas goes to the end of the kept talk and pushes nothing out of it', async (t) => {
  const { chatKey, tellChat } = await import('../web/app/imports/ui/components/design/tellChat.mjs')
  const kept = new Map(), store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k), key: () => null, length: 0 }
  const before = ['window', 'localStorage', 'sessionStorage'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
  t.after(() => { for (const [name, was] of before) { if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name] } })
  for (const [name, value] of [['window', { dispatchEvent: () => true, CustomEvent }], ['localStorage', store], ['sessionStorage', store]]) Object.defineProperty(globalThis, name, { configurable: true, value })
  store.setItem(chatKey('ana', 'share1'), JSON.stringify(COOK_OFF.concat(COOK_OFF).map((said) => turn(said))))
  tellChat({ shareId: 'share1', userId: 'ana', line: 'Saved the picture.' })
  const rows = JSON.parse(kept.get(chatKey('ana', 'share1')))
  assert.deepEqual([rows.length, rows[0].message, rows.at(-1).reply], [11, COOK_OFF[0], 'Saved the picture.'])
})
