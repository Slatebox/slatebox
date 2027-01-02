// Who is given the words of a note its board keeps back until it is answered: every action that takes a slate, as every kind of reader.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/hidden-notes-reads.test.mjs
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query, op, sort, skip, limit) => {
  const rows = await collection.rawCollection().find(query, { sort: typeof sort === 'string' ? { [sort]: -1 } : sort }).toArray()
  return op === 'count' ? rows.length : rows.slice(skip || 0, limit ? (skip || 0) + limit : undefined)
} })
await import('../web/app/server/attestations/meteor.js')
meteor.db.slateEvents.aggregate = () => ({ toArray: async () => [] })
meteor.db.slateEvents.distinct = async () => []
await meteor.startup()
process.env.SLATEBOX_ROOMS = '1'; process.env.SLATEBOX_INFOGRAPHICS = '1'
await import('../web/app/server/rooms/meteor.js')
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/permissions.js')
await import('../web/app/server/publications.js')
await import('../web/app/server/methods/comments.js')
await import('../web/app/server/methods/messages.js')
await import('../web/app/server/methods/presentations.js')
await import('../web/app/server/methods/creative-slates.js')
const { searchFieldsOf } = await import('../web/app/server/slate-search-fields.mjs')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop())
const { registry } = await import('../web/app/server/actions/mount.js')
const { principalFromVisitor } = await import('../web/app/server/actions/principal.mjs')
const { default: tokens } = await import('../web/app/server/api-token-auth.mjs')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const root = fileURLToPath(new URL('..', import.meta.url))
process.chdir(root + 'web/app')
const { db } = meteor
const SECRET = { note: /quokka/i, line: /zanzibar/i, comment: /giraffe/i, art: /tripled after/i }
const board = { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: 'tray' }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } }
const line = (id, to, text) => ({ id, childId: to, label: text, text, lineColor: '#333', lineWidth: 2 })
const note = (id, text, x, y, more = {}, associations = []) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80, ...more }, relationships: { associations: associations.map((one) => ({ parentId: id, ...one })) } })
const nodes = () => [note('intro', 'Your turn', 0, 0, {}, [line('l1', 'answer', 'zanzibar line'), line('l2', 'two', 'plain line')]), note('two', 'Second', 300, 0),
  note('answer', 'Quokka sales tripled after the merger', 300, 700, {}, [line('l3', 'two', 'zanzibar back')]), note('cap', 'So sales tripled after the merger', 0, 900, { styleRole: 'caption' })]
const PARTS = { answer: 's1', two: 's2' }
const partNodes = () => nodes().map((node) => (PARTS[node.options.id] ? { ...node, options: { ...node.options, sbPart: { section: PARTS[node.options.id] } } } : node))
const fact = (id, text, display) => ({ id, text, display, source: { kind: 'none' }, status: 'unsourced' })
const RECORD = { v: 2, provenance: { contentHash: 'h', look: { styleId: 'plain', layout: 'grid', frame: 'portrait' }, content: { title: 'Our year', keyMessage: 'So quokka sales tripled after all',
  sections: [{ id: 's1', kind: 'stat', heading: 'Quokka', data: { items: [{ label: 'Quokka sales', value: { fact: 'f1' } }] } }, { id: 's2', kind: 'stat', heading: 'Staff', data: { items: [{ label: 'People', value: { fact: 'f2' } }] } }],
  facts: [fact('f1', 'Quokka sales', '3x'), fact('f2', 'People', '40')] } } }
// what a stored slate keeps of its notes a second time, as the server and the page write it
const secondCopies = (all) => ({ ...searchFieldsOf({ options: { name: 'Plan' }, nodes: all }), staticImage: 'https://files.x.example/quokka_1.png', staticImageTimestamp: 1, staticFrameImage: 'https://files.x.example/quokka_2.png',
  uploadedFiles: [{ name: 'quokka.pdf', url: 'https://files.x.example/quokka.pdf' }], lastSavedGoogleDocUrl: 'https://docs.x.example/quokka',
  // what its maker typed for it (makers-words.mjs): a reader is sent neither that nor the hidden notes
  creationBrief: 'A quokka plan', briefSource: 'quokka source', templatePrompt: 'quokka prompt', startTalk: { brief: 'quokka talk', state: 'talk', v: 1 }, ai: { documents: [{ name: 'quokka.pdf' }] } })
