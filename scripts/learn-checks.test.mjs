// Knowledge checks (Slatebox Learn U2): a board of columns whose cards are answer chips, its answers kept apart from
// the board in the server's key store, and attempts graded on the server. Through the real registry, workshop core,
// save core, library and engine over in-memory stores (exec-test-world.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { makeExecWorld } from './exec-test-world.mjs'
import { memoryDriverCollection } from './action-test-stores.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { answerKeysOf } from '../web/app/server/learn/split.mjs'
import { createComponentDrafts } from '../web/app/server/library/component-draft.mjs'
import { buildQuizBoard, splitAnswerKeys } from '../web/app/imports/api/common/learn/quiz.mjs'
import { fingerprint, forEqualWords } from '../web/app/imports/api/common/learn/opaque-chips.mjs'
import { gradeComponent } from '../web/app/server/learn/component-answers.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { validateWorkshop, readQuizKey, gradeQuiz } = appRequire('slateboxjs/workshops/model')
appRequire('slateboxjs/workshops/behaviour')

const QUESTIONS = [
  { type: 'single', prompt: 'Who wrote the first published program?', choices: ['Babbage', 'Lovelace', 'Turing'], answer: 'Lovelace', explain: 'Ada Lovelace, 1843.' },
  { type: 'truefalse', prompt: 'ImageNet was released in 2009.', answer: true },
  { type: 'multi', prompt: 'Which are transformer models?', choices: ['BERT', 'AlexNet', 'GPT-2'], answer: ['BERT', 'GPT-2'] },
  { type: 'order', prompt: 'Earliest first.', items: ['Deep Blue', 'AlexNet', 'AlphaGo'] },
  { type: 'match', prompt: 'Match each lab to its model.', targets: ['OpenAI', 'Google'], pairs: [{ item: 'GPT-3', target: 'OpenAI' }, { item: 'BERT', target: 'Google' }] },
]
// What would give an answer away if it ever reached a learner: an answer's own fields.
const LEAK = /"(?:lane|pairs|order|key)":|"lanes":\["c1","c3"\]/

// ---- the shared parts ---------------------------------------------------------------------------

test('buildQuizBoard: a board the engine reads, with an answer rule that holds no answer, and its key apart', () => {
  const { workshop, keys } = buildQuizBoard({ title: 'AI moments', questions: QUESTIONS })
  const board = validateWorkshop(structuredClone(workshop))
  assert.equal(board.quiz.questions.length, 5)
  assert.equal(board.behaviour.rules[0].kind, 'answer')
  assert.doesNotMatch(JSON.stringify(board), LEAK)
  assert.deepEqual(readQuizKey(board, keys), keys)
  assert.deepEqual(keys['k-q1'], { lane: 'c2' })
  assert.deepEqual(keys['k-q3'], { lanes: ['c1', 'c3'] })
  // The key lists an order question's chips first to last.
  const order = board.quiz.questions[3]
  assert.deepEqual([...order.cards].sort(), [...keys['k-q4'].order].sort())
  // Right answers grade right; nothing placed grades low.
  const all = [{ cardId: 'q1-answer', laneId: 'c2', index: 0 }, { cardId: 'q2-answer', laneId: 'c1', index: 0 },
    { cardId: 'q3-pick1', laneId: 'c1', index: 0 }, { cardId: 'q3-pick2', laneId: 'c3', index: 0 },
    ...keys['k-q4'].order.map((cardId, i) => ({ cardId, laneId: 'c' + (i + 1), index: 0 })),
    ...Object.entries(keys['k-q5'].pairs).map(([cardId, laneId]) => ({ cardId, laneId, index: 0 }))]
  const grade = gradeQuiz(board, all, keys)
  assert.equal(grade.score, grade.max)
  assert.throws(() => buildQuizBoard({ questions: [{ type: 'single', prompt: 'x?', choices: ['a', 'b'], answer: 'c' }] }), /one of its choices/)
  assert.throws(() => buildQuizBoard({ questions: [{ type: 'essay', prompt: 'x?' }] }), /single, multi/)
})

