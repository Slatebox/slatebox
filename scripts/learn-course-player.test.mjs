// The guided course player (Slatebox Learn v2): the shared step schema (course-script.mjs), the course pack keeping
// its answers apart, and taking a library course as an enrollment, never a copy (server/learn/enrollments.mjs), end to
// end over the real seed, learn stores, engine grader and in-memory collections: navigation and resume, questions
// recorded per learner, era checks graded on the server toward the certificate, the owner's results (labels, never
// names; reflections only counted), a guest's enrollment claimed on sign-up, and progress from the old copies moved over.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gradeQuiz, readPlacements } from 'slateboxjs/workshops/model'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { AI_2010_2026_CLASSIC } from './fixtures/classic-courses/index.mjs'
import { coursePackContent, isLibraryCourseDrive, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import {
  BODY_CONTRAST, DISPLAY_CONTRAST, ERA_PALETTES, contrastRatio, gradeAnswer, readAnswer, resultsSummary,
  resumeIndex, scriptCounts, scriptFromCourse, splitScript, stepPlaceText, validateScript, SCRIPT_VIDEO_PROVIDERS,
} from '../web/app/imports/api/common/learn/course-script.mjs'
import { MEDIA_PROVIDERS } from 'slateboxjs/operations'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { checkSlateId, courseKey, createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import enrollActions from '../web/app/server/actions/learn-enroll.mjs'
import { libraryCollection, matches } from './library-test-stores.mjs'
import { TEST_ISSUER, world as certificateWorld } from './learn-test-world.mjs'
import { SLATEBOX_LINKEDIN_ORGANIZATION_ID } from '../web/app/server/learn/certificate-render.mjs'
import { lookBack } from './learn-look-back.mjs'

// The server mechanics here are proven over every classic kind on the courses as they were before round 2 (frozen
// fixtures); the live round 2 courses play end to end in learn-course-slate-play.test.mjs and learn-round2-answers.
const AI = AI_2010_2026_CLASSIC
const pathOf = (entry) => coursePackContent(entry).content.course

// A store with the few extra calls the enrollments make.
function store(rows = []) {
  const c = libraryCollection(rows)
  c.deleteMany = async (selector) => {
    const before = c.docs.length
    for (let i = c.docs.length - 1; i >= 0; i -= 1) if (matches(c.docs[i], selector)) c.docs.splice(i, 1)
    return { deletedCount: before - c.docs.length }
  }
  return c
}

/** A tiny authored script over the AI course's path, with one of every kind. */
function sampleScript() {
  const base = scriptFromCourse(AI)
  const extra = [
    { id: 'p-1', kind: 'poll', era: 'era-1', title: 'Poll', interactionId: 'which-mattered', prompt: 'Which mattered more?', options: ['AlexNet', 'AlphaGo'] },
    { id: 'c-1', kind: 'confidence', era: 'era-1', title: 'Confidence', interactionId: 'sure-1', prompt: 'How sure are you about deep learning?', scale: 5, labels: ['Not sure', 'Very sure'] },
    { id: 'pr-1', kind: 'predict', era: 'era-2', title: 'Predict', interactionId: 'predict-params', prompt: 'How many parameters did GPT-3 have?', choices: ['1.5 billion', '175 billion', '1 trillion'], answer: '175 billion', reveal: 'GPT-3 had 175 billion parameters.' },
    { id: 'q-1', kind: 'check', era: 'era-2', title: 'Check', interactionId: 'check-2018', question: { type: 'multi', prompt: 'Which came out in 2018?', choices: ['GPT-1', 'BERT', 'GPT-3'], answer: ['GPT-1', 'BERT'], explain: 'GPT-1 and BERT are from 2018.' } },
    { id: 'r-1', kind: 'reflect', era: 'era-3', title: 'Reflect', interactionId: 'reflect-work', prompt: 'Which moment changed your work?', maxChars: 300 },
    { id: 'v-1', kind: 'video', era: 'era-1', title: 'AlphaGo, the film', media: { url: 'https://www.youtube.com/watch?v=WXuK6gekU1Y', title: 'AlphaGo - The Movie', publisher: 'Google DeepMind', credit: 'Google DeepMind' } },
    { id: 'a-1', kind: 'artifact', era: 'era-2', title: 'The transformer paper', reader: 'side', artifact: { type: 'paper', title: 'Attention Is All You Need', authors: 'Vaswani et al.', date: '2017-06', venue: 'NeurIPS', url: 'https://arxiv.org/abs/1706.03762', check: 'based solely on attention mechanisms' } },
  ]
  const at = base.steps.findIndex((s) => s.kind === 'eraCheck')
  return { ...base, steps: [...base.steps.slice(0, at), ...extra, ...base.steps.slice(at)] }
}

// ---- the schema --------------------------------------------------------------------------------------------------

test('every era palette passes WCAG AA: body text 4.5:1 on both backgrounds, display accents 3:1', () => {
  for (const [name, p] of Object.entries(ERA_PALETTES)) {
    for (const bg of [p.bg, p.bg2]) {
      assert.ok(contrastRatio(p.ink, bg) >= BODY_CONTRAST, `${name} ink`)
      assert.ok(contrastRatio(p.muted, bg) >= BODY_CONTRAST, `${name} muted`)
    }
    assert.ok(contrastRatio(p.accent, p.bg) >= DISPLAY_CONTRAST && contrastRatio(p.accent2, p.bg) >= DISPLAY_CONTRAST, `${name} accents`)
  }
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21)
})

test('a sample script with every kind validates against the course; the defaults for both library courses validate', () => {
  assert.deepEqual(validateScript(sampleScript(), pathOf(AI)).problems, [])
  for (const entry of LIBRARY_COURSES) assert.deepEqual(validateScript(scriptFromCourse(entry), pathOf(entry)).problems, [], entry.slug)
  assert.ok(SCRIPT_VIDEO_PROVIDERS.every((p) => MEDIA_PROVIDERS.includes(p)), 'videos use the engine\'s own providers')
})

test('validateScript refuses what the owner rules forbid, every problem at once', () => {
  const script = sampleScript()
  const ex = script.steps.find((s) => s.kind === 'exhibit')
  ex.quote = { text: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twentyone twentytwo twentythree twentyfour twentyfive twentysix', by: 'Someone', source: 'https://example.org', check: 'x' }
  ex.artifacts.push({ type: 'paper', title: 'No link', authors: 'A', date: '2017', check: 'x' })
  script.steps.find((s) => s.kind === 'reflect').interactionId = 'which-mattered'
  script.steps.find((s) => s.kind === 'video').media.url = 'https://example.com/video.mp4'
  script.eras[1].palette = { ...script.eras[1].palette, muted: '#333333' }
  script.steps = script.steps.filter((s) => s.id !== 'ec-check-era-2')
  script.type = { display: 'Comic Sans MS' }
  const codes = validateScript(script, pathOf(AI)).problems.map((p) => p.code)
  for (const code of ['quote_long', 'artifact_url', 'interaction_twice', 'video', 'contrast', 'path_unplayed', 'font']) assert.ok(codes.includes(code), code)
  const marked = sampleScript()
  marked.steps.find((s) => s.kind === 'exhibit').quote = { text: '“Quoted already”', by: 'x', source: 'https://a.org', check: 'q' }
  assert.ok(validateScript(marked, pathOf(AI)).problems.some((p) => p.code === 'quote_marks'))
})

test('splitScript keeps predict and check answers, reveals, explanations and check phrases off the published script', () => {
  const { script, secrets } = splitScript(sampleScript())
  const text = JSON.stringify(script)
  assert.ok(!text.includes('GPT-3 had 175 billion') && !text.includes('"answer"') && !text.includes('"explain"') && !text.includes('"check":"'))
  assert.deepEqual(secrets['predict-params'], { kind: 'predict', answer: 1, reveal: 'GPT-3 had 175 billion parameters.' })
  assert.deepEqual(secrets['check-2018'], { kind: 'check', type: 'multi', answer: [0, 1], explain: 'GPT-1 and BERT are from 2018.' })
  assert.deepEqual(gradeAnswer(secrets['check-2018'], [1, 0]), { correct: true, explain: 'GPT-1 and BERT are from 2018.' })
  assert.equal(gradeAnswer(secrets['predict-params'], 0).correct, false)
  assert.throws(() => readAnswer(script.steps.find((s) => s.id === 'p-1'), 7), /choices/)
  assert.equal(readAnswer(script.steps.find((s) => s.id === 'r-1'), ' my\u0007 words '.repeat(1)), 'my  words')
})

test('the course pack publishes the script with the version and its answers in the secrets', () => {
  const { content, secrets } = coursePackContent(AI)
  assert.equal(content.script.v, 1)
  assert.ok(content.script.steps.length > 20)
  assert.ok(secrets.script && typeof secrets.script === 'object')
  const counts = scriptCounts(content.script)
  assert.equal(counts.moments, 19)
  assert.ok(counts.artifacts >= 19)
})

test('course page model: resume and place (the course itself plays as slates: learn-course-slate-play.test.mjs)', () => {
  const script = sampleScript()
  assert.equal(resumeIndex(script, 'q-1'), script.steps.findIndex((s) => s.id === 'q-1'))
  assert.equal(resumeIndex(script, 'gone'), 0)
  assert.equal(stepPlaceText(6, 48), 'Step 7 of 48')
})

// ---- enrolling and taking a course ---------------------------------------------------------------------------------

async function world({ reviewers = ['admin'], authored = false } = {}) {
  let clock = Date.parse('2026-12-03T12:00:00Z')
  const now = () => clock
  const items = store(); const versions = store(); const events = store(); const secrets = store()
  // authored: the AI course as it ships (its own script, course v2); else the tiny sample with one of every kind
  const courses = [authored ? AI : { ...AI, script: sampleScript() }]
  let n = 0
  await seedCoursePack({ items, versions, events, secrets, newId: () => 'e' + (n += 1), now, courses })
  const progressCol = store(); const attemptsCol = store(); const enrollments = store(); const responses = store(); const buildStore = store()
  const progress = createLearnProgress({ collection: progressCol, now })
  const attempts = createLearnAttempts({ collection: attemptsCol, now })
  const certified = []
  const certificates = {
    async certify({ drive, course, learner, steps, via }) {
      certified.push({ drive, course, learner, steps, via })
      return { certificate: { certificateId: 'cert-1', verifyUrl: 'https://app.test/verify/cert-1', issuedAt: new Date(clock).toISOString() }, issued: certified.length === 1 }
    },
  }
  const svc = createEnrollments({
    enrollments, responses, items, versions, secrets, progress, attempts, certificates, buildStore,
    grade: { read: readPlacements, quiz: gradeQuiz }, isReviewer: async (id) => reviewers.includes(id), now, appOrigin: () => 'https://app.test',
  })
  return { svc, items, versions, secrets, enrollments, responses, progress, progressCol, attempts, buildStore, certified, tick: (ms) => { clock += ms } }
}
const person = (userId) => ({ kind: 'person', userId })
const ITEM = 'builtin-course-ai-2010-2026'

/** The placements that answer a quiz board right, from its keys. */
function rightPlacements(workshop, keys) {
  const out = []
  for (const q of workshop.quiz.questions) {
    const key = keys[`k-${q.qid}`]
    if (key.lane) out.push({ cardId: q.cards[0], laneId: key.lane, index: 0 })
    else if (key.lanes) key.lanes.forEach((laneId) => out.push({ cardId: q.cards[q.lanes.indexOf(laneId)], laneId, index: 0 }))
    else if (key.order) key.order.forEach((cardId, j) => out.push({ cardId, laneId: q.lanes[j], index: 0 }))
    else Object.entries(key.pairs).forEach(([cardId, laneId]) => out.push({ cardId, laneId, index: 0 }))
  }
  return out
}

test('Start course enrolls (no project, no slate copied), idempotently, and the state carries the script without answers', async () => {
  const w = await world()
  const first = await w.svc.enroll(person('ann'), { itemId: 'ai-2010-2026' })
  const again = await w.svc.enroll(person('ann'), { itemId: ITEM })
  assert.equal(first.enrollment.id, again.enrollment.id)
  assert.equal(w.enrollments.docs.length, 1)
  assert.equal(first.enrollment.version, 1)
  assert.ok(!JSON.stringify(first.script).includes('GPT-3 had 175 billion'), 'no reveal before answering')
  assert.equal(first.progress.percent, 0)
  await assert.rejects(w.svc.state(person('bob'), { itemId: ITEM }), { code: 'not_enrolled' })
  await assert.rejects(w.svc.enroll(person('ann'), { itemId: 'nope' }), { code: 'not_found' })
})

test('navigation: steps are timed on the server, an exhibit open 20 s reads its lesson, the last chapter ends the deck, and the learner resumes where they left off', async () => {
  const w = await world()
  const ann = person('ann')
  const s = await w.svc.enroll(ann, { itemId: ITEM })
  const exhibit = s.script.steps.find((x) => x.kind === 'exhibit')
  await w.svc.step(ann, { itemId: ITEM, stepId: exhibit.id })
  w.tick(25_000)
  const close = s.script.steps.find((x) => x.id === 'close')
  const out = await w.svc.step(ann, { itemId: ITEM, stepId: close.id })
  assert.equal(out.spentMs, 25_000)
  const facts = (await w.progress.get(courseKey(ITEM), { userId: 'ann', guestId: null, key: 'user:ann' })).steps
  assert.ok(facts[exhibit.pathStepId].dwellAt, 'the lesson was read')
  assert.ok(facts.overview.lastSlideAt, 'the overview reached its last chapter')
  const state = await w.svc.state(ann, { itemId: ITEM })
  assert.equal(state.enrollment.at, 'close')
  assert.equal(resumeIndex(state.script, state.enrollment.at), state.script.steps.findIndex((x) => x.id === 'close'))
  // a short visit is not reading; a tab left open is capped
  const other = s.script.steps.filter((x) => x.kind === 'exhibit')[1]
  await w.svc.step(ann, { itemId: ITEM, stepId: other.id })
  w.tick(3_000)
  await w.svc.step(ann, { itemId: ITEM, stepId: other.id, event: 'leave' })
  const after = (await w.progress.get(courseKey(ITEM), { userId: 'ann', guestId: null, key: 'user:ann' })).steps
  assert.ok(!after[other.pathStepId]?.dwellAt)
  const doc = w.enrollments.docs[0]
  assert.equal(doc.times[other.id], 3_000)
  assert.equal(doc.open, null)
  assert.equal(doc.at, other.id, "leaving (the course bar's Close) keeps the place")
})

test('interspersed questions are recorded per learner: poll, confidence, predict (with reveal), check (with explanation), private reflection', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: ITEM })
  await w.svc.step(ann, { itemId: ITEM, stepId: 'p-1' })
  w.tick(4_000)
  assert.equal((await w.svc.respond(ann, { itemId: ITEM, stepId: 'p-1', answer: 1 })).correct, null)
  await w.svc.respond(ann, { itemId: ITEM, stepId: 'c-1', answer: 4 })
  const predicted = await w.svc.respond(ann, { itemId: ITEM, stepId: 'pr-1', answer: 0 })
  assert.equal(predicted.correct, false)
  assert.equal(predicted.reveal, 'GPT-3 had 175 billion parameters.')
  const checked = await w.svc.respond(ann, { itemId: ITEM, stepId: 'q-1', answer: [1, 0] })
  assert.equal(checked.correct, true)
  assert.equal(checked.explain, 'GPT-1 and BERT are from 2018.')
  await w.svc.respond(ann, { itemId: ITEM, stepId: 'r-1', answer: 'The transformer changed how I write.' })
  // answering again replaces the answer, keeps the first, counts the change
  await w.svc.respond(ann, { itemId: ITEM, stepId: 'pr-1', answer: 1 })
  const row = w.responses.docs.find((r) => r.interactionId === 'predict-params')
  assert.equal(row.answer, 1)
  assert.equal(row.firstAnswer, 0)
  assert.equal(row.changes, 1)
  assert.equal(w.responses.docs.find((r) => r.interactionId === 'which-mattered').msOnStep, 4_000)
  const state = await w.svc.state(ann, { itemId: ITEM })
  assert.equal(state.answers['predict-params'].reveal, 'GPT-3 had 175 billion parameters.')
  assert.equal(state.answers['reflect-work'].answer, 'The transformer changed how I write.')
  await assert.rejects(w.svc.respond(ann, { itemId: ITEM, stepId: 'c-1', answer: 9 }), { code: 'invalid_request' })
  await assert.rejects(w.svc.respond(ann, { itemId: ITEM, stepId: 'open', answer: 1 }), { code: 'not_found' })
})

