// What a caller is answered when a slate does not open (server/actions/slate-access.mjs), the linked slates of a trail
// (server/common/slate-trail.mjs), and an older diagram hook (server/actions/older-hook.mjs).
// Run: node --import ./scripts/one-engine.mjs --test scripts/slate-answers.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { SAME_ANSWER_MS, loadSlate, loadSlateForCaller, loadSlateForFile, sameTime, slateForToken } from '../web/app/server/actions/slate-access.mjs'
import { ActionError, problem } from '../web/app/server/actions/errors.mjs'
import { refusalForHook } from '../web/app/server/actions/older-hook.mjs'
import { linkedSlates, trailAnswer } from '../web/app/server/common/slate-trail.mjs'
import { editableSlate } from '../web/app/server/actions/slate-import-core.mjs'

const agent = { kind: 'agent', userId: 'ana', tokenId: 't', tokenName: 'n' }
const person = { kind: 'person', userId: 'ana', tokenId: null }
const guest = { kind: 'guest', userId: 'gus', tokenId: null }
const NO = { status: 404, code: 'not_found', message: 'Slate not found or unavailable.' }
const role = { mine: 'EDIT', seen: 'READ', secret: null }
const deps = {
  authorizeTokenForSlate: async (_token, shareId, write) => (shareId in role
    ? { slate: { shareId, userId: 'someone', nodes: [], options: {} }, authorized: write ? role[shareId] === 'EDIT' : Boolean(role[shareId]), access: { role: role[shareId], canEdit: role[shareId] === 'EDIT', isOwner: false } }
    : { slate: null, authorized: false }),
  resolveSlateForUser: async (shareId) => (shareId in role ? { slate: { shareId, userId: 'someone' }, canRead: Boolean(role[shareId]), canEdit: role[shareId] === 'EDIT' } : null),
}
const refusal = async (ask) => {
  const began = performance.now()
  try { await ask() } catch (error) { return { status: error.status, code: error.code, message: error.message, ms: performance.now() - began } }
  return null
}
const ways = (who) => ({
  read: (shareId) => loadSlate(false)(who, { shareId }, { deps }),
  write: (shareId) => loadSlate(true)(who, { shareId }, { deps }),
  'a file of it': (shareId) => loadSlateForFile(who, { shareId }, { deps }),
  'the caller\'s': (shareId) => loadSlateForCaller(true)(who, { shareId }, { deps }),
  security: (shareId) => slateForToken(who, shareId, false, deps),
  ...(who.kind === 'agent' && { 'an import': (shareId) => editableSlate(who, shareId, deps) }),
})

for (const who of [agent, person, guest]) for (const [way, ask] of Object.entries(ways(who))) {
  test(`${who.kind}, ${way}: not found`, async () => {
    for (const shareId of ['secret', 'nowhere']) {
      const { ms, ...said } = await refusal(() => ask(shareId))
      assert.deepEqual(said, NO, shareId)
      assert.ok(ms >= SAME_ANSWER_MS, `${shareId} was answered after ${Math.round(ms)} ms`)
    }
  })
}

test('a slate they may read: a change is refused as a change, at once; what they may do goes through', async () => {
  for (const [who, list] of [[agent, ['write', 'an import', 'the caller\'s']], [person, ['write', 'the caller\'s']]]) for (const way of list) {
    const { status, code, ms } = await refusal(() => ways(who)[way]('seen'))
    assert.deepEqual([status, code], [403, 'forbidden'], `${who.kind} ${way}`)
    assert.ok(ms < SAME_ANSWER_MS, way)
  }
  assert.equal((await ways(agent).read('seen')).shareId, 'seen')
  assert.equal((await ways(person).read('seen')).shareId, 'seen')
  assert.equal((await ways(agent)['an import']('mine')).shareId, 'mine')
})

test('the least time is a whole one, whatever part of a millisecond is left', async () => {
  const short = []
  await Promise.all(Array.from({ length: 300 }, async (_, i) => {
    await new Promise((resolve) => { setTimeout(resolve, i % 23) })
    const began = performance.now()
    await new Promise(setImmediate)
    await sameTime(began)
    const ms = performance.now() - began
    if (ms < SAME_ANSWER_MS) short.push(ms)
  }))
  assert.deepEqual(short, [])
  const late = performance.now()
  await sameTime(late - SAME_ANSWER_MS - 20)
  const more = performance.now() - late
  assert.ok(more >= SAME_ANSWER_MS - 20, `past the first step, the next whole one is waited for: ${more} ms`)
})

