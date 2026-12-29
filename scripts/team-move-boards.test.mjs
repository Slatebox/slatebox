// Every slate our own app makes survives a team's move (web/app/server/team-export): one slate for each kind of quiz
// question, each smart component in the catalog and the built kinds, and the slates of every course we ship, through a
// real export and import, compared value by value. A quiz question names its lanes and cards, as a board does: until
// 2026-12-22 the import took each question for a board of its own, found it broken and left the whole slate behind.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-move-boards.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { Readable } from 'node:stream'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { memoryDb } from './team-export-store.mjs'
import { readArchive, writeArchive } from '../web/app/server/team-export/archive.mjs'
import { MAX_RULES, STAYS_ON, UPDATE_THIS_SERVER, VERSION, eachObject, gradedBoards, slateContent, switchRulesOff } from '../web/app/server/team-export/format.mjs'
import { createTeamExporter } from '../web/app/server/team-export/export-core.mjs'
import { createTeamImporter } from '../web/app/server/team-export/import-core.mjs'
import { createTeamTransfer, createTicketStore } from '../web/app/server/team-export/transfer.mjs'
import { courseSlateDoc } from '../web/app/server/learn/course-publish.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { EXERCISE_TEMPLATE_IDS, buildExerciseBoard } from '../web/app/imports/api/common/learn/exercises.mjs'
import { QUIZ_TYPES, buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { proposeBoardChange } from '../web/app/imports/api/common/board-chat.mjs'
import { proposeDirectMapEdit } from '../web/app/imports/api/common/map-direct-edits.mjs'
import { slateBoards } from '../web/app/imports/api/common/slate-boards.mjs'
import { RULES_BACK_ON, resultsHere } from '../web/app/imports/api/common/team-move-words.mjs'
import { toFinish } from '../web/app/imports/api/common/import-left-out.mjs'
import { learnGetKey, learnSetKey, learnStartAttempt, learnAnswer, learnSubmit } from '../web/app/server/actions/learn.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { SPEC_KINDS, componentSet, specBoard } from '../web/app/imports/api/common/component-add.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
appRequire('slateboxjs/workshops/behaviour')
appRequire('slateboxjs/workshops/rules')
const samples = appRequire('slateboxjs/workshops/samples')
const { catalogList, catalogPreset } = appRequire('slateboxjs/catalog')
const { quizQuestionTypes, readQuizKey, responseQuestionTypes, validateWorkshop } = appRequire('slateboxjs/workshops/model')

const ORG = 'orgA0000000000001'
const ALICE = 'a0000000000000001'

/** An ordinary slate with a note and these boards on it, stored as the app stores them. */
function boardSlate(id, ...workshops) {
  const [first, ...rest] = workshops
  const { 'options.workshopOrigin': workshopOrigin, ...fields } = componentSet(first, { x: 400, y: 80 })
  return {
    _id: id, shareId: 'share-' + id, userId: ALICE, orgId: ORG,
    options: { id, name: 'About ' + id, isPrivate: true, workshopOrigin },
    nodes: [{ options: { id: id + '-note', text: 'Read this first', xPos: 10, yPos: 20 } }],
    ...fields,
    ...(rest.length && {
      boards: Object.fromEntries(rest.map((workshop, i) => ['b' + (i + 2), { revision: 0, model: { version: 1, kind: 'workshop', workshop }, origin: { x: 400, y: 900 * (i + 1) }, createdAt: 1 }])),
      boardSeq: rest.length + 1,
      boardsRevision: 0,
    }),
  }
}

let n = 0 // every id made is new, across moves too
/** Moves the slates to a new team: { report, slates: [the slate as stored there, by its place in the list] }. */
async function move(slates, libraryItems = []) {
  const db = memoryDb()
  db.organizations.rows.set(ORG, { _id: ORG, name: 'Acme', createdOn: 1 })
  db.users.rows.set(ALICE, { _id: ALICE, orgId: ORG, isOrgOwner: true, emails: [{ address: 'alice@acme.test', verified: true }], profile: { firstName: 'Alice', lastName: 'A' } })
  for (const slate of slates) db.slates.rows.set(slate._id, structuredClone(slate))
  for (const item of libraryItems) db.libraryItems.rows.set(item._id, structuredClone(item))
  const skipped = []
  const archive = writeArchive(createTeamExporter({ db, cloudUrl: 'https://files.example.test', readFile: async () => null }).records(ORG, { skipped }), { head: { createdAt: 'now', classMarks: true, source: { instance: 'https://app.example.test', team: 'Acme' } } })
  const importer = createTeamImporter({
    db,
    home: () => 'https://new.example.test',
    newId: () => 'N' + String(++n).padStart(16, '0'),
    newShareId: async () => 'f' + String(++n).padStart(9, '0'),
    newAccessKey: async () => 'k' + String(++n).padStart(9, '0'),
    createSlate: (row) => db.slates.insertOne({ ...row, revision: 1 }),
    classifyFile: () => null,
    storeFile: async () => null,
    validateBoard: validateWorkshop,
    teamClaims: ['admin'],
    aiProviders: [],
  })
  const { report } = await importer.importArchive(readArchive(archive), { actorUserId: 'r0000000000000001' })
  assert.deepEqual(skipped, [], 'the export left nothing out')
  const map = new Map([...db.importMap.rows.values()].filter((row) => row.section === 'slates').map((row) => [row.sourceId, row.newId]))
  return { report, db, slates: slates.map((slate) => db.slates.rows.get(map.get(slate._id))) }
}

// a move switches every board rule off (docs/team-export.md) and changes nothing else on a board. A top 3 ranking keeps
// its column's limit: the board can't be read without it. A pipeline keeps its slots' limits and where its answers are
// kept: nothing in the app switches a rule on there. What hides notes until an answer, and what locks a card, stays on (STAYS_ON).
const rulesOff = (value) => {
  const copy = structuredClone(value)
  eachObject(copy, (item) => { if (Array.isArray(item.behaviour?.rules)) for (const rule of item.behaviour.rules) rule.on = STAYS_ON.includes(rule.kind) || (Boolean(item.rank?.top) && rule.kind === 'capacity') || (item.lanes.some((lane) => lane.station) && ['capacity', 'answer'].includes(rule.kind)) })
  return copy
}
const json = (value) => JSON.parse(JSON.stringify(value))

async function survives(slates) {
  const { report, slates: moved } = await move(slates)
  assert.deepEqual(report.skipped, [], 'nothing left behind')
  slates.forEach((slate, i) => {
    assert.ok(moved[i], slate._id + ' arrived')
    // every board that arrives can be read, so its slate opens and moves again
    for (const board of slateBoards(moved[i])) assert.doesNotThrow(() => validateWorkshop(structuredClone(board.model.workshop)), slate._id)
    // the boards exactly, then everything else the slate holds
    assert.deepEqual(json({ creative: moved[i].creative, boards: moved[i].boards }), json(rulesOff({ creative: slate.creative, boards: slate.boards })), slate._id + ': its boards')
    // a moved slate belongs to no published course here (import-core), so that one id stays behind
    const sent = structuredClone(slate)
    if (sent.options?.learn) delete sent.options.learn.itemId
    assert.deepEqual(json(slateContent(moved[i])), json(slateContent(rulesOff(sent))), slate._id + ': the whole slate')
  })
  return report
}

const QUESTIONS = {
  single: { type: 'single', prompt: 'Where do you report it?', choices: ['Security', 'Sales', 'Nowhere'], answer: 'Security', explain: 'They look into it.' },
  truefalse: { type: 'truefalse', prompt: 'A strange link is safe to open.', answer: false },
  multi: { type: 'multi', prompt: 'Which are signs of phishing?', choices: ['Urgency', 'A new sender', 'Your own calendar'], answer: ['Urgency', 'A new sender'] },
  order: { type: 'order', prompt: 'Put the steps in order.', items: ['Stop', 'Report', 'Delete'] },
  match: { type: 'match', prompt: 'Match each to its team.', targets: ['Security', 'Sales'], pairs: [{ item: 'Phishing', target: 'Security' }, { item: 'A quote', target: 'Sales' }] },
}
// the built smart components, each from its own fields as chat, MCP and exec build it (component-add.mjs specBoard)
const SPECS = {
  timeline: { title: 'Our launches', range: [2020, 2026], unit: 'year', chips: ['Beta', 'GA', 'Mobile'] },
  estimate: { title: 'How many signups in week one?', scale: 'log', min: 10, max: 100000, unit: 'number' },
  spectrum: { title: 'Ready to ship?', labels: ['Not yet', 'Ship it'] },
  rank: { title: 'What to fix first', items: ['Onboarding', 'Search', 'Billing'], top: 2 },
  tree: { title: 'Our product', root: 'Product', parents: [{ label: 'Web' }, { label: 'Mobile' }], cards: [{ label: 'Editor', under: 'Web' }, { label: 'Sync', under: 'Mobile' }] },
  pipeline: { title: 'How we ship', stations: [{ label: 'Build' }, { label: 'Review' }, { label: 'Release' }], pieces: ['Build', 'Review', 'Release'] },
}

const quizBoard = (...types) => buildQuizBoard({ title: 'Check: ' + types.join(', '), questions: types.map((type) => QUESTIONS[type]) }).workshop
/** Every question type a value's boards ask. */
function typesIn(value, found = new Set()) {
  eachObject(value, (item) => { if (Array.isArray(item.behaviour?.rules)) for (const rule of item.behaviour.rules) for (const question of rule.questions || []) if (question.type) found.add(question.type) })
  return found
}

let courses = null
/** The slates of every course we ship, as its publishing stores them (made once: it takes seconds). */
const courseSlates = () => (courses ||= LIBRARY_COURSES.flatMap((entry, at) => {
  const compiled = compileCourse(entry.script, { path: entry.steps })
  for (const [key, boards] of Object.entries(compiled.keys)) courseAnswers[`course${at}-${key}`] = boards
  return compiled.slates.map((slate) => courseSlateDoc(slate, {
    ids: { slateId: `course${at}-${slate.key}`, shareId: `share${at}-${slate.key}` }, itemId: entry.slug, version: 1, owner: { userId: ALICE, orgId: ORG }, now: 1,
    applyPlan: applyPlanToJSON, validate: validateWorkshop,
  }))
}))
const courseAnswers = {} // their answers, by slate and board, as the publishing keeps them

test('an ordinary slate with a quiz moves whole, for each kind of question', async () => {
  const slates = QUIZ_TYPES.map((type) => boardSlate('quiz-' + type, quizBoard(type)))
  slates.push(boardSlate('quiz-all', quizBoard(...QUIZ_TYPES)), boardSlate('quiz-beside', catalogPreset('now-next-later'), quizBoard('single'), quizBoard('match', 'order')))
  await survives(slates)
})

test('each smart component in the catalog, each built kind and each exercise moves whole', async () => {
  const slates = catalogList().map((entry) => boardSlate('catalog-' + entry.id, catalogPreset(entry.id, undefined, samples.catalogSamples)))
  assert.ok(slates.length >= 31, 'the whole catalog')
  assert.deepEqual(Object.keys(SPECS).sort(), [...SPEC_KINDS].sort(), 'a new built kind needs its fields here')
  for (const kind of SPEC_KINDS) slates.push(boardSlate('built-' + kind, specBoard(kind, SPECS[kind])))
  slates.push(boardSlate('built-rank-graded', specBoard('rank', { ...SPECS.rank, graded: true })))
  for (const id of EXERCISE_TEMPLATE_IDS) slates.push(boardSlate('exercise-' + id, buildExerciseBoard(id)))
  await survives(slates)
})

test('the slates of every course we ship move whole, and between them all every kind of question the engine has is asked', async () => {
  const slates = courseSlates()
  await survives(slates)
  const asked = typesIn(slates)
  typesIn(specBoard('rank', { ...SPECS.rank, graded: true }), asked)
  for (const entry of catalogList()) typesIn(catalogPreset(entry.id, undefined, samples.catalogSamples), asked)
  // a new kind of question fails here until a slate in this file asks it
  assert.deepEqual([...quizQuestionTypes, ...responseQuestionTypes].filter((type) => !asked.has(type)), [])
})

test('a moved slate can be moved again', async () => {
  const { slates } = await move([boardSlate('twice', quizBoard(...QUIZ_TYPES), specBoard('tree', SPECS.tree))])
  await survives([{ ...slates[0], orgId: ORG, userId: ALICE }])
})

test('a library component with a quiz moves too', async () => {
  const workshop = quizBoard('single', 'multi')
  const item = (id, board) => ({ _id: id, kind: 'component', origin: 'user', status: 'draft', authorId: ALICE, title: id, draft: { kind: 'component', workshop: board } })
  const broken = structuredClone(workshop)
  broken.quiz.questions[0].cards = ['nowhere']
  const { report, db } = await move([], [item('good', workshop), item('broken', broken)])
  assert.deepEqual(report.skipped, [{ section: 'library', id: 'broken', reason: 'invalid_board', name: 'broken' }])
  assert.deepEqual(json([...db.libraryItems.rows.values()].find((row) => row.teamImportId).draft.workshop), json(workshop))
})

test('a broken board is still refused, wherever it is, and only its slate stays behind', async () => {
  const change = (fn) => { const board = structuredClone(quizBoard('single', 'match')); fn(board); return board }
  const lost = { version: 1, title: 'Lost', lanes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], cards: [{ id: 'x', label: 'X', laneId: 'nowhere' }] }
  const withLost = (id, put) => { const slate = boardSlate(id, quizBoard('single')); put(slate); return slate }
  const broken = [
    boardSlate('no-lane', lost),
    boardSlate('second-board', quizBoard('single'), lost),
    boardSlate('card-lost', change((board) => { board.cards[0].laneId = 'nowhere' })),
    boardSlate('question-names-no-card', change((board) => { board.quiz.questions[1].cards = ['nowhere'] })),
    boardSlate('question-names-no-lane', change((board) => { board.quiz.questions[0].lanes = ['c1', 'nowhere'] })),
    boardSlate('question-holds-more', change((board) => { board.quiz.questions[0].extra = lost })),
    // what looks like a question, with no board that asks it, is a board like any other
    withLost('question-alone', (slate) => { slate.creative.quiz = { questions: [lost] } }),
    withLost('disguised', (slate) => { slate.creative.spare = { qid: 'q1', prompt: 'Which?', ...lost } }),
    withLost('disguised-in-a-good-board', (slate) => { slate.creative.model.workshop.spare = { quiz: { questions: [{ qid: 'q1', ...lost }] } } }),
    withLost('inside-a-good-board', (slate) => { slate.creative.model.workshop.spare = { board: lost } }),
    withLost('on-a-note', (slate) => { slate.nodes[0].options.board = lost }),
  ]
  const good = boardSlate('good', quizBoard('single', 'match'))
  const { report, slates } = await move([...broken, good])
  assert.deepEqual(report.skipped, broken.map((slate) => ({ section: 'slates', id: slate._id, reason: 'invalid_board', name: slate.options.name })))
  assert.deepEqual(slates.map(Boolean), [...broken.map(() => false), true])
})