test('a chip of an order or match question says nothing of the answer: not by its id, nor by its place in the tray', () => {
  // the same words asked in every order: what a reader sees of the board is the same board each time
  const orders = (list) => (list.length < 2 ? [list] : list.flatMap((one, i) => orders(list.toSpliced(i, 1)).map((rest) => [one, ...rest])))
  const seen = (question) => { const { workshop } = buildQuizBoard({ title: 'Check', questions: [question] }); return JSON.stringify([workshop.cards, workshop.quiz.questions[0].cards]) }
  const items = ['Deep Blue', 'AlexNet', 'AlphaGo', 'GPT-3'], targets = ['OpenAI', 'Google']
  assert.equal(new Set(orders(items).map((order) => seen({ type: 'order', prompt: 'Earliest first.', items: order }))).size, 1, 'order')
  const pairs = orders(items.map((item, i) => ({ item, target: targets[i % 2] })))
  assert.equal(new Set(pairs.map((order) => seen({ type: 'match', prompt: 'Match each.', targets, pairs: order }))).size, 1, 'match')
  // and its key still grades it
  const { workshop, keys } = buildQuizBoard({ title: 'Check', questions: [{ type: 'order', prompt: 'Earliest first.', items }, { type: 'match', prompt: 'Match each.', targets, pairs: pairs[0] }] })
  const board = validateWorkshop(structuredClone(workshop)), label = new Map(board.cards.map((card) => [card.id, card.label]))
  assert.deepEqual(keys['k-q1'].order.map((id) => label.get(id)), items)
  assert.deepEqual(Object.entries(keys['k-q2'].pairs).map(([id, lane]) => [label.get(id), lane]).sort(), [['AlexNet', 'c2'], ['AlphaGo', 'c1'], ['Deep Blue', 'c1'], ['GPT-3', 'c2']])
  const right = [...keys['k-q1'].order.map((cardId, i) => ({ cardId, laneId: 'c' + (i + 1), index: 0 })), ...Object.entries(keys['k-q2'].pairs).map(([cardId, laneId]) => ({ cardId, laneId, index: 0 }))]
  const grade = gradeQuiz(board, right, readQuizKey(board, keys))
  assert.equal(grade.score, grade.max)
  const swapped = right.map((one, i) => (i < 2 ? { ...one, laneId: right[1 - i].laneId } : one))
  assert.ok(gradeQuiz(board, swapped, readQuizKey(board, keys)).score < grade.max)
  // two chips of the same words stay two chips
  const twice = buildQuizBoard({ title: 'Check', questions: [{ type: 'match', prompt: 'Match each.', targets, pairs: [{ item: 'Lab', target: 'OpenAI' }, { item: 'Lab', target: 'Google' }] }] })
  assert.equal(new Set(twice.workshop.cards.map((card) => card.id)).size, 2)
  assert.deepEqual(Object.values(twice.keys['k-q1'].pairs).sort(), ['c1', 'c2'])
  // whose names do not say either which of the two goes where
  // (an order question names each of its items once, so only a match question can have two)
  const same = { type: 'match', prompt: 'Match each.', targets, pairs: [{ item: 'Lab', target: 'OpenAI' }, { item: 'Lab', target: 'Google' }] }
  const firsts = new Set(Array.from({ length: 64 }, () => { const { pairs } = buildQuizBoard({ title: 'Check', questions: [same] }).keys['k-q1']; return pairs[Object.keys(pairs).sort()[0]] }))
  assert.deepEqual([...firsts].sort(), ['c1', 'c2'])
})