const SLATES = { open: { isPublic: true }, link: { isUnlisted: true }, named: { isPrivate: true }, drive: { isPrivate: true }, info: { isPrivate: true, infographic: RECORD } }
// what its notes and lines are in security terms: the tables made of it quote them
const SECURITY = { v: 1, notes: { answer: { element: 'boundary', notes: 'giraffe house' }, two: { element: 'process' } }, lines: { l1: { notes: 'giraffe files' }, l2: { notes: 'plain files' } } }
async function seed() {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([member('owner', 'A', { isOrgOwner: true }), member('viewer', 'A'), member('talker', 'A'), member('editor', 'A'), member('student', 'A', { classroom: { student: true } }), member('eve', 'B'), { _id: 'gus', isAnonymous: true, profile: {} }])
  await db.permissions.insertOne({ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Launch' })
  for (const [id, options] of Object.entries(SLATES)) {
    await db.slates.insertOne({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', sharingRevision: 1, revision: 1, nodes: id === 'info' ? partNodes() : nodes(), options: { id, name: 'Plan', ...secondCopies(id === 'info' ? partNodes() : nodes()), ...options },
      creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: board } }, nativeCanvasDrawing: true, security: SECURITY, ...(id === 'drive' && { projectId: 'drive' }) })
    await db.comments.insertMany([{ _id: `c1${id}`, slateId: id, nodeId: 'answer', text: 'giraffe words', timestamp: 1, createdByUserId: 'owner', createdByUserName: 'Ada' }, { _id: `c2${id}`, slateId: id, nodeId: 'two', text: 'fine words', timestamp: 2, createdByUserId: 'owner', createdByUserName: 'Ada' }])
  }
  const row = (_id, more) => ({ _id, accessKey: `key-${_id}`, ...more })
  await db.slateAccess.insertMany([row('l', { slateId: 'link', type: 'unlisted', userId: null, slateAccessPermissionId: 'READ' }), row('o', { slateId: 'open', type: 'public', userId: null, slateAccessPermissionId: 'READ' }),
    ...[['viewer', 'READ'], ['student', 'READ'], ['talker', 'COMMENT'], ['editor', 'EDIT']].flatMap(([userId, slateAccessPermissionId]) => ['named', 'info'].map((slateId) => row(`${userId}-${slateId}`, { slateId, type: 'private', userId, slateAccessPermissionId, orgId: 'A' })))])
}
const person = (userId, kind = 'person') => ({ kind, userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'projects:read'] })
async function token(userId) {
  const { token: secret } = await tokens.createApiToken({ userId, name: 'agent', scopes: ['slates:read', 'slates:write'] })
  const { token: row } = await tokens.authenticateApiRequest({ headers: { authorization: `Bearer ${secret}` } })
  return { kind: 'agent', userId, tokenId: row._id, tokenName: row.name, scopes: row.scopes }
}
async function readers() {
  await projectsCore.share({ ...person('owner') }, 'drive', { link: 'viewer' })
  const projectKey = (await db.projectAccess.findOne({ projectId: 'drive', kind: 'link' }))?.accessKey ?? null
  return [
    ['visitor, public slate', principalFromVisitor('127.0.0.1'), 'share-open'],
    ['view link, guest', person('gus', 'guest'), 'key-l'], ['view link, account', person('eve'), 'key-l'], ['view link, its token', await token('eve'), 'key-l'],
    ['public slate, a stranger\'s token', await token('eve'), 'share-open'],
    ['viewer', person('viewer'), 'share-named'], ['viewer\'s token', await token('viewer'), 'share-named'],
    ['commenter', person('talker'), 'share-named'], ['commenter\'s token', await token('talker'), 'share-named'],
    ['student', person('student'), 'share-named'], ...await token('student').then((agent) => [['student\'s token', agent, 'share-named']], () => []),
    ['project view link', person('eve'), 'share-drive', { projectKey, inPage: true }],
    ['EDITOR', person('editor'), 'share-named'], ['EDITOR\'s token', await token('editor'), 'share-named'], ['OWNER\'s token', await token('owner'), 'share-named'],
  ]
}
// what an action asks for beside the slate
const MORE = { 'slates.get': [{}, { include: 'full' }, { drawn: true }, { q: 'quokka', match: 'contains' }, { ids: 'answer' }], 'comments.list': [{}, { noteId: 'answer' }], 'slates.exportMermaid': [{}, { canonical: true }, { styles: true }],
  'exports.slate': [{ format: 'svg' }, { format: 'mermaid' }, { format: 'drawio' }, { format: 'excalidraw' }], 'comments.add': [{ noteId: 'answer', text: 'hi' }], 'votes.cast': [{ noteId: 'answer', dots: 1 }],
  'slates.checkMove': [{ cardId: 'chip', laneId: 'yes' }], 'components.get': [{ id: 'main' }] }
const told = (value) => { const text = typeof value === 'string' ? value : JSON.stringify(value, (_k, v) => (Buffer.isBuffer(v) ? v.toString('utf8') : v)) ?? ''; return Object.entries(SECRET).filter(([, words]) => words.test(text)).map(([name]) => name) }
const EDITS = /^(EDITOR|OWNER)/
const PAGE = ['person', 'guest'] // their page has the whole slate open, and its canvas keeps the note back
const HELD = '1 note stays hidden until its board is answered'
let people
before(async () => { await seed(); people = await readers() })
// Every action asked as every reader is more than one account may ask in a minute, and leaves more files than one may have waiting; a
// refusal for that proves nothing. Both counts start again for each test and each action, and the first test sees that none was refused for them.
const fresh = async () => { await db.apiRateWindows.deleteMany({}); await db.exportFiles.deleteMany({}) }
beforeEach(fresh)
const seedAgain = async () => { for (const id of Object.keys(SLATES)) await db.slates.updateOne({ _id: id }, { $set: { nodes: id === 'info' ? partNodes() : nodes(), 'creative.model.workshop': board, revision: 1 } }); await db.comments.deleteMany({ text: { $not: /giraffe|fine words/ } }) }
// (a person asks from their page, as every call of a page is marked; an agent and a visitor have none)
const ask = async ([, principal, shareId, options], id, input = {}) => {
  try { return { body: (await registry.run(principal, id, { shareId: id.startsWith('infographics.') && shareId === 'share-named' ? 'share-info' : shareId, ...input }, { ...options, inPage: ['person', 'guest'].includes(principal.kind) })).body } } catch (error) { return { refused: `${error.message}` } }
}
const reader = (name) => people.find(([who]) => who === name)

