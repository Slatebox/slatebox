// A quiz in no project, open to anyone by its link, tried by its author: what a visitor, a guest and somebody signed in are
// sent of it by each way to it. The chips lie where every quiz starts, and no word of a note its board keeps back, nor of the
// steps its author took, is in it. Whoever may edit the slate has it as it is stored.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-quiz-clean.test.mjs
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { LEFT_OUT_OF_COPY } from '../web/app/imports/api/common/copy-left-out.mjs'
import { meteor } from './meteor-stubs.mjs'
import { keepTokens } from './token-rows.mjs'
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query, op) => { const rows = await collection.rawCollection().find(query).toArray(); return op === 'count' ? rows.length : rows } })
meteor.db.slateEvents.aggregate = () => ({ toArray: async () => [] })
meteor.db.slateEvents.distinct = async () => []
await meteor.startup()
await import('../web/app/server/publications.js')
await import('../web/app/server/presence/publication.js')
await import('../web/app/server/agents/suggestions-publication.js')
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/methods/collaborators.js')
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/creative-slates.js')
await import('../web/app/server/methods/presentationStepSlate.js')
await import('../web/app/server/methods/presentations.js')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop())
const { registry } = await import('../web/app/server/actions/mount.js')
const { checkCopies } = await import('../web/app/server/learn/check-copy-meteor.js')
const { canvasShellBoard } = await import('../web/app/server/first-load/canvas-shell-board.mjs')
const { slateShareImage } = await import('../web/app/server/common/share-image.mjs')
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { db } = meteor

const WORD = /quokka|zanzibar|giraffe/i
const set = { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }
const quiz = (lie) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: ['chip', 'chip2'].map((id) => ({ id, label: id, laneId: lie })),
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip', 'chip2'] }] },
  behaviour: { version: 1, rev: 1, rules: [
    { id: 'a', kind: 'answer', on: true, severity: 'warn', set, questions: [{ qid: 'q', type: 'match', keyRef: 'k1', explain: 'Because of the giraffe' }] },
    { id: 'r', kind: 'reveal', on: true, severity: 'warn', set, after: 'all-placed', notes: ['answer'] }] } })
// a board that nobody answers for themselves: what it keeps back is everybody's once it is played
const retro = (lie) => { const board = quiz(lie); return { ...board, behaviour: { ...board.behaviour, rules: [{ ...board.behaviour.rules[1], notes: ['other'] }] } } }
// a graded question on a line (an estimate as a range): the author's own marker says where the answer lies
const line = (tried) => ({ version: 1, kind: 'axis', title: 'How many?', axis: { scale: 'linear', min: 0, max: 90000, unit: 'number', tick: 5000, mode: 'estimate', range: true }, lanes: [{ id: 'line', label: 'Your estimate' }, { id: 'side', label: 'Your range' }],
  cards: [{ id: 'chip', label: 'My range', ...(tried ? { laneId: 'line', at: 48151, range: [48151, 48162] } : { laneId: 'side' }) }],
  behaviour: { version: 1, rev: 1, rules: [
    { id: 'a', kind: 'answer', on: true, severity: 'warn', set, questions: [{ qid: 'q', type: 'estimate', keyRef: 'k1', explain: 'Because of the giraffe' }] },
    { id: 'r', kind: 'reveal', on: true, severity: 'warn', set, after: 'answer', notes: ['answer'] }] } })
const MARKER = /48151|48162/
const note = (id, text, lines = []) => ({ options: { id, text, xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: lines } })
const NODES = [note('intro', 'Your turn', [{ id: 'l1', parentId: 'intro', childId: 'answer', label: 'zanzibar line' }]), note('answer', 'Quokka sales tripled'), note('other', 'Plain zebras')]
// what the board remembers of its author: the step before (undo) and the notes that were cards on it once (trades)
const record = (workshop) => ({ revision: 3, model: { kind: 'workshop', version: 1, workshop }, undo: { revision: 3, by: 'owner', workshop: { ...workshop, title: 'Zanzibar before', cards: workshop.cards.map((card) => ({ ...card, laneId: 'no' })) } },
  trades: { answer: { r: 2, as: 'note', note: NODES[1] }, intro: { r: 2, as: 'note', note: NODES[0], lines: [{ parentId: 'intro', childId: 'answer', label: 'zanzibar line' }] }, gone: { r: 1, as: 'card' } } })
