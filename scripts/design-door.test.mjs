// designs.ask, the workbench's door to the models of a site made for trying things (server/design/door.mjs): who may ask, what
// goes through and how much. The method itself, with the meter, is in design-methods.test.mjs.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { MOST, createDoor, keyFits, mayAsk, oddRequest } from '../web/app/server/design/door.mjs'
import { triesThings } from '../web/app/server/design/spent.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { askDrawing, askIdeas, askPick, askRepairs, askSame, askStranger } from '../web/app/server/design/asks.mjs'

const KEY = 'a long key only the workbench has', labKey = createHash('sha256').update(KEY).digest('hex')
const settings = { public: { env: 'test' }, design: { lab: true, labKey } }
const user = { _id: 'p', emails: [{ address: 'asks-1a2b@probe.invalid' }] }
const PNG = Buffer.from('a picture')
const design = designContext(['flyer'], 'a flyer for our bake sale Saturday at 9am, 12 Main St', { nodes: [] }, new Date(2026, 11, 1), [])

test('every gate has to be open at once: the site, the person and the key', () => {
  assert.equal(mayAsk({ settings, user, key: KEY }), true)
  for (const [why, changed] of Object.entries({
    'the live site': { settings: { ...settings, public: { env: 'prod' } } },
    'a self-hosted server': { settings: { ...settings, public: { env: 'selfhost' } } },
    'no lab': { settings: { ...settings, design: { labKey } } },
    'nobody': { user: null },
    'a real address': { user: { emails: [{ address: 'ana@example.com' }] } },
    'a guest': { user: { isAnonymous: true, emails: [{ address: 'guest-1@anonymous.slatebox.invalid' }] } },
    'an address that only ends like one': { user: { emails: [{ address: 'x@not-probe.invalid' }] } },
    'no key shown': { key: undefined },
    'another key': { key: `${KEY}.` },
    'the hash in place of the key': { key: labKey },
    'no key in the settings': { settings: { ...settings, design: { lab: true } } },
    'an empty one there': { settings: { ...settings, design: { lab: true, labKey: '' } } },
  })) assert.equal(mayAsk({ settings, user, key: KEY, ...changed }), false, why)
  assert.equal(keyFits({ design: { labKey: createHash('sha256').update('').digest('hex') } }, ''), false, 'no key is no key')
  assert.equal(keyFits(settings, { $ne: 1 }), false)
})

test('a guest is no made-up person of a run, though their address ends the same way', () => {
  assert.equal(triesThings(user), true)
  assert.equal(triesThings({ emails: [{ address: 'guest-1@anonymous.slatebox.invalid' }] }), false)
  assert.equal(triesThings({ ...user, isDisabled: true }), false)
})

test('what every step really sends goes through as it is', () => {
  const made = { set: { items: [{ n: 1, ink: { x: 1, y: 2, w: 3, h: 4 }, on: 'page', lines: ['Bake sale'] }] }, colors: { page: '#ffffff' } }
  const idea = { idea: 'a cake', picture: 'a cake', touch: '', empty: '', art: { left: 0, top: 0, width: 50, height: 50, off: [] } }
  const sent = JSON.parse(JSON.stringify({
    idea: askIdeas({ design, count: 3, ownLine: true, recent: [], retry: { answer: '{}', problems: ['x'] }, maxTokens: 7000 }),
    draw: { ...askDrawing({ made, idea, design, png: PNG, maxTokens: 16_000 }), thinkLess: true },
    look: askStranger({ png: PNG, maxTokens: 1600 }), same: askSame({ meant: 'a', seen: 'b', maxTokens: 1600 }),
    pick: askPick({ a: PNG, b: PNG, design, maxTokens: 1600 }), repairs: askRepairs({ png: PNG, close: PNG, design, known: {}, maxTokens: 2500 }),
  }))
  for (const [name, request] of Object.entries(sent)) assert.equal(oddRequest(['idea', 'draw'].includes(name) ? name : 'look', request), null, name)
})

test('nothing but a step\'s own request goes through', () => {
  const good = { system: 'x', prompts: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], maxTokens: 100 }
  const picture = (source) => ({ ...good, prompts: [{ role: 'user', content: [{ type: 'image', source }] }] })
  assert.equal(oddRequest('idea', good), null)
  assert.equal(oddRequest('canvas', good), 'step')
  // req.js would take these over its own
  for (const key of ['feature', 'route', 'unpaid', 'userId', 'infraRetries', 'connectionRef']) assert.equal(oddRequest('idea', { ...good, [key]: 'x' }), 'keys', key)
  assert.equal(oddRequest('look', picture({ type: 'url', url: 'http://10.0.0.1/' })), 'prompts')
  assert.equal(oddRequest('look', picture({ type: 'base64', media_type: 'image/svg+xml', data: 'x' })), 'prompts')
  assert.equal(oddRequest('idea', { ...good, prompts: [{ role: 'system', content: [] }] }), 'prompts')
  for (const maxTokens of [undefined, 0, 1.5, MOST.tokens + 1, Infinity]) assert.equal(oddRequest('idea', { ...good, maxTokens }), 'maxTokens')
  assert.equal(oddRequest('idea', { ...good, system: 'x'.repeat(MOST.requestChars) }), 'size')
  assert.equal(oddRequest('idea', { ...good, system: 'x'.repeat(MOST.requestChars / 2) }), null)
})

const door = (now = {}, more = {}) => {
  const asked = []
  const through = createDoor({ spent: async () => ({ micros: 0, calls: 0, unread: 0, ...now }), overspent: async () => false, ask: async (...args) => { asked.push(args); return { message: 'yes' } }, refuse: (error, message) => Object.assign(new Error(message), { error }), ...more })
  return { asked, go: (userId = 'p') => through({ userId, step: 'idea', request: {} }) }
}

test('one person\'s sum and calls end, and so does the site\'s day', async () => {
  const fine = door({ micros: MOST.micros - 20_000, calls: MOST.calls - 1 })
  assert.deepEqual(await fine.go(), { message: 'yes' })
  assert.deepEqual(fine.asked, [['idea', {}, 'p']])
  for (const [why, now, more] of [
    ['the sum', { micros: MOST.micros }], ['the sum, with this one', { micros: MOST.micros - 1 }],
    ['calls with no count of tokens', { unread: 300, calls: 300 }], ['the calls', { calls: MOST.calls }], ['the site', {}, { overspent: async () => true }],
  ]) { const one = door(now, more); await assert.rejects(one.go(), { error: 'used-up' }, why); assert.equal(one.asked.length, 0, why) }
})

test('calls under way count, and only so many run at once', async () => {
  let free
  const wait = new Promise((resolve) => { free = resolve })
  const slow = door({}, { ask: () => wait })
  const under = Array.from({ length: MOST.atOnce }, () => slow.go())
  const more = slow.go().then(() => 'asked', ({ error }) => error), other = slow.go('q')
  free('done')
  assert.equal(await more, 'busy')
  assert.deepEqual(new Set(await Promise.all([...under, other])), new Set(['done']))
  assert.equal(await slow.go(), 'done', 'a call that ended has given its place back')
  // sent together, they may not each think they are the last one the sum has room for
  const close = door({ micros: MOST.micros - 25_000 }), ends = await Promise.allSettled(Array.from({ length: 6 }, () => close.go()))
  assert.ok(ends.filter(({ status }) => status === 'fulfilled').length <= 2)
  const broken = door({}, { ask: async () => { throw new Error('no') } })
  for (let i = 0; i <= MOST.atOnce; i += 1) await assert.rejects(broken.go(), /^Error: no$/)
})