test('no action that takes a slate gives a reader the words a board still keeps back', async () => {
  const gave = [], editorsRead = new Set(), answered = new Set()
  for (const action of registry.list()) {
    const { id } = action
    // slates.copy has a test of its own (copy-for-reader.test.mjs)
    if (!action.input?.properties?.shareId || action.destructive || id === 'slates.copy') continue
    if (!MORE[id] && (action.input.required || []).some((name) => name !== 'shareId')) continue
    await fresh()
    for (const who of people) for (const more of MORE[id] || [{}]) {
      if (!action.principals.includes(who[1].kind)) continue
      const out = await ask(who, id, more)
      const words = told(out.body ?? out.refused)
      assert.doesNotMatch(String(out.refused), /Too many requests|waiting to be downloaded/, `${id} ${who[0]}`)
      if (out.body) answered.add(`${id} ${who[0]}`)
      if (EDITS.test(who[0])) { if (words.length) editorsRead.add(id) } else if (words.length && !PAGE.includes(who[1].kind)) gave.push(`${id} ${JSON.stringify(more)} ${who[0]}: ${words}`)
    }
    if (action.kind === 'write') await seedAgain()
  }
  assert.deepEqual(gave, [])
  // the test itself reads: whoever may edit is given them, by each of these
  // (slates.view draws the slate as the canvas does: without them for everyone)
  assert.equal(editorsRead.has('slates.view'), false)
  for (const who of ['EDITOR\'s token', 'viewer\'s token']) assert.deepEqual((await ask(reader(who), 'slates.view')).body.warnings, [HELD], `${who} is told once`)
  // (so is the drawing an app asks slates.get for: nobody's, an editor's and the owner's included, holds the note or a line to it)
  const drew = []
  for (const who of people) {
    const { drawing } = (await ask(who, 'slates.get', { drawn: true })).body ?? {}
    if (!drawing) continue
    drew.push(who[0])
    assert.deepEqual([told(drawing), drawing.nodes.some((node) => node.options.id === 'answer'), drawing.nodes.some((node) => node.options.id === 'card-chip')], [[], false, true], who[0])
  }
  for (const who of ['visitor, public slate', 'viewer\'s token', 'commenter\'s token', 'student\'s token', 'EDITOR\'s token', 'OWNER\'s token']) assert.ok(drew.includes(who) || !people.some(([name]) => name === who), `${who} was given no drawing`)
  for (const id of ['slates.get', 'slates.exportMermaid', 'comments.list', 'infographics.get', 'infographics.facts.get', 'security.get']) assert.ok(editorsRead.has(id), `${id} gave an editor nothing to compare with`)
  for (const who of ['visitor, public slate', 'viewer\'s token', 'commenter\'s token']) assert.ok(answered.has(`slates.get ${who}`), `${who} could not read at all`)
  // 3D is on where nobody turned it off (2026-12-25): it is asked here too, and answers without them
  for (const id of ['solids.check', 'solids.picture']) for (const who of ['viewer\'s token', 'commenter\'s token']) assert.ok(answered.has(`${id} ${who}`), `${id} did not answer ${who}`)
})

test('a timeline that keeps a note back is drawn as its canvas has it for every reader, in a conversation and in every file, without that note', async () => {
  const rules = board.behaviour.rules, years = { version: 1, kind: 'axis', title: 'When', callout: { kicker: 'Place it', text: 'Put each launch on its year' }, axis: { scale: 'linear', min: 2008, max: 2018, unit: 'year', tick: 1, mode: 'place' },
    lanes: [{ id: 'line', label: 'Line' }, { id: 'tray', label: 'Tray' }], cards: [{ id: 'chip', label: 'chip', laneId: 'tray' }],
    behaviour: { version: 1, rev: 1, rules: [{ ...rules[0], id: 'q', kind: 'answer', after: undefined, notes: undefined, questions: [{ qid: 'q', type: 'place', keyRef: 'k', explain: 'As quokka said' }] }, ...rules] } }
  await db.slates.updateMany({ _id: { $in: ['open', 'link', 'named', 'drive'] } }, { $set: { 'creative.model.workshop': JSON.parse(JSON.stringify(years)), revision: 2 } })
  try {
    const drew = []
    for (const who of people) for (const [id, inputs] of [['slates.view', [{}]], ['exports.slate', [{ format: 'svg' }, { format: 'drawio' }, { format: 'excalidraw' }]], ['slates.get', [{ drawn: true }]]]) for (const input of inputs) {
      await fresh()
      const { body } = await ask(who, id, input)
      if (!body) continue
      const file = id === 'exports.slate' ? Buffer.from((await db.exportFiles.findOne({}))?.bytes?.buffer ?? []).toString('utf8') : null, given = id === 'slates.get' ? body.drawing : file ?? body
      assert.deepEqual(told(given), [], `${who[0]} ${id} ${JSON.stringify(input)}`)
      // (an SVG's words are its letters' outlines)
      if (input.format !== 'svg') assert.match(typeof given === 'string' ? given : JSON.stringify(given), /Put each launch on its/, `${who[0]} ${id}: the board's own question`)
      drew.push(`${who[0]} ${id}`)
    }
    for (const who of ['viewer\'s token', 'commenter\'s token', 'EDITOR\'s token']) for (const id of ['slates.view', 'exports.slate']) assert.ok(drew.includes(`${who} ${id}`), `${who} ${id}: ${drew.length}`)
  } finally { await seedAgain() }
})

test('a reader is told how many notes wait, and gets the rest as it was', async () => {
  const { body: whole } = await ask(reader('EDITOR\'s token'), 'slates.get')
  for (const who of ['visitor, public slate', 'viewer\'s token', 'commenter\'s token', 'public slate, a stranger\'s token']) {
    const { body } = await ask(reader(who), 'slates.get')
    assert.deepEqual(body.warnings, [HELD], who)
    assert.equal(body.nodeCount, whole.nodeCount - 2, who) // the note, and the caption a style wrote out of it
    assert.deepEqual(body.connections.map((line) => [line.from, line.to]), [['intro', 'two']], who)
    assert.equal(body.comments.count, 1, who)
    assert.deepEqual(body.nodes, whole.nodes.filter((node) => !['answer', 'cap'].includes(node.id)), who)
    const { body: mermaid } = await ask(reader(who), 'slates.exportMermaid')
    assert.ok(mermaid.warnings.includes(HELD), who)
  }
  assert.equal(whole.warnings, undefined)
  assert.equal(whole.connections.length, 3)
  assert.equal(whole.comments.count, 2)
})