const lineRecord = (tried) => ({ revision: 3, model: { kind: 'workshop', version: 1, workshop: line(tried) }, undo: { revision: 3, by: 'owner', workshop: { ...line(tried), title: 'Zanzibar before' } } })
const stored = (id, more) => ({ _id: id, shareId: `share${id}`, userId: 'owner', orgId: 'A', sharingRevision: 1, revision: 1, nodes: NODES, nativeCanvasDrawing: true, options: { id, name: 'Quiz', isPublic: true, staticImage: `https://files.x.example/${id}_1.png` }, isPublic: true, ...more })
beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  const person = (_id, orgId) => ({ _id, orgId, teams: [{ orgId, via: 'invite' }], isAnonymous: false, emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id } })
  await db.users.insertMany([person('owner', 'A'), person('sue', 'B'), { _id: 'gus', isAnonymous: true, profile: {} }])
  await db.slates.insertMany([stored('line', { creative: lineRecord(true) }), stored('quiz', { creative: record(quiz('yes')) }), stored('retro', { creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: retro('yes') } } }),
    stored('beside', { creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: retro('yes') } }, boards: { b2: { ...record(quiz('yes')), origin: { x: 900, y: 0 } } } })])
  await keepTokens(db, program('owner'), program('sue'), { ...program('owner'), tokenId: 't-at-work' })
})
const as = (userId) => ({ userId, connection: { id: `c-${userId}`, clientAddress: '127.0.0.1' } })
const open = (userId, id = 'quiz') => meteor.call('slates.open', as(userId), { shareId: `share${id}` })
const boards = async (userId, id = 'quiz') => { const page = await meteor.subscribe('creativeSlates.state', { userId }, `share${id}`); page.stop(); return page.docs }
const caller = (userId) => ({ kind: userId === 'gus' ? 'guest' : 'person', userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'projects:read'] })
const program = (userId) => ({ kind: 'agent', userId, tokenId: `t-${userId}`, tokenName: 'Helper', scopes: ['slates:read', 'slates:write'] })
const asProgram = async (userId, id, input) => (await registry.run(program(userId), id, { shareId: 'sharequiz', ...input }, {})).body
const run = async (userId, id, input) => (await registry.run(caller(userId), id, { shareId: 'sharequiz', ...input }, { inPage: true })).body
const lie = (value) => { const all = []; const go = (one) => { if (one && typeof one === 'object') { if (Array.isArray(one.cards)) for (const card of one.cards) if (/^chip/.test(card?.id)) all.push(card.laneId); Object.values(one).forEach(go) } }; go(value); return [...new Set(all)] }
const READERS = [null, 'gus', 'sue']

const waysTo = (who, id = 'quiz') => ({
  'the slate as it is opened': () => open(who, id),
  'its boards, as they change': () => boards(who, id),
  'the slate a step of a presentation opens': () => meteor.call('presentations.stepSlate', as(who), { shareId: `share${id}` }),
  ...(who && who !== 'gus' && { 'a program\'s read of it': () => asProgram(who, 'slates.get', { shareId: `share${id}`, include: 'full', drawn: true }), 'its Mermaid text': () => run(who, 'slates.exportMermaid', { shareId: `share${id}` }) }),
})
test('each way a reader comes by the quiz sends it as it starts, without the words it keeps back', async () => {
  const gave = {}
  for (const who of READERS) {
    for (const [way, ask] of Object.entries(waysTo(who))) {
      const answer = await ask(), text = JSON.stringify(answer)
      assert.ok(way === 'its boards, as they change' || text.includes('Your turn'), `${way}: ${who} is sent the slate`)
      const said = [...(WORD.test(text) ? ['words'] : []), ...lie(answer).filter((lane) => lane !== 'tray').map((lane) => `chips in ${lane}`)]
      if (said.length) gave[`${way}: ${who ?? 'nobody signed in'}`] = said
    }
  }
  assert.deepEqual(gave, {})
})

test('the drawing an app shows a reader has the chips in the tray, wherever its author tried them', async () => {
  const { drawing } = await asProgram('sue', 'slates.get', { drawn: true }), at = (id) => drawing.nodes.find((node) => node.options.id === id).options
  const chips = drawing.nodes.map((node) => node.options.id).filter((id) => /^card-chip/.test(id))
  assert.ok(chips.length)
  for (const id of chips) assert.ok(at(id).xPos >= at('column-tray').xPos && at(id).xPos < at('column-tray').xPos + at('column-tray').width, id)
})

test('a graded question on a line: each way sends it with no marker on it, without the words it keeps back', async () => {
  const gave = {}
  for (const who of READERS) for (const [way, ask] of Object.entries(waysTo(who, 'line'))) {
    const text = JSON.stringify(await ask())
    assert.ok(way === 'its boards, as they change' || text.includes('Your turn'), `${way}: ${who} is sent the slate`)
    const said = [...(WORD.test(text) ? ['words'] : []), ...(MARKER.test(text) ? ['the marker'] : [])]
    if (said.length) gave[`${way}: ${who ?? 'nobody signed in'}`] = said
  }
  const slate = await db.slates.findOne({ _id: 'line' }), said = (value) => WORD.test(JSON.stringify(value)) || MARKER.test(JSON.stringify(value))
  const { shareId } = await run('sue', 'slates.copy', { shareId: 'shareline' })
  if (said(await db.slates.findOne({ shareId }))) gave['a reader\'s copy'] = true
  if (said(canvasShellBoard(await checkCopies.start(slate)) ?? {})) gave['the first picture'] = true
  assert.deepEqual(gave, {})
  const given = (await open('gus', 'line')).slateBase.creative.model.workshop
  assert.deepEqual(given.cards, line(false).cards, 'the marker lies where every reader finds it')
  assert.doesNotThrow(() => validateWorkshop(structuredClone(given)), 'and the canvas can draw the board')
  assert.deepEqual((await open('owner', 'line')).slateBase.creative, slate.creative, 'whoever may edit it has it as it is stored')
})

