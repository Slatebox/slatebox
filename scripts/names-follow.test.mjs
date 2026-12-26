// A page left open follows its person: when they leave the slate's team, join it, or their role in it changes, every live
// list that carries people's names tells them again, lines already on the page too (server/common/names-follow.mjs).
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/learn/in-flight', {})
// the lists only: not the actions, runs and models behind them
const nothing = new Proxy(() => nothing, { get: (_t, key) => ({ then: undefined, map: () => [], [Symbol.toPrimitive]: () => '', [Symbol.iterator]: () => [][Symbol.iterator]() }[key] ?? (key === 'then' || typeof key === 'symbol' ? undefined : nothing)) })
const stand = (...names) => Object.fromEntries(names.map((name) => [name, nothing]))
meteor.mock('server/actions/mount', stand('deps', 'exec', 'idempotency', 'limiter'))
meteor.mock('server/exec/meteor', stand('createMeteorExec', 'readSlateByShareId'))
meteor.mock('server/exec/conversation', stand('aiQualifies', 'createCanvasConversation', 'sessionAuthorization'))
meteor.mock('server/methods/canvas-conversation', stand('modelFor'))
meteor.mock('server/metering/meteor', stand('canStartAI'))
await import('../web/app/server/publications.js')
await import('../web/app/server/agents/meteor.js')
const { db } = meteor

const SLATE = { _id: 'slate-t', shareId: 'share-t', userId: 'olu', orgId: 'team9', options: { name: 'Team plan', isPublic: true } }
const IN = [{ orgId: 'team2' }, { orgId: 'team9' }]
const OUT = [{ orgId: 'team2' }]
const at = new Date()
beforeEach(async () => {
  meteor.resetDb()
  await db.slates.insertOne(SLATE)
  await db.slateAccess.insertMany([
    { _id: 'by-link', slateId: 'slate-t', type: 'public', owningUserId: 'olu', userId: null, slateAccessPermissionId: 'EDIT', accessKey: 'k' },
    { _id: 'by-name', slateId: 'slate-t', type: 'private', owningUserId: 'olu', userId: 'two', slateAccessPermissionId: 'EDIT', accessKey: 'k2' },
  ])
  await db.users.insertMany([
    { _id: 'olu', orgId: 'team9', profile: { firstName: 'Olu', lastName: 'Owner' } },
    { _id: 'two', orgId: 'team2', teams: IN, profile: { firstName: 'Tia', lastName: 'Two' } },
    { _id: 'hush', orgId: 'team9', emails: [{ address: 'hush.hush@school.example' }] },
  ])
  await db.comments.insertMany([
    { _id: 'c1', slateId: 'slate-t', nodeId: 'n', createdByUserId: 'hush', createdByUserName: 'hush.hush', text: 'one', timestamp: 1 },
    { _id: 'c2', slateId: 'slate-t', nodeId: 'n', createdByUserId: 'olu', createdByUserName: 'Olu Owner', text: 'ask @[hush.hush](hush)', timestamp: 2 },
    { _id: 'c3', slateId: 'slate-t', nodeId: 'n', createdByUserId: 'two', createdByUserName: 'Tia Two', text: 'mine, for @[hush.hush](hush)', timestamp: 3 },
  ])
  await db.messages.insertOne({ _id: 'm1', type: 'chat', slateShareId: 'share-t', userId: 'hush', author: 'hush.hush', text: 'hi', timestamp: 1 })
  await db.agentTasks.insertOne({ _id: 't1', slateId: 'slate-t', status: 'submitted', text: 'Sort', assignee: 'any', askedBy: { userId: 'hush', label: 'hush.hush' }, log: [{ by: 'hush.hush', userId: 'hush', at }], createdAt: at, updatedAt: at })
  await db.agentSuggestions.insertOne({ _id: 's1', slateId: 'slate-t', ownerId: 'hush', label: "hush.hush's agent", initial: 'h', origin: 'visiting', status: 'waiting', items: [], createdAt: at, updatedAt: at })
  await db.slateOperationRuns.insertOne({ _id: 'r1', slateShareId: 'share-t', revision: 1, createdAt: 10, plan: { message: "Kept a note from hush.hush's agent", operations: [] } })
})

