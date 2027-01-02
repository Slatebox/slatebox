// A9, switch over: a course IS a slate, and nothing else plays one. /library/<slug>/play mounts the course's real slates
// in the presenter's learn mode (CourseSlatePlayer); the old DOM player, its step renderers and playerParts are gone,
// with no fallback. Both library courses (the AI course with its own script, Security awareness made from its course)
// are compiled and published as slates and play end to end: every stop opened, every gate's smart component answered
// on the server, the badge earned. The course builder publishes agent-built courses through the same compiler. A
// preview server (test) seeds both courses; production keeps them held.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { gradeQuiz, readPlacements, validateWorkshop } from 'slateboxjs/workshops/model'
import { HELD_LIBRARY_COURSES, LIBRARY_COURSES, PREVIEW_ENVS, SEEDED_LIBRARY_COURSES, seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse, forClient, slateOperations } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { scriptFromCourse } from '../web/app/imports/api/common/learn/course-script.mjs'
import { barCrumb, savePoint } from '../web/app/imports/api/common/learn/course-bar.mjs'
import { buildCourseEntry } from '../web/app/imports/api/common/learn/course-build.mjs'
import {
  answerOfChange, askedStart, claimAction, claimNotes, componentGate, courseBoardSpecs, coursePlayable, eraPalette, gatesOf, REFLECT_WORDS, reflectView, slateShareOf, stopComponent,
} from '../web/app/imports/api/common/learn/course-play.mjs'
import { noteId } from '../web/app/imports/api/common/learn/course-layout.mjs'
import { COURSE_PACK_PREFIX, compiledCourse, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { buildEntry, describeEntry } from '../web/app/server/audit/events.mjs'
import { createCoursePublisher } from '../web/app/server/learn/course-publish.mjs'
import { createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import { createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createCourseBuilder } from '../web/app/server/learn/builder.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { courseSlateBoards, readStepSlate } from '../web/app/server/methods/presentationStepSlateRead.mjs'
import { mountLiveDeck, learnerOptions } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { mountLiveDeckStack } from '../web/app/imports/ui/components/presentations/liveDeckStack.mjs'
import buildActions from '../web/app/server/actions/learn-build.mjs'
import { libraryCollection } from './library-test-stores.mjs'
import { AI_2010_2026_CLASSIC } from './fixtures/classic-courses/index.mjs'

const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const LIVE_AI = AI
const SEC = LIBRARY_COURSES.find((entry) => entry.slug === 'security-awareness')
const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const person = (userId) => ({ kind: 'person', userId })
const json = (value) => JSON.stringify(value)

// ---- the world: the library seeded through the real publisher, enrollments over the published versions --------------

function store(rows = []) {
  const c = libraryCollection(rows)
  c.deleteMany = async () => ({ deletedCount: 0 })
  return c
}

async function world(courses = [AI, SEC]) {
  let clock = Date.parse('2026-12-04T08:00:00Z')
  const now = () => clock
  const slates = store(); const events = store(); const access = store(); const presentations = store(); const keysCol = store()
  const saveCore = createSlateSaveCore({ slates, events, now })
  const keys = createLearnKeys({ collection: keysCol, now })
  let share = 0; let key = 0
  const publisher = createCoursePublisher({
    saveCore, slates, access, presentations, keys, generateShareId: async () => 'sh' + String(share += 1).padStart(6, '0'),
    applyPlan: applyPlanToJSON, validate: validateWorkshop, linkTo: (id) => `https://app.test/canvas/${id}`, newKey: () => 'k' + (key += 1), now,
  })
  const items = store(); const versions = store(); const libEvents = store(); const secrets = store()
  let n = 0
  const report = await seedCoursePack({ items, versions, events: libEvents, secrets, newId: () => 'e' + (n += 1), now, courses, publisher })
  const learnEnrollments = store()
  const learnProgress = store()
  const svc = createEnrollments({
    enrollments: learnEnrollments, responses: store(), items, versions, secrets,
    progress: createLearnProgress({ collection: learnProgress, now }), attempts: createLearnAttempts({ collection: store(), now }),
    grade: { read: readPlacements, quiz: gradeQuiz }, now, appOrigin: () => 'https://app.test', presentations,
    compiledFallback: createCompiledFallback({ courses }),
  })
  // presentations.stepSlate as the player calls it: anyone may read an unlisted course slate by its address
  const stepSlate = (shareId) => readStepSlate({ findSlate: async (id) => slates.docs.find((d) => d.shareId === id) || null, canRead: async () => true }, { shareId })
  return { svc, slates, presentations, publisher, keys, versions, items, report, stepSlate, learnEnrollments, learnProgress, now, tick: (ms) => { clock += ms } }
}

test('a course reminder follows the account to its latest saved stop and camera, even after another visit', async () => {
  const { unfinishedCourse } = await import('../web/app/server/tips/course-reminder.mjs')
  const { makeTips } = await import('../web/app/server/tips/worker.mjs')
  const { quickResume } = await import('../web/app/imports/api/common/learn/course-quick-resume.mjs')
  const w = await world([SEC])
  const day = 86400000
  const ann = person('ann')
  const itemId = COURSE_PACK_PREFIX + SEC.slug
  const db = { collection: key => ({ learnEnrollments:w.learnEnrollments, learnProgress:w.learnProgress, libraryItems:w.items })[key] }
  const candidate = () => unfinishedCourse(db, ann.userId, w.now())
  const state = await w.svc.enroll(ann, { itemId })
  const tour = state.slates.tour
  const save = async (index, event = 'open') => {
    const { stopId, stepId } = savePoint(tour, index, state.script.steps.map(s=>s.id))
    const cam = { slateKey:tour.steps[index].slate, viewbox:{ x:100+index, y:320, width:800, height:480 } }
    await w.svc.step(ann, { itemId, stepId:stepId || stopId, stopId, cam, event })
    return { stopId, cam }
  }
  assert.equal(await candidate(), null, 'opening the course alone is insufficient')
  await save(1)
  w.tick(20000)
  await save(1, 'leave')
  w.tick(3*day)
  const ready = await candidate()
  assert.equal(ready?.itemId, itemId)
  const link = 'a'.repeat(48)
  const message = { link, key:'resumeCourse', itemId:ready.itemId, status:'accepted', at:w.now() }
  const worker = makeTips({ clock:w.now, rows:{ findOne:async q => q._id === ann.userId ? { history:[message] } : null } })
  assert.equal(await worker.follow('other', link, false), null)
  const path = await worker.follow('ann', link, false)
  assert.equal(path, '/library/' + SEC.slug + '/play')
  w.tick(day)
  const later = await save(2)
  assert.deepEqual(await candidate(), { waitUntil:w.now()+3*day })
  const resume = await worker.follow('ann', link, false)
  assert.equal(resume, path)
  const reopened = await w.svc.enroll(ann, { itemId:resume.split('/')[2] })
  assert.equal(quickResume(reopened.slates.tour, reopened.script, reopened.enrollment, reopened.progress), null)
  assert.equal(reopened.enrollment.at, later.stopId)
  assert.deepEqual(reopened.enrollment.cam, later.cam)
  w.tick(30*day)
  assert.equal(await worker.follow('ann', link, false), null)
})

/**
 * The right answer to a stop's board, as the player sends it: a reflection's words; a round 2 board's QuizResponse
 * built from its compiled key (an ungraded spectrum or ranking: any answer); a column board's right placements.
 */
function rightAnswer(stop, model, keys) {
  if (stop.kind === 'reflect') return { text: 'It changed how I work.' }
  const rule = model.behaviour?.rules?.find((r) => r.kind === 'answer')
  if (model.kind === 'axis' && !rule) return { t: 'values', at: { me: 72 } }
  if (model.rank && !rule) return { t: 'order', order: model.cards.map((c) => c.id) }
  const q = rule?.questions?.[0]
  const key = q && keys?.[q.keyRef]
  if (q?.type === 'place') return { t: 'values', at: { ...key.at } }
  if (q?.type === 'estimate') return model.axis.range ? { t: 'ranges', at: { guess: [key.value - 1, key.value + 1] } } : { t: 'values', at: { guess: key.value } }
  if (q?.type === 'tree') return { t: 'parents', parent: { ...key.parent } }
  if (q?.type === 'slot') return { placements: Object.entries(key.slot).map(([laneId, cardId]) => ({ cardId, laneId, index: 0 })) }
  if (rule) return { placements: rightPlacements(model, keys) }
  return { placements: [{ cardId: model.quiz.questions[0].cards[0], laneId: model.quiz.questions[0].lanes[0], index: 0 }] }
}

/** The placements that answer a quiz board right, from its compiled keys. */
function rightPlacements(workshop, keys) {
  const out = []
  const rule = workshop.behaviour.rules.find((r) => r.kind === 'answer')
  for (const q of workshop.quiz.questions) {
    const key = keys[rule.questions.find((x) => x.qid === q.qid).keyRef]
    if (key.lane) out.push({ cardId: q.cards[0], laneId: key.lane, index: 0 })
    else if (key.lanes && Array.isArray(key.lanes)) key.lanes.forEach((laneId) => out.push({ cardId: q.cards[q.lanes.indexOf(laneId)], laneId, index: 0 }))
    else if (key.order) key.order.forEach((cardId, j) => out.push({ cardId, laneId: q.lanes[j], index: 0 }))
    else Object.entries(key.pairs).forEach(([cardId, laneId]) => out.push({ cardId, laneId, index: 0 }))
  }
  return out
}

// ---- the old player is gone ---------------------------------------------------------------------------------------

test('the DOM player is deleted with no fallback: no PlayerSteps, playerParts or CoursePlayerView, no poll, confidence, predict, check or era check renderer', () => {
  for (const gone of ['imports/ui/components/learn/player/PlayerSteps.jsx', 'imports/ui/components/learn/player/playerParts.jsx', 'imports/ui/components/learn/player/CoursePlayerView.jsx']) {
    assert.equal(existsSync(new URL('../web/app/' + gone, import.meta.url)), false, `${gone} is deleted`)
  }
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  const page = app('imports/ui/pages/CoursePlayer.jsx')
  for (const source of [player, page, app('imports/ui/pages/LibraryPlay.jsx')]) {
    assert.doesNotMatch(source, /PlayerSteps|playerParts|CoursePlayerView|learn\/player\//)
    // no step renderer: nothing branches on a script step's kind to draw a question
    assert.doesNotMatch(source, /kind === '(poll|confidence|predict|check|eraCheck|reflect)'|<(Poll|Confidence|Predict|Check|EraCheck|Reflect)Step/)
  }
  assert.match(page, /<CourseSlatePlayer /)
  assert.match(player, /mode: 'learn'/, 'the course plays in the presenter\'s learn mode')
  assert.match(player, /mountPresentation\(\{/)
  assert.match(player, /<CourseBar /, 'the course bar stays fixed on top')
  assert.match(player, /attach: model\.attachWorkshop/, 'every feedback piece is the slate\'s own smart component board')
  // the dead helpers the player alone used went with it
  for (const name of ['playerKey', 'videoEmbed', 'boardQuestions', 'placementsFrom', 'eraOfStep']) assert.doesNotMatch(app('imports/api/common/learn/course-script.mjs'), new RegExp(`export (function|const) ${name}\\b`))
  assert.doesNotMatch(app('imports/api/common/delight.mjs'), /playerDelightEvent/)
})

test('/library/<slug>/play mounts the learn-mode course slate for a course, and a presentation for any other item (both routers)', () => {
  const main = app('client/main.jsx')
  assert.match(main, /<Route path="\/library\/:slug\/play" element={<LibraryPlay \/>} \/>/)
  assert.match(app('imports/ui/SBRoutes.jsx'), /<Route path="\/library\/:slug\/play" element={<LibraryPlay \/>} \/>/)
  const play = app('imports/ui/pages/LibraryPlay.jsx')
  assert.match(play, /answer\?\.item\?\.kind === 'course' \? 'course' : 'other'/)
  assert.match(play, /kind === 'course' \? <CoursePlayer \/> : <Present \/>/)
  // watching a presentation never makes anyone a guest: the item is read before anything enrolls
  assert.doesNotMatch(play, /learnApi|\.enroll\(/)
})

// ---- the player's model --------------------------------------------------------------------------------------------

test('the player model: what plays, the stop\'s component, gates from saved answers, the era palette, a learner\'s move', () => {
  // the player's gate logic over every classic kind (the AI course as it was before round 2: it has a poll)
  const AI = AI_2010_2026_CLASSIC
  const compiled = forClient(compileCourse(AI.script, { path: AI.steps }))
  const tour = compiled.tour
  assert.equal(coursePlayable({ slates: { root: 'sh1', tour }, enrollment: { version: 1, latestVersion: 1 } }), 'play')
  assert.equal(coursePlayable({ enrollment: { version: 1, latestVersion: 2 } }), 'latest', 'an older version moves to the latest')
  assert.equal(coursePlayable({ enrollment: { version: 2, latestVersion: 2 } }), 'unavailable', 'no fallback player')
  const gated = tour.steps.findIndex((s) => s.gate)
  assert.equal(stopComponent(tour, gated), tour.steps[gated].gate.component)
  assert.equal(stopComponent(tour, 0), null)
  assert.equal(stopComponent({ steps: [{ boards: ['b1', 'b2'] }] }, 0), 'b1')
  assert.deepEqual(componentGate(null, 'passed'), { answered: false, passed: false })
  assert.deepEqual(componentGate({ correct: false }, 'passed'), { answered: true, passed: false }, 'a wrong graded answer holds a passed gate')
  assert.deepEqual(componentGate({ correct: true }, 'passed'), { answered: true, passed: true })
  assert.deepEqual(componentGate({ correct: null }, 'answered'), { answered: true, passed: true }, 'a poll passes by being answered')
  const poll = tour.steps.find((s) => s.gate && s.kind === 'poll')
  const gates = gatesOf(tour, { [poll.gate.component]: { correct: null } })
  assert.deepEqual(gates[poll.gate.component], { answered: true, passed: true })
  assert.equal(Object.keys(gates).length, new Set(tour.steps.filter((s) => s.gate).map((s) => s.gate.component)).size)
  // the live course: an ungraded spectrum passes by being answered too, and a check group holds only on its last board
  const live = forClient(compileCourse(LIVE_AI.script, { path: LIVE_AI.steps })).tour
  const spectrum = live.steps.find((s) => s.gate && s.kind === 'spectrum')
  assert.deepEqual(gatesOf(live, { [spectrum.gate.component]: { correct: null } })[spectrum.gate.component], { answered: true, passed: true })
  const group = live.steps.find((s) => s.gate?.group)
  assert.equal(group.gate.need, 'passed')
  assert.deepEqual(gatesOf(live, { [group.gate.component]: { correct: false } })[group.gate.component], { answered: true, passed: false })
  for (const step of tour.steps) assert.deepEqual(eraPalette(AI.script, step), (AI.script.eras.find((e) => e.id === step.era) || AI.script.eras[0]).palette)
  assert.equal(askedStart(tour, tour.steps[5].id), tour.steps[5].id)
  const pathStep = tour.steps.find((s) => s.pathStepId)
  assert.equal(askedStart(tour, pathStep.pathStepId), tour.steps.find((s) => s.pathStepId === pathStep.pathStepId).id, 'the course page links a path step')
  assert.equal(askedStart(tour, 'gone'), null)
  assert.equal(slateShareOf({ slates: { k: { shareId: 'sh9' } } }, 'k'), 'sh9')
  assert.equal(slateShareOf({ slates: {} }, 'k'), null)
  assert.deepEqual(answerOfChange({}, { cardId: 'words', write: { cardId: 'words', text: 'Mine' } }), { write: 'Mine' })
  assert.deepEqual(answerOfChange({ m: 1 }, { cardId: 'c', laneId: 'l' }), { move: { cardId: 'c', laneId: 'l' }, model: { m: 1 } })
  for (const change of [null, { cardToNote: {} }, { rename: 'x', cardId: 'c', laneId: 'l' }, { edits: [] }, { laneId: 'l' }]) assert.equal(answerOfChange({}, change), null, 'a learner never edits the board itself')
  assert.deepEqual(courseBoardSpecs([{ id: 'a', model: {} }, { id: 'b' }, null, { model: {} }]).map((b) => b.id), ['a'])
  // a course made from its course (Security awareness) has one era named as the course: the bar never says it twice
  const sec = scriptFromCourse(SEC)
  const era = sec.eras.find((e) => e.id !== 'opening')
  assert.equal(era.title, SEC.course.title)
  assert.deepEqual(barCrumb({ title: SEC.course.title, eras: sec.eras, stop: { era: era.id, kind: 'exhibit', title: 'Spot a phishing message' } }), { course: SEC.course.title, era: '', stop: 'Spot a phishing message' })
  const aiEra = AI.script.eras.find((e) => e.id !== 'opening')
  assert.notEqual(barCrumb({ title: AI.title, eras: AI.script.eras, stop: { era: aiEra.id, kind: 'exhibit', title: 'x' } }).era, '', 'an era of its own is still said')
})

// ---- seeding: test plays both, production keeps them held ---------------------------------------------------------

test('a reflection says its words are saved once they are, and is the prompt again while changed or cleared', () => {
  const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const LIVE_AI = AI
  const course = forClient(compileCourse(AI.script, { path: AI.steps }))
  const board = course.slates.flatMap((sl) => sl.boards).find((b) => b.model?.behaviour?.rules?.some((r) => r.kind === 'write'))
  assert.ok(board, 'the course has a reflection')
  const model = board.model
  const card = model.cards[0]
  assert.equal(card.label, REFLECT_WORDS.prompt, 'compiled with the prompt')
  const saved = reflectView(model, true)
  assert.equal(saved.cards.find((c) => c.id === card.id).label, 'Your answer, saved')
  assert.equal(saved.lanes.find((l) => l.id === card.laneId).label, 'Your answer, saved', 'the card\'s column reads saved over the learner\'s words')
  assert.deepEqual(saved.behaviour, model.behaviour, 'rules untouched')
  assert.deepEqual(saved.cards.map((c) => c.id), model.cards.map((c) => c.id))
  const again = reflectView(saved, false)
  assert.equal(again.cards.find((c) => c.id === card.id).label, REFLECT_WORDS.prompt, 'edited again: the prompt')
  assert.equal(again.lanes.find((l) => l.id === card.laneId).label, REFLECT_WORDS.lane)
  const quiz = course.slates.flatMap((sl) => sl.boards).find((b) => b.model?.quiz)
  assert.equal(reflectView(quiz.model, true), quiz.model, 'any other board is left as it was')
  // the player: a write shows the prompt while it saves, then saved (or the prompt again when cleared or refused);
  // a reflection already written opens saved
  const player = readFileSync(new URL('../web/app/imports/ui/components/learn/CourseSlatePlayer.jsx', import.meta.url), 'utf8')
  assert.match(player, /showReflect\(id, false\)\s*const kept = \(await check\.onWrite\(answer\.write\)\) === true\s*showReflect\(id, kept \? Boolean\(String\(answer\.write\)\.trim\(\)\) : false\)/)
  assert.match(player, /written && writeRule\(b\.model\) \? reflectView\(b\.model, true\)/)
})

test('the finale\'s Claim your badge note is never a dead control: it names a real note of each course, opens the certificate, or says what is left', () => {
  for (const entry of [AI, SEC]) {
    const compiled = compileCourse(entry.script || scriptFromCourse(entry), { path: entry.steps })
    const ids = claimNotes(compiled.tour, noteId)
    assert.ok(ids.size >= 1, `${entry.slug}: the finale has a claim note`)
    const nodes = new Map(compiled.slates.flatMap((slate) => slate.nodes.map((node) => [node.options?.id ?? node.id, node])))
    for (const id of ids) assert.ok(nodes.has(id), `${entry.slug}: ${id} is a note on the course slate`)
  }
  assert.equal(claimNotes({ steps: [{ id: 'finale', kind: 'finale' }] }, null).size, 0, 'no note ids without the layout\'s noteId')
  assert.deepEqual(claimAction({ progress: { complete: true, credential: { verifyUrl: 'https://app.slatebox.com/verify/abc' } } }), { open: 'https://app.slatebox.com/verify/abc' })
  assert.equal(claimAction({ progress: { credential: { verifyUrl: 'javascript:alert(1)' } } }), null, 'only a web address opens')
  // with no certificate to open, it brings the end card back, which says where they stand (learn-course-cards.test.mjs)
  for (const progress of [null, { complete: true }, { percent: 40, done: 2, required: 5 }]) assert.equal(claimAction({ progress }), null)
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /claims\.current = claimNotes\(tour, layout\.noteId\)/)
  assert.match(player, /g\.setAttribute\('role', 'link'\)/, 'a link the tap zones and the keyboard leave to it')
  assert.match(player, /claimAction\(\{ progress: progressRef\.current \}\)[\s\S]{0,1200}setEnd\(\(had\) => \(\{ \.\.\.had, aside: false \}\)\)/)
  // the check strip reads on a dark course slate: the waiting words and a turned-off arrow wear the era's ink
  const strip = app('imports/ui/components/learn/CheckBar.jsx')
  assert.match(strip, /'& \[data-check-wait\]': \{ color: p\.ink/)
  assert.match(strip, /data-check-wait="">Opening your attempt/)
  assert.match(strip, /'& \.MuiButton-root\.Mui-disabled, & \.MuiIconButton-root\.Mui-disabled': \{ color: p\.ink/)
})

test('a preview server (dev, test, stage) seeds every course; production and a self-hosted server seed them all too since nothing is held (owner, 2026-12-06)', () => {
  for (const env of ['dev', 'test', 'stage']) {
    assert.ok(PREVIEW_ENVS.has(env))
    // and the catalog courses (2026-12-05), which previews played first
    assert.deepEqual(seededLibraryCourses(env).map((e) => e.slug), ['ai-2010-2026', 'security-awareness', 'incident-response', 'ransomware-tabletop', 'ai-literacy-at-work', 'git-for-teams', 'secure-your-startup', 'threat-modeling-as-a-team', 'personal-data-at-work', 'accessibility-for-product-teams', 'backprop-from-scratch', 'gpt-from-scratch', 'transformer-visually', 'tokenizer-from-scratch', 'bigrams-to-mlp', 'evals-for-llm-apps', 'check-before-you-share', 'agents-on-your-canvas', 'your-first-week-here'], env)
  }
  for (const env of ['prod', 'selfhost', undefined, 'anything']) {
    const slugs = seededLibraryCourses(env).map((e) => e.slug)
    // owner, 2026-12-06 (publish everything on TEST): the catalog courses ship beside the first two
    assert.deepEqual(slugs, ['ai-2010-2026', 'security-awareness', 'incident-response', 'ransomware-tabletop', 'ai-literacy-at-work', 'git-for-teams', 'secure-your-startup', 'threat-modeling-as-a-team', 'personal-data-at-work', 'accessibility-for-product-teams', 'backprop-from-scratch', 'gpt-from-scratch', 'transformer-visually', 'tokenizer-from-scratch', 'bigrams-to-mlp', 'evals-for-llm-apps', 'check-before-you-share', 'agents-on-your-canvas', 'your-first-week-here'], `${env}: every course ships`)
    for (const slug of slugs) assert.ok(!HELD_LIBRARY_COURSES.has(slug))
    assert.equal(HELD_LIBRARY_COURSES.size, 0, `${env}: nothing held`)
  }
  assert.deepEqual(SEEDED_LIBRARY_COURSES.map((e) => e.slug), seededLibraryCourses('prod').map((e) => e.slug))
  assert.match(app('server/learn/meteor.js'), /const SEEDED_LIBRARY_COURSES = seededLibraryCourses\(Meteor\.settings\.public\?\.env\)/)
})

// ---- both courses through the compiler, published, played end to end ------------------------------------------------

test('both library courses are rebuilt through the compiler and published as real slates; each slate carries its boards for the player, never an answer', async () => {
  const w = await world()
  assert.deepEqual(w.report.failed, [])
  for (const entry of [AI, SEC]) {
    const itemId = COURSE_PACK_PREFIX + entry.slug
    const version = w.versions.docs.find((v) => v.itemId === itemId)
    assert.ok(version.compiled?.root, `${entry.slug} is published as slates`)
    const compiled = compiledCourse(entry)
    assert.equal(json(compiled), json(compileCourse(entry.script || scriptFromCourse(entry), { path: entry.steps })), 'the same compile the version was published from')
    for (const [key, ids] of Object.entries(version.compiled.slates)) {
      const read = await w.stepSlate(ids.shareId)
      const drawn = JSON.parse(read.slateJSON)
      const own = compiled.slates.find((s) => s.key === key)
      assert.ok(drawn.nodes.length >= own.nodes.length, `${entry.slug}/${key}: the art is baked in as notes`)
      // read whole, not cut down as a person's presentation is: the art, the videos and the links come with it
      const art = own.nodes.filter((n) => n.style?.artwork)
      assert.ok(art.length > 0, `${key}: the compiler baked art in`)
      for (const n of art) assert.ok(json(drawn.nodes.find((d) => String(d.options.id) === n.id)?.options || {}).includes('artwork'), `${key}/${n.id}: its art reaches the player`)
      const media = own.nodes.filter((n) => n.media)
      for (const n of media) assert.ok(drawn.nodes.find((d) => String(d.options.id) === n.id), `${key}/${n.id}: its video note reaches the player`)
      assert.deepEqual(read.boards.map((b) => b.id).sort(), own.boards.map((b) => b.id).sort(), `${entry.slug}/${key}: every board of the slate comes with it`)
      for (const b of read.boards) {
        assert.ok(b.model?.lanes?.length || b.model?.cards?.length, `${b.id} is a smart component board`)
        assert.ok(b.scope && b.origin, `${b.id} is placed where the compiler put it`)
      }
      // no answer key, reveal or explanation in what the player reads
      const text = json(read)
      for (const keysOf of Object.values(compiled.keys[key] || {})) for (const entryKey of Object.values(keysOf)) assert.ok(!text.includes(json(entryKey)), `${key}: no key in the player's read`)
      for (const release of Object.values(compiled.releases)) if (release.reveal) assert.ok(!text.includes(release.reveal), 'no reveal before an answer')
    }
  }
  // an ordinary slate carries no boards this way, and is still cut down for the player (a person's pictures stay theirs)
  assert.deepEqual(courseSlateBoards({ options: {}, creative: { model: { workshop: { lanes: [] } }, learn: { componentId: 'x' } } }), [])
  const plain = await readStepSlate({ findSlate: async () => ({ shareId: 'p1', options: { name: 'Mine' }, nodes: [{ options: { id: 'n1', text: 'Hi', image: 'https://example.com/me.png', artwork: { kit: 'x' } } }] }), canRead: async () => true }, { shareId: 'p1' })
  assert.equal(plain.boards, undefined)
  assert.doesNotMatch(plain.slateJSON, /me\.png|artwork/)
})

for (const entry of [AI, SEC]) {
  test(`${entry.slug} plays end to end as a course slate: every stop opened, every gate answered on the server, the course complete`, async () => {
    const w = await world()
    const ann = person('ann')
    const itemId = COURSE_PACK_PREFIX + entry.slug
    const state = await w.svc.enroll(ann, { itemId: entry.slug })
    assert.equal(coursePlayable(state), 'play')
    const tour = state.slates.tour
    const compiled = compiledCourse(entry)
    const keysOf = (componentId) => {
      for (const slate of Object.values(compiled.keys)) if (slate[componentId]) return slate[componentId]
      return null
    }
    // the player's boards, read from the published slates the tour names
    const boards = new Map()
    for (const key of new Set(tour.steps.map((s) => s.slate))) {
      const shareId = slateShareOf(state.slates, key)
      assert.ok(shareId, `the tour's slate ${key} is published`)
      for (const b of (await w.stepSlate(shareId)).boards) boards.set(b.id, b)
    }
    const stepIds = state.script.steps.map((s) => s.id)
    let answered = 0
    let last = null
    for (let i = 0; i < tour.steps.length; i += 1) {
      const stop = tour.steps[i]
      const { stopId, stepId } = savePoint(tour, i, stepIds)
      last = await w.svc.step(ann, { itemId, stepId: stepId || stopId, stopId })
      w.tick(25_000)
      const id = stopComponent(tour, i)
      // a stop's component: its gate's, or a check group's earlier question board (no gate: the group gates on its last)
      if (!id || stop.kind === 'finale') continue
      const board = boards.get(id)
      assert.ok(board, `${stop.id}: its component ${id} is on its slate`)
      const out = await w.svc.respond(ann, { itemId, componentId: id, stepId: stop.id, answer: rightAnswer(stop, board.model, keysOf(id)) })
      assert.equal(out.componentId, id)
      if (stop.gate) {
        const gate = componentGate({ correct: out.correct ?? null }, stop.gate.need)
        assert.ok(stop.gate.need === 'passed' ? gate.passed : gate.answered, `${stop.id}: the gate opens`)
      } else assert.ok(tour.steps.some((t) => t.gate?.group && t.pathStepId === stop.pathStepId), `${stop.id}: an ungated board is a check group's question`)
      answered += 1
      if (out.progress) last = { progress: out.progress }
    }
    // every interactive step, and every question of every era check (a board each): AI 20 + 12, Security 11 + 16 (the
    // practice tree before the phishing check, 2026-12-11)
    const expected = entry.script.steps.filter((s) => s.interactionId).length + entry.steps.filter((s) => s.kind === 'check').reduce((sum, s) => sum + s.questions.length, 0)
    assert.equal(answered, expected, `${answered} components answered`)
    assert.equal(expected, entry === AI ? 32 : 27)
    const after = await w.svc.state(ann, { itemId })
    assert.equal(after.progress.complete, true, 'the course is complete')
    assert.equal(after.enrollment.at, tour.steps.at(-1).id, 'the place is the last stop (resume on any device)')
    assert.equal(Object.keys(after.components).length, answered, 'every answer is the learner\'s own row')
    // the slates everyone reads never moved
    for (const doc of w.slates.docs.filter((d) => d.options.learn.itemId === itemId)) {
      for (const record of [doc.creative, ...Object.values(doc.boards || {})].filter(Boolean)) {
        const model = record.model?.workshop
        if (model?.quiz) assert.ok(model.cards.filter((c) => model.quiz.questions.some((q) => q.cards.includes(c.id))).every((c) => c.laneId === model.quiz.tray), `${record.learn?.componentId}: the board never moves`)
      }
    }
    assert.ok(last)
  })
}

// ---- learn mode: each slate its own boards, a reflection's words, a released reveal ---------------------------------

async function learnStage({ boards, nodes = {}, deck, go = null }) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const doc = dom.window.document
  const host = doc.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: 1440, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: 900, configurable: true })
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const texts = {}
  const slate = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; return this } },
    nodes: { allNodes: [], one: (id) => (nodes[id] ? { setText: (t) => { texts[id] = t } } : null) },
    loadJSON: async () => {}, enablePanZoom() {}, disablePanZoom() {}, effect: () => true, destroy() {},
  }
  slate.camera = new Camera(slate)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate }) } }
  const attached = []
  const attach = (_s, model, opts) => {
    attached.push({ model, opts })
    return { setReadOnly() {}, whenDrawn: async () => {}, pulse() {}, destroy() {}, update() {} }
  }
  const slateJSON = { options: { name: 'course' }, nodes: [] }
  const player = await mountLiveDeck({ host, Slatebox, slateJSON, deck, reduced: true, mode: 'learn', learn: { boards: typeof boards === 'function' ? boards : boards, attach, ...(go && { go }) } })
  return { player, attached, texts, slateJSON, dom }
}

