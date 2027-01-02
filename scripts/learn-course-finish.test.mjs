// The course finish line, round 3 (2026-12-13: 23 humans have taken a Slatebox course and none has finished; 5 reached
// stop 8 or later of a 44 to 80 stop course). Node tests for:
//   1. the audit of every built-in course's quick run: its finale within 12 stops as the learner counts them (a badge
//      check is one stop), a badge check passed among its last 3 stops, the finale marked as the run's, the full
//      course's finale with its Claim your badge; the course bar and the poster count the same way;
//   2. the finish moment: "You finished the quick run." large, Continue the full course, a one-tap share of the
//      result, a guest's free account that keeps their progress (back to the stop the full course opens on), the burst
//      on every screen, and "Save your certificate" for a guest at the full course's claim;
//   3. coming back: "Pick up where you left off: 7 stops to the finish" on the library card and the course page, with
//      the run it belongs to (course-quick-resume.mjs finishLeft);
//   4. the finish-line probe (scripts/course-finish-probe.mjs): read-only on PROD, a walk on TEST or a local app only.
// The server's own counts (learn.course, learn.myEnrollments) and the probe's walk through the real enrollments are in
// learn-course-quick-run.test.mjs (its finish world).
//   node --import ./scripts/one-engine.mjs --test scripts/learn-course-finish.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { QUICK_LIMITS, QUICK_WORDS, quickRunPath, quickTour, stopUrl } from '../web/app/imports/api/common/learn/course-quick.mjs'
import { finishLeft, quickResume, stopName } from '../web/app/imports/api/common/learn/course-quick-resume.mjs'
import { openingFirst, posterFacts } from '../web/app/imports/api/common/learn/course-opening.mjs'
import { courseBarModel } from '../web/app/imports/api/common/learn/course-bar.mjs'
import * as coursePlay from '../web/app/imports/api/common/learn/course-play.mjs'
import { endCard } from '../web/app/imports/api/common/learn/course-cards.mjs'
import {
  afterQuickWords, badgeShare, coursePageUrl, groupedCount, groupedPlace, questionWords, resumeHref, resumeWords, shareResult, shareText, stepsWords, stopGroups, stopsToFinish,
} from '../web/app/imports/api/common/learn/course-finish.mjs'
import { continueEntries, continueLabel } from '../web/app/imports/api/common/learn/course-continue.mjs'
import { courseActions, enrollmentProgress, resumePlace } from '../web/app/imports/ui/components/learn/coursePage/coursePageModel.mjs'
import { canWalk, coursePlan, probeFinishLine, readOnlyChecks, reportLines } from './course-finish-probe.mjs'

const { claimAction, claimLabel, claimNotes, finaleFill, finaleJump, leftPath } = coursePlay
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const compiled = new Map(LIBRARY_COURSES.map((entry) => [entry.slug, compileCourse(entry.script, { path: entry.steps })]))
const playedQuick = (entry) => {
  const c = compiled.get(entry.slug)
  return openingFirst(quickTour(c.tour, entry.script), { from: c.tour })
}

// ---- 1. the audit: every built-in course's quick run -----------------------------------------------------------------

test('all 19 built-in quick runs reach a finale in 12 stops or fewer, as the learner counts them', () => {
  assert.equal(LIBRARY_COURSES.length, 19)
  for (const entry of LIBRARY_COURSES) {
    const run = playedQuick(entry)
    assert.ok(run, `${entry.slug} has a quick run`)
    const count = groupedCount(run.steps)
    assert.ok(count <= 12 && count <= QUICK_LIMITS.max, `${entry.slug}: ${count} stops to the finale`)
    // the finish is the course's real finale, marked as the run's, and the last thing played
    const last = run.steps.at(-1)
    assert.equal(last.kind, 'finale', entry.slug)
    assert.equal(last.quickFinale, true, entry.slug)
    assert.equal(run.steps.filter((s) => s.kind === 'finale').length, 1, `${entry.slug}: one finale`)
    // the bar on the finale says the last stop: "Stop N of N", with no question part
    const bar = courseBarModel({ tour: run, index: run.steps.length - 1, grouped: true, minutes: 10 })
    assert.equal(bar.line, `Stop ${count} of ${count}`, entry.slug)
  }
})

test('the last 3 stops before every quick-run finale hold a badge check the learner passes, and nothing that leaves the slate', () => {
  for (const entry of LIBRARY_COURSES) {
    const run = playedQuick(entry)
    const groups = stopGroups(run.steps)
    const finaleGroup = groups.at(-1)
    const lastThree = run.steps.filter((s, i) => groups[i] >= finaleGroup - 3 && groups[i] < finaleGroup)
    assert.ok(lastThree.some((s) => s.gate?.need === 'passed'), `${entry.slug}: a passed check among ${lastThree.map((s) => s.id).join(', ')}`)
    for (const s of lastThree) {
      assert.notEqual(s.kind, 'door', `${entry.slug}: ${s.id} is no door`)
      assert.ok(!s.drill && s.via !== 'drill', `${entry.slug}: ${s.id} stays on the slate`)
    }
  }
})