test("a board's rules are read within the number a board may have", () => {
  assert.equal(MAX_RULES, appRequire('slateboxjs/workshops/behaviour').maxBehaviourRules)
  let reads = 0
  const refuse = () => { reads += 1; throw new Error('no') }
  const board = (rules) => ({ lanes: [], cards: [], behaviour: { rules: Array.from({ length: rules }, () => ({ kind: 'capacity', on: true })) } })
  const long = board(40000)
  assert.equal(switchRulesOff(long, refuse), 40000)
  assert.equal(reads, 0)
  assert.ok(long.behaviour.rules.every((rule) => rule.on === false))
  // a pipeline keeps limits and its answer rule, nothing else
  const pipeline = { lanes: [{ station: {} }], cards: [], behaviour: { rules: ['capacity', 'answer', 'path', 'gate', 'bin'].map((kind) => ({ kind, on: true })) } }
  assert.equal(switchRulesOff(pipeline, () => {}), 3)
  assert.deepEqual(pipeline.behaviour.rules.filter((rule) => rule.on).map((rule) => rule.kind), ['capacity', 'answer'])
  // a board with as many as it may have
  switchRulesOff(board(MAX_RULES), refuse)
  assert.equal(reads, MAX_RULES + 1)
})

// ------------------------------------------------------------------ quiz answers