test('learn mode: boards may come per slate (a function of the slate it mounts), a reflection shows the learner\'s own words, a released reveal is drawn for them alone', async () => {
  const deck = { version: 5, steps: [{ id: 's1', box: { x: 0, y: 0, width: 100, height: 100 }, lit: 'all' }, { id: 's2', box: { x: 200, y: 0, width: 100, height: 100 }, lit: 'all' }] }
  const model = { version: 1, lanes: [{ id: 'mine', label: 'Yours' }], cards: [{ id: 'words', label: 'Write', laneId: 'mine' }] }
  let seen = null
  const s = await learnStage({ deck, nodes: { 'reveal-note': true }, boards: (json) => { seen = json; return [{ id: 'r1', model, written: { words: 'What I wrote' } }] } })
  assert.equal(seen, s.slateJSON, 'the function is given the slate JSON the presenter mounted')
  assert.equal(s.attached.length, 1)
  assert.deepEqual(s.attached[0].opts.written, { words: 'What I wrote' })
  assert.equal(s.player.fill([{ id: 'reveal-note', text: 'GPT-3 had 175 billion parameters.' }, { id: 'missing', text: 'x' }]), 1)
  assert.equal(s.texts['reveal-note'], 'GPT-3 had 175 billion parameters.')
  assert.deepEqual(learnerOptions({ boards: () => { throw new Error('x') } }, {}).boards, [], 'a board list that fails draws none')
  assert.deepEqual(learnerOptions({ boards: [1] }, {}).boards, [1])
  s.player.destroy()
  // Next moves where the host says (a stack of slates moves between slates)
  const moves = []
  const t = await learnStage({ deck, boards: [], go: (i) => { moves.push(i) } })
  await t.player.goTo(0, { instant: true })
  t.player.next()
  assert.deepEqual(moves, [1])
  t.player.destroy()
})

