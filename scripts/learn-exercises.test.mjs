// Group exercises as lessons (Slatebox Learn U5b): an exercise step drafted and kept as a board, run by its facilitator
// with injects kept on the server until revealed, private rounds, a dot vote and the timer; participants credited when
// it ends only when they joined and took part; the move log's `by`. Through the real registry, stores, slate save core
// and engine over in-memory stores (scripts/learn-build-world.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { learnWorld, toolAnswer, OUTLINE } from './learn-build-world.mjs'
import { buildExerciseBoard, creditOf, sessionView, EXERCISE_TEMPLATE_IDS, roleCards } from '../web/app/imports/api/common/learn/exercises.mjs'
import { createVoting } from '../web/app/server/voting/core.mjs'
import { createIdeas } from '../web/app/server/ideas/core.mjs'
import { createLearnSessions, contributionsOf, ideaCounts, voteCounts } from '../web/app/server/learn/sessions.mjs'
import { moveAnnotation, moveCountsSince } from '../web/app/server/workshop-move-log.mjs'
import { fakeCollection } from './project-test-stores.mjs'

test('a room joining, proposing and voting together keeps every response across two servers', async () => {
  const slate = { _id: 'live', shareId: 'shared' }
  const facilitator = { userId: 'host' }
  const people = Array.from({ length: 24 }, (_, i) => ({ userId: 'user' + i }))
  const stores = [createLearnSessions, createIdeas, createVoting].map(make => {
    const collection = fakeCollection()
    // The stores have separate queues. Both can read the same revision before either writes.
    const find = collection.findOne.bind(collection)
    collection.findOne = async query => {
      const doc = await find(query)
      await new Promise(resolve => setImmediate(resolve))
      return doc
    }
    return [make({ collection }), make({ collection })]
  })
  const [sessions, ideas, votes] = stores
  const roles = ['Lead', 'Coordinator', 'Recorder']
  const { session } = await sessions[0].open({ slate, projectId: 'project', stepId: 'tabletop',
    format: 'incident-tabletop', teamDrill: true, roles, facilitatorId: facilitator.userId })
  const together = async (name, pair, fn) => {
    const attempts = await Promise.allSettled(people.map((person, i) => fn(pair[i % pair.length], person)))
    assert.deepEqual(attempts.filter(a => a.status === 'rejected').map(a => a.reason.code), [], name)
  }
  await together('join', sessions, (server, person) => server.join(session._id, person))
  const joined = await sessions[0].get(session._id)
  assert.equal(Object.keys(joined.participants).length, people.length)
  assert.deepEqual(Object.values(joined.roles), roles)
  await ideas[0].start(slate, facilitator, { prompt: 'Next step?', teamDrill: true })
  await together('ideas', ideas, (server, person) => server.add(slate, person, { text: 'Response from ' + person.userId }))
  const expected = Object.fromEntries(people.map(p => [p.userId, 1]))
  assert.deepEqual(ideaCounts((await ideas[1].read(slate._id)).round), expected)
  await votes[0].start(slate, facilitator, { teamDrill: true, budget: 1, perNote: 1 })
  await together('votes', votes, (server, person) => server.cast(slate, person, 'response'))
  assert.deepEqual(voteCounts((await votes[1].read(slate._id)).round), expected)
})

test('a vote racing successive revisions from another server keeps every earlier ballot', async () => {
  const collection = fakeCollection()
  const other = createVoting({ collection })
  const slate = { _id: 'race', shareId: 'same' }
  await other.start(slate, { userId: 'host' }, { budget: 1, teamDrill: true })
  let interleaved = 0
  const voting = createVoting({ collection: {
    findOne: filter => collection.findOne(filter),
    async updateOne(filter, change) {
      // Each intervening vote invalidates the exact revision this writer just read.
      if (interleaved < 8) await other.cast(slate, { userId: 'other' + interleaved++ }, 'response')
      return collection.updateOne(filter, change)
    },
  } })
  await voting.cast(slate, { userId: 'last' }, 'response')
  const persisted = voteCounts((await other.read(slate._id)).round)
  assert.equal(persisted.last, 1)
  assert.equal(Object.keys(persisted).length, 9)
  for (let i = 0; i < 8; i++) assert.equal(persisted['other' + i], 1)
})

