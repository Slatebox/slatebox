// Growth tick 60 (2026-12-05): the agent's own example on a guest's first library board always ends in a preview.
// On test the agent declined its own impact × effort example ("five ideas for growing a newsletter": the board holds nine
// product ideas and its Do now square opens full), and once the reorg sandbox's ("add two made-up people": it knew no way
// to put a card under a manager). So each built-in example's request must fit its board's rules, the lane chat is told what
// it needs (a tree's "under", a matrix's scores, what is already full), a refusal, no change or error is asked once more,
// and the board's ready-made example is previewed when both tries fail. Counted as the growth side step example-failed.
// imports/api/common/agent-starters.mjs, server/methods/lane-chat.mjs, ui/components/workshop/WorkshopConversation.jsx.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import 'slateboxjs/workshops/rules'
import { catalogPreset } from 'slateboxjs/catalog'
import { catalogSamples as samples } from 'slateboxjs/workshops/samples'
import {
  AUTO_BOARDS, BOARD_CASES, EXAMPLE_FAILED, EXAMPLE_FALLBACKS, KEEPS_TASKS, STARTER_COPY, applyExampleFallback, exampleFailedKind,
  exampleOutcome, exampleRetryRequest, runExample,
} from '../web/app/imports/api/common/agent-starters.mjs'
import { proposeLaneReply } from '../web/app/imports/api/common/lane-conversation.mjs'
import { proposeDirectMapEdit } from '../web/app/imports/api/common/map-direct-edits.mjs'
import '../web/app/imports/api/common/board-chat.mjs'
import { STARTER_STEPS, STARTER_STEP_LABELS, cleanLabel } from '../web/app/imports/api/common/growth.mjs'
import { boardEditFormats, boardFull } from '../web/app/server/methods/lane-chat.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const boardOf = (itemId) => validateWorkshop(catalogPreset(itemId.replace(/^builtin-/, ''), undefined, samples))
const isMap = (model) => Boolean(model.lanes[0].station)
const reader = (model) => (isMap(model) ? (next, sentence) => proposeDirectMapEdit(next, sentence) : (next, sentence) => proposeLaneReply(next, sentence, null, { by: 'Ada' }))
const WORDS = { two: 2, three: 3, four: 4, five: 5, ten: 10 }
// the most commands one lane chat answer may carry (lane-chat.mjs laneChangeTool: commands maxItems)
const MAX_COMMANDS = 12

test('every built-in example board has a ready-made example its own reader takes, within its rules', () => {
  assert.deepEqual(Object.keys(EXAMPLE_FALLBACKS).sort(), [...AUTO_BOARDS].sort())
  for (const itemId of AUTO_BOARDS) {
    const model = boardOf(itemId)
    const next = applyExampleFallback(itemId, model, reader(model))
    assert.ok(next, itemId + ': its ready-made example is read and kept within the board\'s rules')
    assert.notDeepEqual(next, model, itemId)
    assert.doesNotThrow(() => validateWorkshop(next), itemId)
    // it changes the board where a guest can see it: at least two cards or steps named for the case
    const before = new Set([...model.cards, ...model.lanes].map(item => item.label))
    const named = [...next.cards, ...next.lanes].filter(item => !before.has(item.label))
    assert.ok(named.length >= 2, itemId + ' names ' + named.length)
    // a board that keeps the cards it came with keeps their count
    if (KEEPS_TASKS.includes(model.kind)) assert.equal(next.cards.length, model.cards.length, itemId)
    // no placeholder tokens and the words say agent, never AI
    for (const command of EXAMPLE_FALLBACKS[itemId]) {
      assert.doesNotMatch(command, /\b[A-Z]{4,}\b/, command)
      assert.doesNotMatch(command, /\bAI\b/, command)
    }
  }
})

test('a ready-made example is refused, never forced, once the board no longer takes it', () => {
  const model = boardOf('builtin-impact-effort')
  const renamed = proposeLaneReply(model, 'Rename card Faster search to Something else', null, { by: 'Ada' }).workshop
  assert.equal(applyExampleFallback('builtin-impact-effort', renamed, reader(renamed)), null)
  assert.equal(applyExampleFallback('community-x', model, reader(model)), null)
  assert.equal(applyExampleFallback('builtin-impact-effort', model, null), null)
})

