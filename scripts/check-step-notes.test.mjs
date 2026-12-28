// A course's knowledge check gives nobody the notes its board keeps back before they have answered it: not when the slate is
// opened, not through its live room, not in a comment. Once answered, they come, for that learner alone.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/check-step-notes.test.mjs
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query, op) => { const rows = await collection.rawCollection().find(query).toArray(); return op === 'count' ? rows.length : rows } })
meteor.db.slateEvents.aggregate = () => ({ toArray: async () => [] })
meteor.db.slateEvents.distinct = async () => []
const { attestations } = await import('../web/app/server/attestations/meteor.js')
process.env.SLATEBOX_INFOGRAPHICS = '1'
await meteor.startup()
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/methods/collaborators.js')
await import('../web/app/server/publications.js')
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/creative-slates.js')
await import('../web/app/server/methods/presentationStepSlate.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { searchFieldsOf } = await import('../web/app/server/slate-search-fields.mjs')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop())
const { registry } = await import('../web/app/server/actions/mount.js')
const { API_TOKEN_SCOPES } = await import('../web/app/server/api-token-core.mjs')
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { default: tokens } = await import('../web/app/server/api-token-auth.mjs')
const { checkCopies } = await import('../web/app/server/learn/check-copy-meteor.js')
const { readZip } = await import('../web/app/server/diagram-import/zip.mjs')
const { db } = meteor
// where the check's chips lie on the stored slate: in the tray, or (check-step-tried.test.mjs) where its author's own try left them
const LIE = globalThis.chipsLieIn ?? 'tray'
// whether the quiz is no step of its project's course: somebody only shared it (shared-quiz-notes.test.mjs)
const ALONE = globalThis.quizAlone === true
// a presentation that somebody who may edit a shared quiz makes of it says what they see: the notes too, once its board counts as answered
const EDITOR_SAYS = ALONE && LIE === 'yes'
const WORD = /quokka|zanzibar|giraffe|tripled after/i
const board = (more = {}) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: ['chip', 'chip2'].map((id) => ({ id, label: id, laneId: LIE })),
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip', 'chip2'] }] },
  behaviour: { version: 1, rev: 1, rules: [
    { id: 'a', kind: 'answer', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, questions: [{ qid: 'q', type: 'match', keyRef: 'k1', explain: 'Reason beside it' }] },
    { id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'all-placed', notes: ['answer'], ...more }] } })
// the same board with nothing on it that somebody answers for themselves: where its cards lie is everybody's
const plain = () => { const { behaviour, ...rest } = board(); return { ...rest, behaviour: { ...behaviour, rules: behaviour.rules.slice(1) } } }
const line = (id, parentId, childId, label) => ({ id, parentId, childId, label })
const note = (id, text, associations = [], more = {}) => ({ options: { id, text, xPos: 0, yPos: 0, width: 200, height: 80, ...more }, relationships: { associations } })
const nodes = () => [note('intro', 'Your turn', [line('l1', 'intro', 'answer', 'zanzibar line'), line('l2', 'intro', 'two', 'plain line')]), note('two', 'Second'), note('answer', 'Quokka sales tripled after the merger'),
  note('cap', 'So sales tripled after the merger', [], { styleRole: 'caption' })]
const stored = (id, more) => ({ _id: id, shareId: `share${id}`, userId: 'owner', orgId: 'A', sharingRevision: 1, revision: 1, nodes: nodes(), options: { id, name: 'Check', isPrivate: true, ...searchFieldsOf({ options: { name: 'Check' }, nodes: nodes() }), styleOriginal: { nodes: nodes() }, staticImage: 'https://files.x.example/quokka_1.png', uploadedFiles: [{ name: 'quokka.pdf', url: 'https://files.x.example/quokka.pdf' }] },
  creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: board() } }, nativeCanvasDrawing: true, ...more })