test('a course over several slates in learn mode: the stack\'s Next moves between slates, and board, setGate and setTop reach every slate', async () => {
  const AI_SPLIT = compileCourse(AI.script, { path: AI.steps, split: 'era' })
  const draw = (slate) => {
    let doc = { options: { name: slate.title, description: '' }, nodes: [] }
    const ops = slateOperations(slate)
    for (let i = 0; i < ops.length; i += 50) doc = applyPlanToJSON(doc, { message: 'test', operations: ops.slice(i, i + 50) }, { userMessage: 'test', requireMatches: true }).slate
    return doc
  }
  const JSONS = Object.fromEntries(AI_SPLIT.slates.map((s) => [s.key, draw(s)]))
  const boardsBySlate = new WeakMap()
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const doc = dom.window.document
  const host = doc.getElementById('host')
  const made = []
  function Facade() {
    let vb = { x: 0, y: 0, width: 1000, height: 1000 }
    const slate = {
      canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; return this } },
      nodes: { allNodes: [], one: () => null }, loadJSON: async () => {}, enablePanZoom() {}, disablePanZoom() {}, effect: () => true, destroy() {},
    }
    slate.camera = new Camera(slate)
    made.push(slate)
    this.init = async () => ({ v2: slate })
  }
  const attach = (_s, model, opts) => ({ model, opts, setReadOnly() {}, whenDrawn: async () => {}, pulse() {}, destroy() {}, update() {}, setGate() {} })
  const loadSlate = async (key) => {
    const copy = structuredClone(JSONS[key])
    boardsBySlate.set(copy, AI_SPLIT.slates.find((s) => s.key === key).boards)
    return copy
  }
  const rootKey = AI_SPLIT.tour.steps[0].slate
  const rootJSON = await loadSlate(rootKey)
  const ctl = await mountLiveDeckStack({
    host, Slatebox: { slate: Facade }, slateJSON: rootJSON, deck: AI_SPLIT.tour, slateKey: rootKey, loadSlate, start: 0, reduced: true, mode: 'learn',
    learn: { boards: (j) => boardsBySlate.get(j) || [], attach },
  })
  assert.equal(ctl.mode, 'learn')
  // every gate met, so Next walks the whole tour
  for (const step of AI_SPLIT.tour.steps) if (step.gate) ctl.setGate(step.gate.component, { answered: true, passed: true })
  ctl.setTop(64)
  const door = AI_SPLIT.tour.steps.findIndex((s, i) => i > 0 && s.slate !== AI_SPLIT.tour.steps[i - 1].slate)
  assert.ok(door > 0)
  await ctl.goTo(0, { instant: true })
  for (let i = 0; i < door; i += 1) await ctl.next()
  // the switch is the stack's own (it settles in turn)
  for (let k = 0; k < 50 && ctl.slateKey() !== AI_SPLIT.tour.steps[door].slate; k += 1) await new Promise((r) => setTimeout(r, 10))
  assert.equal(ctl.index(), door)
  assert.equal(ctl.slateKey(), AI_SPLIT.tour.steps[door].slate, 'Next at the door moved the stack to the next slate')
  const childBoard = AI_SPLIT.slates.find((s) => s.key === ctl.slateKey()).boards[0]
  if (childBoard) assert.ok(ctl.board(childBoard.id), 'a board of the slate shown is found')
  assert.ok(made.length >= 2, 'a second engine instance for the second slate')
  assert.equal(typeof ctl.fill, 'function')
  ctl.destroy()
})

