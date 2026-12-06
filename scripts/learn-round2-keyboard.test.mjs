// Answering round 2 boards by keyboard in the course player (2026-12-04 review of the player unit): every round 2 board
// of both live courses can be answered without a pointer, to full marks, through the same answer a drag makes. A
// timeline, an estimate (a point or a range) and a spectrum move their markers along the line by keys (Round2Keys.jsx,
// round2-keyboard.mjs); a tree puts each card under the card it belongs to; a ranking and a flow use the column row a
// knowledge check has (CheckKeys.jsx, check-keyboard.mjs). The steps and the snapping are held equal to the engine's.
// Try again takes the released truth off a round 2 board until the new answer is graded.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { gradeQuiz, readPlacements, validateWorkshop } from 'slateboxjs/workshops/model'
import { axisSnap, axisStep, axisText } from 'slateboxjs/workshops/rules'
import { kitFor } from 'slateboxjs/boards'
import 'slateboxjs/boards/axis'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { componentsOf, gradeComponent, packCompiled, readComponentAnswer } from '../web/app/server/learn/component-answers.mjs'
import { answerShape, axisChips, courseAttempt, isRound2, responseComplete, responseOfBoard, round2Qid } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { placementsAfterMove } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { drawnAfterKeyboard, keyboardStage } from '../web/app/imports/api/common/learn/check-keyboard.mjs'
import {
  axisDrawnAfter, axisKeyMove, axisKeyStage, axisNudge, axisPickUp, axisSnapOf, axisStepOf, axisWords, drawnOf, round2KeyMode,
  treeDrawnAfter, treeKeyStage, treeTargets,
} from '../web/app/imports/api/common/learn/round2-keyboard.mjs'

const grade = { read: readPlacements, quiz: gradeQuiz }
const ui = (p) => readFileSync(new URL('../web/app/imports/ui/components/learn/' + p, import.meta.url), 'utf8')

const COMPONENTS = []
for (const entry of LIBRARY_COURSES) {
  const packed = packCompiled(compiledCourse(entry))
  for (const [id, c] of componentsOf(packed.content, packed.secrets)) if (isRound2(c.model)) COMPONENTS.push({ ...c, id, course: entry.slug })
}
const keyOf = (c) => { const q = c.model.behaviour.rules.find((r) => r.kind === 'answer')?.questions?.[0]; return q ? c.keys[q.keyRef] : null }
const axisBoards = COMPONENTS.filter((c) => round2KeyMode(c.model) === 'axis')
const treeBoards = COMPONENTS.filter((c) => round2KeyMode(c.model) === 'tree')

/** Press keys on a held marker until it is as near `want` as the keys go (Home first, then Right; Shift for big gaps). */
function steer(drawn, held, want, part = 'move') {
  const axis = drawn.axis
  const now = () => (part === 'hi' ? held.range[1] : part === 'lo' ? held.range[0] : held.range ? held.range[0] : held.at)
  const far = (v) => (axis.scale === 'log' ? Math.log10(v) : v)
  held = axisKeyMove(drawn, held, { key: want < now() ? 'Home' : 'End', part }).held
  let presses = 0
  for (; presses < 2000; presses++) {
    const dir = want > now() ? 'ArrowRight' : 'ArrowLeft'
    const big = Math.abs(far(want) - far(now())) > 10 * (axis.scale === 'log' ? 0.05 : axisStepOf(drawn))
    const next = axisKeyMove(drawn, held, { key: dir, shiftKey: big, part }).held
    const before = Math.abs(far(want) - far(now()))
    const after = Math.abs(far(want) - far(part === 'hi' ? next.range[1] : part === 'lo' ? next.range[0] : next.range ? next.range[0] : next.at))
    if (after >= before && !big) break
    if (after >= before && big) { const one = axisKeyMove(drawn, held, { key: dir, part }).held; const a1 = Math.abs(far(want) - far(part === 'hi' ? one.range[1] : part === 'lo' ? one.range[0] : one.range ? one.range[0] : one.at)); if (a1 >= before) break; held = one; continue }
    held = next
  }
  return held
}