const PASSPHRASE = 'a long enough passphrase'
/** A server with these slates and the answers kept for them: { db, transfer }, as Team settings › Export your team uses it. */
function server(slates, answers = {}, readAnswers = readQuizKey) {
  const db = memoryDb()
  Object.assign(db, { learnKeys: memoryDb().slates, learnAttempts: memoryDb().slates })
  db.organizations.rows.set(ORG, { _id: ORG, name: 'Acme', createdOn: 1 })
  db.users.rows.set(ALICE, { _id: ALICE, orgId: ORG, isOrgOwner: true, emails: [{ address: 'alice@acme.test', verified: true }], profile: { firstName: 'Alice', lastName: 'A' } })
  for (const slate of slates) db.slates.rows.set(slate._id, structuredClone(slate))
  for (const [id, boards] of Object.entries(answers)) db.learnKeys.rows.set(id, { _id: id, rev: 3, boards: structuredClone(boards), updatedBy: ALICE })
  const id = (letter) => letter + String(++n).padStart(16, '0')
  const exporter = createTeamExporter({ db, cloudUrl: 'https://files.example.test', readFile: async () => null })
  const importer = createTeamImporter({
    db, home: () => 'https://new.example.test', newId: () => id('N'), newShareId: async () => id('f'), newAccessKey: async () => id('k'),
    createSlate: (row) => db.slates.insertOne({ ...row, revision: 1 }),
    classifyFile: () => null, storeFile: async () => null, validateBoard: validateWorkshop, readAnswers, teamClaims: ['admin'], aiProviders: [],
  })
  const transfer = createTeamTransfer({
    exporter, importer, tickets: createTicketStore({ collection: memoryDb().slates }), loadUser: (userId) => db.users.findOne({ _id: userId }),
    isTeamAdmin: async (user) => user._id === ALICE, isServerAdmin: async () => true, instance: { origin: 'https://app.example.test', name: 'Old' }, log: () => {}, audit: () => {},
  })
  return { db, transfer, importer }
}
const bytesOf = async (stream) => { const parts = []; for await (const part of stream) parts.push(part); return Buffer.concat(parts) }
/** The file a team admin downloads: { asked: what team.export answered, bytes }. */
async function download({ transfer }, passphrase = null) {
  const asked = await transfer.startExport(ALICE)
  return { asked, bytes: await bytesOf((await transfer.openExport(asked.downloadUrl.split('/').pop(), passphrase)).stream) }
}
const linesOf = async (bytes, passphrase = null) => { const lines = []; for await (const line of readArchive(Readable.from([bytes]), { passphrase })) lines.push(line); return lines }
const importInto = (to, bytes, passphrase = null) => to.importer.importArchive(readArchive(Readable.from([bytes]), { passphrase }), { actorUserId: 'r0000000000000001' })

