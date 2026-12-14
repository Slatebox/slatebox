// A guess comes right after the lesson that teaches its answer (owner rule, 2026-12-13: never ask before teaching).
// The r6 TEST walk (C7) saw the course builder's quality review tell an author to "move the Saturn V height prediction
// before the launch exhibit", which breaks the rule (and the builder's own teachFirst would move it back). Its drafting
// prompt asked for "predictions asked before the exhibit that answers them", its review said "a prediction asked before
// its exhibit is fine", and the journey rules kept "a question that asks before it teaches" apart from its moment.
//
// Here: no author-facing advice text or tool description (the course prompts as the model gets them, their fit and
// journey tables, the checklist's hints, the builder's coaching words, the course actions' and MCP tools'
// descriptions) recommends asking before teaching, and a review finding that does never reaches the author.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { advisesAskingFirst, teachFirstFindings } from '../web/app/imports/api/common/learn/teach-first-advice.mjs'
import { prompts, CODE_PROMPTS } from '../web/app/server/ai-control/prompts/index.mjs'
import { fitPromptText } from '../web/app/imports/api/common/learn/course-quality.mjs'
import { journeyPromptText } from '../web/app/imports/api/common/learn/course-journey.mjs'
import { coachingOf, polishPlan } from '../web/app/server/learn/public-builder.mjs'
import { world, ready } from './public-builder-fixture.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
// the walk's own sentence, word for word, and the three lines the prompts held before this fix
const WALK = 'Move the Saturn V height prediction before the launch exhibit so learners commit to a guess first.'
const BEFORE = [
  WALK,
  'Engagement: an early poll or confidence check about what the learner thinks or expects; predictions asked before the exhibit that answers them, with plausible wrong choices and a reveal that explains why.',
  'A 4: a check that makes the learner use the idea on something new, a prediction asked before the exhibit that answers it, and no two interactions on the same items.',
  'A prediction asked before its exhibit is fine: it is a guess, never scored, and its reveal teaches the answer.',
  'Put a question in context before asking it, and keep a question that asks before it teaches (a prediction or an estimate) away from the moment that gives the answer.',
  'Ask the estimate before the lesson on launch weights.',
  'Place the estimate ahead of the lesson so learners commit to a guess.',
  'Move it so the prediction comes before the exhibit that teaches the answer.',
  'The timeline should come before the exhibit that teaches the dates.',
]
// findings that REPORT the break: the review prompt asks for exactly these ("one asked before that exhibit is a finding
// on its section"), so the builder must pass them on (review 2026-12-14: the filter dropped them too)
const REPORTED = [
  'The Saturn V height prediction is asked before the exhibit that teaches it; move it after the launch exhibit.',
  'The estimate comes before the lesson on launch weights, so learners guess blind. Move it after that exhibit.',
  'Section s2 asks the timeline question before the exhibit that teaches the dates.',
]
// the rule said the right way round, and things that only sound alike
const RIGHT = [
  'No question or prediction is asked before its teaching; only a poll, a confidence check or a spectrum may come first.',
  'Only a poll, a confidence check or a spectrum may come before the teaching.',
  'If the check finds a question or a guess asked before its teaching, the builder teaches it first in an earlier exhibit and tells the author what it added.',
  'Open with one board anyone can answer before the first lesson, with Next lit: a "Before we start" spectrum (where do you stand?), never scored. Put it in the opening, before any exhibit or check.',
  'Put a question in context before asking it. A guess (a prediction or an estimate) is a question too: it comes right after the moment that teaches its answer, never before it.',
  'Move the Saturn V height prediction right after the launch exhibit, which teaches its answer.',
  'The camera reveals context before a question, never cuts from box to box.',
  'Split the exhibit.',
]

test('advisesAskingFirst: the walk\'s advice and the old prompt lines are advice to ask first; the rule itself is not', () => {
  for (const text of BEFORE) assert.equal(advisesAskingFirst(text), true, text)
  for (const text of RIGHT) assert.equal(advisesAskingFirst(text), false, text)
  for (const text of REPORTED) assert.equal(advisesAskingFirst(text), false, text)
  assert.deepEqual(teachFirstFindings(REPORTED.map((text) => ({ sectionId: 's1', text }))).length, REPORTED.length)
  assert.equal(advisesAskingFirst(''), false)
  assert.equal(advisesAskingFirst(null), false)
})

// ---- every author-facing text ---------------------------------------------------------------------------------------

