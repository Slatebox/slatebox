// A drafted course whose choices run past a board's room (fix/course-choice-length, 2026-12-06): the post-to-course
// harness on TEST (a latent.space post) drafted a section question with a choice over 60 characters, and the compiler
// refused the whole course ("A choice of question 1 has 1 to 60 characters.") -> agent_unavailable. A fixable draft is
// repaired, never refused: each choice is cut at a word to 60 or fewer, the choices stay distinct, and the right
// answer stays on its own choice.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as builder from '../web/app/server/learn/public-builder.mjs'

const { compileDraft, partsFromDraft, scriptFrom } = builder
const NOW = '2026-12-06T12:00:00.000Z'
const sources = {
  artifacts: [
    { id: 'a1', type: 'page', title: 'T', org: 'O', date: '2000', url: 'https://a.example.org/1', check: 'a phrase on it', verifiedAt: NOW },
    { id: 'a2', type: 'page', title: 'U', org: 'O', date: '2001', url: 'https://b.example.org/2', check: 'another phrase', verifiedAt: NOW },
  ],
  quotes: [], videos: [],
}
const LONG = 'The Soviet Union, with a rocket built from a missile design of the time'
const TWIN_A = 'Agents that plan with a long context window and then call tools to read the codebase'
const TWIN_B = 'Agents that plan with a long context window and then call tools to edit the codebase'

const draftWith = (questions, extra = []) => ({
  title: 'T',
  overview: { steps: [{ kind: 'chapter', headline: 'Hello' }] },
  sections: [{
    title: 'S',
    steps: [{ kind: 'chapter', headline: 'Start' }, { kind: 'exhibit', artifactIds: ['a1'], whatChanged: 'w', whyItMattered: 'y', when: '2000' }, ...extra],
    check: { questions },
  }],
  finale: { headline: 'F' },
})

function built(draft) {
  const made = partsFromDraft(draft, { sources })
  const { script, path } = scriptFrom(made.parts, { sources })
  return { script, path, out: compileDraft(script, path, { courseId: 'draft-x' }) }
}
const checkOf = (script) => script.steps.find((st) => st.id === 's1-check')
const keysOf = (out) => {
  const board = out.compiled.slates.flatMap((sl) => sl.boards).find((b) => b.stepId === 's1-check')
  return Object.values(out.compiled.keys).find((perSlate) => perSlate[board.id])?.[board.id]
}
function fits(choices) {
  for (const c of choices) assert.ok(c.length >= 1 && c.length <= 60, `"${c}" is ${c.length} characters`)
  assert.equal(new Set(choices.map((c) => c.toLowerCase())).size, choices.length, `distinct: ${JSON.stringify(choices)}`)
}

test('a section question with a 70+ character choice compiles: the choice is cut at a word, the right answer kept', () => {
  assert.ok(LONG.length > 70)
  const { script, out } = built(draftWith([
    { type: 'single', prompt: 'Who launched it first?', choices: [LONG, 'NASA', 'The European Space Agency'], answer: LONG, citeIds: ['a1'] },
    { type: 'truefalse', prompt: 'It flew in 1957.', answer: true, citeIds: ['a1'] },
  ]))
  assert.equal(out.ok, true, JSON.stringify(out.problems))
  const q = checkOf(script).questions[0]
  assert.equal(q.choices.length, 3, 'no choice lost')
  fits(q.choices)
  assert.ok(LONG.startsWith(q.choices[0]) && !/\s$/.test(q.choices[0]), `cut at a word: "${q.choices[0]}"`)
  assert.ok(/\b(missile|design|built)\b/.test(q.choices[0]) || q.choices[0].split(' ').length >= 8, 'a clean, readable cut')
  assert.equal(q.answer, q.choices[0], 'the answer is the cut choice it named')
  const keyed = keysOf(out)
  assert.equal(Object.values(keyed)[0].lane, 'c1', 'the right lane is still the long choice')
})

test('two long choices the cut would make the same stay distinct, each answer on its own', () => {
  assert.equal(TWIN_A.slice(0, 60), TWIN_B.slice(0, 60))
  const { script, out } = built(draftWith([
    { type: 'single', prompt: 'Which one changes files?', choices: [TWIN_A, TWIN_B, 'Neither'], answer: TWIN_B, citeIds: ['a1'] },
    { type: 'multi', prompt: 'Which use tools?', choices: [TWIN_A, TWIN_B, 'A chat with no tools'], answer: [TWIN_A, TWIN_B], citeIds: ['a2'] },
  ]))
  assert.equal(out.ok, true, JSON.stringify(out.problems))
  const [single, multi] = checkOf(script).questions
  fits(single.choices)
  fits(multi.choices)
  assert.equal(single.choices.length, 3)
  assert.match(single.choices[0], /\bread\b/, 'each keeps the word that tells it apart')
  assert.match(single.choices[1], /\bedit\b/)
  assert.equal(single.answer, single.choices[1], 'the right answer is still the edit choice')
  assert.deepEqual(multi.answer, [multi.choices[0], multi.choices[1]])
  const keys = Object.values(keysOf(out))
  assert.equal(keys[0].lane, 'c2')
  assert.deepEqual(keys[1].lanes, ['c1', 'c2'])
})