const LISTS = {
  comments: ['comments', { slateId: 'slate-t' }],
  chat: ['messages', { types: ['chat'], slateShareId: 'share-t' }],
  'agent tasks': ['agentTasks.forSlate', 'share-t'],
  suggestions: ['agentSuggestions.forSlate', 'share-t'],
}
// the rows are shared between open pages (nonMutatingCallbacks): a reading that changed one would fail here
const freeze = (value) => { if (value && typeof value === 'object' && !(value instanceof Date)) { Object.freeze(value); Object.values(value).forEach(freeze) } return value }
const open = async (list) => { const opened = await meteor.subscribe(LISTS[list][0], { userId: 'two' }, LISTS[list][1]); await meteor.notice(); return opened }
const move = async (set) => { await db.users.updateOne({ _id: 'two' }, { $set: set }); await meteor.notice() }
const others = (page) => JSON.stringify([...page.values()].filter((row) => row._id !== 'c3'))

for (const list of Object.keys(LISTS)) {
  test(`${list}: a page left open follows its person's place in the team, every line of it`, async () => {
    const { page, stop } = await open(list)
    assert.match(others(page), /hush\.hush/, 'in the team: as it is stored')
    const size = page.size
    await move({ teams: OUT })
    assert.doesNotMatch(others(page), /hush\.hush/, 'left')
    assert.equal(page.size, size, 'the same lines')
    await move({ teams: IN })
    assert.match(others(page), /hush\.hush/, 'back')
    // a narrow role, or an account turned off, is outside too
    for (const set of [{ teams: [{ orgId: 'team2' }, { orgId: 'team9', role: 'coteacher' }] }, { teams: IN, classroom: { student: true } }]) {
      await move(set)
      assert.doesNotMatch(others(page), /hush\.hush/, JSON.stringify(set))
    }
    stop()
  })
}

test('comments: a new line reads as the lines beside it, and their own words stay as they wrote them', async () => {
  const { page, stop } = await open('comments')
  await db.users.updateOne({ _id: 'two' }, { $set: { teams: OUT } })
  await db.comments.insertOne({ _id: 'c4', slateId: 'slate-t', nodeId: 'n', createdByUserId: 'hush', createdByUserName: 'hush.hush', text: 'two', timestamp: 4 })
  await meteor.notice()
  assert.deepEqual([...page.values()].map((row) => [row._id, row.createdByUserName, row.text]).sort(), [
    ['c1', 'Teammate', 'one'], ['c2', 'Olu Owner', 'ask @[Teammate](hush)'], ['c3', 'Tia Two', 'mine, for @[hush.hush](hush)'], ['c4', 'Teammate', 'two'],
  ])
  stop()
})

test('an edit reads as the page does when it arrives', async () => {
  const { page, stop } = await meteor.subscribe('slateOperationRuns', { userId: 'two' }, 'share-t', 0)
  assert.match(page.get('r1').plan.message, /hush/)
  await move({ teams: OUT })
  await db.slateOperationRuns.insertOne({ _id: 'r2', slateShareId: 'share-t', revision: 2, createdAt: 20, plan: { message: "Kept a note from hush.hush's agent", operations: [] } })
  await meteor.notice()
  assert.equal(page.get('r2').plan.message, 'Saved on the slate.')
  stop()
})

test('a page left open follows its slate to another team', async () => {
  const { page, stop } = await open('comments')
  assert.match(others(page), /hush\.hush/)
  await db.slates.updateOne({ _id: 'slate-t' }, { $set: { orgId: 'team5' } })
  await meteor.notice()
  assert.doesNotMatch(others(page), /hush\.hush/)
  stop()
})