test('era checks are graded on the server against the pack keys; every step done completes the course and earns the certificate', async () => {
  const w = await world()
  const ann = person('ann')
  const s = await w.svc.enroll(ann, { itemId: ITEM })
  const version = await w.versions.findOne({ itemId: ITEM, n: 1 })
  const hidden = await w.secrets.findOne({ _id: `${ITEM}:1` })
  // a wrong attempt does not pass
  const wrong = await w.svc.respond(ann, { itemId: ITEM, stepId: 'ec-check-era-1', answer: { placements: [] } })
  assert.equal(wrong.correct, false)
  // the next attempt opens once the stops that taught what was missed were looked at again (owner 2026-12-25)
  await lookBack(w.svc, ann, ITEM, 'check-era-1')
  for (const step of s.script.steps.filter((x) => x.kind === 'eraCheck')) {
    const board = version.content.steps[step.pathStepId].slate.creative.model.workshop
    const out = await w.svc.respond(ann, { itemId: ITEM, stepId: step.id, answer: { placements: rightPlacements(board, hidden.keys[step.pathStepId]) } })
    assert.equal(out.percent, 100, step.id)
    assert.equal(out.correct, true)
  }
  const attempts = await w.attempts.mine(checkSlateId(ITEM, 'check-era-1'), 'main', { userId: 'ann', guestId: null, key: 'user:ann' })
  assert.equal(attempts.length, 2)
  // walk every step: each exhibit 21 s, then the closing chapter
  for (const step of s.script.steps) {
    await w.svc.step(ann, { itemId: ITEM, stepId: step.id })
    w.tick(21_000)
  }
  const last = await w.svc.step(ann, { itemId: ITEM, stepId: 'finale', event: 'leave' })
  assert.equal(last.progress.complete, true)
  assert.equal(w.certified.at(-1).drive._id, courseKey(ITEM))
  assert.equal(w.certified.at(-1).course.path.find((p) => p.stepId === 'check-era-1').slateId, checkSlateId(ITEM, 'check-era-1'))
  const state = await w.svc.state(ann, { itemId: ITEM })
  assert.ok(state.enrollment.completedAt)
  assert.equal(state.answers['check:check-era-3'].percent, 100)
})