test('Mermaid written for an editor is never handed to a reader', async () => {
  const editor = reader('EDITOR\'s token'), viewer = reader('viewer\'s token')
  for (const input of [{}, { canonical: true }]) {
    const first = await ask(editor, 'slates.exportMermaid', input)
    assert.deepEqual(told(first.body), ['note', 'line', 'art'].filter((name) => told(first.body).includes(name)))
    assert.ok(told(first.body).includes('note'))
    assert.deepEqual(told((await ask(viewer, 'slates.exportMermaid', input)).body), [])
    assert.deepEqual(await ask(editor, 'slates.exportMermaid', input), first)
  }
  // nor to the same person, by the same token, once they may only read it
  const theirs = { _id: 'editor-named' }, was = await db.slateAccess.findOne(theirs)
  await db.slateAccess.updateOne(theirs, { $set: { slateAccessPermissionId: 'READ' } })
  try {
    for (const input of [{}, { canonical: true }]) assert.deepEqual(told((await ask(editor, 'slates.exportMermaid', input)).body), [])
  } finally { await db.slateAccess.replaceOne(theirs, was) }
})

test('a vote that is over names the note it chose only to who may read the note', async () => {
  const editor = reader('EDITOR\'s token')
  const vote = (id, input) => registry.run(editor[1], id, { shareId: editor[2], ...input }, {})
  await vote('votes.start', {})
  await vote('votes.cast', { noteId: 'answer' })
  await vote('votes.reveal', {})
  const words = async (name) => (await ask(reader(name), 'votes.get')).body.round.results.map((row) => [row.noteId, row.dots, row.text])
  assert.deepEqual(await words('EDITOR\'s token'), [['answer', 1, 'Quokka sales tripled after the merger']])
  assert.deepEqual(await words('viewer\'s token'), [], 'the note is not in the results at all')
})

test('once the board is answered, every reader gets the whole slate', async () => {
  await db.slates.updateOne({ _id: 'named' }, { $set: { 'creative.model.workshop': { ...board, cards: [{ id: 'chip', label: 'chip', laneId: 'yes' }] }, revision: 2 } })
  try {
    const { body } = await ask(reader('viewer\'s token'), 'slates.get')
    assert.deepEqual([told(body).includes('note'), body.warnings, body.connections.length, body.comments.count], [true, undefined, 3, 2])
  } finally { await seedAgain() }
})

test('a reader\'s page keeps the slate it has open: they comment and vote on a note once they have seen it', async () => {
  const [, principal, shareId] = reader('commenter')
  await registry.run(principal, 'comments.add', { shareId, noteId: 'answer', text: 'Now I see' }, { inPage: true })
  assert.equal(await db.comments.countDocuments({ slateId: 'named', nodeId: 'answer', text: 'Now I see' }), 1)
})

test('an infographic\'s stored text leaves out what belongs to a note that waits, and nothing else', async () => {
  const { body: whole } = await ask(reader('EDITOR\'s token'), 'infographics.get')
  const { body } = await ask(reader('viewer\'s token'), 'infographics.get')
  assert.deepEqual(whole.sections.map((section) => section.id), ['s1', 's2'])
  assert.deepEqual([body.title, body.keyMessage, body.sections.map((section) => section.id), body.content.facts.map((one) => one.id)], ['Our year', '', ['s2'], ['f2']])
  assert.deepEqual(body.content.sections, [RECORD.provenance.content.sections[1]])
  assert.deepEqual(body.warnings, [HELD])
  const { body: facts } = await ask(reader('viewer\'s token'), 'infographics.facts.get')
  assert.deepEqual(facts.facts.map((one) => one.id), ['f2'])
  assert.deepEqual(facts.warnings, [HELD])
})

test('a copy by whoever may edit keeps its hidden notes, and an agent is told that it does', async () => {
  const { body } = await ask(reader('EDITOR\'s token'), 'slates.copy')
  const copy = await db.slates.findOne({ shareId: body.shareId })
  assert.deepEqual([copy.nodes.length, copy.userId], [4, 'editor'])
  assert.deepEqual(body.warnings, ['This copy also holds notes a board still hides: 1 note stays hidden until its board is answered.'])
  assert.deepEqual(told(body), [])
  const page = await registry.run(person('editor'), 'slates.copy', { shareId: 'share-named' }, { inPage: true })
  assert.equal(page.body.warnings, undefined)
})

test('a student in a class and a learner who may only view cannot copy the slate to read its answers', async () => {
  const before = await db.slates.countDocuments({})
  // named on it, by a view link (as a published course's slates are shared), by the project's link; from the page and by a token
  for (const [name, principal, shareId, options] of people.filter(([who]) => /^(student|viewer|view link|project view link)/.test(who))) {
    await assert.rejects(registry.run(principal, 'slates.copy', { shareId }, { ...options, inPage: principal.kind !== 'agent' }), (error) => error.status === 404 || error.status === 403, name)
  }
  assert.equal(await db.slates.countDocuments({}), before)
})

test('a sign-off compares the slate itself: a reader is told the same as an editor', async () => {
  const [viewer, editor] = await Promise.all(['viewer\'s token', 'EDITOR\'s token'].map((name) => ask(reader(name), 'attestations.list')))
  assert.ok(editor.body.current.contentHash)
  assert.equal(viewer.body.current.contentHash, editor.body.current.contentHash)
})