// the same question with nothing kept back, and a timeline a team fills in: no answer rule, so nobody is graded on it
const bare = (tried) => { const board = line(tried); return { ...board, behaviour: { ...board.behaviour, rules: board.behaviour.rules.slice(0, 1) } } }
const timeline = (tried) => { const { behaviour: _rules, ...board } = line(tried); return board }
async function played(id, workshop) {
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: null, name: 'Team' })
  await db.projectAccess.insertOne({ _id: 'p-amy', projectId: 'drive', kind: 'user', role: 'editor', userId: 'amy' })
  await db.users.insertOne({ _id: 'amy', orgId: 'A', teams: [{ orgId: 'A', via: 'invite' }], isAnonymous: false, emails: [{ address: 'amy@x.example', verified: true }], profile: { firstName: 'Amy' } })
  await db.slates.insertOne({ ...stored(id, { creative: { revision: 3, model: { kind: 'workshop', version: 1, workshop: workshop(true) } } }), projectId: 'drive' })
}
/** Each person's page left open while the slate's owner moves the marker to 60000: the marker each has before and after. */
async function watched(id, workshop, people) {
  const pages = await Promise.all(people.map((who) => meteor.subscribe('creativeSlates.state', { userId: who }, `share${id}`)))
  const marker = (page) => [...page.page.values()].map((row) => row.model?.workshop?.cards?.[0]).find(Boolean), before = pages.map(marker)
  const moved = workshop(true); moved.cards[0] = { ...moved.cards[0], at: 60000, range: [60000, 65000] }
  const done = await meteor.call('creativeSlates.save', as('owner'), `share${id}`, 3, { kind: 'workshop', version: 1, workshop: moved })
  assert.equal(done, 4, 'the owner\'s move is saved')
  await meteor.observed() // the open pages are told of the save
  const after = pages.map(marker), revisions = pages.map((page) => [...page.page.values()].map((row) => row.revision).find(Number.isFinite)); pages.forEach((page) => page.stop())
  return Object.fromEntries(people.map((who, i) => [who ?? 'nobody signed in', { before: before[i]?.at ?? null, after: after[i]?.at ?? null, lane: after[i]?.laneId, revision: revisions[i] }]))
}
async function seats(id, people) {
  const { Meteor } = await import('meteor/meteor'), had = { ...Meteor.settings }
  Object.assign(Meteor.settings, { slateboxAPI: { publicKey: 'pk', secretKey: 'relay-secret' }, public: { ...had.public, wsUrl: 'wss://relay.test' } })
  try { const out = {}; for (const who of people) { const seat = await meteor.call('collaborators.init', as(who), { shareId: `share${id}`, routeKey: `share${id}` }); out[who] = seat.relayRole ?? seat.relayCode } return out } finally { Object.assign(Meteor.settings, had) }
}

test('a graded question on a line that keeps no note back: its readers stay in the live room, and are never sent the marker', async () => {
  await played('bare', bare)
  assert.deepEqual(await seats('bare', ['sue', 'gus', 'amy']), { sue: 'read', gus: 'read', amy: 'write' })
  const beside = { before: null, after: null, lane: 'side', revision: 4 }, sees = { before: 48151, after: 60000, lane: 'line', revision: 4 }
  assert.deepEqual(await watched('bare', bare, [null, 'gus', 'sue', 'amy']), { 'nobody signed in': beside, gus: beside, sue: beside, amy: sees }, 'who may edit follows it as it moves')
  for (const who of READERS) {
    const page = await open(who, 'bare')
    assert.deepEqual([MARKER.test(JSON.stringify(page)), page.slateBase.creative.model.workshop.cards[0].laneId, page.checkCopy], [false, 'side', undefined], `${who} opens it without the marker, and nothing is said to be kept back`)
  }
})

test('a timeline nobody is graded on: everybody who watches it is in the room and sees its marker move', async () => {
  await played('timeline', timeline)
  assert.deepEqual(await seats('timeline', ['sue', 'gus', 'amy']), { sue: 'read', gus: 'read', amy: 'write' })
  const sees = { before: 48151, after: 60000, lane: 'line', revision: 4 }
  assert.deepEqual(await watched('timeline', timeline, [null, 'gus', 'sue', 'amy']), { 'nobody signed in': sees, gus: sees, sue: sees, amy: sees })
  const { creative } = await db.slates.findOne({ _id: 'timeline' })
  for (const who of READERS) { const page = await open(who, 'timeline'); assert.deepEqual([page.slateBase.creative, page.checkCopy], [creative, undefined], 'opened as it is stored') }
})

test('a check step of a course on a line: its author\'s marker answers it for nobody', async () => {
  await db.slates.updateOne({ _id: 'line' }, { $set: { projectId: 'drive' } })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Course', course: { title: 'Course', published: true, path: [{ stepId: 'c', kind: 'check', slateId: 'line', shareId: 'shareline' }] } })
  const slate = await db.slates.findOne({ _id: 'line' })
  assert.deepEqual([...await checkCopies.hiddenFrom(slate, { _id: 'sue' }) ?? []], ['answer'])
  assert.deepEqual([...await checkCopies.hiddenFrom(slate, { _id: 'owner' }, { canEdit: true, learn: 'drive' }) ?? []], ['answer'], 'nor for the author, who takes it from the course')
  const page = await checkCopies.open(slate, { _id: 'sue' }), text = JSON.stringify(page.slate)
  assert.ok(!MARKER.test(text) && !WORD.test(text), 'what the page is sent')
})