test('chips that are numbered or dated lie in the tray in no order: the right one comes up as often as by chance', () => {
  const trays = (sets) => sets.map((items) => {
    const { workshop, keys } = buildQuizBoard({ title: 'Check', questions: [{ type: 'order', prompt: 'In turn.', items }] })
    const label = new Map(workshop.cards.map((card) => [card.id, card.label])), lies = workshop.cards.map((card) => card.label)
    assert.deepEqual(keys['k-q1'].order.map((id) => label.get(id)), items, 'and its key has them in turn')
    // (looked at whole: a fingerprint may hold any two digits by chance)
    for (const [id, words] of label) assert.equal(id, `q1-${fingerprint(`order:${words.toLowerCase()}`)}`, 'an id is the question\'s name and a fingerprint of the words, nothing else')
    return { right: lies.every((words, i) => words === items[i]), turned: lies.every((words, i) => words === items[items.length - 1 - i]) }
  })
  const many = (make) => trays(Array.from({ length: 300 }, (_, i) => make(i + 1))), of = (all, way) => all.filter((one) => one[way]).length / all.length
  const steps = ['Mix', 'Bake', 'Cool', 'Serve', 'Chop', 'Fry', 'Rest']
  const four = {
    steps: many((n) => [0, 1, 2, 3].map((k) => `Step ${n + k}`)), years: many((n) => [0, 7, 15, 31].map((k) => String(1600 + n + k))),
    dates: many((n) => [1, 2, 3, 4].map((k) => `${1700 + n}-0${k}-15`)), numbered: many((n) => [1, 2, 3, 4].map((k) => `${k}. ${steps[(n * k) % 7]} ${n}`)),
  }
  // (by chance 1 in 24, and 1 in 2 for two chips)
  for (const [kind, all] of Object.entries(four)) for (const way of ['right', 'turned']) assert.ok(of(all, way) < 0.1, `${kind}, ${way}: ${of(all, way)}`)
  const two = of(many((n) => [String(1600 + n), String(1625 + n)]), 'right')
  assert.ok(two > 0.35 && two < 0.65, `two years: ${two}`)
})

test('splitAnswerKeys takes the answers out of add_rule and set_rule, and leaves everything else alone', () => {
  const edits = [
    { kind: 'add_rule', rule: { kind: 'answer', questions: [{ qid: 'q1', type: 'single', key: { lane: 'c2' } }, { qid: 'q2', type: 'truefalse', keyRef: 'mine', key: { lane: 'c1' } }] } },
    { kind: 'set_rule', rule: 'rule-1', questions: [{ qid: 'q3', type: 'multi', keyRef: 'k3', key: { lanes: ['c1'] } }] },
    { kind: 'move_card', card: { id: 'x' }, lane: { id: 'c1' } },
  ]
  const before = JSON.stringify(edits)
  const { edits: clean, keys } = splitAnswerKeys(edits)
  assert.equal(JSON.stringify(edits), before, 'nothing changed in place')
  assert.deepEqual(keys, { 'k-q1': { lane: 'c2' }, mine: { lane: 'c1' }, k3: { lanes: ['c1'] } })
  assert.deepEqual(clean[0].rule.questions, [{ qid: 'q1', type: 'single', keyRef: 'k-q1' }, { qid: 'q2', type: 'truefalse', keyRef: 'mine' }])
  assert.deepEqual(clean[1].questions, [{ qid: 'q3', type: 'multi', keyRef: 'k3' }])
  assert.equal(clean[2], edits[2])
  assert.doesNotMatch(JSON.stringify(clean), /"key"/)
})

// ---- the stores ---------------------------------------------------------------------------------

test('attempts: one open attempt per person, even when two starts race; a retry is attempt n + 1; the rate holds', async () => {
  let t = 0
  const store = createLearnAttempts({ collection: memoryDriverCollection(), now: () => t, rate: { count: 6, windowMs: 60_000 } })
  const slate = { _id: 's1', shareId: 'demo' }
  const ada = { userId: 'ada', guestId: null, key: 'user:ada' }
  const [a, b] = await Promise.all([store.start(slate, 'main', ada), store.start(slate, 'main', ada)])
  assert.equal(a._id, b._id)
  assert.equal(a.n, 1)
  await store.submit(slate, ada, { attemptId: a._id, boardId: 'main' }, async () => ({ score: 1, max: 2, perQuestion: [], keyRev: 1 }))
  const again = await store.submit(slate, ada, { attemptId: a._id, boardId: 'main' }, async () => { throw new Error('graded twice') })
  assert.equal(again.again, true)
  const next = await store.start(slate, 'main', ada)
  assert.equal(next.n, 2)
  assert.notEqual(next._id, a._id)
  await assert.rejects(store.answer(slate, ada, { attemptId: next._id, boardId: 'main', placements: [], rev: 7 }), { code: 'stale' })
  await assert.rejects(store.start(slate, 'main', ada), (e) => e.status === 429 && e.code === 'rate_limited')
  await store.start(slate, 'main', { userId: 'ben', guestId: null, key: 'user:ben' })
  t += 60_000
  assert.equal((await store.start(slate, 'main', ada))._id, next._id)
  await assert.rejects(store.answer(slate, { userId: 'ben', guestId: null, key: 'user:ben' }, { attemptId: next._id, boardId: 'main', placements: [], rev: 1 }), { code: 'not_found' })
})