test('a slow vote on one slate leaves another slate free, and a failed vote lets the next one through', async () => {
  const collection = fakeCollection()
  const voting = createVoting({ collection })
  const a = { _id: 'a', shareId: 'a' }, b = { _id: 'b', shareId: 'b' }, host = { userId: 'host' }
  for (const slate of [a, b]) await voting.start(slate, host, {})
  const { promise: held, resolve: resume } = Promise.withResolvers()
  const { promise: started, resolve: signal } = Promise.withResolvers()
  const find = collection.findOne.bind(collection)
  collection.findOne = async q => {
    if (q._id === 'a') { signal(); await held }
    return find(q)
  }
  const bad = assert.rejects(voting.cast(a, host, 'gone', { noteExists: false }), { status: 404, code: 'not_found' })
  await started
  const next = voting.cast(a, host, 'one')
  try {
    assert.deepEqual(voteCounts((await voting.cast(b, host, 'two')).round), { host: 1 })
  } finally { resume() }
  await bad
  assert.deepEqual(voteCounts((await next).round), { host: 1 })
})

const INJECTS = ['A video of the CEO asks finance to wire money today.', 'The video is spreading on social media.']

test('the templates are boards of plain data the engine accepts; role cards; credit needs joining and taking part', async () => {
  const { createRequire } = await import('node:module')
  const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
  const { validateWorkshop } = appRequire('slateboxjs/workshops/model')
  appRequire('slateboxjs/workshops/behaviour')
  for (const id of EXERCISE_TEMPLATE_IDS) assert.doesNotThrow(() => validateWorkshop(structuredClone(buildExerciseBoard(id))), id)
  const board = buildExerciseBoard('incident-tabletop', { roles: ['Lead', 'Comms'] })
  assert.deepEqual(board.lanes.map((l) => l.label), ['Injects and roles', 'Detect', 'Contain', 'Communicate', 'Recover'])
  assert.deepEqual(roleCards(board), [{ cardId: 'role-1', name: 'Lead' }, { cardId: 'role-2', name: 'Comms' }])
  assert.ok(board.behaviour.rules.every((rule) => rule.kind === 'capacity'), 'its rules are data')
  assert.equal(creditOf({ joinedAt: new Date(), contributions: { ideas: 0, votes: 0, moves: 0 } }), false, 'joined, did nothing')
  assert.equal(creditOf({ contributions: { ideas: 3 } }), false, 'never joined')
  assert.equal(creditOf({ joinedAt: new Date(), contributions: { moves: 1 } }), true)
  // counts per round: reading a round again replaces its counts, never adds them twice (sessions.tally keeps only the
  // rounds the run started itself: see the tabletop test)
  const session = { ideaRounds: { r1: { ben: 2 }, r2: { ben: 1, cy: 1 } }, voteRounds: { v1: { ben: 3 } }, moves: { dee: 2 } }
  assert.deepEqual(contributionsOf(session, 'ben'), { ideas: 3, votes: 3, moves: 0 })
  assert.deepEqual(ideaCounts({ ideas: [{ by: 'a' }, { by: 'a' }, { by: 'b' }] }), { a: 2, b: 1 })
  assert.deepEqual(voteCounts({ ballots: { a: { notes: ['n1', 'n1', 'n2'] }, b: { notes: [] } } }), { a: 3 })
  // an inject not yet revealed carries no words for anyone, the facilitator included
  const view = sessionView({ _id: 's', facilitatorId: 'ana', injects: [{ id: 'i1', text: 'secret', revealedAt: null }], participants: {}, roles: {}, state: 'running' }, { userId: 'ana' })
  assert.deepEqual(view.injects, [{ id: 'i1', text: null, revealedAt: null }])
})

test('the move log names who moved each card (by), and counts them since a time', async () => {
  const board = (lane) => ({ lanes: [], cards: [{ id: 'a', laneId: lane }] })
  const current = { creative: { model: { kind: 'workshop', workshop: board('todo') } } }
  assert.deepEqual(moveAnnotation(current, { 'creative.model.workshop': board('done') }, 'dee'), { moves: [{ card: 'a', from: 'todo', to: 'done', by: 'dee' }] })
  assert.deepEqual(moveAnnotation(current, { 'creative.model.workshop': board('done') }), { moves: [{ card: 'a', from: 'todo', to: 'done' }] }, 'no by when nobody is named')
  const events = fakeCollection([
    { _id: 's:2', slateId: 's', revision: 2, at: 1000, moves: [{ card: 'a', from: 'x', to: 'y', by: 'dee' }] },
    { _id: 's:3', slateId: 's', revision: 3, at: 5000, moves: [{ card: 'a', from: 'y', to: 'z', by: 'dee' }, { card: 'b', from: null, to: 'z', by: 'ben' }] },
    { _id: 's:4', slateId: 's', revision: 4, at: new Date(6000), moves: [{ card: 'c', from: 'x', to: 'y', by: 'cy' }] },
  ])
  assert.deepEqual(await moveCountsSince(events, 's', 2000), { dee: 1, cy: 1 }, 'a card coming onto the board is not a move; before the start is not counted')
})