const strings = (value, out = []) => {
  if (typeof value === 'string') out.push(value)
  else if (value && typeof value === 'object') for (const v of Object.values(value)) strings(v, out)
  return out
}
// a source file's string literals (comment lines left out: they describe code to its readers)
const literals = (path) => {
  const code = read(path).split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n')
  const out = []
  const re = /'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g
  let m
  while ((m = re.exec(code))) out.push((m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'"))
  return out
}
const offending = (list) => list.filter((text) => advisesAskingFirst(text)).map((text) => text.slice(0, 240))

test('no course prompt the model is sent advises asking before teaching (with its fit and journey tables)', () => {
  const all = [...Object.values(prompts).flat(), ...Object.values(CODE_PROMPTS || {}).flat()]
  const course = all.filter((p) => /learn|course/i.test(`${p?.id} ${p?.title || ''}`))
  assert.ok(course.length >= 10, `the course prompts were found (${course.length})`)
  assert.deepEqual(offending(course.flatMap((p) => strings(p))), [])
  assert.deepEqual(offending([fitPromptText(), journeyPromptText()]), [])
})

test('no checklist hint, coaching line, builder screen or course action/MCP tool description advises asking before teaching', () => {
  const files = [
    'web/app/imports/api/common/learn/course-quality.mjs',
    'web/app/imports/api/common/learn/course-teach.mjs',
    'web/app/imports/api/common/learn/course-journey.mjs',
    'web/app/imports/api/common/learn/course-builder-ui.mjs',
    'web/app/server/learn/public-builder.mjs',
    'web/app/server/learn/public-publish.mjs',
    'web/app/server/actions/learn-public-build.mjs',
    'web/app/server/actions/courses-publish.mjs',
    'web/app/server/actions/agent-surface.mjs',
    'web/app/server/mcp/directory.mjs',
    'web/app/imports/ui/components/projects/CourseBuilder.jsx',
  ]
  for (const file of files) assert.deepEqual(offending(literals(file)), [], file)
  // the generated contract every surface reads (REST, exec, MCP) and the published MCP client
  for (const file of ['web/app/server/actions/generated/contract.json', 'packages/slatebox-mcp/generated/client.json']) {
    assert.deepEqual(offending(strings(JSON.parse(read(file)))), [], file)
  }
})

// ---- a review finding that says to ask first never reaches the author ----------------------------------------------

test('the builder drops a review finding that says to move a guess before its lesson: coaching, revisions and the section\'s advice', async () => {
  const kept = { sectionId: 's1', text: 'Name the year Apollo 11 launched.' }
  const bad = { sectionId: 's1', text: WALK }
  assert.deepEqual(teachFirstFindings([bad, kept, { sectionId: null, text: 'Ask the estimate before the lesson on launch weights.' }]), [kept])

  const sections = [{ sectionId: 'overview', kind: 'overview', status: 'proposed', title: 'Overview' }, { sectionId: 's1', kind: 'section', status: 'proposed', title: 'Off the ground' }]
  const rubric = { scores: { accuracy: 4, clarity: 3, depth: 3, engagement: 3, sources: 4 }, findings: [bad, kept] }
  const coaching = coachingOf({ rubric, quality: { items: [] }, sections })
  assert.ok(coaching.suggestions.some((s) => /Apollo 11 launched/.test(s.text)), JSON.stringify(coaching.suggestions))
  assert.equal(coaching.suggestions.some((s) => /Saturn V/.test(`${s.text} ${s.message}`)), false, JSON.stringify(coaching.suggestions))
  const plan = polishPlan(rubric, sections)
  assert.deepEqual(plan.findings.get('s1'), [kept.text])

  // a real build whose review says it: the draft keeps the review's scores, never that finding
  const w = world({ review: { scores: { accuracy: 4, clarity: 4, depth: 4, engagement: 4, sources: 4 }, findings: [{ sectionId: 'era1', text: WALK }, { sectionId: 'overview', text: WALK }, { sectionId: null, text: WALK }] } })
  const draft = await ready(w)
  const seen = JSON.stringify(draft)
  assert.ok(draft.rubric || draft.quality, 'the draft was reviewed')
  assert.doesNotMatch(seen, /Saturn V height prediction/, 'the finding never reaches the author')
  const row = [...(w.drafts.rows?.values?.() || [])][0]
  if (row) assert.doesNotMatch(JSON.stringify(row.rubric?.findings || []), /Saturn V height prediction/, 'nor is it kept on the draft')
})