test('an agent\'s era check is practice: kept as via agent, never the learner\'s own pass', async () => {
  const w = await world()
  const agent = { kind: 'agent', userId: 'ann', scopes: ['projects:read'] }
  await w.svc.enroll(agent, { itemId: ITEM })
  const version = await w.versions.findOne({ itemId: ITEM, n: 1 })
  const hidden = await w.secrets.findOne({ _id: `${ITEM}:1` })
  const board = version.content.steps['check-era-1'].slate.creative.model.workshop
  await w.svc.respond(agent, { itemId: ITEM, stepId: 'ec-check-era-1', answer: { placements: rightPlacements(board, hidden.keys['check-era-1']) } })
  const facts = (await w.progress.get(courseKey(ITEM), { userId: 'ann', guestId: null, key: 'user:ann' })).steps['check-era-1']
  assert.equal(facts.best.via, 'agent')
  assert.equal(facts.bestApp, null)
})

test('an agent walking the course for a learner never earns the certificate: each step it opens is marked as the agent\'s until the learner opens it', async () => {
  const w = await world()
  const agent = { kind: 'agent', userId: 'ann', scopes: ['projects:read'] }
  const s = await w.svc.enroll(agent, { itemId: ITEM })
  const exhibit = s.script.steps.find((x) => x.kind === 'exhibit')
  await w.svc.step(agent, { itemId: ITEM, stepId: exhibit.id })
  w.tick(25_000)
  await w.svc.step(agent, { itemId: ITEM, stepId: 'close' })
  const key = { userId: 'ann', guestId: null, key: 'user:ann' }
  let facts = (await w.progress.get(courseKey(ITEM), key)).steps
  assert.equal(facts[exhibit.pathStepId].via, 'agent')
  assert.ok(facts[exhibit.pathStepId].dwellAt, 'progress still counts the reading')
  assert.equal(facts.overview.via, 'agent')
  // a completed course asked for by an agent goes to certify as the agent's request (certify refuses it: agent_attempt)
  for (const step of s.script.steps) {
    await w.svc.step(agent, { itemId: ITEM, stepId: step.id })
    w.tick(21_000)
  }
  await w.svc.step(agent, { itemId: ITEM, stepId: 'finale', event: 'leave' })
  assert.ok(w.certified.length === 0 || w.certified.every((c) => c.via === 'agent'), 'never certified as the learner\'s own')
  // the learner opening the step themselves makes it theirs again (the reading is theirs to do)
  await w.svc.step(person('ann'), { itemId: ITEM, stepId: exhibit.id })
  facts = (await w.progress.get(courseKey(ITEM), key)).steps
  assert.equal(facts[exhibit.pathStepId].via, undefined)
  assert.equal(facts[exhibit.pathStepId].dwellAt, undefined)
  assert.ok(facts[exhibit.pathStepId].openedAt)
  assert.equal(w.certified.at(-1)?.via ?? 'app', 'app')
})