async function exerciseWorld() {
  const t = await learnWorld()
  t.answers.push(toolAnswer(OUTLINE))
  const proposed = await t.run(t.person('ana'), 'learn.build.propose', { topic: 'AI and security' })
  const kept = await t.run(t.person('ana'), 'learn.build.apply', { suggestionId: proposed.suggestionId })
  const projectId = kept.projectId
  const shareId = kept.applied.steps.find((s) => s.stepId === 'tabletop').shareId
  t.answers.push(toolAnswer({ template: 'incident-tabletop', title: 'Deepfake drill', prompt: 'What do you do first?', roles: ['Incident lead', 'Finance', 'Comms'], injects: INJECTS.map((text) => ({ text })) }))
  const draft = await t.run(t.person('ana'), 'learn.build.draftStep', { projectId, stepId: 'tabletop' })
  assert.equal(draft.draft.injects, 2, 'a draft shows how many injects, never their words')
  await t.run(t.person('ana'), 'learn.build.apply', { suggestionId: draft.suggestionId })
  for (const userId of ['ben', 'cy', 'dee']) await t.run(t.person('ana'), 'projects.share', { projectId, userId, role: 'viewer' })
  const at = { projectId, stepId: 'tabletop' }
  return { t, projectId, shareId, at }
}

test('a tabletop: injects stay on the server until the facilitator reveals each; facilitator-only controls; credit for joining and taking part', async () => {
  const { t, projectId, shareId, at } = await exerciseWorld()
  const slateOf = () => t.w.slates.findOne({ shareId })
  // the board is on the slate: role cards in its Injects lane, no inject anywhere on it
  const board = (await slateOf()).creative.model.workshop
  assert.deepEqual(board.cards.map((c) => c.label), ['Role: Incident lead', 'Role: Finance', 'Role: Comms'])
  for (const text of INJECTS) assert.ok(!JSON.stringify(await slateOf()).includes(text), 'no inject on the slate')
  // only an editor runs it
  await assert.rejects(t.run(t.person('ben'), 'learn.exercise.start', at), { status: 403, code: 'forbidden' })
  await assert.rejects(t.run(t.person('ben'), 'learn.exercise.join', at), { status: 404, code: 'no_session' })
  // a vote left on the slate from before the run: never counted toward anyone's credit
  const before = await t.deps.voting.start(await slateOf(), { userId: 'ana', label: 'Ana' }, {})
  const started = (await t.run(t.person('ana'), 'learn.exercise.start', at)).session
  assert.deepEqual([started.state, started.phase, started.facilitator, started.injectsLeft], ['running', 'waiting', true, 2])
  // nobody reads an inject before it is revealed: not a participant, not the slate
  for (const who of ['ben', 'ana']) {
    const seen = (await t.run(t.person(who), 'learn.exercise.get', at)).session
    assert.deepEqual(seen.injects.map((i) => i.text), [null, null], who)
    for (const text of INJECTS) assert.ok(!JSON.stringify(seen).includes(text))
  }
  // joining: a role each, in order; someone outside the course never learns it exists
  assert.equal((await t.run(t.person('ben'), 'learn.exercise.join', at)).session.myRole, 'Incident lead')
  assert.equal((await t.run(t.person('cy'), 'learn.exercise.join', at)).session.myRole, 'Finance')
  await t.run(t.person('dee'), 'learn.exercise.join', at)
  await assert.rejects(t.run(t.person('eve'), 'learn.exercise.join', at), { status: 404 })
  // the facilitator's controls are theirs only
  for (const [id, input] of [['learn.exercise.next', {}], ['learn.exercise.reveal', {}], ['learn.exercise.close', {}]]) {
    await assert.rejects(t.run(t.person('ben'), id, { ...at, ...input }), { status: 403, code: 'facilitator_only' }, id)
  }
  // Next inject: the first one, as a note, with a private round on it; the second still has no words
  const next = (await t.run(t.person('ana'), 'learn.exercise.next', at)).session
  assert.equal(next.phase, 'round')
  const benSees = (await t.run(t.person('ben'), 'learn.exercise.get', at)).session
  assert.deepEqual(benSees.injects.map((i) => i.text), [INJECTS[0], null])
  assert.ok((await slateOf()).nodes.some((n) => n.options.text === `Inject 1: ${INJECTS[0]}`))
  const lastSave = async () => { const { _id, revision } = await slateOf(); return t.events.findOne({ slateId: _id, revision }) }
  assert.equal((await lastSave()).source, 'exercise', 'the course\'s words: a sign-off never takes this save for its maker\'s own work')
  assert.ok(!JSON.stringify(await slateOf()).includes(INJECTS[1]))
  // ben adds an idea; cy does nothing; dee moves a card on the board
  const idea = await t.run(t.person('ben'), 'learn.exercise.idea', { ...at, text: 'Call the CEO back on a known number.' })
  assert.deepEqual(idea.mine.map((m) => m.text), ['Call the CEO back on a known number.'])
  await assert.rejects(t.run(t.person('eve'), 'learn.exercise.idea', { ...at, text: 'x' }), { status: 404 })
  await assert.rejects(t.run(t.person('ben'), 'learn.exercise.vote', { ...at, noteId: 'x' }), { status: 409, code: 'wrong_phase' })
  const slate = await slateOf()
  const moved = structuredClone(slate.creative.model.workshop)
  moved.cards[1].laneId = 'contain'
  t.clock.add(1000)
  await t.saveCore.save({ slateId: slate._id, actor: { kind: 'person', userId: 'dee' }, source: 'workshop', build: () => ({ set: { 'creative.model.workshop': moved } }) })
  assert.ok(t.events.docs().some((row) => row.moves?.some((m) => m.by === 'dee' && m.to === 'contain')), 'the move log names dee')
  // Reveal: the round's ideas become notes, then a dot vote; ben puts a dot on one
  const revealed = (await t.run(t.person('ana'), 'learn.exercise.reveal', at)).session
  assert.equal(revealed.phase, 'vote')
  const ideaNote = (await slateOf()).nodes.find((n) => n.options.text === 'Call the CEO back on a known number.')
  assert.ok(ideaNote, 'the idea is a note now')
  assert.deepEqual(revealed.choices, [{ noteId: ideaNote.options.id, text: 'Call the CEO back on a known number.', mine: false }], 'what people vote on')
  await t.run(t.person('ben'), 'learn.exercise.vote', { ...at, noteId: ideaNote.options.id })
  // the facilitator's Timer is the slate's own shared timer (timer.set): running since the inject, two minutes for the vote
  assert.equal((await t.deps.voting.read((await slateOf())._id)).timer.state, 'running')
  // End, with a debrief: ben (an idea, a dot) and dee (a card moved) are credited; cy joined and did nothing
  const closed = (await t.run(t.person('ana'), 'learn.exercise.close', { ...at, debrief: true })).session
  assert.deepEqual([closed.state, closed.creditedCount], ['closed', 2])
  assert.deepEqual((await t.run(t.person('ben'), 'learn.exercise.get', at)).session.myContributions, { ideas: 1, votes: 1, moves: 0 })
  const run = await t.learn.sessions.get(closed.sessionId)
  assert.ok(!Object.hasOwn(run.voteRounds, before.round.id), 'the earlier vote was not counted')
  for (const [who, credited] of [['ben', true], ['dee', true], ['cy', false]]) {
    const view = (await t.run(t.person(who), 'learn.exercise.get', at)).session
    assert.equal(view.credited, credited, who)
    const progress = (await t.run(t.person(who), 'learn.progress', { projectId })).progress
    assert.equal(progress.steps.find((s) => s.stepId === 'tabletop').done, credited, `${who}'s course step`)
  }
  const debrief = (await slateOf()).nodes.find((n) => n.options.text.startsWith('Debrief:'))
  assert.match(debrief.options.text, /3 people took part; 2 earned credit\./)
  assert.match(debrief.options.text, /Chosen most: Call the CEO back on a known number\./)
  // ended: nothing more counts; ending again changes nothing
  await assert.rejects(t.run(t.person('ben'), 'learn.exercise.idea', { ...at, text: 'late' }), { status: 409, code: 'closed' })
  assert.equal((await t.run(t.person('ana'), 'learn.exercise.close', at)).session.creditedCount, 2)
  assert.equal((await t.run(t.person('ana'), 'learn.exercise.get', at)).session.state, 'closed')
})

