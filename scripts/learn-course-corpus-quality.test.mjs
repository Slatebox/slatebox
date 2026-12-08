// Built-in course quality and engagement (corpus audit 2026-12-08, PROD): 77 starts, 0 completions, 79% of learners
// saw at most one step; the opening's "How sure are you?" held Next ("Answer to continue"); 11 of 25 GPT learners
// stopped at the first 14-minute lecture video; the flask scene was the hero of five courses; long titles pushed Start
// course below the fold; no course page or finale offered a next step. Each fix is held here:
//   - an ungraded stance (a spectrum, a ranking with no right order) asks but never holds Next: its gate is soft, kept
//     through the published deck, and every built-in course's first holding gate comes after it has taught something
//   - in the lecture courses each lesson teaches (its exhibit) before the video, which is the "go deeper" step
//   - every live course has a hero scene of its own, drawn from the kit's recipe (course-scenes.mjs), the picker's 13
//     scenes left as they are
//   - the hero's title steps down with its length; "Keep going" offers related library items and Make your own
//   - the finale's Next course falls back to the course's related courses (no built-in course is 15 minutes or less)
//   - a guest's "Continue as guest" is a full-size button beside the sign-in ask
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { LIBRARY_COURSE_RELATED, relatedCourseSlugs, relatedFor } from '../web/app/imports/api/common/learn/library-courses/related.mjs'
import { compileCourse, forClient, softStation, SOFT_KINDS } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { gateOpen, nextMove } from '../web/app/imports/ui/components/presentations/learnMode.mjs'
import { nextCourse, NEXT_COURSE_MINUTES } from '../web/app/imports/api/common/learn/recall.mjs'
import { COURSE_SCENES, SCENES, kitPiece, sceneById, KIT_TOKEN_NAMES } from '../web/app/imports/api/common/infographics/kit/index.mjs'
import { heroTitleLook, keepGoingCards, MAKE_YOUR_OWN } from '../web/app/imports/ui/components/learn/coursePage/coursePageModel.mjs'
import { LIBRARY_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const LIVE = LIBRARY_COURSES
const compiled = new Map(LIVE.map((entry) => [entry.slug, compileCourse(entry.script, { path: entry.steps })]))

// ---- soft gates -----------------------------------------------------------------------------------------------------

test('an ungraded stance asks but never holds Next: spectrums and rankings with no right order are soft, graded kinds are not', () => {
  assert.deepEqual([...SOFT_KINDS], ['spectrum'])
  assert.equal(softStation({ kind: 'spectrum' }), true)
  assert.equal(softStation({ kind: 'rank' }), true, 'a ranking with no secret order is a view')
  assert.equal(softStation({ kind: 'rank', answer: ['a', 'b'] }), false, 'a ranking with an answer is graded')
  for (const kind of ['estimate', 'predict', 'timeline', 'tree', 'pipeline', 'eraCheck', 'reflect']) assert.equal(softStation({ kind }), false, kind)
  let soft = 0
  for (const entry of LIVE) {
    const out = compiled.get(entry.slug)
    for (const step of entry.script.steps) {
      const stop = out.tour.steps.find((t) => t.id === step.id)
      if (!stop?.gate) continue
      assert.equal(stop.gate.soft === true, softStation(step), `${entry.slug} ${step.id}`)
      if (stop.gate.soft) soft += 1
    }
  }
  assert.ok(soft >= LIVE.length * 2, `every course opens and closes on a soft confidence marker (${soft})`)
})

test('a soft gate is open before any answer; the presenter moves on from it; a hard gate still holds', () => {
  const soft = { id: 's', gate: { component: 'b', need: 'answered', soft: true } }
  const hard = { id: 'h', gate: { component: 'b', need: 'answered' } }
  assert.equal(gateOpen(soft, 0, { isMet: () => false }), true, 'the host saying "not answered" does not hold it')
  assert.equal(gateOpen(hard, 0, { isMet: () => false }), false)
  assert.deepEqual(nextMove({ index: 0, count: 3, open: gateOpen(soft, 0) }), { kind: 'go', to: 1 })
  assert.deepEqual(nextMove({ index: 0, count: 3, open: gateOpen(hard, 0) }), { kind: 'blocked', why: 'gate' })
  // the course player's own isMet agrees
  assert.match(app('imports/ui/components/learn/CourseSlatePlayer.jsx'), /if \(!id \|\| stop\.gate\.soft === true\) return true/)
})

test('the published deck keeps a soft gate soft (the player reads the deck\'s steps)', () => {
  // learn-course-publish.test.mjs compares every published step's gate with the compiled one, field by field
  const tour = compiled.get('gpt-from-scratch').tour
  assert.ok(tour.steps.some((t) => t.gate?.soft === true))
  assert.match(app('server/methods/presentationDeck.mjs'), /gate\.soft === true \? \{ soft: true \} : \{\}/)
})

test('every built-in course teaches before its first holding gate: nothing before the first lesson stops the learner', () => {
  for (const entry of LIVE) {
    const steps = compiled.get(entry.slug).tour.steps
    // a predict or an estimate is "your guess, then the reveal" (teach before you test allows it before the teaching)
    const firstHard = steps.findIndex((t) => t.gate && !t.gate.soft && !['predict', 'estimate'].includes(t.kind))
    const firstTeach = steps.findIndex((t) => ['exhibit', 'read', 'video', 'artifact', 'moment'].includes(t.kind))
    assert.ok(firstHard < 0 || (firstTeach >= 0 && firstTeach < firstHard), `${entry.slug}: first holding gate at ${firstHard} (${steps[firstHard]?.id}), first teaching stop at ${firstTeach}`)
  }
})

// ---- lecture courses: teach, then the video ---------------------------------------------------------------------------

test('in the lecture courses each lesson teaches before its video, and the video is the "go deeper" step', () => {
  // a lecture course plays clips of one long lecture (ai-code.mjs segment: a start and an end)
  const lecture = LIVE.filter((e) => e.script.steps.some((s) => s.kind === 'video' && Number.isFinite(s.media?.end)))
  assert.deepEqual(lecture.map((e) => e.slug).sort(), ['backprop-from-scratch', 'bigrams-to-mlp', 'gpt-from-scratch', 'tokenizer-from-scratch', 'transformer-visually'])
  for (const entry of lecture) {
    const steps = entry.script.steps
    steps.forEach((s, i) => {
      if (s.kind !== 'video') return
      const exhibit = steps.findIndex((x) => x.kind === 'exhibit' && x.pathStepId === s.pathStepId)
      if (exhibit < 0) return
      assert.ok(exhibit < i, `${entry.slug} ${s.id}: the lesson's exhibit (${steps[exhibit].id}) comes before its video`)
      assert.match(s.title, /^(Go deeper, watch|Stretch): /, `${entry.slug} ${s.id}`)
    })
  }
})

// ---- hero art -------------------------------------------------------------------------------------------------------

const heroOf = (entry) => entry.script.steps.find((s) => s.kind === 'chapter' && s.hero?.scene)?.hero.scene

test('every live course has a hero scene of its own, and every hero scene exists in the kit', () => {
  const seen = new Map()
  for (const entry of LIVE) {
    const scene = heroOf(entry)
    assert.ok(sceneById(scene), `${entry.slug}: ${scene}`)
    assert.ok(kitPiece(scene), `${entry.slug}: the compiler draws ${scene}`)
    assert.ok(!seen.has(scene), `${entry.slug} shares its hero ${scene} with ${seen.get(scene)}`)
    seen.set(scene, entry.slug)
  }
  assert.equal(seen.get('science-lab'), undefined, 'the flask scene is no course\'s hero')
})

test('the courses\' own scenes are kit artwork: 960 by 480, no text, kit tokens only, kept out of the infographic picker', () => {
  assert.equal(Object.keys(SCENES).length, 13, 'the picker keeps its 13')
  assert.ok(Object.keys(COURSE_SCENES).length >= 9)
  for (const [id, scene] of Object.entries(COURSE_SCENES)) {
    assert.ok(!Object.hasOwn(SCENES, id), `${id} is not a picker scene`)
    assert.equal(scene.aspect, 2, id)
    assert.match(scene.svg, /viewBox="0 0 960 480"/, id)
    assert.doesNotMatch(scene.svg, /<text|<image|href=|style=|class=/, `${id}: no text, no outside references`)
    for (const token of scene.tokens) assert.ok(KIT_TOKEN_NAMES.includes(token), `${id}: ${token}`)
    assert.ok(scene.tokens.includes('accent-1') || scene.tokens.includes('accent-3'), `${id} wears the era's accents`)
  }
})

// ---- the page: title size and Keep going -----------------------------------------------------------------------------

test('the hero title steps down with its length, so Start course stays on the first screen', () => {
  assert.deepEqual(heroTitleLook('AI literacy at work'), { fontSize: 'clamp(40px, 6vw, 88px)', maxWidth: '13ch' })
  assert.deepEqual(heroTitleLook('Accessibility for product teams'), { fontSize: 'clamp(36px, 5vw, 72px)', maxWidth: '15ch' })
  assert.deepEqual(heroTitleLook('Handling personal data at work: GDPR and UK GDPR basics'), { fontSize: 'clamp(32px, 4vw, 58px)', maxWidth: '19ch' })
  // the longest live title fits in four lines at its size: 19ch a line
  for (const entry of LIVE) {
    const { maxWidth } = heroTitleLook(entry.title)
    assert.ok(Math.ceil(entry.title.length / parseInt(maxWidth, 10)) <= 4, `${entry.slug}: ${entry.title.length} characters`)
  }
})

test('"Keep going": a built-in course offers its related items, then Make your own; any other course, Make your own', () => {
  const cards = keepGoingCards({ origin: 'builtin', slug: 'security-awareness' })
  assert.deepEqual(cards.map((c) => c.to), ['/library/phishing-kill-chain', '/library/passkeys-explained', '/library/incident-response', '/library/personal-data-at-work', MAKE_YOUR_OWN.to])
  assert.deepEqual(cards.map((c) => c.label), ['Infographic', 'Presentation', 'Course', 'Course', 'Your turn'])
  assert.equal(MAKE_YOUR_OWN.to, '/courses/new')
  assert.doesNotMatch(MAKE_YOUR_OWN.title, /\bAI\b/, 'agent, not AI')
  assert.deepEqual(keepGoingCards({ origin: 'user', slug: 'security-awareness' }), [MAKE_YOUR_OWN])
  const page = app('imports/ui/components/learn/coursePage/CoursePage.jsx')
  assert.match(page, /<CourseKeepGoing item=\{item\} look=\{look\} \/>/)
  assert.doesNotMatch(app('imports/ui/components/learn/coursePage/CourseKeepGoing.jsx'), /learnApi|libraryApi|Meteor\.call/, 'plain links, nothing fetched')
})

test('every related item is a real built-in library item under its own title, never the course itself', () => {
  const real = new Map()
  for (const c of LIBRARY_COURSES) real.set(c.slug, ['course', c.title])
  for (const i of LIBRARY_INFOGRAPHICS) real.set(i.slug, ['infographic', i.title])
  for (const d of CATALOG_DECKS) real.set(d.slug, ['presentation', d.title])
  assert.deepEqual(Object.keys(LIBRARY_COURSE_RELATED).sort(), [...new Set(LIVE.map((e) => e.slug))].sort(), 'every course has its list')
  for (const [slug, list] of Object.entries(LIBRARY_COURSE_RELATED)) {
    assert.ok(list.length >= 2 && list.length <= 4, slug)
    assert.ok(list.some((r) => r.kind !== 'course') || slug === 'backprop-from-scratch', `${slug}: at least one presentation or infographic`)
    for (const r of list) {
      assert.notEqual(r.slug, slug, `${slug} lists itself`)
      assert.deepEqual(real.get(r.slug), [r.kind, r.title], `${slug} -> ${r.slug}`)
    }
    assert.ok(relatedCourseSlugs(slug).length >= 1, `${slug}: a related course for the finale`)
  }
  assert.deepEqual(relatedFor('nope'), [])
})

// ---- the finale's Next course ---------------------------------------------------------------------------------------

test('the finale\'s Next course: a quick one of the topic first, else the course\'s related courses in order, else the topic\'s best', () => {
  const c = (id, extra = {}) => ({ id, slug: id, title: id, topic: 'ai', minutes: 60, status: 'published', visibility: 'public', hidden: false, stats: {}, ...extra })
  const candidates = [c('long-a'), c('long-b', { stats: { ratingSum: 20, ratingCount: 4 } }), c('rel-1', { topic: 'technology' }), c('rel-2'), c('started')]
  // no quick course: the first related one not started (across topics)
  assert.deepEqual(nextCourse({ current: { id: 'this', topic: 'ai' }, candidates, started: ['started'], related: ['started', 'rel-1', 'rel-2'] }), { id: 'rel-1', slug: 'rel-1', title: 'rel-1', minutes: 60, topic: 'technology' })
  // no related one left: the topic's best rated, of any length
  assert.equal(nextCourse({ current: { id: 'this', topic: 'ai' }, candidates, started: ['started', 'rel-1', 'rel-2'], related: ['rel-1', 'rel-2'] }).id, 'long-b')
  // a quick one still wins
  assert.equal(nextCourse({ current: { id: 'this', topic: 'ai' }, candidates: [...candidates, c('quick', { minutes: NEXT_COURSE_MINUTES })], related: ['rel-1'] }).id, 'quick')
  // the course itself is never its own next
  assert.equal(nextCourse({ current: { id: 'rel-1', topic: 'technology' }, candidates: [c('rel-1', { topic: 'technology' })], related: ['rel-1'] }), null)
  // the server passes a built-in course's related courses
  const enrollments = app('server/learn/enrollments.mjs')
  assert.match(enrollments, /relatedCourseSlugs\(String\(item\._id\)\.slice\(COURSE_PACK_PREFIX\.length\)\)/)
  assert.match(enrollments, /nextCourse\(\{ current: \{ id: item\._id, topic \}, candidates, started, related \}\)/)
})

// ---- the guest's ask ------------------------------------------------------------------------------------------------

test('a guest\'s "Continue as guest" is a full-size button, as easy to press as Sign in', () => {
  const ask = app('imports/ui/components/learn/GuestStartAsk.jsx')
  assert.match(ask, /<Button onClick=\{onGuest\} variant="outlined"[^\n]*data-course-guest-continue=""[^\n]*minHeight: 48/)
  assert.doesNotMatch(ask, /textDecoration: 'underline'/, 'never a small underlined link')
})
