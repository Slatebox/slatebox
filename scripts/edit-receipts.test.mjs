// What the server keeps of an agent's saved edit (slateOperationRuns): it goes with its slate at every door a slate is deleted
// for good by, and its words live as long as undo and a request sent again need them, three days (server/edit-receipts.mjs).
// The app's own methods and actions over the in-memory database (meteor-stubs.mjs).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/edit-receipts.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { keepTokens } from './token-rows.mjs'

meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
const appDir = fileURLToPath(new URL('../web/app', import.meta.url))
process.chdir(appDir)
const { Accounts } = await import('meteor/accounts-base')
Accounts.createUserAsync = async () => 'made'
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => ({ refundedCents: 0 }) })
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/users.js')
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/publications.js')
await import('../web/app/server/methods/slates.js')
const { registry } = await import('../web/app/server/actions/mount.js')
const { rosters } = await import('../web/app/server/roster/meteor.js')
await import('../web/app/server/learn/meteor.js')
;(await import('../web/app/server/learn/student-certificates.mjs')).setCertificateEraser(async () => {})
const { trash } = await import('../web/app/server/trash/meteor.js')
const { db } = meteor

const SECRET = /quokka|zanzibar/i
const DAY = 864e5
const quiet = async (fn) => { const { log, error, warn } = console; console.log = console.error = console.warn = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn }) } }
const node = (id, text, x) => ({ options: { id, text, xPos: x, yPos: 0, width: 200, height: 80, vectorPath: 'rectangle' }, relationships: { associations: [] } })
const person = async (_id, more = {}) => { await db.users.insertOne({ _id, createdAt: new Date(0), profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }], ...more }); await keepTokens(db, agent(_id)) }
const slate = (_id, userId, more = {}) => db.slates.insertOne({ _id, shareId: `s-${_id}`, userId, revision: 1, options: { id: _id, name: _id, isPrivate: true }, nodes: [node('kept', 'Fine', 0), node('out', 'Quokka sales in Zanzibar', 300)], ...more })
const agent = (userId) => ({ kind: 'agent', userId, tokenId: `token-${userId}`, tokenName: 'Slatebox', builtin: 'slatebox', scopes: ['slates:read', 'slates:write', 'slates:delete'] })
let keys = 0
const run = (principal, id, input) => quiet(() => registry.run(typeof principal === 'string' ? { kind: 'person', userId: principal, scopes: ['slates:read', 'slates:write', 'slates:delete'] } : principal, id, input, { surface: 'http', idempotencyKey: `k-${(keys += 1)}` }))
const revisionOf = async (of) => (await db.slates.findOne({ _id: of })).revision
/** An agent takes the note away, as its own saved edit. */
const takeAway = async (of, userId, ...operations) => run(agent(userId), 'slates.applyOperations', { shareId: `s-${of}`, mode: 'save', expectedRevision: await revisionOf(of),
  plan: { message: 'Done.', operations: operations.length ? operations : [{ kind: 'delete_nodes', target: { ids: ['out'] } }] } })
const receipts = (query = {}) => db.slateOperationRuns.find(query).toArray()
const words = async (query) => JSON.stringify(await receipts(query))
/** The receipts as they lie this many days later. */
const later = async (days) => {
  for (const row of await receipts()) await db.slateOperationRuns.updateOne({ _id: row._id }, { $set: Object.fromEntries(Object.entries({ createdAt: Number(new Date(row.createdAt)) - days * DAY, wordsUntil: row.wordsUntil && new Date(Number(row.wordsUntil) - days * DAY), expiresAt: new Date(Number(row.expiresAt) - days * DAY) }).filter(([, value]) => value)) })
}
const sweep = async () => (await import('../web/app/server/edit-receipts-meteor.js')).editReceipts.sweep()
const saved = (answer) => assert.ok(!(answer.body ?? answer).suggestion, JSON.stringify(answer))

beforeEach(() => meteor.resetDb())

