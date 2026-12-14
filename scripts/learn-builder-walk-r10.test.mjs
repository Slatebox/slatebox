// Course builder nits from the r10 TEST walk B (2026-12-14), each with the walk's own shape:
//   - after an improve, era_checks said "Missing or short in: How Honeybees Find and Share Food.": the COURSE's title.
//     The overview (its era is the course's opening, titled with the course's title) had gained an exhibit, and the
//     gate counted the opening as a section missing a knowledge check, which no revision of the overview can add;
//   - coaching.taughtFirst listed the same change twice (one new line that teaches two questions, or a change an
//     improve round kept again);
//   - check_course_build's details named screens by their step ids ("No hint: s3r1-3, s3r1-5.", 'overviewc1-1'): the
//     ids stay for the fixes, and each item says the same in the person's words (said), as the builder's checklist does.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FRAME_ERAS, courseQuality } from '../web/app/imports/api/common/learn/course-quality.mjs'
import { mergeTaught, taughtFirstNote } from '../web/app/server/learn/public-builder.mjs'
import { personItem, personLabel } from '../web/app/server/learn/public-publish.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const COURSE = 'How Honeybees Find and Share Food'
const check = (era, n) => ({ id: `${era}-check`, kind: 'eraCheck', era, pathStepId: `${era}-check`, title: 'Check', questions: Array.from({ length: n }, (_, i) => ({ prompt: `Q${i + 1}` })) })
const exhibit = (id, era, title) => ({ id, kind: 'exhibit', era, title })

/** A builder-shaped script: the opening (titled with the course's title), two sections with their checks. */
function beesScript({ openingExhibit = true, s2Questions = 3 } = {}) {
  return {
    eras: [
      { id: 'opening', title: COURSE, span: '' },
      { id: 's1', title: 'Discovering the dance', span: '' },
      { id: 's2', title: 'Sharing the location', span: '' },
    ],
    steps: [
      { id: 'overview-1', kind: 'chapter', era: 'opening', title: COURSE, headline: COURSE },
      ...(openingExhibit ? [exhibit('overviewr2-2', 'opening', 'A forager returns')] : []),
      exhibit('s1r1-1', 's1', 'The waggle run'), check('s1', 3),
      exhibit('s2-1', 's2', 'Angle to the sun'), check('s2', s2Questions),
      { id: 'finale', kind: 'finale', era: 'opening', title: 'What you now know' },
    ],
  }
}
const itemOf = (script, id) => courseQuality({ script, minutes: 10 }).items.find((i) => i.id === id)

test('the course\'s opening is no section: an exhibit in the overview never asks it for a knowledge check', () => {
  const eraChecks = itemOf(beesScript(), 'era_checks')
  assert.equal(eraChecks.pass, true, eraChecks.detail)
  assert.equal(eraChecks.detail, undefined)
  // nor does it count as one of the course's sections
  assert.match(itemOf(beesScript(), 'sections').detail, /^2 sections with an exhibit\.$/)
  // a section that is short is named by its own title, never the course's
  const short = itemOf(beesScript({ s2Questions: 1 }), 'era_checks')
  assert.equal(short.pass, false)
  assert.equal(short.detail, 'Missing or short in: Sharing the location.')
  assert.ok(!short.detail.includes(COURSE))
  assert.deepEqual([...FRAME_ERAS], ['opening', 'closing'])
})

