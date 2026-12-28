// Up to 6,000 characters at the start page and in Ask Slatebox, and never a word cut without saying so: the one limit
// (imports/api/common/words-limit.mjs), what each step on the way makes of a long text, and the server's own methods run as
// Meteor runs them (scripts/meteor-stubs.mjs). What the boxes do with a paste: longer-words-render.test.mjs.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
const realFetch = globalThis.fetch
globalThis.fetch = async (url) => { throw new Error(`no network in this test (${String(url).slice(0, 80)})`) }
test.after(() => { globalThis.fetch = realFetch })
const asked = []
meteor.mock('sharp', { default: () => { throw new Error('no images here') } })
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/methods/ai/req', { default: async (options) => { asked.push(options); return { abort: true, abortMessage: 'no model in this test' } } })
await import('../web/app/server/methods/canvas-conversation.js')
await import('../web/app/server/methods/first-slate.js')
const CONSTANTS = (await import('../web/app/imports/api/common/constants.js')).default
const limit = await import('../web/app/imports/api/common/words-limit.mjs').catch(() => ({}))
const { firstTextPlan } = await import('../web/app/imports/api/common/first-slate.mjs')
const { linkedWords } = await import('../web/app/imports/api/common/first-slate-route.mjs')
const { askLink, askOfLink } = await import('../web/app/imports/api/common/ask-links.mjs')
const { goalMessage, makeRequest } = await import('../web/app/imports/api/common/start-goals.mjs')
const { designPlan } = await import('../web/app/imports/api/common/design/start-plan.mjs')
const { designOf, designRoom } = await import('../web/app/imports/api/common/design/request.mjs')
const { drawBriefOf } = await import('../web/app/server/start/talk-build.mjs')
const { chatPrompts } = await import('../web/app/server/methods/ai/exec-chat.mjs')
const { keepAskDraft, takeAskDraft } = await import('../web/app/imports/api/client/ask-draft.mjs')