test('the key store merges by keyRef, takes one away with null, and counts its revision', async () => {
  const keys = createLearnKeys({ collection: memoryDriverCollection() })
  assert.deepEqual(await keys.boardKeys('s1', 'main'), { keys: {}, rev: 0 })
  await keys.set('s1', 'main', { a: { lane: 'c1' }, b: { lane: 'c2' } })
  const after = await keys.set('s1', 'main', { b: null, c: { lanes: ['c1'] } })
  assert.deepEqual(after, { keys: { a: { lane: 'c1' }, c: { lanes: ['c1'] } }, rev: 2 })
  assert.deepEqual((await keys.boardKeys('s1', 'b2')).keys, {})
})

// ---- the actions --------------------------------------------------------------------------------

// The workshop slate (slate-4, owner's) becomes a public knowledge check: anyone reads it, only its owner edits.
function world() {
  const w = makeExecWorld()
  const slate = w.slates.find((item) => item.shareId === 'workshop')
  const { workshop } = buildQuizBoard({ title: 'AI moments', questions: QUESTIONS })
  // The board arrives without its answer rule: the tests add it the way chat and exec do.
  delete workshop.behaviour
  slate.creative.model.workshop = workshop
  slate.options.isPublic = true
  delete slate.options.isPrivate
  w.deps.learn = { keys: createLearnKeys({ collection: memoryDriverCollection() }), attempts: createLearnAttempts({ collection: memoryDriverCollection() }) }
  w.deps.resolveSlateForUser = async (shareId, userId) => {
    const found = w.slates.find((item) => item.shareId === shareId)
    if (!found) return null
    const own = found.userId === userId
    return { slate: structuredClone(found), canRead: own || found.options?.isPublic === true, canEdit: own }
  }
  const run = (principal, id, input, options) => w.registry.run(principal, id, { shareId: 'workshop', ...input }, options).then((r) => r.body)
  const person = (userId) => ({ kind: 'person', userId, tokenId: null, scopes: ['slates:read', 'slates:write'] })
  return { w, slate: () => w.slates.find((item) => item.shareId === 'workshop'), run, person }
}

const answerRule = {
  kind: 'answer',
  questions: [
    { qid: 'q1', type: 'single', explain: 'Ada Lovelace, 1843.', key: { lane: 'c2' } },
    { qid: 'q2', type: 'truefalse', key: { lane: 'c1' } },
    { qid: 'q3', type: 'multi', key: { lanes: ['c1', 'c3'] } },
  ],
}
async function addRuleByChat(t, w, agent, rule = answerRule) {
  const revision = t.slate().creative.revision
  return t.run(agent, 'slates.applyOperations', { plan: { message: 'Grade the check', operations: [{ kind: 'workshop_edits', expectedRevision: revision, edits: [{ kind: 'add_rule', rule }] }] } }, { idempotencyKey: 'rule-' + revision })
}

