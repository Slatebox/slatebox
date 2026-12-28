// Join by phone, the layout module (web/app/imports/api/common/rooms/layout.mjs): a reveal's bars and labels, the
// questions list, the join card and Ask the room as plans of native notes that the engine's normalizePlan and
// validatePlan take and applyPlanToJSON draws.
// Run: node --test scripts/rooms-layout.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON, normalizePlan, validatePlan } from './rooms-test-world.mjs'
import { ACTIVITY_KINDS } from '../web/app/imports/api/common/rooms/activity.mjs'
import {
  LABEL_MAX, askCardPlan, boxOf, joinCardPlan, placeBeside, pollPart, questionsPlan, removeNotes, resultsPlan, shortKey, strike, truncate,
} from '../web/app/imports/api/common/rooms/layout.mjs'

const NOTE_ID = /^(?!__free_)[A-Za-z0-9_-]{1,64}$/

/** The plan as the engine takes it: normalized, valid, and drawn on an empty slate. → the drawn notes by id. */
function drawn(plan) {
  const { plan: normal } = normalizePlan({ message: plan.message, operations: plan.operations })
  const checked = validatePlan(normal)
  assert.deepEqual(checked.errors, [])
  assert.equal(checked.valid, true)
  for (const id of plan.noteIds) assert.match(id, NOTE_ID)
  const out = applyPlanToJSON({ options: {}, nodes: [] }, normal, { requireMatches: false })
  return new Map(out.slate.nodes.map((node) => [node.options.id, node.options]))
}

const rowsOf = (kind, publicPart, answers) => {
  const def = ACTIVITY_KINDS.get(kind)
  const part = def.validatePublic(publicPart).value
  return { activity: { id: `act-${kind}`, kind, publicPart: part }, results: def.resultRows(def.recount(answers, part), part) }
}

test('bars and labels: one label and count per option, a bar as long as its count for each that has one, inside the area', () => {
  const { activity, results } = rowsOf('poll', { question: 'Which first?', options: ['Red', 'Blue', 'Green'] }, [{ choices: [0] }, { choices: [0] }, { choices: [1] }, { choices: [0] }])
  const area = { x: 1000, y: 500, width: 720, height: 400 }
  const plan = resultsPlan({ activity, results, area })
  const notes = drawn(plan)
  const [h, ...rest] = plan.noteIds
  assert.equal(notes.get(h).text, '4 answers')
  assert.equal(rest.length, 8, 'three labels, three counts, and no bar for the one nobody picked')
  assert.ok(!plan.noteIds.some((x) => x.endsWith('-b2')))
  const id = (k, i) => plan.noteIds.find((x) => x.endsWith(`-${k}${i}`))
  assert.deepEqual([0, 1, 2].map((i) => notes.get(id('l', i)).text), ['Red', 'Blue', 'Green'])
  assert.deepEqual([0, 1, 2].map((i) => notes.get(id('c', i)).text), ['3 (75%)', '1 (25%)', '0 (0%)'])
  const width = (i) => notes.get(id('b', i)).width
  assert.equal(Math.round(width(0) / width(1)), 3)
  for (const o of notes.values()) {
    assert.ok(o.xPos >= area.x && o.yPos >= area.y && o.xPos + o.width <= area.x + area.width + 0.5 && o.yPos + o.height <= area.y + area.height + 0.5, `${o.id} inside the area`)
  }
  // Rows go down in order and do not overlap.
  const ys = [0, 1, 2].map((i) => notes.get(id('l', i)))
  assert.ok(ys[0].yPos + ys[0].height <= ys[1].yPos && ys[1].yPos + ys[1].height <= ys[2].yPos)
  // One group: the drawing moves as one.
  assert.equal(new Set([...notes.values()].map((o) => o.groupId)).size, 1)
})

test('long option text is cut at a word with an ellipsis; the full words never overflow the label', () => {
  const long = 'An option with a great many words that would never fit on one label of the chart'
  assert.ok(long.length > LABEL_MAX)
  const cut = truncate(long)
  assert.ok(cut.length <= LABEL_MAX && cut.endsWith('…'))
  assert.ok(long.startsWith(cut.slice(0, -1)))
  assert.equal(truncate('short'), 'short')
  const { activity, results } = rowsOf('poll', { question: 'Q', options: [long.slice(0, 80), 'B'] }, [{ choices: [0] }])
  const plan = resultsPlan({ activity, results })
  const notes = drawn(plan)
  const label = [...notes.values()].find((o) => o.text.endsWith('…'))
  assert.ok(label && label.text.length <= LABEL_MAX)
})