test('the files of a sign-off are the slate whole: a reader gets their addresses once the board is answered', async () => {
  const { attestations } = await import('../web/app/server/attestations/meteor.js')
  const { WORDS } = await import('../web/app/server/attestations/core.mjs'), { verifyPage } = await import('../web/app/server/attestations/verify-page.mjs')
  const files = async (who, id) => { const [, principal] = reader(who)
    // (anyone reads a public slate's sign-off on its check page, which asks without an account)
    const record = principal.kind === 'visitor' ? await attestations.get({ kind: 'person', userId: null }, { attestationId: id })
      : (await registry.run(principal, 'attestations.get', { attestationId: id }, { inPage: PAGE.includes(principal.kind) })).body
    // the files, or why there are none: never both, and the check page says the same
    assert.equal(record.filesNote, record.downloads ? undefined : WORDS.notesHidden, who)
    if (record.access === 'full') { const page = verifyPage(record, { nonce: 'n' }).replaceAll('&#39;', "'"); assert.equal(page.includes(WORDS.notesHidden), !record.downloads, who); assert.equal(page.includes('evidence bundle'), Boolean(record.downloads), who) }
    return Boolean(record.downloads)
  }
  const signed = {}
  for (const shareId of ['share-named', 'share-open']) signed[shareId] = (await registry.run(person('owner'), 'slates.attest', { shareId, note: 'Checked against the plan' }, { inPage: true })).body.attestation.attestationId
  const readers = [['viewer', 'share-named'], ['commenter', 'share-named'], ['student', 'share-named'], ['viewer\'s token', 'share-named'], ['commenter\'s token', 'share-named'], ['visitor, public slate', 'share-open'], ['public slate, a stranger\'s token', 'share-open']]
  for (const [who, shareId] of readers) assert.equal(await files(who, signed[shareId]), false, who)
  for (const who of ['EDITOR', 'EDITOR\'s token', 'OWNER\'s token']) assert.equal(await files(who, signed['share-named']), true, who)
  const { body: { attestations: [row] } } = await ask(reader('viewer\'s token'), 'attestations.list')
  assert.ok(row.contentHash && !row.downloads); assert.equal(row.filesNote, WORDS.notesHidden)
  const viewer = { kind: 'person', userId: 'viewer' }
  const refused = (error) => error.status === 403 && error.code === 'notes_hidden'
  await assert.rejects(attestations.bundleFor(viewer, signed['share-named']), refused)
  // nor from their page, nor by signing the version off themselves: a member of the team may, who only reads the slate
  for (const door of ['content', 'contentFor']) await assert.rejects(attestations[door](viewer, signed['share-named'], { inPage: true }), refused)
  const theirs = (await registry.run(viewer, 'slates.attest', { shareId: 'share-named', note: 'Looked at it' }, { inPage: true })).body.attestation
  assert.ok(theirs.note && !theirs.downloads); assert.equal(theirs.filesNote, WORDS.notesHidden)
  await assert.rejects(attestations.content(viewer, theirs.attestationId, { inPage: true }), refused)
  assert.ok(told((await attestations.content({ kind: 'person', userId: 'editor' }, signed['share-named']))).includes('note'))
  // what is sent on to another service is read by its readers: nothing goes while the board hides notes, the editor is told
  await assert.rejects(attestations.bundleFor({ kind: 'person', userId: 'editor' }, signed['share-named']), (error) => refused(error) && error.message === WORDS.notSent)
  // answered: the same version's files are theirs again
  const own = (laneId) => ({ $set: { 'creative.model.workshop.cards': board.cards.map((card) => ({ ...card, laneId })) } })
  const was = await db.slates.findOne({ _id: 'open' })
  await db.slates.updateOne({ _id: 'open' }, own(board.lanes.at(-1).id))
  try { assert.equal(await files('visitor, public slate', signed['share-open']), true) } finally { await db.slates.replaceOne({ _id: 'open' }, was) }
  // a slate that cannot be read again at that moment may hide some: no files, and the same sentence
  const { findOne } = db.slates, blind = async () => { db.slates.findOne = async (query, options) => (options?.projection?.nodes ? null : findOne.call(db.slates, query, options)); try { return await files('visitor, public slate', signed['share-open']) } finally { db.slates.findOne = findOne } }
  await db.slates.updateOne({ _id: 'open' }, own(board.lanes.at(-1).id))
  try { assert.equal(await blind(), false); assert.equal(await files('visitor, public slate', signed['share-open']), true) } finally { await db.slates.replaceOne({ _id: 'open' }, was) }
  // no word of it where there would be no files anyway: an older version for someone outside the team, a deleted slate
  const before = await db.slates.findOne({ _id: 'open' }), outsider = async () => (await registry.run(reader('public slate, a stranger\'s token')[1], 'attestations.get', { attestationId: signed['share-open'] }, {})).body
  assert.equal((await outsider()).filesNote, WORDS.notesHidden)
  await db.slates.updateOne({ _id: 'open' }, { $set: { 'nodes.0.options.text': 'Changed since' } })
  try { const older = await outsider(); assert.equal(older.access, 'full'); assert.ok(!older.downloads && !older.filesNote) } finally { await db.slates.replaceOne({ _id: 'open' }, before) }
  await db.slateAttestations.updateOne({ _id: signed['share-open'] }, { $set: { slateDeleted: true } })
  const gone = await attestations.get({ kind: 'person', userId: null }, { attestationId: signed['share-open'] }); assert.ok(!gone.downloads && !gone.filesNote)
  await db.slateAttestations.deleteMany({})
})

test('who may sign a slate off reads before they do that its board still hides notes, and an agent that asks them to is told the same', async () => {
  const { STILL_HIDDEN, hiddenNotice } = await import('../web/app/imports/api/common/sign-off-words.mjs')
  assert.equal(STILL_HIDDEN, 'This slate still hides some notes. They\'re part of what you sign.')
  const now = async (who, shareId = 'share-named') => hiddenNotice((await registry.run(who, 'attestations.list', { shareId, limit: 1 }, { inPage: PAGE.includes(who.kind) })).body.current)
  const says = async () => Promise.all([person('owner'), person('editor'), person('viewer')].map((who) => now(who)))
  assert.deepEqual(await says(), [STILL_HIDDEN, STILL_HIDDEN, STILL_HIDDEN])
  // nobody who cannot sign it: somebody from outside the team, a guest, an agent
  for (const [who, shareId] of [[person('eve'), 'share-open'], [person('gus', 'guest'), 'share-open'], [await token('viewer'), 'share-named'], [await token('editor'), 'share-named']]) assert.equal(await now(who, shareId), null, `${who.kind} ${who.userId}`)
  const asks = async () => (await registry.run(await token('editor'), 'signoffs.request', { shareId: 'share-named' }, {})).body.notice
  assert.equal(await asks(), STILL_HIDDEN)
  // once the board is answered nothing is hidden, and nothing is said
  await db.slates.updateOne({ _id: 'named' }, { $set: { 'creative.model.workshop': { ...board, cards: [{ id: 'chip', label: 'chip', laneId: 'yes' }] } } })
  try { assert.deepEqual([await says(), await asks()], [[null, null, null], undefined]) } finally { await seedAgain(); await db.pendingCards.deleteMany({}) }
})