test('each built-in example request fits its board: what it adds has room, what it renames is there', () => {
  for (const itemId of AUTO_BOARDS) {
    const text = BOARD_CASES[itemId].text
    const model = boardOf(itemId)
    assert.doesNotMatch(text, /\b[A-Z]{4,}\b|\bAI\b/, itemId)
    const full = boardFull(model)
    if (/\brename each\b/i.test(text)) {
      // a rename leaves every card where it is: no limit can refuse it, and it fits one answer
      const renamed = isMap(model) ? model.lanes.length + 1 : model.cards.length
      assert.ok(renamed >= 2 && renamed <= MAX_COMMANDS, itemId + ' renames ' + renamed)
      continue
    }
    assert.ok(!KEEPS_TASKS.includes(model.kind), itemId + ' keeps the cards it came with: its example renames')
    const m = /\b(\d+|two|three|four|five|ten)\b/i.exec(text)
    assert.ok(m, itemId + ' says how many it adds')
    const adds = Number(m[1]) || WORDS[m[1].toLowerCase()]
    // room: lanes with no limit take any number (a bin lane takes none); a limited lane takes what it has left
    const rules = model.behaviour?.rules ?? []
    let room = 0
    for (const lane of model.lanes) {
      if (rules.some(rule => rule.kind === 'bin' && rule.lane === lane.id)) continue
      const caps = [lane.capacity, ...rules.filter(rule => rule.kind === 'capacity' && rule.where === lane.id).map(rule => rule.max)].filter(Number.isInteger)
      room += caps.length ? Math.max(0, Math.min(...caps) - model.cards.filter(card => card.laneId === lane.id && !card.parentId).length) : Infinity
    }
    assert.ok(room >= adds, `${itemId}: ${adds} to add, room for ${room} (${full.join('; ')})`)
    // goals each need an add and an owner: still one answer
    const perCard = model.nest?.owners?.length ? 2 : 1
    assert.ok(adds * perCard <= MAX_COMMANDS, itemId)
  }
  // impact × effort no longer asks to add ideas to a board whose Do now square opens full
  assert.equal(BOARD_CASES['builtin-impact-effort'].text, 'Make this board about growing a newsletter: rename each idea to fit')
  assert.match(BOARD_CASES['builtin-reorg-sandbox'].text, /each under the manager they report to$/)
})

test('the lane chat is told what is full, so the agent never proposes a card there', () => {
  assert.deepEqual(boardFull(boardOf('builtin-sales-pipeline')), ['Proposal holds 3 of 3: add or move no cards there'])
  assert.deepEqual(boardFull(boardOf('builtin-impact-effort')), ['Do now holds 3 of 3: score no more cards into it'])
  for (const id of ['builtin-retro', 'builtin-team-board', 'builtin-now-next-later', 'builtin-goals-owners', 'builtin-decision-path']) assert.deepEqual(boardFull(boardOf(id)), [], id)
  // a lane filled to its rule's limit is said as full; a warning rule is not a limit
  let retro = boardOf('builtin-retro')
  for (const label of ['A', 'B', 'C']) retro = proposeLaneReply(retro, `Add card ${label} to Went well`, null, { by: 'Ada' }).workshop
  assert.deepEqual(boardFull(retro), ['Went well holds 3 of 3: add or move no cards there'])
  assert.deepEqual(boardFull(undefined), [])
  const server = read('web/app/server/methods/workshops.js')
  assert.match(server, /const full = map \? \[\] : boardFull\(workshop\)/)
  assert.match(server, /\.\.\.\(full\.length && \{ fullNow: full \}\)/)
})

test('the lane chat names a tree\'s "under" and a matrix\'s scores and squares, each read by the board', () => {
  assert.deepEqual(boardEditFormats(boardOf('builtin-impact-effort')), ['Score CARD Impact N, Effort N (each 1 to 10)', 'Move CARD to Do now, Plan it, Later or Skip'])
  for (const id of ['builtin-reorg-sandbox', 'builtin-discovery-tree', 'builtin-incident-review']) assert.deepEqual(boardEditFormats(boardOf(id)), ['Move CARD under CARD'], id)
  let matrix = boardOf('builtin-impact-effort')
  for (const command of ['Add card Referral rewards to Not scored yet', 'Score Referral rewards Impact 8, Effort 6', 'Move Slack alerts to Later']) {
    matrix = proposeLaneReply(matrix, command, null, { by: 'Ada' }).workshop
  }
  const card = label => matrix.cards.find(item => item.label === label)
  assert.deepEqual([card('Referral rewards').laneId, card('Referral rewards').fields], ['matrix', { effort: 6, impact: 8 }])
  assert.equal(card('Slack alerts').laneId, 'matrix')
  assert.ok(card('Slack alerts').fields.impact < 5 && card('Slack alerts').fields.effort < 5)
  let org = boardOf('builtin-reorg-sandbox')
  for (const command of ['Add card Jamie Fox to Org chart', 'Move Jamie Fox under Jo Park, Growth']) org = proposeLaneReply(org, command, null, { by: 'Ada' }).workshop
  assert.equal(org.cards.find(item => item.label === 'Jamie Fox').parentId, 'jo')
  // a line asked for on a tree says how a card goes under another (the reorg sandbox's refusal on test, growth tick 60)
  assert.throws(() => proposeLaneReply(org, 'Connect Jamie Fox to Jo Park, Growth', null, { by: 'Ada' }), /This board has no lines: a card goes under another with “Move CARD under CARD”\./)
})