test('the answers move in an encrypted file, for every kind of question, and stay off the slate', async () => {
  const all = buildQuizBoard({ title: 'All', questions: QUIZ_TYPES.map((type) => QUESTIONS[type]) })
  const single = buildQuizBoard({ title: 'One', questions: [QUESTIONS.single] })
  // chips and columns may be named with any word, also those a secret goes by
  const named = (() => {
    const built = buildQuizBoard({ title: 'Named', questions: [QUESTIONS.match] })
    return JSON.parse(JSON.stringify(built).replaceAll(JSON.stringify(Object.keys(built.keys['k-q1'].pairs)[0]), '"password"'))
  })()
  assert.ok('password' in named.keys['k-q1'].pairs)
  const slates = [boardSlate('two', all.workshop, single.workshop), boardSlate('named', named.workshop)]
  const from = server(slates, { two: { main: all.keys, b2: single.keys }, named: { main: named.keys } })
  const { asked, bytes } = await download(from, PASSPHRASE)
  assert.equal(asked.quizAnswers, 3)
  const lines = await linesOf(bytes, PASSPHRASE)
  assert.deepEqual([lines[0].version, lines[0].quizAnswers], [3, 'included'])
  assert.deepEqual(json(lines.filter((line) => line.s === 'quizAnswers').map((line) => line.d)), json([
    { slateId: 'two', boardId: 'main', answers: { main: all.keys } }, { slateId: 'two', boardId: 'b2', answers: { b2: single.keys } }, { slateId: 'named', boardId: 'main', answers: { main: named.keys } },
  ]))

  const to = server([])
  const { importId, report } = await importInto(to, bytes, PASSPHRASE)
  assert.deepEqual(report.skipped, [])
  assert.deepEqual([report.quizAnswers, report.quizzesWithoutAnswers, report.sections.quizAnswers], ['included', 0, { created: 3, skipped: 0 }])
  assert.equal(toFinish(report).quizzes, null)
  const moved = Object.fromEntries([...to.db.slates.rows.values()].map((slate) => [slate.options.name, slate._id]))
  const kept = createLearnKeys({ collection: to.db.learnKeys })
  assert.deepEqual((await kept.boardKeys(moved['About two'], 'main')), { keys: readQuizKey(validateWorkshop(all.workshop), all.keys), rev: 1 })
  assert.deepEqual((await kept.boardKeys(moved['About two'], 'b2')).keys, single.keys)
  assert.deepEqual((await kept.boardKeys(moved['About named'], 'main')).keys, named.keys)
  // the store takes a change after the move, as it does any
  assert.equal((await kept.set(moved['About two'], 'b2', single.keys)).rev, 2)
  // nobody reads an answer from what a slate, the report or the import's own record holds
  const answer = JSON.stringify(single.keys['k-q1'])
  for (const place of [to.db.slates, to.db.imports, to.db.importMap, to.db.snapshots]) assert.ok(!JSON.stringify([...place.rows.values()]).includes(answer))
  assert.ok(!JSON.stringify([asked, report]).includes(answer))
  // a discard takes them away
  await to.importer.discard(importId)
  assert.deepEqual([to.db.learnKeys.rows.size, to.db.slates.rows.size], [0, 0])
})