// ---- agent-built courses come out as slates ------------------------------------------------------------------------

const FACT = (id, text, source) => ({ id, text, source, check: text.slice(0, 30) })
function builtCourse() {
  const course = {
    title: 'Safe sign-in', summary: 'Sign in safely at work.', level: 'beginner', minutes: 20, completion: { passMark: 80 }, badge: { name: 'Safe sign-in', criteria: 'Finish every step.' }, rev: 3,
    path: [
      { stepId: 'l1', kind: 'read', title: 'Strong passwords', slateId: 's1' },
      { stepId: 'c1', kind: 'check', title: 'Check: passwords', slateId: 's2', passMark: 80 },
      { stepId: 'l2', kind: 'read', title: 'Multifactor sign-in', slateId: 's3' },
      { stepId: 'c2', kind: 'check', title: 'Check: multifactor', slateId: 's4' },
    ],
  }
  const build = { steps: {
    l1: { goal: 'Make long, unique passwords.', facts: [FACT('l1-f1', 'Use passwords of at least 16 characters.', 'https://www.cisa.gov/secure-our-world/use-strong-passwords'), { id: 'l1-f2', text: 'No source here.', source: null }] },
    l2: { goal: 'Turn on multifactor sign-in.', facts: [FACT('l2-f1', 'Multifactor sign-in asks for two proofs of who you are.', 'https://www.cisa.gov/MFA')] },
  } }
  const drafts = {
    l1: { notes: [{ text: 'Long beats clever.' }] },
    c1: { questions: [{ type: 'single', prompt: 'How long should a password be?', choices: ['8 characters', '16 characters or more', '4 characters'], answer: '16 characters or more', explain: 'At least 16 characters.', factId: 'l1-f1' }] },
  }
  return { course, build, drafts }
}