test('an example answer is a preview only when there is something to keep', () => {
  const model = boardOf('builtin-retro')
  const changed = proposeLaneReply(model, 'Add card Shipped on time to Went well', null, { by: 'Ada' }).workshop
  assert.equal(exampleOutcome({ reply: 'Done.', workshop: changed }, model), 'preview')
  assert.equal(exampleOutcome({ drawing: { canvas: {} } }, model), 'preview')
  assert.equal(exampleOutcome({ reply: 'I can’t invent ideas for this board.', workshop: null }, model), 'refused')
  assert.equal(exampleOutcome({ reply: 'Each of these goes beside the boards.', catalog: ['retro'] }, model), 'refused')
  assert.equal(exampleOutcome({ reply: 'Done.', workshop: structuredClone(model) }, model), 'no-ops')
  assert.equal(exampleOutcome(null, model), 'refused')
})

test('the second try is the board\'s own request said plainly, with no placeholder tokens', () => {
  for (const itemId of AUTO_BOARDS) {
    const text = BOARD_CASES[itemId].text
    const again = exampleRetryRequest(text)
    assert.ok(again.startsWith(text.replace(/[.\s]+$/, '') + '. '), itemId)
    assert.ok(again.length <= 1000, itemId + ' fits the message box and the lane chat (1,200)')
    assert.doesNotMatch(again, /\b[A-Z]{4,}\b|\bAI\b/, itemId)
  }
  assert.match(exampleRetryRequest('Fill this in.'), /^Fill this in\. This is an example/)
  assert.match(exampleRetryRequest('x'), /make up believable content yourself and do not ask questions/)
  assert.match(exampleRetryRequest('x'), /put no more cards in a column or square than it holds/)
})

test('a refused example is asked once more, and a second try that previews is shown', async () => {
  const model = boardOf('builtin-impact-effort')
  const changed = proposeLaneReply(model, 'Rename card SSO to Welcome series', null, { by: 'Ada' }).workshop
  const asked = [], counted = []
  const answers = [{ reply: 'I would rather not invent ideas.', workshop: null }, { reply: 'Renamed.', workshop: changed }]
  const answer = await runExample({ ask: async text => { asked.push(text); return answers.shift() }, model, board: 'builtin-impact-effort',
    message: BOARD_CASES['builtin-impact-effort'].text, fallback: async () => assert.fail('no ready-made example after a preview'), failed: kind => counted.push(kind) })
  assert.equal(answer.workshop, changed)
  assert.deepEqual(asked, [BOARD_CASES['builtin-impact-effort'].text, exampleRetryRequest(BOARD_CASES['builtin-impact-effort'].text)])
  assert.deepEqual(counted, ['impact-effort.refused.retry'])
  // a first answer that previews is shown as it is: one request, nothing counted
  const once = []
  const first = await runExample({ ask: async text => { once.push(text); return { reply: 'Renamed.', workshop: changed } }, model, board: 'builtin-impact-effort',
    message: 'm', failed: kind => counted.push(kind) })
  assert.equal(first.workshop, changed)
  assert.deepEqual(once, ['m'])
  assert.deepEqual(counted, ['impact-effort.refused.retry'])
})

test('when both tries fail, the board\'s ready-made example is the preview, never a refusal', async () => {
  for (const [first, reason] of [[{ reply: 'No.', workshop: null }, 'refused'], [null, 'error'], ['same', 'no-ops']]) {
    const model = boardOf('builtin-impact-effort')
    const counted = []
    let calls = 0
    const ask = async () => {
      calls += 1
      if (first === null) throw Object.assign(Error('The model could not prepare a reply.'), { error: 'reply-unavailable' })
      return first === 'same' ? { reply: 'Done.', workshop: structuredClone(model) } : first
    }
    const answer = await runExample({ ask, model, board: 'builtin-impact-effort', message: 'm',
      fallback: async () => applyExampleFallback('builtin-impact-effort', model, reader(model)), failed: kind => counted.push(kind) })
    assert.equal(calls, 2, reason + ': asked twice, never more')
    assert.equal(answer.fallback, true, reason)
    assert.equal(answer.reply, STARTER_COPY.fallbackReply)
    assert.equal(answer.workshop.cards.find(card => card.id === 'search').label, 'Referral rewards')
    assert.deepEqual(counted, ['impact-effort.' + reason + '.fallback'])
  }
})

