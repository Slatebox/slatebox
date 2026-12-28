// What a copy of a slate holds: everything for whoever may edit it, and for anyone else what a reader of it is given, by
// every way of copying one (its page, an agent, the API, into a project, from its talk; the library for a student account).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/copy-for-reader.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { after, beforeEach, test } from 'node:test'
import express from 'express'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import * as mcpTypes from '@modelcontextprotocol/sdk/types.js'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { meteor } from './meteor-stubs.mjs'
import { makeLibrary } from './library-test-stores.mjs'
import { CHILD_PATH, RUN_ENTRY, memoryCollection } from './exec-test-world.mjs'
import { createExecSystem, gatedRegistry } from '../web/app/server/exec/system.mjs'
const runnerSaid = []
const createMeteorExec = (given) => createExecSystem({
  ...given, readSlate: (shareId) => db.slates.findOne({ shareId }), audienceOf: async () => 'private', childPath: CHILD_PATH, runEntry: RUN_ENTRY, log: (line) => runnerSaid.push(String(line)),
  collections: { runs: memoryCollection(), confirmations: memoryCollection(), locks: memoryCollection() },
})
meteor.mock('server/exec/meteor', { createMeteorExec, ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
import { tellOfCopy } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'
await import('../web/app/server/attestations/meteor.js')
await meteor.startup()
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/presentations.js')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop())
const { registry, exec } = await import('../web/app/server/actions/mount.js')
after(() => exec.pool.close())
const { mountHttp } = await import('../web/app/server/actions/http.mjs')
const { renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
const { principalFromToken } = await import('../web/app/server/actions/principal.mjs')
const { mountMcp } = await import('../web/app/server/mcp/endpoint.mjs')
const { default: tokens } = await import('../web/app/server/api-token-auth.mjs')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { default: copySlate } = await import('../web/app/server/actions/slate-copy.mjs')
const { LEFT_OUT_OF_COPY, leftOutWords } = await import('../web/app/imports/api/common/copy-left-out.mjs')
const { buildQuizBoard } = await import('../web/app/imports/api/common/learn/quiz.mjs')
const { verifyPackage } = await import('../web/app/server/library/package.mjs')
const { OUTLINE_FIELDS, itemOutline } = await import('../web/app/server/seo/library-crawl.mjs')
const { contentForReader } = await import('../web/app/server/library/content-for-reader.mjs')
const { COPY_LEFT_OUT, contentForCopy, slateForCopy } = await import('../web/app/server/common/copy-for-reader.mjs')
const { createCheckCopies } = await import('../web/app/server/learn/check-copy.mjs')
const { waitingNotes } = await import('../web/app/imports/api/common/waiting-notes.mjs')
const { storedSlateLayout } = await import('../web/app/imports/api/common/slate-layout.mjs')
const { courseShellView, courseShellHtml } = await import('../web/app/server/first-load/course-shell.mjs')
const { db } = meteor

const board = (at, rule = {}) => ({
  version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: at }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'], ...rule }] },
})
const HELD = {
  first: (at) => ({ creative: { revision: 1, undo: { was: 'quokka' }, model: { kind: 'workshop', version: 1, workshop: board(at) } } }),
  further: (at) => ({ boards: { b2: { revision: 1, model: { kind: 'workshop', version: 1, workshop: board(at) }, origin: { x: 0, y: 5000 } } } }),
}
const ANSWER = 'Quokka sales tripled after the merger'
const line = (id, childId, text) => ({ id, childId, text, label: text, lineColor: '#333', lineWidth: 2 })
const note = (id, text, x, y, more = {}, associations = []) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80, ...more }, relationships: { associations: associations.map((one) => ({ parentId: id, ...one })) } })
const nodes = () => [note('intro', 'Your turn', 0, 0, {}, [line('l1', 'answer', 'zanzibar line'), line('l2', 'two', 'plain line')]), note('two', 'Second', 300, 0),
  note('answer', ANSWER, 300, 700, {}, [line('l3', 'two', 'zanzibar back')]), note('cap', 'So sales tripled after the merger', 0, 900, { styleRole: 'caption' })]