for (const [kind, teamDrill] of [['a library course\'s exercise', false], ['a team rehearsal', true]]) test(`${kind}: each person sees their own vote on the notes, can take it back, and never sees who else voted`, async () => {
  const { t, projectId, at } = await exerciseWorld()
  if (teamDrill) await t.buildStore.updateOne({ _id: projectId }, { $set: { 'steps.tabletop.exercise.teamDrill': true } })
  const run = async (who, id, input = {}) => (await t.run(t.person(who), id, { ...at, ...input })).session
  await run('ana', 'learn.exercise.start')
  for (const who of ['ben', 'cy']) await run(who, 'learn.exercise.join')
  await run('ana', 'learn.exercise.next')
  await run('ben', 'learn.exercise.idea', { text: 'Pull the drive off the network' })
  await run('cy', 'learn.exercise.idea', { text: 'Open the incident channel' })
  const { choices } = await run('ana', 'learn.exercise.reveal')
  const [drive, channel] = ['Pull the drive off the network', 'Open the incident channel'].map((text) => choices.find((c) => c.text === text).noteId)
  const marks = (session) => Object.fromEntries(session.choices.map((c) => [c.noteId, c.mine]))
  const sees = async (who) => marks(await run(who, 'learn.exercise.get'))
  const none = { [drive]: false, [channel]: false }
  for (const who of ['ana', 'ben', 'cy']) assert.deepEqual(await sees(who), none, `${who}, before anyone voted`)
  // the answer to the vote itself marks it, and so does the next look
  assert.deepEqual(marks(await run('ben', 'learn.exercise.vote', { noteId: drive })), { ...none, [drive]: true })
  assert.deepEqual(await sees('ben'), { ...none, [drive]: true })
  // nobody else sees that ben voted, or for what: not the others, not the person running it
  for (const who of ['ana', 'cy']) assert.deepEqual(await sees(who), none, `${who}, after ben voted`)
  await run('cy', 'learn.exercise.vote', { noteId: channel })
  assert.deepEqual([await sees('ben'), await sees('cy')], [{ ...none, [drive]: true }, { ...none, [channel]: true }])
  for (const who of ['ana', 'ben', 'cy']) {
    const seen = await run(who, 'learn.exercise.get')
    for (const choice of seen.choices) assert.deepEqual(Object.keys(choice).sort(), ['mine', 'noteId', 'text'], `${who}: a choice holds its words and one's own mark, no count and no name`)
    for (const other of ['ben', 'cy'].filter((name) => name !== who)) assert.ok(!JSON.stringify(seen.choices).includes(`"${other}"`), `${who} never reads ${other}`)
  }
  // a second press takes it back, for that person only
  assert.deepEqual(marks(await run('ben', 'learn.exercise.vote', { noteId: drive, remove: true })), none)
  assert.deepEqual([await sees('ben'), await sees('cy')], [none, { ...none, [channel]: true }])
})