test('without a passphrase the answers are left out, and everyone is told how to get them', async () => {
  const built = buildQuizBoard({ title: 'Check', questions: [QUESTIONS.single, QUESTIONS.multi] })
  const from = server([boardSlate('quiz', built.workshop)], { quiz: { main: built.keys } })
  const { asked, bytes } = await download(from)
  assert.equal(asked.quizAnswersNote, 'Without a passphrase the file leaves out the answers of 1 quiz. To get them, export the team again with a passphrase.')
  const lines = await linesOf(bytes)
  // version 2: a server that can't read answers still takes this file
  assert.deepEqual([lines[0].version, lines[0].quizAnswers], [2, 'needs_passphrase'])
  assert.ok(!lines.some((line) => line.s === 'quizAnswers') && !JSON.stringify(lines).includes(JSON.stringify(built.keys['k-q1'])))
  const { report } = await importInto(server([]), bytes)
  assert.deepEqual([report.quizAnswers, report.quizzesWithoutAnswers, report.slates[0].quizzesWithoutAnswers], ['needs_passphrase', 1, 1])
  const finish = toFinish(report).quizzes
  assert.match(finish.line, /^1 quiz came without its answers/)
  assert.match(finish.todo, /^The file has no passphrase, [\s\S]*export that team again with a passphrase, discard this import/)
  // the writer itself never puts answers in a file anyone can read
  await assert.rejects(async () => {
    for await (const _part of writeArchive([{ t: 'doc', s: 'quizAnswers', d: { slateId: 'quiz', boardId: 'main', answers: { main: built.keys } } }], { head: { version: 3 } }));
  })
})