test('chat and exec: an answer rule\'s keys go to the key store, and the board never holds them', async () => {
  const t = world()
  const owner = await t.w.principalFor(['slates:read', 'slates:write'], 'owner')
  const saved = await addRuleByChat(t, t.w, owner)
  assert.equal(saved.ok, true)
  const board = t.slate().creative.model.workshop
  assert.deepEqual(board.behaviour.rules[0].questions.map((q) => q.keyRef), ['k-q1', 'k-q2', 'k-q3'])
  assert.doesNotMatch(JSON.stringify(t.slate()), LEAK, 'the stored slate holds no answer')
  assert.doesNotMatch(JSON.stringify(saved), LEAK, 'nor does the edit\'s answer')
  assert.deepEqual((await t.w.deps.learn.keys.boardKeys('slate-4', 'main')).keys, { 'k-q1': { lane: 'c2' }, 'k-q2': { lane: 'c1' }, 'k-q3': { lanes: ['c1', 'c3'] } })
  // set_rule reshapes the check from chat: a new explanation and a new answer for question 1.
  const rev = t.slate().creative.revision
  await t.run(owner, 'slates.applyOperations', { plan: { message: 'Change q1', operations: [{ kind: 'workshop_edits', expectedRevision: rev, edits: [
    { kind: 'set_rule', rule: 'rule-1', questions: [{ qid: 'q1', type: 'single', explain: 'She published it.', key: { lane: 'c3' } }, { qid: 'q2', type: 'truefalse', keyRef: 'k-q2' }, { qid: 'q3', type: 'multi', keyRef: 'k-q3' }] }] }] } }, { idempotencyKey: 'set-rule' })
  assert.deepEqual((await t.w.deps.learn.keys.boardKeys('slate-4', 'main')).keys['k-q1'], { lane: 'c3' })
  assert.equal(t.slate().creative.model.workshop.behaviour.rules[0].questions[0].explain, 'She published it.')
  assert.doesNotMatch(JSON.stringify(t.slate()), LEAK)
  // An answer that does not fit its question is refused before anything is saved.
  const before = t.slate().creative.revision
  await assert.rejects(t.run(owner, 'slates.applyOperations', { plan: { message: 'Bad', operations: [{ kind: 'workshop_edits', expectedRevision: before, edits: [
    { kind: 'set_rule', rule: 'rule-1', questions: [{ qid: 'q2', type: 'truefalse', key: { lane: 'c4' } }] }] }] } }, { idempotencyKey: 'bad' }), (e) => e.status === 422 && e.code === 'invalid_key')
  assert.equal(t.slate().creative.revision, before)
  // A preview keeps nothing.
  await t.run(owner, 'slates.applyOperations', { mode: 'preview', plan: { message: 'Peek', operations: [{ kind: 'workshop_edits', expectedRevision: before, edits: [
    { kind: 'set_rule', rule: 'rule-1', questions: [{ qid: 'q1', type: 'single', key: { lane: 'c1' } }] }] }] } })
  assert.deepEqual((await t.w.deps.learn.keys.boardKeys('slate-4', 'main')).keys['k-q1'], { lane: 'c3' })
  // The engine refuses a board that carries an answer, whatever the door: a whole save can't put one there either.
  const leaky = structuredClone(t.slate().creative.model.workshop)
  leaky.behaviour.rules[0].questions[0].key = { lane: 'c2' }
  assert.throws(() => validateWorkshop(leaky), /kept apart from the board/)
  // The pure split refuses an answer that names another question's chip.
  assert.throws(() => answerKeysOf(t.slate().creative.model.workshop, [{ kind: 'set_rule', rule: 'rule-1', questions: [{ qid: 'q1', type: 'single', key: { lane: 'nope' } }] }]), { code: 'invalid_key' })
})

test('the key store: only people who can edit read or change the answers', async () => {
  const t = world()
  const owner = await t.w.principalFor(['slates:read', 'slates:write'], 'owner')
  await addRuleByChat(t, t.w, owner)
  const other = await t.w.principalFor(['slates:read', 'slates:write'], 'other')
  const readOnly = await t.w.principalFor(['slates:read'], 'owner')
  const got = await t.run(owner, 'learn.getKey', {})
  assert.deepEqual(got.missing, [])
  assert.deepEqual(got.keys['k-q2'], { lane: 'c1' })
  assert.equal((await t.run(t.person('owner'), 'learn.getKey', {})).keys['k-q1'].lane, 'c2')
  for (const who of [other, t.person('other'), { kind: 'guest', userId: 'g1', tokenId: null, scopes: ['slates:read', 'slates:write'] }]) {
    await assert.rejects(t.run(who, 'learn.getKey', {}), (e) => e.status === 403 && e.code === 'edit_role_required', who.kind)
    await assert.rejects(t.run(who, 'learn.setKey', { keys: { 'k-q1': { lane: 'c1' } } }), (e) => e.status === 403, who.kind)
  }
  await assert.rejects(t.run(readOnly, 'learn.getKey', {}), (e) => e.code === 'insufficient_scope')
  const set = await t.run(owner, 'learn.setKey', { keys: { 'k-q1': { lane: 'c1' }, 'k-q3': null } })
  assert.deepEqual(set.missing, ['k-q3'])
  assert.doesNotMatch(JSON.stringify(set), LEAK, 'setKey answers keyRefs, never the answers')
  await assert.rejects(t.run(owner, 'learn.setKey', { keys: { 'k-q2': { lane: 'c3' } } }), (e) => e.status === 400 && /own columns/.test(e.message))
  await assert.rejects(t.run(owner, 'learn.setKey', { keys: { nope: { lane: 'c1' } } }), (e) => e.status === 400)
})