test('a one-question check step and an answer given as an index or as the cut text also compile', () => {
  const { script, out } = built(draftWith([
    { type: 'single', prompt: 'Which came first?', choices: ['NASA', LONG], answer: 1, citeIds: ['a1'] },
    { type: 'single', prompt: 'Which came second?', choices: ['NASA', LONG], answer: 'NASA', citeIds: ['a1'] },
  ], [{ kind: 'check', question: { type: 'single', prompt: 'Who?', choices: [LONG, 'NASA'], answer: LONG.slice(0, 50), citeIds: ['a1'] } }]))
  assert.equal(out.ok, true, JSON.stringify(out.problems))
  const one = script.steps.find((st) => st.kind === 'check')
  assert.ok(one, 'the one-question check is kept')
  fits(one.question.choices)
  assert.equal(one.question.answer, one.question.choices[0])
  const [first, second] = checkOf(script).questions
  fits(first.choices)
  assert.equal(first.answer, first.choices[1])
  assert.equal(second.answer, 'NASA')
})

test('fitChoices: pure, at most the room, distinct, the answer by text, index or cut', () => {
  assert.equal(typeof builder.fitChoices, 'function')
  const fit = builder.fitChoices([TWIN_A, TWIN_B, 'Neither'], 60)
  fits(fit.choices)
  assert.equal(fit.at(TWIN_B), 1)
  assert.equal(fit.at(2), 2)
  assert.equal(fit.at(fit.choices[0]), 0)
  assert.equal(fit.at('Something else'), -1)
  assert.equal(fit.at(7), -1)
  assert.equal(builder.fitChoices(['Same', 'same'], 60), null, 'two choices the same as written are no question')
  assert.deepEqual(builder.fitChoices(['Short', 'Also short'], 60).choices, ['Short', 'Also short'], 'short choices are kept as written')
  // parting only in a mark past the room: the place in the list tells them apart
  const head = 'word '.repeat(14).trim()
  const marks = builder.fitChoices([`${head} alpha, beta`, `${head} alpha; beta`], 60)
  fits(marks.choices)
})

// the same class on the same path: a board's column is named in 80 characters (a poll's option, a prediction's
// choice), a ranking's, a tree's and a pipeline's title in 120, and a tree's long parent is still the one its cards name
const words = (n, w) => Array.from({ length: n }, (_, i) => `${w}${i}`).join(' ')
const tf = { type: 'truefalse', prompt: 'It flew in 1957.', answer: true, citeIds: ['a1'] }
for (const [name, step, check] of [
  ['a poll option over 80 characters', { kind: 'poll', prompt: 'What do you expect?', options: [words(25, 'a'), words(25, 'b'), 'Not sure'] }, (s) => s.options],
  ['a prediction choice over 80 characters', { kind: 'predict', prompt: 'What happened next?', choices: [words(25, 'a'), words(25, 'b')], answer: words(25, 'b'), reveal: 'The second one.', citeIds: ['a1'] }, (s) => s.choices],
  ['a ranking titled past 120 characters', { kind: 'rank', prompt: words(40, 'p'), items: ['First', 'Second', 'Third'], answer: ['First', 'Second', 'Third'], citeIds: ['a1'] }, (s) => [s.title]],
  ['a pipeline titled past 120 characters', { kind: 'pipeline', prompt: words(40, 'p'), flow: ['Plan', 'Build', 'Ship'], citeIds: ['a1'] }, (s) => [s.title]],
  ['a tree whose parents run past 80 characters', { kind: 'tree', prompt: 'Sort them.', root: 'Kinds', parents: [words(30, 'm'), words(30, 'n')], cards: [{ label: 'One', under: words(30, 'm') }, { label: 'Two', under: words(30, 'n') }, { label: 'Three', under: words(30, 'm') }], citeIds: ['a1'] }, (s) => s.parents.map((p) => p.label)],
]) {
  test(`${name} compiles, held to its room at a word, never dropped`, () => {
    const { script, out } = built(draftWith([tf], [step]))
    assert.equal(out.ok, true, JSON.stringify(out.problems))
    const kept = script.steps.find((st) => st.era === 's1' && st.kind === step.kind)
    assert.ok(kept, `the ${step.kind} is kept`)
    const room = step.kind === 'rank' || step.kind === 'pipeline' ? 120 : 80
    for (const label of check(kept)) assert.ok(label.length >= 1 && label.length <= room, `"${label}" fits ${room}`)
    if (step.kind === 'predict') assert.equal(kept.answer, kept.choices[1], 'the prediction keeps its answer')
  })
}