test('0 responses: every option with its count and no bar, and "No answers yet"; nothing divides by zero', () => {
  const { activity, results } = rowsOf('poll', { question: 'Q', options: ['A', 'B'] }, [])
  const plan = resultsPlan({ activity, results })
  const notes = drawn(plan)
  assert.equal(notes.get(plan.noteIds[0]).text, 'No answers yet')
  assert.deepEqual([...notes.values()].filter((o) => /-b\d$/.test(o.id)), [])
  assert.deepEqual([...notes.values()].filter((o) => /-c\d$/.test(o.id)).map((o) => o.text), ['0 (0%)', '0 (0%)'])
  assert.ok([...notes.values()].every((o) => Number.isFinite(o.xPos) && Number.isFinite(o.yPos)))
})

test('bars are as long as their numbers: none for zero, and the others in proportion, in one round and in two', (t) => {
  const was = process.env.SLATEBOX_3D
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was })
  process.env.SLATEBOX_3D = '1' // without it no note is under 20 (the save itself, both ways: rooms-ask-again.test.mjs)
  const counts = [0, 1, 2, 7, 20]
  const all = 30
  const results = { responders: all, rows: counts.map((count, i) => ({ label: `O${i}`, count, percent: Math.round((count / all) * 100) })) }
  const swapped = { responders: all, rows: results.rows.map((row, i) => ({ ...row, count: counts[4 - i] })) }
  const width = (plan, id) => plan.operations.find((op) => op.ids[0].endsWith(`-${id}`))?.width ?? 0
  const near = (got, want, words) => assert.ok(Math.abs(got - want) <= 1, `${words}: ${got}, not ${want}`)
  const activity = { id: 'x', kind: 'poll' }
  const one = resultsPlan({ activity, results })
  const two = resultsPlan({ activity, results, earlier: { round: 1, results: swapped } })
  for (const [plan, first, words] of [[one, 0, 'one round'], [two, 0, 'now'], [two, 10, 'first']]) {
    const mine = first ? [...counts].reverse() : counts
    const full = width(plan, `b${first + mine.indexOf(20)}`)
    mine.forEach((count, i) => (count ? near(width(plan, `b${first + i}`), (full * count) / 20, `${words}, ${count}`) : assert.equal(width(plan, `b${first + i}`), 0, `${words}, zero`)))
  }
  // one round: the longest bar takes all the room it has, however few picked it (20 of 30 as 30 of 30)
  const longest = (counts) => width(resultsPlan({ activity, results: { responders: all, rows: counts.map((count) => ({ label: 'O', count, percent: 50 })) } }), 'b0')
  assert.equal(longest([20, 10]), longest([30, 10]))
  assert.equal(longest([12, 9]), longest([30, 10]))
  // 1 of 5,000 is still seen
  assert.ok(width(resultsPlan({ activity, results: { responders: 5000, rows: [{ label: 'A', count: 4999, percent: 100 }, { label: 'B', count: 1, percent: 0 }] } }), 'b1') >= 2)
})