test('a team with no answers gets the file every server reads, and an old file still says its answers stayed', async () => {
  const slates = [boardSlate('quiz', quizBoard('single')), boardSlate('poll', catalogPreset('quick-poll', undefined, samples.catalogSamples)), boardSlate('plain', catalogPreset('now-next-later'))]
  const { asked, bytes } = await download(server(slates), PASSPHRASE)
  assert.deepEqual([asked.quizAnswers, asked.quizAnswersNote], [0, undefined])
  const [head] = await linesOf(bytes, PASSPHRASE)
  assert.deepEqual([head.version, head.quizAnswers], [2, 'none'])
  // a poll has no answers to lose, so only the quiz is counted
  const { report } = await importInto(server([]), bytes, PASSPHRASE)
  assert.deepEqual([report.quizzesWithoutAnswers, report.slates.map((slate) => slate.quizzesWithoutAnswers)], [1, [1, undefined, undefined]])
  assert.match(toFinish(report).quizzes.todo, /^The team it came from had no answer for some questions/)
  // an older server's file says nothing of answers
  const older = (await move([slates[0]])).report
  assert.equal(older.quizAnswers, undefined)
  assert.match(toFinish(older).quizzes.todo, /^The answers are still in the team it came from\. Ask an agent connected to that server/)
})

test('only the team\'s own answers go, for questions its boards still ask; results are counted and stay', async () => {
  const built = buildQuizBoard({ title: 'Check', questions: [QUESTIONS.single] })
  const theirs = { ...boardSlate('theirs', built.workshop), orgId: 'orgB0000000000001' }
  const from = server([boardSlate('ours', built.workshop), boardSlate('plain', catalogPreset('now-next-later')), theirs], {
    ours: { main: { ...built.keys, 'k-gone': { lane: 'c1' } }, b2: built.keys }, plain: { main: built.keys }, theirs: { main: built.keys },
  })
  for (const [id, slateId, state] of [['1', 'ours', 'submitted'], ['2', 'ours', 'open'], ['3', 'theirs', 'submitted']]) from.db.learnAttempts.rows.set(id, { _id: id, slateId, state })
  const { asked, bytes } = await download(from, PASSPHRASE)
  assert.deepEqual([asked.quizAnswers, asked.staysBehind], [1, { results: 1 }])
  assert.match(resultsHere(asked.staysBehind), /^Staying on this server: 1 submitted quiz result\./)
  assert.equal(resultsHere({ results: 0 }), null)
  assert.deepEqual(json((await linesOf(bytes, PASSPHRASE)).filter((line) => line.s === 'quizAnswers').map((line) => line.d)), [{ slateId: 'ours', boardId: 'main', answers: { main: json(built.keys) } }])
  // someone who is not a team admin gets no file at all
  from.db.users.rows.set('b', { _id: 'b', orgId: ORG })
  await assert.rejects(from.transfer.startExport('b'), { code: 'team_admin_required' })
})

test('answers that do not fit are left out and listed, and touch no other slate', async () => {
  const built = buildQuizBoard({ title: 'Check', questions: [QUESTIONS.single, QUESTIONS.truefalse] })
  const slates = [boardSlate('good', built.workshop), boardSlate('half', built.workshop), boardSlate('bad', built.workshop), boardSlate('broken', quizBoard('single')), boardSlate('two', built.workshop, built.workshop)]
  slates[3].creative.model.workshop.cards[0].laneId = 'nowhere'
  const to = server([])
  const mine = { _id: 'mine', rev: 1, boards: { main: { 'k-q1': { lane: 'c3' } } } }
  to.db.learnKeys.rows.set('mine', structuredClone(mine))
  const answers = (slateId, boardId, keys, name = boardId) => ({ t: 'doc', s: 'quizAnswers', d: { slateId, boardId, answers: { [name]: keys } } })
  const wrong = { lane: 'nowhere' }
  const records = async function* () {
    yield { t: 'doc', s: 'team', d: { _id: ORG, name: 'Acme' } }
    yield { t: 'doc', s: 'index', d: { slates: slates.map(({ _id: id, shareId }) => ({ id, shareId })) } }
    for (const slate of slates) yield { t: 'doc', s: 'slates', d: json(slate) }
    yield answers('good', 'main', built.keys)
    yield answers('good', 'main', { 'k-q1': wrong }) // a second time
    yield answers('half', 'main', { ...built.keys, 'k-q2': wrong })
    yield answers('bad', 'main', { 'k-q1': wrong, 'k-none': { lane: 'c1' } })
    yield answers('broken', 'main', built.keys) // its slate stayed behind
    yield answers('good', 'b7', built.keys) // no such board
    yield answers('mine', 'main', built.keys) // a slate of this server's own
    yield answers('good', 'main.$x', built.keys, 'main')
    yield answers('good', 'main', { $where: 1 })
    yield answers('two', 'main', built.keys, 'b2') // another board's name
  }
  const { report } = await importInto(to, await bytesOf(writeArchive(records(), { head: { version: 3, quizAnswers: 'included', createdAt: 'now', source: {} }, passphrase: PASSPHRASE })), PASSPHRASE)
  assert.deepEqual(report.skipped.filter((entry) => entry.section === 'quizAnswers').map(({ id, reason }) => [id, reason]), [
    ['good/main', 'duplicate'], ['half/main', 'answer_does_not_fit'], ['bad/main', 'answer_does_not_fit'], ['broken/main', 'quiz_missing'], ['good/b7', 'quiz_missing'], ['mine/main', 'quiz_missing'], ['good', 'invalid'], ['good', 'unsafe_keys'], ['two/main', 'answer_does_not_fit'],
  ])
  assert.deepEqual(report.sections.quizAnswers, { created: 2, skipped: 8 })
  assert.equal(report.quizzesWithoutAnswers, 4) // half, bad and both of two
  assert.deepEqual(to.db.learnKeys.rows.get('mine'), mine)
  const kept = [...to.db.learnKeys.rows.values()].filter((row) => row._id !== 'mine').map((row) => row.boards.main)
  assert.deepEqual(json(kept), json([built.keys, { 'k-q1': built.keys['k-q1'] }]))
  // a file that turns out damaged after its answers leaves none behind
  const cut = writeArchive((async function* () { yield* records(); throw new Error('cut') })(), { head: { version: 3, source: {} }, passphrase: PASSPHRASE })
  await assert.rejects(async () => importInto(to, await bytesOf(cut), PASSPHRASE))
  const early = await linesOf(await bytesOf(writeArchive(records(), { head: { version: 3, source: {} }, passphrase: PASSPHRASE })), PASSPHRASE)
  const before = to.db.learnKeys.rows.size
  await assert.rejects(to.importer.importArchive((async function* () { yield* early; throw new Error('the connection dropped') })(), { actorUserId: 'r0000000000000001' }), { code: 'import_failed' })
  assert.equal(to.db.learnKeys.rows.size, before)
})

