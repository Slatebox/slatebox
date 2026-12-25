// What anyone may read of a library course (library.get, the export) holds no answer to its checks: no note a board hides
// from who starts there, and none of the words a learner is given once they answer. Those stay with the version's secrets.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/library-course-answers.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse, coursePackContent } from '../web/app/server/learn/course-pack.mjs'
import { answerableRecord } from '../web/app/server/learn/component-answers.mjs'
import { asStarted } from '../web/app/server/learn/check-copy.mjs'
import { contentForReader } from '../web/app/server/library/content-for-reader.mjs'
import { waitingNotes } from '../web/app/imports/api/common/waiting-notes.mjs'

// every slate-like part of a content: a step's own, the overview, a compiled one with its boards
const slatesIn = (value, out = []) => {
  if (!value || typeof value !== 'object') return out
  if (Array.isArray(value)) { for (const one of value) slatesIn(one, out); return out }
  if (value.creative?.model?.workshop || value.boards || Array.isArray(value.nodes)) out.push(value)
  for (const one of Object.values(value)) slatesIn(one, out)
  return out
}
// where in a content a text stands, by its keys
const placesOf = (value, text, at = '', out = []) => {
  if (typeof value === 'string') { if (value.includes(text)) out.push(at) } else if (value && typeof value === 'object') for (const [key, one] of Object.entries(value)) placesOf(one, text, at ? `${at}.${key}` : key, out)
  return out
}
const SAID_AFTER = ['reveal', 'explain', 'explanation']
const saidAfter = (value, out = new Set()) => {
  if (!value || typeof value !== 'object') return out
  for (const [key, one] of Object.entries(value)) {
    if (SAID_AFTER.includes(key)) for (const text of typeof one === 'string' ? [one] : Object.values(one || {})) if (typeof text === 'string' && text.length > 20) out.add(text)
    if (key === 'reveal' && typeof one?.text === 'string') out.add(one.text)
    saidAfter(one, out)
  }
  return out
}

// A sentence a lesson teaches everybody is no answer given away: it stands among the facts of a step that asks nothing, and
// nowhere in a board (a rule, a question, a card), where it would say which answer it belongs to.
const taughtInALesson = (content, places) => places.every((at) => !/(^|\.)(creative|boards)\./.test(at)) && places.some((at) => {
  const id = /^steps\.([^.]+)\.facts\.\d+\.text$/.exec(at)?.[1]
  return id && !content.steps[id].slate?.creative?.model?.workshop?.quiz
})

test('no library course gives away an answer before it is earned', () => {
  assert.ok(LIBRARY_COURSES.length > 5)
  const found = []
  let boards = 0, words = 0, taught = 0
  for (const entry of LIBRARY_COURSES) {
    const { content, secrets } = coursePackContent(entry), compiled = answerableRecord(compiledCourse(entry))
    // (a person's public course is published with its compiled boards in it too: public-publish.mjs)
    const given = contentForReader({ ...content, compiled: compiled.content }), said = JSON.stringify(given)
    const kept = saidAfter([secrets, compiled.secrets])
    words += kept.size
    for (const text of kept) if (said.includes(JSON.stringify(text).slice(1, -1))) {
      const where = placesOf(given, text)
      if (taughtInALesson(given, where)) { taught += 1; continue }
      found.push(`${entry.slug}: ${where.slice(0, 3).join(' and ')} says "${text.slice(0, 60)}"`)
    }
    for (const slate of slatesIn(given)) {
      const hidden = Array.isArray(slate.boards) ? [] : [...waitingNotes(asStarted(slate))]
      boards += 1
      for (const id of hidden) { const text = (slate.nodes || []).find((node) => node?.options?.id === id)?.options?.text; if (text) found.push(`${entry.slug}: holds a hidden note "${text.slice(0, 80)}"`) }
    }
  }
  assert.ok(boards > 50 && words > 50, 'the test found what it looks for')
  assert.ok(taught < words / 10, `taught in a lesson: ${taught} of ${words}`)
  const kinds = {}
  for (const one of found) { const kind = one.replace(/^[^:]*: /, '').replace(/ says ".*| "[^"]*"$/g, '').replace(/\.\d+/g, '.n').replace(/steps\.[^.]+/g, 'steps.x'); (kinds[kind] ||= []).push(one) }
  assert.deepEqual(Object.fromEntries(Object.entries(kinds).map(([kind, all]) => [kind, [all.length, all[0]]])), {})
})

test('a course its page reads still has everything it is drawn and taken from', () => {
  for (const entry of LIBRARY_COURSES) {
    const { content } = coursePackContent(entry), before = structuredClone(content), given = contentForReader(content)
    assert.deepEqual(content, before, 'what is stored stays')
    // the script, the path and the facts are the same; a board differs only by the explanations
    const { steps, slate, ...rest } = given, { steps: ownSteps, slate: _slate, ...own } = content
    assert.deepEqual(rest, own, entry.slug)
    const bare = (value) => JSON.parse(JSON.stringify(value, (key, one) => (key === 'explain' ? undefined : one)))
    assert.deepEqual(bare(steps), bare(ownSteps), entry.slug); assert.deepEqual(bare(slate), bare(content.slate), entry.slug)
  }
})

test('a check step whose board hides a note hands out neither the note nor its words', () => {
  const note = (id, text, associations = []) => ({ options: { id, text, xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations } })
  const workshop = { version: 1, title: 'Guess', lanes: ['tray', 'yes'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: 'yes' }], quiz: { mode: 'graded', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'a', kind: 'answer', on: true, questions: [{ qid: 'q', type: 'match', keyRef: 'k', explain: 'Because of the giraffe' }] }, { id: 'r', kind: 'reveal', on: true, after: 'answer', notes: ['answer'] }] } }
  const record = { revision: 1, model: { kind: 'workshop', version: 1, workshop } }
  for (const held of [{ creative: record }, { boards: { b2: record } }]) {
    const slate = { options: { name: 'Check' }, nodes: [note('intro', 'Your turn', [{ childId: 'answer', text: 'zanzibar' }]), note('answer', 'The quokka')], ...held }
    const content = { kind: 'course', course: { title: 'C', path: [] }, script: { v: 1, steps: [] }, slate, steps: { s1: { slate }, s2: { when: '2015', facts: [] } } }, given = contentForReader(content)
    assert.equal(/quokka|zanzibar|giraffe/.test(JSON.stringify(given)), false, Object.keys(held)[0])
    assert.deepEqual([given.steps.s1.slate.nodes.map(({ options }) => options.id), given.steps.s2], [['intro'], { when: '2015', facts: [] }])
    const shown = given.steps.s1.slate.creative ?? given.steps.s1.slate.boards.b2
    assert.equal(shown.model.workshop.quiz.questions[0].prompt, 'Well?')
  }
})
