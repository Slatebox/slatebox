// Course scripts, round 2 (course-script.mjs; course-interactions-r2 unit A2): the step kinds timeline, estimate,
// spectrum, rank, tree and pipeline, what each step teaches, era checks as check groups, and the secrets.
//   - each kind: a valid step passes; each broken field is refused with its own code, in plain words;
//   - wave B kinds (chain, riskmap, spot, dial, scenario) are switched off: refused with a clear sentence, never played;
//   - teaches names a concept; cites are required on a public course for every step that holds a truth;
//   - splitScript moves every truth (a chip's date, an estimate's number, a ranking's order, a tree's parents, a
//     pipeline's slots and captions, an era check's own questions) into the secrets: none is left in the script;
//   - the owner's report rows summarize each kind with aggregates only.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ANSWER_KINDS, GROUP_TYPES, INTERACTIVE_KINDS, PLANNED_KINDS, ROUND2_KINDS, SCRIPT_KINDS, TEACHES, axisValue, groupSecretKey, holdsTruth, rankItemIds,
  resultsSummary, splitScript, validateScript,
} from '../web/app/imports/api/common/learn/course-script.mjs'
import { coursePackContent } from '../web/app/server/learn/course-pack.mjs'
import { AI, ERA1_GROUP, R2_STEPS, r2Script } from './learn-course-r2-fixture.mjs'

const codes = (result) => result.problems.map((p) => p.code)
/** The AI script with one step changed (or added) and validated against the course's path. */
function withStep(step, { requireCites = false } = {}) {
  const script = structuredClone(AI.script)
  const at = script.steps.findIndex((s) => s.id === step.id)
  if (at >= 0) script.steps[at] = step
  else script.steps.splice(script.steps.findIndex((s) => s.id === 'q-check-watson') + 1, 0, step)
  return validateScript(script, { path: AI.steps }, { requireCites })
}
const change = (kind, fields) => ({ ...structuredClone(R2_STEPS[kind]), ...fields })

test('the round 2 kinds are script kinds, interactive and answered; wave B kinds are not', () => {
  assert.deepEqual(ROUND2_KINDS, ['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'])
  for (const kind of ROUND2_KINDS) for (const list of [SCRIPT_KINDS, INTERACTIVE_KINDS, ANSWER_KINDS]) assert.ok(list.includes(kind), kind)
  for (const kind of Object.keys(PLANNED_KINDS)) for (const list of [SCRIPT_KINDS, INTERACTIVE_KINDS, ANSWER_KINDS]) assert.ok(!list.includes(kind), kind)
  assert.deepEqual(Object.keys(PLANNED_KINDS), ['chain', 'riskmap', 'spot', 'dial', 'scenario'])
  assert.deepEqual(GROUP_TYPES, { place: 'timeline', estimate: 'estimate', rank: 'rank', tree: 'tree', slot: 'pipeline' })
})

test('every round 2 kind: a valid step passes, and the whole fixture script passes against the course', () => {
  for (const kind of ROUND2_KINDS) assert.deepEqual(withStep(structuredClone(R2_STEPS[kind])).problems, [], kind)
  const all = validateScript(r2Script(), { path: AI.steps })
  assert.deepEqual(all.problems, [])
  // month and day lines, rows, a range estimate, a top n, a parent to place, a loop
  const variants = [
    change('timeline', { unit: 'month', range: ['2018-06', '2021-06'], chips: [{ id: 'gpt2', label: 'GPT-2', at: '2019-02' }, { id: 'gpt3', label: 'GPT-3', at: '2020-05' }], anchors: undefined }),
    change('timeline', { unit: 'day', range: ['2022-11-01', '2022-12-31'], chips: [{ id: 'chatgpt', label: 'ChatGPT', at: '2022-11-30' }], anchors: undefined }),
    change('timeline', { rows: [{ id: 'labs', label: 'Labs' }, { id: 'papers', label: 'Papers' }] }),
    change('timeline', { chips: R2_STEPS.timeline.chips.map(({ at: _at, ...chip }) => chip) }),
    change('estimate', { scale: 'linear', range: [0, 60], unit: 'percent', mode: 'range', answer: 15.3, anchors: undefined, tolerance: { kind: 'abs', full: 2, half: 6 } }),
    change('rank', { top: 2 }),
    change('rank', { answer: ['AI for science', 'The transformer', 'Making models bigger', 'Pre-training on lots of text'], top: 3 }),
    change('tree', { parents: [...R2_STEPS.tree.parents, { id: 'chat', label: 'Chat models', place: true, under: 'language' }] }),
    change('pipeline', { loop: true }),
  ]
  for (const step of variants) assert.deepEqual(withStep(step).problems, [], `${step.kind} ${JSON.stringify(step).slice(0, 80)}`)
})