test('a slate deleted: its receipts wait with it in the trash, and go with it for good; another slate\'s stay', async () => {
  await person('ann'); await slate('plan', 'ann'); await slate('other', 'ann')
  saved(await takeAway('plan', 'ann')); saved(await takeAway('other', 'ann'))
  assert.match(await words({ slateId: 'plan' }), SECRET, 'what its undo puts back')
  await run('ann', 'slates.delete', { shareId: 's-plan' })
  assert.equal((await receipts({ slateId: 'plan' })).length, 1, 'it can still come back')
  await run('ann', 'trash.purge', { shareId: 's-plan' })
  assert.deepEqual((await receipts()).map((row) => row.slateId), ['other'])
})

test('thirty days in the trash: gone with the slate', async () => {
  await person('ann'); await slate('plan', 'ann')
  saved(await takeAway('plan', 'ann'))
  await run('ann', 'slates.delete', { shareId: 's-plan' })
  await db.slateTrash.updateMany({}, { $set: { trashedAt: new Date(Date.now() - 40 * DAY), purgeAt: new Date(Date.now() - 10 * DAY) } })
  await quiet(() => trash.sweep(50, { onFailure: (error) => { throw error } }))
  assert.equal(await db.slateTrash.findOne({ _id: 'plan' }), null)
  assert.deepEqual(await receipts(), [])
})

test('an account deleted: what other people\'s agents did on its slates goes too, and what its own did elsewhere', async () => {
  await person('ann'); await person('kim')
  await slate('anns', 'ann'); await slate('kims', 'kim')
  saved(await takeAway('anns', 'ann')); saved(await takeAway('kims', 'kim'))
  await db.slateOperationRuns.updateMany({ slateId: 'anns' }, { $set: { userId: 'kim', tokenId: 'token-kim' } }) // (kim's agent did, let in by ann)
  assert.equal((await receipts({ slateId: 'anns', userId: 'kim' })).length, 1)
  assert.equal(await quiet(() => meteor.call('users.delete', { userId: 'ann', connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {} } })), true)
  assert.deepEqual((await receipts()).map((row) => row.slateId), ['kims'])
})

test('a team deleted: what agents did on its slates goes', async () => {
  await person('ann', { orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true, via: 'invite' }] })
  await db.organizations.insertOne({ _id: 'T', name: 'T', ownerId: 'ann' }); await db.permissions.insertOne({ _id: 'p', userId: 'ann', orgId: 'T', claimId: 'admin' })
  await slate('teams', 'ann', { orgId: 'T' }); await slate('own', 'ann')
  saved(await takeAway('teams', 'ann')); saved(await takeAway('own', 'ann'))
  await quiet(() => meteor.call('organizations.deleteTeam', { userId: 'ann', connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {} } }, 'T'))
  assert.equal(await db.slates.findOne({ _id: 'teams' }), null)
  assert.deepEqual((await receipts()).map((row) => row.slateId), ['own'])
})

test('a class ended: what agents did on its students\' slates goes with them', async () => {
  const teacher = { kind: 'person', userId: 'teacher' }
  await db.organizations.insertOne({ _id: 'A', name: 'A', createdByUserId: 'teacher' })
  await person('teacher', { orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }] })
  await quiet(() => rosters.createClass(teacher, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: '13+' }))
  const row = await db.rosterClasses.findOne({}), [one] = await db.rosterIdentities.find({ role: 'student' }).toArray()
  await person(one.userId, { orgId: row.orgId, teams: [{ orgId: row.orgId, via: 'roster' }], classroom: { student: true, connectionId: row.connectionId, externalId: one.externalId } })
  await slate('mayas', one.userId, { orgId: row.orgId, projectId: row.projectId })
  await db.slateOperationRuns.insertOne({ _id: 'r', userId: 'teacher', tokenId: 't', slateId: 'mayas', slateShareId: 's-mayas', revision: 2, plan: { message: 'x', operations: [] }, userMessage: 'quokka', createdAt: Date.now(), expiresAt: new Date(Date.now() + DAY) })
  const said = await quiet(() => rosters.classEnding(teacher, row._id))
  await quiet(() => rosters.endClass(teacher, { classId: row._id, name: said.name, key: said.key }))
  const long = new Date(Date.now() - 40 * DAY)
  await db.rosterClasses.updateMany({}, { $set: { archivedAt: long } }); await db.rosterIdentities.updateMany({ role: 'student' }, { $set: { archivedAt: long } })
  await quiet(() => rosters.sweep())
  assert.equal(await db.slates.findOne({ _id: 'mayas' }), null)
  assert.deepEqual(await receipts(), [])
})