test('a visitor with no token is asked for one', async () => {
  const visitor = { kind: 'visitor', userId: null, tokenId: null, tokenName: null }
  for (const shareId of ['secret', 'nowhere']) {
    const { status, ms } = await refusal(() => loadSlate(false)(visitor, { shareId }, { deps }))
    assert.equal(status, 401)
    assert.ok(ms >= SAME_ANSWER_MS, shareId)
  }
})

test('linked slates: a trail with one they can\'t open is answered after the same time, one with none of those at once', async () => {
  const rows = { here1: { readable: true, name: 'Here' }, open1: { readable: true, name: 'Open' }, shut1: { readable: false, name: 'Secret' } }
  const look = async (id) => rows[id] ?? null
  const timed = async (input) => { const began = performance.now(), answer = await trailAnswer(look, input); return { answer, ms: performance.now() - began } }
  for (const links of [['shut1'], ['gone1'], ['open1', 'gone1']]) {
    const { answer, ms } = await timed({ shareId: 'here1', links })
    assert.deepEqual(answer.links.at(-1), { shareId: links.at(-1), state: 'none' })
    assert.ok(ms >= SAME_ANSWER_MS, links.join())
  }
  for (const shareId of ['shut1', 'gone1']) {
    const { answer, ms } = await timed({ shareId, links: ['open1'] })
    assert.deepEqual(answer, { trail: [], links: [] })
    assert.ok(ms >= SAME_ANSWER_MS, shareId)
  }
  assert.ok((await timed({ shareId: 'here1', links: ['open1'] })).ms < SAME_ANSWER_MS)
  // in the order they were asked for, however many
  const many = Array.from({ length: 50 }, (_, i) => `many${i}`)
  assert.deepEqual((await linkedSlates(look, many)).map((l) => l.shareId), many.slice(0, 40))
  const canvas = readFileSync(new URL('../web/app/server/methods/slate-trail.js', import.meta.url), 'utf8')
  assert.ok(!canvas.includes('readable: false'), 'the canvas\'s own look says no more')
})

const OLD = 'slatebox-mcp/0.23.7 roundtrip'
const hook = async (agentName, shareId, { who = agent, error = problem(404, 'not_found', NO.message), at = 'params', mayRestore = false } = {}) => {
  const began = performance.now()
  const req = { get: (name) => (name === 'user-agent' ? agentName : undefined), params: {}, body: {} }
  req[at] = { shareId }
  const asked = []
  const trash = { lookup: async (principal, id) => { asked.push([principal.userId, id]); return id === 'binned' ? { inTrash: true, mayRestore } : null } }
  const answered = await refusalForHook(error, { req, principal: who, began, trash })
  return { status: answered.status, code: answered.code, message: answered.message, asked, ms: performance.now() - began }
}

test('an older diagram hook reads a refusal it words truly and asks again after', async () => {
  for (const at of ['params', 'body']) for (const shareId of ['secret', 'nowhere', 'binned']) {
    const { asked, ms, ...said } = await hook(OLD, shareId, { at })
    assert.deepEqual(said, { status: 403, code: 'forbidden', message: 'You can no longer edit this slate on Slatebox.' }, `${at} ${shareId}`)
    assert.deepEqual(asked, [['ana', shareId]])
    assert.ok(ms >= 2 * SAME_ANSWER_MS, shareId)
  }
})

test('an older diagram hook hears that its person\'s own slate is in the trash, so it offers a new drawing', async () => {
  const { status, ms } = await hook(OLD, 'binned', { mayRestore: true })
  assert.equal(status, 404)
  assert.ok(ms >= 2 * SAME_ANSWER_MS)
})

test('everybody else, and every other refusal, is answered as it is', async () => {
  for (const name of ['slatebox-mcp/0.24.0 roundtrip/2', 'slatebox-mcp/0.23.7', 'curl/8', undefined]) assert.equal((await hook(name, 'secret')).status, 404, String(name))
  assert.equal((await hook(OLD, 'secret', { who: person })).status, 404)
  assert.equal((await hook(OLD, undefined)).status, 404)
  assert.equal((await hook(OLD, 'secret', { error: problem(409, 'slate_changed', 'x') })).status, 409)
  assert.equal((await hook(OLD, 'secret', { error: problem(404, 'project_not_found', 'x') })).status, 404)
  assert.ok(!(await refusalForHook(new TypeError('x'), { req: { get: () => OLD, params: { shareId: 'a' } }, principal: agent, began: 0 }) instanceof ActionError))
})

test('the actions ask the one rule', () => {
  const dir = new URL('../web/app/server/actions/', import.meta.url)
  const own = readdirSync(dir).filter((name) => /\.m?js$/.test(name) && /slate\s*\? problem\(403/.test(readFileSync(new URL(name, dir), 'utf8')))
  assert.deepEqual(own, [])
})
