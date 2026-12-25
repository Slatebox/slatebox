// Where a session came from, and trading it for a new one ("sign out my other devices"), over a real MongoDB: a session from a
// school's portal ends without the person's others (web/app/server/roster/meteor.js); a traded one still says where it came
// from, one page of two gets it, and nothing is lost while the database is away (common/session-wipe.mjs keepSessionMarks).
// Run: node --import ./scripts/one-engine.mjs --test scripts/session-marks-mongo.test.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { after, before } from 'node:test'
import { TRADE_MS } from '../web/app/server/common/session-wipe.mjs'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'
import { sessionsOver } from './fixtures/sessions.mjs'

const PORT = 'SLATEBOX_TEST_WORKSHOP_MONGO_PORT'
const skip = replicaSetUnavailable(PORT)
let mongo
before(async () => { if (!skip) mongo = await openReplicaSet(PORT) })
after(async () => { await mongo?.close() })

async function world(t) {
  const db = mongo.client.db(`marks_${randomUUID().slice(0, 8)}`)
  t.after(() => db.dropDatabase())
  const rows = db.collection('users')
  await rows.insertMany([{ _id: 'ada', services: { resume: { loginTokens: [] } } }, { _id: 'ben' }])
  const w = { rows, away: null, said: async () => (await w.tokens('ada')).map(({ hashedToken, when, traded, ...rest }) => rest) }
  // away: 'read' or 'write', and how many of those still work first
  return Object.assign(w, sessionsOver(rows, { away: (what) => { if (w.away?.what === what && (w.away.after -= 1) < 0) throw new Error('database down') } }))
}
const standing = (pages) => Promise.all(pages.map((one) => one.stands()))
const AGAIN = { error: 'try-again' }

test('the school\'s sessions of one person end; their others stay, and so do everybody else\'s', { skip }, async (t) => {
  const w = await world(t)
  const pages = [await w.open.password('ada'), await w.open.marked('ada', { ssoConnectionId: 'c1' }), await w.open.portal('ada'), await w.open.portal('ada'), await w.open.portal('ben')]
  assert.deepEqual(await standing(pages), [true, true, true, true, true])
  assert.deepEqual(await w.said(), [{}, { ssoConnectionId: 'c1' }, { via: 'school' }, { via: 'school' }])
  await w.endSchoolSessions('ada')
  assert.deepEqual(await standing(pages), [true, true, false, false, true])
  await w.endSchoolSessions('ada')
  assert.equal((await w.tokens('ada')).length, 2)
})

test('only the portal\'s ticket marks a session: a card, a class code and a refusal are answered as they were', { skip }, async (t) => {
  const w = await world(t)
  const ask = (slateboxClass) => w.from('slateboxClass', { slateboxClass })
  for (const kind of ['card', 'name']) assert.deepEqual(await ask({ kind, answer: { userId: 'ada' } }), { userId: 'ada' })
  assert.equal(await ask({ kind: 'ticket' }), undefined)
  assert.ok((await ask({ kind: 'ticket', answer: { refused: { code: 403, message: 'no' } } })).error)
  assert.deepEqual(await w.tokens('ada'), [])
})

for (const kind of ['password', 'guest', 'card', 'passkey', 'portal']) test(`sign out my other devices: this one stays, the others end (${kind})`, { skip }, async (t) => {
  const w = await world(t)
  const [here, phone, laptop, other] = [await w.open[kind]('ada'), await w.open[kind]('ada'), await w.open.password('ada'), await w.open.password('ben')]
  const [{ when }] = await w.tokens('ada')
  const first = here.token
  await here.signOutOthers()
  assert.notEqual(here.token, first)
  assert.deepEqual(await standing([here, phone, laptop, other]), [true, false, false, true])
  const [now, ...more] = await w.tokens('ada')
  assert.deepEqual([now.when, Object.keys(now).sort(), more], [when, ['hashedToken', ...(kind === 'portal' ? ['via'] : []), 'when'].sort(), []])
  // the page comes back with what it kept, and does it once more
  const back = await w.open.kept('ada', here.token)
  await back.signOutOthers()
  assert.equal(await back.stands(), true)
  assert.equal((await w.tokens('ada')).length, 1)
})