test('undo for three days; then it says that it is too late, and changes nothing', async () => {
  await person('ann'); await slate('plan', 'ann')
  const undo = () => run(agent('ann'), 'slates.undo', { shareId: 's-plan' }), redo = () => run(agent('ann'), 'slates.redo', { shareId: 's-plan' })
  saved(await takeAway('plan', 'ann'))
  await later(2.9)
  await undo()
  assert.ok((await db.slates.findOne({ _id: 'plan' })).nodes.some((one) => one.options.id === 'out'))
  await redo()
  await later(0.2)
  const revision = await revisionOf('plan')
  for (const swept of [false, true]) {
    if (swept) await sweep()
    await assert.rejects(undo(), (error) => error.status === 409 && error.code === 'nothing_to_undo' && /more than three days ago/.test(error.message), `swept: ${swept}`)
    assert.equal(await revisionOf('plan'), revision)
  }
})

test('an undo that can not be made again after three days says so', async () => {
  await person('ann'); await slate('plan', 'ann')
  saved(await takeAway('plan', 'ann'))
  await run(agent('ann'), 'slates.undo', { shareId: 's-plan' })
  await later(3.1)
  await assert.rejects(run(agent('ann'), 'slates.redo', { shareId: 's-plan' }), (error) => error.code === 'nothing_to_redo' && /more than three days ago/.test(error.message))
})

const board = () => ({ version: 1, title: 'Trip', lanes: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }], cards: [{ id: 'hill', label: 'Quokka hill', laneId: 'todo' }] })
const onBoard = async (operation, key) => registry.run(agent('ann'), 'slates.applyOperations', { shareId: 's-plan', mode: 'save', plan: { message: 'Quokka move', operations: [operation] } }, { surface: 'http', idempotencyKey: key })

test('after three days a receipt holds ids and no word: an edit, its undo, a board\'s change, a slate and a component made', async () => {
  await person('ann'); await slate('plan', 'ann', { creative: { revision: 1, model: { version: 1, kind: 'workshop', workshop: board() } } })
  await takeAway('plan', 'ann')
  await run(agent('ann'), 'slates.undo', { shareId: 's-plan' })
  const moved = await quiet(() => onBoard({ kind: 'move_workshop_card', cardId: 'hill', laneId: 'done', expectedRevision: 1 }, 'move-1'))
  const receiptId = (moved.body ?? moved).receiptId
  assert.ok(receiptId)
  const added = await run(agent('ann'), 'slates.applyOperations', { shareId: 's-plan', mode: 'save', plan: { message: 'Quokka board', operations: [{ kind: 'add_component', component: 'retro', expectedRevision: await revisionOf('plan') }] } })
  assert.equal((added.body ?? added).ok, true)
  await run(agent('ann'), 'slates.create', { kind: 'diagram', brief: 'Quokka report -> Zanzibar response' })
  const before = await receipts()
  assert.equal(before.length, 5)
  assert.ok(before.every((row) => Math.abs(row.wordsUntil - new Date(row.createdAt) - 3 * DAY) < 1000), 'each says until when')
  await sweep()
  assert.deepEqual(await receipts(), before, 'not before')
  await later(3.1)
  await sweep()
  const after = await receipts()
  assert.doesNotMatch(JSON.stringify(after), SECRET)
  const same = ['_id', 'userId', 'tokenId', 'slateId', 'slateShareId', 'idempotencyKey', 'revision', 'workshopFingerprint', 'createMapFingerprint']
  for (const [i, row] of after.entries()) for (const key of same) assert.deepEqual(row[key], before[i][key], key)
  assert.ok(after.every((row) => row.wordsGone === true && !('wordsUntil' in row) && !('plan' in row)))
  await sweep()
  assert.deepEqual(await receipts(), after)
  // taken back too late, by the agent
  await assert.rejects(quiet(() => onBoard({ kind: 'undo_workshop_edit', boardId: 'main', receiptId, expectedRevision: 2 }, 'undo-1')), /more than three days ago/)
})