test('nor does its first picture, the picture of its link, or a copy a reader makes', async () => {
  const slate = await db.slates.findOne({ _id: 'quiz' }), read = await checkCopies.start(slate)
  const first = canvasShellBoard(read)
  assert.ok(first && !WORD.test(JSON.stringify(first)), 'the first picture')
  assert.equal(slateShareImage(read, 'https://files.x.example'), null, 'a picture taken while its author had answered it')
  const { shareId, warnings } = await run('sue', 'slates.copy', {}), copy = await db.slates.findOne({ shareId })
  assert.ok(copy && JSON.stringify(copy).includes('Your turn'))
  assert.ok(!WORD.test(JSON.stringify(copy)), 'the copy')
  assert.deepEqual(lie(copy), ['tray'])
  assert.deepEqual(warnings, Object.values(LEFT_OUT_OF_COPY), 'whoever copies it is told that notes and reasons were left out')
  const whole = await db.slates.findOne({ shareId: (await run('owner', 'slates.copy', {})).shareId })
  assert.match(JSON.stringify(whole.creative.model), /Because of the giraffe/, 'whoever may edit it copies it with them')
})

test('a published presentation of it: whole for whoever may edit the slate, without those words for everybody else', async () => {
  await db.slatePresentations.insertOne({ _id: 'pub', slateShareId: 'sharequiz', userId: 'owner', version: 1, isPublished: true, name: 'Quiz', automatic: false,
    viewpoints: [{ nodeIds: ['intro'], narrative: 'Your turn', duration: 3000 }, { nodeIds: ['answer'], narrative: 'Quokka sales tripled', duration: 3000 }],
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><g data-node-id="intro"><text>Your turn</text></g><g data-node-id="answer"><text>Quokka sales tripled</text></g></svg>' })
  const plays = async (who) => JSON.stringify((await meteor.call('presentations.forPlayer', as(who), { slateShareId: 'sharequiz', asPublished: true, forPlayback: true })).presentation)
  for (const who of READERS) { const said = await plays(who); assert.match(said, /Your turn/); assert.doesNotMatch(said, WORD, `${who}`) }
  assert.match(await plays('owner'), WORD)
  assert.match(JSON.stringify(await asProgram('sue', 'presentations.get', {})), /Your turn/)
  assert.doesNotMatch(JSON.stringify(await asProgram('sue', 'presentations.get', {})), WORD, 'as a program reads it')
})

// (the picture its editor's page takes of a public slate shows a quiz as it lay there just then)
test('the picture last taken of a slate goes to its readers and its link only where no quiz on it is graded', async () => {
  const STORE = 'https://files.x.example', of = (id) => `${STORE}/2026/12/${id}_1766900000000.png`, quizzes = ['bare', 'quiz', 'line', 'beside'], others = ['timeline', 'retro']
  await db.slates.insertMany([stored('bare', { creative: { revision: 4, model: { kind: 'workshop', version: 1, workshop: bare(true) } } }), stored('timeline', { creative: { revision: 4, model: { kind: 'workshop', version: 1, workshop: timeline(true) } } })])
  await db.users.insertOne({ _id: 'amy', orgId: 'A', teams: [{ orgId: 'A', via: 'invite' }], isAnonymous: false, emails: [{ address: 'amy@x.example', verified: true }], profile: { firstName: 'amy' } })
  for (const id of [...quizzes, ...others]) await db.slates.updateOne({ _id: id }, { $set: { 'options.staticImage': of(id), 'options.staticImageTimestamp': 1, 'options.staticFrameImage': of(id), previewHid: ['answer', 'other'] } })
  const given = {}
  for (const id of [...quizzes, ...others]) {
    const slate = await db.slates.findOne({ _id: id }), started = await checkCopies.start(slate)
    const card = (await meteor.call('slates.open', as('amy'), { type: 'team' })).slates.find((row) => row._id === id)
    const sent = [started, card, ...await Promise.all(READERS.map((who) => open(who, id)))]
    given[id] = [sent.some((one) => /static(?:Frame)?Image/.test(JSON.stringify(one))), slateShareImage(started, STORE), slateShareImage(slate, STORE)]
    assert.equal((await open('owner', id)).slateBase.options.staticImage, of(id), 'whoever may edit it has it')
  }
  assert.deepEqual(given, { ...Object.fromEntries(quizzes.map((id) => [id, [false, null, null]])), ...Object.fromEntries(others.map((id) => [id, [true, of(id), of(id)]])) })
})

test('whoever may edit it has it as it is stored', async () => {
  const slate = await db.slates.findOne({ _id: 'quiz' }), mine = await open('owner')
  assert.deepEqual([mine.slateBase.nodes, mine.slateBase.creative, mine.checkCopy], [slate.nodes, slate.creative, undefined])
  const [board] = (await boards('owner')).filter((doc) => doc.model)
  assert.deepEqual([board.model, board.trades, board.undo.workshop.title], [slate.creative.model, slate.creative.trades, 'Zanzibar before'])
  const { creative, nodes } = await db.slates.findOne({ _id: 'quiz' })
  assert.deepEqual([creative, nodes], [slate.creative, slate.nodes], 'nothing of this is stored')
})

test('what is sent: by door, board, note kept back or not, answered or not, and reader', async () => {
  const alone = (board) => ({ ...board, behaviour: { ...board.behaviour, rules: board.behaviour.rules.slice(0, 1) } }), wrong = [], asked = {}
  const kinds = { quiz: quiz('yes'), 'quiz, no note': alone(quiz('yes')), line: line(true), 'line, no note': alone(line(true)) }
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: null, name: 'Team' })
  await db.projectAccess.insertOne({ _id: 'p-cara', projectId: 'drive', kind: 'user', role: 'commenter', userId: 'cara' })
  await db.users.insertOne({ _id: 'cara', orgId: 'B', teams: [{ orgId: 'B', via: 'invite' }], isAnonymous: false, emails: [{ address: 'cara@x.example', verified: true }], profile: { firstName: 'Cara' } })
  await keepTokens(db, program('cara'))
  for (const [n, [kind, board]] of Object.entries(kinds).entries()) {
    const id = `t${n}`, creative = record(board), start = kind.startsWith('quiz') ? 'tray' : 'side'
    await db.slates.insertOne({ ...stored(id, { creative }), projectId: 'drive' })
    const look = async (who, answered) => {
      const ways = { ...waysTo(who, id), ...(who && { 'a copy they make': async () => db.slates.findOne({ shareId: (await run(who, 'slates.copy', { shareId: `share${id}` })).shareId }) }) }
      for (const [way, ask] of Object.entries(ways)) {
        const answer = await ask(), all = JSON.stringify(answer), waits = !/, no note/.test(kind) && !answered, says = []
        if (way !== 'its boards, as they change' && !all.includes('Your turn')) says.push('no slate')
        if (/Because of the giraffe/.test(all)) says.push('the reason')
        if (MARKER.test(all)) says.push('the marker')
        if (lie(answer).some((lane) => lane !== start)) says.push('the chips')
        if (/Zanzibar before/.test(all)) says.push('the step before')
        if (waits && WORD.test(all)) says.push('words of the note kept back')
        if (way === 'the slate as it is opened') {
          if (/Quokka sales/.test(JSON.stringify(answer.slateBase.nodes)) === waits) says.push('the note, or its absence')
          if (Boolean(answer.checkCopy) !== waits) says.push(`checkCopy ${JSON.stringify(answer.checkCopy)}`)
          if (answer.accessLevel === 'EDIT') says.push('may edit')
        }
        asked[way] = (asked[way] ?? 0) + 1
        if (says.length) wrong.push(`${way}: ${kind}, ${who ?? 'nobody signed in'}, ${answered ? 'answered' : 'not answered'}: ${says.join(', ')}`)
      }
    }
    for (const who of [...READERS, 'cara']) await look(who, false)
    for (const who of ['gus', 'sue', 'cara']) {
      // (a question on a line cannot be answered on a shared slate yet: once it can, it belongs in this table)
      if (start === 'side') { await assert.rejects(run(who, 'learn.startAttempt', { shareId: `share${id}` }), /not a knowledge check/); continue }
      const { attemptId } = await run(who, 'learn.startAttempt', { shareId: `share${id}` }), placements = ['chip', 'chip2'].map((cardId, index) => ({ cardId, laneId: 'no', index }))
      await db.learnAttempts.updateOne({ _id: attemptId }, { $set: { state: 'submitted', placements } })
      await look(who, true)
    }
    const mine = await open('owner', id)
    assert.deepEqual([mine.slateBase.creative, mine.slateBase.nodes, mine.checkCopy, mine.accessLevel], [creative, NODES, undefined, 'EDIT'], `${kind}: its author has it as it is stored`)
  }
  assert.deepEqual(wrong, [])
  // four readers of four boards, and three who have answered a quiz: by a door only an account has, or a person, fewer
  assert.deepEqual(asked, { 'the slate as it is opened': 22, 'its boards, as they change': 22, 'the slate a step of a presentation opens': 22, 'a program\'s read of it': 12, 'its Mermaid text': 12, 'a copy they make': 18 })
})