test('the steps, the snapping and the words are the engine\'s, on every axis board of both live courses', () => {
  assert.ok(axisBoards.length >= 10, `axis boards: ${axisBoards.length}`)
  const kit = kitFor('axis')
  for (const c of axisBoards) {
    const m = validateWorkshop(structuredClone(c.model))
    assert.equal(axisStepOf(m), axisStep(m), c.id)
    const { min, max } = m.axis
    for (let i = 0; i <= 20; i++) {
      const v = m.axis.scale === 'log' ? 10 ** (Math.log10(min) + (i / 20) * (Math.log10(max) - Math.log10(min))) : min + (i / 20) * (max - min)
      const snapped = axisSnapOf(m, v)
      assert.equal(snapped, axisSnap(m, v), `${c.id} snap ${v}`)
      assert.equal(axisWords(m, snapped), axisText(m, snapped), `${c.id} words ${snapped}`)
      // one step and ten steps right, as the engine's axis kit moves a placed marker by key
      if (m.axis.range) continue
      const chip = axisChips(m)[0]
      const placed = { ...m, cards: m.cards.map((card) => (card.id === chip ? { ...card, laneId: m.lanes[0].id, at: snapped } : card)) }
      for (const [shiftKey, steps] of [[false, 1], [true, 10]]) {
        const edits = kit.keyEdit(placed, 'card-' + chip, { key: 'ArrowRight', shiftKey })
        assert.equal(axisNudge(placed, snapped, steps), edits[0].at, `${c.id} nudge ${steps} from ${snapped}`)
      }
    }
  }
})

test('every timeline, estimate and spectrum answers by keyboard alone: graded ones at full marks', () => {
  let graded = 0
  for (const c of axisBoards) {
    const k = keyOf(c)
    let drawn = validateWorkshop(structuredClone(c.model))
    const stage = axisKeyStage(drawn)
    assert.ok(stage.chips.length > 0, c.id)
    assert.ok(stage.chips.every((chip) => !chip.placed && chip.words === 'not placed'), `${c.id}: starts in the tray`)
    for (const chip of stage.chips) {
      let held = axisPickUp(drawn, chip.id)
      assert.ok(held, `${c.id}: picked up ${chip.id}`)
      const want = !k ? (drawn.axis.min + drawn.axis.max) / 2 : k.at ? k.at[chip.id] : k.value
      if (drawn.axis.range) {
        const half = (k.tolerance.full || 0) * 0.4
        held = steer(drawn, held, Math.max(drawn.axis.min, want - half), 'move')
        held = steer(drawn, held, Math.min(drawn.axis.max, want + half), 'hi')
        held = steer(drawn, held, Math.max(drawn.axis.min, want - half), 'lo')
        assert.ok(held.range[0] <= held.range[1], `${c.id}: a range in order`)
      } else {
        held = steer(drawn, held, want)
      }
      drawn = validateWorkshop(axisDrawnAfter(drawn, chip.id, held))
    }
    const sent = responseOfBoard(drawn, [])
    assert.equal(sent.t, drawn.axis.range ? 'ranges' : 'values', c.id)
    assert.equal(responseComplete(c.model, sent), true, `${c.id}: whole`)
    assert.ok(axisKeyStage(drawn).chips.every((chip) => chip.placed), `${c.id}: the row says every marker is placed`)
    const marked = gradeComponent(c, readComponentAnswer(c, sent, grade), grade)
    if (!k) { assert.equal(marked, null, `${c.id}: ungraded`); continue }
    assert.equal(marked.score, marked.max, `${c.id}: full marks by keyboard (${marked.score}/${marked.max}, sent ${JSON.stringify(sent)})`)
    graded += 1
  }
  assert.ok(graded >= 8, `graded axis boards answered by keyboard: ${graded}`)
})

test('a range: its ends never cross, and it stays within the board\'s rangeWidth', () => {
  const c = axisBoards.find((x) => x.model.axis.range)
  const m = validateWorkshop(structuredClone(c.model))
  const chip = axisChips(m)[0]
  let held = axisPickUp(m, chip)
  held = axisKeyMove(m, held, { key: 'End', part: 'lo' }).held
  assert.ok(held.range[0] <= held.range[1], 'the low end stops at the high end')
  const rule = (m.behaviour.rules || []).find((r) => r.kind === 'rangeWidth' && r.on !== false)
  held = axisKeyMove(m, held, { key: 'Home', part: 'lo' }).held
  if (rule?.max !== undefined) assert.ok(held.range[1] - held.range[0] <= rule.max + 1e-9, 'never wider than the rule allows')
  // the whole range keeps its width
  const before = held.range[1] - held.range[0]
  const moved = axisKeyMove(m, held, { key: 'ArrowRight', part: 'move' }).held
  assert.ok(Math.abs(moved.range[1] - moved.range[0] - before) < 1e-6)
  // Delete takes it off the line
  const off = axisDrawnAfter(axisDrawnAfter(m, chip, moved), chip, null)
  assert.equal(off.cards.find((card) => card.id === chip).at, undefined)
  assert.equal(off.cards.find((card) => card.id === chip).laneId, m.lanes[1].id)
})