test('the question has the same room left and right in its box, and is the largest text of the drawing, whatever its length', () => {
  const rows = (n) => ({ responders: 8, rows: ['2/5', '5/6'].map((label, i) => ({ label, count: i === n ? 8 : 0, percent: i === n ? 100 : 0 })) })
  const answers = [...resultsPlan({ activity: { id: 'x', kind: 'poll' }, results: rows(0) }).operations, ...resultsPlan({ activity: { id: 'x', kind: 'poll' }, results: rows(1), earlier: { round: 1, results: rows(0) } }).operations]
  const largest = Math.max(...answers.map((op) => op.style.fontSize || 0))
  const card = (question) => {
    const { operations, ids } = askCardPlan({ askId: 'x', kind: 'poll', publicPart: { question, options: ['2/5', '5/6'] } })
    return { panel: operations.find((op) => pollPart(op.ids[0]) === 'panel'), words: operations.find((op) => op.ids[0] === ids.card), order: operations.map((op) => pollPart(op.ids[0])) }
  }
  const long = 'w'.repeat(20).concat(' ').repeat(9)
  for (const question of ['What is ½ + ⅓?', 'Which of these two is the better way to say that the pieces are the same size?', long, '光合作用'.repeat(20)]) {
    const { panel, words, order } = card(question)
    // the engine breaks lines at the note's own width, so the words' note is the narrower one (an offset would push a full line out)
    assert.ok(words.x - panel.x >= 12 && words.x - panel.x === panel.x + panel.width - (words.x + words.width), question)
    assert.equal(words.style.textOffset, undefined)
    assert.ok(words.y >= panel.y && words.y + words.height <= panel.y + panel.height)
    assert.deepEqual([order, panel.text, words.style.backgroundColor, words.style.groupId], [['panel', 'card', 'area'], undefined, 'transparent', panel.style.groupId], 'the words lie on the panel, one group')
    assert.ok(words.style.fontSize > largest, `${words.style.fontSize} beside ${largest}`)
  }
  assert.ok(card('What is ½ + ⅓?').words.style.fontSize > card(long).words.style.fontSize, 'a short one is larger')
  // the engine makes a note as tall as its words and 14 more, never the panel under it: the plan leaves that room
  const leaf = 'The leaf we kept in the dark for a week turned yellow while the one by the window stayed green the whole time. Which of these is the best explanation of what happened, going by what we measured today?'
  const tall = askCardPlan({ askId: 'x', kind: 'poll', publicPart: { question: leaf, options: ['No light', 'Too cold', 'Too dry'] } }).operations
  assert.ok(tall[0].height >= 5 * 24 * 1.37 + 14, `five lines in ${tall[0].height}`)
  assert.equal(tall[0].height, tall[1].height)
  assert.ok(tall[2].y >= tall[0].y + tall[0].height + 20, 'the results stay under it')
  assert.equal(card('What is ½ + ⅓?').panel.height, 160)
  assert.ok(card('光合作用'.repeat(15)).words.style.fontSize < card('photosyn '.repeat(7).slice(0, 60)).words.style.fontSize, 'wide letters are reckoned as wide')
  const [heading] = resultsPlan({ activity: { id: 'x', kind: 'poll' }, results: rows(0), area: { x: 100, y: 100, width: 720, height: 400 } }).operations
  assert.ok(heading.x >= 112 && heading.x + heading.width <= 808, 'how many answered stands as clear')
})

test('1 option (a rows list of one), and ties drawn equal in the kind\'s own order', () => {
  const one = resultsPlan({ activity: { id: 'x', kind: 'poll' }, results: { responders: 2, rows: [{ label: 'Only', count: 2, percent: 100 }] } })
  const notes = drawn(one)
  assert.equal(one.noteIds.length, 4)
  assert.equal([...notes.values()].find((o) => /-c0$/.test(o.id)).text, '2 (100%)')
  const { activity, results } = rowsOf('poll', { question: 'Q', options: ['First', 'Second', 'Third'] }, [{ choices: [1] }, { choices: [2] }])
  const tie = drawn(resultsPlan({ activity, results }))
  const bar = (i) => [...tie.values()].find((o) => o.id.endsWith(`-b${i}`))
  assert.equal(bar(1).width, bar(2).width)
  assert.deepEqual([0, 1, 2].map((i) => [...tie.values()].find((o) => o.id.endsWith(`-l${i}`)).text), ['First', 'Second', 'Third'], 'a tie never reorders the options')
})