test('buildCourseEntry: what the builder kept, as the entry the compiler reads; a check with no kept questions is left out and said', () => {
  const { course, build, drafts } = builtCourse()
  const { entry, skipped } = buildCourseEntry({ projectId: 'p1', course, build, drafts })
  assert.deepEqual(skipped, [{ stepId: 'c2', reason: 'no_questions' }])
  assert.deepEqual(entry.steps.map((s) => s.stepId), ['l1', 'c1', 'l2'])
  assert.deepEqual(entry.steps[0].facts.map((f) => f.id), ['l1-f1'], 'only facts with a source become artifacts')
  assert.deepEqual(entry.steps[0].notes, ['Long beats clever.'])
  assert.equal(entry.steps[1].questions[0].answer, '16 characters or more')
  const compiled = compileCourse(scriptFromCourse(entry), { path: entry.steps })
  const boards = compiled.slates.flatMap((s) => s.boards)
  assert.equal(boards.filter((b) => b.kind === 'quiz').length, 1, 'the kept check is a smart component board')
  const rule = boards.find((b) => b.kind === 'quiz').model.behaviour.rules.find((r) => r.kind === 'answer')
  assert.ok(rule.questions.every((q) => !('answer' in q) && !('lane' in q) && !('lanes' in q)), 'no answer on the board: its key is kept apart')
  assert.ok(Object.keys(compiled.keys).length, 'the answers go to the key store')
  assert.equal(json(compileCourse(scriptFromCourse(entry), { path: entry.steps })), json(compiled), 'deterministic')
})