test('every round 2 kind refuses a broken step with its own code, in plain words', () => {
  const refused = [
    ['timeline', { unit: 'week' }, 'unit'],
    ['timeline', { range: [2017, 2009] }, 'range'],
    ['timeline', { unit: 'month', range: ['2018-13', '2021-06'] }, 'range'],
    ['timeline', { chips: [] }, 'chips'],
    ['timeline', { chips: [{ id: 'a', label: 'A', at: 2011 }, { id: 'a', label: 'B', at: 2012 }] }, 'chips'],
    ['timeline', { chips: [{ id: 'a', label: 'A', at: 2011 }, { id: 'b', label: 'B' }] }, 'chips'],
    ['timeline', { chips: [{ id: 'a', label: 'A', at: 2030 }] }, 'chip_at'],
    ['timeline', { unit: 'day', range: ['2022-11-01', '2022-12-31'], chips: [{ id: 'a', label: 'A', at: '2022-11-31' }], anchors: undefined }, 'chip_at'],
    ['timeline', { anchors: [{ label: 'Off the line', at: 1990 }] }, 'anchors'],
    ['timeline', { tolerance: { full: 2, half: 1 } }, 'tolerance'],
    ['timeline', { rows: [{ id: 'r', label: 'x'.repeat(41) }] }, 'rows'],
    ['estimate', { scale: 'cubic' }, 'scale'],
    ['estimate', { range: [0, 1e13] }, 'range'],
    ['estimate', { answer: 1e8 }, 'answer'],
    ['estimate', { answer: undefined }, 'answer'],
    ['estimate', { mode: 'both' }, 'mode'],
    ['estimate', { unit: 'parsecs' }, 'unit'],
    ['estimate', { format: 'roman' }, 'format'],
    ['estimate', { tolerance: { kind: 'feel', full: 0.1, half: 1 } }, 'tolerance'],
    ['spectrum', { labels: ['Only one end'] }, 'labels'],
    ['rank', { items: ['Only one'] }, 'items'],
    ['rank', { items: ['Same', 'same'] }, 'items'],
    ['rank', { top: 9 }, 'top'],
    ['rank', { answer: ['The transformer', 'AI for science'] }, 'answer'],
    ['rank', { answer: ['The transformer', 'AI for science', 'Making models bigger', 'Pre-training on lots of text'], top: 1 }, 'top'],
    ['tree', { root: '' }, 'root'],
    ['tree', { parents: [] }, 'parents'],
    ['tree', { cards: [{ id: 'gpt2', label: 'GPT-2', under: 'language' }] }, 'cards'],
    ['tree', { cards: [...R2_STEPS.tree.cards.slice(1), { id: 'x', label: 'GPT-2', under: 'nowhere' }] }, 'tree_under'],
    ['tree', { parents: [{ id: 'language', label: 'Language models', under: 'science' }, { id: 'science', label: 'Science models' }] }, 'tree_under'],
    ['tree', { cards: [...R2_STEPS.tree.cards, { id: 'dup', label: 'Language models', under: 'science' }] }, 'tree_names'],
    ['pipeline', { slots: [{ id: 'only' }] }, 'slots'],
    ['pipeline', { pieces: R2_STEPS.pipeline.pieces.map((pc) => (pc.id === 'ship' ? { ...pc, slot: 'tune' } : pc)) }, 'slot_piece'],
    ['pipeline', { pieces: R2_STEPS.pipeline.pieces.map((pc) => (pc.id === 'rules' ? { ...pc, slot: 'nowhere' } : pc)) }, 'slot_piece'],
    ['pipeline', { slots: R2_STEPS.pipeline.slots.map((sl) => ({ ...sl, caption: 'x'.repeat(161) })) }, 'slots'],
    ['pipeline', { loop: 'yes' }, 'loop'],
  ]
  for (const [kind, fields, code] of refused) {
    const result = withStep(change(kind, fields))
    assert.equal(result.ok, false, `${kind} ${JSON.stringify(fields)}`)
    assert.ok(codes(result).includes(code), `${kind} ${JSON.stringify(fields)}: ${JSON.stringify(result.problems)}`)
    for (const p of result.problems) { assert.match(p.message, /\.$/, p.message); assert.doesNotMatch(p.message, /undefined|\[object/, p.message) }
  }
  // the interactionId is required and unique, as every answered step's is
  assert.ok(codes(withStep(change('rank', { interactionId: undefined }))).includes('interaction'))
  assert.ok(codes(withStep(change('rank', { interactionId: 'q-check-watson' }))).includes('interaction_twice'))
})

test('wave B kinds are switched off: a script naming one is refused with a clear sentence, never played as another kind', () => {
  for (const kind of Object.keys(PLANNED_KINDS)) {
    const result = withStep({ id: `q-${kind}`, kind, era: 'era-1', title: 'Later', interactionId: `q-${kind}`, prompt: 'Not yet.' })
    const p = result.problems.find((x) => x.code === 'kind_off')
    assert.ok(p, kind)
    assert.match(p.message, new RegExp(`${kind} \\(.+\\) is planned and not switched on yet`))
  }
  // and a wave B question in an era check
  const script = structuredClone(AI.script)
  script.steps.find((s) => s.id === 'c-check-era-1').questions = [{ type: 'connect', prompt: 'Link them.' }]
  assert.ok(codes(validateScript(script, { path: AI.steps })).includes('kind_off'))
})

test('teaches names what an interactive step teaches; reflect may go to the retro', () => {
  for (const value of TEACHES) assert.deepEqual(withStep(change('spectrum', { teaches: value })).problems, [], value)
  assert.ok(codes(withStep(change('spectrum', { teaches: 'vibes' }))).includes('teaches'))
  const script = structuredClone(AI.script)
  script.steps[0].teaches = 'when'
  assert.ok(codes(validateScript(script, { path: AI.steps })).includes('teaches'), 'a chapter teaches nothing to answer')
  const reflect = structuredClone(AI.script.steps.find((s) => s.kind === 'reflect'))
  assert.deepEqual(withStep({ ...reflect, toRetro: true }).problems, [])
  assert.ok(codes(withStep({ ...reflect, toRetro: 'yes' })).includes('to_retro'))
})

test('a public course cites on every step that holds a truth; a spectrum or a ranking of opinion holds none', () => {
  assert.equal(holdsTruth(R2_STEPS.timeline), true)
  assert.equal(holdsTruth({ ...R2_STEPS.timeline, chips: R2_STEPS.timeline.chips.map(({ at: _a, ...c }) => c) }), false)
  for (const kind of ['estimate', 'tree', 'pipeline']) assert.equal(holdsTruth(R2_STEPS[kind]), true, kind)
  assert.equal(holdsTruth(R2_STEPS.spectrum), false)
  assert.equal(holdsTruth(R2_STEPS.rank), false)
  assert.equal(holdsTruth({ ...R2_STEPS.rank, answer: R2_STEPS.rank.items }), true)
  const cite = AI.script.steps.find((s) => s.kind === 'exhibit').artifacts[0].url
  // the AI script's own predicts and checks carry no cites (a library course is not held to the public gate): only this
  // step's problems count here
  const own = (kind, fields) => withStep(change(kind, fields), { requireCites: true }).problems.filter((p) => p.stepId === R2_STEPS[kind].id).map((p) => p.code)
  for (const kind of ['timeline', 'estimate', 'tree', 'pipeline']) {
    assert.deepEqual(own(kind, {}), ['cites_required'], kind)
    assert.deepEqual(own(kind, { cites: [cite] }), [], kind)
    assert.deepEqual(own(kind, { cites: ['https://example.com/not-here'] }), ['cite_unknown'], kind)
  }
  for (const kind of ['spectrum', 'rank']) assert.deepEqual(own(kind, {}), [], kind)
})

test('a spectrum pairs only with an earlier spectrum', () => {
  const script = r2Script()
  assert.ok(validateScript(script, { path: AI.steps }).ok)
  const end = script.steps.find((s) => s.id === 'q-r2-spectrum-end')
  end.pairsWith = 'q-r2-rank'
  assert.ok(codes(validateScript(script, { path: AI.steps })).includes('pairs_with'), 'not a spectrum')
  const late = r2Script()
  const first = late.steps.find((s) => s.id === 'q-r2-spectrum')
  first.pairsWith = 'q-r2-spectrum-end'
  assert.ok(codes(validateScript(late, { path: AI.steps })).includes('pairs_with'), 'a later one')
})

test('an era check may hold its own questions: round 2 ones are checked as their kind and must hold their answer', () => {
  const script = r2Script()
  assert.ok(validateScript(script, { path: AI.steps }).ok)
  const broken = (q, code) => {
    const s = structuredClone(script)
    s.steps.find((x) => x.id === 'c-check-era-1').questions = [q]
    const result = validateScript(s, { path: AI.steps })
    assert.ok(codes(result).includes(code), `${code}: ${JSON.stringify(result.problems)}`)
    assert.ok(result.problems.every((p) => /question 1/.test(p.message) || p.code !== code))
  }
  broken({ ...ERA1_GROUP[0], chips: ERA1_GROUP[0].chips.map(({ at: _a, ...c }) => c) }, 'question_key')
  broken({ type: 'rank', prompt: 'Order these.', items: ['a', 'b', 'c'] }, 'question_key')
  broken({ ...ERA1_GROUP[3], slots: [{ id: 'one' }] }, 'slots')
  broken({ ...ERA1_GROUP[0], unit: 'week' }, 'unit')
  const many = structuredClone(script)
  many.steps.find((x) => x.id === 'c-check-era-1').questions = Array.from({ length: 13 }, () => ERA1_GROUP[1])
  assert.ok(codes(validateScript(many, { path: AI.steps })).includes('questions'))
  const board = structuredClone(script)
  board.steps.find((x) => x.id === 'c-check-era-1').layout = 'board'
  assert.ok(codes(validateScript(board, { path: AI.steps })).includes('layout'), 'a round 2 question needs its own board')
})

test('axisValue: a year as itself, a month from year 0, a day from 1970; anything else is not a value', () => {
  assert.equal(axisValue('year', 2012), 2012)
  assert.equal(axisValue('month', '2019-02'), 2019 * 12 + 1)
  assert.equal(axisValue('month', '2019-13'), NaN)
  assert.equal(axisValue('day', '1970-01-02'), 1)
  assert.equal(axisValue('day', '2022-11-30'), 19326)
  assert.equal(axisValue('day', '2021-02-30'), NaN)
  assert.equal(axisValue('number', '12'), NaN)
  assert.equal(axisValue('number', Infinity), NaN)
})

test('splitScript keeps every truth in the secrets: none is left in what the library publishes', () => {
  const script = r2Script()
  const before = JSON.stringify(script)
  const { script: published, secrets } = splitScript(script)
  assert.equal(JSON.stringify(script), before, 'the source script is not changed')
  const step = (id) => published.steps.find((s) => s.id === id)
  // timeline: the chips without their dates; the dates (as the line's values) and tolerance in the secrets
  assert.ok(step('q-r2-timeline').chips.every((c) => c.at === undefined))
  assert.deepEqual(secrets['q-r2-timeline'], { kind: 'timeline', at: { watson: 2011, alexnet: 2012, gans: 2014, alphago: 2016 } })
  // estimate: no answer, no reveal
  assert.deepEqual(Object.keys(step('q-r2-estimate')).filter((k) => ['answer', 'reveal', 'tolerance'].includes(k)), [])
  assert.deepEqual(secrets['q-r2-estimate'], { kind: 'estimate', answer: 1.75e11, reveal: R2_STEPS.estimate.reveal })
  // rank of opinion: nothing secret; a graded one keeps its order as item indexes
  assert.equal(secrets['q-r2-rank'], undefined)
  const graded = splitScript({ ...script, steps: [{ ...R2_STEPS.rank, answer: ['AI for science', 'The transformer', 'Making models bigger', 'Pre-training on lots of text'] }] })
  assert.deepEqual(graded.secrets['q-r2-rank'], { kind: 'rank', answer: [3, 0, 2, 1] })
  assert.equal(graded.script.steps[0].answer, undefined)
  // tree: no card (nor parent to place) keeps its under
  assert.ok(step('q-r2-tree').cards.every((c) => c.under === undefined))
  assert.deepEqual(secrets['q-r2-tree'], { kind: 'tree', under: { gpt2: 'language', bert: 'language', gpt3: 'language', alphafold: 'science' } })
  const placing = splitScript({ ...script, steps: [{ ...R2_STEPS.tree, parents: [...R2_STEPS.tree.parents, { id: 'chat', label: 'Chat models', place: true, under: 'language' }] }] })
  assert.equal(placing.script.steps[0].parents.find((p) => p.id === 'chat').under, undefined)
  assert.equal(placing.secrets['q-r2-tree'].under.chat, 'language')
  // pipeline: no slot keeps its caption, no piece its slot
  assert.ok(step('q-r2-pipeline').slots.every((s) => s.caption === undefined) && step('q-r2-pipeline').pieces.every((p) => p.slot === undefined))
  assert.deepEqual(secrets['q-r2-pipeline'].slot, { text: 'data', pretrain: 'pre', task: 'tune', ship: 'use', rules: null })
  assert.equal(Object.keys(secrets['q-r2-pipeline'].captions).length, 3)
  // the era check's own questions go whole to the secrets; the published step says only how many
  assert.equal(step('c-check-era-1').questions, undefined)
  assert.equal(step('c-check-era-1').questionCount, ERA1_GROUP.length)
  assert.deepEqual(secrets[groupSecretKey('c-check-era-1')], { kind: 'eraCheck', questions: ERA1_GROUP })
  // a spectrum holds nothing secret
  assert.equal(secrets['q-r2-spectrum'], undefined)
  // and nothing secret is left in any published round 2 step or era check (an anchor's place is shown on purpose)
  for (const s of published.steps.filter((x) => ROUND2_KINDS.includes(x.kind) || x.kind === 'eraCheck')) {
    const json = JSON.stringify({ ...s, anchors: undefined })
    assert.doesNotMatch(json, /"answer":|"reveal":|"explain":|"under":|"caption":|"slot":|"at":|"tolerance":|"questions":/, s.id)
  }
  assert.doesNotMatch(JSON.stringify(published), /"answer":|"reveal":|"explain":|"check":/)
  assert.ok(validateScript(published).problems.every((p) => p.code !== 'kind'), 'the published script still reads as a script')
})

test('rankItemIds: a readable slug of each item, unique, never its place', () => {
  assert.deepEqual(rankItemIds(['The transformer', 'AI for science', 'A.I. for science!']), ['the-transformer', 'ai-for-science', 'a-i-for-science'])
  assert.deepEqual(rankItemIds(['Same thing', 'same-thing']), ['same-thing', 'same-thing-2'])
  assert.deepEqual(rankItemIds(['%%%']), ['item'])
})

test('the owner\'s report: each round 2 kind summarized with aggregates only, never who', () => {
  const script = r2Script()
  const r = (learner, interactionId, answer, extra = {}) => ({ learner, interactionId, stepId: interactionId, answer, ...extra })
  const responses = [
    r('u1', 'q-r2-spectrum', { t: 'values', at: { me: 20 } }), r('u2', 'q-r2-spectrum', { t: 'values', at: { me: 70 } }), r('u3', 'q-r2-spectrum', { t: 'values', at: { me: 100 } }),
    r('u1', 'q-r2-estimate', { t: 'values', at: { guess: 1.7e11 } }, { correct: true, score: 1 }), r('u2', 'q-r2-estimate', { t: 'values', at: { guess: 2e9 } }, { correct: false, score: 0 }),
    r('u1', 'q-r2-rank', { t: 'order', order: ['the-transformer', 'ai-for-science', 'making-models-bigger', 'pre-training-on-lots-of-text'] }),
    r('u2', 'q-r2-rank', { t: 'order', order: ['ai-for-science', 'the-transformer'] }),
    r('u1', 'q-r2-timeline', { t: 'values', at: { watson: 2011 } }, { correct: false, score: 0.5 }), r('u2', 'q-r2-timeline', { t: 'values', at: { watson: 2011 } }, { correct: true, score: 1 }),
    r('u1', 'q-r2-tree', { t: 'parents', parent: {} }, { correct: true, score: 1 }),
    r('u1', 'q-r2-pipeline', { t: 'placements', placements: [] }, { correct: false, score: 0.25 }),
  ]
  const rows = new Map(resultsSummary(script, [], responses).map((row) => [row.stepId, row]))
  const spectrum = rows.get('q-r2-spectrum')
  assert.equal(spectrum.answered, 3)
  assert.deepEqual(spectrum.bins, [0, 0, 1, 0, 0, 0, 0, 1, 0, 1])
  assert.equal(spectrum.median, 70)
  const estimate = rows.get('q-r2-estimate')
  assert.equal(estimate.correct, 1)
  assert.equal(estimate.meanPercent, 50)
  assert.equal(estimate.bins, null, 'a log line is not binned evenly; the server\'s aggregate has its bins')
  assert.equal(estimate.median, (1.7e11 + 2e9) / 2)
  const rank = rows.get('q-r2-rank')
  // Borda: u1 gives 3, 2, 1, 0; u2 gives ai-for-science 3 and the transformer 2
  assert.deepEqual(rank.points, { 'the-transformer': 5, 'pre-training-on-lots-of-text': 0, 'making-models-bigger': 1, 'ai-for-science': 5 })
  assert.deepEqual(rank.classOrder, ['The transformer', 'AI for science', 'Making models bigger', 'Pre-training on lots of text'])
  assert.equal(rank.correct, undefined, 'a ranking of opinion has no right answer')
  assert.deepEqual([rows.get('q-r2-timeline').correct, rows.get('q-r2-timeline').meanPercent], [1, 75])
  assert.deepEqual([rows.get('q-r2-tree').correct, rows.get('q-r2-pipeline').meanPercent], [1, 25])
  // the server's aggregates win when it has them
  const withAgg = new Map(resultsSummary(script, [], responses, {
    'q-r2-spectrum': { as: 'distribution', bins: [9, 0, 0, 0, 0, 0, 0, 0, 0, 1], n: 10, median: 5 },
    'q-r2-rank': { as: 'rank', points: { 'making-models-bigger': 9 }, n: 4 },
  }).map((row) => [row.stepId, row]))
  assert.deepEqual([withAgg.get('q-r2-spectrum').bins[0], withAgg.get('q-r2-spectrum').median], [9, 5])
  assert.equal(withAgg.get('q-r2-rank').classOrder[0], 'Making models bigger')
  // nothing in a row names a learner
  assert.doesNotMatch(JSON.stringify([...rows.values()]), /"u1"|"u2"|"u3"|learner/)
})

test('a path check may hold round 2 questions: the course pack keeps their keys by their place in the check', () => {
  const entry = structuredClone(AI)
  const check = entry.steps.find((s) => s.stepId === 'check-era-1')
  const classic = check.questions.length
  check.questions.push(structuredClone(ERA1_GROUP[0]), structuredClone(ERA1_GROUP[3]))
  const pack = coursePackContent(entry)
  // the classic questions keep their board and keys as they always had
  assert.equal(Object.keys(pack.secrets.keys['check-era-1']).length, classic)
  // each round 2 question's keys, by its place in the check (never on a board or in the version)
  const groups = pack.secrets.groups['check-era-1']
  assert.deepEqual(groups.map((g) => [g.index, g.kind]), [[classic, 'timeline'], [classic + 1, 'pipeline']])
  assert.deepEqual(groups[0].keys['k-q1'].at, { deepmind: 2010, alexnet: 2012, gans: 2014, alphago: 2016 })
  assert.equal(groups[0].release.truth, 'place')
  assert.equal(Object.keys(groups[1].keys.flow.slot).length, 3)
  assert.equal(Object.keys(groups[1].keys.flow.captions).length, 3)
  assert.doesNotMatch(JSON.stringify(pack.content), /The maker makes a sample|"at":2010/)
  // a library course with classic checks only packs as it always did: no groups
  assert.equal(coursePackContent(AI).secrets.groups, undefined)
})
