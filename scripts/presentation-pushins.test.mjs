// Node push-ins (owner, 2026-12-05: "these are not zooming into indiv nodes nearly enough ... so details are given
// often"). On three real decks the planner made on TEST (a mind map, a roadmap, a flowchart: scripts/fixtures/
// presentation-pushins, the agent's own art direction), the deck as Present plays it (worn: composeDeck bake, and the
// engine's camera sums, presentationCamera.settledView) comes close to single notes often, in rhythm, legibly, and
// shows each one's detail; a direction without push-ins (a course's tour, a library deck) composes as before.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { composeDeck, deckRecord, frameBox, normalizeDirection, slateGraph } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { MAX_DECK_STEPS, MAX_PUSH_INS, cleanDetail, detailLineFor, pushInDeckRecord, withPushIns } from '../web/app/imports/ui/components/presentations/presentationPushIns.mjs'
import { settledView, stepForScreen } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/presentation-pushins/${name}.json`, import.meta.url), 'utf8'))
const FIXTURES = ['mindmap', 'roadmap', 'flowchart']
const PLACEHOLDER = /\b[A-Z][A-Z0-9'’]{1,}(?:\s+[A-Z][A-Z0-9'’]{1,})+\b/

// The deck Present plays for a fixture: the agent's direction, with push-ins, worn (baked) in its style.
function played(name, { pushIns = true } = {}) {
  const { layout, direction, style } = fixture(name)
  let dir = normalizeDirection(direction, layout, {})
  if (pushIns) dir = withPushIns(dir, layout)
  return { layout, dir, deck: composeDeck(layout, dir, { style: style || dir.style, bake: true }) }
}

const boxOf = (deck, id) => {
  const skin = deck.skin[id]
  if (skin) return { x: skin.x, y: skin.y, width: skin.width, height: skin.height }
  const note = deck.stageNotes.find((n) => n.id === id)
  return note ? { x: note.x, y: note.y, width: note.w, height: note.h } : null
}
const fontOf = (deck, id) => Number(deck.skin[id]?.fontSize ?? deck.stageNotes.find((n) => n.id === id)?.fontSize)
const detailOf = (deck, step) => step.lit.filter((id) => typeof id === 'string' && deck.stageNotes.some((n) => n.id === id && n.kind === 'detail'))
const stops = (deck) => deck.steps.filter((step) => !['title', 'cover', 'finale'].includes(step.layout) && !step.deep)

// The step at rest on a screen of w x h: CSS px per canvas unit, and the part of the slate on screen.
function onScreen(deck, step, w, h) {
  const box = frameBox(deck, step)
  const phone = step.phone?.frame?.length ? { box: frameBox(deck, { camera: { frame: step.phone.frame } }), fill: step.phone.fill } : null
  const view = settledView(stepForScreen({ ...step, box, ...(phone ? { phone } : {}) }, { w, h }), { aspect: w / h, height: h })
  return { scale: h / view.height, view }
}

test('each deck comes close to single notes, roughly every second or third stop', () => {
  for (const name of FIXTURES) {
    const before = played(name, { pushIns: false }).deck
    const { deck } = played(name)
    const singles = (d) => stops(d).filter((step) => step.nodeIds.filter((id) => d.skin[id]).length === 1).length
    const focus = stops(deck).filter((step) => step.layout === 'focus')
    assert.ok(focus.length >= 2, `${name}: ${focus.length} push-ins`)
    assert.ok(singles(deck) > singles(before), `${name}: more single-note stops than before`)
    assert.ok(singles(deck) / stops(deck).length >= 0.28, `${name}: ${singles(deck)} of ${stops(deck).length} stops on one note`)
    // the rhythm: never more than three stops in a row without a push-in, once the push-ins begin; never three push-ins running
    const layouts = stops(deck).map((step) => step.layout)
    const first = layouts.indexOf('focus')
    const last = layouts.lastIndexOf('focus')
    let gap = 0
    let run = 0
    for (const layout of layouts.slice(first, last + 1)) {
      gap = layout === 'focus' ? 0 : gap + 1
      run = layout === 'focus' ? run + 1 : 0
      assert.ok(gap <= 3, `${name}: ${layouts.join(' ')}`)
      assert.ok(run <= 2, `${name}: ${layouts.join(' ')}`)
    }
    // a push-in follows a group of the notes it comes close to (or another push-in into that group)
    deck.steps.forEach((step, i) => {
      if (step.layout !== 'focus') return
      const group = deck.steps.slice(0, i).reverse().find((s) => s.layout !== 'focus' && !s.deep)
      assert.ok(group.nodeIds.includes(step.nodeIds[0]), `${name}: step ${i} pushes into a note of the group before it`)
    })
  }
})

test('a push-in reads: its note and detail at 22 px or more at 1440, 16 or more on a phone, filling a sensible share of the screen', () => {
  for (const name of FIXTURES) {
    const { deck } = played(name)
    for (const step of deck.steps.filter((s) => s.layout === 'focus')) {
      const ids = [step.nodeIds[0], ...detailOf(deck, step)]
      const wide = onScreen(deck, step, 1440, 900)
      const phone = onScreen(deck, step, 390, 844)
      for (const id of ids) {
        assert.ok(fontOf(deck, id) * wide.scale >= 22, `${name} ${id}: ${(fontOf(deck, id) * wide.scale).toFixed(1)} px at 1440`)
        assert.ok(fontOf(deck, id) * phone.scale >= 16, `${name} ${id}: ${(fontOf(deck, id) * phone.scale).toFixed(1)} px at 390`)
      }
      const shown = ids.map((id) => boxOf(deck, id))
      const x0 = Math.min(...shown.map((b) => b.x)); const x1 = Math.max(...shown.map((b) => b.x + b.width))
      const y0 = Math.min(...shown.map((b) => b.y)); const y1 = Math.max(...shown.map((b) => b.y + b.height))
      const share = Math.max((x1 - x0) / wide.view.width, (y1 - y0) / wide.view.height)
      assert.ok(share >= 0.4 && share <= 0.75, `${name}: the note and its detail fill ${share.toFixed(2)} of the screen`)
    }
  }
})

// A line that only says where a note sits ("Part of Went well, after Shipped search", "After Event queue, alongside
// Email worker") is no detail: the group step before the push-in showed exactly that (review 2026-12-05).
const WHERE_IT_SITS = /^(Part of|After)\b|\balongside\b/

test('every push-in shows its detail when the slate (or the agent) has one: a real note, beside it, on that step only, in words of its own; else its note alone, no line made up', () => {
  let withDetail = 0
  for (const name of FIXTURES) {
    const { layout, dir, deck } = played(name)
    const graph = slateGraph(layout)
    for (const step of dir.steps.filter((s) => s.layout === 'focus')) {
      for (const option of [step, ...(step.alternates || [])]) if (option.detailLine) assert.ok(!WHERE_IT_SITS.test(option.detailLine), `${name}: ${option.detailLine}`)
    }
    deck.steps.forEach((step, i) => {
      if (step.layout !== 'focus') return
      const [detailId] = detailOf(deck, step)
      if (!detailId) {
        assert.deepEqual(step.camera.frame, [step.nodeIds[0]], `${name} step ${i}: a push-in with no detail frames its note alone`)
        assert.ok(!deck.stageNotes.some((n) => n.kind === 'detail' && n.steps.includes(i)), `${name} step ${i}: no detail note made up`)
        return
      }
      withDetail += 1
      const note = deck.stageNotes.find((n) => n.id === detailId)
      assert.deepEqual(note.steps, [i], 'shown on its own step only (no tiny words in the overview)')
      assert.ok(note.text.trim().split(/\s+/).length >= 2)
      assert.ok(!PLACEHOLDER.test(note.text), note.text)
      assert.notEqual(note.text.toLowerCase(), graph.notes.get(step.nodeIds[0]).text.toLowerCase())
      assert.deepEqual(step.camera.frame, [step.nodeIds[0], detailId], 'the camera frames the note and its detail')
      // beside it: within two of the slate's typical note sizes
      const a = boxOf(deck, step.nodeIds[0])
      const gap = Math.max(0, Math.max(a.x, note.x) - Math.min(a.x + a.width, note.x + note.w), Math.max(a.y, note.y) - Math.min(a.y + a.height, note.y + note.h))
      assert.ok(gap <= graph.unit * 3.5, `${name}: detail ${gap.toFixed(0)} units off its note`)
    })
  }
  assert.ok(withDetail >= 2, `${withDetail} push-ins show a detail across the fixtures`)
})

test('the slate\'s own detail for a note is its further lines or what grows from it, never where it sits', () => {
  for (const name of FIXTURES) {
    const graph = slateGraph(fixture(name).layout)
    for (const note of graph.list) {
      const line = detailLineFor(note.id, graph)
      assert.ok(!WHERE_IT_SITS.test(line), `${name} ${note.text}: ${line}`)
      if (!note.children.length && !note.words.includes('\n')) assert.equal(line, '', `${name} ${note.text}: a leaf with no more words has no detail`)
    }
  }
})

test('overviews are never back to back, and the wide shot is not repeated right before the finale', () => {
  for (const name of FIXTURES) {
    const { dir } = played(name)
    dir.steps.forEach((step, i) => {
      if (i > 0 && step.layout === 'overview') assert.notEqual(dir.steps[i - 1].layout, 'overview', name)
    })
    assert.notEqual(dir.steps.at(-1).layout, 'overview', name)
  }
  const { layout } = fixture('roadmap')
  const all = slateGraph(layout).list.map((note) => note.id)
  const doubled = { steps: [{ layout: 'overview', nodeIds: all }, { layout: 'overview', nodeIds: all }, { layout: 'group', nodeIds: all.slice(1, 4) }, { layout: 'overview', nodeIds: all }] }
  assert.deepEqual(withPushIns(normalizeDirection(doubled, layout, {}), layout).steps.filter((s) => s.layout === 'overview').length, 1)
})

test("a dive's fine print shows only on the deep step that flies into it, never as tiny words at the overview", () => {
  const { deck } = played('roadmap')
  const fine = deck.stageNotes.filter((note) => note.kind === 'fine-print')
  assert.ok(fine.length)
  for (const note of fine) {
    assert.equal(note.steps.length, 1)
    assert.ok(deck.steps[note.steps[0]].deep)
  }
})

test('the agent\'s own push-ins keep its detail; a placeholder or a repeat of the note is replaced by the slate\'s own', () => {
  const { layout } = fixture('roadmap')
  const graph = slateGraph(layout)
  const leaf = graph.list.find((note) => note.parent && !note.children.length)
  const group = graph.notes.get(leaf.parent)
  const ids = [group.id, ...group.children]
  const dir = withPushIns(normalizeDirection({ steps: [
    { layout: 'group', nodeIds: ids },
    { layout: 'focus', nodeIds: [leaf.id], detailLine: 'Pilot with 40 frequent flyers in March' },
    { layout: 'group', nodeIds: ids },
    { layout: 'focus', nodeIds: [group.id], detailLine: 'YOUR DETAIL HERE' },
    { layout: 'focus', nodeIds: [group.children[0]], detailLine: graph.notes.get(group.children[0]).text },
  ] }, layout, {}), layout)
  const focus = dir.steps.filter((s) => s.layout === 'focus')
  assert.equal(focus[0].detailLine, 'Pilot with 40 frequent flyers in March')
  assert.equal(focus[1].detailLine, detailLineFor(group.id, graph))
  // a leaf the slate says nothing more about: the push-in stays, with no line at all (never a made-up one)
  assert.equal(detailLineFor(group.children[0], graph), '')
  assert.equal(focus[2].nodeIds[0], group.children[0])
  assert.equal(focus[2].detailLine, undefined)
  for (const step of focus.slice(0, 2)) assert.ok(step.detailLine && !PLACEHOLDER.test(step.detailLine))
  assert.equal(cleanDetail('YOUR DETAIL HERE'), '')
})

test('a long deck stays a sensible length: at most 20 steps between title and finale, 10 of them push-ins', () => {
  const { layout } = fixture('mindmap')
  const ids = slateGraph(layout).list.map((note) => note.id)
  const steps = [{ layout: 'overview', nodeIds: ids }]
  for (let i = 0; i < 18; i += 1) steps.push({ layout: 'group', nodeIds: [ids[(i * 2) % ids.length], ids[(i * 2 + 1) % ids.length], ids[(i * 2 + 2) % ids.length]] })
  const dir = normalizeDirection(withPushIns(normalizeDirection({ steps }, layout, {}), layout), layout, {})
  assert.ok(dir.steps.length <= MAX_DECK_STEPS)
  assert.ok(dir.steps.filter((s) => s.layout === 'focus').length <= MAX_PUSH_INS)
  assert.ok(dir.steps.filter((s) => s.layout === 'focus').length >= 6)
})

test('Present and presentations.create plan push-ins without the agent too; a course or library deck composes as before', () => {
  for (const name of FIXTURES) {
    const { layout, direction } = fixture(name)
    // Slatebox's own direction (the agent could not plan)
    const local = pushInDeckRecord({ layout, name: '' })
    assert.ok(local.direction.pushIns)
    assert.ok(local.viewpoints.some((step) => step.layout === 'focus'), `${name}: the local deck pushes in`)
    // a direction without push-ins: no focus step, fine print on every step as it always was
    const plain = deckRecord({ layout, direction })
    assert.ok(!plain.direction.pushIns)
    assert.ok(!plain.viewpoints.some((step) => step.layout === 'focus'))
  }
})

// conductor 11 walk on TEST (2026-12-06): an agent's push-ins on a real mind map all carried "where it sits" lines, which
// cleanDetail let through. Those five lines, word for word, and the other positional filler a model writes.
const TEST_FILLER = [
  'Centre position connects the goals, risks, channels and metrics branches.',
  'Sits beside the install target in the goals branch.',
  'Grouped with delays and paid-ad spend pressure.',
  'Sits between store featuring and the waitlist route.',
  'Value is read beside conversion and steady-use measures.',
]
const OTHER_FILLER = [
  'Top left of the board, by the goals.',
  'In the bottom-right corner of the slate',
  'Leads on to the next node in the flow',
  'Part of Went well, after Shipped search two days early',
  'After Event queue, alongside Analytics worker',
  'Placed under the launch branch',
  'This note is located next to Pricing',
]
const REAL_DETAIL = [
  'Pilot with 40 frequent flyers in March',
  'After launch, revenue grows 20 percent a quarter',
  'Read the contract before anyone signs it',
  'Next: Ship beta · Collect feedback',
  'Under it: Goals · Risks · Channels',
  'Paid ads cost $4 per install, twice the organic rate',
  'Grows when teams invite their own people',
  // content that also uses a placing verb or a corner (conductor 14 review): never filler
  'Appears between 2 and 5 days after exposure',
  'Top left quadrant: high impact, low effort',
  'Found in most teams alongside burnout',
  'Placed customers first in every decision',
  'After launch, alongside the marketing push, sales doubled',
  'The hub node routes every request',
]

test('a detail line that only says where its note sits (beside, between, grouped with, centre, top left, the next node) is no detail', () => {
  for (const line of [...TEST_FILLER, ...OTHER_FILLER]) assert.equal(cleanDetail(line, 'Some note'), '', line)
  for (const line of REAL_DETAIL) assert.equal(cleanDetail(line, 'Some note'), line, line)
})

test('the agent\'s positional push-in lines are dropped, at planning and when a saved deck plays again: the note is framed alone', () => {
  const { layout } = fixture('mindmap')
  const graph = slateGraph(layout)
  const leaves = graph.list.filter((note) => note.parent && !note.children.length && !note.words.includes('\n'))
  assert.ok(leaves.length >= TEST_FILLER.length)
  const group = graph.notes.get(leaves[0].parent)
  const raw = { steps: [{ layout: 'group', nodeIds: [group.id, ...group.children] }, ...TEST_FILLER.map((line, i) => ({
    layout: 'focus', nodeIds: [leaves[i].id], detailLine: line, alternates: [{ id: leaves[(i + 1) % leaves.length].id, detailLine: TEST_FILLER[(i + 1) % TEST_FILLER.length] }],
  }))] }
  // a saved deck (planned before this guard) as it is played again: normalizeDirection drops the filler, alternates too
  const replay = normalizeDirection(raw, layout, {})
  const replayFocus = replay.steps.filter((s) => s.layout === 'focus')
  assert.equal(replayFocus.length, TEST_FILLER.length)
  for (const step of replayFocus) {
    assert.equal(step.detailLine, undefined, step.nodeIds[0])
    for (const option of step.alternates || []) assert.equal(option.detailLine, undefined)
  }
  // planned now (Present, presentations.create): every push-in stays, each a leaf with no line beside it
  const dir = withPushIns(normalizeDirection(raw, layout, {}), layout)
  const focus = dir.steps.filter((s) => s.layout === 'focus' && TEST_FILLER.some((_, i) => s.nodeIds[0] === leaves[i].id))
  assert.ok(focus.length >= TEST_FILLER.length)
  for (const step of focus) assert.ok(!step.detailLine || !TEST_FILLER.includes(step.detailLine), step.detailLine)
  const deck = composeDeck(layout, dir, { style: dir.style, bake: true })
  const said = deck.stageNotes.filter((n) => n.kind === 'detail').map((n) => n.text)
  for (const line of [...TEST_FILLER, ...OTHER_FILLER]) assert.ok(!said.some((text) => text.includes(line.replace(/\.$/, ''))), line)
})

test('a saved planVersion-5 deck replays clean: Present composes its saved direction as it was kept (no normalizeDirection), and a line that only says where a note sits is still never shown', () => {
  const { layout } = fixture('mindmap')
  const graph = slateGraph(layout)
  const leaves = graph.list.filter((note) => note.parent && !note.children.length && !note.words.includes('\n'))
  const group = graph.notes.get(leaves[0].parent)
  // as a deck planned before the positional guard was saved (pushIns, planVersion 5): its raw steps, filler lines in it
  const saved = { pushIns: true, planVersion: 5, title: 'Saved before the guard', steps: [{ layout: 'group', nodeIds: [group.id, ...group.children] }, ...TEST_FILLER.map((line, i) => ({
    layout: 'focus', nodeIds: [leaves[i].id], detailLine: line, alternates: [{ id: leaves[(i + 1) % leaves.length].id, detailLine: TEST_FILLER[(i + 1) % TEST_FILLER.length] }],
  }))] }
  for (const bake of [false, true]) {
    const deck = composeDeck(layout, saved, { bake })
    const said = deck.stageNotes.filter((n) => n.kind === 'detail').map((n) => n.text)
    for (const line of TEST_FILLER) assert.ok(!said.some((text) => text.includes(line.replace(/\.$/, ''))), `${bake ? 'baked' : 'live'}: ${line}`)
    // and every push-in still plays: the camera comes close to its note alone
    assert.ok(deck.steps.length >= TEST_FILLER.length)
  }
})

test('a push-in whose lines a board hides stays blank and keeps their marks, whatever was written in their place', () => {
  const { layout, direction } = fixture('mindmap'), of = (raw) => normalizeDirection(raw, layout, {}), id = of(direction).steps.flatMap((step) => step.nodeIds ?? [])[0]
  const step = { layout: 'focus', nodeIds: [id], kicker: '', detailLine: '', hiddenWords: { kicker: 'one', detailLine: 'two' } }
  const found = (raw) => of({ ...direction, steps: [...direction.steps.slice(0, 2), raw, ...direction.steps.slice(2)] }).steps.filter(({ hiddenWords }) => hiddenWords)
  assert.deepEqual(found(step).map((one) => [one.nodeIds, one.kicker, one.detailLine, one.hiddenWords]), [[[id], '', '', { kicker: 'one', detailLine: 'two' }]])
  assert.equal(found({ ...step, hiddenWords: undefined }).length, 0)
})