test('the owner\'s results: per step reach and time, per question totals, learners by label, reflections only counted; others are refused', async () => {
  const w = await world()
  for (const [who, pick] of [['ann', 0], ['bob', 1], ['cy', 1]]) {
    const p = person(who)
    await w.svc.enroll(p, { itemId: ITEM })
    await w.svc.step(p, { itemId: ITEM, stepId: 'p-1' })
    w.tick(2_000 * (pick + 1))
    await w.svc.respond(p, { itemId: ITEM, stepId: 'p-1', answer: pick })
    await w.svc.respond(p, { itemId: ITEM, stepId: 'r-1', answer: `secret thoughts of ${who}` })
    await w.svc.respond(p, { itemId: ITEM, stepId: 'pr-1', answer: 1 })
  }
  await assert.rejects(w.svc.results(person('ann'), { itemId: ITEM }), { code: 'forbidden' })
  const out = await w.svc.results(person('admin'), { itemId: ITEM })
  assert.equal(out.learners, 3)
  const text = JSON.stringify(out)
  assert.ok(!text.includes('secret thoughts') && !text.includes('"ann"') && !text.includes('user:'), 'no reflection, no names or ids')
  assert.deepEqual(out.people.map((p) => p.label), ['Learner 1', 'Learner 2', 'Learner 3'])
  const poll = out.steps.find((r) => r.stepId === 'p-1')
  assert.deepEqual(poll.counts, [1, 2])
  assert.equal(poll.reached, 3)
  assert.equal(out.steps.find((r) => r.stepId === 'pr-1').correct, 3)
  assert.equal(out.steps.find((r) => r.stepId === 'r-1').answered, 3)
  assert.deepEqual(out.people[0].answers['reflect-work'], { wrote: true })
  // the pure summary agrees
  assert.deepEqual(resultsSummary(out.script, [], []).length, out.script.steps.length)
})