const tells = (value) => /quokka|zanzibar|tripled|giraffe/i.test(JSON.stringify(value) ?? '')
const SECURITY = { v: 1, notes: { answer: { element: 'boundary', notes: 'giraffe house' }, two: { element: 'process' } }, lines: { l1: { notes: 'giraffe files' } } }
const drawn = (id, text) => `<g data-node-id="${id}"><text>${text}</text></g>`
const talk = (slateShareId, over = {}) => ({
  _id: `talk-${slateShareId}`, slateShareId, userId: 'owner', orgId: 'A', version: 1, isPublished: true, isPublic: true, publishedFor: slateShareId, showNarrative: true, name: ANSWER, description: '',
  viewpoints: [['intro', 'Your turn'], ['answer', ANSWER], ['two', 'Then the second']].map(([id, narrative]) => ({ nodeIds: [id], narrative, duration: 3000 })),
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40">${drawn('intro', 'Your turn')}${drawn('answer', ANSWER)}</svg>`, slateJSON: JSON.stringify({ options: { name: 'Plan' }, nodes: nodes() }),
  imageUrl: 'https://files.slatebox.test/files/present_1.png', updated: 1, timestamp: 1, ...over,
})
const person = (userId, kind = 'person') => ({ kind, userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'projects:read', 'projects:write'] })
async function token(userId) {
  const { token: secret } = await tokens.createApiToken({ userId, name: 'agent', scopes: ['slates:read', 'slates:write', 'projects:read', 'projects:write'] })
  const { token: row } = await tokens.authenticateApiRequest({ headers: { authorization: `Bearer ${secret}` } })
  return { kind: 'agent', userId, tokenId: row._id, tokenName: row.name, scopes: row.scopes }
}
async function seed(held = HELD.first('tray')) {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([member('owner', 'A', { isOrgOwner: true }), member('editor', 'A'), member('student', 'A', { classroom: { student: true } }), member('eve', 'B', { isOrgOwner: true }), { _id: 'gus', isAnonymous: true, profile: {} }])
  await db.projects.insertMany([{ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Launch' }, { _id: 'eves', rootId: 'eves', parentId: null, ownerId: 'eve', orgId: 'B', name: 'Mine' }])
  // open: a public slate; told: one that only its link opens, for viewing, whose talk is public (without that nobody else may copy it); drive: in a project shared by an edit link
  for (const [id, options] of Object.entries({ open: { isPublic: true }, told: { isUnlisted: true }, drive: { isPrivate: true } })) {
    await db.slates.insertOne({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', sharingRevision: 1, revision: 1, nodes: nodes(), options: { id, name: 'Plan', ...options }, nativeCanvasDrawing: true, security: SECURITY, ...structuredClone(held), ...(id === 'drive' && { projectId: 'drive' }) })
    if (id !== 'drive') await db.slatePresentations.insertOne(talk(`share-${id}`))
    if (id === 'told') await db.slateAccess.insertOne({ _id: 'link', slateId: id, type: 'unlisted', userId: null, slateAccessPermissionId: 'READ', accessKey: 'told-link' })
    else await db.slateAccess.insertOne({ _id: `e-${id}`, slateId: id, type: 'private', userId: 'editor', slateAccessPermissionId: 'EDIT', accessKey: `key-${id}` })
  }
}
beforeEach(() => seed())
const run = async (principal, input, options = {}) => {
  const { body } = await registry.run(principal, 'slates.copy', input, { inPage: principal.kind !== 'agent', ...options })
  return { body, slate: await db.slates.findOne({ shareId: body.shareId }), deck: await db.slatePresentations.findOne({ slateShareId: body.shareId }) }
}
const READERS = {
  'a member of another team, from the page': async () => [person('eve'), { shareId: 'share-open' }],
  'a guest, from the page': async () => [person('gus', 'guest'), { shareId: 'share-open' }],
  'a student, from the page': async () => [person('student'), { shareId: 'share-open' }],
  'an agent, by a token (the API, MCP, exec)': async () => [await token('eve'), { shareId: 'share-open' }],
  'into a project of their own': async () => [person('eve'), { shareId: 'share-open', projectId: 'eves', name: 'Mine' }],
  'a viewer, for its public talk': async () => [person('eve'), { shareId: 'share-told' }],
  'a guest who views it, for its public talk': async () => [person('gus', 'guest'), { shareId: 'share-told' }],
}

test('whoever may only read a slate copies what a reader is given, and is told', async () => {
  for (const held of Object.values(HELD)) for (const [who, ask] of Object.entries(READERS)) {
    await seed(held('tray'))
    const [principal, input] = await ask(), before = await db.slates.findOne({ shareId: input.shareId }), talked = await db.slatePresentations.findOne({ slateShareId: input.shareId })
    const { body, slate, deck } = await run(principal, input).catch((error) => { throw new Error(`${who}: ${error.message}`, { cause: error }) })
    assert.equal(tells([slate, deck, body]), false, `${who}: ${JSON.stringify([slate, deck]).match(/.{50}(?:quokka|zanzibar|tripled|giraffe).{20}/i)?.[0]}`)
    assert.deepEqual(slate.nodes.map((one) => [one.options.id, one.options.text]), [['intro', 'Your turn'], ['two', 'Second']], who)
    assert.deepEqual(slate.nodes.flatMap((one) => one.relationships.associations.map(({ id }) => id)), ['l2'], who)
    // the board stays, with nothing left to show, and is one the app can open
    const { workshop } = (slate.creative ?? slate.boards.b2).model
    assert.deepEqual([workshop.cards.map(({ id, laneId }) => [id, laneId]), workshop.quiz.questions.length, workshop.behaviour.rules], [[['chip', 'tray']], 1, []], who)
    assert.equal(waitingNotes(slate).size, 0, who); validateWorkshop(structuredClone(workshop))
    // the talk plays, without the line and without the picture taken with it
    assert.deepEqual(deck.viewpoints.map(({ narrative }) => narrative), ['Your turn', '', 'Then the second'], who)
    assert.equal('imageUrl' in deck, false, who)
    assert.deepEqual(body.warnings, [COPY_LEFT_OUT], who); assert.equal(COPY_LEFT_OUT, 'This slate keeps some notes hidden. Your copy doesn\'t have them.')
    // nothing of the slate or its talk changes
    assert.deepEqual([await db.slates.findOne({ shareId: input.shareId }), await db.slatePresentations.findOne({ slateShareId: input.shareId })], [before, talked], who)
  }
})

// The server as an agent meets it: the REST API, the MCP endpoint and the script runner over the app's own actions.
async function served(t, userId) {
  const app = express(), authenticate = async (req) => principalFromToken(await tokens.authenticateApiRequest(req))
  mountHttp(app, gatedRegistry(registry, exec.gate), { express, authenticate })
  mountMcp(app, { express, sdk: { Server, StreamableHTTPServerTransport, ...mcpTypes }, registry, manifest: exec.manifest, tools: renderExecTool(exec.manifest), authenticate, appOrigin: 'https://app.slatebox.test', version: '1.0' })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve)); t.after(() => new Promise((resolve) => server.close(resolve)))
  const at = `http://127.0.0.1:${server.address().port}`, { token: secret } = await tokens.createApiToken({ userId, name: 'agent', scopes: ['slates:read', 'slates:write'] }), headers = { Authorization: `Bearer ${secret}` }
  const client = new Client({ name: 'copies', version: '1.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${at}/mcp`), { requestInit: { headers } })); t.after(() => client.close())
  return {
    'POST /slates/{shareId}/copy': async (shareId) => (await fetch(`${at}/api/v1/slates/${shareId}/copy`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': `rest-${shareId}-0001` }, body: '{}' })).text(),
    copy_slate: async (shareId) => JSON.stringify(await client.callTool({ name: 'copy_slate', arguments: { shareId } })),
    exec: async (shareId) => JSON.stringify(await client.callTool({ name: 'exec', arguments: { intent: 'Copy a slate', code: `return await slatebox.slates.copy({ shareId: ${JSON.stringify(shareId)} })` } })),
  }
}
test('the REST API, copy_slate and a script each give a reader the reader\'s copy, and an editor all of it', async (t) => {
  for (const [who, held] of [['eve', false], ['editor', true]]) for (const [door, ask] of Object.entries(await served(t, who))) {
    const before = new Set((await db.slates.find({}).toArray()).map(({ _id }) => _id)), said = await ask('share-open')
    const made = (await db.slates.find({}).toArray()).filter(({ _id }) => !before.has(_id)), at = `${who}, ${door}: ${said.slice(0, 400)} ${runnerSaid.join(' ').slice(0, 400)}`
    assert.equal(made.length, 1, at)
    const deck = await db.slatePresentations.findOne({ slateShareId: made[0].shareId })
    assert.deepEqual([made[0].userId, made[0].nodes.length, tells([made[0], deck])], [who, held ? 4 : 2, held], at)
    assert.deepEqual([said.includes(COPY_LEFT_OUT), tells(said)], [!held, false], at)
  }
})

test('whoever may edit the slate copies all of it, and the notes stay hidden there', async () => {
  await projectsCore.share({ ...person('owner') }, 'drive', { link: 'editor' })
  const projectKey = (await db.projectAccess.findOne({ projectId: 'drive', kind: 'link' })).accessKey
  const { projectAccess } = await import('../web/app/server/projects/access-meteor.js')
  await projectAccess.arrive({ _id: 'eve', orgId: 'B' }, 'drive', projectKey)
  for (const [who, principal, shareId] of [['owner', person('owner'), 'share-open'], ['editor', person('editor'), 'share-open'], ['an editor\'s agent', await token('editor'), 'share-open'], ['by the project\'s edit link', person('eve'), 'share-drive']]) {
    const { body, slate, deck } = await run(principal, { shareId })
    assert.deepEqual(slate.nodes, nodes(), who); assert.deepEqual([...waitingNotes(slate)], ['answer'], who); assert.deepEqual(slate.security.notes.answer, SECURITY.notes.answer, who)
    if (shareId !== 'share-drive') assert.deepEqual([deck.viewpoints[1].narrative, deck.imageUrl], [ANSWER, talk('x').imageUrl], who)
    assert.deepEqual(body.warnings, principal.kind === 'agent' ? ['This copy also holds notes a board still hides: 1 note stays hidden until its board is answered.'] : undefined, who)
  }
})

test('a copy of a class slate says so for the server alone, and so does a copy of that copy; any other copy does not', async () => {
  const { agentPicturesRefusal, classCopyMark } = await import('../web/app/server/classroom/outside-search-meteor.js')
  const { UNASKED_CLASS_WORDS } = await import('../web/app/server/classroom/outside-search.mjs')
  const copied = async (shareId, principal = person('owner')) => { const { body, slate } = await run(principal, { shareId }); assert.doesNotMatch(JSON.stringify(body), /classCopy/); return slate }
  assert.equal('classCopy' in await copied('share-open'), false)
  // a class slate only by a student's save in the log, only by its project, and only by the mark a deleted student leaves
  const ways = {
    log: async () => db.slateEvents.insertOne({ _id: 'e1', slateId: 'open', revision: 1, actor: { kind: 'person', userId: 'student' } }),
    project: async () => { await db.projects.insertOne({ _id: 'class', rootId: 'class', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Class', roster: { classId: 'c' } }); await db.slates.updateOne({ _id: 'open' }, { $set: { projectId: 'class' } }) },
    mark: async () => db.slates.updateOne({ _id: 'open' }, { $set: { studentTouched: true } }),
  }
  for (const [way, make] of Object.entries(ways)) {
    await seed(); await make()
    const first = await copied('share-open'), second = await copied(first.shareId)
    for (const slate of [first, second]) {
      assert.equal(slate.classCopy, true, way)
      // not the mark that a deleted student leaves, which takes a slate away together with its class (roster/held-slates.mjs)
      assert.equal('studentTouched' in slate, false, way)
      assert.equal(await agentPicturesRefusal({ userId: 'owner', shareId: slate.shareId }), UNASKED_CLASS_WORDS, way)
    }
    // of which class, where that is known
    const mark = { classCopy: true, ...(way === 'project' && { classCopyFrom: ['class'] }) }
    assert.deepEqual([first.classCopyFrom, second.classCopyFrom], [mark.classCopyFrom, mark.classCopyFrom], way)
    assert.deepEqual(await classCopyMark({ shareId: second.shareId }), mark)
    // no page is given it
    const { Slates } = await import('../web/app/imports/api/common/models.js')
    const page = await Slates.findOneAsync({ _id: second._id }); assert.equal(page.shareId, second.shareId); assert.deepEqual(['classCopy' in page, 'classCopyFrom' in page], [false, false])
  }
  // words of a class that is known, and a student's of nobody knows where: the copy names none
  await seed(); await db.slates.updateOne({ _id: 'open' }, { $set: { classCopy: true, classCopyFrom: ['class'], studentTouched: true } })
  const both = await copied('share-open'); assert.deepEqual([both.classCopy, both.classCopyFrom], [true, undefined])
  const { copyDocument } = await import('../web/app/server/actions/slate-copy.mjs')
  assert.equal('classCopyFrom' in copyDocument({ options: {}, classCopyFrom: ['class'] }, { id: 'n', shareId: 'n', user: { _id: 'owner' }, now: 1 }), false)
  assert.deepEqual(await classCopyMark({ shareId: 'nowhere' }), { classCopy: 'unsure' }, 'one that is gone')
  // the new term's copy (rosters.copyForward) is made the same way
  const forward = readFileSync(new URL('../web/app/server/roster/meteor.js', import.meta.url), 'utf8')
  assert.match(forward, /const row = \{ \.\.\.copyDocument\(slateWithoutServerFields\(source\), [^\n]*, \.\.\.\(await classCopyMark\(\{ slateId: source\._id \}\)\) \}\n\s*await slateSaveCore\.create\(\{ row,/)
})

test('a library item made from a class slate marks every copy of it, also once that slate is gone; another item does not', async () => {
  const rows = [{ _id: 'c', shareId: 'c', userId: 'tess', options: { name: 'Volcanoes' }, nodes: [] }, { _id: 'p', shareId: 'p', userId: 'tess', options: { name: 'Plan' }, nodes: [] }]
  const slates = { findOne: async ({ shareId }) => rows.find((row) => row.shareId === shareId) ?? null }
  let classSlates = ['c']
  const lib = makeLibrary({ slates, users: { tess: { name: 'Tess', orgId: 'A' }, bo: { name: 'Bo', orgId: 'B' } }, seed: false, saveCore: { create: async ({ row }) => { rows.push(row); return { created: true, revision: 1 } } },
    classCopyMark: async ({ shareId }) => (classSlates.includes(shareId) ? { classCopy: true } : {}) })
  const send = async (shareId) => (await lib.library.submit(person('tess'), { kind: 'slate', shareId, title: shareId, summary: 'x' })).itemId
  const copy = async (itemId) => { await lib.items.updateOne({ _id: itemId }, { $set: { status: 'published', publishedVersion: 1 } }); const made = await lib.library.fork(person('bo'), { itemId }); assert.doesNotMatch(JSON.stringify(made), /classCopy|fromClassSlate/); return rows.find((row) => row.shareId === made.shareId) }
  const ofClass = await send('c'), other = await send('p')
  assert.equal((await copy(ofClass)).classCopy, true); assert.equal('classCopy' in await copy(other), false)
  classSlates = []
  assert.equal((await copy(ofClass)).classCopy, true, 'the item keeps it')
  // one sent before items kept it is known by its slate, while that is there
  await lib.items.updateOne({ _id: other }, { $unset: { fromClassSlate: '' } })
  classSlates = ['p']; assert.equal((await copy(other)).classCopy, true)
})

test('a smart component made from a class slate: every slate it lands on, by every way of adding it, says so; another one\'s does not', async () => {
  const { agentPicturesRefusal } = await import('../web/app/server/classroom/outside-search-meteor.js')
  const { UNASKED_CLASS_WORDS } = await import('../web/app/server/classroom/outside-search.mjs')
  const cards = { version: 1, title: 'Volcanoes', lanes: [{ id: 'a', label: 'Know' }, { id: 'b', label: 'Ask' }], cards: [{ id: 'c1', label: 'Lava is hot', laneId: 'a' }] }
  const row = (id, more) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', revision: 1, nodes: [], options: { id, name: 'Mine', isPrivate: true }, nativeCanvasDrawing: true, ...more })
  const ask = async (principal, action, input) => { const { body } = await registry.run(principal, action, input, { inPage: true }).catch((error) => { throw new Error(`${action}: ${error.message}`, { cause: error }) }); assert.doesNotMatch(JSON.stringify(body), /classCopy|fromClass/, action); return body }
  const owner = person('owner'), eve = person('eve')
  for (const [ofClass, want] of [[true, UNASKED_CLASS_WORDS], [false, null]]) {
    await seed()
    const why = (shareId, userId = 'owner') => agentPicturesRefusal({ userId, shareId })
    const built = ofClass ? 'build' : 'plain' // (who edited a slate is remembered for a minute)
    await db.slates.insertMany([row(built, { library: { mode: 'build', boardId: 'main' }, creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: cards } } }), row('mine'), row('other', ofClass ? { classCopy: true, classCopyFrom: ['class'] } : {})])
    if (ofClass) await db.slateEvents.insertOne({ _id: 'build:1', slateId: built, revision: 1, actor: { kind: 'person', userId: 'student' } })
    const { itemId } = await ask(owner, 'library.saveDraft', { shareId: `share-${built}`, title: 'Volcanoes', summary: 'What we know' })
    const branched = await ask(owner, 'library.branch', { itemId })
    const ways = {
      'library.branch': branched.shareId,
      'library.fork': (await ask(owner, 'library.fork', { itemId })).shareId,
      'library.fork onto a slate': (assert.equal(await why('share-mine'), null), await ask(owner, 'library.fork', { itemId, targetShareId: 'share-mine' }), 'share-mine'),
      'projects.items.add': (await ask(owner, 'projects.items.add', { projectId: 'drive', itemId })).shareId,
    }
    await registry.run(await token('owner'), 'slates.applyOperations', { shareId: 'share-other', plan: { message: 'Add it', operations: [{ kind: 'add_component', library: { itemId }, expectedRevision: 1 }] } }, { idempotencyKey: 'add-one' })
    ways.add_component = 'share-other'
    // the branch, saved as a component of its own and added again
    const second = await ask(owner, 'library.saveDraft', { shareId: branched.shareId, title: 'Volcanoes, two', summary: 'What we know' })
    ways['a branch of the branch'] = (await ask(owner, 'library.branch', { itemId: second.itemId })).shareId
    // as a file, brought in by somebody of another team
    const draft = await db.libraryItems.findOne({ _id: itemId })
    await db.libraryVersions.insertOne({ _id: `${itemId}:1`, itemId, n: 1, source: 'author', createdAt: new Date(), createdBy: 'owner', meta: { title: draft.title, summary: draft.summary }, content: draft.draft })
    await db.libraryItems.updateOne({ _id: itemId }, { $set: { status: 'published', publishedVersion: 1, versionCount: 1 } })
    const { body: file } = await registry.run(owner, 'packages.get', { itemId }, { inPage: true })
    const brought = await ask(eve, 'packages.import', { package: file })
    ways['a package brought in'] = (await ask(eve, 'library.fork', { itemId: brought.itemId })).shareId
    const said = {}
    for (const [way, shareId] of Object.entries(ways)) {
      const slate = await db.slates.findOne({ shareId }); assert.ok(slate, way)
      said[way] = [await why(shareId, slate.userId), slate.classCopy]; assert.equal(slate.classCopyFrom, undefined, `${way}: of which class, nobody can tell`)
    }
    assert.deepEqual(said, Object.fromEntries(Object.keys(ways).map((way) => [way, [want, ofClass || undefined]])))
    // (a file is anyone's to read: it says only that no pictures are looked for)
    assert.equal(file.item.pictureSearch, ofClass ? 'off' : 'on'); assert.doesNotMatch(JSON.stringify(file), /class|student/i)
    assert.equal(await why(`share-${built}`), want)
  }
})

test('a component sent for review from a builder slate, and items from before items said it', async () => {
  const cards = { version: 1, title: 'Volcanoes', lanes: [{ id: 'a', label: 'Know' }, { id: 'b', label: 'Ask' }], cards: [{ id: 'c1', label: 'Lava is hot', laneId: 'a' }] }
  const owner = { ...person('owner'), scopes: [...person('owner').scopes, 'slates:share'] }
  const ask = async (action, input) => (await registry.run(owner, action, input, { inPage: true })).body
  await db.slates.insertOne({ _id: 'sent', shareId: 'share-sent', userId: 'owner', orgId: 'A', revision: 1, nodes: [], options: { id: 'sent', name: 'Mine', isPrivate: true }, nativeCanvasDrawing: true, library: { mode: 'build', boardId: 'main' }, creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: cards } } })
  const { itemId } = await ask('library.saveDraft', { shareId: 'share-sent', title: 'Volcanoes', summary: 'What we know' })
  const item = () => db.libraryItems.findOne({ _id: itemId })
  const branchMark = async () => (await db.slates.findOne({ shareId: (await ask('library.branch', { itemId })).shareId })).classCopy
  assert.equal((await item()).fromClassSlate, false); assert.equal(await branchMark(), undefined)
  // a student works on it after it was saved: what is sent is the board as it stands
  await db.slates.updateOne({ _id: 'sent' }, { $set: { studentTouched: true } })
  await ask('library.submit', { kind: 'component', itemId, category: 'learn' })
  assert.equal((await item()).fromClassSlate, true); assert.equal(await branchMark(), true)
  // saved before items said it: its slate is asked while it is there, and after that nobody can tell
  await db.libraryItems.updateOne({ _id: itemId }, { $unset: { fromClassSlate: '' } }); assert.equal(await branchMark(), true)
  await db.slates.updateOne({ _id: 'sent' }, { $unset: { studentTouched: '' } }); assert.equal(await branchMark(), undefined)
  await db.slates.deleteOne({ _id: 'sent' }); assert.equal(await branchMark(), 'unsure')
  await db.libraryItems.updateOne({ _id: itemId }, { $set: { origin: 'builtin' } }); assert.equal(await branchMark(), undefined)
})

test('a workshop room\'s private copy, and a slate a guest wrote on in a class, once it is out of the class', async () => {
  const board = { version: 1, title: 'Volcanoes', lanes: [{ id: 'a', label: 'Know' }, { id: 'b', label: 'Ask' }], cards: [{ id: 'c1', label: 'Lava is hot', laneId: 'a' }] }
  await db.projects.insertMany([{ _id: 'class', rootId: 'class', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Biology', roster: { classId: 'c1' } }])
  const row = (id, more) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', revision: 2, nodes: [], options: { id, name: 'S', isPrivate: true }, ...more })
  await db.slates.insertMany([row('room', { projectId: 'class' }), row('calm'), row('guests', { projectId: 'class' }), row('teachers', { projectId: 'class' }), row('elsewhere', { projectId: 'drive' })])
  let n = 0
  for (const [from, want] of [['share-room', true], ['share-calm', undefined], [undefined, 'unsure']]) {
    const shareId = await meteor.call('workshops.saveCanvas', { userId: 'owner' }, board, `room${(n += 1)}`.padEnd(17, 'x'), ...(from ? [from] : []))
    assert.equal((await db.slates.findOne({ shareId })).classCopy, want, String(from))
  }
  // a course is outlined from a slate and those its links open (learn.build.propose)
  const { readSlateSource } = await import('../web/app/server/learn/slate-source-read.js')
  await db.slates.updateOne({ _id: 'calm' }, { $set: { nodes: [note('n', 'Lava is hot', 0, 0)] } })
  const read = async (id) => (await readSlateSource(person('owner'), `share-${id}`)).classCopy
  assert.deepEqual([await read('room'), await read('calm')], [true, false])
  await db.slateEvents.insertMany(['guests', 'elsewhere'].map((slateId) => ({ _id: `${slateId}:2`, slateId, revision: 2, source: 'autosave', actor: { kind: 'guest', userId: 'gus' } })))
  for (const [slateId, want] of [['guests', true], ['teachers', undefined], ['elsewhere', undefined]]) {
    await projectsCore.moveSlate(person('owner'), `share-${slateId}`, null)
    const moved = await db.slates.findOne({ _id: slateId }); assert.deepEqual([moved.projectId, moved.classCopy, moved.classCopyFrom], [null, want, want && ['class']], slateId)
  }
  // and one that comes into a class with a student's words of before, which are no words of that class
  await db.rosterClasses.insertOne({ _id: 'c1', connectionId: 'school', projectId: 'class', teacherUserId: 'owner' })
  await db.rosterIdentities.insertOne({ _id: 'i1', connectionId: 'school', externalId: 't1', userId: 'owner', role: 'teacher' })
  await db.slates.insertMany([row('written'), row('hers')])
  await db.slateEvents.insertMany([['written', 'student'], ['hers', 'owner']].map(([slateId, userId]) => ({ _id: `${slateId}:2`, slateId, revision: 2, source: 'autosave', actor: { kind: 'person', userId } })))
  for (const [slateId, to, want] of [['written', 'drive', undefined], ['hers', 'class', undefined], ['written', 'class', true]]) {
    await projectsCore.moveSlate(person('owner'), `share-${slateId}`, to)
    const moved = await db.slates.findOne({ _id: slateId }); assert.deepEqual([moved.projectId, moved.classCopy, moved.classCopyFrom], [to, want, undefined], `${slateId} to ${to}`)
  }
})

test('once the board shows its notes, everybody\'s copy has them', async () => {
  for (const held of Object.values(HELD)) {
    await seed(held('yes'))
    const { body, slate, deck } = await run(person('eve'), { shareId: 'share-open' })
    assert.deepEqual([slate.nodes, body.warnings, deck.viewpoints[1].narrative, deck.imageUrl], [nodes(), undefined, ANSWER, talk('x').imageUrl])
  }
})

// a check the server grades: it says whose answers it takes
const graded = (at) => { const own = board(at); own.behaviour.rules.unshift({ id: 'a', kind: 'answer', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, questions: [{ qid: 'q', type: 'match', keyRef: 'k1' }] }); return own }
// the handler with a slate and a rule of its own
const deps = (over = {}) => { const made = {}; return { made, resolveSlateForUser: async () => ({ slate: { _id: 'c', shareId: 'sc', userId: 'owner', projectId: 'course', options: { isPublic: true }, nodes: nodes(), creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: graded('yes') } } }, canRead: true, canEdit: false }),
  publishedPresentation: async () => talk('sc'), loadUser: async () => ({ _id: 'eve' }), generateShareId: async () => 's', newId: () => 'n', placeSlate: async () => null,
  saveCore: { create: async ({ row }) => { made.row = row; return { revision: 1 } } }, copyPresentation: async (deck) => { made.deck = deck }, ...over } }
const copyWith = async (all) => { const resource = await copySlate.load(person('eve'), { shareId: 'sc' }, { deps: all, inPage: true }); return copySlate.handler(person('eve'), { shareId: 'sc' }, { deps: all, now: () => 1, resource }) }

test('a quiz is copied as everybody starts it, wherever its author\'s own try left the chips; any other board as it lies', async () => {
  const course = (path) => createCheckCopies({ driveOf: async () => ({ _id: 'course', course: { path } }), attempts: { mine: async () => [] }, principalOf: (user) => user })
  const check = deps({ checkCopies: course([{ kind: 'check', slateId: 'c' }]) }), shared = deps({ checkCopies: course([{ kind: 'lesson', slateId: 'c' }]) })
  const { slate } = await deps().resolveSlateForUser(), played = { ...slate, creative: { ...slate.creative, model: { ...slate.creative.model, workshop: board('yes') } } }
  const plain = deps({ checkCopies: course([]), resolveSlateForUser: async () => ({ slate: played, canRead: true, canEdit: false }) })
  for (const quiz of [check, shared]) {
    assert.deepEqual((await copyWith(quiz)).warnings, [COPY_LEFT_OUT])
    assert.equal(tells([quiz.made.row, quiz.made.deck]), false); assert.equal(quiz.made.row.creative.model.workshop.cards[0].laneId, 'tray')
  }
  assert.equal((await copyWith(plain)).warnings, undefined); assert.equal(tells(plain.made.row), true)
})

test('when what is hidden can\'t be told, there is no copy', async () => {
  for (const over of [{ checkCopies: { start: async () => { throw new Error('the database is away') } } }, { checkCopies: { start: async () => ({ ...HELD.first('tray'), get nodes() { throw new Error('unreadable') } }) } }]) {
    const all = deps(over)
    await assert.rejects(copyWith(all), (error) => error.status === 503 && /Try again in a moment\.$/.test(error.message) && !tells(error))
    assert.deepEqual(all.made, {})
  }
})

test('a board keeps what it has to show besides the notes left out', () => {
  const held = (rule) => ({ options: {}, nodes: nodes(), creative: { model: { kind: 'workshop', version: 1, workshop: board('tray', rule) } } })
  const rules = (slate) => slateForCopy(slate).creative.model.workshop.behaviour.rules
  assert.deepEqual(rules(held({ truth: true })).map(({ kind, truth, notes }) => [kind, truth, notes]), [['reveal', true, undefined]])
  // (another board's notes, shown by now, stay with it)
  const two = { ...held({}), boards: { b2: { model: { kind: 'workshop', version: 1, workshop: board('yes', { notes: ['two', 'answer'] }) } } } }
  assert.deepEqual(slateForCopy(two).boards.b2.model.workshop.behaviour.rules[0].notes, ['two'])
  assert.equal(slateForCopy(two).nodes.some(({ options }) => options.id === 'two'), true)
  const open = { options: {}, nodes: nodes(), ...HELD.first('yes') }; assert.equal(slateForCopy(open), open)
})

async function library() {
  const rows = [], slates = { findOne: async ({ shareId }) => rows.find((row) => row.shareId === shareId) ?? null }
  const users = { tess: { name: 'Tess', orgId: 'A' }, gus: { isAnonymous: true }, kid: { name: 'Kid', orgId: 'A', classroom: { student: true } } }
  const lib = makeLibrary({ slates, users, seed: false, saveCore: { create: async ({ row }) => { rows.push(row); return { created: true, revision: 1 } } }, courses: () => ({ preview: async () => ({ shareId: null }), start: async () => ({ shareId: 'course-copy', projectId: 'p', name: 'Course' }) }) })
  const item = async (id, kind, content) => {
    await lib.items.insertOne({ _id: id, kind, origin: 'builtin', status: 'published', slug: id, title: id, summary: 'x', authorName: 'Slatebox', license: 'CC-BY-4.0', versionCount: 1, publishedVersion: 1, counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, provenance: {} })
    await lib.versions.insertOne({ _id: `${id}:1`, itemId: id, n: 1, content, contentHash: id })
  }
  const slate = { options: { name: 'Quiz' }, nodes: nodes(), ...HELD.first('tray') }, { name, description, viewpoints, slateJSON } = talk('x')
  await item('quiz', 'presentation', { kind: 'presentation', slate, deck: { name, description, viewpoints, slateJSON } })
  await item('lesson', 'course', { kind: 'course', course: { title: 'Lesson', path: [] }, steps: {} })
  lib.add = item
  return { lib, rows, tess: person('tess'), kid: person('kid') }
}

test('what is published to be copied is copied whole, and never so by a student account', async () => {
  const { lib, rows, tess, kid } = await library()
  await lib.library.fork(tess, { itemId: 'quiz' })
  assert.deepEqual([rows.at(-1).nodes.length, lib.decks.at(-1).deck.viewpoints[1].narrative], [4, ANSWER])
  await lib.library.fork(kid, { itemId: 'quiz' })
  assert.equal(tells([rows.at(-1), lib.decks.at(-1).deck]), false); assert.deepEqual([rows.at(-1).nodes.length, rows.at(-1).userId, lib.decks.length], [2, 'kid', 2])
  assert.equal((await lib.library.fork(tess, { itemId: 'lesson' })).shareId, 'course-copy')
  await assert.rejects(lib.library.fork(kid, { itemId: 'lesson' }), { status: 403, code: 'classroom_blocked', message: 'This course keeps its answers for teachers. You can take it here.' })
  assert.equal((await lib.library.fork(kid, { itemId: 'lesson' }, { mode: 'preview' }).catch((error) => error)).status, 403)
  // added to a project, the same
  const added = async (who) => { await lib.library.addToProject(who, { itemId: 'quiz' }, { placement: { projectId: 'drive', orgId: 'A' } }); return [rows.at(-1).userId, rows.at(-1).nodes.length, tells([rows.at(-1), lib.decks.at(-1).deck])] }
  assert.deepEqual([await added(tess), await added(kid)], [['tess', 4, true], ['kid', 2, false]])
  // the item as one file holds the same answers
  assert.equal(tells(await lib.library.package(tess, { itemId: 'quiz' })), true)
  for (const itemId of ['quiz', 'lesson']) await assert.rejects(lib.library.package(kid, { itemId }), { status: 403, code: 'classroom_blocked' })
  // (a check its author tried and left answered holds its answer all the same)
  assert.equal(tells(contentForCopy({ slate: { options: {}, nodes: nodes(), ...HELD.first('yes') } })), false)
})

test('a student account copies whatever holds no answer exactly as everybody does', async () => {
  const { lib, rows, tess, kid } = await library()
  const { name, description, viewpoints, slateJSON } = talk('x'), slate = { options: { name: 'Plan' }, nodes: nodes() }
  const retro = validateWorkshop({ version: 1, title: 'Retro', lanes: [{ id: 'a', label: 'Went well' }, { id: 'b', label: 'Next' }], cards: [{ id: 'c1', label: 'Ship', laneId: 'a' }] })
  const PLAIN = {
    slate: { kind: 'slate', slate }, talk: { kind: 'presentation', slate, deck: { name, description, viewpoints, slateJSON } }, template: { kind: 'slate', slate: { ...slate, creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: retro } } } },
    board: { kind: 'component', workshop: retro },
  }
  // what differs between two copies of one thing: whose it is, its address and when
  const made = async (who, itemId, way) => {
    const before = [rows.length, lib.decks.length]
    await way(who, itemId)
    assert.equal(rows.length, before[0] + 1, itemId)
    const { nodes: notes, creative, boards } = rows.at(-1)
    return JSON.parse(JSON.stringify([notes, creative?.model, boards, lib.decks.slice(before[1]).map(({ deck }) => deck)]).replaceAll(rows.at(-1)._id, 'ID'))
  }
  for (const [id, content] of Object.entries(PLAIN)) {
    await lib.add(`plain-${id}`, content.kind, content)
    const fork = (who, itemId) => lib.library.fork(who, { itemId })
    assert.deepEqual(await made(kid, `plain-${id}`, fork), await made(tess, `plain-${id}`, fork), id)
    const [mine, theirs] = [await lib.library.package(kid, { itemId: `plain-${id}` }), await lib.library.package(tess, { itemId: `plain-${id}` })]
    assert.deepEqual(mine.content ?? mine, theirs.content ?? theirs, id)
    if (content.slate) assert.equal(contentForCopy(content), content, id)
  }
})

test('a guest, a student and whoever has no account copy a library item as a reader sees it, and are told; everybody else whole', async () => {
  const { lib, rows, tess, kid } = await library()
  const gus = person('gus', 'guest'), token = { ...person('gus'), kind: 'agent' }, placement = { projectId: 'drive', orgId: 'A' }
  const fork = (who) => lib.library.fork(who, { itemId: 'quiz' }), add = (who) => lib.library.addToProject(who, { itemId: 'quiz' }, { placement })
  // (by the caller's kind, and by the account's own record whatever the caller says it is)
  for (const [name, who, whole] of [['teacher', tess, true], ['student', kid, false], ['guest', gus, false], ['a guest session, whatever its account', person('tess', 'guest'), false], ['a guest account by a token', token, false]]) for (const copy of [fork, add]) {
    const made = await copy(who), at = `${name}, ${copy === fork ? 'library.fork' : 'projects.items.add'}`
    assert.deepEqual([rows.at(-1).userId, rows.at(-1).nodes.length, tells([rows.at(-1), lib.decks.at(-1).deck])], [who.userId, whole ? 4 : 2, whole], at)
    assert.deepEqual(made.warnings, whole ? undefined : [COPY_LEFT_OUT], at)
  }
  // without an account there is nobody to own a copy: nothing is made, by either
  const before = [rows.length, lib.decks.length]
  for (const who of [person(null), person(null, 'guest'), { kind: 'visitor', userId: null, scopes: [] }]) for (const copy of [fork, add]) await assert.rejects(copy(who), { status: 404 })
  // and the app's own door to a project takes no guest at all
  for (const [who, code] of [[person('gus', 'guest'), 'registration_required'], [null, undefined]])
    await assert.rejects(registry.run(who, 'projects.items.add', { projectId: 'drive', itemId: 'quiz' }, { inPage: true }), (error) => [401, 403].includes(error.status) && (!code || error.code === code))
  assert.deepEqual([rows.length, lib.decks.length], before)
  // nothing hidden, nothing said
  await lib.add('open', 'slate', { kind: 'slate', slate: { options: { name: 'Plan' }, nodes: nodes() } })
  for (const who of [tess, kid, gus]) { const made = await lib.library.fork(who, { itemId: 'open' }); assert.deepEqual([rows.at(-1).nodes.length, made.warnings], [4, undefined]) }
})

// A quiz its author tried and left answered, with the sentence a learner reads once they have answered.
const quiz = () => {
  const { workshop } = buildQuizBoard({ title: 'Quiz', questions: [{ type: 'single', prompt: 'Who?', choices: ['Babbage', 'Lovelace'], answer: 'Lovelace', explain: 'Quokka, in 1843' }] })
  return { ...workshop, cards: workshop.cards.map((card) => ({ ...card, laneId: 'c2' })) }
}
const chipsOf = (value) => [...new Set([...JSON.stringify(value).matchAll(/"id":"q1-answer"[^}]*?"laneId":"(\w+)"/g)].map(([, lane]) => lane))]
const QUIZZES = {
  component: () => ({ kind: 'component', workshop: quiz() }),
  slate: () => ({ kind: 'slate', slate: { options: { name: 'Quiz' }, nodes: [note('two', 'Second', 0, 0)], creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: quiz() } } } }),
  further: () => ({ kind: 'slate', slate: { options: { name: 'Quiz' }, nodes: [note('two', 'Second', 0, 0)], boards: { b2: { revision: 1, model: { kind: 'workshop', version: 1, workshop: quiz() }, origin: { x: 0, y: 0 } } } } }),
}

test('a quiz in the library: whoever reads it, and a guest or a student who copies it, gets neither its explanations nor its author\'s answers', async () => {
  const { lib, rows, tess, kid } = await library()
  const gus = person('gus', 'guest'), token = { ...person('gus'), kind: 'agent' }, placement = { projectId: 'drive', orgId: 'A' }
  const wide = { ...board('tray'), title: 'Mine' }
  for (const [id, make] of Object.entries(QUIZZES)) {
    await lib.add(`q-${id}`, make().kind, make())
    const input = { itemId: `q-${id}` }
    const ways = { fork: (who) => lib.library.fork(who, input), project: (who) => lib.library.addToProject(who, input, { placement }), ...(id === 'component' && {
      preview: async (who) => { rows.push(null); return lib.library.fork(who, input, { mode: 'preview' }) }, branch: (who) => lib.library.branch(who, input),
      'add_component': async (who) => { const { count: _count, ...made } = await lib.library.componentFor(who, input); rows.push(null); return made },
    }) }
    for (const [name, who, whole] of [['teacher', tess, true], ['student', kid, false], ['guest', gus, false], ['a guest by a token', token, false]]) for (const [way, copy] of Object.entries(ways)) {
      const before = rows.length, made = await copy(who), all = [made, rows.at(-1)]
      assert.equal(rows.length, before + 1, `${id}, ${way}`)
      assert.deepEqual([tells(all), chipsOf(all), made.warnings], whole ? [true, ['c2'], undefined] : [false, ['answers'], [LEFT_OUT_OF_COPY.explanations]], `${id}, ${way}, ${name}`)
    }
    // read: its page, the API, an agent
    for (const who of [null, gus, kid, tess]) { const { version } = await lib.library.get(who, input); assert.deepEqual([tells(version), chipsOf(version)], [false, ['answers']], `${id}, read`) }
    const stored = (await lib.versions.findOne({ itemId: input.itemId })).content
    assert.deepEqual([tells(stored), chipsOf(stored)], [true, ['c2']], 'nothing stored changes')
  }
  // what a search engine reads of a component: its fields as they are asked for, no card under its answer
  const pick = (value, [key, ...rest]) => (Array.isArray(value) ? value.map((one) => pick(one, [key, ...rest])) : key === undefined ? value : value?.[key] === undefined ? undefined : { [key]: pick(value[key], rest) })
  const merge = (a, b) => (Array.isArray(a) && Array.isArray(b) ? a.map((one, n) => merge(one, b[n])) : a && b && typeof a === 'object' && typeof b === 'object' ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((key) => [key, merge(a[key], b[key])])) : a ?? b)
  const asked = Object.keys(OUTLINE_FIELDS).map((path) => pick({ content: QUIZZES.component() }, path.split('.'))).reduce(merge).content
  const said = (content) => itemOutline({ kind: 'component' }, content).groups.filter(({ entries }) => entries.length).map(({ title }) => title)
  assert.notDeepEqual(said(contentForReader(asked)), said(asked)); assert.deepEqual(said(contentForReader(asked)), said(contentForReader(QUIZZES.component())))
  // one that gives nothing away is the same for everybody, and nothing is said
  assert.equal(contentForCopy({ kind: 'component', workshop: wide }).workshop, wide); assert.equal(contentForReader({ kind: 'component', workshop: wide }).workshop, wide)
  // both at once: a sentence for each
  const both = { ...HELD.first('tray').creative }, content = { kind: 'slate', slate: { options: { name: 'Both' }, nodes: nodes(), creative: both, boards: QUIZZES.further().slate.boards } }
  await lib.add('both', 'slate', content)
  const made = await lib.library.fork(kid, { itemId: 'both' })
  assert.deepEqual([made.warnings, tells(rows.at(-1)), rows.at(-1).nodes.length], [[COPY_LEFT_OUT, LEFT_OUT_OF_COPY.explanations], false, 2])
  // its author's own, a student's or a guest's too, is theirs whole
  await lib.items.updateOne({ _id: 'q-component' }, { $set: { authorId: 'kid' } })
  assert.equal(tells([await lib.library.fork(kid, { itemId: 'q-component' }), rows.at(-1)]), true)
})

test('a timeline that asks nothing is content: whoever reads it, and a guest or a student who copies it, has its events on the line', async () => {
  const { lib, rows, tess, kid } = await library(), gus = person('gus', 'guest'), rule = (kind, more) => ({ id: 'r', kind, on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, ...more })
  const line = (...rules) => ({ version: 1, kind: 'axis', title: 'Our releases', axis: { scale: 'linear', min: 2000, max: 2030, unit: 'year', tick: 5, mode: 'place' }, lanes: [{ id: 'line', label: 'Timeline' }, { id: 'side', label: 'To place' }],
    cards: [{ id: 'one', label: 'First release', laneId: 'line', at: 2009 }, { id: 'two', label: 'Second release', laneId: 'line', at: 2016 }, { id: 'later', label: 'Third release', laneId: 'side' }], ...(rules.length && { behaviour: { version: 1, rev: 1, rules } }) })
  const contents = (workshop) => ({ component: { kind: 'component', workshop }, slate: { kind: 'slate', slate: { options: { name: 'Releases' }, nodes: [note('n', 'Beside it', 0, 0)], creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop } } } } })
  const boardIn = (value) => { let found = null; const go = (one) => { if (!one || typeof one !== 'object' || found) return; if (one.kind === 'axis' && one.cards) found = one; else Object.values(one).forEach(go) }; go(value); return found }
  const placed = (value) => { const given = boardIn(value); validateWorkshop(structuredClone(given)); return given.cards.filter(({ at }) => at !== undefined).map(({ id, at }) => [id, at]) }
  const events = [['one', 2009], ['two', 2016]]
  for (const [what, workshop, expected] of [['plain', line(), events], ['asked', line(rule('answer', { questions: [{ qid: 'q1', type: 'place', keyRef: 'k1' }] })), []]]) for (const [kind, content] of Object.entries(contents(workshop))) {
    const itemId = `${what}-${kind}`; await lib.add(itemId, content.kind, content)
    for (const who of [null, gus, kid, tess]) assert.deepEqual(placed((await lib.library.get(who, { itemId })).version), expected, `${itemId}, read`)
    for (const who of [gus, kid]) { await lib.library.fork(who, { itemId }); assert.deepEqual(placed(rows.at(-1)), expected, `${itemId}, copied`) }
    assert.deepEqual(placed((await lib.library.package(gus, { itemId })).content), expected, `${itemId}, as a file`)
    await lib.library.fork(tess, { itemId }); assert.deepEqual(placed(rows.at(-1)), events, `${itemId}, copied whole`)
  }
})

test('a library item as one file: whole for an account of one\'s own, as a reader copies it for anybody else, and it says so where it lands', async () => {
  const { lib, tess, kid } = await library(), visitor = { kind: 'visitor', userId: null, scopes: [] }
  for (const [id, make] of Object.entries(QUIZZES)) await lib.add(`q-${id}`, make().kind, make())
  for (const [itemId, kept] of [['quiz', ['notes']], ['q-component', ['explanations']], ['q-slate', ['explanations']], ['q-further', ['explanations']]]) {
    const whole = await lib.library.package(tess, { itemId }); assert.deepEqual([tells(whole.content), whole.leftOut], [true, undefined], itemId)
    for (const who of [visitor, null, person('gus', 'guest'), { ...person('gus'), kind: 'agent' }]) {
      const pkg = await lib.library.package(who, { itemId })
      assert.deepEqual([tells(pkg), pkg.leftOut], [false, kept], itemId); assert.equal(chipsOf(pkg).includes('c2'), false)
      await verifyPackage(JSON.stringify(pkg))
    }
    await assert.rejects(lib.library.package(kid, { itemId }), { status: 403, code: 'classroom_blocked' })
    // brought into a server: told of it, again when it is brought in again; the whole one, fetched signed in, is an item of its own
    const { lib: there } = await library(), take = async (who) => there.library.importPackage(tess, { package: await lib.library.package(who, { itemId }) })
    const partly = await take(visitor); assert.deepEqual(partly.warnings, leftOutWords(kept), itemId)
    const again = await take(visitor); assert.deepEqual([again.itemId, again.repeated, again.warnings], [partly.itemId, true, partly.warnings])
    const all = await take(tess); assert.deepEqual([all.itemId === partly.itemId, all.repeated, all.warnings], [false, undefined, undefined], itemId)
    assert.equal((await take(tess)).itemId, all.itemId)
    const had = async (made) => tells((await there.items.findOne({ _id: made.itemId })).draft); assert.deepEqual([await had(partly), await had(all)], [false, true])
  }
  assert.equal((await lib.library.package(visitor, { itemId: 'q-component' })).content.workshop.behaviour.rules.length, quiz().behaviour.rules.length)
  // (a package can say anything of itself: only what this server has words for is said)
  assert.deepEqual([leftOutWords(['notes', 'constructor', '<b>', 'notes']), leftOutWords('notes'), leftOutWords()], [[COPY_LEFT_OUT], [], []])
})

test('each place that makes a library copy shows what was left out of it', () => {
  const read = (name) => readFileSync(new URL(`../web/app/imports/ui/${name}`, import.meta.url), 'utf8')
  assert.match(read('pages/LibrarySlateView.jsx'), /library\.fork\([^\n]+\n\s+tellOfCopy\(made, tell\)/)
  assert.match(read('pages/LibraryItem.jsx'), /libraryApi\.fork\([^\n]+\n\s+reportLibraryStep\([^\n]+\n\s+tellOfCopy\(made, tell\)/); assert.match(read('pages/LibraryItem.jsx'), /setAddingToProject\(false\); tellOfCopy\(made, tell\)/)
  assert.match(read('components/projects/AddFromLibraryDialog.jsx'), /words: \[addedWords\([^\n]+\.\.\.\(made\.warnings \|\| \[\]\)\]/)
  assert.match(read('components/library/LibraryView.jsx'), /mine\.shown\.warnings\?\.map\(line => /); assert.match(read('components/library/packages/DownloadPackageButton.jsx'), /setWithout\(leftOutWords\(pkg\.leftOut\)\)/); assert.match(read('pages/NewCreativeSlate.jsx'), /tellOfCopy\(made, tell\)/)
  for (const name of ['components/library/packages/ImportPackageDialog.jsx', 'pages/LibraryMore.jsx']) assert.match(read(name), /if \(left\) notify\(\{ \.\.\.left, text: made\.warnings\.join\(' '\) \}\)\n\s+else tellOfCopy\(made, notify\)/)
  const said = []
  tellOfCopy({ warnings: [COPY_LEFT_OUT] }, (one) => said.push(one)); tellOfCopy({ shareId: 'x' }, (one) => said.push(one)); tellOfCopy(null, (one) => said.push(one))
  assert.deepEqual(said.map(({ visible, isSnackBar, text }) => [visible, isSnackBar, text]), [[true, true, COPY_LEFT_OUT]])
})

test('no other code copies a slate past these', () => {
  const files = readdirSync(new URL('../web/app/server', import.meta.url), { recursive: true }).filter((name) => /\.m?js$/.test(name))
  const found = files.filter((name) => /(?<!function )\bcopyDocument\(/.test(readFileSync(new URL(`../web/app/server/${name}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')))
  // (roster: a class's teacher copies the class's own staff's slates, all theirs to edit, into the next term: rosters.copyForward;
  // links: what a shared link shows, made without any note a board hides: shared-links/versions.mjs versionContent)
  assert.deepEqual(found.sort(), ['actions/links.mjs', 'actions/slate-copy.mjs', 'library/core.mjs', 'roster/meteor.js'])
})

test('a talk is planned without what a style wrote out of a hidden note, and a course\'s first view draws it neither', () => {
  const words = (list) => list.flatMap((one) => [[one.nodeId, one.description], ...words(one.childrenNodes || [])])
  for (const held of Object.values(HELD)) {
    const planned = (at) => Object.fromEntries(words(storedSlateLayout({ options: {}, nodes: nodes(), ...held(at) }).nodes))
    assert.deepEqual(['intro', 'answer'].map((id) => planned('tray')[id]), ['Your turn', '']); assert.equal(planned('yes').answer, ANSWER)
    // (what a style wrote is no stop of a talk, and is never in its plan)
    for (const at of ['tray', 'yes']) assert.equal('cap' in planned(at), false)
  }
  const stop = { id: 's1', title: 'One', box: { x: -50, y: -50, width: 900, height: 1200 }, nodes: ['intro'], gate: null }
  const view = (at) => courseShellView({ title: 'Course', tour: { steps: [stop] }, script: { steps: [] }, slate: { options: {}, nodes: nodes() }, boards: [{ id: 'main', model: board(at) }], search: '?step=s1' })
  const [hidden, shown] = ['tray', 'yes'].map((at) => ({ view: view(at), html: courseShellHtml({ ...view(at), slug: 'c' }) }))
  assert.equal(tells([shown.view.wide.notes, shown.html]), true); assert.equal(tells([hidden.view, hidden.html]), false); assert.ok(hidden.view.wide.notes.length >= 2)
})
