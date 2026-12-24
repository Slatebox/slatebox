// A course's knowledge check gives nobody the notes its board keeps back before they have answered it: not when the slate is
// opened, not through its live room, not in a comment. Once answered, they come, for that learner alone.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/check-step-notes.test.mjs
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
await meteor.startup()
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/methods/collaborators.js')
await import('../web/app/server/publications.js')
const { searchFieldsOf } = await import('../web/app/server/slate-search-fields.mjs')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop())
const { registry } = await import('../web/app/server/actions/mount.js')
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { db } = meteor
const WORD = /quokka|zanzibar|giraffe|tripled after/i
const board = (more = {}) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: ['chip', 'chip2'].map((id) => ({ id, label: id, laneId: 'tray' })),
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip', 'chip2'] }] },
  behaviour: { version: 1, rev: 1, rules: [
    { id: 'a', kind: 'answer', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, questions: [{ qid: 'q', type: 'sort', keyRef: 'k1', points: 1 }] },
    { id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'all-placed', notes: ['answer'], ...more }] } })
const line = (id, parentId, childId, label) => ({ id, parentId, childId, label })
const note = (id, text, associations = [], more = {}) => ({ options: { id, text, xPos: 0, yPos: 0, width: 200, height: 80, ...more }, relationships: { associations } })
const nodes = () => [note('intro', 'Your turn', [line('l1', 'intro', 'answer', 'zanzibar line'), line('l2', 'intro', 'two', 'plain line')]), note('two', 'Second'), note('answer', 'Quokka sales tripled after the merger'),
  note('cap', 'So sales tripled after the merger', [], { styleRole: 'caption' })]
const stored = (id, more) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', sharingRevision: 1, revision: 1, nodes: nodes(), options: { id, name: 'Check', isPrivate: true, ...searchFieldsOf({ options: { name: 'Check' }, nodes: nodes() }), styleOriginal: { nodes: nodes() }, staticImage: 'https://files.x.example/quokka_1.png', uploadedFiles: [{ name: 'quokka.pdf', url: 'https://files.x.example/quokka.pdf' }] },
  creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: board() } }, nativeCanvasDrawing: true, ...more })