test('a request sent again after that is not done twice, and not answered with old words', async () => {
  const { createWorkshopOperations } = await import('../web/app/server/workshop-operation-api.mjs'), { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
  await person('ann'); await slate('plan', 'ann', { creative: { revision: 1, model: { version: 1, kind: 'workshop', workshop: board() } } })
  const again = createWorkshopOperations({ slates: db.slates, runs: db.slateOperationRuns, saveCore: createSlateSaveCore({ slates: db.slates, events: { insertOne: async () => {} } }), withTransaction: (fn) => fn({}) })
  const ask = async (more) => again({ slate: await db.slates.findOne({ _id: 'plan' }), token: { _id: 't', userId: 'ann', name: 'Claude' }, key: 'one', plan: { message: 'Move', operations: [{ kind: 'move_workshop_card', cardId: 'hill', laneId: 'done', expectedRevision: 1, ...more }] } })
  assert.equal((await ask()).status, 201)
  assert.equal((await ask()).status, 200, 'the same answer')
  await later(3.1)
  for (const swept of [false, true]) {
    if (swept) await sweep()
    await assert.rejects(ask(), (error) => error.status === 409 && error.code === 'idempotency_conflict' && /was carried out more than three days ago/.test(error.message) && !SECRET.test(JSON.stringify(error)))
  }
  assert.equal((await db.slates.findOne({ _id: 'plan' })).creative.revision, 2)
})

test('a slate made under a key and deleted for good is not made again by the same request, a day later or a month', async () => {
  await person('ann')
  const make = async (key = 'once') => { await db.apiIdempotencyRecords.deleteMany({}); return quiet(() => registry.run(agent('ann'), 'slates.create', { kind: 'diagram', brief: 'Quokka report -> Zanzibar response' }, { surface: 'http', idempotencyKey: key })) }
  const unavailable = (error) => error.status === 410 && error.code === 'slate_unavailable'
  const { shareId } = (await make()).body
  await run('ann', 'slates.delete', { shareId })
  await assert.rejects(make(), unavailable, 'in the trash')
  await run('ann', 'trash.purge', { shareId })
  assert.deepEqual(await receipts(), [])
  await assert.rejects(make(), unavailable, 'gone for good')
  // a purge done twice (its server stopped part way) forgets nothing
  const { deletedSlates } = await import('../web/app/server/deleted-slates/meteor.js')
  await deletedSlates.record(await db.deletedSlates.find({}).toArray())
  await assert.rejects(make(), unavailable)
  assert.equal(await db.slates.count({}), 0)
  assert.doesNotMatch(JSON.stringify(await db.deletedSlates.find({}).toArray()), /once|token-ann|quokka/i, 'neither the key nor a word is kept')
  assert.ok((await make('another')).body.shareId)
})

test('an edit saved while its slate is being deleted for good leaves no receipt; one whose slate is there or in the trash does', async () => {
  await person('ann'); await slate('plan', 'ann'); await slate('waits', 'ann'); await slate('here', 'ann')
  const { deletedSlates, deleteSlatesForGood } = await import('../web/app/server/deleted-slates/meteor.js')
  const real = db.slateOperationRuns.insertOne
  // (what happens to the slate between the save and its receipt)
  const meanwhile = async (of, happens) => { db.slateOperationRuns.insertOne = async (row) => { await happens(); return real(row) }; try { return await takeAway(of, 'ann') } finally { db.slateOperationRuns.insertOne = real } }
  saved(await meanwhile('plan', () => deleteSlatesForGood({ _id: 'plan' })))
  saved(await meanwhile('waits', () => run('ann', 'slates.delete', { shareId: 's-waits' })))
  saved(await meanwhile('here', async () => {}))
  assert.deepEqual((await receipts()).map((row) => row.slateId).sort(), ['here', 'waits'])
  assert.equal(await deletedSlates.holds({ id: 'plan' }), true)
  // the look itself fails: the edit is saved all the same
  await slate('two', 'ann')
  const { findOne } = db.deletedSlates
  db.deletedSlates.findOne = async () => { throw new Error('away') }
  try { saved(await meanwhile('two', () => db.slates.deleteOne({ _id: 'two' }))) } finally { db.deletedSlates.findOne = findOne }
  assert.equal((await receipts({ slateId: 'two' })).length, 1)
})

test('a slate put back from the trash while the look runs keeps its receipt', async () => {
  const { createReceiptCheck } = await import('../web/app/server/edit-receipts.mjs')
  let back = false; const gone = []
  const look = (returns) => createReceiptCheck({
    slates: { findOne: async () => (back ? { _id: 'plan' } : null) },
    trash: { findOne: async () => { back = returns; return null } }, // (asked just after it left the trash)
    runs: { deleteMany: async (query) => { gone.push(query) } },
    recorded: async () => false,
  })
  assert.equal(await look(true)('plan'), false)
  assert.deepEqual(gone, [])
  back = false
  assert.equal(await look(false)('plan'), true)
  assert.deepEqual(gone, [{ slateId: 'plan' }])
})

test('the same for a slate made and a component added; a person\'s Undo of a board\'s change says that it is too late', async () => {
  await person('ann'); await slate('plan', 'ann', { creative: { revision: 1, model: { version: 1, kind: 'workshop', workshop: board() } } })
  const again = (id, input, key) => async () => { await db.apiIdempotencyRecords.deleteMany({}); return quiet(async () => registry.run(agent('ann'), id, typeof input === 'function' ? await input() : input, { surface: 'http', idempotencyKey: key })) }
  const make = again('slates.create', { kind: 'diagram', brief: 'Quokka report -> Zanzibar response' }, 'make')
  const add = again('slates.applyOperations', async () => ({ shareId: 's-plan', mode: 'save', plan: { message: 'Quokka board', operations: [{ kind: 'add_component', component: 'retro', expectedRevision: await revisionOf('plan') }] } }), 'add')
  const made = await make(); await add()
  assert.deepEqual((await make()).body, made.body, 'the same answer')
  const moved = await quiet(() => onBoard({ kind: 'move_workshop_card', boardId: 'main', cardId: 'hill', laneId: 'done', expectedRevision: 1 }, 'move-2')), { receiptId } = moved.body ?? moved
  const slates = await db.slates.count({}), revision = await revisionOf('plan')
  await later(3.1)
  await import('../web/app/server/methods/agent-board-moves.js')
  for (const swept of [false, true]) {
    if (swept) await sweep()
    await assert.rejects(make(), (error) => error.code === 'idempotency_conflict' && error.message.includes(`/canvas/${made.body.shareId}`) && !SECRET.test(error.message))
    await assert.rejects(add(), /carried out more than three days ago/)
    await assert.rejects(quiet(() => meteor.call('agentBoardMoves.undo', { userId: 'ann' }, 's-plan', receiptId)), (error) => error.error === 'nothing_to_undo' && /too late/.test(error.reason))
  }
  assert.deepEqual([await db.slates.count({}), await revisionOf('plan')], [slates, revision])
})

test('a page that missed an edit whose words are gone is told to open the slate again; one that has it is not', async () => {
  await person('ann'); await slate('plan', 'ann')
  saved(await takeAway('plan', 'ann', { kind: 'update_nodes', target: { ids: ['kept'] }, changes: { text: 'Better' } }))
  const feed = (revision) => quiet(() => meteor.subscribe('slateOperationRuns', { userId: 'ann', connection: { id: 'c', clientAddress: '127.0.0.1' } }, 's-plan', revision))
  const now = await revisionOf('plan')
  assert.equal((await feed({ revision: now - 1 })).docs.length, 1)
  await later(3.1); await sweep()
  await assert.rejects(feed({ revision: now - 1 }), (error) => error.error === 'opened-before' && error.details.behind === true)
  assert.deepEqual((await feed({ revision: now })).docs, [])
  // whoever only reads it: told so too, once they opened it anew
  await db.slates.updateOne({ _id: 'plan' }, { $set: { 'options.isPublic': true, 'options.isPrivate': false } })
  const as = { userId: null, connection: { id: 'r', clientAddress: '127.0.0.1' } }, page = 'page-one-of-this-test'
  const { opening } = await quiet(() => meteor.call('slates.open', as, { shareId: 's-plan', page }))
  const reads = (revision) => quiet(() => meteor.subscribe('slateOperationRuns', as, 's-plan', { revision }, { page, opening }))
  await assert.rejects(reads(now - 1), (error) => error.details?.behind === true)
  assert.deepEqual((await reads(now)).docs, [])
})

test('one server for all looks every hour, by an index, and takes out as many as there are', async () => {
  const at = Date.now() - 4 * DAY
  await db.slateOperationRuns.insertMany(Array.from({ length: 450 }, (_, i) => ({ _id: `r${i}`, slateId: 'plan', slateShareId: 's-plan', revision: i, plan: { message: 'quokka', operations: [] }, createdAt: at, wordsUntil: new Date(at + 3 * DAY) })))
  // one from before a receipt said until when: left as it is
  await db.slateOperationRuns.insertOne({ _id: 'earlier', slateId: 'plan', slateShareId: 's-plan', revision: 1, plan: { message: 'as it was', operations: [] }, createdAt: at })
  assert.equal(await sweep(), 450)
  assert.equal((await receipts({ wordsGone: true })).length, 450)
  assert.doesNotMatch(await words(), SECRET)
  assert.equal((await receipts({ _id: 'earlier' }))[0].plan.message, 'as it was')
  const indexes = [...(await import('../web/app/server/indexes/slate-api.mjs')).default, ...(await import('../web/app/server/indexes/sweeps.mjs')).default].filter(([name]) => name === 'slateOperationRuns').map(([, keys]) => Object.keys(keys)[0])
  for (const field of ['wordsUntil', 'slateId']) assert.ok(indexes.includes(field), field)
  assert.match(readFileSync(join(appDir, 'server/main.js'), 'utf8'), /^import '\.\/edit-receipts-meteor'$/m)
})

test('everything that keeps a receipt says until when its words stay', () => {
  const files = (dir) => readdirSync(dir).flatMap((name) => { const path = join(dir, name); return name === 'node_modules' || name.startsWith('.') ? [] : statSync(path).isDirectory() ? files(path) : /\.m?js$/.test(name) ? [path] : [] })
  // (other things are called runs too: a receipt names the slate's share id)
  const wrong = [...files(join(appDir, 'server')), ...files(fileURLToPath(new URL('../enterprise/server', import.meta.url)))].filter((path) => {
    const text = readFileSync(path, 'utf8'), writes = text.match(/(?:operationRuns|bubbleRuns|SlateOperationRuns)\??\.insert(?:One|Async|Many)\(|await runs\.insertOne\(/g)?.length ?? 0
    return /slateShareId/.test(text) && (writes > 0 && (text.match(/\.\.\.runKept\(/g)?.length ?? 0) < writes)
  })
  assert.deepEqual(wrong, [])
})