test('every tree answers by keyboard alone: each card under the card it belongs to, full marks', () => {
  assert.ok(treeBoards.length > 0)
  for (const c of treeBoards) {
    const k = keyOf(c)
    let drawn = validateWorkshop(structuredClone(c.model))
    const stage = treeKeyStage(drawn)
    assert.deepEqual(new Set(stage.chips.map((chip) => chip.id)), new Set(Object.keys(k.parent)), c.id)
    // a card others sit under goes in first, as a person would
    const ids = Object.keys(k.parent)
    const ordered = [...ids].sort((a, b) => (ids.includes(k.parent[a]) ? 1 : 0) - (ids.includes(k.parent[b]) ? 1 : 0))
    for (const id of ordered) {
      const targets = treeTargets(drawn, id)
      assert.equal(targets[0].tray, true, '"Not placed" first')
      assert.ok(!targets.some((t) => t.id === id), 'never under itself')
      const target = targets.find((t) => t.id === k.parent[id])
      assert.ok(target, `${c.id}: ${k.parent[id]} offered for ${id}`)
      drawn = validateWorkshop(treeDrawnAfter(drawn, id, target.id))
    }
    // what useComponentTaking reads off the board after the keyboard's move: the placements and the answer
    const placed = placementsAfterMove(c.model, [], drawn, round2Qid(c.model))
    const sent = responseOfBoard(drawn, placed)
    assert.deepEqual(sent, { t: 'parents', parent: k.parent }, c.id)
    assert.equal(responseComplete(c.model, sent), true)
    const marked = gradeComponent(c, readComponentAnswer(c, sent, grade), grade)
    assert.equal(marked.score, marked.max, `${c.id}: full marks by keyboard`)
    // and back to the tray
    const back = treeDrawnAfter(drawn, ordered[0], drawn.quiz.tray)
    assert.equal(responseOfBoard(back, []).parent[ordered[0]], null)
    // a card is never offered under one of its own cards
    const withKids = ordered.find((id) => ids.some((x) => k.parent[x] === id))
    if (withKids) assert.ok(!treeTargets(drawn, withKids).some((t) => k.parent[t.id] === withKids && ids.includes(t.id)))
  }
})

test('a ranking and a flow answer with the column row: the order placed in turn, every slot filled, full marks', () => {
  for (const c of COMPONENTS.filter((x) => ['order', 'slots'].includes(answerShape(x.model)))) {
    assert.equal(round2KeyMode(c.model), null, `${c.id}: the column row`)
    const qid = round2Qid(c.model)
    let attempt = courseAttempt(c.id, c.model, null)
    const k = keyOf(c)
    const moves = answerShape(c.model) === 'order'
      ? [...c.model.quiz.questions[0].cards].reverse().map((cardId) => [cardId, c.model.rank.lane])
      : Object.entries(k.slot).map(([laneId, cardId]) => [cardId, laneId])
    let drawn = null
    for (const [cardId, laneId] of moves) {
      const stage = keyboardStage(c.model, { placements: attempt.placements, qid })
      assert.ok(stage.chips.some((chip) => chip.id === cardId) && stage.lanes.some((lane) => lane.id === laneId), `${c.id}: ${cardId} -> ${laneId} on the row`)
      drawn = drawnAfterKeyboard(c.model, { placements: attempt.placements, qid, cardId, laneId })
      attempt = { ...attempt, placements: placementsAfterMove(c.model, attempt.placements, drawn, qid) }
    }
    const sent = responseOfBoard(drawn, attempt.placements)
    assert.equal(responseComplete(c.model, sent), true, `${c.id}: whole by keyboard`)
    if (sent.t === 'order') assert.deepEqual(sent.order, moves.map(([id]) => id), `${c.id}: the order the keys made`)
    const marked = gradeComponent(c, readComponentAnswer(c, sent, grade), grade)
    if (k) assert.equal(marked.score, marked.max, `${c.id}: full marks by keyboard`)
  }
})

test('a learner coming back finds the keyboard row reading their saved answer', () => {
  const c = axisBoards.find((x) => axisChips(x.model).length > 1 && keyOf(x))
  const k = keyOf(c)
  const response = { t: 'values', at: { ...k.at } }
  const attempt = courseAttempt(c.id, c.model, { response, score: 1, max: 1 })
  const stage = axisKeyStage(drawnOf(c.model, attempt))
  assert.ok(stage.chips.every((chip) => chip.placed && chip.at === k.at[chip.id]), 'every marker where they left it')
  assert.equal(drawnOf(c.model, { response }).cards.find((card) => card.id === stage.chips[0].id).at, k.at[stage.chips[0].id])
})