test('every full course ends on a finale with its Claim your badge, and the quick finale says what is left (never a badge)', () => {
  const noteId = (stopId, part) => `${stopId}__${part}`
  for (const entry of LIBRARY_COURSES) {
    const c = compiled.get(entry.slug)
    assert.equal(c.tour.steps.at(-1).kind, 'finale', entry.slug)
    assert.ok(claimNotes(c.tour, noteId).size >= 1, `${entry.slug}: the finale's claim note`)
    const finale = playedQuick(entry).steps.at(-1)
    const fill = finaleFill({ stop: finale, progress: { complete: false, done: 3, required: 10, percent: 30, next: null, steps: [] }, path: entry.steps, script: entry.script, title: entry.course?.title || entry.slug, noteId })
    assert.equal(fill.find((f) => f.id === noteId(finale.id, 'kicker')).text, '3 of 10 steps done', entry.slug)
  }
})

test('the quick run counts a badge check as one stop: stopGroups, groupedPlace, stopsToFinish, the bar and the poster', () => {
  const steps = ['warm', '~overview', 'ch', 'x1', 'c1', 'c1~q2', 'c1~q3', 'x2', 'c2', 'c2~q2', 'fin'].map((id) => ({ id }))
  assert.deepEqual(stopGroups(steps), [0, 1, 2, 3, 4, 4, 4, 5, 6, 6, 7])
  assert.equal(groupedCount(steps), 8)
  assert.deepEqual(groupedPlace(steps, 5), { index: 4, count: 8, part: 1, parts: 3 })
  assert.deepEqual(groupedPlace(steps, 0), { index: 0, count: 8, part: 0, parts: 1 })
  assert.equal(questionWords(groupedPlace(steps, 6)), 'question 3 of 3')
  assert.equal(questionWords(groupedPlace(steps, 3)), '')
  assert.equal(stopsToFinish(steps, 0), 7)
  assert.equal(stopsToFinish(steps, 5), 3, 'mid-check: the check, then x2, c2, fin')
  assert.equal(stopsToFinish(steps, 10), 0)
  assert.equal(groupedCount([]), 0)
  // a question id that follows another step never joins it
  assert.deepEqual(stopGroups([{ id: 'a' }, { id: 'b~q2' }]), [0, 1])
  const tour = { steps }
  assert.equal(courseBarModel({ tour, index: 5, grouped: true, minutes: 10 }).line, 'Stop 5 of 8 · about 5 min left · question 2 of 3')
  assert.equal(courseBarModel({ tour, index: 0, grouped: true, minutes: 10 }).line, 'Stop 1 of 8 · about 10 min')
  assert.equal(courseBarModel({ tour, index: 5, minutes: 10 }).line, 'Stop 6 of 11 · about 6 min left', 'the full course counts as before')
  // the player's wiring: the quick run's bar and its poster count the same way
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /grouped: quickRun,/)
  assert.match(player, /\.\.\.\(quickRun && \{ count: groupedCount\(tour\.steps\), index: groupedPlace\(tour\.steps, course\.index\)\.index \}\)/)
  assert.equal(posterFacts({ count: groupedCount(steps), minutes: 10 }), '8 stops · about 10 min')
  const hook = read('web/app/imports/ui/components/learn/useCourseBar.jsx')
  assert.match(hook, /courseBarModel\(\{[^)]*grouped,/)
})

// ---- 2. the finish moment --------------------------------------------------------------------------------------------

test('what is shared: the course for one still on the way, the badge\'s own page once it is earned', () => {
  assert.equal(coursePageUrl('https://app.slatebox.com/', 'security-awareness'), 'https://app.slatebox.com/library/security-awareness')
  assert.equal(coursePageUrl('https://x.test', 'a b'), null)
  assert.equal(shareText('Security awareness', { quick: true }), 'I finished the quick run of Security awareness on Slatebox. Try it:')
  assert.equal(shareText(''), 'I finished a Slatebox course on Slatebox. Try it:')
  assert.equal(shareText('Git for teams'), 'I finished Git for teams on Slatebox. Try it:')
  assert.deepEqual(badgeShare({ title: 'Git for teams', verifyUrl: 'https://app.slatebox.com/verify/c1' }), { url: 'https://app.slatebox.com/verify/c1', text: 'I earned the badge for Git for teams on Slatebox:', title: 'Git for teams' })
  assert.equal(badgeShare({ title: 'Git for teams' }), null)
})