test('a learner\'s attempt: private placements, graded on the server, marks and sentences, then try again', async () => {
  const t = world()
  const owner = await t.w.principalFor(['slates:read', 'slates:write'], 'owner')
  await addRuleByChat(t, t.w, owner)
  const ben = t.person('other')
  const started = await t.run(ben, 'learn.startAttempt', {})
  assert.deepEqual([started.n, started.state, started.via, started.rev], [1, 'open', 'app', 1])
  assert.equal((await t.run(ben, 'learn.startAttempt', {})).attemptId, started.attemptId, 'one open attempt per person')
  await assert.rejects(t.run(ben, 'learn.answer', { attemptId: started.attemptId, rev: 1, placements: [{ cardId: 'q2-answer', laneId: 'c4' }] }), (e) => e.status === 400 && /question 2/.test(e.message))
  const answered = await t.run(ben, 'learn.answer', { attemptId: started.attemptId, rev: 1, placements: [{ cardId: 'q1-answer', laneId: 'c1', index: 0 }, { cardId: 'q2-answer', laneId: 'c1', index: 0 }, { cardId: 'q3-pick1', laneId: 'c1', index: 0 }] })
  assert.equal(answered.rev, 2)
  await assert.rejects(t.run(ben, 'learn.answer', { attemptId: started.attemptId, rev: 1, placements: [] }), (e) => e.code === 'stale')
  // The board everyone sees did not move, and nobody else reads Ben's placements.
  assert.ok(t.slate().creative.model.workshop.cards.every((card) => card.laneId === 'answers'))
  await assert.rejects(t.run(t.person('owner'), 'learn.answer', { attemptId: started.attemptId, rev: 2, placements: [] }), (e) => e.status === 404)
  const everyone = await t.run(t.person('owner'), 'learn.attempts', { everyone: true })
  assert.equal(everyone.everyone.length, 1)
  assert.equal('placements' in everyone.everyone[0], false)
  await assert.rejects(t.run(ben, 'learn.attempts', { everyone: true }), (e) => e.status === 403)
  const result = await t.run(ben, 'learn.submit', { attemptId: started.attemptId })
  assert.equal(result.state, 'submitted')
  // q1 wrong (0/1), q2 right (1/1), q3 BERT chosen, GPT-2 not, AlexNet left (2/3).
  assert.equal(result.scoreText, '3 of 5')
  assert.deepEqual(result.perQuestion.map((q) => [q.qid, q.points, q.correct]), [['q1', 0, false], ['q2', 1, true], ['q3', 2, false]])
  assert.equal(result.perQuestion[0].sentence, 'Question 1: not quite. Ada Lovelace, 1843.')
  assert.deepEqual(result.perQuestion[0].marks, { 'q1-answer': false })
  assert.doesNotMatch(JSON.stringify(result), LEAK, 'the result never carries the answers')
  assert.equal(result.retry, true)
  assert.equal((await t.run(ben, 'learn.submit', { attemptId: started.attemptId })).scoreText, '3 of 5', 'submitting again answers the same result')
  const retry = await t.run(ben, 'learn.startAttempt', {})
  assert.equal(retry.n, 2)
  assert.deepEqual(retry.placements, [])
  assert.deepEqual((await t.run(ben, 'learn.attempts', {})).attempts.map((a) => [a.n, a.state]), [[1, 'submitted'], [2, 'open']])
})