const { db, Meteor } = meteor
globalThis.Meteor = Meteor
test.after(() => { delete globalThis.Meteor })
const ID = 'AbCdEfGh123456789'
const call = (name, ...args) => meteor.call(name, { userId: 'ana', connection: { id: 'c1', clientAddress: '203.0.113.9', httpHeaders: {} } }, ...args)
beforeEach(async () => {
  meteor.resetDb()
  asked.length = 0
  Meteor.settings.start = { textTalk: true } // (the server's own switch: server/start/text-talk.mjs)
  meteor.methods.set('workshops.account', async () => ({ canGenerate: true }))
  await db.users.insertOne({ _id: 'ana', isAnonymous: false, profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.slates.insertOne({ _id: 'd1', shareId: 'share1', userId: 'ana', orgId: null, nodes: [], options: { name: 'Mine' }, revision: 0 })
})

/** Numbered words, so that a lost one has a name. `chars`: how long to a person. */
function numbered(chars, { say = '', word = (n) => `w${n}` } = {}) {
  let text = say, n = 0
  while ([...text].length + word(n).length + 1 <= chars) { text += ` ${word(n)}`; n += 1 }
  return text + 'x'.repeat(chars - [...text].length)
}
const lost = (sent, got) => sent.split(/\s+/).filter((word) => !new Set(String(got).split(/\s+/)).has(word))
const RESUME = numbered(3500, { say: 'explain our whole onboarding to a new teacher:' })
const EMOJI = numbered(6000, { say: 'explain our whole onboarding to a new teacher:', word: (n) => `Grüße${n}🎉ä` })

test('the limit is one number, counted as a person counts', () => {
  assert.equal(limit.WORDS_MAX, 6000)
  assert.equal(limit.WORDS_SAID, limit.WORDS_MAX.toLocaleString('en-US'))
  assert.equal([...EMOJI].length, 6000)
  assert.ok(EMOJI.length > 6000, 'more code units than characters')
  assert.equal(limit.fitsWords(EMOJI), true)
  assert.equal(limit.fitsWords(`${EMOJI}!`), false)
  assert.equal(limit.tooLongBy(`${EMOJI}!`), 1)
  assert.equal(limit.tooLongBy(`  ${EMOJI}\n `), 0, 'the spaces round them are not sent')
  assert.equal(limit.tooLongLine('x'.repeat(7234)), 'That is 1,234 characters too long. Up to 6,000 fit in one message.')
  assert.equal(limit.tooLongLine('x'.repeat(6001)), 'That is 1 character too long. Up to 6,000 fit in one message.')
  assert.equal(limit.tooLongLine('x'.repeat(6000)), '')
  for (const nothing of [null, undefined, 5, {}]) assert.equal(limit.fitsWords(nothing), false)
})

for (const [what, words] of [['3,500 characters', RESUME], ['6,000 with emoji and umlauts', EMOJI]]) {
  test(`${what} said on /new open a slate that holds every one of them`, async () => {
    const shareId = await call(CONSTANTS.methods.firstSlate.open, { text: words, requestId: ID })
    const slate = await db.slates.findOne({ shareId })
    assert.equal(slate.options.startTalk.brief, words)
    assert.equal(slate.options.creationBrief, words)
    assert.deepEqual(slate.nodes, [], 'they stay in the talk, not on the slate')
    await call(CONSTANTS.methods.firstSlate.create, { text: words, via: 'text', requestId: `${ID.slice(1)}z` })
  })

  test(`${what} asked in the chat reach the agent, all of them, and stay in what it is told of the talk`, async () => {
    const message = `Draw ${words}`
    await call('canvasConversation.preview', 'share1', message).catch((error) => { assert.notEqual(error.error, 'invalid-turn', error.reason) })
    assert.ok(asked.length > 0, 'the agent was asked')
    const said = asked[0].prompts.map(({ content }) => (typeof content === 'string' ? content : JSON.stringify(content))).join('\n')
    assert.deepEqual(lost(message, said.replace(/["\\]/g, ' ')).slice(0, 3), [])
    const told = chatPrompts({ board: { nodes: [], options: {} }, shareId: 'share1', message: 'and in green', history: [{ message, reply: 'Done.' }] })
    assert.equal(told[0].content, message)
  })
}

test('one character more is refused by the server too, with the number it holds', async () => {
  await assert.rejects(call('canvasConversation.preview', 'share1', `Draw ${'x'.repeat(6400)}`), (error) => error.error === 'invalid-turn' && /up to 6,000 characters/.test(error.reason))
  await assert.rejects(call(CONSTANTS.methods.firstSlate.open, { text: 'x'.repeat(6001), requestId: ID }))
  await assert.rejects(call(CONSTANTS.methods.firstSlate.create, { text: 'x'.repeat(6001), via: 'text', requestId: ID }))
  assert.equal(asked.length, 0)
})

test('nothing on the way cuts them: the plan, the goals, a design\'s own words, a link', () => {
  assert.equal(firstTextPlan(RESUME).creationBrief, RESUME)
  for (const goal of ['infographic', 'presentation', 'course']) {
    const message = goalMessage(goal, EMOJI)
    assert.ok(message.endsWith(EMOJI), goal)
    assert.equal(limit.fitsWords(message, limit.MESSAGE_MAX), true, `${goal}: what Slatebox puts before them fits as well`)
  }
  const drawn = makeRequest(`Make a presentation about ${EMOJI}`, { empty: true })
  assert.deepEqual(lost(EMOJI, drawn.draw).slice(0, 3), [EMOJI.split(' ').at(-1)], 'only the colon of the sentence touches the last one')
  assert.ok(drawn.draw.includes(EMOJI))
  assert.equal(limit.fitsWords(drawn.draw, limit.MESSAGE_MAX), true)
  const flyer = numbered(6000, { say: 'make me a flyer for our bake sale:' })
  const design = designOf(['flyer'])
  const brief = drawBriefOf(designPlan([flyer], design))
  assert.ok(brief.endsWith(flyer))
  assert.equal(limit.fitsWords(brief, limit.MESSAGE_MAX), true)
  assert.ok(designRoom(design) <= limit.WORDS_MAX, 'what a person is told to send fits in one message')
  assert.equal(linkedWords(`?say=${encodeURIComponent('x'.repeat(7000))}`).length, 7000, 'the box shows all of it and says it is too long')
  assert.equal(askOfLink(askLink(RESUME), ['https://app.slatebox.com']), RESUME)
  assert.equal(askOfLink(askLink('x'.repeat(6001)), ['https://app.slatebox.com']), null, 'the start page takes it, whose box says how much is too long')
})

test('signing in between keeps the whole question for the slate they come back to', () => {
  const kept = new Map(), before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) } })
  try {
    keepAskDraft('share1', EMOJI)
    assert.equal(takeAskDraft('share1'), EMOJI)
  } finally { if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage }
})