test('share: the system sheet where there is one, else the link copied; a cancel says nothing', async () => {
  const share = { url: 'https://app.slatebox.com/library/x', text: 'I finished x', title: 'x' }
  const sent = []
  assert.equal(await shareResult(share, { share: async (data) => { sent.push(data) } }), 'shared')
  assert.deepEqual(sent, [{ title: 'x', text: 'I finished x', url: 'https://app.slatebox.com/library/x' }])
  const abort = Object.assign(new Error('no'), { name: 'AbortError' })
  assert.equal(await shareResult(share, { share: async () => { throw abort } }), 'cancelled')
  const copied = []
  assert.equal(await shareResult(share, { clipboard: { writeText: async (t) => { copied.push(t) } } }), 'copied')
  assert.deepEqual(copied, ['I finished x https://app.slatebox.com/library/x'])
  // a sheet that fails for another reason falls back to the copy
  assert.equal(await shareResult(share, { share: async () => { throw new Error('denied') }, clipboard: { writeText: async () => {} } }), 'copied')
  assert.equal(await shareResult(share, {}), 'failed')
  assert.equal(await shareResult(null, {}), 'failed')
})

test('the end card, drawn: what a guest and a member see at the end of the quick run, and once the badge is earned', async () => {
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /quick: quickRun, guest: isGuest/)
  assert.match(player, /account=\{isGuest \? courseSignupPath\(slug, stop\?\.id\) : null\}/)
  assert.match(player, /shareResult\(share\)\.then\(\(said\) => \{ if \(said === 'shared' \|\| said === 'copied'\) setShareSaid\(said\) \}\)/)
  assert.match(player, /finaleDelightEvent\(progressRef\.current\) \|\| \(step\.quickFinale \? 'pass' : null\)/, 'the quick finale bursts on every screen')
  const { React, renderToStaticMarkup } = await import('./jsx-render.mjs')
  const { EndCard } = await import('../web/app/imports/ui/components/learn/CourseCards.jsx')
  const palette = { bg: '#111111', bg2: '#222222', ink: '#ffffff', accent: '#e8b765', accent2: '#77ddaa', muted: '#cccccc' }
  const path = [{ stepId: 'one', kind: 'read', title: 'Phishing' }, { stepId: 'two', kind: 'check', title: 'Check: phishing' }]
  const under = { complete: false, done: 1, required: 2, steps: [{ stepId: 'one', done: true }] }
  const draw = (own, props = {}) => renderToStaticMarkup(React.createElement(EndCard, { card: endCard({ path, quick: true, ...own }), palette, type: {}, top: 64, onGo() {}, hrefOf: () => '/library/x/play?step=two', badgeHref: '/profile?tab=badges', coursesHref: '/courses/mine', onBack() {}, ...props })).replace(/<style[\s\S]*?<\/style>/g, '')
  const guest = draw({ progress: under, guest: true }, { account: '/signup?course=x&step=f' })
  assert.match(guest, /<h2[^>]*tabindex="-1"[^>]*>Badge: not yet<\/h2>/)
  assert.match(guest, /You finished the quick run, and all of it counts\. The badge needs the full course: 1 step is left\./)
  assert.match(guest, /<a [^>]*href="\/library\/x\/play\?step=two"[^>]*aria-label="Go on now: Check: phishing"[^>]*>Go on now<\/a>/)
  assert.match(guest, /<a [^>]*href="\/signup\?course=x&amp;step=f"[^>]*data-card-account=""[^>]*>Create a free account<\/a>/)
  assert.match(guest, /Saved in this browser only\./)
  const member = draw({ progress: under })
  assert.doesNotMatch(member, /data-card-account/, 'a member has nothing to save')
  assert.match(member, /data-card-later=""[^>]*>Save for later<\/button>/)
  assert.doesNotMatch(member + guest, /\d%|data-card-badge/)
  const earned = draw({ progress: { complete: true, done: 2, required: 2, credential: { verifyUrl: 'https://app.slatebox.com/verify/c1' } } })
  assert.match(earned, />You earned the badge<\/h2>/)
  assert.match(earned, /<a [^>]*href="\/profile\?tab=badges"[^>]*data-card-badge=""[^>]*>See my badge<\/a>/)
})

test('the badge is spoken of as earned only when it is, and what is left always opens: 40 and 100 percent, guest and account', () => {
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const { tour: fullTour } = compiled.get(entry.slug)
  const quick = playedQuick(entry)
  const next = entry.steps.find((s) => s.required !== false && finaleJump(quick, { next: s.stepId }) === null)?.stepId
  const under = { percent: 40, done: 2, required: 5, complete: false, next }
  const met = { percent: 100, complete: true, next: null }
  for (const guest of [true, false]) {
    const who = guest ? 'a guest' : 'an account'
    // on the way: what is left, never a certificate
    assert.equal(claimAction({ progress: under }), null, who)
    const card = endCard({ progress: under, guest, path: entry.steps })
    assert.deepEqual([card.state, card.earned, card.badge], ['left', false, null], who)
    // on the quick run the way on is the full course, at the stop still needed (the run itself does not have it)
    assert.ok(next, 'a step the badge needs is not in the run: "Go there" had nowhere to go')
    assert.equal(leftPath({ quickRun: true, slug: entry.slug, fullTour, progress: under }), `/library/${entry.slug}/play?step=${finaleJump(fullTour, under)}`, who)
    assert.ok(finaleJump(fullTour, under), 'a stop of the full course')
    assert.equal(leftPath({ quickRun: false, slug: entry.slug, fullTour, progress: under }), null, 'the full course goes there on its own slate')
    assert.equal(leftPath({ quickRun: true, slug: entry.slug, fullTour, progress: met }), null, 'nothing is left')
  }
  // 100 percent: a guest keeps it with a free account; an account hears of its certificate, or opens it
  assert.equal(endCard({ progress: met, guest: true, path: entry.steps }).state, 'account')
  assert.equal(endCard({ progress: met, path: entry.steps }).state, 'waiting')
  assert.equal(claimAction({ progress: { ...met, credential: { verifyUrl: 'https://app.slatebox.com/verify/c1' } } }).open, 'https://app.slatebox.com/verify/c1')
  // the finale's note says the same of it, to a screen reader too
  assert.equal(claimLabel(under), 'Go to what is left')
  assert.equal(claimLabel(met), 'Claim your badge')
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const rest = leftPath\(\{ quickRun, slug: state\.item\.slug, fullTour: state\.slates\.tour, progress: progressRef\.current \}\)\n\s*if \(rest\) \{ window\.location\.assign\(rest\); return \}/)
  assert.match(player, /g\.setAttribute\('aria-label', claimLabel\(progressRef\.current\)\)/)
})