test('a guest\'s enrollment and answers become the account\'s when they sign up; a deleted account takes its records', async () => {
  const w = await world()
  const guest = { kind: 'guest', userId: 'g1' }
  await w.svc.enroll(guest, { itemId: ITEM })
  await w.svc.respond(guest, { itemId: ITEM, stepId: 'p-1', answer: 0 })
  assert.equal(await w.svc.claimGuest('g1', 'dee'), 1)
  const state = await w.svc.state(person('dee'), { itemId: ITEM })
  assert.equal(state.answers['which-mattered'].answer, 0)
  assert.equal(w.enrollments.docs.filter((d) => d.guestId === 'g1').length, 0)
  await w.svc.removeLearner('dee')
  assert.equal(w.enrollments.docs.length, 0)
  assert.equal(w.responses.docs.length, 0)
})

test('migration: progress made in an old copy (the earlier Start course) comes over into the enrollment; the copy is left alone', async () => {
  const w = await world()
  const ann = { userId: 'ann', guestId: null, key: 'user:ann' }
  // the copy's build record names the library item; its progress is keyed by its project
  await w.buildStore.insertOne({ _id: 'proj-old', steps: { overview: { fromLibrary: ITEM } }, rev: 1 })
  await w.progress.update('proj-old', ann, () => ({ steps: { deepmind: { seenAt: new Date(), dwellAt: new Date() }, overview: { seenAt: new Date(), lastSlideAt: new Date() } } }), { limit: false })
  const s = await w.svc.enroll(person('ann'), { itemId: ITEM })
  assert.deepEqual(s.enrollment.migratedFrom, ['proj-old'])
  assert.ok(s.progress.steps.find((x) => x.stepId === 'deepmind').done)
  assert.ok(s.progress.steps.find((x) => x.stepId === 'overview').done)
  assert.ok(await w.progress.get('proj-old', ann), 'the copy keeps its own progress')
})