test('taughtFirst says each change once, and the draft keeps each change once', () => {
  const sections = [{ sectionId: 's1', title: 'Finding food' }]
  const line = 'Bees find flowers by memory, by scent and by sight, and they come back to the best ones.'
  // the walk: one new line in "Finding flowers by memory, scent and sight" taught two questions, then an improve kept it again
  const one = { sectionId: 's1', stepId: 's1r1-4', exhibit: 'Finding flowers by memory, scent and sight', question: 0, line }
  const two = { ...one, question: 1 }
  const note = taughtFirstNote([one, two, one], sections)
  assert.equal(note.match(/now says/g).length, 1, note)
  assert.match(note, /I made one change: in "Finding food", "Finding flowers by memory, scent and sight" now says "/)
  // two different changes are both said
  const moved = { sectionId: 's1', stepId: 's1r1-6', exhibit: 'The round dance', question: 0, moved: true }
  assert.match(taughtFirstNote([one, two, moved, moved], sections), /I made 2 changes: .* now says .*; in "Finding food", a question now comes after "The round dance", which teaches it\.$/)
  // kept on the draft: the same entry once (the polish appended every round's entries again), at most 20
  assert.deepEqual(mergeTaught([one, two], [one, two, moved]), [one, two, moved])
  assert.equal(mergeTaught(Array.from({ length: 30 }, (_, i) => ({ ...one, question: i }))).length, 20)
  assert.deepEqual(mergeTaught(null, undefined), [])
  // every place the draft keeps them merges them
  const builder = read('web/app/server/learn/public-builder.mjs')
  assert.match(builder, /taughtFirst: mergeTaught\(best\.taughtFirst, tried\.taught\)/)
  assert.match(builder, /taughtFirst: mergeTaught\(draft\.taughtFirst, taughtNow\)/)
  assert.doesNotMatch(builder, /taughtFirst: \[\.\.\.list\(/)
})

// what the walk's scan read as a section or step id in person-facing words
const STEP_ID = /(?<![\w-])(?:s\d{1,2}(?:[rc]\d{1,3})?-\d+|overview[rc]\d{1,3}-\d+|overview-\d+)(?![\w-])/

test('check_course_build says each item in the person\'s words too: said names screens by their words; detail keeps the ids', () => {
  const script = beesScript()
  script.steps.push({ id: 'overviewc1-1', kind: 'predict', era: 'opening', title: 'Your guess' }, { id: 's3r1-3', kind: 'check', era: 's2', title: 'Which way is the food?' })
  const hints = personItem({ id: 'practice-hints', label: 'Every practice question has a hint for a wrong try', pass: false, severity: 'warn', detail: 'No hint: s3r1-3, overviewc1-1.' }, script)
  assert.equal(hints.detail, 'No hint: s3r1-3, overviewc1-1.', 'the ids stay for the fixes')
  assert.doesNotMatch(hints.said, STEP_ID)
  assert.match(hints.said, /the quiz question "Which way is the food\?"/)
  assert.match(hints.said, /the prediction "Your guess"/)
  // no detail: nothing added
  assert.deepEqual(personItem({ id: 'finale', label: 'The course ends with a finale', pass: true, severity: 'error' }, script), { id: 'finale', label: 'The course ends with a finale', pass: true, severity: 'error' })
  // a course-format problem's label is the person's words; its detail keeps the message with the ids
  const label = personLabel('overviewc1-1: names no source.', script)
  assert.doesNotMatch(label, STEP_ID)
  assert.match(label, /^The prediction "Your guess": names no source\.$/)
  assert.doesNotMatch(personLabel('s9r9-9: names no source.', null), STEP_ID, 'an id the script does not hold is left out')
  // wired into the check: every item goes out through personItem, every format label through personLabel
  const publish = read('web/app/server/learn/public-publish.mjs')
  assert.match(publish, /items: checklist\.map\(\(item\) => personItem\(item, entry\.script\)\)/)
  assert.match(publish, /items: checklist\.map\(\(item\) => personItem\(item, script\)\), choices: null/)
  assert.equal(publish.match(/add\(`format_\$\{problem\.code \|\| 'problem'\}`, personLabel\(problem\.message, (entry\.)?script\), false, \{ detail: problem\.message,/g).length, 2)
  assert.match(read('web/app/server/actions/learn-public-build.mjs'), /said: \{ type: 'string', description: 'The detail as the person reads it/)
})