test('a sign-off keeps whether notes were hidden from whoever signed: every record of it says so, and only who saw all of it keeps its files', async () => {
  const { attestations } = await import('../web/app/server/attestations/meteor.js'), { verifyPage } = await import('../web/app/server/attestations/verify-page.mjs'), { readZip } = await import('../web/app/server/diagram-import/zip.mjs')
  const SAID = 'Some notes were hidden from the person who signed when they signed.', shareId = 'share-named', people = ['owner', 'editor', 'viewer', 'talker']
  const sign = async (who) => (await registry.run(person(who), 'slates.attest', { shareId, note: 'Checked against the plan' }, { inPage: true })).body.attestation
  const answered = (laneId) => db.slates.updateOne({ _id: 'named' }, { $set: { 'creative.model.workshop.cards': board.cards.map((card) => ({ ...card, laneId })) } })
  // every way to a version's files, for one person: the list, the record, its download address, Versions, evidence, the bundle
  const ways = async (principal, attestationId, inPage = principal.kind === 'person') => {
    const got = async (ask) => { try { return Boolean(await ask()) } catch (error) { assert.equal(error.code, 'notes_hidden'); return false } }
    const listed = (await registry.run(principal, 'attestations.list', { shareId }, { inPage })).body.attestations.find((row) => row.attestationId === attestationId), record = await attestations.get(principal, { attestationId }, { inPage })
    const load = () => { const at = new URL(record.downloads['slate.json'], 'https://x.example').searchParams; return attestations.download(attestationId, 'slate.json', { expires: at.get('expires'), sig: at.get('sig'), for: at.get('for') ?? '', page: at.get('page') ?? '' }) }
    for (const one of [listed, record]) assert.equal(Boolean(one.filesNote), !one.downloads)
    return [listed.downloads, record.downloads, record.downloads && await load(), await got(() => attestations.content(principal, attestationId, { inPage })), await got(() => attestations.contentFor(principal, attestationId, { inPage })), await got(() => attestations.bundleFor(principal, attestationId)), await got(() => attestations.evidenceFor(principal, attestationId, { accept: ['application/zip'] }))].map(Boolean)
  }
  await db.auditEvents.deleteMany({}) // (the tests before took their sign-offs away again, not the log's lines about them)
  // (what is sent to another service, the last two, waits for whoever sends it while a board hides notes)
  const every = [true, true, true, true, true, false, false], none = Array(7).fill(false), hashes = new Set()
  try {
    for (const who of people) {
      const hid = ['viewer', 'talker'].includes(who), made = await sign(who), id = made.attestationId
      assert.equal(made.notesHidden, hid, who); assert.equal(Boolean(made.downloads), !hid, who); hashes.add(made.contentHash)
      assert.equal((await db.slateAttestations.findOne({ _id: id })).reviewer.notesHidden, hid)
      // the record as anyone reads it, whole or its public part, the check page, and the evidence a compliance tool is sent
      for (const reads of [person('editor'), await token('viewer'), person('eve'), { kind: 'person', userId: null }]) {
        const record = await attestations.get(reads, { attestationId: id }, {})
        assert.equal(record.notesHidden, hid, who); assert.equal(verifyPage(record, { nonce: 'n' }).includes(SAID), hid, who); assert.equal(record.chainOk, true)
      }
      await answered('yes')
      const zip = readZip((await attestations.evidenceFor(person('owner'), id, { accept: ['application/zip'] })).bytes), text = (name) => [...zip].find(([file]) => file.endsWith(name))[1]().toString()
      await answered('tray')
      assert.equal(text('README.txt').includes(SAID), hid, who); assert.equal(JSON.parse(text('record.json')).notesHidden, hid, who)
      assert.deepEqual([await ways(person(who), id), await ways(await token(who), id)], hid ? [none, none] : [every, every], who)
    }
    assert.equal(hashes.size, 1, 'the version\'s own hash knows nothing of it')
    // answered: nothing is hidden from anybody. A viewer signs, then the board is cleared again
    await answered('yes')
    const seen = (await sign('viewer')).attestationId, theirs = (await sign('talker')).attestationId
    for (const id of [seen, theirs]) assert.equal((await attestations.get(person('viewer'), { attestationId: id }, { inPage: true })).notesHidden, false)
    await answered('tray')
    assert.deepEqual(await ways(person('viewer'), seen), every); assert.deepEqual(await ways(await token('viewer'), seen), every)
    // nobody else's version, nobody else, and not on a record from before the mark: it does not know
    assert.deepEqual(await ways(person('viewer'), theirs), none); assert.deepEqual(await ways(person('talker'), seen), none)
    const row = await db.slateAttestations.findOne({ _id: seen }), { notesHidden: _mark, ...before } = row.reviewer
    await db.slateAttestations.updateOne({ _id: seen }, { $set: { reviewer: before } })
    const old = await attestations.get(person('viewer'), { attestationId: seen }, { inPage: true })
    assert.ok(!('notesHidden' in old) && !verifyPage(old, { nonce: 'n' }).includes(SAID)); assert.deepEqual(await ways(person('viewer'), seen), none)
    assert.equal(old.chainOk, false, 'the record\'s hash covers the mark: taking it out shows')
  } finally { await seedAgain(); await db.slateAttestations.deleteMany({}) }
})

