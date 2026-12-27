// Courses in the browser (Slatebox Learn U3): the project page's Course tab (its path, progress ring, Start or
// Continue, the editor's path builder, Publish), learn mode on the canvas (the course bar: "Step n of N", Back and
// Next, a lesson's dwell, an overview's deck and its last slide), "My learning" on the Projects page, and a course
// step moved out of its project asking first. The rules are pure (courseModel.mjs); the wiring is checked in the source.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { coursePathInput, courseErrorWords, isLastSlide, learnPlace, moveStep, newStepId, startLabel, startStep } from '../web/app/imports/ui/components/projects/courseModel.mjs'

const ui = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')
const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

const course = {
  path: [
    { n: 1, stepId: 'overview', kind: 'present', shareId: 'ov', title: 'Timeline', titleSet: true, slateId: 'o1', parentStepId: null, required: true },
    { n: 2, stepId: 'alexnet', kind: 'read', shareId: 'm1', title: 'Slate m1', titleSet: false, slateId: 'm1i', parentStepId: 'overview', required: true },
    { n: 3, stepId: 'gone', kind: 'read', shareId: null, title: 'Gone', titleSet: true, slateId: 'g1', parentStepId: null, required: true },
    { n: 4, stepId: 'check', kind: 'check', shareId: 'ck', title: 'Check', titleSet: true, slateId: 'c1', parentStepId: null, required: true, passMark: 80, passMarkSet: false, boardId: 'main' },
    { n: 5, stepId: 'recap', kind: 'read', shareId: 'ov', title: 'Recap', titleSet: true, slateId: 'o1', parentStepId: null, required: false },
  ],
}

test('learnPlace: "Step n of N", Back and Next skip a step whose slate left the project; a slate twice is the step the learner came for', () => {
  const at = learnPlace(course, 'ck')
  assert.deepEqual([at.text, at.prev.stepId, at.next.stepId], ['Step 4 of 5', 'alexnet', 'recap'])
  assert.equal(learnPlace(course, 'ov').step.stepId, 'overview')
  assert.equal(learnPlace(course, 'ov', 'recap').step.stepId, 'recap')
  assert.equal(learnPlace(course, 'ov', 'recap').next, null)
  assert.equal(learnPlace(course, 'ov').prev, null)
  assert.equal(learnPlace(course, 'elsewhere'), null)
  assert.equal(isLastSlide(4, 5), true)
  assert.equal(isLastSlide(3, 5), false)
  assert.equal(isLastSlide(0, 0), false)
})