test('the rows an observer gives are shared, so nothing here changes one', async () => {
  const { publishShownComments } = await import('../web/app/server/common/outside-names.mjs')
  const { chatReader, commentsReader, tasksReader } = await import('../web/app/server/common/outside-names-meteor.js')
  const { publicTask } = await import('../web/app/server/agents/agentTasks.mjs')
  for (const [name, reader, fieldsOf] of [['comments', commentsReader], ['messages', chatReader], ['agentTasks', tasksReader, async (doc, asRead) => publicTask(asRead ? (await asRead([doc]))[0] : doc)]]) {
    const rows = await db[name].find({}).toArray(), sent = []
    let options, tell
    await publishShownComments({ userId: 'two', added: (_c, id) => sent.push(id), changed: (_c, id) => sent.push(`~${id}`), removed() {}, ready() {}, onStop() {} }, {
      name, fieldsOf, shown: reader.outside(SLATE, 'two'),
      cursor: { fetchAsync: async () => rows.map((row) => freeze(structuredClone(row))), observeChangesAsync: async (callbacks, given) => { options = given; tell = callbacks; for (const { _id, ...fields } of rows) callbacks.added(_id, freeze(structuredClone(fields))); return { stop() {} } } },
    })
    await tell.changed(rows[0]._id, freeze({ text: 'again' }))
    assert.deepEqual([options, sent], [{ nonMutatingCallbacks: true }, [...rows.map((row) => row._id), `~${rows[0]._id}`]], name)
  }
})

test('nothing is followed after the end, and nobody without an account is followed', async () => {
  const before = meteor.observing()
  for (const list of Object.keys(LISTS)) { const { stop } = await open(list); stop() }
  assert.equal(meteor.observing(), before)
  const { followNames } = await import('../web/app/server/common/names-follow.mjs')
  const names = await followNames({ userId: null, onStop() {} }, { slate: SLATE, watchViewer: () => assert.fail('asked'), watchSlate: () => assert.fail('asked') })
  assert.equal(names.team(), false)
})

test('a line is read again when the reading changed while it was prepared', async () => {
  const { followNames } = await import('../web/app/server/common/names-follow.mjs')
  let tell, again = 0
  const names = await followNames({ userId: 'two', onStop() {} }, {
    slate: SLATE, outside: () => 'outside', changed: () => { again += 1 },
    watchViewer: async (fn) => { tell = fn; fn({ _id: 'two', teams: IN }); return { stop() {} } }, watchSlate: async () => ({ stop() {} }),
  })
  const sent = []
  let go
  const work = names.read(async (reader) => { if (!reader) await new Promise((resolve) => { go = resolve }); return reader ?? 'team' }, (answer) => sent.push(answer))
  tell({ _id: 'two', teams: OUT })
  go()
  await work
  assert.deepEqual([sent, again], [['outside'], 1])
  tell({ _id: 'two', teams: OUT, orgId: 'team2' }) // the same answer: nothing is told again
  assert.equal(again, 1)
})

test('every publication that reads names follows them: none asks only once, at its start', () => {
  const files = ['../web/app/server/', '../enterprise/server/'].flatMap((dir) => {
    const root = new URL(dir, import.meta.url)
    return readdirSync(root, { recursive: true }).filter((name) => /\.m?js$/.test(name)).map((name) => [name, readFileSync(new URL(name, root), 'utf8')])
  })
  const bodies = files.flatMap(([name, text]) => [...text.matchAll(/^( *)Meteor\.publish\([\s\S]*?^\1\}?\)/gm)].map((m) => [name, m[0]]))
  assert.ok(bodies.length > 40, `${bodies.length} publications found`)
  const ONCE = /\b(?:commentsReader|chatReader|tasksReader|suggestionsReader|firstNamesReader|readsAsTeam|recipeOwnerNames|namesFor|outsideComments|createOutside\w+)\(/
  assert.deepEqual(bodies.filter(([, body]) => ONCE.test(body)).map(([name, body]) => `${name}: ${body.split('\n')[0]}`), [])
  // and each list that has names
  const following = bodies.filter(([, body]) => /\bfollow(?:Reader|RecipeOwners)\(/.test(body)).map(([, body]) => /'[^']+'|publications\.\w+/.exec(body)[0]).sort()
  assert.deepEqual(following, ["'agentBoardMoves'", "'agentPresence.forSlate'", "'agentSuggestions.forSlate'", "'agentTasks.forSlate'", "'connectors.forSlate'", "'recipes.forProject'", 'publications.comments', 'publications.messages', 'publications.slateOperationRuns'])
})