test('of a record only the questions its quiz asks are read', async () => {
  const built = buildQuizBoard({ title: 'One', questions: [QUESTIONS.single] })
  const slate = boardSlate('one', built.workshop)
  const madeUp = Object.fromEntries(Array.from({ length: 80000 }, (_, i) => ['x' + i, { lane: 'c1' }]))
  const records = async function* () {
    yield { t: 'doc', s: 'team', d: { _id: ORG, name: 'Acme' } }
    yield { t: 'doc', s: 'index', d: { slates: [{ id: slate._id, shareId: slate.shareId }] } }
    yield { t: 'doc', s: 'slates', d: json(slate) }
    yield { t: 'doc', s: 'quizAnswers', d: { slateId: 'one', boardId: 'main', answers: { main: { ...madeUp, ...built.keys } } } }
  }
  const read = []
  const to = server([], {}, (board, keys) => { read.push(...Object.keys(keys)); return readQuizKey(board, keys) })
  const { report } = await importInto(to, await bytesOf(writeArchive(records(), { head: { version: 3, quizAnswers: 'included', createdAt: 'now', source: {} }, passphrase: PASSPHRASE })), PASSPHRASE)
  assert.deepEqual(read, Object.keys(built.keys))
  assert.deepEqual(json([...to.db.learnKeys.rows.values()].map((row) => row.boards.main)), json([built.keys]))
  assert.deepEqual(report.skipped.map(({ id, reason }) => [id, reason]), [['one/main', 'answer_does_not_fit']])
})

test('a server a version behind refuses the file before it writes anything, and says to update', async () => {
  const to = server([])
  const newer = writeArchive([], { head: { version: VERSION + 1, source: {} }, passphrase: PASSPHRASE })
  await assert.rejects(async () => importInto(to, await bytesOf(newer), PASSPHRASE), { code: 'version_unknown', message: UPDATE_THIS_SERVER })
  assert.deepEqual([to.db.slates.rows.size, to.db.users.rows.size, to.db.organizations.rows.size], [0, 1, 1])
})

test('the answers of every course we ship move, whatever kind of board asks', async () => {
  const slates = courseSlates()
  const { bytes } = await download(server(slates, courseAnswers), PASSPHRASE)
  const to = server([])
  const { report } = await importInto(to, bytes, PASSPHRASE)
  assert.deepEqual([report.skipped, report.quizzesWithoutAnswers], [[], 0])
  const ids = new Map([...to.db.importMap.rows.values()].filter((row) => row.section === 'slates').map((row) => [row.sourceId, row.newId]))
  const arrived = Object.fromEntries([...ids].filter(([, id]) => to.db.learnKeys.rows.has(id)).map(([source, id]) => [source, to.db.learnKeys.rows.get(id).boards]))
  assert.deepEqual(json(arrived), json(courseAnswers))
  const shapes = new Set(Object.values(courseAnswers).flatMap((boards) => Object.values(boards).flatMap((keys) => Object.values(keys).map((entry) => Object.keys(entry)[0]))))
  assert.ok(shapes.size >= 5, [...shapes].join(', '))
})

