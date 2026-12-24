// The course builder on the Course tab and group exercises in the course bar (Slatebox Learn U5), in the browser: the
// rules are pure (courseBuilderModel.mjs); the wiring is checked in the source.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { builderErrorWords, draftLines, exerciseControls, exerciseStatus, factLine, outlineRefs, outlineState, stepDrafts } from '../web/app/imports/ui/components/projects/courseBuilderModel.mjs'

const ui = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')
const api = readFileSync(new URL('../web/app/imports/api/client/learn.js', import.meta.url), 'utf8')

test('the outline waiting to be kept, the kept one that can be undone, and each step\'s newest draft', () => {
  const list = [
    { suggestionId: 'd3', kind: 'step', stepId: 'a', status: 'proposed' },
    { suggestionId: 'd2', kind: 'step', stepId: 'a', status: 'discarded' },
    { suggestionId: 'd1', kind: 'step', stepId: 'b', status: 'applied', undoable: true },
    { suggestionId: 'd0', kind: 'step', stepId: 'c', status: 'applied', undoable: false },
    { suggestionId: 'o2', kind: 'outline', status: 'proposed', outline: { modules: [{ steps: [{ ref: 'x' }, { ref: 'y' }] }] } },
    { suggestionId: 'o1', kind: 'outline', status: 'applied', undoable: true },
  ]
  assert.deepEqual([outlineState(list).pending.suggestionId, outlineState(list).undoable.suggestionId], ['o2', 'o1'])
  assert.deepEqual(Object.fromEntries(Object.entries(stepDrafts(list)).map(([k, v]) => [k, v.suggestionId])), { a: 'd3', b: 'd1' })
  assert.deepEqual(outlineRefs(list[4].outline), ['x', 'y'])
  assert.deepEqual(factLine({ text: 'x', source: null }), { text: 'x', source: null, warning: 'No source yet' })
})

test('a draft as the author reads it: never a check\'s answers; a question left out says why', () => {
  assert.deepEqual(draftLines('read', { notes: [{ text: 'One.' }], moments: [{ title: 'GPUs' }] }), ['One.', 'GPUs ›'])
  assert.deepEqual(draftLines('present', { moments: [{ title: 'AlexNet', when: '2012' }] }), ['2012: AlexNet ›'])
  const check = draftLines('check', { questions: [{ prompt: 'Which?', choices: ['A', 'B'], factId: 'f1' }], rejected: [{ prompt: 'Made up', why: 'It cites no lesson fact.' }] })
  assert.deepEqual(check, ['1. Which? (A, B)', 'Left out: Made up. It cites no lesson fact.'])
  assert.deepEqual(draftLines('exercise', { title: 'Drill', prompt: 'What first?', injects: 2, roles: ['Lead'] }), ['Drill', 'What first?', '2 injects, revealed one at a time', 'Roles: Lead'])
  assert.equal(builderErrorWords({ error: 'builder_busy' }), 'The agent is already working on this course. Try again in a moment.')
})

test('the exercise strip: the facilitator\'s controls only for them, a learner\'s only once joined, nothing that does not apply now', () => {
  const none = exerciseControls(null, { canRun: true })
  assert.deepEqual(Object.entries(none).filter(([, on]) => on).map(([k]) => k), ['start'])
  assert.deepEqual(Object.entries(exerciseControls(null)).filter(([, on]) => on).map(([k]) => k), [], 'a learner sees no control before it starts')
  const tabletop = { state: 'running', phase: 'waiting', facilitator: true, injectsLeft: 2, joined: false, participants: 0, injects: [] }
  assert.deepEqual(Object.entries(exerciseControls(tabletop, { canRun: true })).filter(([, on]) => on).map(([k]) => k), ['next', 'timer', 'end', 'join'])
  const round = { state: 'running', phase: 'round', facilitator: false, injectsLeft: 1, joined: true, participants: 3, injects: [{ text: 'A phishing email.' }, { text: null }] }
  assert.deepEqual(Object.entries(exerciseControls(round, { canRun: true })).filter(([, on]) => on).map(([k]) => k), ['idea'], 'another editor is a participant')
  const vote = { ...round, phase: 'vote', choices: [{ noteId: 'n', text: 'x' }] }
  assert.deepEqual(Object.entries(exerciseControls(vote)).filter(([, on]) => on).map(([k]) => k), ['vote'])
  assert.equal(exerciseStatus(round), 'Inject: A phishing email. Add your ideas. 3 people in.')
  assert.equal(exerciseStatus({ state: 'closed', credited: true }), 'Ended. It counts for you.')
  const drill = { ...vote, facilitator: true, injectsLeft: 3, rehearsal: { ballot: { open: true, left: 2 } } }
  assert.equal(exerciseControls(drill).next, false)
  assert.equal(exerciseControls(drill).vote, true)
  assert.match(exerciseStatus(drill), /2 votes left/)
  drill.rehearsal.ballot.open = false
  assert.equal(exerciseControls(drill).vote, false)
  assert.equal(exerciseControls(drill).next, true)
  assert.match(exerciseStatus(drill), /Voting closed/)
})

test('the wiring: the Course tab builds with the agent for editors; the course bar runs an exercise; every call is a learn.* action', () => {
  const panel = ui('components/projects/CoursePanel.jsx')
  assert.match(panel, /const canEdit = course\.canEdit && mayEdit\n/)
  assert.match(panel, /\{canEdit && !linkKey && <CourseBuilder/)
  const builder = ui('components/projects/CourseBuilder.jsx')
  for (const call of ['learnApi.build.propose', 'learnApi.build.apply', 'learnApi.build.undo', 'learnApi.build.draftStep', 'learnApi.build.revise', 'learnApi.build.review', 'keep: []']) assert.ok(builder.includes(call), call)
  const bar = ui('components/learn/LearnBar.jsx')
  assert.match(bar, /kind === 'exercise' && \(\s*<ExerciseBar/)
  const strip = ui('components/learn/ExerciseBar.jsx')
  for (const call of ['learnApi.exercise.start', 'learnApi.exercise.next', 'learnApi.exercise.reveal', 'learnApi.exercise.close', 'learnApi.exercise.join', 'learnApi.exercise.idea', 'learnApi.exercise.vote', 'learnApi.timer']) assert.ok(strip.includes(call), call)
  for (const id of ['learn.build.propose', 'learn.build.list', 'learn.build.apply', 'learn.build.undo', 'learn.build.draftStep', 'learn.build.revise', 'learn.build.review',
    'learn.exercise.start', 'learn.exercise.join', 'learn.exercise.get', 'learn.exercise.next', 'learn.exercise.reveal', 'learn.exercise.close', 'learn.exercise.idea', 'learn.exercise.vote', 'timer.set']) {
    assert.ok(api.includes(`'${id}'`), id)
  }
  // plain words, US spelling, "agent" not "AI"
  for (const source of [builder, strip]) assert.doesNotMatch(source.replace(/\/\/.*$/gm, ''), /\bAI\b|colour|behaviour|organis/)
})