before(async () => {
  meteor.resetDb()
  await db.organizations.insertOne({ _id: 'A', name: 'Team A' })
  await db.permissions.insertOne({ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' })
  const person = (_id, more = {}) => ({ _id, orgId: 'A', teams: [{ orgId: 'A', via: 'invite' }], isAnonymous: false, emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([person('owner'), person('learner'), person('other'), person('editor'), { _id: 'gus', isAnonymous: true, profile: {} }])
  const path = [{ stepId: 'one', kind: 'read', slateId: 'lesson', title: 'Read' }, ...(ALONE ? [] : [{ stepId: 'two', kind: 'check', slateId: 'quiz', title: 'Check', required: true }])]
  await db.projects.insertMany([{ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: null, name: 'Course', course: { title: 'Course', path } }, { _id: 'folder', rootId: 'drive', parentId: 'drive', ownerId: 'owner', name: 'Unit' },
    { _id: 'elsewhere', rootId: 'elsewhere', parentId: null, ownerId: 'owner', orgId: null, name: 'Other' }])
  await db.projectAccess.insertMany([{ _id: 'pl', projectId: 'drive', kind: 'link', role: 'viewer', accessKey: 'viewkey-0001' }, ...[['learner', 'viewer'], ['other', 'commenter'], ['editor', 'editor']].map(([userId, role]) => ({ _id: `p-${userId}`, projectId: 'drive', kind: 'user', userId, role }))])
  await db.slates.insertMany([stored('quiz', { projectId: 'folder' }), stored('lesson', { projectId: 'drive', creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: plain() } } })])
  await db.comments.insertMany([{ _id: 'c1', slateId: 'quiz', nodeId: 'answer', text: 'giraffe words', timestamp: 1, createdByUserId: 'owner', createdByUserName: 'Ada' }, { _id: 'c2', slateId: 'quiz', nodeId: 'two', text: 'fine words', timestamp: 2, createdByUserId: 'owner', createdByUserName: 'Ada' }])
})
const as = (userId) => ({ userId, connection: { id: `c-${userId}`, clientAddress: '127.0.0.1' } })
const open = (userId, more = {}, slate = 'quiz') => meteor.call('slates.open', as(userId), { shareId: `share${slate}`, ...more })
const seat = (userId, more = {}) => meteor.call('collaborators.init', as(userId), { shareId: 'sharequiz', routeKey: 'sharequiz', ...more })
// what a publication sends this person at first; then the page is left (a vote's asks again every minute until it is)
const read = async (name, userId, ...args) => { const page = await meteor.subscribe(name, { userId }, ...args); page.stop(); return page.docs }
const says = (answer) => WORD.test(JSON.stringify(answer))
const attempt = (learner, placements, more = {}) => db.learnAttempts.insertOne({ _id: `${learner}${placements.length}${more.state ?? ''}`, slateId: 'quiz', boardId: 'main', learner, n: 1, state: 'submitted', placements, ...more })
const caller = (userId, kind = 'person') => ({ kind, userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'projects:read'] })
const agentOf = async (userId) => {
  const { token: secret } = await tokens.createApiToken({ userId, name: 'agent', scopes: ['slates:read'] })
  const { token } = await tokens.authenticateApiRequest({ headers: { authorization: `Bearer ${secret}` } })
  return { kind: 'agent', userId, tokenId: token._id, tokenName: token.name, scopes: token.scopes }
}
const all = ['chip', 'chip2'].map((cardId, index) => ({ cardId, laneId: 'yes', index }))

test('whoever takes the check opens it without the notes, their lines and what a style wrote out of them', async () => {
  for (const [who, more, level] of [['learner', {}, 'READ'], ['learner', { learn: 'drive' }, 'READ'], ['other', {}, 'COMMENT'], ['gus', { projectKey: 'viewkey-0001' }, 'READ'], [null, { projectKey: 'viewkey-0001' }, 'READ'], ...(ALONE ? [] : [['editor', { learn: 'drive' }, 'COMMENT'], ['owner', { learn: 'drive' }, 'COMMENT']])]) {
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
    for (const [who, more] of [['learner', {}], ['other', {}], ['gus', { projectKey: 'viewkey-0001' }], ...(ALONE ? [] : [['editor', { learn: 'drive' }]])]) {
      for (const door of ['init', 'refresh']) {
        const answer = await meteor.call(`collaborators.${door}`, as(who), { shareId: 'sharequiz', routeKey: 'sharequiz', ...more })
        assert.equal(answer.relayCode, 'answer-first', `${who} ${door}`)
        assert.ok(!answer.wsParams, `${who} ${door}`)
      }
    }
    assert.equal((await seat('editor')).relayRole, 'write')
    assert.equal((await meteor.call('collaborators.init', as('learner'), { shareId: 'sharelesson', routeKey: 'sharelesson' })).relayRole, 'read')
  } finally { Object.assign(Meteor.settings, had) }
})

test('a comment on such a note waits too', async () => {
  const ids = async (userId, more = {}) => (await read('comments', userId, { slateId: 'quiz', ...more })).map((row) => row._id).sort()
  assert.deepEqual(await ids('other'), ['c2'])
  assert.deepEqual(await ids('editor'), ['c1', 'c2'])
})

// What a page can ask of a slate that this test does not ask: it changes or deletes something, or needs an id made before. A new
// one belongs above (more), or here once it is known to give a learner no words of a note.
// (pictures.search: the slate it names only says whether there are any; it answers with pictures of a collection)
const NOT_ASKED = `
  agentTasks.create agentTasks.update audit.recordDownload classroom.post comments.remove comments.resolve comments.start designs.resize designs.start ideas.clear ideas.start
  infographics.facts.update infographics.fonts invites.email learn.answer learn.setKey learn.submit library.submit links.share photoLinks.place photoLinks.remove
  pictures.search presentations.notes.set presentations.soundPart projects.moveSlate rooms.ask rooms.removeAsk security.draw slates.addMedia slates.addPicture slates.attest slates.delete
  slates.takeNotes suggestions.decide timer.set
  trail.setParent trash.purge versions.putBack versions.restore votes.cast votes.clear votes.start walkthroughs.addAudio walkthroughs.audio walkthroughs.delete
  walkthroughs.finish walkthroughs.get walkthroughs.start`.trim().split(/\s+/)
// What this test asks and an editor's page gets no word from either, so a learner's silence proves nothing: it is refused without
// more input or on this server, writes and answers without the slate's text, tells of people or money, or has its own test below
// (attestations.list, exports.presentation, walkthroughs.list). Every other one gives an editor the words, so a leak would be
// seen. A new action belongs here only once it is known why it has none.
const SAY_NOTHING = `
  agentTasks.list agents.control attestations.list brand.apply comments.add courses.fromSlate designs.check designs.export
  exports.presentation huddle.link ideas.add ideas.cluster ideas.get ideas.reveal infographics.create infographics.hero infographics.plan
  infographics.relayout infographics.update invites.pendingEmail invites.protect learn.attempts learn.getKey learn.startAttempt library.mine
  library.saveDraft links.get pendingCards.list photoLinks.get photoLinks.start photoLinks.stop presentations.getSound presentations.setLift
  presentations.setSound rooms.asks rooms.open security.set slates.addPhoto slates.copy slates.importDiagram slates.importMermaid
  slates.notesTo slates.updateSettings solids.picture team.fromSlate team.togetherCard trail.get trash.restore
  versions.list votes.summarize walkthroughs.list`.trim().split(/\s+/)
// an answer as text: a file as its text, and a PowerPoint or another zip as the text of what is in it
const inside = (answer) => JSON.stringify(answer, function show(key, value) {
  const bytes = Buffer.isBuffer(this?.[key]) ? this[key] : typeof value === 'string' && value.startsWith('UEsDB') ? Buffer.from(value, 'base64') : null
  if (!bytes) return value
  return bytes.subarray(0, 2).toString() === 'PK' ? [...readZip(bytes).values()].map((entry) => entry().toString('utf8')).join(' ') : bytes.toString('utf8')
})
// the files an answer gave the address of, as text; then they are gone
const files = async () => { const rows = await db.exportFiles.find({}).toArray(); await db.exportFiles.deleteMany({}); return rows.map((row) => inside({ bytes: Buffer.from(row.bytes) })).join(' ') }
test('nor does anything a learner\'s page can ask for answer with a word of it', async () => {
  const more = { 'presentations.setLift': [{ want: 'on' }], 'solids.export': [{ format: 'step', mmPerUnit: 0.1 }, { format: 'glb' }], 'slates.get': [{}, { include: 'full' }, { drawn: true }, { q: 'quokka', match: 'contains' }, { ids: 'answer' }], 'comments.list': [{}, { noteId: 'answer' }], 'slates.exportMermaid': [{}, { canonical: true }, { styles: true }],
    'exports.slate': ['svg', 'mermaid', 'drawio', 'excalidraw'].map((format) => ({ format })), 'comments.add': [{ noteId: 'answer', text: 'hi' }], 'slates.addPhoto': [{ photo: 'data:image/png;base64,iVBORw0KGgo=' }], 'slates.checkMove': [{ card: 'chip', lane: 'yes' }], 'components.get': [{ id: 'main' }], 'infographics.export': [{ format: 'svg' }, { format: 'pptx' }] }
  // what only a slate with a history gives away: an agent's suggestion for the note, a vote that chose it, its security properties
  const said = 'Quokka sales tripled after the merger', editor = { kind: 'person', userId: 'editor', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }
  await db.agentSuggestions.insertOne({ _id: 's1', slateId: 'quiz', agentId: 'ag', label: 'Helper', initial: 'H', colorIndex: 1, mode: 'suggest', message: null, summary: 'One change', createdAt: new Date(),
    items: ['answer', 'two'].map((nodeId) => ({ id: `i-${nodeId}`, kind: 'update', nodeId, state: 'pending', changes: { text: nodeId === 'answer' ? `${said}!` : 'Second!' }, previous: { text: nodeId === 'answer' ? said : 'Second' } })) })
  for (const [name, input] of [['start', {}], ['cast', { noteId: 'answer' }], ['reveal', {}]]) await registry.run(editor, `votes.${name}`, { shareId: 'sharequiz', ...input }, { inPage: true })
  const fact = (id, text) => ({ id, text, display: '3x', source: { kind: 'none' }, status: 'unsourced' })
  await db.slates.updateOne({ _id: 'quiz' }, { $set: { 'options.infographic': { v: 2, provenance: { contentHash: 'h', look: { styleId: 'plain', layout: 'grid', frame: 'portrait' }, content: { title: 'Our year', keyMessage: 'So quokka sales tripled after all', sections: [], facts: [fact('f1', 'Quokka sales'), fact('f2', 'People')] } } } } })
  await db.slates.updateOne({ _id: 'quiz' }, { $set: { security: { v: 1, notes: { answer: { element: 'boundary' }, two: { element: 'process' } }, lines: {} } } })
  // side by side, as people place them: on top of one another they are one part in 3D, named after the first
  const lay = (await db.slates.findOne({ _id: 'quiz' })).nodes
  await db.slates.updateOne({ _id: 'quiz' }, { $set: { nodes: lay.map((one, i) => ({ ...one, options: { ...one.options, xPos: i * 300 } })) } })
  const kept = await db.slates.findOne({ _id: 'quiz' }), words = await db.comments.find({}).toArray()
  const gave = [], read = new Set(), left = [], asked = new Set()
  for (const action of registry.list()) {
    const { id } = action
    if (!action.input?.properties?.shareId || !action.principals.includes('person')) continue
    if (action.destructive || (!more[id] && (action.input.required || []).some((name) => name !== 'shareId'))) { left.push(id); continue }
    for (const userId of ['learner', 'other', 'editor']) for (const input of more[id] || [{}]) {
      let answer
      try { answer = (await registry.run(caller(userId), id, { shareId: 'sharequiz', ...input }, { inPage: true })).body } catch (error) { answer = `${error.message} ${JSON.stringify(error.details ?? '')}` }
      const whole = inside(answer) + await files(), said = WORD.test(whole)
      // (that it is there to be found: an editor's page and its boards say it, in 'a learner starts with every chip in the tray')
      if (userId !== 'editor' && /Reason beside it/.test(whole)) gave.push(`${id} ${JSON.stringify(input)} ${userId}: the reason`)
      asked.add(id)
      if (said) { if (userId === 'editor') read.add(id); else gave.push(`${id} ${JSON.stringify(input)} ${userId}`) }
    }
    if (action.kind === 'write') {
      await db.slates.replaceOne({ _id: 'quiz' }, kept); await db.slates.deleteMany({ _id: { $nin: ['quiz', 'lesson'] } })
      await db.comments.deleteMany({}); await db.comments.insertMany(words)
    }
  }
  assert.deepEqual(left.sort(), NOT_ASKED)
  await registry.run(editor, 'votes.clear', { shareId: 'sharequiz' }, { inPage: true }); await db.agentSuggestions.deleteMany({}); await db.slates.updateOne({ _id: 'quiz' }, { $set: { nodes: lay }, $unset: { security: '', 'options.infographic': '' } })
  // these make a file drawn as its board shows it, for an editor too: with the words once a chip lies on every question
  const drawn = ['infographics.export', 'infographics.sendToCanva', 'slates.editablePowerPoint', 'slates.saveToCanva', 'solids.check', 'solids.export']
  for (const id of drawn) assert.equal(read.has(id), LIE === 'yes', id)
  assert.deepEqual([...asked].filter((id) => !read.has(id) && !drawn.includes(id)).sort(), SAY_NOTHING)
  assert.deepEqual(gave, [])
})

test('nor a presentation of it: its plan, its published version, a talk given live', async () => {
  const own = as('owner'), page = (name, args) => meteor.call(`presentations.${name}`, own, args), slate = { shareId: 'sharequiz', name: 'Check' }
  // planned, written and presented by its author while the notes were in sight
  await createPresentationFor({ userId: 'owner', shareId: 'sharequiz' })
  const viewpoints = [['intro'], ['answer'], ['two']].map((nodeIds, i) => ({ nodeIds, narrative: ['Your turn', 'Quokka sales tripled after the merger', 'Then the quokka came'][i], duration: 3000 }))
  await db.slatePresentations.updateMany({}, { $set: { automatic: false, name: 'Check', viewpoints, style: null, direction: null } })
  const kept = await db.slatePresentations.findOne({}); assert.ok(says(kept))
  const opened = await page('load', { slate })
  const publish = (leftOut) => page('publish', { marks: true, slateShareId: 'sharequiz', version: opened.version ?? 1, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="two"><text>Second</text></g></svg>', rawSVG: '', presentationData: opened.presentationData, viewpoints: opened.viewpoints, orientData: { width: 100, height: 100 }, ...(leftOut && { leftOut }) })
  await publish().catch((error) => { assert.equal(error.error, 'lines-left-out'); return publish(error.details.lines.map(({ line }) => ({ line, text: '' }))) })
  await meteor.call('creativeSlates.startPresentation', own, 'sharequiz', { name: 'Check', viewpoints })
  assert.ok(says((await db.slates.findOne({ _id: 'quiz' })).livePresentation))
  try {
    const gave = [], seen = new Set()
    for (const who of ['learner', 'other', 'gus', null]) {
      const more = who === 'learner' || who === 'other' ? {} : { projectKey: 'viewkey-0001' }
      const ways = {
        'its published version': () => meteor.call('presentations.forPlayer', as(who), { slateShareId: 'sharequiz', asPublished: true, forPlayback: true }),
        'their own versions': () => meteor.call('presentations.forPlayer', as(who), { slateShareId: 'sharequiz' }),
        'the kept plan': () => meteor.call('presentations.load', as(who), { slate }),
        'a new plan': () => meteor.call('presentations.analyze', as(who), { slate, presentationData: kept.presentationData }),
        'the slate a step opens': () => meteor.call('presentations.stepSlate', as(who), { shareId: 'sharequiz' }),
        'the live talk': () => read('slates.presentationState', who, 'sharequiz', more),
        'its boards': () => read('creativeSlates.state', who, 'sharequiz', more),
        'the slate opened meanwhile': () => open(who, more),
        ...(more.projectKey ? {} : {
          'its file': async () => ({ answer: (await registry.run(caller(who), 'exports.presentation', { shareId: 'sharequiz', format: 'pptx' }, { inPage: true })).body, text: await files() }),
          'its file, by an agent': async () => ({ answer: (await registry.run(await agentOf(who), 'exports.presentation', { shareId: 'sharequiz', format: 'pptx' }, {})).body, text: await files() }),
          'an agent\'s read of it': async () => (await registry.run(await agentOf(who), 'presentations.get', { shareId: 'sharequiz' }, {})).body,
          'the live talk, to an agent': async () => (await registry.run(await agentOf(who), 'presentations.live.get', { shareId: 'sharequiz' }, {})).body,
        }),
      }
      for (const [way, ask] of Object.entries(ways)) {
        const answer = await ask().catch((error) => ({ refused: error.message }))
        if (says(answer)) gave.push(`${way}: ${who}`)
        if (answer && !answer.refused && JSON.stringify(answer).includes('Your turn')) seen.add(way)
      }
    }
    assert.deepEqual(gave, [])
    // the rest of it does reach them, so the test looks at the right answers; and whoever may edit follows it whole
    for (const way of ['its published version', 'the slate a step opens', 'the live talk', 'the slate opened meanwhile', 'its file', 'its file, by an agent', 'an agent\'s read of it']) assert.ok(seen.has(way), way)
    assert.ok(says(await read('slates.presentationState', 'editor', 'sharequiz')))
  } finally {
    await db.slatePresentations.deleteMany({}); await db.slates.updateOne({ _id: 'quiz' }, { $unset: { livePresentation: '' } })
  }
})

test('nor the slate a talk stands on in 3D, or what is planned for one from the layout a page sends or for an agent', async () => {
  const quiz = await db.slates.findOne({ _id: 'quiz' }), was = process.env.SLATEBOX_3D
  // the layout as a page sends it that was opened before the board hid them
  await db.slates.updateOne({ _id: 'quiz' }, { $unset: { creative: '' } })
  await createPresentationFor({ userId: 'owner', shareId: 'sharequiz' })
  await db.slates.updateOne({ _id: 'quiz' }, { $set: { creative: quiz.creative } })
  const { presentationData } = await db.slatePresentations.findOne({})
  assert.ok(says(presentationData))
  await db.slatePresentations.deleteMany({})
  process.env.SLATEBOX_3D = '1'
  try {
    // published before the board kept them back: the row's copy of the slate is whole
    await db.slatePresentations.insertOne({ _id: 'pub', slateShareId: 'sharequiz', userId: 'owner', version: 1, isPublished: true, name: 'Check', automatic: false, viewpoints: [{ nodeIds: ['intro'], narrative: 'Your turn', duration: 3000 }],
      slateJSON: JSON.stringify({ options: { name: 'Check' }, nodes: quiz.nodes }) })
    for (const who of ['learner', 'other', 'gus', null]) {
      const { presentation } = await meteor.call('presentations.forPlayer', as(who), { slateShareId: 'sharequiz', asPublished: true, forPlayback: true })
      assert.match(presentation.slateJSON, /Your turn/)
      assert.ok(!says(presentation.slateJSON), `${who} is sent them under the talk`)
    }
    await db.slatePresentations.deleteMany({})
    const planned = await meteor.call('presentations.analyze', as('owner'), { slate: { shareId: 'sharequiz', name: 'Check' }, presentationData })
    assert.ok(planned.viewpoints.length > 0)
    const kept = await db.slatePresentations.find({}).toArray()
    assert.equal(says([planned, kept]), EDITOR_SAYS, 'the plan says them')
    // one an agent, the API or the course builder asks for is planned from the slate as it is stored
    await db.slatePresentations.deleteMany({})
    const { row } = await createPresentationFor({ userId: 'owner', shareId: 'sharequiz' })
    assert.ok(row.viewpoints.length > 0); assert.match(JSON.stringify(row.presentationData), /Your turn/)
    assert.equal(says([row, await db.slatePresentations.find({}).toArray()]), EDITOR_SAYS, 'one made for an agent says them')
  } finally {
    if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was
    await db.slatePresentations.deleteMany({})
  }
})

test('nor a talk of it published before its board kept them back, flat or over its copy of the slate, with 3D or without', async () => {
  const quiz = await db.slates.findOne({ _id: 'quiz' }), was = process.env.SLATEBOX_3D, ask = (who, shareId) => meteor.call('presentations.forPlayer', as(who), { slateShareId: shareId, asPublished: true, forPlayback: true })
  const drawn = (id, text) => `<g data-node-id="${id}"><text>${text}</text></g>`
  const drawnLine = (to, words) => `<path d="M0 0L9 9" data-connection-id="${to}" data-source-node-id="intro" data-target-node-id="${to}"/><rect width="9" height="9"/><text><tspan>${words}</tspan></text>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40">${drawnLine('answer', 'zanzibar line')}${drawnLine('two', 'plain line')}${drawn('intro', 'Your turn')}${drawn('two', 'Second')}${drawn('answer', 'Quokka sales tripled after the merger')}${drawn('cap', 'So sales tripled after the merger')}</svg>`
  const viewpoints = [['intro', 'Your turn'], ['answer', 'Quokka sales tripled after the merger'], ['two', 'Then the quokka came: Quokka sales tripled after the merger']].map(([id, narrative]) => ({ nodeIds: [id], narrative, duration: 3000 }))
  const direction = { title: 'Check', steps: viewpoints.map(({ nodeIds, narrative }) => ({ layout: 'group', nodeIds, caption: narrative })) }
  const put = (shareId, over) => db.slatePresentations.insertOne({ _id: `old-${shareId}`, slateShareId: shareId, userId: 'owner', version: 1, isPublished: true, name: 'Check', automatic: false, viewpoints, svg, ...over })
  try {
    for (const on of ['1', '0']) for (const [name, over] of Object.entries({ flat: {}, styled: { direction, style: { id: 'editorial' }, slateJSON: JSON.stringify({ options: { name: 'Check' }, nodes: quiz.nodes }) } })) {
      process.env.SLATEBOX_3D = on
      await put('sharequiz', over); await put('sharelesson', over)
      for (const who of ['learner', 'other', 'gus', null]) {
        const { presentation } = await ask(who, 'sharequiz'), said = JSON.stringify(presentation)
        assert.match(said, /Your turn/); assert.match(presentation.svg, /plain line.*Second/)
        assert.ok(!says(presentation), `${name}, 3D ${on}: ${who}`)
      }
      // what is stored stays, and a talk of a slate that is no check goes by the same rule, whole for whoever may edit it
      assert.ok(says(await db.slatePresentations.findOne({ _id: 'old-sharequiz' })))
      assert.equal(says((await ask('learner', 'sharelesson')).presentation), LIE === 'yes', 'answered on the slate itself, a board that is no check hides nothing'); const { presentation: other } = await ask('owner', 'sharelesson'); assert.deepEqual([other.svg, other.viewpoints.map(({ narrative }) => narrative)], [svg, viewpoints.map(({ narrative }) => narrative)])
      await db.slatePresentations.deleteMany({})
    }
  } finally {
    if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was
    await db.slatePresentations.deleteMany({})
  }
})

// The ones left out above, asked with the ids of real things that hang on the hidden note, with every permission a page has.
const WITH_IDS = {
  'agentTasks.create': { text: 'Read note answer', assignee: 'slatebox', nodeId: 'answer' }, 'agentTasks.update': { taskId: 'task1', action: 'note', text: 'hi' }, 'audit.recordDownload': { format: 'svg' },
  'classroom.post': { courseId: '1', kind: 'slate' }, 'comments.remove': { commentId: 'c1' }, 'comments.resolve': { noteId: 'answer' }, 'comments.start': { x: 0, y: 0, text: 'hi' }, 'ideas.clear': {}, 'ideas.start': {},
  'infographics.facts.update': { factId: 'f1', display: '4x', expectedRevision: 1 }, 'infographics.fonts': { fonts: [{ family: 'Inter', weight: 400, style: 'normal', characters: 'abc' }] }, 'invites.email': { email: 'new@x.example', role: 'read' },
  'learn.answer': { attemptId: 'mine', rev: 1, placements: [{ cardId: 'chip', laneId: 'yes', index: 0 }] }, 'learn.setKey': { keys: {} }, 'learn.submit': { attemptId: 'mine' }, 'links.share': {}, 'library.submit': { kind: 'slate' },
  'pictures.search': { q: 'lighthouse' }, 'presentations.notes.set': { notes: [{ step: 0, text: 'hi' }] }, 'presentations.soundPart': { id: 'rain', index: 0 }, 'projects.moveSlate': { projectId: null }, 'rooms.ask': { kind: 'pulse' }, 'rooms.removeAsk': { askId: 'ask1' }, 'security.draw': { what: 'threat-model' },
  'designs.resize': { sizes: ['story'] }, 'designs.start': { kind: 'flyer' }, 'photoLinks.place': { photoIds: ['photo-1'] }, 'photoLinks.remove': { photoIds: ['photo-1'] },
  'slates.addMedia': { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, 'slates.addPicture': { pictureId: 'picture-1' }, 'slates.attest': { note: 'Checked against the plan' }, 'slates.delete': {},
  'slates.takeNotes': { noteIds: ['intro', 'two', 'answer', 'cap'], to: 'sharetheirs' },
  'suggestions.decide': { decision: 'discard', actionId: 's1' }, 'timer.set': { action: 'start', seconds: 60 }, 'trail.setParent': { parent: null }, 'trash.purge': {}, 'versions.restore': { versionId: 'v1' }, 'versions.putBack': { versionId: 'v1', restoreId: 'pressed-restore-0001' }, 'votes.cast': { noteId: 'answer' },
  'votes.clear': {}, 'votes.start': {}, 'walkthroughs.addAudio': { id: 'w1', index: 0, data: 'c291bmQ=' }, 'walkthroughs.audio': { id: 'w1', index: 0 }, 'walkthroughs.delete': { id: 'w1' },
  'walkthroughs.finish': { id: 'w1', durationMs: 1, marks: [{ step: 0, at: 0 }] }, 'walkthroughs.get': { id: 'w1' }, 'walkthroughs.start': { deck: { viewpoints: [{ nodeIds: ['answer'], narrative: 'x' }] }, type: 'audio/webm' },
}
test('nor what a page asks as it opens or follows a version put back: who takes the check is told no name of a note', async () => {
  const marker = { id: 'quiz', t: 5000, c: 0, k: 'restored_5000', all: 5000 }
  await db.slateOperationRuns.insertOne({ _id: 'r1', slateId: 'quiz', shareId: 'sharequiz', userId: 'owner', revision: 2, createdAt: new Date(), restored: { all: 5000, notes: ['answer'], removed: ['quokka'], settings: [] } })
  await db.slates.updateOne({ _id: 'quiz' }, { $set: { 'options.collabBaseline': marker } })
  try {
    // (an editor takes it by the course's way in only: a quiz that is no step of one stays theirs to edit)
    for (const [who, more] of [['learner', {}], ['learner', { learn: 'drive' }], ['other', {}], ...(ALONE ? [] : [['editor', { learn: 'drive' }]])]) {
      const [since, stands] = [await open(who, { ...more, putBackSince: 0 }), await open(who, { ...more, standsOn: 0 })]
      assert.equal(since, null, who)
      assert.ok(!says(stands) && !stands.restored, who)
    }
    // (the same for whoever makes the check, so there was something to keep back)
    assert.deepEqual((await open('editor', { standsOn: 0 })).restored?.notes, ['answer'])
    assert.ok((await open('editor', { putBackSince: 0 })).putBack)
  } finally { await db.slateOperationRuns.deleteMany({}); await db.slates.updateOne({ _id: 'quiz' }, { $unset: { 'options.collabBaseline': '' } }) }
})
test('nor do those that need an id: a learner is refused, or answered without a word of it', async () => {
  assert.deepEqual(Object.keys(WITH_IDS).sort(), NOT_ASKED)
  const said = 'Quokka sales tripled after the merger', names = ['slates', 'comments', 'agentSuggestions', 'learnAttempts', 'slateWalkthroughs', 'slateWalkthroughAudio', 'agentTasks', 'slateVotes', 'slateAttestations', 'slateIdeas']
  await db.agentSuggestions.insertOne({ _id: 's1', slateId: 'quiz', agentId: 'ag', label: 'Helper', initial: 'H', colorIndex: 1, mode: 'suggest', message: null, summary: 'One change', createdAt: new Date(), items: [{ id: 'i1', kind: 'update', nodeId: 'answer', state: 'pending', changes: { text: `${said}!` }, previous: { text: said } }] })
  await db.slateWalkthroughs.insertOne({ _id: 'w1', slateId: 'quiz', shareId: 'sharequiz', userId: 'owner', name: 'Ada', title: said, status: 'ready', type: 'audio/webm', parts: 1, bytes: 5, createdAt: new Date(), expiresAt: null, durationMs: 9, deck: { name: said, viewpoints: [{ nodeIds: ['answer'], narrative: said }] }, marks: [], chapters: [], summary: said })
  await db.slateWalkthroughAudio.insertOne({ _id: 'w1:0', walkthroughId: 'w1', index: 0, data: Buffer.from(said) })
  const page = (userId) => ({ ...caller(userId), scopes: API_TOKEN_SCOPES }), answered = [], gave = [], came = {}
  // a slate of whoever asks, for what they may take along
  await db.slates.insertOne({ ...stored('theirs', { projectId: null }), nodes: [note('own', 'Mine')], options: { id: 'theirs', name: 'Theirs', isPrivate: true }, creative: null })
  await registry.run(page('editor'), 'votes.start', { shareId: 'sharequiz' }, { inPage: true })
  await registry.run(page('editor'), 'learn.setKey', { shareId: 'sharequiz', keys: { k1: { pairs: { chip: 'yes', chip2: 'no' } } } }, { inPage: true })
  const kept = await Promise.all(names.map(async (name) => [name, await db[name].find({}).toArray()]))
  for (const id of NOT_ASKED) for (const userId of ['learner', 'other']) {
    await db.learnAttempts.insertOne({ _id: 'mine', slateId: 'quiz', boardId: 'main', learner: `user:${userId}`, n: 1, rev: 1, state: 'open', placements: id === 'learn.submit' ? all : [] })
    await db.slates.updateOne({ _id: 'theirs' }, { $set: { userId } })
    // (notes are taken from what they may copy: a public slate)
    if (id === 'slates.takeNotes') await db.slates.updateOne({ _id: 'quiz' }, { $set: { 'options.isPublic': true, 'options.isPrivate': false } })
    let answer
    try { answer = (await registry.run(page(userId), id, { shareId: 'sharequiz', ...WITH_IDS[id] }, { inPage: true, ...(['comments.start', 'links.share'].includes(id) && { idempotencyKey: `${id}-${userId}` }) })).body; answered.push(`${id} ${userId}`) } catch (error) {
      if (![403, 404, 422, 501].includes(error.status)) answered.push(`${id} ${userId}: ${error.status} ${error.message}`)
      answer = `${error.message} ${JSON.stringify(error.details ?? '')}`
    }
    const theirs = await db.slates.findOne({ _id: 'theirs' })
    if (WORD.test(inside(answer)) || WORD.test(JSON.stringify(theirs)) || answer.attestation?.downloads) gave.push(`${id} ${userId}`)
    if (id === 'slates.takeNotes') came[userId] = theirs.nodes.map(({ options }) => options.text)
    for (const [name, rows] of kept) { await db[name].deleteMany({}); if (rows.length) await db[name].insertMany(rows) }
  }
  for (const name of [...names.slice(2), 'learnKeys', 'learnProgress']) await db[name].deleteMany({})
  await db.slates.updateOne({ _id: 'quiz' }, { $unset: { voting: '' } }); await db.slates.deleteOne({ _id: 'theirs' })
  assert.deepEqual(gave, [])
  assert.deepEqual(came, { learner: ['Mine', 'Your turn', 'Second'], other: ['Mine', 'Your turn', 'Second'] }, 'what is in sight comes along, and nothing else')
  // everything else is refused for want of the right (or is not set up on this server), so these are all that could say one
  const both = (id) => [`${id} learner`, `${id} other`]
  assert.deepEqual(answered, [...both('audit.recordDownload'), 'comments.resolve other', 'comments.start other', ...['infographics.fonts', 'learn.answer', 'learn.submit', 'slates.attest', 'slates.takeNotes'].flatMap(both)])
})

test('nor does an agent, a list card, a search, a public slate\'s picture and first paint, or a sign-off', async () => {
  const agent = await agentOf('learner'), page = caller
  for (const [id, input] of [['slates.get', { include: 'full' }], ['slates.get', { drawn: true, limit: 1 }], ['slates.exportMermaid', {}], ['comments.list', {}]]) {
    const { body } = await registry.run(agent, id, { shareId: 'sharequiz', ...input }, {})
    assert.ok(!says(body), id)
    assert.ok(id === 'comments.list' || JSON.stringify(body).includes('Your turn'), id)
  }
  const cards = async (userId) => (await meteor.call('slates.open', as(userId), { type: 'project', projectId: 'folder', linkKey: 'viewkey-0001', skip: 0, limit: 20 })).slates.filter((row) => row.shareId === 'sharequiz')
  const [[card], [own]] = [await cards('learner'), await cards('owner')]
  assert.ok(card.nodes.length === 4 && !says(card))
  assert.ok(says(own))
  // a search, asked the way the list asks it: what the slate says is judged as this learner may read it
  const { searchForReader } = await import('../web/app/server/common/search-for-reader.mjs'), slate = await db.slates.findOne({ _id: 'quiz' })
  const finds = async (asked) => JSON.stringify(await searchForReader({ query: [{ projectId: 'folder' }, { $text: { $search: asked } }], asked, userId: 'learner', find: async (_parts, projection) => (projection._id === 1 ? [] : [slate]), mayEdit: async () => false, start: checkCopies.start })).includes('"$in":["quiz"]')
  assert.deepEqual([await finds('quokka'), await finds('second')], [false, true])
  const { slateShareImage } = await import('../web/app/server/common/share-image.mjs'), { canvasShellBoard } = await import('../web/app/server/first-load/canvas-shell-board.mjs')
  const open = await checkCopies.start({ ...slate, options: { ...slate.options, isPrivate: false, isPublic: true, staticImage: 'https://files.x.example/quiz_1.png' } })
  assert.equal(slateShareImage(open, 'https://files.x.example'), null)
  assert.ok(!says(canvasShellBoard(open) ?? {}))
  // and a page slate's first view on a phone, the page it opens on: the board stored beside it, a caption that quotes the answer
  const paged = canvasShellBoard({ ...open, creative: undefined, boards: { b1: open.creative }, options: { ...open.options, openOn: 'intro' } })
  assert.ok(paged?.phone?.notes.length && !says(paged), 'the phone page is drawn, without the answer or what quotes it')
  // a sign-off's files are the slate whole: its record is told, its files are not given, from a page or to an agent
  const { attestationId } = (await registry.run(page('editor'), 'slates.attest', { shareId: 'sharequiz', note: 'Checked against the plan' }, { inPage: true })).body.attestation
  for (const [caller, inPage] of [[page('learner'), true], [page('other'), true], [agent, false]]) {
    const { body } = await registry.run(caller, 'attestations.get', { attestationId }, { inPage })
    assert.ok(body.contentHash && !body.downloads, caller.kind)
    await assert.rejects(attestations.content(caller, attestationId, { inPage }), (error) => error.code === 'notes_hidden')
  }
  assert.ok(says(await attestations.content(page('editor'), attestationId, { inPage: true })))
  await db.slateAttestations.deleteMany({})
})

test('nor a recorded walkthrough of it, which may show or say them: none is listed, read or played before the learner has answered', async () => {
  const said = 'Quokka sales tripled after the merger', slateOf = { quiz: 'sharequiz', lesson: 'sharelesson' }
  await db.slateWalkthroughs.insertMany(Object.entries(slateOf).map(([slateId, shareId]) => ({ _id: `w${slateId}`, slateId, shareId, userId: 'owner', name: 'Ada', title: 'Our check', status: 'ready', type: 'audio/webm', parts: 1, bytes: 5, createdAt: new Date(), expiresAt: null, durationMs: 9000,
    deck: { name: 'Our check', viewpoints: [{ nodeIds: ['answer'], narrative: said, duration: 3000 }] }, marks: [{ step: 0, at: 0 }], chapters: [{ step: 0, title: said, start: 0, end: 9, transcript: said }], summary: said, transcript: { state: 'done' } })))
  await db.slateWalkthroughAudio.insertMany(Object.keys(slateOf).map((slateId) => ({ _id: `w${slateId}:0`, walkthroughId: `w${slateId}`, index: 0, data: Buffer.from('sound') })))
  const agent = await agentOf('learner'), page = caller
  const ask = async (who, id, input, slateId = 'quiz') => (await registry.run(who, `walkthroughs.${id}`, { shareId: slateOf[slateId], ...input }, { inPage: who.kind !== 'agent' })).body
  const has = async (who, slateId = 'quiz') => {
    const { walkthroughs } = await ask(who, 'list', {}, slateId), id = `w${slateId}`
    if (walkthroughs.length) {
      assert.ok(says(await ask(who, 'get', { id }, slateId)), 'its words')
      if (who.kind !== 'agent') assert.equal(Buffer.from((await ask(who, 'audio', { id, index: 0 }, slateId)).data, 'base64').toString(), 'sound')
      return true
    }
    // the same answer for a walkthrough that is not there: nothing tells that there is one
    for (const [way, input] of [['get', { id }], ['get', { id: 'nosuch' }], ...(who.kind === 'agent' ? [] : [['audio', { id, index: 0 }]])]) await assert.rejects(ask(who, way, input, slateId), (error) => error.status === 403 && error.code === 'answer_first' && !says(error.message), `${way} ${who.kind}`)
    return false
  }
  try {
    for (const who of [page('learner'), page('other'), agent]) assert.equal(await has(who), false, `${who.kind} ${who.userId}`)
    for (const who of [page('editor'), page('owner')]) assert.equal(await has(who), true, who.userId)
    // any other slate's are as they were
    for (const who of [page('learner'), agent]) assert.equal(await has(who, 'lesson'), true, who.kind)
    // whoever may edit is told that learners answer first; nobody else is, nor on another slate
    assert.deepEqual([(await ask(page('editor'), 'list', {})).learnersAnswerFirst, (await ask(page('learner'), 'list', {})).learnersAnswerFirst, (await ask(page('editor'), 'list', {}, 'lesson')).learnersAnswerFirst], [true, undefined, undefined])
    await attempt('user:learner', all.slice(0, 1), { _id: 'open one', state: 'open' })
    assert.equal(await has(page('learner')), false)
    await attempt('user:learner', all)
    for (const [who, now] of [[page('learner'), true], [agent, true], [page('other'), false]]) assert.equal(await has(who), now, `${who.kind} ${who.userId}`)
  } finally { await db.learnAttempts.deleteMany({}); await db.slateWalkthroughs.deleteMany({}); await db.slateWalkthroughAudio.deleteMany({}) }
})

test('a learner starts with every chip in the tray, and a half finished answer comes back as they left it', async () => {
  const lies = (docs) => docs.flatMap((doc) => (doc.model?.workshop?.cards ?? []).map((one) => one.laneId))
  const { checkStageView, startingBoard } = await import('../web/app/imports/api/common/learn/check-taking.mjs')
  assert.deepEqual(lies(await read('creativeSlates.state', 'learner', 'sharequiz')), ['tray', 'tray'])
  // the reason beside a question is said once it is graded, never by the board
  for (const way of [read('creativeSlates.state', 'learner', 'sharequiz'), open('learner'), meteor.call('presentations.stepSlate', as('learner'), { shareId: 'sharequiz' })]) assert.doesNotMatch(JSON.stringify(await way), /Reason beside it/)
  for (const way of [read('creativeSlates.state', 'editor', 'sharequiz'), open('editor')]) assert.match(JSON.stringify(await way), /Reason beside it/)
  assert.deepEqual((await open('learner')).slateBase.creative.model.workshop.cards.map((one) => one.laneId), ['tray', 'tray'])
  // its author's own slate shows their chips where they left them
  assert.deepEqual(lies(await read('creativeSlates.state', 'editor', 'sharequiz')), [LIE, LIE])
  const learner = { kind: 'person', userId: 'learner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }
  const fresh = (await registry.run(learner, 'learn.startAttempt', { shareId: 'sharequiz' }, { inPage: true })).body
  assert.deepEqual(fresh.placements, [])
  const half = [{ cardId: 'chip2', laneId: 'no', index: 0 }]
  await db.learnAttempts.updateOne({ learner: 'user:learner', state: 'open' }, { $set: { placements: half } })
  const again = (await registry.run(learner, 'learn.startAttempt', { shareId: 'sharequiz' }, { inPage: true })).body
  assert.deepEqual(again.placements.map(({ cardId, laneId }) => ({ cardId, laneId })), [{ cardId: 'chip2', laneId: 'no' }])
  const view = checkStageView(startingBoard(board()), { placements: again.placements, qid: 'q' })
  assert.deepEqual(Object.fromEntries(view.cards.map((one) => [one.id, one.laneId])), { chip: 'tray', chip2: 'no' })
  assert.ok(!says(await open('learner')))
  await db.learnAttempts.deleteMany({})
})

// A design's check names a part by its words ("The edge of the page cuts ..."), so a page that holds the hidden note would
// tell it. An editor is told (so silence proves something); a learner and someone else are not, in the page or by the API.
test('nor does a design\'s check or its download name it: an editor is told, a learner is not', async () => {
  const kept = await db.slates.findOne({ _id: 'quiz' })
  const onPage = kept.nodes.map((node) => ({ ...node, options: { ...node.options, pageId: 'pg' } }))
  // (its edge cuts every note on it: they stand half off its left side)
  const page = { options: { id: 'pg', text: '', pageName: 'Poster', xPos: 100, yPos: 0, width: 300, height: 150, page: { v: 1, unit: 'px', w: 300, h: 150 } }, relationships: { associations: [] } }
  await db.slates.updateOne({ _id: 'quiz' }, { $set: { nodes: [page, ...onPage] } })
  const studio = process.env.SLATEBOX_DESIGN
  process.env.SLATEBOX_DESIGN = '1' // the design studio on, as on a server that has it (studio-gate.mjs asks at each call)
  try {
    const run = async (userId, id, inPage) => {
      try { return (await registry.run(caller(userId), id, { shareId: 'sharequiz' }, { inPage })).body } catch (error) { return `${error.status} ${error.message} ${JSON.stringify(error.details ?? '')}` }
    }
    for (const inPage of [true, false]) {
      const told = await run('editor', 'designs.check', inPage)
      assert.ok(says(told), `an editor's check names the hidden note (inPage ${inPage}): ${JSON.stringify(told).slice(0, 300)}`)
      for (const userId of ['learner', 'other']) {
        const answer = await run(userId, 'designs.check', inPage)
        assert.ok(!says(answer), `designs.check, ${userId}, inPage ${inPage}: ${JSON.stringify(answer).slice(0, 300)}`)
      }
      // the download is made on the open slate the person sees; its answer names the pages only, for anyone
      for (const userId of ['editor', 'learner', 'other']) {
        const answer = await run(userId, 'designs.export', inPage)
        assert.ok(!says(answer), `designs.export, ${userId}, inPage ${inPage}`)
        if (userId === 'editor') assert.deepEqual(answer.pages, [{ id: 'pg', name: 'Poster' }])
      }
    }
  } finally {
    if (studio === undefined) delete process.env.SLATEBOX_DESIGN
    else process.env.SLATEBOX_DESIGN = studio
    await db.slates.replaceOne({ _id: 'quiz' }, kept)
  }
})

test('nor is it named in the results of a vote', async () => {
  const editor = { kind: 'person', userId: 'editor', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }
  const vote = (id, input) => registry.run(editor, id, { shareId: 'sharequiz', ...input }, { inPage: true })
  await vote('votes.start', {}); await vote('votes.cast', { noteId: 'answer' }); await vote('votes.reveal', {})
  const row = async (userId) => (await read('votes.forSlate', userId, 'sharequiz')).map(({ round }) => round?.results ?? null)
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
