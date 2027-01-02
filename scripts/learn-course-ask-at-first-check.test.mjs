// The course sign-in ask comes just before the first badge check (owner 2026-12-10: "move the first ask to just before
// the first badge check - and we should ensure they know that as guests, they will need to create an account to save
// their progress"). A visitor or a guest starts a course with no ask and plays the lessons; at the first scored badge
// check the ask (Sign in / Create account / Continue as guest) says their progress is kept in this browser only and a
// free account saves it, carries it to other devices and earns the certificate. Continue as guest is remembered per
// course; a member is never asked; sign in and sign up come back to the same stop with the guest's progress
// (learn.claimGuest). The course bar carries a small guest line the whole way, and My courses says the same.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { gradeQuiz, readPlacements } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import {
  checkAsk, courseSignInPath, firstCheckIndex, GUEST_ASK_WORDS, GUEST_BAR_WORDS, guestChoiceKey, isBadgeCheckStop, startAsk,
} from '../web/app/imports/api/common/learn/course-start.mjs'
import { endCard } from '../web/app/imports/api/common/learn/course-cards.mjs'
import { askedStart, courseSignupPath } from '../web/app/imports/api/common/learn/course-play.mjs'
import { GUEST_ACTION, GUEST_LINE, myCoursesView } from '../web/app/imports/api/common/learn/my-courses.mjs'
import { loginDestination } from '../web/app/imports/api/common/login-return.mjs'
import { seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const COURSES = LIBRARY_COURSES.map((entry) => ({ entry, tour: compileCourse(entry.script, { path: entry.steps }).tour }))
const GUESTS = ['none', 'guest']

test('every library course has a first badge check, and it is an era check stop', () => {
  assert.ok(COURSES.length >= 19)
  for (const { entry, tour } of COURSES) {
    const first = firstCheckIndex(tour, entry.steps)
    assert.ok(first > 0, `${entry.slug}: a badge check after the opening`)
    assert.equal(tour.steps[first].kind, 'eraCheck', entry.slug)
    assert.ok(tour.steps.slice(0, first).every((s) => !isBadgeCheckStop(s, entry.steps)), entry.slug)
  }
  // a stop of a path step the course counts as a check is a badge check even under another kind (an older version)
  assert.equal(isBadgeCheckStop({ kind: 'quiz', pathStepId: 'p3' }, [{ stepId: 'p3', kind: 'check' }]), true)
  assert.equal(isBadgeCheckStop({ kind: 'quiz', pathStepId: 'p3' }, [{ stepId: 'p3', kind: 'read' }]), false)
  assert.equal(isBadgeCheckStop(null), false)
  assert.equal(firstCheckIndex({ steps: [{ kind: 'cover' }, { kind: 'exhibit' }] }), -1, 'a course with no badge check never asks')
})

test('no ask before the first check: a visitor or a guest starts with no ask and plays every stop up to it', () => {
  for (const account of [...GUESTS, 'member']) assert.equal(startAsk({ account }), 'play', `${account} starts straight away`)
  assert.equal(startAsk({ account: 'loading' }), 'wait', 'nothing decided on a guess')
  for (const { entry, tour } of COURSES) {
    const first = firstCheckIndex(tour, entry.steps)
    for (const account of GUESTS) {
      tour.steps.slice(0, first).forEach((stop, i) => {
        assert.equal(checkAsk({ account, stop, path: entry.steps }), 'play', `${entry.slug} stop ${i + 1} (${stop.id}) asks nothing`)
      })
    }
  }
})

test('the ask comes exactly at the first check, and says the progress is kept in this browser only', () => {
  for (const { entry, tour } of COURSES) {
    const first = firstCheckIndex(tour, entry.steps)
    for (const account of GUESTS) assert.equal(checkAsk({ account, stop: tour.steps[first], path: entry.steps }), 'ask', `${entry.slug}: ${tour.steps[first].id}`)
    // passed already: its answers open there, and the next check not passed asks
    for (const account of GUESTS) assert.equal(checkAsk({ account, stop: tour.steps[first], path: entry.steps, passed: true }), 'play', entry.slug)
  }
  // the owner's course: AI literacy at work asks at its Article 4 check, never before
  const lit = COURSES.find((c) => c.entry.slug === 'ai-literacy-at-work')
  assert.match(lit.tour.steps[firstCheckIndex(lit.tour, lit.entry.steps)].id, /^c-check-/)
  assert.equal(GUEST_ASK_WORDS.title, 'Save your progress and earn the badge')
  assert.match(GUEST_ASK_WORDS.body, /as a guest, so your progress is kept only in this browser/)
  assert.match(GUEST_ASK_WORDS.body, /Create a free account to save it, pick it up on any device, and earn the certificate/)
  assert.deepEqual([GUEST_ASK_WORDS.signIn, GUEST_ASK_WORDS.create, GUEST_ASK_WORDS.continue], ['Sign in', 'Create account', 'Continue as guest'])
  assert.doesNotMatch(Object.values(GUEST_ASK_WORDS).join(' '), /\bAI\b/, 'agent, not AI, in the words')
})

test('Continue as guest: never asked again in this course, at this check or any later one', () => {
  assert.equal(guestChoiceKey('ai-literacy-at-work'), 'slatebox.courseGuest.ai-literacy-at-work')
  for (const { entry, tour } of COURSES) {
    tour.steps.forEach((stop) => assert.equal(checkAsk({ account: 'guest', chose: true, stop, path: entry.steps }), 'play', `${entry.slug} ${stop.id}`))
  }
  // the page remembers the choice per course in this browser, and the player reads it
  const page = app('imports/ui/pages/CoursePlayer.jsx')
  assert.match(page, /window\.localStorage\.setItem\(guestChoiceKey\(slug\), '1'\)/)
  assert.match(page, /choseGuest=\{chose\} onGuest=\{asGuest\}/)
  // a quick recall replays the checks later: never asked there
  const { entry, tour } = COURSES[0]
  assert.equal(checkAsk({ account: 'guest', stop: tour.steps[firstCheckIndex(tour, entry.steps)], path: entry.steps, recalling: true }), 'play')
})

test('a member is never asked, at any stop of any course', () => {
  for (const { entry, tour } of COURSES) {
    tour.steps.forEach((stop) => assert.equal(checkAsk({ account: 'member', stop, path: entry.steps }), 'play', `${entry.slug} ${stop.id}`))
  }
  const { entry, tour } = COURSES[0]
  assert.equal(checkAsk({ account: 'loading', stop: tour.steps[firstCheckIndex(tour, entry.steps)], path: entry.steps }), 'wait', 'nothing decided on a guess')
})

test('the page: no ask before enrolling; the player draws the ask beside the check stop and the guest line in the bar', () => {
  const page = app('imports/ui/pages/CoursePlayer.jsx')
  assert.doesNotMatch(page, /GuestStartAsk/, 'the course page never asks before the course starts')
  assert.match(page, /if \(decision !== 'play'\) return undefined/)
  assert.match(page, /const decision = started \? 'play' : startAsk\(\{ account \}\)/, 'a visitor turning guest as they enroll does not restart it')
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const guestAsk = checkAsk\(\{ account, chose: choseGuest, stop, path: state\.course\?\.path, recalling, passed: Boolean\(view\?\.passed\) \}\) === 'ask'/)
  assert.match(player, /\{guestAsk && mounted && !covered && \(\s*<GuestStartAsk [^\n]*signInTo=\{courseSignInPath\(slug, stop\?\.id\)\} createTo=\{courseSignupPath\(slug, stop\?\.id\)\} onGuest=\{onGuest\}/)
  // (the bar's lines come from course-bar-lines.mjs, which the server's first stop reads too: scripts/course-bar-lines.test.mjs)
  assert.match(player, /guest=\{guestAsk && mounted && phoneWindow \? null : barLines\.guest\}/, 'the guest line (stepping aside on a phone while the one-row ask says it)')
  assert.match(player, /courseBarLines\(\{\n\s*line: course\.bar\.line, slug, stopId: stop\?\.id, guest: guestLineShown\(\{ account, recalling \}\),/)
  const bar = app('imports/ui/components/learn/CourseBar.jsx')
  assert.match(bar, /data-course-guest-line=""/)
  assert.match(bar, /<Box component="a" href=\{guest\.to\} data-course-guest-line-action=""/)
  assert.equal(GUEST_BAR_WORDS.line, 'Guest: progress saved in this browser only.')
  assert.equal(GUEST_BAR_WORDS.action, 'Create account')
  // the ask is a card beside the course, never over its controls (wave-3 walk 2026-12-11: as a full-screen modal it
  // covered Next): a non-modal dialog (the presenter never takes its keys), clear of the learn chrome, under the course
  // bar and strip; focus starts on Sign in and Escape continues as guest. Its boxes at 390 and 1440 are measured in
  // scripts/learn-chrome-clear.test.mjs.
  const ask = app('imports/ui/components/learn/GuestStartAsk.jsx')
  assert.match(ask, /<Box role="dialog" aria-labelledby="course-guest-ask-title"/)
  assert.doesNotMatch(ask, /aria-modal="true"/, 'not modal: the stop and its Back and Next stay live beside it')
  assert.doesNotMatch(ask, /inset: 0/, 'no full-screen layer over the course')
  assert.match(ask, /const clear = useClearOfLearnChrome\(true\)/)
  assert.match(player, /onGuest=\{onGuest\} top=\{barHeight \+ \(strip \? stripHeight - STRIP_TUCK : 0\)\}/)
  assert.match(ask, /if \(event\.key === 'Escape'\) \{ event\.stopPropagation\(\); onGuest\?\.\(\) \}/)
  assert.match(ask, /<Button ref=\{first\} href=\{signInTo\}/)
})

async function world() {
  const now = () => Date.parse('2026-12-10T12:00:00Z')
  const course = LIBRARY_COURSES.find((e) => e.slug === 'ai-literacy-at-work')
  const items = libraryCollection(); const versions = libraryCollection(); const secrets = libraryCollection()
  let n = 0
  await seedCoursePack({ items, versions, events: libraryCollection(), secrets, newId: () => 'e' + (n += 1), now, courses: [course] })
  const attempts = createLearnAttempts({ collection: libraryCollection(), now, rate: { count: 1000, windowMs: 60_000 } })
  const progress = createLearnProgress({ collection: libraryCollection(), now })
  const svc = createEnrollments({
    enrollments: libraryCollection(), responses: libraryCollection(), items, versions, secrets, progress, attempts,
    grade: { read: readPlacements, quiz: gradeQuiz }, now, isReviewer: async () => false, appOrigin: () => 'https://app.test',
    compiledFallback: createCompiledFallback({ courses: [course] }), rate: { count: 1000, windowMs: 60_000 },
  })
  return { course, svc, attempts, progress }
}

test('sign in (or sign up) from the ask comes back to the same stop, with the guest\'s progress', async () => {
  const w = await world()
  const guest = { kind: 'guest', userId: 'g1' }
  const state = await w.svc.enroll(guest, { itemId: w.course.slug })
  // the course as compiled (the slates' tour: course-publish.mjs plays the same tour)
  const { tour } = COURSES.find((c) => c.entry.slug === w.course.slug)
  const first = firstCheckIndex(tour, state.course?.path)
  assert.ok(first > 0)
  const check = tour.steps[first]
  assert.equal(checkAsk({ account: 'guest', stop: check, path: state.course?.path }), 'ask', 'the server\'s course asks at the same stop')
  // the guest plays the lessons up to the check (the player saves every settled stop)
  for (const stop of tour.steps.slice(0, first + 1)) await w.svc.step(guest, { itemId: state.item.id, stepId: stop.id, stopId: stop.id })
  // Sign in and Create account both name this stop, and come back into the course there
  assert.equal(courseSignInPath(w.course.slug, check.id), `/login?course=${w.course.slug}&step=${check.id}`)
  assert.equal(courseSignupPath(w.course.slug, check.id), `/signup?course=${w.course.slug}&step=${check.id}`)
  const back = loginDestination(new URLSearchParams(`course=${w.course.slug}&step=${check.id}`))
  assert.equal(back, `/library/${w.course.slug}/play?step=${check.id}`)
  assert.equal(askedStart(tour, new URLSearchParams(back.split('?')[1]).get('step')), check.id, 'the player opens at the check')
  // learn.claimGuest: the guest's enrollment, progress and attempts become the account's
  await w.attempts.claimGuest('g1', 'ann')
  await w.progress.claimGuest('g1', 'ann')
  await w.svc.claimGuest('g1', 'ann')
  const ann = { kind: 'person', userId: 'ann' }
  const mine = await w.svc.enroll(ann, { itemId: w.course.slug })
  assert.equal(mine.enrollment.at, check.id, 'their place came with them')
  for (const stop of tour.steps.slice(0, first + 1)) assert.ok(mine.enrollment.seen.includes(stop.id), `${stop.id} seen`)
  // signed in now: never asked
  assert.equal(checkAsk({ account: 'member', stop: check, path: mine.course?.path }), 'play')
  // a guest who passes is still asked to make an account to claim the badge
  assert.equal(endCard({ guest: true, progress: { complete: true } }).state, 'account')
})

test('My courses says the same to a guest: saved in this browser only, create a free account', () => {
  assert.equal(GUEST_LINE, 'You are taking courses as a guest, so your progress is saved in this browser only. Create a free account to keep it, carry it to other devices and earn your badges.')
  assert.equal(GUEST_ACTION, 'Create account')
  assert.deepEqual(myCoursesView({ guest: true }).guest, { saveAccount: true, message: GUEST_LINE })
  const page = app('imports/ui/pages/MyCourses.jsx')
  assert.match(page, /\{view\?\.guest\?\.message \|\| GUEST_LINE\}/)
  assert.match(page, />\{GUEST_ACTION\}<\/Button>/)
})