test('a private round exercise opens its round on start; a guest takes part by the course link; an async run ends at its time', async () => {
  const { t, projectId } = await exerciseWorld()
  // a second exercise: a retro on a slate of the course
  await t.w.slate('retro', 'ana', projectId)
  const path = (await t.w.projects.findOne({ _id: projectId })).course.path
  await t.run(t.person('ana'), 'learn.updatePath', { projectId, path: [...path, { stepId: 'retro', kind: 'exercise', slateId: 'retro', exercise: { format: 'retro', mode: 'async' } }] })
  const at = { projectId, stepId: 'retro' }
  await assert.rejects(t.run(t.person('ana'), 'learn.exercise.start', { ...at, schedule: 'async' }), { status: 400 }, 'an async run needs a closing time')
  const closesAt = new Date(t.clock.now() + 60 * 60 * 1000).toISOString()
  const started = (await t.run(t.person('ana'), 'learn.exercise.start', { ...at, schedule: 'async', closesAt })).session
  assert.deepEqual([started.phase, started.mode], ['round', 'async'])
  assert.equal((await t.deps.ideas.read('retro')).round.status, 'open', 'its private round is open')
  // a guest with the course's link joins and adds an idea
  const share = await t.run(t.person('ana'), 'projects.share', { projectId, link: 'viewer' })
  const linkKey = share.link.url.split('/p/')[1]
  await assert.rejects(t.run(t.guest('gina'), 'learn.exercise.join', at), { status: 404 })
  await t.run(t.guest('gina'), 'learn.exercise.join', { ...at, linkKey })
  await t.run(t.guest('gina'), 'learn.exercise.idea', { ...at, linkKey, text: 'More pairing.' })
  // past its closing time it ends (and credits) the first time anyone reads it
  t.clock.add(2 * 60 * 60 * 1000)
  const read = (await t.run(t.guest('gina'), 'learn.exercise.get', { ...at, linkKey })).session
  assert.deepEqual([read.state, read.credited], ['closed', true])
  const progress = t.progressStore.docs().find((doc) => doc.guestId === 'gina')
  assert.equal(progress.steps.retro.credited, true, 'kept under the guest, claimed when they sign up')
})
