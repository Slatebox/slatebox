// Team exercises from the library (catalog walk 2026-12-05, ransomware-tabletop and threat-modeling-as-a-team):
//   1 the library player had no way to run a group exercise: its stop was a card ("With your team") and the finale
//     said "Still to do: 1 group exercise" with nowhere to go. An exercise stop now says how and offers
//     "Run it with your team": the course copied into a project of the learner's own (library.fork), opened on its
//     Course tab, where the team starts the exercise from the course bar (ExerciseBar).
//   2 at 390 px the canvas's facilitation bars (a private round, dot voting) lay over the exercise strip; they now go
//     under any course strip they would cover (learnStripsClear.mjs), and stay put on a wide screen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { teamExerciseNote, TEAM_EXERCISE_WORDS } from '../web/app/imports/api/common/learn/course-play.mjs'
import { barsTopClear, LEARN_STRIPS } from '../web/app/imports/ui/components/learn/learnStripsClear.mjs'
import { RANSOMWARE_TABLETOP } from '../web/app/imports/api/common/learn/library-courses/ransomware-tabletop.mjs'
import { THREAT_MODELING_AS_A_TEAM } from '../web/app/imports/api/common/learn/library-courses/threat-modeling-as-a-team.mjs'

const source = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

test('an exercise stop in the library player says how to run it with a team; no other stop does', () => {
  const path = RANSOMWARE_TABLETOP.steps
  const tabletop = teamExerciseNote({ kind: 'exercise', pathStepId: 'tabletop' }, path)
  assert.equal(tabletop.say, TEAM_EXERCISE_WORDS.required)
  assert.equal(tabletop.action, 'Run it with your team')
  assert.match(tabletop.say, /counts toward your badge/)
  // the retro after it is optional: never said to count
  const retro = teamExerciseNote({ kind: 'exercise', pathStepId: 'retro' }, path)
  assert.equal(retro.say, TEAM_EXERCISE_WORDS.optional)
  assert.doesNotMatch(retro.say, /badge/)
  for (const kind of ['read', 'check', 'present', 'finale', undefined]) assert.equal(teamExerciseNote({ kind, pathStepId: 'tabletop' }, path), null, String(kind))
  assert.equal(teamExerciseNote(null, path), null)
  // a path that does not name the step: required (as a path step is unless it says otherwise)
  assert.equal(teamExerciseNote({ kind: 'exercise', pathStepId: 'x' }, []).say, TEAM_EXERCISE_WORDS.required)
})

test('every library course with a required group exercise gets the note on it', () => {
  for (const course of [RANSOMWARE_TABLETOP, THREAT_MODELING_AS_A_TEAM]) {
    const required = course.steps.filter((s) => s.kind === 'exercise' && s.required !== false)
    assert.ok(required.length >= 1, `${course.slug} has a required exercise`)
    for (const s of required) assert.equal(teamExerciseNote({ kind: 'exercise', pathStepId: s.stepId }, course.steps).say, TEAM_EXERCISE_WORDS.required, `${course.slug} ${s.stepId}`)
  }
})

test('the player shows the note on an exercise stop and copies the course into a project from it', () => {
  const player = source('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const team = recalling \? null : teamExerciseNote\(stop, state\.course\?\.path\)/)
  assert.match(player, /data-course-team-exercise=""/)
  assert.match(player, /onClick=\{runWithTeam\}/)
  assert.match(player, /const made = await libraryApi\.fork\(\{ itemId \}\)/)
  assert.match(player, /`\/projects\/\$\{encodeURIComponent\(made\.projectId\)\}\?tab=course`/)
  // a refusal says why, in the library's own words
  assert.match(player, /setTeamCopy\(\{ busy: false, failure: forkErrorText\(err\) \}\)/)
})

test('copy: agent, not AI; US spelling; plain words', () => {
  for (const words of Object.values(TEAM_EXERCISE_WORDS)) {
    assert.doesNotMatch(words, /\bAI\b/)
    assert.doesNotMatch(words, /colour|organis|favour|centre/i)
  }
})

test('the facilitation bars go under a course strip they would cover, at 390 px, and stay put at 1440', () => {
  // 390: the course bar (12..378) and the exercise strip under it; the private round's bar centered, 300 wide
  const phone = [
    { left: 12, top: 12, width: 366, height: 32 },
    { left: 12, top: 52, width: 366, height: 64 },
  ]
  assert.equal(barsTopClear(phone, 390, 300), 124)
  // 1440: the same strips are at most 400 wide on the left; the bars (centered, 420 wide: 510..930) never meet them
  const wide = [
    { left: 12, top: 12, width: 380, height: 32 },
    { left: 12, top: 52, width: 420, height: 32 },
  ]
  assert.equal(barsTopClear(wide, 1440, 420), 12)
  // nothing on screen, no bars, a strip with no size: the bars' own place
  assert.equal(barsTopClear([], 390, 300), 12)
  assert.equal(barsTopClear(phone, 390, 0), 12)
  assert.equal(barsTopClear([{ left: 12, top: 52, width: 0, height: 0 }], 390, 300), 12)
  // the strips it clears are the course's own
  assert.equal(LEARN_STRIPS, '[data-learn-bar],[data-exercise-bar],[data-check-bar],[data-question-strip]')
  const canvas = source('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const facilitationTop = useBarsClearOfLearnStrips\(facilitationBars, 12\)/)
  assert.match(canvas, /<Box ref=\{setFacilitationBars\} data-facilitation-bars="" sx=\{\{ position: 'absolute', top: facilitationTop,/)
  for (const [file, attr] of [['ExerciseBar.jsx', 'data-exercise-bar='], ['LearnBar.jsx', 'data-learn-bar='], ['CheckBar.jsx', 'data-check-bar=']]) {
    assert.ok(source(`imports/ui/components/learn/${file}`).includes(attr), `${file} carries ${attr}`)
  }
})