test('learn.build.slates: an agent-built course is compiled by the one compiler and published as real slates the project owner owns; each run a new version', async () => {
  const { course, build, drafts } = builtCourse()
  const w = await world([])
  const projects = store([{ _id: 'p1', ownerId: 'olga', orgId: 'org1', course }])
  const buildStore = store([{ _id: 'p1', ...build, rev: 1 }])
  const suggestions = store([
    { _id: 'g1', driveId: 'p1', kind: 'step', stepId: 'c1', status: 'applied', created: new Date('2026-12-01'), draft: drafts.c1 },
    { _id: 'g0', driveId: 'p1', kind: 'step', stepId: 'c1', status: 'applied', created: new Date('2026-11-01'), draft: { questions: [] } },
    { _id: 'g2', driveId: 'p1', kind: 'step', stepId: 'l1', status: 'applied', created: new Date('2026-12-01'), draft: drafts.l1 },
    { _id: 'g3', driveId: 'p1', kind: 'step', stepId: 'l2', status: 'discarded', created: new Date('2026-12-02'), draft: { notes: [{ text: 'not kept' }] } },
  ])
  const audits = []
  let p1Role = 'editor'
  const marks = {}
  const builder = createCourseBuilder({
    suggestions, buildStore, projects, slates: w.slates,
    projectsCore: { caller: async (p) => ({ user: { _id: p.userId, isAnonymous: false } }), withRole: async (_who, id) => ({ drive: { _id: id }, role: p1Role }) },
    courses: {}, keys: w.keys, slateIO: {}, request: async () => { throw new Error('no agent request') }, run: async (fn) => fn(),
    audit: { record: async (entry) => audits.push(entry) }, newId: () => 'id', now: () => new Date('2026-12-04T08:00:00Z'), appOrigin: () => 'https://app.test',
    publisher: w.publisher, classCopyMark: async ({ slateId }) => (marks[slateId] ? { classCopy: marks[slateId] } : {}),
  })
  const out = await builder.slates(person('olga'), { projectId: 'p1' })
  assert.equal(out.version, 1)
  assert.deepEqual(out.skipped, [{ stepId: 'c2', reason: 'no_questions' }])
  assert.match(out.url, /^https:\/\/app\.test\/canvas\/sh/)
  const docs = w.slates.docs.filter((d) => d.options.learn?.itemId === 'project-p1')
  assert.equal(docs.length, out.slates)
  assert.ok(docs.every((d) => d.userId === 'olga' && d.orgId === 'org1' && d.options.learn.compiled === true), 'owned by the project\'s owner')
  const root = docs.find((d) => d.shareId === out.root)
  const read = await w.stepSlate(out.root)
  // the kept check, and the finale's rating board (u08: every finale asks "Was this worth your time?")
  const checks = read.boards.filter((b) => b.role !== 'rating')
  assert.equal(checks.length, 1, 'the kept check is on the slate as a smart component')
  assert.equal(read.boards.filter((b) => b.role === 'rating').length, read.boards.length - 1)
  assert.ok(checks[0].model.behaviour.rules.find((r) => r.kind === 'answer').questions.every((q) => !('answer' in q) && !('lane' in q)), 'never its answer')
  assert.ok(w.keys, 'its answers are in the key store')
  assert.ok(root.nodes.length > 10, 'the art is baked in as notes')
  assert.ok(w.presentations.docs.find((p) => p._id === out.presentationId)?.deck?.steps?.length === out.stops, 'the tour is the root slate\'s presentation')
  assert.equal(buildStore.docs.find((d) => d._id === 'p1').slates.root, out.root, 'the build record names the course slates')
  // the entry as the activity log keeps it: which course, and which version of its slates
  const kept = buildEntry({ scope: 'org1', at: new Date(0), via: 'app', actor: { kind: 'person', userId: 'olga' }, ...audits.at(-1) })
  assert.deepEqual([kept.action, kept.details], ['learn.course_changed', { projectId: 'p1', mode: 'course slates', revision: 1 }])
  assert.match(describeEntry(kept), /^made the course .+ into slates \(version 1\)$/)
  const again = await builder.slates(person('olga'), { projectId: 'p1' })
  assert.equal(again.version, 2)
  assert.notEqual(again.root, out.root, 'a new version gets slates of its own; the earlier ones stay')
  // a step made from a class slate, or from one nobody can tell this of: every slate of the course says so, for the server alone
  const madeFrom = async () => { const { version, ...said } = await builder.slates(person('olga'), { projectId: 'p1' }); assert.doesNotMatch(json(said), /classCopy|unsure/); return [...new Set(w.slates.docs.filter((d) => d.options.learn?.itemId === 'project-p1' && d.options.learn.version === version).map((d) => d.classCopy))] }
  assert.deepEqual(await madeFrom(), [undefined])
  marks.s2 = 'unsure'; assert.deepEqual(await madeFrom(), ['unsure'])
  marks.s3 = true; assert.deepEqual(await madeFrom(), [true])
  // only an editor; never a viewer; a course with nothing to play is refused in words
  p1Role = 'viewer'
  await assert.rejects(builder.slates(person('vic'), { projectId: 'p1' }), { status: 403 })
  p1Role = 'editor'
  projects.docs[0].course = { ...course, path: [course.path[3]] }
  await assert.rejects(builder.slates(person('olga'), { projectId: 'p1' }), { code: 'course_not_ready' })
  const action = buildActions.find((a) => a.id === 'learn.build.slates')
  assert.equal(action.kind, 'write')
  assert.equal(action.tool.name, 'make_course_slates')
  assert.deepEqual(action.principals, ['person', 'agent'])
})

