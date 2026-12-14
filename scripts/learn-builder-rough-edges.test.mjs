// Course builder rough edges from the r7 TEST walk (2026-12-14):
//   - the publish refusal named a screen by its raw step id ('overviewc3-1'): it names it by its title, as the
//     checklist does (learn-public-publish.test.mjs drives the publish);
//   - Publish is not there while an item keeps a course from publishing, so the author never heard why or that the
//     draft was kept: where Publish would be, the builder says what stops it, that the draft is saved, and what next;
//   - the builder's quote of an exhibit it changed was cut mid-word ("...Then bees puke the ho"): cut at a word, with
//     an ellipsis;
//   - a bee course was asked for a "not legal advice" disclaimer: only a topic that needs one is (legal, medical,
//     financial), never a course with a stray word.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BUILDER_WORDS, checklistView } from '../web/app/imports/api/common/learn/course-builder-ui.mjs'
import { CONTENT_SENSITIVE, contentSensitive } from '../web/app/imports/api/common/learn/course-policy.mjs'
import { detailForPerson, quoteWords, taughtFirstNote } from '../web/app/server/learn/public-builder.mjs'
import { teachRefusal } from '../web/app/server/learn/public-publish.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('the teach-first refusal names each screen by its title, as the checklist does, never by its step id', () => {
  const script = { steps: [{ id: 'overviewc3-1', kind: 'predict', title: 'How fast can a worker bee fly?' }, { id: 's1-e1', kind: 'exhibit', title: 'Flight' }] }
  const untaught = { id: 'teach-before-test', fixHint: 'A course may only ask what an earlier stop taught.', detail: '1 of 12 questions and guesses ask what was not taught before them: stop 4 (overviewc3-1, a guess), "How fast can a worker honeybee fly, would you guess?": its answer ("15 mph") not taught before it.' }
  const said = teachRefusal(untaught, script)
  assert.doesNotMatch(said, /overviewc3-1/)
  assert.match(said, /stop 4 \(the prediction "How fast can a worker bee fly\?", a guess\)/)
  assert.ok(said.includes(detailForPerson(untaught.detail, script)), 'the checklist\'s own words')
  assert.match(said, /Your draft is saved\. Make the builder's suggested change, or revise the section it names, then publish again\.$/)
  // publish hands it the course's script
  assert.match(read('web/app/server/learn/public-publish.mjs'), /teachRefusal\(untaught, entry\.script\)/)
})

test('where Publish would be: what stops it, that the draft is saved, and what to do next', () => {
  const untaught = { id: 'teach-before-test', label: 'Every question and guess comes after the stops that teach what it asks', pass: false, severity: 'error', fix: { action: 'revise', sectionId: 'overview' } }
  const other = { id: 'cites', label: 'Every question and prediction cites a source in the course', pass: false, severity: 'error' }
  const view = checklistView({ ok: false, usable: false, items: [other, untaught] }, { canGenerate: true })
  assert.equal(view.ok, false)
  assert.equal(view.wait, 'Not ready to publish yet. Still to do: Every question and guess comes after the stops that teach what it asks. Your draft is saved. Press Fix this under that item, or revise the section it names, then publish.')
  // no fix to press (the agent cannot write any more, or the item has none): the item to fix
  const noFix = checklistView({ ok: false, usable: false, items: [other] }, { canGenerate: true })
  assert.equal(noFix.wait, 'Not ready to publish yet. Still to do: Every question and prediction cites a source in the course. Your draft is saved. Fix the item marked with a cross, then publish.')
  assert.equal(checklistView({ ok: false, usable: false, items: [untaught] }, { canGenerate: false }).wait, BUILDER_WORDS.publishWait(untaught.label, false))
  // publishable: nothing to wait for
  assert.equal(checklistView({ ok: true, usable: true, items: [{ id: 'a', label: 'A', pass: true }] }, { canGenerate: true }).wait, null)
  // the page shows it in place of Publish (the checklist's own line), never only the old "Publish opens once..."
  const turns = read('web/app/imports/ui/components/learn/builder/CourseBuilderTurns.jsx')
  assert.match(turns, /view\.meetsBar \? BUILDER_WORDS\.checklistOk : view\.usable \? BUILDER_WORDS\.checklistShare : view\.wait/)
  assert.match(turns, /\{view\.ok && <Button[^\n]*data-builder-publish=""/)
})

test('the builder quotes a changed exhibit cut at a word, with an ellipsis, never mid-word', () => {
  const line = 'Foragers fly out to collect nectar, carry it home in a honey stomach, and pass it on. Then bees puke the honey into cells and fan it dry.'
  const quoted = quoteWords(line, 120)
  assert.ok(quoted.length <= 120, `${quoted.length}`)
  assert.ok(quoted.endsWith('…'))
  assert.ok(line.startsWith(quoted.slice(0, -1)), 'the words as they are, up to the cut')
  assert.match(quoted, /honey into…$/, 'cut after a whole word')
  assert.equal(quoteWords('Short and whole.', 120), 'Short and whole.')
  assert.equal(quoteWords('Ends, with a comma, here and more', 20), 'Ends, with a comma…', 'no dangling comma before the ellipsis')
  const note = taughtFirstNote([{ sectionId: 's1', exhibit: 'How honey is made', line }], [{ sectionId: 's1', title: 'In the hive' }])
  assert.match(note, /"How honey is made" now says "Foragers fly out[^"]*honey into…"/)
  assert.doesNotMatch(note, /puke the ho"/)
})

test('a disclaimer only for a topic that needs one: a course\'s words read as legal, medical or money only when they keep coming back to it', () => {
  const bees = 'How bees make honey. A colony keeps its own laws: the queen\'s court feeds her, the abdomen contracts to pump nectar, and every worker has the right to a cell. Bees fight diseases with propolis. Text and pictures: copyright their owners.'
  assert.deepEqual(contentSensitive(bees), [], 'a bee course is none of them')
  assert.deepEqual(contentSensitive('Tenants can call a lawyer before a landlord files a lawsuit. Tenants who are sued may answer in small claims.'), ['legal'])
  assert.deepEqual(contentSensitive('Take the medication with food. If symptoms of the infection return, ask about other treatments for it.'), ['medical'])
  assert.deepEqual(contentSensitive('Index funds suit most investors saving for retirement; a pension and a mortgage come next.'), ['financial'])
  // a long course needs its words more often: one per CONTENT_SENSITIVE.perWords words
  const filler = 'Bees carry nectar home and fan it until it thickens into honey. '.repeat(120)
  assert.deepEqual(contentSensitive(`${filler} A lawyer once kept bees. A lawsuit over a hive made the news.`), [])
  assert.equal(CONTENT_SENSITIVE.min, 2)
})