test('the path goes back to the server as it was set: own titles and pass marks only, slates by id', () => {
  const back = coursePathInput(course.path)
  assert.deepEqual(back[0], { stepId: 'overview', kind: 'present', slateId: 'o1', title: 'Timeline' })
  assert.deepEqual(back[1], { stepId: 'alexnet', kind: 'read', slateId: 'm1i', parentStepId: 'overview' }, 'the slate\'s name is not frozen as the step\'s title')
  assert.deepEqual(back[3], { stepId: 'check', kind: 'check', slateId: 'c1', title: 'Check' }, 'the course\'s pass mark is not frozen as the step\'s')
  assert.equal(back[4].required, false)
  assert.deepEqual(moveStep(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c'])
  assert.deepEqual(moveStep(['a', 'b'], 0, -1), ['a', 'b'])
  assert.equal(newStepId(course.path, 'The Timeline!'), 'the-timeline')
  assert.equal(newStepId(course.path, 'Overview'), 'overview-2')
  assert.equal(newStepId([], ''), 'step')
})

test('Start, Continue, Take it again; the step it opens', () => {
  assert.equal(startLabel(null), 'Start the course')
  assert.equal(startLabel({ startedAt: 'x' }), 'Continue')
  assert.equal(startLabel({ startedAt: 'x', complete: true }), 'Take it again')
  assert.equal(startStep(course, { next: 'check' }).stepId, 'check')
  assert.equal(startStep(course, { next: 'gone' }).stepId, 'overview', 'never a step whose slate left')
  assert.equal(startStep(course, { complete: true, next: 'recap' }).stepId, 'overview')
  assert.equal(startStep({ path: [] }, null), null)
  assert.match(courseErrorWords({ error: 'stale' }), /changed the course/)
  assert.equal(courseErrorWords({ error: 'x', reason: 'Said.' }), 'Said.')
})

test('the project page: a course opens on its Course tab, its slates under Files; Make this a course for editors', () => {
  const page = ui('pages/Project.jsx')
  assert.match(page, /import CoursePanel from '..\/components\/projects\/CoursePanel'/)
  assert.match(page, /hasCourse && \(chosenTab === 'course' \|\| \(!chosenTab && !folderId\)\) \? 'course'/)
  assert.match(page, /<CoursePanel drive=\{drive\} linkKey=\{linkKey\}/)
  assert.match(page, /view: next === 'course' \? 'path'/, 'the Course tab is the "Course path" view, kept per person')
  const header = ui('components/projects/ProjectHeader.jsx')
  assert.match(header, /drive\.course && <ProjectTab id="course"/)
  assert.match(header, /\{drive\.course \? 'Files' : 'Slates'\}/)
  assert.match(header, /learnApi\.setCourse\(\{ projectId: drive\._id, course: \{ title: drive\.name \} \}\)/)
  assert.match(header, /canMakeCourse = abilities\.addSlates && !drive\.course && !linkKey/)
  const panel = ui('components/projects/CoursePanel.jsx')
  for (const marker of ['data-course-start', 'aria-label="Course path"', 'data-course-step', 'learnApi.updatePath', 'learnApi.publish', 'course.canPublish', 'course.canEdit']) assert.ok(panel.includes(marker), marker)
  assert.match(app('server/projects/core.mjs'), /PROJECT_VIEWS = Object\.freeze\(\['grid', 'list', 'large', 'path'\]\)/)
})

test('learn mode on the canvas: the course bar, a lesson\'s dwell, an overview\'s deck and its last slide', () => {
  const canvas = ui('pages/Canvas.jsx')
  // Restated (checks on the canvas, Learn train 2026-12-03): the page reads learn mode itself (useLearnMode, for a check
  // step's knowledge check) and hands it to the bar.
  // Restated (first load, 2026-12-06): the hook is its own small module and the bar loads only in learn mode.
  assert.match(canvas, /import useLearnMode from '..\/components\/learn\/useLearnMode'/)
  assert.match(canvas, /const LearnBar = lazy\(\(\) => import\('..\/components\/learn\/LearnBar'\)\)/)
  assert.match(canvas, /<LearnBar shareId=\{slate\.current\.shareId \?\? id\}/)
  const bar = ui('components/learn/LearnBar.jsx')
  assert.match(ui('components/learn/useLearnMode.js'), /params\.get\('learn'\)/)
  assert.match(bar, /import useLearnMode from '.\/useLearnMode'/)
  assert.match(bar, /seen\('open'\)/)
  assert.match(bar, /setTimeout\(\(\) => seen\('stay'\), \(READ_DWELL_SECONDS \+ 1\) \* 1000\)/)
  assert.match(ui('components/SlateTrail.jsx'), /links\.map\(\(l\) => l\.shareId\)\.slice\(0, 40\)/)
  assert.match(bar, /if \(kind === 'present' && learner\) timers\.push\(setTimeout\(\(\) => openPresent\(true\), 800\)\)/)
  assert.match(bar, /seen\('lastSlide'\)/)
  assert.match(bar, /data-learn-back/)
  assert.match(bar, /data-learn-next/)
  const present = ui('components/PresentSlate.jsx')
  assert.match(present, /new CustomEvent\('slatebox:present-view', \{ detail: \{ shareId: slate\.shareId, index: step, count: stepsPlayed \} \}\)/)
  assert.match(present, /const stepsPlayed = paged\?\.steps\.length \?\? curPresentation\.viewpoints\?\.length \?\? 0\n/, 'the steps that are played: a design in a lesson has fewer than are kept, and its last page is the last slide')
  assert.match(present, /live\?\.onViewChange\?\.\(step\)/, 'presenting to everyone still follows the presenter')
})

test('My learning on the Projects page; a course step moved out of its project asks first', () => {
  assert.match(ui('pages/Projects.jsx'), /<MyLearning grid=\{grid\} \/>/)
  assert.match(ui('components/projects/MyLearning.jsx'), /learnApi\.mine\(\)/)
  const move = ui('components/projects/MoveToProjectDialog.jsx')
  assert.match(move, /e\?\.error !== 'course_step'/)
  assert.match(move, /removeCourseStep: true/)
  assert.match(app('server/actions/learn.mjs'), /await learn\.courses\?\.afterSubmit\(slate, principal\)/, 'a graded check counts toward the course')
})