test('answered, its notes come for that reader alone, and what they placed stays theirs', async () => {
  const start = await run('gus', 'learn.startAttempt', {})
  assert.deepEqual(start.placements, [], 'nobody starts from the author\'s try')
  const saved = await run('gus', 'learn.answer', { attemptId: start.attemptId, rev: start.rev, placements: [{ cardId: 'chip2', laneId: 'no', index: 0 }] })
  const again = await run('gus', 'learn.startAttempt', {})
  assert.deepEqual([again.attemptId, again.placements.map(({ cardId, laneId }) => [cardId, laneId])], [start.attemptId, [['chip2', 'no']]], 'come back to, it is as they left it')
  assert.doesNotMatch(JSON.stringify((await open('gus')).slateBase.nodes), /quokka/i, 'an answer that is not handed in brings nothing')
  await db.learnAttempts.updateOne({ _id: start.attemptId }, { $set: { state: 'submitted' } })
  const done = await open('gus')
  assert.match(JSON.stringify(done.slateBase.nodes), /Quokka sales tripled/)
  assert.equal(done.checkCopy, undefined, 'the slate is theirs whole')
  assert.deepEqual(lie(done), ['tray'], 'and still says nothing of the author\'s try')
  assert.doesNotMatch(JSON.stringify(done), /Because of the giraffe/, 'nor the reason, which the grading said')
  assert.ok(saved.rev > start.rev)
  for (const who of [null, 'sue']) assert.doesNotMatch(JSON.stringify((await open(who)).slateBase.nodes), /quokka/i)
})