test('with no ready-made example the first answer stands, and the allowance\'s refusals keep their own turn', async () => {
  const model = boardOf('builtin-retro')
  const counted = []
  const refusal = { reply: 'No.', workshop: null }
  assert.equal(await runExample({ ask: async () => refusal, model, board: 'community-x', message: 'm', failed: kind => counted.push(kind) }), refusal)
  assert.deepEqual(counted, ['community-x.refused.none'])
  const guest = Object.assign(Error('Save your work to keep asking.'), { error: 'guest' })
  let calls = 0
  await assert.rejects(runExample({ ask: async () => { calls += 1; throw guest }, model, board: 'builtin-retro', message: 'm', stops: err => err.error === 'guest',
    fallback: async () => assert.fail('the allowance refusal keeps its turn'), failed: kind => counted.push(kind) }), err => err === guest)
  assert.equal(calls, 1)
  // a ready-made example that throws is as none
  const broken = await runExample({ ask: async () => refusal, model, board: 'builtin-retro', message: 'm', fallback: async () => { throw Error('x') }, failed: kind => counted.push(kind) })
  assert.equal(broken, refusal)
  assert.deepEqual(counted, ['community-x.refused.none', 'retro.refused.none'])
})

test('example-failed is a counted side step with a clean kind for every board', () => {
  assert.equal(EXAMPLE_FAILED, 'example-failed')
  assert.ok(STARTER_STEPS.includes('example-failed'))
  assert.doesNotMatch(STARTER_STEP_LABELS['example-failed'], /\bAI\b/)
  for (const itemId of AUTO_BOARDS) for (const reason of ['refused', 'no-ops', 'error']) for (const then of ['retry', 'fallback', 'none']) {
    const kind = exampleFailedKind(itemId, reason, then)
    assert.equal(cleanLabel(kind), kind, kind)
  }
  assert.equal(exampleFailedKind('builtin-break-down-problem', 'refused', 'fallback'), 'break-down-problem.refused.fallback')
  assert.equal(exampleFailedKind(undefined, 'odd', 'odd'), 'board.error.none')
  const server = read('web/app/server/growth/meteor.js')
  assert.match(server, /abandoned: 'preview-abandoned', failed: 'example-failed', ownShown: 'own-slate-shown', ownUsed: 'own-slate-used', ownDismissed: 'own-slate-dismissed' \}\[input\.step\]/)
})

test('the page runs the example through runExample, carries its board, and names a ready-made example as such', () => {
  const workshop = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  const submit = workshop.slice(workshop.indexOf('async function exampleRun('), workshop.indexOf('// Leaving a proposal that is still being prepared'))
  assert.match(submit, /const byExample = byAgent \? starterAsk\.current : null/)
  assert.match(submit, /if \(byExample\) proposal = await exampleRun\(byExample, ask, onSlate \? said : message, target\)\n\s*else proposal = await ask\(onSlate \? said : message\)/)
  assert.match(submit, /const ask = text => \([\s\S]{0,500}: onSlate \? drawOnSlate\(text\) : propose\(text, target\)\)/) // Restated (chat that flows, 2026-12-26)
  assert.match(submit, /stops: err => \['sign-in', 'guest', 'drafting-off'\]\.includes\(err\.error\) \|\| isCreditRefusal\(err\.error\)/)
  assert.match(submit, /applyExampleFallback\(run\.board, target\.model, onMap \? \(now, sentence\) => proposeDirectMapEdit\(now, sentence\)/)
  assert.match(submit, /failed: exampleFailed \}\)/)
  assert.match(submit, /\.\.\.\(example && proposal\.fallback \? \{ fallback: true \} : \{\}\)/)
  assert.match(workshop, /board: starterRun\.board \?\? null/)
  assert.match(workshop, /fallback: waitingFallback,/)
  assert.match(workshop, /keepAsk\(preview\.example, preview\.fallback\)/)
  const page = read('web/app/imports/ui/components/AgentStarters.jsx')
  assert.match(page, /setRun\(\{ shareId, text: item\.text, example: autoKind\(item\.id\), board: base\.itemId, nonce: Date\.now\(\) \}\)/)
  assert.match(page, /export function exampleFailed\(kind\) \{\n\s*if \(typeof kind === 'string' && kind\) report\('failed', kind\)/)
  assert.match(page, /const \[heading, noteBody\] = noteWords\(busy, fallback\)/)
  assert.match(page, /if \(fallback\) return \[STARTER_COPY\.autoFallbackHeading, STARTER_COPY\.autoFallbackBody\]/)
  for (const key of ['autoFallbackHeading', 'autoFallbackBody', 'fallbackReply', 'fallbackKeep']) {
    assert.ok(STARTER_COPY[key], key)
    assert.doesNotMatch(STARTER_COPY[key], /\bAI\b|colour|behaviour/, key)
  }
})