// ---- 3. coming back ------------------------------------------------------------------------------------------------

test('finishLeft: the quick run\'s finish for a learner past the shared opening, the full course otherwise', () => {
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const c = compiled.get(entry.slug)
  const run = playedQuick(entry)
  const full = openingFirst(c.tour)
  // the opening both runs share (the warm-up, the cover, the chapter)
  let shared = 0
  while (run.steps[shared]?.id === full.steps[shared]?.id) shared += 1
  assert.ok(shared >= 1, 'both runs open on the same warm-up')
  // mid quick run: at its 6th screen, every screen before it seen
  const at = run.steps[shared + 2]
  const seen = run.steps.slice(0, shared + 3).map((s) => s.id)
  assert.ok(!full.steps.slice(0, shared).some((s) => s.id === at.id), 'past the shared opening')
  const quick = finishLeft(c.tour, entry.script, { at: at.id, seen })
  assert.deepEqual(quick, { left: stopsToFinish(run.steps, shared + 2), run: 'quick' })
  assert.ok(quick.left >= 1 && quick.left < groupedCount(run.steps))
  // the same place, but the learner had seen a stop the quick run never plays: the full course
  const other = full.steps.find((s) => !run.steps.some((r) => r.id === s.id))
  const fullAt = full.steps.findIndex((s) => s.id === at.id)
  assert.deepEqual(finishLeft(c.tour, entry.script, { at: at.id, seen: [...seen, other.id] }), { left: stopsToFinish(full.steps, fullAt), run: 'full' })
  // only the shared opening seen: which run it was is unknown, so the full course (Continue opens it), never moved
  const early = finishLeft(c.tour, entry.script, { at: run.steps[shared - 1].id, seen: run.steps.slice(0, shared).map((s) => s.id) })
  assert.equal(early.run, 'full')
  assert.equal(early.left, stopsToFinish(full.steps, shared - 1))
  // not started, finished, or a stop the tour no longer has: nothing to say
  assert.equal(finishLeft(c.tour, entry.script, { at: null }), null)
  assert.equal(finishLeft(c.tour, entry.script, { at: at.id, seen }, { complete: true }), null)
  assert.equal(finishLeft(c.tour, entry.script, { at: 'gone', seen: [] }), null)
})