test('wiring: the strip answers a round 2 board by keys; Try again takes the truth off until the new answer is graded', () => {
  const bar = ui('CheckBar.jsx')
  assert.match(bar, /round2KeyMode\(check\.board\) \? <Round2Keys check=\{check\} \/> : <CheckKeys check=\{check\} \/>/)
  const keys = ui('Round2Keys.jsx')
  assert.match(keys, /check\.check\.onMove\(next, \{ cardId: chip\.id \}\)/, 'the same path a drag takes')
  assert.match(keys, /role="slider"/)
  assert.match(keys, /aria-valuetext/)
  assert.match(keys, /role="status" aria-live="polite"/)
  const hook = ui('useComponentTaking.js')
  assert.match(hook, /if \(round2 && releaseRef\.current\?\.truth\) \{\s*setRelease\(null\)\s*handlers\.current\.onRelease\?\.\(null, \[\]\)/)
  const player = ui('CourseSlatePlayer.jsx')
  assert.match(player, /else if \(b && !release && isRound2\(b\.model\)\)[\s\S]{0,400}setRelease\?\.\(null\)/)
  assert.match(ui('builder/CoursePreviewPlayer.jsx'), /setRelease\?\.\(release\?\.truth \? \{ truth: release\.truth \} : null\)/)
})

test('the presenter leaves the arrow keys to a keyboard row (a toolbar, a slider): they move the answer, never the stop', async () => {
  const { keyAction } = await import('../web/app/imports/ui/components/presentations/learnMode.mjs')
  const inside = (selectorHit) => ({ tagName: 'BUTTON', getAttribute: () => null, closest: (sel) => (sel.split(',').some((s) => s === selectorHit) ? {} : null) })
  for (const key of ['ArrowRight', 'ArrowLeft', 'PageUp', 'PageDown']) {
    assert.equal(keyAction({ key, target: inside('[role="toolbar"]') }), null, `${key} in a keyboard row`)
    assert.equal(keyAction({ key, target: inside('[role="slider"]') }), null, `${key} on a marker's slider`)
  }
  // elsewhere the arrows still turn the stops
  assert.equal(keyAction({ key: 'ArrowRight', target: inside('[nothing]') }), 'next')
  assert.equal(keyAction({ key: 'ArrowLeft', target: inside('[nothing]') }), 'back')
})

test('an ungraded board (a spectrum, a ranking) has no strip, so its keyboard row stands alone', () => {
  const player = ui('CourseSlatePlayer.jsx')
  assert.match(player, /\{!strip && spec\?\.model && taking\.taking && <BoardKeys check=\{taking\} top=\{barHeight \+ 12\} palette=\{palette\} keys=\{keysShown\} \/>\}/)
  assert.match(ui('builder/CoursePreviewPlayer.jsx'), /\{!strip && spec\?\.model && taking\.taking && <BoardKeys /)
  const keys = ui('BoardKeys.jsx')
  assert.match(keys, /round2KeyMode\(check\.board\) \? <Round2Keys check=\{check\} \/> : <CheckKeys check=\{check\} \/>/)
  // the spectrum and the ranking are ungraded on both live courses: without it they had no way in by keyboard
  for (const c of COMPONENTS.filter((x) => ['order'].includes(answerShape(x.model)) || (x.model.axis?.mode === 'spectrum'))) assert.equal(c.model.behaviour.rules.some((r) => r.kind === 'answer'), false, c.id)
})

test('Enter on a reflection card opens it for writing (its words selected), so a keyboard learner replaces the prompt', async () => {
  const { writeCardOf } = await import('../web/app/imports/ui/components/presentations/livePresenter.mjs')
  const card = { id: 'b1:card-words', editor: { startInline: () => true, isInlineEditing: () => false } }
  const plain = { id: 'b1:card-other', editor: { startInline: () => true, isInlineEditing: () => false } }
  const slate = { nodes: { one: (id) => (id === card.id ? card : id === plain.id ? plain : null) }, editsWhileViewOnly: (n) => n === card }
  const on = (id, extra = {}) => ({ key: 'Enter', target: { closest: () => ({ getAttribute: () => id }) }, ...extra })
  assert.equal(writeCardOf(on(card.id), slate), card)
  assert.equal(writeCardOf(on(plain.id), slate), null, 'an ordinary note of the course slate stays shut')
  assert.equal(writeCardOf(on(card.id, { shiftKey: true }), slate), null)
  assert.equal(writeCardOf({ ...on(card.id), key: 'a' }, slate), null)
  const open = { ...card, editor: { ...card.editor, isInlineEditing: () => true } }
  assert.equal(writeCardOf(on(card.id), { ...slate, nodes: { one: () => open }, editsWhileViewOnly: () => true }), null, 'already open: Enter is the editor\'s')
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/presentations/livePresenter.mjs', import.meta.url), 'utf8'), /const writes = writeCardOf\(event, slate\)\s*if \(writes\) \{\s*event\.preventDefault\(\)\s*event\.stopImmediatePropagation\?\.\(\)\s*writes\.editor\.startInline\(\)/)
})
