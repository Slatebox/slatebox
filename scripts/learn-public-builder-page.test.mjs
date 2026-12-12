// The public course builder page (public courses u07) on the server: what the page and every other surface (MCP, the
// API, the CLI) need beyond the u05 pipeline. A built course publishes (forPublish, the publisher's prepare, writes the entry
// courses.publish reads, so publish works from a build at all), the quality checklist comes with the draft and each failing item says
// what fixes it, and the preview's smart components can be tried against the draft's own answers (courses.build.try)
// with nothing saved. The real builder, the real course compiler, the real publisher and the real slate publisher;
// the model and the web are the u05 stand-ins (public-builder-fixture.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gradeQuiz, readPlacements } from 'slateboxjs/workshops/model'
import { BIG_DRAFT, NOW, guest, world, ready } from './public-builder-fixture.mjs'
import { createPublicCourseBuilder, publishEntry, readinessOf, LEVEL_OF } from '../web/app/server/learn/public-builder.mjs'
import { COURSE_LEVELS } from '../web/app/imports/api/common/learn/course-model.mjs'
import { createPublicCoursePublisher } from '../web/app/server/learn/public-publish.mjs'
import { libraryCollection, makeLibrary } from './library-test-stores.mjs'
import { createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { courseSlateWorld } from './public-course-fixture.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { validate } from '../web/app/server/actions/schema.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const ann = { kind: 'person', userId: 'ann' }
const GRADE = { read: readPlacements, quiz: gradeQuiz }


async function built(principal, draft = BIG_DRAFT, { minutes = 15, tier = 'member' } = {}) {
  const w = world({ draft, tiers: { [principal.userId]: tier } })
  const started = await w.builder.start(principal, { topic: 'The race to the Moon' })
  const out = await w.builder.answer(principal, minutes ? { draftId: started.draftId, audience: 'new', minutes } : { draftId: started.draftId, skip: true })
  return { w, out }
}

function publishWorld(drafts) {
  const slateWorld = courseSlateWorld({ now: () => NOW.getTime() })
  const lib = makeLibrary({ slates: libraryCollection(), saveCore: {}, users: { ann: { name: 'Ann Baker' } }, courses: () => ({ preview: async () => null, start: async () => null, setReadable: () => {} }) })
  const secrets = libraryCollection()
  let n = 0
  const ok = async () => ({ status: 200, confirmed: true })
  const publisher = createPublicCoursePublisher({
    items: lib.items, versions: lib.versions, events: lib.events, secrets, drafts,
    newId: () => `id${++n}`, now: () => NOW.getTime(), appOrigin: () => 'https://app.example',
    loadUser: async (userId) => ({ _id: userId, name: userId === 'ann' ? 'Ann Baker' : '', isAnonymous: userId.startsWith('guest') }),
    caps: { takePublish: async () => {} }, verifier: { checkArtifact: ok, checkQuote: ok, checkVideo: ok }, slates: slateWorld.publisher,
  })
  return { ...lib, secrets, publisher, slateWorld }
}

// ---- publish from a build ------------------------------------------------------------------------------------------

test('a course built with the agent publishes: forPublish writes the entry publish reads, and the course is compileCourse slates', async () => {
  const { w, out } = await built(ann)
  assert.equal(out.stage, 'ready')
  assert.equal(out.quality.ok, true, JSON.stringify(out.quality.items.filter((i) => !i.pass)))
  const pub = publishWorld(w.drafts)
  // without the builder's entry, publish has nothing to read: the bridge is what makes a build publishable
  await assert.rejects(pub.publisher.publish(ann, { draftId: out.draftId, topic: 'history' }), (e) => e.status === 409 && e.code === 'draft_not_ready')
  const staged = await w.builder.forPublish(ann, { draftId: out.draftId })
  assert.deepEqual(staged.final.problems, [])
  const row = w.drafts.docs().find((d) => d._id === out.draftId)
  assert.equal(row.entry.title, 'The race to the Moon')
  assert.equal(row.entry.course.level, LEVEL_OF.new)
  assert.equal(row.entry.course.minutes, 15)
  assert.equal(row.minutes, 15)
  assert.ok(row.entry.steps.some((s) => s.kind === 'check' && s.questions.length >= 3), 'each section check keeps its questions for the key store')
  const done = await pub.publisher.publish(ann, { draftId: out.draftId, topic: 'history', tags: ['space', 'apollo'] })
  assert.equal(done.status, 'published')
  assert.equal(done.course.visibility, 'public', 'public by default')
  assert.equal(done.course.topic, 'history')
  const version = await pub.versions.findOne({ itemId: done.itemId, n: 1 })
  assert.ok(version.compiled?.rootSlateId, 'the version names its published root slate')
  const slates = await pub.slateWorld.slates.find({}).toArray()
  assert.ok(slates.length >= 1 && slates.every((s) => s.options?.learn?.compiled === true), 'the course is real compiled slates')
  assert.equal(JSON.stringify(slates).includes('Twelve people, from 1969 to 1972'), false, 'no reveal on any slate')
})

test('a learner answers a published course on its slate: its boards are answerable, as the seeded courses are', async () => {
  const { w, out } = await built(ann)
  const pub = publishWorld(w.drafts)
  await w.builder.forPublish(ann, { draftId: out.draftId })
  const done = await pub.publisher.publish(ann, { draftId: out.draftId, topic: 'history' })
  const version = await pub.versions.findOne({ itemId: done.itemId, n: done.version })
  const boards = version.content.compiled.slates.flatMap((slate) => slate.boards)
  assert.ok(boards.length > 0, 'the version keeps its boards')
  assert.equal(JSON.stringify(version.content).includes('Twelve people, from 1969 to 1972'), false, 'no reveal on the version')
  assert.equal(JSON.stringify(version.content.compiled).includes('"keys"'), false, 'and no key')
  const hidden = await pub.secrets.findOne({ _id: `${done.itemId}:${done.version}` })
  assert.ok(Object.keys(hidden.compiled.keys).length > 0, 'the keys stay with the secrets')
  const store = () => libraryCollection()
  const svc = createEnrollments({
    enrollments: store(), responses: store(), items: pub.items, versions: pub.versions, secrets: pub.secrets,
    progress: createLearnProgress({ collection: store(), now: () => NOW }), attempts: createLearnAttempts({ collection: store(), now: () => NOW }),
    grade: { read: readPlacements, quiz: gradeQuiz }, now: () => NOW, appOrigin: () => 'https://app.test', presentations: pub.slateWorld.presentations,
  })
  const learner = { kind: 'person', userId: 'learner1' }
  await svc.enroll(learner, { itemId: done.itemId })
  const predict = boards.find((b) => b.kind === 'predict' && JSON.stringify(b.model).includes('Twelve'))
  const twelve = predict.model.lanes.find((lane) => lane.label === 'Twelve')
  const right = await svc.respond(learner, { itemId: done.itemId, componentId: predict.id, stepId: predict.stepId, answer: { placements: [{ cardId: predict.model.cards[0].id, laneId: twelve.id }] } })
  assert.equal(right.correct, true, 'before this, every board of a published course answered 404 not_found')
  assert.equal(right.release.reveal.text, 'Twelve people, from 1969 to 1972.')
})

test('forPublish refuses a draft that is not drafted yet, and another person\'s draft', async () => {
  const w = world({ draft: BIG_DRAFT })
  const started = await w.builder.start(guest, { topic: 'The race to the Moon' })
  await assert.rejects(w.builder.forPublish(guest, { draftId: started.draftId }), (e) => e.status === 409 && e.code === 'draft_not_ready')
  const { w: w2, out } = await built(ann)
  await assert.rejects(w2.builder.forPublish({ kind: 'person', userId: 'bob' }, { draftId: out.draftId }), (e) => e.status === 404)
})

test('the public course meteor wiring: publish readies the build first, and courseDrafts is defined once', () => {
  const courses = read('web/app/server/learn/public-courses-meteor.js')
  // the publisher's prepare is the builder's forPublish, and publish runs it before it reads the draft
  assert.match(courses, /prepare: \(principal, draftId, options = \{\}\) => publicCourseBuilder\.forPublish\(principal, \{ draftId, \.\.\.options \}\)/)
  assert.match(read('web/app/server/learn/public-publish.mjs'), /async function publish\(principal, input = \{\}\) \{[\s\S]*?if \(prepare\) await prepare\(principal, input\.draftId, \{ review: true \}\)\s*\n\s*const draft = await ownDraft/)
  assert.doesNotMatch(courses, /new Mongo\.Collection\('courseDrafts'\)/, 'Meteor refuses a second collection of the same name')
  assert.match(read('web/app/server/learn/public-builder-meteor.js'), /new Mongo\.Collection\('courseDrafts'\)/)
  assert.match(read('web/app/server/learn/public-builder-meteor.js'), /grade: \{ read: readPlacements, quiz: gradeQuiz \}/)
})

// ---- the checklist ---------------------------------------------------------------------------------------------------

test('a section with two exhibits compiles: each exhibit after the first is a reading stop of its own', async () => {
  const { out } = await built(ann)
  assert.equal(out.slates.ok, true, JSON.stringify(out.slates))
  const { w, out: again } = await built(ann)
  const final = await w.builder.finalScript(ann, { draftId: again.draftId })
  const s1 = final.script.steps.filter((s) => s.kind === 'exhibit' && s.era === 's1').map((s) => s.pathStepId)
  assert.deepEqual(s1, ['s1-read', 's1-read-2'])
  assert.ok(final.path.some((p) => p.stepId === 's1-read-2'))
})

test('the draft carries the quality checklist; each failing item that the builder can fix says how', async () => {
  const w = world()
  const out = await ready(w)
  assert.equal(out.quality.ok, false)
  const failing = Object.fromEntries(out.quality.items.filter((i) => !i.pass).map((i) => [i.id, i]))
  assert.ok(failing.exhibits && failing.steps && failing.sections, Object.keys(failing).join())
  assert.equal(failing.exhibits.fix.action, 'revise')
  // the item's hint, and the length the fix must stay within (an added exhibit swaps for something, never only adds)
  assert.ok(failing.exhibits.fix.message.startsWith(failing.exhibits.fixHint), failing.exhibits.fix.message)
  assert.match(failing.exhibits.fix.message, /within 19\.5 minutes/)
  assert.ok(['s1', 's2'].includes(failing.exhibits.fix.sectionId))
  assert.equal(failing.sections.fix, undefined, 'nothing in the builder adds a section: no dead Fix this')
  for (const item of out.quality.items.filter((i) => i.fix)) {
    assert.ok(out.sections.some((s) => s.sectionId === item.fix.sectionId), `${item.id} fixes a section the draft has`)
    if (item.fix.action === 'revise') assert.ok(item.fix.message.length > 0 && item.fix.message.length <= 600)
  }
  // Fix this is a revise of that section with the item's hint: it works as any revise does
  const fixed = await w.builder.revise(guest, { draftId: out.draftId, sectionId: failing.exhibits.fix.sectionId, message: failing.exhibits.fix.message })
  assert.ok(fixed.sections.find((s) => s.sectionId === failing.exhibits.fix.sectionId).pending, 'the fix waits to be kept, like any revision')
})

test('a finale left out is fixed by keeping it again', async () => {
  const w = world()
  const out = await ready(w)
  const after = await w.builder.discard(guest, { draftId: out.draftId, sectionId: 'finale' })
  const finale = after.quality.items.find((i) => i.id === 'finale')
  assert.equal(finale.pass, false)
  assert.deepEqual(finale.fix, { action: 'keep', sectionId: 'finale' })
})

test('readinessOf: items nothing in the builder can fix carry no fix', () => {
  const final = { script: { v: 1, eras: [], steps: [] }, minutes: 15, eraCheckQuestions: {}, sensitive: [], rubric: null }
  const out = readinessOf(final, [{ sectionId: 's1', kind: 'section', status: 'proposed', steps: [] }], { now: NOW.getTime() })
  for (const id of ['verified', 'sections', 'length', 'duplicate_own', 'size', 'reputable']) {
    const item = out.items.find((i) => i.id === id)
    if (item) assert.equal(item.fix, undefined, id)
  }
})

// the draft's sections as qualityOf hands them to readinessOf
const sectionsOf = (row) => row.sections.map((s) => ({ sectionId: s.sectionId, kind: s.kind, status: s.status, title: s.versions[s.current].title, advice: s.advice || [], steps: s.versions[s.current].steps.map((st) => ({ id: st.id, kind: st.kind })) }))

test('readinessOf: Fix this finds the section after it was revised (s2r1-...) and from a section\'s title (era checks)', async () => {
  const { w, out } = await built(ann)
  const final = await w.builder.finalScript(ann, { draftId: out.draftId })
  const sections = sectionsOf(w.drafts.docs().find((d) => d._id === out.draftId))
  // a revised section's step (revise numbers its part s2r1) with no cite
  const asked = final.script.steps.find((s) => (s.kind === 'predict' || s.kind === 'check') && s.era === 's2') || final.script.steps.find((s) => s.kind === 'predict' || s.kind === 'check')
  assert.ok(asked, 'the course asks something')
  const era = asked.era
  const uncited = structuredClone(final)
  const step = uncited.script.steps.find((s) => s.id === asked.id)
  step.id = `${era}r1-2`
  step.cites = []
  const cites = readinessOf(uncited, sections, { now: NOW.getTime() }).items.find((i) => i.id === 'cites')
  assert.equal(cites.pass, false)
  assert.match(cites.detail, new RegExp(`${era}r1-2`))
  assert.equal(cites.fix?.sectionId, era, 'the revised section is the one to fix, not no Fix this at all')
  // a section whose check is short is named by its title only
  const short = structuredClone(final)
  const check = short.script.steps.find((s) => s.kind === 'eraCheck' && s.era === 's2')
  short.eraCheckQuestions = Object.fromEntries(Object.keys(final.eraCheckQuestions).map((id) => [id, id.startsWith('s2') ? 1 : final.eraCheckQuestions[id]]))
  if (check?.questions) check.questions = check.questions.slice(0, 1)
  const checks = readinessOf(short, sections, { now: NOW.getTime() }).items.find((i) => i.id === 'era_checks')
  assert.equal(checks.pass, false, JSON.stringify(checks))
  assert.equal(checks.fix?.sectionId, 's2', checks.detail)
})

test('readinessOf: sources checked over a day ago do not hold Publish back (publish checks them again), and publish does', async () => {
  const { w, out } = await built(ann)
  const final = await w.builder.finalScript(ann, { draftId: out.draftId })
  const sections = sectionsOf(w.drafts.docs().find((d) => d._id === out.draftId))
  const later = NOW.getTime() + 3 * 24 * 3600 * 1000
  const quality = readinessOf(final, sections, { now: later })
  const verified = quality.items.find((i) => i.id === 'verified')
  assert.equal(verified.pass, false, 'still shown as not checked recently')
  assert.equal(verified.severity, 'warn')
  assert.equal(verified.fix, undefined, 'no dead Fix this')
  assert.match(verified.detail, /Publish checks them again first\./)
  assert.equal(quality.ok, true, JSON.stringify(quality.items.filter((i) => !i.pass)))
  // and publish does check them again: an unconfirmed source refuses the publish
  await w.builder.forPublish(ann, { draftId: out.draftId })
  const pub = publishWorld(w.drafts)
  const gone = async () => ({ status: 404, confirmed: false, reason: 'not_found' })
  const strict = createPublicCoursePublisher({
    items: pub.items, versions: pub.versions, events: pub.events, secrets: pub.secrets, drafts: w.drafts,
    newId: () => 'idx', now: () => later, loadUser: async (userId) => ({ _id: userId, name: 'Ann Baker' }),
    caps: { takePublish: async () => {} }, verifier: { checkArtifact: gone, checkQuote: gone, checkVideo: gone }, slates: pub.slateWorld.publisher,
  })
  await assert.rejects(strict.publish(ann, { draftId: out.draftId, topic: 'history' }), (e) => e.status === 422 && e.code === 'sources_unconfirmed')
})

test('publishEntry: each exhibit fact is what its own source was checked to say', async () => {
  const { w, out } = await built(ann)
  await w.builder.forPublish(ann, { draftId: out.draftId })
  const row = w.drafts.docs().find((d) => d._id === out.draftId)
  const facts = row.entry.steps.flatMap((s) => s.facts || [])
  assert.ok(facts.length >= 2)
  assert.ok(facts.some((f) => /landed on the Moon on July 20, 1969/.test(f.text)), JSON.stringify(facts))
  for (const step of row.entry.steps.filter((s) => (s.facts || []).length > 1)) assert.equal(new Set(step.facts.map((f) => f.text)).size, step.facts.length, `${step.stepId}: one fact per source, not one line repeated`)
})

test('publishEntry: the library entry from finalScript, with a hex badge color and the audience as the level', () => {
  const final = {
    title: 'T', summary: 'S', badgeName: 'B', audience: 'deep', minutes: 15,
    script: { v: 1, eras: [{ id: 'opening', palette: { accent: 'red' } }, { id: 's1', palette: { accent: '#123456' } }], steps: [{ id: 's1-1', kind: 'chapter', title: 'Ch', pathStepId: 's1-read' }] },
    path: [{ stepId: 's1-read', kind: 'read' }, { stepId: 's1-check', kind: 'check' }], checks: { 's1-check': { questions: [{ type: 'truefalse', prompt: 'x', answer: true }] } },
  }
  const entry = publishEntry(final)
  assert.equal(entry.course.level, 'advanced')
  assert.equal(entry.course.badge.color, '#123456')
  assert.equal(entry.course.badge.name, 'B')
  assert.deepEqual(entry.steps.map((s) => [s.stepId, s.kind, s.title]), [['s1-read', 'read', 'Ch'], ['s1-check', 'check', 'Section check']])
  assert.equal(entry.steps[1].questions.length, 1)
  assert.notEqual(entry.script, final.script, 'a copy')
})

test('publishEntry: every audience is a level the library takes (some is core, never intermediate)', () => {
  const base = { title: 'T', summary: 'S', badgeName: 'B', minutes: 15, script: { v: 1, eras: [], steps: [] }, path: [], checks: {} }
  for (const audience of ['new', 'some', 'deep', undefined]) {
    const level = publishEntry({ ...base, audience }).course.level
    assert.ok(COURSE_LEVELS.includes(level), `${audience}: ${level}`)
  }
  assert.equal(publishEntry({ ...base, audience: 'some' }).course.level, 'core')
})

// ---- trying the preview --------------------------------------------------------------------------------------------

const boardsOf = (course) => course.slates.flatMap((s) => s.boards)

test('courses.build.try grades a preview answer against the draft\'s keys and gives its reveal; nothing is saved', async () => {
  const w = pageWorldFrom(await built(ann))
  const preview = await w.builder.preview(ann, { draftId: w.draftId })
  assert.equal(JSON.stringify(preview.course).includes('Twelve people, from 1969 to 1972'), false, 'the preview never holds the reveal')
  const predict = boardsOf(preview.course).find((b) => b.kind === 'predict' && JSON.stringify(b.model).includes('Twelve'))
  assert.ok(predict, 'the prediction is a native board on the slate')
  const lanes = predict.model.lanes.filter((l) => l.id !== predict.model.quiz.tray)
  const card = predict.model.cards[0]
  const twelve = lanes.find((l) => /Twelve/.test(l.title || l.label || JSON.stringify(l))) || lanes[1]
  const before = JSON.stringify(w.drafts.docs())
  const right = await w.builder.tryAnswer(ann, { draftId: w.draftId, componentId: predict.id, answer: { placements: [{ cardId: card.id, laneId: twelve.id }] } })
  assert.equal(right.preview, true)
  assert.equal(right.correct, true)
  assert.equal(right.reveal, 'Twelve people, from 1969 to 1972.')
  assert.deepEqual(right.release.reveal.notes.length > 0, true)
  const six = lanes.find((l) => l.id !== twelve.id)
  const wrong = await w.builder.tryAnswer(ann, { draftId: w.draftId, componentId: predict.id, answer: { placements: [{ cardId: card.id, laneId: six.id }] } })
  assert.equal(wrong.correct, false)
  assert.equal(JSON.stringify(w.drafts.docs()), before, 'trying saves nothing on the draft')
  assert.equal(w.ai.calls.filter((c) => c.function_call || c.search).length, w.callsAtReady, 'no agent call')
})

test('courses.build.try by step, for an agent: without an answer the board comes back (chips and columns, no key), then it is answered by step', async () => {
  const w = pageWorldFrom(await built(ann))
  const status = await w.builder.status(ann, { draftId: w.draftId })
  const draft = status.drafts ? status.drafts[0] : status
  // the step id an agent reads from courses.build.status (get_course_build), never a board id from the far larger preview
  const step = draft.sections.flatMap((s) => s.steps || []).find((st) => st.kind === 'predict' && /How many people walked/.test(st.prompt || ''))
  assert.ok(step, 'the prediction is a step the agent can name')
  const board = await w.builder.tryAnswer(ann, { draftId: w.draftId, stepId: step.id })
  assert.deepEqual([board.correct, board.preview, board.stepId, board.kind], [null, true, step.id, 'predict'])
  assert.equal(board.componentId, `${step.id}__board`)
  const q = board.board.questions[0]
  assert.ok(q.cards.length === 1 && q.columns.length === 2, JSON.stringify(board.board))
  assert.deepEqual(q.columns.map((c) => c.label), ['Six', 'Twelve'])
  assert.equal(JSON.stringify(board).includes('Twelve people, from 1969 to 1972'), false, 'reading the board releases nothing')
  assert.equal(JSON.stringify(board).includes('"keys"'), false, 'and holds no key')
  const twelve = q.columns.find((c) => c.label === 'Twelve')
  const right = await w.builder.tryAnswer(ann, { draftId: w.draftId, stepId: step.id, answer: { placements: [{ cardId: q.cards[0], laneId: twelve.id }] } })
  assert.equal(right.correct, true)
  assert.equal(right.reveal, 'Twelve people, from 1969 to 1972.')
  await assert.rejects(w.builder.tryAnswer(ann, { draftId: w.draftId }), (e) => e.status === 400 && e.code === 'invalid_request')
  await assert.rejects(w.builder.tryAnswer(ann, { draftId: w.draftId, stepId: 's9-9' }), (e) => e.status === 404)
})

test('courses.build.try: a poll answers ungraded, a section check is graded at 75%, an unknown board is not found', async () => {
  const w = pageWorldFrom(await built(ann))
  const preview = await w.builder.preview(ann, { draftId: w.draftId })
  const poll = boardsOf(preview.course).find((b) => b.kind === 'quick-poll')
  const lane = poll.model.lanes.find((l) => l.id !== poll.model.quiz.tray)
  const voted = await w.builder.tryAnswer(ann, { draftId: w.draftId, componentId: poll.id, answer: { placements: [{ cardId: poll.model.cards[0].id, laneId: lane.id }] } })
  assert.equal(voted.correct, null)
  const era = boardsOf(preview.course).find((b) => b.role === 'era-check')
  assert.ok(era, 'each section check is a graded board')
  const keyed = await w.builder.tryAnswer(ann, { draftId: w.draftId, componentId: era.id, answer: { placements: era.model.cards.slice(0, 1).map((c) => ({ cardId: c.id, laneId: era.model.lanes.find((l) => l.id !== era.model.quiz.tray).id })) } })
  assert.equal(typeof keyed.score, 'number')
  assert.equal(keyed.correct, keyed.percent >= 75)
  await assert.rejects(w.builder.tryAnswer(ann, { draftId: w.draftId, componentId: 'nope', answer: { text: 'x' } }), (e) => e.status === 404)
  await assert.rejects(w.builder.tryAnswer({ kind: 'person', userId: 'bob' }, { draftId: w.draftId, componentId: poll.id, answer: { placements: [] } }), (e) => e.status === 404)
})

// r2w2-1213: the builder preview's warm-up spectrum ("Before we start: where do you stand?") answers in its own tagged
// shape ({ t: 'values', at }), as learn.respond takes it. The action's input schema only took { placements } or { text },
// so the preview's answer was refused before it reached the builder and the warm-up could not be answered.
test('courses.build.try takes a spectrum\'s own answer ({ t: values, at }) through the action\'s schema: ungraded, nothing saved', async () => {
  const w = pageWorldFrom(await built(ann))
  const preview = await w.builder.preview(ann, { draftId: w.draftId })
  const spectrum = boardsOf(preview.course).find((b) => b.kind === 'spectrum')
  assert.ok(spectrum, 'the draft opens with a spectrum')
  const action = createAppRegistry().get('courses.build.try')
  const locked = new Set((spectrum.model.behaviour?.rules || []).filter((r) => r.kind === 'locked').flatMap((r) => r.cards || []))
  const chip = spectrum.model.cards.find((c) => !locked.has(c.id))
  assert.ok(chip, 'the spectrum has a marker to place')
  const { min = 0, max = 100 } = spectrum.model.axis || {}
  const input = { draftId: w.draftId, componentId: spectrum.id, answer: { t: 'values', at: { [chip.id]: (min + max) / 2 } } }
  assert.equal(validate(action.input, input), null, 'the action\'s schema takes a tagged answer')
  assert.equal(validate(action.input, { ...input, answer: { t: 'guess' } })?.path?.includes('t'), true, 'an unknown tag is still refused')
  assert.notEqual(validate(action.input, { ...input, answer: { at: { x: 1 }, extra: 1 } }), null, 'and nothing outside the answer shapes')
  const before = JSON.stringify(w.drafts.docs())
  const out = await w.builder.tryAnswer(ann, input)
  assert.deepEqual([out.preview, out.correct, out.kind], [true, null, 'spectrum'])
  assert.equal(JSON.stringify(w.drafts.docs()), before, 'trying saves nothing on the draft')
  await assert.rejects(w.builder.tryAnswer(ann, { ...input, answer: { t: 'values', at: {} } }), (e) => e.status === 400)
})

test('courses.build.try without the engine grader is not available, never a wrong grade', async () => {
  const { w, out } = await built(ann)
  await assert.rejects(w.builder.tryAnswer(ann, { draftId: out.draftId, componentId: 'x', answer: { text: 'x' } }), (e) => e.status === 501)
})

test('courses.build.try is on every surface, a guest too, and audits nothing (it saves nothing)', () => {
  const action = createAppRegistry().get('courses.build.try')
  assert.ok(action)
  assert.deepEqual([...action.principals].sort(), ['agent', 'guest', 'person'])
  assert.equal(action.tool.name, 'try_course_component')
  assert.equal(action.mounts.http.path, '/courses/builds/{draftId}/try')
  assert.ok(action.audit?.off)
})

/** A built draft with a builder that has the grader (the meteor wiring), over the same stores. */
function pageWorldFrom({ w, out }) {
  const builder = createPublicCourseBuilder({
    drafts: w.drafts,
    caller: async (p) => (p?.userId ? { userId: p.userId, guest: p.kind === 'guest' } : null),
    caps: w.service, request: (o, p) => w.ai.request(o, p), search: (o, p) => w.ai.search(o, p),
    verifier: { verifySources: async () => ({ confirmed: [], dropped: [] }) },
    grade: GRADE, newId: () => 'unused', now: () => w.clock.at,
  })
  return { ...w, builder, draftId: out.draftId, callsAtReady: w.ai.calls.filter((c) => c.function_call || c.search).length }
}