test('every graded board of every slate we make is one the answers can find', async () => {
  let graded = 0
  for (const slate of courseSlates()) {
    let rules = 0
    eachObject(slate, (item) => { if (Array.isArray(item.behaviour?.rules) && item.behaviour.rules.some((rule) => rule.kind === 'answer' && rule.questions.some((question) => question.keyRef))) rules += 1 })
    assert.equal(gradedBoards(slate).length, rules, slate._id)
    graded += rules
  }
  assert.ok(graded > 10, `${graded} graded boards`)
})

test('the steps the report gives make a moved quiz work again', async () => {
  const built = buildQuizBoard({ title: 'Check', questions: QUIZ_TYPES.map((type) => QUESTIONS[type]) })
  const slate = boardSlate('course', built.workshop)
  const { slates: [moved] } = await move([slate])
  const store = memoryDb()
  const learn = { keys: createLearnKeys({ collection: store.slates }), attempts: createLearnAttempts({ collection: store.comments }) }
  const call = (action, resource, input) => action.handler({ kind: 'person', userId: ALICE }, { shareId: resource.shareId, ...input }, { deps: { learn }, resource })
  await learn.keys.set(slate._id, 'main', built.keys)

  // before: nothing to grade against, and the learner is told so
  const early = await call(learnStartAttempt, moved, {})
  await assert.rejects(call(learnSubmit, moved, { attemptId: early.attemptId }), { code: 'no_key' })
  // 1. the answers read on the old server, 2. set on the moved quiz
  const { keys } = await call(learnGetKey, slate, {})
  assert.deepEqual((await call(learnSetKey, moved, { keys })).missing, [])
  // 3. the sentence the report gives switches the rules on, and the board is as it was before the move
  const board = moved.creative.model.workshop
  assert.equal(board.behaviour.rules.some((rule) => rule.on), false)
  const after = proposeBoardChange(validateWorkshop(board), RULES_BACK_ON).workshop
  assert.deepEqual(after.behaviour.rules.map((rule) => [rule.kind, rule.on]), built.workshop.behaviour.rules.map((rule) => [rule.kind, rule.on]))
  moved.creative.model.workshop = after
  const { attemptId, rev } = await call(learnStartAttempt, moved, {})
  await call(learnAnswer, moved, { attemptId, rev, placements: [{ cardId: built.workshop.quiz.questions[0].cards[0], laneId: keys['k-q1'].lane, index: 0 }] })
  const done = await call(learnSubmit, moved, { attemptId })
  assert.equal(done.perQuestion[0].correct, true)
})

test('"Turn the rules back on" switches on every rule of every kind of board, and says so when there is none to switch', () => {
  const boards = [...catalogList().map((entry) => catalogPreset(entry.id, undefined, samples.catalogSamples)), ...SPEC_KINDS.map((kind) => specBoard(kind, SPECS[kind])), ...EXERCISE_TEMPLATE_IDS.map((id) => buildExerciseBoard(id)), quizBoard(...QUIZ_TYPES)]
  let switched = 0, stations = 0
  for (const board of boards) {
    const off = validateWorkshop(rulesOff(board))
    if (board.lanes.some((lane) => lane.station)) {
      // the chat of a board with stations (WorkshopConversation.jsx): its rules came on, and it says so
      assert.equal(proposeDirectMapEdit(off, RULES_BACK_ON).reply, off.behaviour ? 'The rules on this board are already on.' : 'This board has no rules.', board.title)
      stations += 1
      continue
    }
    const said = proposeBoardChange(off, RULES_BACK_ON)
    if (!off.behaviour?.rules?.length) { assert.deepEqual(said, { reply: 'This board has no rules.' }, board.title); continue }
    assert.ok(said.workshop.behaviour.rules.every((rule) => rule.on), board.title)
    assert.deepEqual(said.workshop.cards, off.cards, board.title)
    assert.deepEqual(proposeBoardChange(said.workshop, RULES_BACK_ON), { reply: 'The rules on this board are already on.' }, board.title)
    switched += 1
  }
  assert.ok(stations >= 3, `${stations} boards with stations`)
  assert.ok(switched >= 20, `${switched} boards with rules`)
  const board = validateWorkshop(rulesOff(quizBoard('single')))
  for (const text of ['Turn the rules on', 'turn on the rules', 'Switch all the rules back on.', 'Please turn this board’s rules on again', 'switch rules on', 'Turn the rules back on, please']) assert.ok(proposeBoardChange(board, text)?.workshop, text)
  // off is never read as on
  for (const text of ['Turn the rules off', 'turn off the rules', 'Turn the rules']) assert.equal(proposeBoardChange(board, text)?.workshop, undefined, text)
})