test('an agent\'s saved edits go to whoever has the quiz open once its notes are theirs, and to whoever may edit at once', async () => {
  await db.slateAccess.insertMany(['quiz', 'retro'].map((slateId) => ({ _id: `link-${slateId}`, slateId, type: 'public', userId: null, accessKey: `KEY-${slateId}`, slateAccessPermissionId: 'READ' })))
  const PAGE = 'page-one-of-this-test', NEW = /okapi/i
  const follow = async (who, id = 'quiz') => {
    const { opening } = await meteor.call('slates.open', as(who), { shareId: `share${id}`, page: PAGE })
    const { revision } = await db.slates.findOne({ _id: id })
    return () => meteor.subscribe('slateOperationRuns', as(who), `share${id}`, { revision }, { page: PAGE, opening })
  }
  // (an agent's edit is suggested first, and saved as the owner keeps it)
  const edit = async (text, id = 'quiz') => {
    const { revision } = await db.slates.findOne({ _id: id }), shareId = `share${id}`
    await registry.run(program('owner'), 'slates.applyOperations', { shareId, expectedRevision: revision, plan: { message: text, operations: [{ kind: 'update_nodes', target: { ids: ['answer'] }, changes: { text } }] } }, {})
    const { _id: actionId } = (await db.agentSuggestions.find({ slateId: id }).toArray()).at(-1)
    assert.equal((await run('owner', 'suggestions.decide', { shareId, actionId, decision: 'keep' })).kept.length, 1)
  }
  const pages = await Promise.all([...READERS, 'owner'].map((who) => follow(who)))
  const open = await Promise.all(pages.map((ask) => ask()))
  await edit('Okapi sales doubled')
  const sent = ({ page }) => [...page.values()].filter((doc) => NEW.test(JSON.stringify(doc))).length
  await meteor.observed()
  assert.deepEqual(open.map(sent), [0, 0, 0, 1], 'as it is saved')
  assert.deepEqual((await Promise.all(pages.map(async (ask) => sent(await ask())))), [0, 0, 0, 1], 'and for a page that asks after')
  // sue answers: the next edit is hers too, on the page she has open, and nobody else's
  await run('owner', 'learn.setKey', { keys: { k1: { pairs: { chip: 'yes', chip2: 'no' } } } })
  const start = await run('sue', 'learn.startAttempt', {})
  await run('sue', 'learn.answer', { attemptId: start.attemptId, rev: start.rev, placements: [{ cardId: 'chip', laneId: 'yes', index: 0 }, { cardId: 'chip2', laneId: 'no', index: 0 }] })
  await run('sue', 'learn.submit', { attemptId: start.attemptId })
  await edit('Okapi sales fell')
  await meteor.observed()
  assert.deepEqual(open.map(sent), [0, 0, 1, 2])
  open.forEach((page) => page.stop())
  // a slate whose notes are everybody's is followed as before
  const others = await Promise.all((await Promise.all(READERS.map((who) => follow(who, 'retro')))).map((ask) => ask()))
  await edit('Okapi sales held', 'retro')
  await meteor.observed()
  assert.deepEqual(others.map(sent), [1, 1, 1])
  others.forEach((page) => page.stop())
})

test('an agent at work on the quiz: its readers see that it is there, whoever may edit reads what it says', async () => {
  const SAID = /okapi/i, shareId = 'sharequiz', text = 'Okapi sales tripled'
  await db.slateAccess.insertOne({ _id: 'link-quiz', slateId: 'quiz', type: 'public', userId: null, accessKey: 'KEY-quiz', slateAccessPermissionId: 'READ' })
  await db.aiContent.insertOne({ _id: 'row', aid: 'asked', aiDerived: true, userId: 'other', slateShareId: shareId, content: `It says: ${text}` })
  // (an agent of its own: one agent's records are paced)
  await registry.run({ ...program('owner'), tokenId: 't-at-work' }, 'slates.applyOperations', { shareId, expectedRevision: 1, plan: { message: `It now says ${text}`, operations: [{ kind: 'update_nodes', target: { ids: ['answer'] }, changes: { text } }] } }, {})
  const sent = async (who, name, ...args) => { const page = await meteor.subscribe(name, as(who), ...args); page.stop(); return page.docs }
  const roads = { 'agentPresence.forSlate': [shareId], 'agentSuggestions.forSlate': [shareId], aiContent: ['asked', true] }
  const look = async (when, open) => {
    for (const who of [...READERS, 'owner']) {
      for (const [name, args] of Object.entries(roads)) {
        if (name === 'aiContent' && !who) continue
        assert.equal(SAID.test(JSON.stringify(await sent(who, name, ...args))), open.includes(who), `${name}, ${when}: ${who ?? 'nobody signed in'}`)
      }
      const [agent] = (await sent(who, 'agentPresence.forSlate', shareId)).filter((row) => row.agentKey)
      assert.deepEqual([Boolean(agent.label), agent.targets], [true, open.includes(who) ? ['answer'] : []], `the agent, ${when}: ${who ?? 'nobody signed in'}`)
      if (who) assert.equal(SAID.test(JSON.stringify(await run(who, 'suggestions.list', {}))), open.includes(who), `suggestions.list, ${when}: ${who}`)
    }
  }
  await look('before', ['owner'])
  await run('owner', 'learn.setKey', { keys: { k1: { pairs: { chip: 'yes', chip2: 'no' } } } })
  const start = await run('sue', 'learn.startAttempt', {})
  await run('sue', 'learn.answer', { attemptId: start.attemptId, rev: start.rev, placements: [{ cardId: 'chip', laneId: 'yes', index: 0 }, { cardId: 'chip2', laneId: 'no', index: 0 }] })
  await run('sue', 'learn.submit', { attemptId: start.attemptId })
  await look('answered by one', ['owner', 'sue'])
})