test('rating: 1 to 5 in order with the average; pulse: too slow, just right, too fast in order', () => {
  const rating = rowsOf('rating', { question: 'How useful?' }, [{ value: 5 }, { value: 4 }, { value: 4 }, { value: 1 }])
  const r = resultsPlan(rating)
  const rn = drawn(r)
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => rn.get(r.noteIds.find((id) => id.endsWith(`-l${i}`))).text), ['1', '2', '3', '4', '5'])
  assert.equal(rn.get(r.noteIds[0]).text, '4 answers · average 3.5 of 5')
  const pulse = rowsOf('pulse', {}, [{ value: 'fast' }, { value: 'right' }, { value: 'fast' }])
  const p = resultsPlan(pulse)
  const pn = drawn(p)
  assert.deepEqual([0, 1, 2].map((i) => pn.get(p.noteIds.find((id) => id.endsWith(`-l${i}`))).text), ['Too slow', 'Just right', 'Too fast'])
  assert.deepEqual([0, 1, 2].map((i) => pn.get(p.noteIds.find((id) => id.endsWith(`-c${i}`))).text), ['0 (0%)', '1 (33%)', '2 (67%)'])
})

test('Q&A list: shown and answered only, most upvoted first, answered struck through and said to be answered', () => {
  const plan = questionsPlan({
    roomId: 'room-1',
    questions: [
      { id: 'a', text: 'Shown with few votes', status: 'shown', upvotes: 1, at: 1 },
      { id: 'b', text: 'Answered with many', status: 'answered', upvotes: 9, at: 2 },
      { id: 'c', text: 'Pending is never drawn', status: 'pending', upvotes: 50, at: 3 },
      { id: 'd', text: 'Hidden is never drawn', status: 'hidden', upvotes: 50, at: 4 },
    ],
  })
  const notes = drawn(plan)
  const texts = plan.noteIds.map((id) => notes.get(id).text)
  assert.equal(texts[0], 'Questions from the room')
  assert.equal(texts.length, 3)
  assert.equal(texts[1], `${strike('Answered with many')} (answered) (9 up)`)
  assert.equal(texts[2], 'Shown with few votes (1 up)')
  assert.ok(!texts.join(' ').includes('never drawn'))
  assert.equal(strike('ab c'), 'a̶b̶ c̶')
  assert.equal(drawn(questionsPlan({ roomId: 'r', questions: [] })).size, 1)
})

test('join card and Ask the room validate too; ids stay short whatever the room or activity id', () => {
  const longId = 'x'.repeat(64)
  assert.match(shortKey(longId), /^[0-9a-z]{7}$/)
  assert.equal(shortKey('a'), shortKey('a'))
  assert.notEqual(shortKey('a'), shortKey('b'))
  drawn(joinCardPlan({ roomId: longId, code: 'K7Q-4MZ', shortLink: 'https://app.example/j/K7Q4MZ', qr: { url: '/files/2026/12/03/u_hostUserAAAAAAAAA_1.png', width: 328, height: 328 } }))
  for (const [kind, publicPart] of [['poll', { question: 'Q', options: ['A', 'B'] }], ['rating', { question: 'R', low: 'no', high: 'yes' }], ['pulse', {}]]) {
    const plan = askCardPlan({ askId: longId, kind, publicPart })
    const notes = drawn(plan)
    assert.equal(plan.noteIds.length, 3)
    assert.equal(notes.get(plan.ids.results).text, 'Results show here after the reveal')
  }
  drawn(resultsPlan({ activity: { id: longId, kind: 'pulse' }, results: { responders: 0, rows: [] } }))
})

test('placement: beside the step\'s notes, or the slate\'s, or a clear spot on an empty slate; removing only notes that exist', () => {
  const nodes = [{ options: { id: 'a', xPos: 0, yPos: 10, width: 100, height: 50 } }, { options: { id: 'b', xPos: 500, yPos: 0, width: 100, height: 50 } }]
  assert.deepEqual(boxOf(nodes), { x: 0, y: 0, width: 600, height: 60 })
  assert.deepEqual(boxOf(nodes, ['a']), { x: 0, y: 10, width: 100, height: 50 })
  assert.equal(boxOf(nodes, ['zzz']), null)
  assert.deepEqual(placeBeside(nodes), { x: 680, y: 0 })
  assert.deepEqual(placeBeside(nodes, boxOf(nodes, ['a'])), { x: 180, y: 10 })
  assert.deepEqual(placeBeside([]), { x: 5000, y: 5000 })
  assert.deepEqual(removeNotes(nodes, ['a', 'gone', 'a']), [{ kind: 'delete_nodes', target: { ids: ['a'] } }])
  assert.deepEqual(removeNotes(nodes, ['gone']), [])
})