test('two chips of the same words are graded alike: whichever lies in which of their columns, the answer is right', async () => {
  const targets = ['X', 'Y', 'Z'], pairs = [{ item: 'Lab', target: 'X' }, { item: 'Lab', target: 'Y' }, { item: 'Firm', target: 'Z' }]
  const { workshop, keys } = buildQuizBoard({ title: 'Check', questions: [{ type: 'match', prompt: 'Match each.', targets, pairs }] })
  const [one, two] = workshop.cards.filter((card) => card.label === 'Lab').map((card) => card.id), firm = workshop.cards.find((card) => card.label === 'Firm').id
  // where the two of the same words and the third lie → the points, and the marks of the two
  const plays = [
    [['c1', 'c2', 'c3'], 3, [true, true]], [['c2', 'c1', 'c3'], 3, [true, true]],
    [['c1', 'c1', 'c3'], 2, [true, false]], [['c3', 'c1', 'c2'], 1, [false, true]], [['c3', 'c3', 'c1'], 0, [false, false]], [[null, 'c1', 'c3'], 2, [undefined, true]], [['c2', null, 'c3'], 2, [true, undefined]],
  ]
  const placed = (lanes) => [one, two, firm].flatMap((cardId, i) => (lanes[i] ? [{ cardId, laneId: lanes[i], index: 0 }] : []))
  const t = world(), { w } = t, slate = t.slate()
  slate.creative.model.workshop = workshop
  await w.deps.learn.keys.set(slate._id, 'main', keys)
  const ben = t.person('ben')
  for (const [lanes, score, marks] of plays) {
    const started = await t.run(ben, 'learn.startAttempt', {})
    await t.run(ben, 'learn.answer', { attemptId: started.attemptId, rev: started.rev, placements: placed(lanes) })
    const done = await t.run(ben, 'learn.submit', { attemptId: started.attemptId })
    assert.deepEqual([done.score, done.max, done.perQuestion[0].marks[one], done.perQuestion[0].marks[two]], [score, 3, ...marks], `on a slate: ${lanes}`)
    // and in a course: an era check's board
    const inCourse = gradeComponent({ kind: 'eraCheck', graded: true, model: workshop, keys }, { placements: placed(lanes) }, { quiz: gradeQuiz })
    assert.deepEqual([inCourse.score, inCourse.perQuestion[0].marks[one], inCourse.perQuestion[0].marks[two]], [score, ...marks], `in a course: ${lanes}`)
  }
  // chips that only look alike in part keep their own answers
  const other = structuredClone(workshop)
  other.cards.find((card) => card.id === two).label = 'lab'
  const swapped = forEqualWords(other, keys, placed([keys['k-q1'].pairs[two], keys['k-q1'].pairs[one], 'c3']))
  assert.equal(gradeQuiz(other, placed([keys['k-q1'].pairs[two], keys['k-q1'].pairs[one], 'c3']), swapped).score, 1)
})

test('an agent submits over MCP: marks and sentences come back, and the attempt is marked as an agent\'s', async () => {
  const t = world()
  const owner = await t.w.principalFor(['slates:read', 'slates:write'], 'owner')
  await addRuleByChat(t, t.w, owner)
  const agent = await t.w.principalFor(['slates:read'], 'other')
  const started = await t.run(agent, 'learn.startAttempt', {})
  await t.run(agent, 'learn.answer', { attemptId: started.attemptId, rev: started.rev, placements: [{ cardId: 'q1-answer', laneId: 'c2' }] })
  const result = await t.run(agent, 'learn.submit', { attemptId: started.attemptId })
  assert.equal(result.via, 'agent')
  assert.equal(result.perQuestion[0].correct, true)
  assert.equal(result.perQuestion[0].sentence, 'Question 1: right. Ada Lovelace, 1843.')
  assert.deepEqual(result.perQuestion[0].marks, { 'q1-answer': true })
  // A person's attempt an agent then answers is an agent's too.
  const ben = t.person('other')
  const mine = await t.run(ben, 'learn.startAttempt', {})
  assert.equal(mine.via, 'app')
  assert.equal((await t.run(agent, 'learn.answer', { attemptId: mine.attemptId, rev: mine.rev, placements: [] })).via, 'agent')
  // The typed tools are in the generated MCP tool list.
  const tools = JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/exec-tool.json', import.meta.url), 'utf8'))
  const names = JSON.stringify(tools)
  for (const name of ['start_check_attempt', 'answer_check', 'submit_check', 'list_check_attempts', 'set_check_key', 'get_check_key']) assert.match(names, new RegExp('"' + name + '"'), name)
})