test('the reason beside a question: said by the grading once the answer is in, to a person and to a program, and there again later', async () => {
  const pairs = { chip: 'yes', chip2: 'no' }, placements = [{ cardId: 'chip', laneId: 'yes', index: 0 }, { cardId: 'chip2', laneId: 'yes', index: 1 }]
  await run('owner', 'learn.setKey', { keys: { k1: { pairs } } })
  const before = (answer) => assert.doesNotMatch(JSON.stringify(answer), /giraffe/i)
  const asked = { 'a guest': (id, input) => run('gus', id, input), 'a program': async (id, input) => (await registry.run(program('sue'), id, { shareId: 'sharequiz', ...input }, {})).body }
  for (const [who, ask] of Object.entries(asked)) {
    const start = await ask('learn.startAttempt', {}); before(start)
    const saved = await ask('learn.answer', { attemptId: start.attemptId, rev: start.rev, placements }); before(saved)
    before(await ask('learn.attempts', {}))
    const done = await ask('learn.submit', { attemptId: start.attemptId })
    assert.match(done.perQuestion[0].sentence, /Because of the giraffe$/, `${who} reads it`)
    assert.match((await ask('learn.attempts', {})).attempts[0].perQuestion[0].sentence, /Because of the giraffe$/, `${who} reads it again later`)
    before(await ask('learn.startAttempt', {}))
  }
  before((await open('gus')).slateBase.creative); before(await boards('gus'))
  assert.match(JSON.stringify((await open('owner')).slateBase.creative.model), /Because of the giraffe/)
})

test('a board nobody answers for themselves is as it is stored; beside a quiz too', async () => {
  for (const who of READERS) {
    const retroOnly = await open(who, 'retro')
    assert.deepEqual([lie(retroOnly.slateBase.creative), retroOnly.checkCopy], [['yes'], undefined])
    assert.match(JSON.stringify(retroOnly.slateBase.nodes), /Quokka/, 'no quiz here keeps it back')
    const both = await open(who, 'beside')
    assert.deepEqual([lie(both.slateBase.creative), lie(both.slateBase.boards)], [['yes'], ['tray']])
    assert.doesNotMatch(JSON.stringify(both.slateBase.nodes), /quokka/i)
    assert.match(JSON.stringify(both.slateBase.nodes), /Plain zebras/, 'the other board was played: its note is in sight')
  }
})