test('a session traded for a new one says what it said, and keeps its age', { skip }, async (t) => {
  const w = await world(t)
  const when = new Date(Date.now() - 86_400_000)
  const pages = [await w.open.marked('ada', { when }), await w.open.marked('ada', { when, ssoConnectionId: 'c1' }), await w.open.marked('ada', { when, via: 'school' })]
  for (const one of pages) await one.trade()
  assert.deepEqual(await standing(pages), [true, true, true])
  assert.deepEqual(await w.said(), [{}, { ssoConnectionId: 'c1' }, { via: 'school' }, {}, { ssoConnectionId: 'c1' }, { via: 'school' }])
  assert.ok((await w.tokens('ada')).every((one) => one.when.valueOf() === when.valueOf()))
  // (what a session may do once stays with it)
  const chooser = await w.open.marked('ada', { chooses: 'password' })
  await chooser.trade()
  assert.deepEqual((await w.said()).slice(6), [{ chooses: 'password' }, {}])
  await w.endSchoolSessions('ada')
  assert.deepEqual(await standing(pages), [true, true, false])
  // one that ended is traded for nothing, and ends nobody else's
  await assert.rejects(pages[2].trade(), AGAIN)
  await assert.rejects(pages[2].signOutOthers(), AGAIN)
  assert.equal((await w.tokens('ada')).length, 6)
  await assert.rejects(w.handlers.getNewToken.call({ userId: null, connection: { id: 'x' } }), /not logged in/)
  await assert.rejects(w.handlers.removeOtherTokens.call({ userId: null, connection: { id: 'x' } }), /not logged in/)
})

test('a session that ends while it is traded takes the new one with it', { skip }, async (t) => {
  const w = await world(t)
  for (let i = 0; i < 40; i += 1) {
    const tile = await w.open.portal('ada')
    await Promise.all([tile.trade().catch(() => {}), w.endSchoolSessions('ada')])
    assert.deepEqual(await w.tokens('ada'), [])
  }
})

test('two pages of one browser at once: one new session, and it stands', { skip }, async (t) => {
  const w = await world(t)
  for (let i = 0; i < 40; i += 1) {
    await w.rows.updateOne({ _id: 'ada' }, { $set: { 'services.resume.loginTokens': [] } })
    const one = await w.open.password('ada')
    const two = await w.open.kept('ada', one.token)
    const phone = await w.open.password('ada')
    const out = await Promise.allSettled([one.signOutOthers(), two.signOutOthers()])
    const done = out.map((each) => each.status === 'fulfilled')
    assert.equal(done.filter(Boolean).length, 1, 'one is told it is done')
    assert.deepEqual(out.filter((each) => each.reason).map((each) => each.reason.error), ['try-again'])
    assert.equal((await w.tokens('ada')).length, 1)
    assert.deepEqual(await standing([done[0] ? one : two, phone]), [true, false])
  }
})

test('while the database is away nothing is handed out or ended, and this device stays signed in', { skip }, async (t) => {
  for (const away of [{ what: 'read', after: 0 }, { what: 'read', after: 1 }, { what: 'write', after: 0 }, { what: 'write', after: 1 }]) {
    const w = await world(t)
    const [here, phone] = [await w.open.password('ada'), await w.open.password('ada')]
    const { token } = here
    w.away = { ...away }
    await assert.rejects(here.trade(), AGAIN)
    w.away = null
    assert.equal(here.token, token, `${away.what} ${away.after}: no new session`)
    assert.deepEqual(await standing([here, phone]), [true, true])
    // a moment later it works
    await w.rows.updateOne({ _id: 'ada', 'services.resume.loginTokens.traded': { $exists: true } }, { $set: { 'services.resume.loginTokens.$.traded': new Date(Date.now() - TRADE_MS - 1) } })
    await here.signOutOthers()
    assert.deepEqual(await standing([here, phone]), [true, false])
    assert.equal((await w.tokens('ada')).length, 1)
  }
})