test('a signed-off version opened by its id: whole for whoever can open the slate, its public part for a stranger', async () => {
  const sources = [{ url: 'https://example.org/plan', label: 'The plan' }]
  // (the one who signs is a second editor: the owner and the first one read somebody else's)
  await db.users.insertOne({ ...await db.users.findOne({ _id: 'editor' }), _id: 'signer', emails: [{ address: 'signer@x.example', verified: true }], profile: { firstName: 'signer' } })
  await db.slateAccess.insertOne({ ...await db.slateAccess.findOne({ _id: 'editor-named' }), _id: 'signer-named', accessKey: 'key-signer-named', userId: 'signer' })
  const made = await registry.run(person('signer'), 'slates.attest', { shareId: 'share-named', note: 'Checked against the plan', sources }, { inPage: true }), { attestationId } = made.body.attestation
  assert.equal(made.body.attestation.note, 'Checked against the plan'); assert.ok(made.body.attestation.downloads)
  const open = async (principal) => (await registry.run(principal, 'attestations.get', { attestationId }, { inPage: PAGE.includes(principal.kind) })).body
  // [who, all of the record, its files]
  const everyone = [['signer', person('signer'), true, true], ['signer\'s token', await token('signer'), true, true], ...[['EDITOR', true], ['EDITOR\'s token', true], ['OWNER\'s token', true], ['viewer', false], ['viewer\'s token', false]].map(([who, files]) => [who, reader(who)[1], true, files]),
    ['OWNER', person('owner'), true, true], ['stranger', person('eve'), false, false], ['stranger\'s token', await token('eve'), false, false]]
  try {
    for (const [who, principal, whole, files] of everyone) {
      const record = await open(principal)
      assert.equal(record.access, whole ? 'full' : 'public', who); assert.ok(record.contentHash && record.verifyUrl, who)
      assert.equal(record.note, whole ? 'Checked against the plan' : undefined, who); assert.deepEqual(record.sources?.map(({ url, label }) => ({ url, label })), whole ? [{ url: 'https://example.org/plan', label: 'The plan' }] : undefined, who)
      assert.equal(record.shareId, whole ? 'share-named' : undefined, who); assert.equal(Boolean(record.downloads?.['slate.json'] && record.downloads['evidence.zip']), files, who); assert.equal(Boolean(record.filesNote), whole && !files, who)
    }
  } finally { await db.slateAttestations.deleteMany({}); await db.slateAccess.deleteOne({ _id: 'signer-named' }); await db.users.deleteOne({ _id: 'signer' }) }
})

test('a talk given live reaches a reader without the lines that give the note away, by no way, and is still seen to be on', async () => {
  // its captions were written while the board was answered. A follower is sent them again when the talk moves on, not at the
  // moment the board is cleared: they had the line until then
  const captions = ['Your turn', 'Quokka sales tripled after the merger', 'Then the quokka came']
  const livePresentation = { sessionId: 's'.repeat(64), step: 1, revision: 3, expiresAt: Date.now() + 100_000,
    deck: { name: 'Quokka sales tripled after the merger', viewpoints: [['intro'], ['answer'], ['two']].map((nodeIds, i) => ({ nodeIds, narrative: captions[i], duration: 3000 })) } }
  await db.slates.updateMany({}, { $set: { livePresentation } })
  // (the page follows a talk by an address without a dash)
  const plain = (key) => key.replace('-', '')
  for (const id of Object.keys(SLATES)) await db.slates.updateOne({ _id: id }, { $set: { shareId: `share${id}` } })
  await db.slateAccess.updateOne({ _id: 'l' }, { $set: { accessKey: 'keyl' } })
  const addresses = async () => { for (const id of Object.keys(SLATES)) await db.slates.updateOne({ _id: id }, { $set: { shareId: `share-${id}` } }); await db.slateAccess.updateOne({ _id: 'l' }, { $set: { accessKey: 'key-l' } }) }
  const follow = async (userId, shareId) => { const page = await meteor.subscribe('slates.presentationState', { userId }, plain(shareId)); page.stop(); return page.docs.find((doc) => doc.liveDeck)?.liveDeck }
  try {
    for (const [who, way] of [['viewer', 'share-named'], ['talker', 'share-named'], ['student', 'share-named'], ['gus', 'key-l'], [null, 'share-open']]) {
      const deck = await follow(who, way)
      assert.deepEqual([deck?.viewpoints.map((point) => point.narrative), told(deck)], [['Your turn', '', ''], []], `${who} follows ${way}`)
    }
    for (const who of ['editor', 'owner']) assert.deepEqual((await follow(who, 'share-named')).viewpoints.map((point) => point.narrative), captions, `${who} follows it whole`)
    await addresses()
    // an agent, by every read there is
    const gave = []
    for (const action of registry.list()) {
      const { id } = action
      if (action.kind !== 'read' || !action.input?.properties?.shareId || (!MORE[id] && (action.input.required || []).some((name) => name !== 'shareId'))) continue
      for (const who of people) for (const more of MORE[id] || [{}]) {
        if (EDITS.test(who[0]) || PAGE.includes(who[1].kind) || !action.principals.includes(who[1].kind)) continue
        const out = await ask(who, id, more), words = told(out.body ?? out.refused)
        if (words.length) gave.push(`${id} ${JSON.stringify(more)} ${who[0]}: ${words}`)
      }
    }
    assert.deepEqual(gave, [])
    const { live } = (await ask(reader('viewer\'s token'), 'presentations.live.get')).body
    assert.deepEqual([live.name, live.step, live.steps], ['', 1, 3])
    assert.equal((await ask(reader('EDITOR\'s token'), 'presentations.live.get')).body.live.name, livePresentation.deck.name)
    const { visibleLiveSession } = await import('../web/app/server/methods/live-presentation.mjs'), { slateForReader } = await import('../web/app/server/common/slate-for-reader.mjs')
    assert.equal(visibleLiveSession(slateForReader(await db.slates.findOne({ _id: 'named' })))?.step, 1, 'whoever reads the slate is told that the talk is on')
  } finally { await addresses(); await db.slates.updateMany({}, { $unset: { livePresentation: '' } }) }
})