test('the actions: seven learn.* actions on every surface, a learner\'s own records never audited, results for people and agents only', () => {
  const ids = enrollActions.map((a) => a.id)
  assert.deepEqual(ids, ['learn.enroll', 'learn.course', 'learn.courseStep', 'learn.respond', 'learn.tally', 'learn.courseResults', 'learn.myEnrollments'])
  for (const action of enrollActions) {
    assert.ok(action.mounts.ddp && action.mounts.http, action.id)
    if (action.kind === 'write') assert.ok(action.audit?.off, action.id)
  }
  assert.deepEqual(enrollActions.find((a) => a.id === 'learn.courseResults').principals, ['person', 'agent'])
})

test('the AI course as authored plays end to end: every step opened, every question answered and recorded, the era checks passed, the badge earned', async () => {
  assert.ok(AI.script, 'the flagship course ships its own script')
  const w = await world({ authored: true })
  const ann = person('ann')
  const s = await w.svc.enroll(ann, { itemId: ITEM })
  assert.equal(s.script.steps.length, AI.script.steps.length, 'the player gets the authored script, not one made from the course')
  const version = await w.versions.findOne({ itemId: ITEM, n: 1 })
  const hidden = await w.secrets.findOne({ _id: `${ITEM}:1` })
  const answerFor = (step) => ({
    poll: 0, predict: 0, confidence: Math.min(3, step.scale || 5), reflect: 'A few words of my own.',
    check: step.question?.type === 'multi' ? [0] : 0,
  })[step.kind]
  let answered = 0
  for (const step of s.script.steps) {
    await w.svc.step(ann, { itemId: ITEM, stepId: step.id })
    w.tick(21_000)
    if (step.kind === 'eraCheck') {
      const board = version.content.steps[step.pathStepId].slate.creative.model.workshop
      const out = await w.svc.respond(ann, { itemId: ITEM, stepId: step.id, answer: { placements: rightPlacements(board, hidden.keys[step.pathStepId]) } })
      assert.equal(out.correct, true, step.id)
    } else if (answerFor(step) !== undefined) {
      await w.svc.respond(ann, { itemId: ITEM, stepId: step.id, answer: answerFor(step) })
      answered += 1
    }
  }
  const last = s.script.steps.at(-1)
  const out = await w.svc.step(ann, { itemId: ITEM, stepId: last.id, event: 'leave' })
  assert.equal(out.progress.complete, true, 'every required path step is done from the player alone')
  assert.ok(w.certified.length >= 1, 'the badge is earned')
  const kinds = new Set(s.script.steps.map((x) => x.kind))
  for (const kind of ['chapter', 'exhibit', 'video', 'poll', 'confidence', 'predict', 'check', 'reflect', 'eraCheck']) assert.ok(kinds.has(kind), `the course plays a ${kind} step`)
  assert.equal(w.responses.docs.filter((r) => r.kind !== 'eraCheck').length, answered)
  // predict reveals and check explanations come back once answered, never in the published script
  const state = await w.svc.state(ann, { itemId: ITEM })
  for (const step of s.script.steps.filter((x) => x.kind === 'predict')) assert.ok(state.answers[step.interactionId]?.reveal, `${step.id} reveals after the answer`)
  assert.ok(!JSON.stringify(version.content.script).match(/"(reveal|explain|answer)":/), 'no answer keys in the published course')
  const results = await w.svc.results(person('admin'), { itemId: ITEM })
  assert.equal(results.learners, 1)
})