test('the quick run finished (its finale saved as the place): the full course\'s stops to the finish, opened at the first stop the badge needs', () => {
  for (const slug of ['security-awareness', 'your-first-week-here', 'ai-2010-2026']) {
    const entry = LIBRARY_COURSES.find((e) => e.slug === slug)
    if (!entry) continue
    const c = compiled.get(entry.slug)
    const run = playedQuick(entry).steps
    const finale = run.at(-1)
    assert.equal(finale.quickFinale, true, slug)
    const full = openingFirst(c.tour).steps
    // the learner played the quick run to its finale: every stop of the run seen (and the script steps they timed)
    const seen = run.flatMap((s) => [s.id, s.id.split('~')[0]])
    const next = full.find((s) => s.pathStepId && !run.some((r) => r.id === s.id) && s.kind !== 'finale')?.pathStepId
    assert.ok(next, `${slug}: the badge still needs a step the quick run never played`)
    const progress = { complete: false, next }
    const done = finishLeft(c.tour, entry.script, { at: finale.id, seen }, progress)
    const from = full.findIndex((s) => s.id === finaleJump(c.tour, progress))
    assert.ok(from >= 0, slug)
    // after the quick run the stop the full course goes on at is named (the card's top line: afterQuickWords)
    const named = stopName(full[from], entry.script.eras)
    assert.deepEqual(done, { left: stopsToFinish(full, from), run: 'full', quickDone: true, ...(named && { next: named }) }, slug)
    assert.ok(done.left > 1, `${slug}: never "1 stop to the finish" after the quick run (${done.left})`)
    // Continue where you left off (the full course, no ?step) opens that same stop, never the finale again
    assert.equal(quickResume(c.tour, entry.script, { at: finale.id, seen }, progress), finaleJump(c.tour, progress), slug)
    // the card opens the full course; the course page says Continue the full course, with no finale place under it
    const [card] = continueEntries([{ itemId: 'i', slug, title: 't', percent: 30, complete: false, at: finale.id, place: { text: 'Finale', index: 1, of: 2 }, finish: done, updatedAt: '2026-12-13T10:00:00Z' }])
    assert.equal(card.to, `/library/${slug}/play`)
    assert.equal(card.resume, `Pick up where you left off: ${done.left} stops to the finish`)
    const actions = courseActions({ progress: { percent: 30, complete: false, finish: done }, place: { text: 'Finale' }, quick: true })
    assert.equal(actions.primary.label, QUICK_WORDS.continue)
    assert.equal(actions.primary.label, 'Continue the full course')
    assert.equal(actions.primary.place, undefined)
    assert.equal(actions.primary.run, undefined)
  }
  // a full-course learner at the finale with a step left: the full course's count too, without quickDone
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const c = compiled.get(entry.slug)
  const full = openingFirst(c.tour).steps
  const finale = full.at(-1)
  const next = full[Math.floor(full.length / 2)].pathStepId
  const walked = finishLeft(c.tour, entry.script, { at: finale.id, seen: full.map((s) => s.id) }, { complete: false, next })
  assert.equal(walked.run, 'full')
  assert.equal(walked.quickDone, undefined)
  assert.ok(walked.left > 1)
  assert.equal(quickResume(c.tour, entry.script, { at: finale.id, seen: full.map((s) => s.id) }, { complete: false, next }), null, 'they resume where they were')
  // finished: nothing to say
  assert.equal(finishLeft(c.tour, entry.script, { at: finale.id, seen: [] }, { complete: true }), null)
})

test('resume words and where they open: "Pick up where you left off: 7 stops to the finish"', () => {
  assert.equal(resumeWords({ left: 7, run: 'full' }), 'Pick up where you left off: 7 stops to the finish')
  assert.equal(resumeWords({ left: 1, run: 'quick' }), 'Pick up where you left off: 1 stop to the finish')
  assert.equal(resumeWords({ left: 0 }), '')
  assert.equal(resumeWords(null), '')
  assert.equal(resumeHref('git-for-teams', { run: 'quick', left: 3 }), '/library/git-for-teams/play?run=quick')
  assert.equal(resumeHref('git-for-teams', { run: 'full', left: 3 }), '/library/git-for-teams/play')
  assert.equal(resumeHref('git-for-teams', null), '/library/git-for-teams/play')
})