test('a slate\'s security tables say nothing of a note that waits, nor of the lines to it', async () => {
  const get = async (name) => (await ask(reader(name), 'security.get')).body
  const [viewer, editor] = [await get('viewer\'s token'), await get('EDITOR\'s token')]
  assert.deepEqual([Object.keys(viewer.security.notes), Object.keys(viewer.security.lines), viewer.boundaries], [['two'], ['l2'], {}])
  assert.deepEqual([Object.keys(editor.security.notes).sort(), Object.keys(editor.security.lines).sort(), Object.keys(editor.boundaries)], [['answer', 'two'], ['l1', 'l2'], ['answer']])
  const { slateForReader } = await import('../web/app/server/common/slate-for-reader.mjs')
  assert.deepEqual(slateForReader(await db.slates.findOne({ _id: 'named' })).security, { v: 1, notes: { two: { element: 'process' } }, lines: { l2: { notes: 'plain files' } } })
})

test('a list card keeps the note\'s place and size, and has no words of it, on a line or in a caption either', async () => {
  const projectKey = (await db.projectAccess.findOne({ projectId: 'drive', kind: 'link' })).accessKey
  const list = async (userId) => (await meteor.call('slates.open', { userId, connection: { id: `list-${userId}`, clientAddress: '127.0.0.1' } }, { type: 'project', projectId: 'drive', linkKey: projectKey, skip: 0, limit: 20 })).slates
  const [row] = await list('eve'), [own] = await list('owner'), stored = nodes()
  const box = ({ options: { id, xPos, yPos, width, height } }) => ({ id, xPos, yPos, width, height })
  assert.deepEqual(row.nodes.map(box), stored.map(box))
  assert.equal(row.nodes.find((node) => node.options.id === 'answer').options.text, '')
  // nor in a line's label or in what a style wrote out of it
  const said = [SECRET.note, SECRET.line, SECRET.art]
  for (const words of said) assert.ok(!words.test(JSON.stringify(row)), String(words))
  for (const words of said) assert.ok(words.test(JSON.stringify(own)), String(words))
  // nor in the search's copy of the words, or by any other field that keeps the notes a second time
  assert.ok(SECRET.note.test(own.options.searchText))
  for (const key of ['searchText', 'searchName', 'searchDescription', 'staticImage', 'staticFrameImage', 'uploadedFiles', 'lastSavedGoogleDocUrl']) assert.ok(!(key in row.options), key)
  assert.deepEqual(row.nodes[0].relationships.associations.map(({ id, label }) => ({ id, label })), [{ id: 'l1', label: undefined }, { id: 'l2', label: 'plain line' }])
  assert.equal(row.nodes[2].relationships.associations.length, 1) // the line from it is still drawn
})

test('the course builder reads a slate as its person may read it', async () => {
  const { readSlateSource } = await import('../web/app/server/learn/slate-source-read.js')
  const read = async (userId) => JSON.stringify(await readSlateSource({ kind: 'person', userId }, 'share-named'))
  assert.ok(SECRET.note.test(await read('editor')))
  const seen = await read('viewer')
  assert.ok(/Your turn/.test(seen))
  assert.ok(!SECRET.note.test(seen))
  // a slate taken as a source for a public course is read by the same rule (the builder takes its name and its notes)
  const { openable } = await import('../web/app/server/learn/slate-source-read.js')
  const source = async (userId) => { const { nodes, options } = await openable('share-named', userId); return JSON.stringify([nodes, options.name, options.title]) }
  assert.ok(SECRET.note.test(await source('editor')))
  assert.ok(/Your turn/.test(await source('viewer')) && !SECRET.note.test(await source('viewer')))
  const { readFileSync } = await import('node:fs')
  assert.match(readFileSync(new URL('../web/app/server/learn/public-builder-meteor.js', import.meta.url), 'utf8'), /async readSlate\(principal, shareId\) \{\n      const slate = await openable\(shareId, principal\?\.userId \|\| null\)/)
})

test('a seat in the live room, which carries every edit, only for who may edit while a note waits', async () => {
  const { Meteor } = await import('meteor/meteor'), had = { ...Meteor.settings }
  Object.assign(Meteor.settings, { slateboxAPI: { publicKey: 'pk', secretKey: 'relay-secret' }, public: { ...had.public, wsUrl: 'wss://relay.test' } })
  // the tests above ask more in one minute than a token may (rate-limit.mjs): here the next minute has begun
  await db.apiRateWindows.deleteMany({})
  try {
    const seat = (name) => ask(reader(name), 'slates.live')
    for (const name of ['viewer\'s token', 'visitor, public slate']) {
      const [, principal, shareId] = reader(name)
      await assert.rejects(registry.run(principal, 'slates.live', { shareId }), (error) => error.status === 409 && error.code === 'notes_hidden' && /slates\.get/.test(error.message), name)
    }
    assert.equal((await seat('EDITOR\'s token')).body.role, 'read')
    // nothing waits any more: a seat for every reader, as before
    await db.slates.updateOne({ _id: 'named' }, { $set: { 'creative.model.workshop': { ...board, cards: [{ ...board.cards[0], laneId: 'yes' }] } } })
    assert.equal((await seat('viewer\'s token')).body.role, 'read')
  } finally {
    Object.assign(Meteor.settings, had)
    await db.slates.updateOne({ _id: 'named' }, { $set: { 'creative.model.workshop': board } })
  }
})