test('a quiz made before its chips were named by their words goes on working, and so does a copy of it', async () => {
  const older = { ...quiz('tray'), cards: ['q-i2', 'q-i3', 'q-i1'].map((id) => ({ id, label: `Event ${id.at(-1)}`, laneId: 'tray' })), lanes: ['tray', 'c1', 'c2', 'c3'].map((id) => ({ id, label: id })),
    quiz: { mode: 'graded', tray: 'tray', questions: [{ qid: 'q', prompt: 'In turn?', lanes: ['c1', 'c2', 'c3'], cards: ['q-i2', 'q-i3', 'q-i1'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'a', kind: 'answer', on: true, severity: 'warn', set, questions: [{ qid: 'q', type: 'order', keyRef: 'k1' }] }] } }
  assert.doesNotThrow(() => validateWorkshop(structuredClone(older)))
  const creative = { revision: 3, model: { kind: 'workshop', version: 1, workshop: older } }
  await db.slates.insertOne(stored('older', { creative }))
  const { shareId } = await run('owner', 'slates.copy', { shareId: 'shareolder' }), copy = await db.slates.findOne({ shareId })
  assert.deepEqual([copy.creative.model.workshop.cards, copy.creative.model.workshop.quiz], [older.cards, older.quiz], 'its copy has its chips')
  const placements = ['q-i1', 'q-i2', 'q-i3'].map((cardId, i) => ({ cardId, laneId: `c${i + 1}`, index: 0 }))
  for (const [which, at] of [['the quiz', 'shareolder'], ['its copy', shareId]]) {
    await run('owner', 'learn.setKey', { shareId: at, keys: { k1: { order: ['q-i1', 'q-i2', 'q-i3'] } } })
    await db.slates.updateOne({ shareId: at }, { $set: { isPublic: true, 'options.isPublic': true } })
    const start = await run('sue', 'learn.startAttempt', { shareId: at })
    const half = await run('sue', 'learn.answer', { shareId: at, attemptId: start.attemptId, rev: start.rev, placements: placements.slice(0, 1) })
    const again = await run('sue', 'learn.startAttempt', { shareId: at })
    assert.deepEqual([again.attemptId, again.placements.length], [start.attemptId, 1], `${which}: come back to`)
    await run('sue', 'learn.answer', { shareId: at, attemptId: start.attemptId, rev: half.rev, placements })
    const done = await run('sue', 'learn.submit', { shareId: at, attemptId: start.attemptId })
    assert.ok(done.max > 0 && done.score === done.max, `${which}: ${done.score} of ${done.max}`)
  }
  assert.deepEqual((await db.slates.findOne({ _id: 'older' })).creative, creative, 'and it is as it was stored')
})

test('a graded timeline of several events: nobody who only reads it is sent where its author put one', async () => {
  const events = (tried) => ({ ...line(false), title: 'When?', axis: { scale: 'linear', min: 0, max: 90000, unit: 'number', tick: 5000, mode: 'place' }, lanes: [{ id: 'line', label: 'The line' }, { id: 'side', label: 'Events' }],
    cards: [['one', 48151], ['two', 48162], ['three', 48151]].map(([id, at]) => ({ id, label: `Event ${id}`, ...(tried ? { laneId: 'line', at } : { laneId: 'side' }) })),
    behaviour: { version: 1, rev: 1, rules: [{ id: 'a', kind: 'answer', on: true, severity: 'warn', set, questions: [{ qid: 'q', type: 'place', keyRef: 'k1' }] }] } })
  for (const tried of [true, false]) assert.doesNotThrow(() => validateWorkshop(structuredClone(events(tried))))
  const creative = { revision: 3, model: { kind: 'workshop', version: 1, workshop: events(true) } }
  await db.slates.insertOne(stored('events', { creative }))
  for (const who of READERS) {
    for (const [way, ask] of Object.entries(waysTo(who, 'events'))) assert.doesNotMatch(JSON.stringify(await ask()), MARKER, `${way}: ${who ?? 'nobody signed in'}`)
    const given = (await open(who, 'events')).slateBase.creative.model.workshop
    assert.deepEqual(given.cards, events(false).cards, 'each event waits beside the line')
    assert.doesNotThrow(() => validateWorkshop(structuredClone(given)))
  }
  assert.deepEqual((await open('owner', 'events')).slateBase.creative, creative)
})

test('the first prompt of a slate goes to whoever may edit it, and to a reader once its notes are theirs', async () => {
  await import('../web/app/server/methods/openai.js')
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: null, name: 'Team' })
  for (const [userId, role] of [['cara', 'commenter'], ['eddy', 'editor']]) {
    await db.users.insertOne({ _id: userId, orgId: 'B', teams: [{ orgId: 'B', via: 'invite' }], isAnonymous: false, emails: [{ address: `${userId}@x.example`, verified: true }], profile: { firstName: userId } })
    await db.projectAccess.insertOne({ _id: `p-${userId}`, projectId: 'drive', kind: 'user', role, userId })
  }
  for (const id of ['quiz', 'retro']) {
    await db.slates.updateOne({ _id: id }, { $set: { projectId: 'drive' } })
    await db.aiContent.insertOne({ _id: `first-${id}`, aid: `a-${id}`, userId: 'owner', slateShareId: `share${id}`, role: 'coordinator', state: 'pending', fullPrompt: [{ content: 's' }, { content: JSON.stringify({ mainPrompt: 'Quokka sales tripled' }) }] })
  }
  const told = async (id) => Object.fromEntries(await Promise.all(['gus', 'sue', 'cara', 'eddy', 'owner'].map(async (who) => [who, (await meteor.call('openai.fetchOriginalPrompt', as(who), `share${id}`)) === 'Quokka sales tripled'])))
  assert.deepEqual(await told('quiz'), { gus: false, sue: false, cara: false, eddy: true, owner: true })
  assert.deepEqual(await told('retro'), { gus: true, sue: true, cara: true, eddy: true, owner: true }, 'a board nobody waits on')
  await run('owner', 'learn.setKey', { keys: { k1: { pairs: { chip: 'yes', chip2: 'no' } } } })
  const start = await run('sue', 'learn.startAttempt', {})
  await run('sue', 'learn.answer', { attemptId: start.attemptId, rev: start.rev, placements: [{ cardId: 'chip', laneId: 'yes', index: 0 }, { cardId: 'chip2', laneId: 'no', index: 0 }] })
  await run('sue', 'learn.submit', { attemptId: start.attemptId })
  assert.deepEqual(await told('quiz'), { gus: false, sue: true, cara: false, eddy: true, owner: true }, 'answered')
})

test('who moved what: a teammate who may only look, and their agent, are told nothing of where the chips and the marker went', async () => {
  await db.users.insertOne({ _id: 'tom', orgId: 'A', teams: [{ orgId: 'A', via: 'invite' }], isAnonymous: false, emails: [{ address: 'tom@x.example', verified: true }], profile: { firstName: 'Tom' } })
  const { slateSaveCore } = await import('../web/app/server/slate-save.js')
  const asked = { quiz: quiz('no'), line: { ...line(true), cards: [{ ...line(true).cards[0], at: 60000, range: [60000, 65000] }] } }
  for (const [id, workshop] of Object.entries(asked)) {
    await slateSaveCore.save({ slateId: id, actor: { kind: 'person', userId: 'owner' }, source: 'workshop', build: () => ({ set: { 'creative.model': { kind: 'workshop', version: 1, workshop } } }) })
    await new Promise((resolve) => setTimeout(resolve, 20))
    const read = (who, options) => registry.run(who, 'versions.list', { shareId: `share${id}` }, options).then(({ body }) => JSON.stringify(body), (error) => error.message)
    for (const said of [await read(caller('tom'), { inPage: true }), await read(program('tom'), {}), await read(caller('sue'), { inPage: true })]) {
      assert.ok(!/changes|chip|range|moved|60000/.test(said), `${id}: ${said}`)
    }
    assert.match(await read(caller('owner'), { inPage: true }), /You moved/, `${id}: whoever may edit it reads it`)
  }
})