test('the library card: the finish line under the place, and the quick run opened for a learner taking it', () => {
  const courses = [
    { itemId: 'q', slug: 'security-awareness', title: 'Security awareness', percent: 20, complete: false, at: 'x-passwords-mfa', place: { text: 'Passwords · MFA', stop: 'MFA', era: null, index: 9, of: 48 }, finish: { left: 3, run: 'quick' }, updatedAt: '2026-12-13T10:00:00Z' },
    { itemId: 'f', slug: 'git-for-teams', title: 'Git for teams', percent: 30, complete: false, at: 'x-merges', place: { text: 'Merges', stop: 'Merges', era: null, index: 14, of: 52 }, finish: { left: 30, run: 'full' }, updatedAt: '2026-12-13T09:00:00Z' },
    { itemId: 'o', slug: 'old', title: 'Old', percent: 30, complete: false, at: 'x', place: { text: 'X', index: 1, of: 5 }, updatedAt: '2026-12-13T08:00:00Z' },
  ]
  const [q, f, o] = continueEntries(courses)
  assert.equal(q.resume, 'Pick up where you left off: 3 stops to the finish')
  assert.equal(q.to, '/library/security-awareness/play?run=quick')
  assert.equal(q.left, 3)
  assert.equal(f.to, '/library/git-for-teams/play')
  assert.equal(f.resume, 'Pick up where you left off: 30 stops to the finish')
  assert.equal(o.resume, '', 'a server that does not count says nothing')
  assert.equal(o.to, '/library/old/play')
  assert.equal(continueLabel(q), 'Continue where you left off in Security awareness: Passwords · MFA, stop 10 of 48, 20% done, 3 stops to the finish')
  assert.equal(continueLabel(o), 'Continue where you left off in Old: X, stop 2 of 5, 30% done')
  const cards = read('web/app/imports/ui/components/learn/ContinueCourses.jsx')
  assert.match(cards, /\{e\.resume && \(\s*<Typography component="p" data-continue-finish=\{e\.left \?\? ''\}/)
})

test('the course page: the finish line over the buttons; a learner part way through the quick run continues it', async () => {
  const course = { path: [{ stepId: 'a', kind: 'read' }] }
  const progress = enrollmentProgress(course, { at: 'a', place: { text: 'A' }, finish: { left: 4, run: 'quick' }, progress: { percent: 20, complete: false, steps: [] } }, { steps: [{ id: 'a', pathStepId: 'a' }] })
  assert.deepEqual(progress.finish, { left: 4, run: 'quick' })
  const quick = courseActions({ progress, place: { text: 'A' }, quick: true })
  assert.equal(QUICK_WORDS.continueQuick, 'Continue the quick run')
  assert.deepEqual(quick.primary, { label: 'Continue the quick run', stepId: null, place: 'A', resume: 'Pick up where you left off: 4 stops to the finish', run: 'quick' })
  assert.deepEqual(quick.quick, { label: 'Full course', full: true })
  const fullProgress = { ...progress, finish: { left: 30, run: 'full' } }
  const full = courseActions({ progress: fullProgress, quick: true })
  assert.equal(full.primary.label, 'Continue where you left off')
  assert.equal(full.primary.resume, 'Pick up where you left off: 30 stops to the finish')
  assert.equal(full.primary.run, undefined)
  assert.deepEqual(full.quick, { label: 'Quick run, about 10 minutes' })
  // finished, or a server that does not count: no line, the buttons as before
  assert.equal(courseActions({ progress: { ...progress, complete: true }, quick: true }).primary.resume, undefined)
  assert.deepEqual(courseActions({ progress: { percent: 20 }, quick: true }), courseActions({ progress: { percent: 20, finish: null }, quick: true }))
  assert.equal(courseActions({ progress: { percent: 20 }, quick: true }).primary.resume, undefined)

  // the real CourseHero (jsx-render.mjs: no bundler, no Meteor), in a router for its links
  const { React, renderToStaticMarkup } = await import('./jsx-render.mjs')
  const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
  const { default: CourseHero } = await import('../web/app/imports/ui/components/learn/coursePage/CourseHero.jsx')
  const { courseLook } = await import('../web/app/imports/ui/components/learn/coursePage/courseTheme.mjs')
  const SEC = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const render = (actions) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(CourseHero, {
    item: { id: 'i1', slug: SEC.slug, title: 'Security awareness' }, course: { title: 'Security awareness', badge: { name: 'Security aware' } }, look: courseLook({ script: SEC.script }),
    counts: { line: '' }, actions, playerTo: `/library/${SEC.slug}/play`, quickTo: quickRunPath(SEC.slug), onCopy: () => {}, busy: false, failure: null, sceneId: null, place: { text: 'Passwords · MFA' },
  })))
  const buttons = (html) => [...html.matchAll(/<a [^>]*?(?:href|to)="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ href: m[1], filled: /MuiButton-contained/.test(m[0]), text: m[2].replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '') }))
  const quickHtml = render(quick)
  assert.match(quickHtml, /data-course-finish="">Pick up where you left off: 4 stops to the finish</)
  assert.deepEqual(buttons(quickHtml).map((b) => [b.href, b.filled, b.text]), [
    [`/library/${SEC.slug}/play?run=quick`, true, 'Continue the quick run'],
    [`/library/${SEC.slug}/play`, false, 'Full course'],
  ])
  assert.match(quickHtml, /data-course-resume-run="quick"/)
  const fullHtml = render(full)
  assert.match(fullHtml, /data-course-finish="">Pick up where you left off: 30 stops to the finish</)
  assert.deepEqual(buttons(fullHtml).map((b) => [b.href, b.filled, b.text]), [
    [`/library/${SEC.slug}/play`, true, 'Continue where you left off'],
    [`/library/${SEC.slug}/play?run=quick`, false, 'Quick run, about 10 minutes'],
  ])
  assert.doesNotMatch(render(courseActions({ quick: true })), /data-course-finish/, 'nobody started: no finish line')
})

// ---- 4. the finish-line probe ----------------------------------------------------------------------------------------

test('the probe walks only on TEST or a local app; on PROD it only reads', async () => {
  assert.equal(canWalk('https://test.slatebox.com'), true)
  assert.equal(canWalk('http://127.0.0.1:3911'), true)
  assert.equal(canWalk('http://localhost:3000'), true)
  assert.equal(canWalk('https://app.slatebox.com'), false)
  assert.equal(canWalk('https://slatebox.com'), false)
  assert.equal(canWalk('https://test.slatebox.com.evil.example'), false)
  assert.equal(canWalk('not a url'), false)
  const urls = []
  let signedIn = 0
  const prod = await probeFinishLine({
    origin: 'https://app.slatebox.com', slug: 'security-awareness',
    getStatus: async (url) => { urls.push(url); return 200 },
    guestCall: async () => { signedIn += 1; return async () => { throw new Error('PROD must never be called') } },
    sleep: async () => {},
  })
  assert.equal(prod.mode, 'read-only')
  assert.equal(prod.walk, null)
  assert.equal(signedIn, 0, 'no guest is ever made on PROD')
  assert.equal(prod.ok, true)
  assert.deepEqual(urls, ['https://app.slatebox.com/library/security-awareness', 'https://app.slatebox.com/library/security-awareness/play?run=quick'])
  assert.deepEqual(prod.read.plan, { stops: 10, screens: 15, lessons: 4, floorSeconds: 80 })
  const lines = reportLines(prod)
  assert.match(lines.join('\n'), /walk: skipped \(read-only here/)
  assert.equal(lines.at(-1), 'PASS')
  // a page that does not answer fails the probe
  const down = await readOnlyChecks({ origin: 'https://app.slatebox.com', slug: 'security-awareness', getStatus: async (url) => (url.endsWith('run=quick') ? 502 : 200) })
  assert.equal(down.ok, false)
  assert.match(down.checks.find((c) => c.id === 'quick-run').detail, /502/)
  const unknown = await readOnlyChecks({ origin: 'https://app.slatebox.com', slug: 'no-such-course', getStatus: async () => 200 })
  assert.equal(unknown.ok, false)
})

test('every built-in course has a plan the probe can walk: 12 stops or fewer, its lessons and its read-time floor', () => {
  for (const entry of LIBRARY_COURSES) {
    const plan = coursePlan(entry.slug)
    assert.ok(plan.played, entry.slug)
    assert.ok(plan.stops <= 12, `${entry.slug}: ${plan.stops}`)
    assert.ok(plan.lessons >= 3, `${entry.slug}: ${plan.lessons} lessons`)
    assert.equal(plan.floorSeconds, plan.lessons * 20)
  }
  const probe = read('scripts/course-finish-probe.mjs')
  assert.doesNotMatch(probe, /method: 'POST'|method: "POST"/, 'the read-only half only GETs')
  assert.match(probe, /if \(!canWalk\(origin\)\) return \{ ok: read\.ok, origin, slug, mode: 'read-only', read, walk: null \}/)
})

// ---- 5. the quick run's finale, TEST walk fixes (2026-12-13) --------------------------------------------------------

// (2026-12-25: a percent of the badge beside a pass mark of 80% read as a grade, so both count the steps)
test('one count: at the quick run\'s finale the card says the very steps the course bar says', () => {
  for (const slug of ['security-awareness', 'your-first-week-here', 'ai-2010-2026']) {
    const entry = LIBRARY_COURSES.find((e) => e.slug === slug)
    const run = playedQuick(entry)
    const finale = run.steps.at(-1)
    assert.equal(finale.quickFinale, true, slug)
    const noteId = (stop, part) => `${stop}:${part}`
    for (const done of [0, 1, 5, 7]) {
      const progress = { complete: false, done, required: 8, percent: done * 12.5, next: null, steps: [] }
      const bar = courseBarModel({ tour: run, index: run.steps.length - 1, reached: run.steps.length - 1, progress, grouped: true })
      const card = finaleFill({ stop: finale, progress, path: entry.steps, script: entry.script, title: entry.slug, noteId })
      assert.equal(card.find((n) => n.id === noteId(finale.id, 'kicker')).text, `${bar.steps} done`, `${slug} at ${done}`)
      assert.equal(bar.steps, stepsWords(progress))
      assert.equal(endCard({ progress, path: entry.steps }).steps.words, `${bar.steps} done`)
    }
  }
  assert.match(read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx'), /isMet, progress: recalling \? null : progress,/)
})

test('after the quick run the top line names the next stop (or says Continue the full course), never "Step 44 of 44"', () => {
  assert.equal(afterQuickWords({ left: 30, run: 'full', quickDone: true, next: 'Passwords and MFA' }), 'Next: Passwords and MFA')
  assert.equal(afterQuickWords({ left: 30, run: 'full', quickDone: true }), 'Continue the full course')
  assert.equal(afterQuickWords({ left: 30, run: 'full' }), '')
  assert.equal(afterQuickWords(null), '')
  assert.equal(stopName({ kind: 'chapter', title: 'Phishing' }), 'Phishing')
  assert.equal(stopName({ kind: 'frame', era: 'e1', title: 'x' }, [{ id: 'e1', title: 'The web era' }]), 'The web era')
  assert.equal(stopName({ kind: 'overview', title: 'Overview' }), '')
  for (const slug of ['security-awareness', 'your-first-week-here', 'ai-2010-2026']) {
    const entry = LIBRARY_COURSES.find((e) => e.slug === slug)
    if (!entry) continue
    const c = compiled.get(entry.slug)
    const run = playedQuick(entry).steps
    const finale = run.at(-1)
    const full = openingFirst(c.tour).steps
    const seen = run.flatMap((s) => [s.id, s.id.split('~')[0]])
    const next = full.find((s) => s.pathStepId && !run.some((r) => r.id === s.id) && s.kind !== 'finale')
    const progress = { complete: false, next: next.pathStepId }
    const done = finishLeft(c.tour, entry.script, { at: finale.id, seen }, progress)
    const jump = full.find((s) => s.id === finaleJump(c.tour, progress))
    assert.ok(done.next, `${slug}: the stop the full course goes on at has a name`)
    assert.equal(done.next, stopName(jump, entry.script.eras), slug)
    // the library card: its top line (span · step) says the next stop, not the finale's place
    const place = { text: 'Finish', stop: 'Finish', era: { title: 'Era', span: '2026' }, index: 43, of: 44 }
    const [card] = continueEntries([{ itemId: 'i', slug, title: 'T', percent: 30, complete: false, at: finale.id, place, finish: done, updatedAt: '2026-12-13T10:00:00Z' }])
    assert.equal(card.step, `Next: ${done.next}`, slug)
    assert.equal(card.span, '', 'the finale\'s era span is not the top line either')
    assert.doesNotMatch([card.span, card.step].filter(Boolean).join(' · '), /Step 44 of 44/)
    assert.match(continueLabel(card), new RegExp(`, Next: ${done.next.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, 30% done`))
    // no nameable stop: "Continue the full course"
    const { next: _n, ...unnamed } = done
    const [plain] = continueEntries([{ itemId: 'i', slug, title: 'T', percent: 30, complete: false, at: finale.id, place, finish: unnamed, updatedAt: '2026-12-13T10:00:00Z' }])
    assert.equal(plain.step, 'Continue the full course')
    // the course page: the resume place (its caption) names the next stop too, never the finale's place
    const page = resumePlace(null, { complete: false, resumeStepId: next.pathStepId, place, finish: done })
    assert.deepEqual(page, { stepId: next.pathStepId, text: `Next: ${done.next}`, era: null, afterQuick: true })
    assert.equal(resumePlace(null, { complete: false, place, finish: unnamed }).text, 'Continue the full course')
  }
  // mid-course stays as it is: "Stop 10 of 48" on the card, the place on the page
  const [mid] = continueEntries([{ itemId: 'm', slug: 'm', title: 'M', percent: 20, complete: false, at: 'x', place: { text: 'Passwords · MFA', stop: 'MFA', era: { title: 'E', span: '2020' }, index: 9, of: 48 }, finish: { left: 3, run: 'quick' }, updatedAt: '2026-12-13T10:00:00Z' }])
  assert.equal(mid.step, 'Stop 10 of 48')
  assert.equal(mid.span, '2020')
  assert.equal(mid.afterQuick, undefined)
  assert.equal(resumePlace(null, { complete: false, resumeStepId: 'a', place: { text: 'Passwords · MFA' }, finish: { left: 3, run: 'full' } }).text, 'Passwords · MFA')
  // the hero's caption says the next stop as it is ("Next: X."), not "You are at Next: X."
  assert.match(read('web/app/imports/ui/components/learn/coursePage/CourseHero.jsx'), /\{place\?\.afterQuick \? `\$\{place\.text\}\.` : place \? `You are at \$\{place\.text\}\./)
  // the server says it (learn.course, learn.myEnrollments: finish.next in the contract)
  assert.match(read('web/app/server/actions/learn-enroll.mjs'), /next: \{ type: 'string', description: 'After the quick run: the stop the full course goes on at, by name\.' \}/)
})

test('the address moves to the finale when its finish line shows: a reload or a shared link lands on the finale', () => {
  assert.equal(stopUrl('/library/sec/play', '?run=quick&step=c-3', 'z-finale'), '/library/sec/play?run=quick&step=z-finale')
  assert.equal(stopUrl('/library/sec/play', '?run=quick', 'z-finale'), '/library/sec/play?run=quick&step=z-finale')
  assert.equal(stopUrl('/library/sec/play', '?run=quick&step=z-finale', 'z-finale'), null, 'already there: no replace')
  assert.equal(new URLSearchParams(stopUrl('/library/sec/play', '', 'era-2~q2').split('?')[1]).get('step'), 'era-2~q2')
  assert.equal(stopUrl('/library/sec/play', '?step=era-2%7Eq2', 'era-2~q2'), null)
  assert.equal(stopUrl('/library/sec/play', '?run=quick', '<script>'), null)
  assert.equal(stopUrl('/library/sec/play', '?run=quick', null), null)
  // that address opens the quick run on its finale (the player's askedStart reads ?step=)
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const run = playedQuick(entry)
  const finale = run.steps.at(-1)
  const to = stopUrl(`/library/${entry.slug}/play`, '?run=quick', finale.id)
  assert.equal(new URLSearchParams(to.split('?')[1]).get('step'), finale.id)
  assert.equal(new URLSearchParams(to.split('?')[1]).get('run'), 'quick')
  // wiring: the page's onPlace uses stopUrl; the player calls onPlace with the finale when its finish line shows
  const page = read('web/app/imports/ui/pages/CoursePlayer.jsx')
  assert.match(page, /const to = stopUrl\(window\.location\.pathname, window\.location\.search, stop\?\.id\)\n\s+if \(to\) window\.history\.replaceState\(window\.history\.state, '', to\)/)
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /onPlace\?\.\(stop\)\n\s+return \(\) => \{ gone = true; clearTimeout\(late\) \}\n\s+\}, \[atEnd, stop\?\.id\]\)/)
})