test('the built-in AI course, completed in the player (no copy), issues a Slatebox-issued signed OB 3.0 credential', async () => {
  // the real certificates and signer (learn-test-world), the built-in course seeded into the items they read
  const t = await certificateWorld()
  const items = t.libraryItems; const versions = store(); const events = store(); const secrets = store()
  let n = 0
  await seedCoursePack({ items, versions, events, secrets, newId: () => 'e' + (n += 1), now: t.clock.now, courses: [{ ...AI, script: sampleScript() }] })
  const svc = createEnrollments({
    enrollments: store(), responses: store(), items, versions, secrets, progress: t.learn.progress, attempts: t.learn.attempts,
    certificates: t.learn.certificates, buildStore: store(), grade: { read: readPlacements, quiz: gradeQuiz }, isReviewer: async () => false,
    now: t.clock.now, appOrigin: () => 'https://app.example',
  })
  const hal = person('hal')
  const s = await svc.enroll(hal, { itemId: ITEM })
  const version = await versions.findOne({ itemId: ITEM, n: 1 })
  const hidden = await secrets.findOne({ _id: `${ITEM}:1` })
  for (const step of s.script.steps.filter((x) => x.kind === 'eraCheck')) {
    const board = version.content.steps[step.pathStepId].slate.creative.model.workshop
    await svc.respond(hal, { itemId: ITEM, stepId: step.id, answer: { placements: rightPlacements(board, hidden.keys[step.pathStepId]) } })
  }
  for (const step of s.script.steps) {
    await svc.step(hal, { itemId: ITEM, stepId: step.id })
    t.clock.add(21_000)
  }
  const last = await svc.step(hal, { itemId: ITEM, stepId: 'finale', event: 'leave' })
  assert.equal(last.progress.complete, true)
  const row = t.certCollection.docs()[0]
  assert.deepEqual([row.issuer, row.issuedBy], ['Slatebox', { kind: 'library' }], 'a built-in library course is Slatebox-issued')
  const { certificate } = await t.learn.certificates.get(hal, { certificateId: row._id })
  const vc = certificate.credentialJson
  assert.deepEqual(vc.issuer, { id: TEST_ISSUER.did, type: ['Profile'], name: 'Slatebox', url: 'https://slatebox.test' })
  // Slatebox wrote its library course: the achievement's creator is the issuer itself, never an author
  assert.deepEqual(vc.credentialSubject.achievement.creator, vc.issuer)
  assert.equal(new URL(certificate.linkedInUrl).searchParams.get('organizationId'), SLATEBOX_LINKEDIN_ORGANIZATION_ID)
  // signed with the issuer's published did:web key, and the signature checks out
  assert.equal(vc.proof.verificationMethod, `${TEST_ISSUER.did}#key-test`)
  const check = await t.credentials.verifyCredential(vc)
  assert.equal(check.ok, true, JSON.stringify(check.problems))

  // the flag is checked again against the item: one that is no longer the built-in course is never "Slatebox"
  const drive = { _id: courseKey(ITEM), libraryCourse: { itemId: ITEM } }
  assert.equal(await isLibraryCourseDrive(drive, { items }), true)
  await items.updateOne({ _id: ITEM }, { $set: { origin: 'user' } })
  assert.equal(await isLibraryCourseDrive(drive, { items }), false)
})
