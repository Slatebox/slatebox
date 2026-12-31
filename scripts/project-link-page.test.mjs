// Someone who opened a project's link once, at the real doors, with no key in what they send: the slate, its live room,
// comments, chat, transcripts, live edits, an agent's changes and calls give what the stored link gives now. A view link never
// brings the team's talk. A token of the same account gets nothing by it (server/projects/arrivals.mjs).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/project-link-page.test.mjs
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, beforeEach, mock, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

// the hour is the test's: a visit counts for 30 days
const START = Date.parse('2026-12-23T12:00:00Z')
mock.timers.enable({ apis: ['Date'], now: START })
meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public, wsUrl: 'wss://relay.example' }
meteor.Meteor.settings.slateboxAPI = { publicKey: 'pk', secretKey: 'sk-for-this-test-only' }
// the call provider is this test's own server: nothing here asks the real one
const takenOut = []
const provider = createServer(async (req, res) => {
  let body = ''
  for await (const part of req) body += part
  if (req.url.endsWith('/eject')) takenOut.push(...JSON.parse(body).user_ids)
  res.setHeader('content-type', 'application/json').end(JSON.stringify({ total_count: 3 }))
})
await new Promise((done) => { provider.listen(0, '127.0.0.1', done) })
after(() => { provider.closeAllConnections(); provider.close() })
meteor.Meteor.settings.daily = { apiKey: 'for-this-test-only', apiBase: `http://127.0.0.1:${provider.address().port}/v1` }
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })

await import('../web/app/server/publications.js')
await import('../web/app/server/methods/daily.js')
await import('../web/app/server/methods/collaborators.js')
await import('../web/app/server/methods/organizationSettings.js')
await import('../web/app/server/voice/meteor.js')
const { tickCall } = await import('../web/app/server/metering/meteor.js')
const { regularPass } = await import('../web/app/server/link-protection/regular-pass-meteor.js')
const { getSlatesForUser } = await import('../web/app/server/methods/slates.js')
const { relayStores, seatPrints } = await import('../web/app/server/common/relay-seats-meteor.js')
const { relayAccess } = await import('../web/app/server/common/relay-access.mjs')
const access = await import('../web/app/server/common/slate-access.js')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { ARRIVAL_DAYS } = await import('../web/app/server/projects/arrivals.mjs')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { Meteor, db } = meteor

const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
const slate = (id, projectId) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', projectId, sharingRevision: 1, nodes: [note('n1')], options: { id, name: `Plan ${id}`, isPrivate: true } })
const owner = { kind: 'person', userId: 'owner', tokenId: null, scopes: [] }
async function link(role, more = {}) {
  await projectsCore.share(owner, 'drive', { link: role, ...more })
  return (await db.projectAccess.findOne({ projectId: 'drive', kind: 'link' }))?.accessKey ?? null
}