test('submitting a check with an answer missing is refused, not graded wrong', async () => {
  const t = world()
  const owner = await t.w.principalFor(['slates:read', 'slates:write'], 'owner')
  await addRuleByChat(t, t.w, owner)
  await t.run(owner, 'learn.setKey', { keys: { 'k-q3': null } })
  const ben = t.person('other')
  const started = await t.run(ben, 'learn.startAttempt', {})
  await assert.rejects(t.run(ben, 'learn.submit', { attemptId: started.attemptId }), (e) => e.status === 409 && e.code === 'no_key')
  assert.equal((await t.run(ben, 'learn.attempts', {})).attempts[0].state, 'open')
})

test('no learner-reachable payload carries an answer: the slate, slates.get, the library draft and its listing', async () => {
  const t = world()
  const owner = await t.w.principalFor(['slates:read', 'slates:write'], 'owner')
  await addRuleByChat(t, t.w, owner)
  await t.run(owner, 'learn.setKey', { keys: { 'k-q1': { lane: 'c2' } } })
  const reader = await t.w.principalFor(['slates:read'], 'other')
  const read = await t.run(reader, 'slates.get', { include: 'full', drawn: true })
  assert.ok(JSON.stringify(read).includes('"quiz"'), 'the check itself is readable')
  assert.doesNotMatch(JSON.stringify(read), LEAK)
  assert.doesNotMatch(JSON.stringify(t.slate()), LEAK, 'the stored slate (what the live document, exports, versions and snapshots are made from)')
  // smartComponents.draft kind quiz: the agent's questions become a board on a new builder slate, the answers the store's.
  const stored = []
  t.w.deps.componentDrafts = createComponentDrafts({
    draft: async () => { throw new Error('a quiz is not drafted') },
    library: t.w.deps.library,
    saveKeys: async ({ shareId, boardId, keys }) => {
      const slate = t.w.slates.find((item) => item.shareId === shareId)
      stored.push(shareId)
      await t.w.deps.learn.keys.set(slate._id, boardId, keys)
    },
  })
  await t.w.libraryReady
  const call = (principal, id, input) => t.w.registry.run(principal, id, input).then((r) => r.body)
  const made = await call(owner, 'smartComponents.draft', { kind: 'quiz', description: 'A check on the key moments of AI, 2010 to 2026.', questions: QUESTIONS, grading: 'graded' })
  assert.equal(made.kind, 'quiz')
  assert.equal(made.outline.questions, 5)
  assert.deepEqual(stored, [made.shareId])
  const builder = t.w.slates.find((item) => item.shareId === made.shareId)
  assert.equal(builder.creative.model.workshop.quiz.mode, 'graded')
  assert.doesNotMatch(JSON.stringify(builder), LEAK)
  const keys = (await t.w.deps.learn.keys.boardKeys(builder._id, made.boardId)).keys
  assert.deepEqual(Object.keys(keys).sort(), ['k-q1', 'k-q2', 'k-q3', 'k-q4', 'k-q5'])
  // Kept in the library (private to its author), its listing and its board carry no answer either.
  const draft = await t.run(owner, 'library.saveDraft', { shareId: made.shareId, title: 'AI moments check', summary: 'Key moments of AI, 2010 to 2026, as a knowledge check.' })
  assert.ok(draft.itemId)
  const item = await call(owner, 'library.get', { itemId: draft.itemId })
  assert.ok(JSON.stringify(item).includes('"quiz"'), 'the library carries the check')
  assert.doesNotMatch(JSON.stringify(item), LEAK)
  await assert.rejects(call(owner, 'smartComponents.draft', { kind: 'component', description: 'A board of lanes for planning.', questions: QUESTIONS }), (e) => e.status === 400)
})