before(async () => {
  meteor.resetDb()
  await db.organizations.insertOne({ _id: 'A', name: 'Team A' })
  const person = (_id, more = {}) => ({ _id, orgId: 'A', teams: [{ orgId: 'A', via: 'invite' }], isAnonymous: false, emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([person('owner'), person('learner'), person('other'), person('editor'), { _id: 'gus', isAnonymous: true, profile: {} }])
  const path = [{ stepId: 'one', kind: 'read', slateId: 'lesson', title: 'Read' }, { stepId: 'two', kind: 'check', slateId: 'quiz', title: 'Check', required: true }]
  await db.projects.insertMany([{ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: null, name: 'Course', course: { title: 'Course', path } }, { _id: 'folder', rootId: 'drive', parentId: 'drive', ownerId: 'owner', name: 'Unit' },
    { _id: 'elsewhere', rootId: 'elsewhere', parentId: null, ownerId: 'owner', orgId: null, name: 'Other' }])
  await db.projectAccess.insertMany([{ _id: 'pl', projectId: 'drive', kind: 'link', role: 'viewer', accessKey: 'viewkey-0001' }, ...[['learner', 'viewer'], ['other', 'commenter'], ['editor', 'editor']].map(([userId, role]) => ({ _id: `p-${userId}`, projectId: 'drive', kind: 'user', userId, role }))])
  await db.slates.insertMany([stored('quiz', { projectId: 'folder' }), stored('lesson', { projectId: 'drive' })])
  await db.comments.insertMany([{ _id: 'c1', slateId: 'quiz', nodeId: 'answer', text: 'giraffe words', timestamp: 1, createdByUserId: 'owner', createdByUserName: 'Ada' }, { _id: 'c2', slateId: 'quiz', nodeId: 'two', text: 'fine words', timestamp: 2, createdByUserId: 'owner', createdByUserName: 'Ada' }])
})
const as = (userId) => ({ userId, connection: { id: `c-${userId}`, clientAddress: '127.0.0.1' } })
const open = (userId, more = {}, slate = 'quiz') => meteor.call('slates.open', as(userId), { shareId: `share-${slate}`, ...more })
const seat = (userId, more = {}) => meteor.call('collaborators.init', as(userId), { shareId: 'share-quiz', routeKey: 'share-quiz', ...more })
// what a publication sends this person at first; then the page is left (a vote's asks again every minute until it is)
const read = async (name, userId, ...args) => { const page = await meteor.subscribe(name, { userId }, ...args); page.stop(); return page.docs }
const says = (answer) => WORD.test(JSON.stringify(answer))
const attempt = (learner, placements, more = {}) => db.learnAttempts.insertOne({ _id: `${learner}${placements.length}${more.state ?? ''}`, slateId: 'quiz', boardId: 'main', learner, n: 1, state: 'submitted', placements, ...more })
const all = ['chip', 'chip2'].map((cardId, index) => ({ cardId, laneId: 'yes', index }))

test('whoever takes the check opens it without the notes, their lines and what a style wrote out of them', async () => {
  for (const [who, more, level] of [['learner', {}, 'READ'], ['learner', { learn: 'drive' }, 'READ'], ['other', {}, 'COMMENT'], ['gus', { projectKey: 'viewkey-0001' }, 'READ'], [null, { projectKey: 'viewkey-0001' }, 'READ'], ['editor', { learn: 'drive' }, 'COMMENT'], ['owner', { learn: 'drive' }, 'COMMENT']]) {
    const answer = await open(who, more)
    assert.ok(!says(answer), `${who} ${JSON.stringify(more)}`)
    assert.equal(answer.accessLevel, level, `${who}`)
    assert.deepEqual(answer.checkCopy, { mayEdit: ['editor', 'owner'].includes(who) })
    assert.deepEqual(answer.slateBase.nodes.map((one) => one.options.id), ['intro', 'two'])
    assert.deepEqual(answer.slateBase.nodes[0].relationships.associations.map((one) => one.id), ['l2'])
  }
})

test('an editor outside the course, another slate and a slate whose board hides nothing open as they are stored', async () => {
  for (const more of [{}, { learn: 'elsewhere' }, { learn: { $ne: null } }]) {
    const answer = await open('editor', more)
    assert.ok(says(answer) && !answer.checkCopy && answer.accessLevel === 'EDIT', JSON.stringify(more))
  }
  const lesson = await open('learner', { learn: 'drive' }, 'lesson')
  assert.ok(says(lesson) && !lesson.checkCopy)
  await db.slates.updateOne({ _id: 'quiz' }, { $set: { 'creative.model.workshop.behaviour.rules': board().behaviour.rules.slice(0, 1) } })
  try { assert.ok(!(await open('learner')).checkCopy) } finally { await db.slates.updateOne({ _id: 'quiz' }, { $set: { 'creative.model.workshop': board() } }) }
})

test('no seat in the live room for a page that lacks the notes, and one for every other', async () => {
  const { Meteor } = await import('meteor/meteor'), had = { ...Meteor.settings }
  Object.assign(Meteor.settings, { slateboxAPI: { publicKey: 'pk', secretKey: 'relay-secret' }, public: { ...had.public, wsUrl: 'wss://relay.test' } })
  try {
    for (const [who, more] of [['learner', {}], ['other', {}], ['gus', { projectKey: 'viewkey-0001' }], ['editor', { learn: 'drive' }]]) {
      for (const door of ['init', 'refresh']) {
        const answer = await meteor.call(`collaborators.${door}`, as(who), { shareId: 'share-quiz', routeKey: 'share-quiz', ...more })
        assert.equal(answer.relayCode, 'answer-first', `${who} ${door}`)
        assert.ok(!answer.wsParams, `${who} ${door}`)
      }
    }
    assert.equal((await seat('editor')).relayRole, 'write')
    assert.equal((await meteor.call('collaborators.init', as('learner'), { shareId: 'share-lesson', routeKey: 'share-lesson' })).relayRole, 'read')
  } finally { Object.assign(Meteor.settings, had) }
})

test('a comment on such a note waits too', async () => {
  const ids = async (userId, more = {}) => (await read('comments', userId, { slateId: 'quiz', ...more })).map((row) => row._id).sort()
  assert.deepEqual(await ids('other'), ['c2'])
  assert.deepEqual(await ids('editor'), ['c1', 'c2'])
})

test('nor does anything a learner\'s page can ask for answer with a word of it', async () => {
  const more = { 'slates.get': [{}, { include: 'full' }, { q: 'quokka', match: 'contains' }, { ids: 'answer' }], 'comments.list': [{}, { noteId: 'answer' }], 'slates.exportMermaid': [{}, { canonical: true }, { styles: true }],
    'exports.slate': ['svg', 'mermaid', 'drawio', 'excalidraw'].map((format) => ({ format })), 'comments.add': [{ noteId: 'answer', text: 'hi' }], 'slates.checkMove': [{ card: 'chip', lane: 'yes' }], 'components.get': [{ id: 'main' }] }
  const kept = await db.slates.findOne({ _id: 'quiz' }), words = await db.comments.find({}).toArray()
  const gave = [], read = new Set()
  for (const action of registry.list()) {
    const { id } = action
    if (!action.input?.properties?.shareId || action.destructive) continue
    if (!more[id] && (action.input.required || []).some((name) => name !== 'shareId')) continue
    for (const userId of ['learner', 'other', 'editor']) for (const input of more[id] || [{}]) {
      const caller = { kind: 'person', userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'projects:read'] }
      if (!action.principals.includes('person')) continue
      let answer
      try { answer = (await registry.run(caller, id, { shareId: 'share-quiz', ...input }, { inPage: true })).body } catch (error) { answer = `${error.message} ${JSON.stringify(error.details ?? '')}` }
      const said = WORD.test(JSON.stringify(answer, (_key, value) => (Buffer.isBuffer(value) ? value.toString('utf8') : value)))
      if (said) { if (userId === 'editor') read.add(id); else gave.push(`${id} ${JSON.stringify(input)} ${userId}`) }
    }
    if (action.kind === 'write') {
      await db.slates.replaceOne({ _id: 'quiz' }, kept); await db.slates.deleteMany({ _id: { $nin: ['quiz', 'lesson'] } })
      await db.comments.deleteMany({}); await db.comments.insertMany(words)
    }
  }
  assert.ok(read.has('comments.list'), `an editor's page is given it: ${[...read]}`)
  assert.deepEqual(gave, [])
})

test('nor is it named in the results of a vote', async () => {
  const editor = { kind: 'person', userId: 'editor', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }
  const vote = (id, input) => registry.run(editor, id, { shareId: 'share-quiz', ...input }, { inPage: true })
  await vote('votes.start', {}); await vote('votes.cast', { noteId: 'answer' }); await vote('votes.reveal', {})
  const row = async (userId) => (await read('votes.forSlate', userId, 'share-quiz')).map(({ round }) => round?.results ?? null)
  assert.deepEqual(await row('other'), [[]])
  assert.equal((await row('editor'))[0][0].noteId, 'answer')
  await vote('votes.clear', {})
})

test('an answer that is open, empty or somebody else\'s brings nothing; a submitted one brings all of it, to its learner alone', async () => {
  await attempt('user:learner', all, { state: 'open' })
  await attempt('user:learner', [])
  await attempt('user:other', all)
  assert.ok(!says(await open('learner')))
  await db.learnAttempts.insertOne({ _id: 'elsewhere', slateId: 'lesson', boardId: 'main', learner: 'user:learner', n: 1, state: 'submitted', placements: all })
  assert.ok(!says(await open('learner')))
  const done = await open('other')
  assert.ok(says(done) && !done.checkCopy)
  assert.deepEqual(done.slateBase.nodes.map((one) => one.options.id), ['intro', 'two', 'answer', 'cap'])
  await attempt('user:learner', all)
  assert.ok(says(await open('learner')))
  assert.ok(!says(await open('gus', { projectKey: 'viewkey-0001' })))
  // the author in the course: answered, and the slate is theirs to edit again
  await attempt('user:editor', all)
  assert.equal((await open('editor', { learn: 'drive' })).accessLevel, 'EDIT')
})

test('a submitted answer brings them too when a chip stays in the tray; nothing answered, or a host who shows them, does not', async () => {
  await db.learnAttempts.deleteMany({ learner: 'user:learner' })
  await attempt('user:learner', [], { _id: 'none' })
  assert.ok(!says(await open('learner')))
  const own = board().behaviour.rules, set = (after) => db.slates.updateOne({ _id: 'quiz' }, { $set: { 'creative.model.workshop.behaviour.rules': own.map((rule) => (rule.kind === 'reveal' ? { ...rule, after } : rule)) } })
  await attempt('user:learner', all.slice(0, 1), { _id: 'one' })
  try { await set('host'); assert.ok(!says(await open('learner'))) } finally { await set('all-placed') }
  assert.ok(says(await open('learner')))
})

test('nothing about it is stored on the slate', async () => {
  const slate = await db.slates.findOne({ _id: 'quiz' })
  assert.deepEqual(slate.nodes, nodes())
  assert.ok(registry)
})