beforeEach(async () => {
  mock.timers.setTime(START)
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([member('owner', 'A', { isOrgOwner: true }), member('mate', 'A'), member('eve', 'B'), member('fay', 'B'), { _id: 'gus', isAnonymous: true }])
  await db.permissions.insertOne({ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' })
  await db.projects.insertMany([
    { _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Launch' },
    { _id: 'folder', rootId: 'drive', parentId: 'drive', ownerId: 'owner', orgId: 'A', name: 'Inside' },
    { _id: 'other', rootId: 'other', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Elsewhere' },
  ])
  await db.slates.insertMany([slate('s1', 'folder'), slate('s2', 'other'), slate('s3', 'drive')])
  for (const id of ['s1', 's2', 's3']) {
    await db.comments.insertOne({ _id: `c-${id}`, slateId: id, nodeId: 'n1', text: 'private words', createdByUserId: 'mate', timestamp: 1, resolved: false })
    await db.messages.insertOne({ _id: `m-${id}`, slateShareId: `share-${id}`, type: 'chat', text: 'chat words', userId: 'mate', author: 'mate', timestamp: 1 })
    await db.transcripts.insertOne({ _id: `t-${id}`, slateShareId: `share-${id}`, text: 'said', timestamp: 1 })
    await db.collaboration.insertOne({ _id: `l-${id}`, slateId: `share-${id}`, instanceId: 'other', dated: 5 })
    await db.slateOperationRuns.insertOne({ _id: `r-${id}`, slateShareId: `share-${id}`, revision: 3, createdAt: 10, plan: { operations: [] }, userMessage: 'words for the agent' })
    await db.huddleCalls.insertOne({ _id: `h-${id}`, shareId: `share-${id}`, state: 'open', mode: 'voice' })
  }
})

const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1' } })
const open = (userId, more = {}, id = 's1') => meteor.call('slates.open', as(userId), { shareId: `share-${id}`, ...more })
const got = async (userId, name, ...args) => (await meteor.subscribe(name, as(userId), ...args)).docs.length > 0
const calls = async (userId, id) => { try { await meteor.call('daily.join', as(userId), { shareId: `share-${id}` }) } catch (error) { return error.error !== 'huddle-forbidden' } return true }
const saves = async (userId, id) => {
  const { shareId, options, nodes } = await db.slates.findOne({ _id: id })
  try { await meteor.call('slates.update', as(userId), { slate: { shareId, options, nodes }, routeKey: shareId }) } catch (error) { return error.error !== 'save-denied' }
  return true
}
/** What this person has of a slate at every door, sending no key. */
async function doors(userId, id = 's1') {
  const share = `share-${id}`
  const seat = await meteor.call('collaborators.init', as(userId), { id: 'tab', shareId: share })
  return {
    open: (await open(userId, {}, id))?.accessLevel ?? null,
    room: seat.relayRole ?? null,
    save: await saves(userId, id),
    drawing: [await got(userId, 'collaboration', [share], [], 1), await got(userId, 'slateOperationRuns', share, { revision: 1 })],
    talk: [
      await got(userId, 'comments', { slateId: id }), await got(userId, 'messages', { types: ['chat'], slateShareId: share }),
      await got(userId, CONSTANTS.publications.transcripts, { slateShareId: share }), await got(userId, 'meter.calls', share), await calls(userId, id),
    ],
  }
}
const NOTHING = { open: null, room: null, save: false, drawing: [false, false], talk: [false, false, false, false, false] }
const DAY = 86_400_000
const all = (yes, n) => Array(n).fill(yes)
const GIVES = {
  viewer: { open: 'READ', room: 'read', save: false, drawing: all(true, 2), talk: all(false, 5) },
  commenter: { open: 'COMMENT', room: 'read', save: false, drawing: all(true, 2), talk: all(true, 5) },
  editor: { open: 'EDIT', room: 'write', save: true, drawing: all(true, 2), talk: all(true, 5) },
}

for (const role of ['viewer', 'commenter', 'editor']) {
  test(`opened once by a ${role} link: every slate of that project, at every door, by the link's role`, async () => {
    const key = await link(role)
    for (const who of ['eve', 'gus']) {
      assert.deepEqual(await doors(who), NOTHING, `${who} before`)
      assert.equal((await open(who, { projectKey: key }))?.accessLevel, GIVES[role].open)
      assert.deepEqual(await doors(who), GIVES[role], who)
      assert.deepEqual(await doors(who, 's3'), GIVES[role], `${who}, another slate of it`)
      assert.deepEqual(await doors(who, 's2'), NOTHING, `${who}, another project`)
    }
    assert.deepEqual(await doors('fay'), NOTHING, 'nobody else gets in by it')
    assert.equal(JSON.stringify(await db.projectArrivals.find({}).toArray()).includes(key), false)
  })
}

test('the background of the slate\'s team comes with the slate, for who came by the link once, and nothing else of its brand kit', async () => {
  const PRESET = { type: 'preset', intentionId: 'default' }
  await db.organizationSettings.insertMany(['A', 'B'].map((orgId) => ({ _id: `style-${orgId}`, orgId, ...PRESET, value: { categoryFont: 'Text', background: { colorValue: orgId } } })))
  const style = async () => (await meteor.call('organizationSettings.getByQuery', as('eve'), { ...PRESET, slate: 'share-s1' }))[0].value
  assert.deepEqual(await style(), { categoryFont: 'Text', background: { colorValue: 'B' } })
  await open('eve', { projectKey: await link('viewer') })
  assert.deepEqual(await style(), { background: { colorValue: 'A' } })
})

test('lowered, raised, made new and switched off: every door follows', async () => {
  const key = await link('editor')
  await open('eve', { projectKey: key })
  await link('viewer')
  assert.deepEqual(await doors('eve'), GIVES.viewer)
  assert.equal((await open('eve')).commentsHidden, true, 'the page says why there are no comments')
  await link('commenter')
  assert.deepEqual(await doors('eve'), GIVES.commenter)
  await link('commenter', { rotate: true })
  assert.deepEqual(await doors('eve'), NOTHING)
  const fresh = await link('editor')
  await open('eve', { projectKey: fresh })
  assert.deepEqual(await doors('eve'), GIVES.editor)
  await link('none')
  assert.deepEqual(await doors('eve'), NOTHING)
})

test('talking with the agent by voice follows the link as the comments do, and needs an account', async () => {
  const voice = async (userId) => { try { await meteor.call('voice.open', as(userId), { surface: 'voice.chat', shareId: 'share-s1' }) } catch (error) { return error.error } return 'open' }
  assert.equal(await voice('eve'), 'slate-denied')
  const key = await link('viewer')
  for (const who of ['eve', 'gus']) await open(who, { projectKey: key })
  assert.equal(await voice('eve'), 'slate-denied')
  for (const role of ['commenter', 'editor']) {
    await link(role)
    assert.notEqual(await voice('eve'), 'slate-denied', role)
    assert.equal(await voice('gus'), 'sign-up')
  }
  await link('none')
  assert.equal(await voice('eve'), 'slate-denied')
})

test('a call keeps whom the link lets talk, and takes them out once it is lowered to viewing', async () => {
  takenOut.length = 0
  await open('eve', { projectKey: await link('commenter') })
  await db.huddleCalls.updateOne({ _id: 'h-s1' }, { $set: { provider: 'operator', route: 'operator', roomName: 'room-1', participants: ['owner', 'eve'], startedAt: START, lastTickAt: START, roomExpAt: START + DAY } })
  const tick = async () => tickCall(await db.huddleCalls.findOne({ _id: 'h-s1' }), Date.now())
  const inside = async () => (await db.huddleCalls.findOne({ _id: 'h-s1' })).participants
  await tick()
  assert.deepEqual([takenOut.length, await inside()], [0, ['owner', 'eve']])
  await link('viewer')
  await tick()
  assert.deepEqual([takenOut.length, await inside()], [1, ['owner']])
})

// what changed is heard by the open pages, with the test's own clock going on meanwhile
const heard = async () => {
  const clock = setInterval(() => { mock.timers.tick(50) }, 5)
  try { await meteor.observed(6000) } finally { clearInterval(clock) }
}

test('what an open page is told of the call ends once the link is lowered to viewing, and stays while it lets them talk', async () => {
  await open('eve', { projectKey: await link('editor') })
  await db.projectAccess.insertOne({ _id: 'team', projectId: 'drive', kind: 'team', orgId: 'A', userId: null, role: 'editor' })
  const [hers, theirs] = [await meteor.subscribe('meter.calls', as('eve'), 'share-s1'), await meteor.subscribe('meter.calls', as('mate'), 'share-s1')]
  assert.deepEqual([hers.docs.length, theirs.docs.length], [1, 1])
  await link('commenter')
  await heard()
  assert.deepEqual([hers.stopped(), theirs.stopped()], [false, false])
  await link('viewer')
  await heard()
  assert.deepEqual([hers.stopped(), theirs.stopped()], [true, false])
  hers.stop()
  theirs.stop()
})

test('a door that does not say a page asks, and work without the person, get their own right only', async () => {
  await open('eve', { projectKey: await link('editor') })
  const user = await Meteor.users.findOneAsync('eve')
  const row = await access.findSlate({ slateId: 's1' })
  assert.equal(await getSlatesForUser({ shareId: 'share-s1' }, user), null)
  assert.deepEqual([await access.canReadSlate('eve', row), await access.canEditSlate('eve', row), await access.canCommentSlate('eve', row), await access.canReadTalk('eve', row), await access.canReadComments('eve', row)], all(false, 5))
  assert.equal((await relayAccess(relayStores, { user, shareId: 'share-s1', readOnly: true })).code, 'no-access', "a token's live seat")
})

test('a wrong key opens nothing and is not remembered; a page opened by a person of the project is not either', async () => {
  const key = await link('viewer')
  assert.equal(await open('eve', { projectKey: 'x'.repeat(24) }), null)
  assert.equal((await open('owner', { projectKey: key })).accessLevel, 'EDIT')
  assert.equal(await db.projectArrivals.countDocuments({}), 0)
})

test("a live seat's print changes when the visit ends, by the link or by its date, and not when the page is opened again", async () => {
  const key = await link('viewer')
  await open('eve', { projectKey: key })
  const seat = { slateId: 's1', ask: { userId: 'eve', shareId: 'share-s1', inPage: true } }
  const print = async (of = seat) => (await seatPrints([of])).get(of)
  const before = await print()
  mock.timers.setTime(START + 3_600_000)
  await open('eve', { projectKey: key })
  assert.equal(await print(), before)
  mock.timers.setTime(START + 3_600_000 + ARRIVAL_DAYS * DAY)
  assert.notEqual(await print(), before)
  assert.deepEqual(await doors('eve'), NOTHING, 'and every door is closed then')
})

test('what stays open never counts as a visit: 30 days after the last one, the next regular pass ends every feed of it', async () => {
  const key = await link('commenter')
  await open('eve', { projectKey: key })
  await projectsCore.share(owner, 'drive', { userId: 'fay', role: 'commenter' })
  const ended = []
  const stay = (userId, name, ...args) => meteor.publications.get(name).call({ ...as(userId), ready() {}, onStop() {}, added() {}, changed() {}, removed() {}, stop() { ended.push(`${userId} ${name}`) } }, ...args)
  const feeds = [['comments', { slateId: 's1' }], ['messages', { types: ['chat'], slateShareId: 'share-s1' }], ['slateOperationRuns', 'share-s1', { revision: 1 }], ['meter.calls', 'share-s1'], ['collaboration', ['share-s1'], [], 1]]
  for (const who of ['eve', 'fay']) for (const feed of feeds) await stay(who, ...feed)
  mock.timers.setTime(START + ARRIVAL_DAYS * DAY - 1)
  await regularPass.look()
  assert.deepEqual(ended, [])
  mock.timers.setTime(START + ARRIVAL_DAYS * DAY + 60_000)
  await regularPass.look()
  assert.deepEqual(ended.sort(), feeds.map(([name]) => `eve ${name}`).sort(), 'and nobody else is asked to leave')
  regularPass.stop()
})