// Slatebox Classes (parity w1b): learn.build.slates opens the course slates to anyone holding the address, so it asks the
// one sharing rule (server/sharing/sharing-refusal.mjs) first: a student editor of a class project makes no links, and
// last term's class opens to nobody new. Refused, nothing is published.
test('learn.build.slates: a student editor is refused classroom_blocked and last term\'s class read_only; nothing is published', async () => {
  const { course, build, drafts } = builtCourse()
  const w = await world([])
  const projects = store([{ _id: 'p1', ownerId: 'olga', orgId: 'org1', course }, { _id: 'p2', ownerId: 'olga', orgId: 'org1', course, lastTerm: true }])
  const buildStore = store([{ _id: 'p1', ...build, rev: 1 }, { _id: 'p2', ...build, rev: 1 }])
  const suggestions = store(['p1', 'p2'].flatMap((driveId) => [
    { _id: `${driveId}c1`, driveId, kind: 'step', stepId: 'c1', status: 'applied', created: new Date('2026-12-01'), draft: drafts.c1 },
    { _id: `${driveId}l1`, driveId, kind: 'step', stepId: 'l1', status: 'applied', created: new Date('2026-12-01'), draft: drafts.l1 },
  ]))
  const accounts = { sam: { _id: 'sam', isAnonymous: false, classroom: { student: true, ageBand: '13-17', source: 'roster' } }, olga: { _id: 'olga', isAnonymous: false } }
  const builder = createCourseBuilder({
    suggestions, buildStore, projects, slates: w.slates,
    projectsCore: { caller: async (p) => ({ user: accounts[p.userId] }), withRole: async (_who, id) => ({ drive: { _id: id }, role: 'editor' }) },
    courses: {}, keys: w.keys, slateIO: {}, request: async () => { throw new Error('no agent request') }, run: async (fn) => fn(),
    audit: { record: async () => {} }, newId: () => 'id', now: () => new Date('2026-12-04T08:00:00Z'), appOrigin: () => 'https://app.test',
    publisher: w.publisher,
  })
  const madeFor = (driveId) => w.slates.docs.filter((d) => d.options.learn?.itemId === `project-${driveId}`)
  await assert.rejects(builder.slates(person('sam'), { projectId: 'p1' }), (e) => e.status === 403 && e.code === 'classroom_blocked')
  await assert.rejects(builder.slates(person('olga'), { projectId: 'p2' }), (e) => e.status === 409 && e.code === 'read_only')
  assert.equal(madeFor('p1').length + madeFor('p2').length, 0, 'no course slate made')
  assert.equal(buildStore.docs.find((d) => d._id === 'p1').slates, undefined, 'the build record names no slates')
  // the teacher's own class this term is unchanged
  assert.equal((await builder.slates(person('olga'), { projectId: 'p1' })).version, 1)
  assert.ok(madeFor('p1').length > 0)
})
