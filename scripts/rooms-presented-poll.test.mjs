// Join by phone, a poll as a presentation shows it: an Ask the room card, its results area and the bars revealed
// into it are ONE drawing (rooms/layout.mjs roomDrawingKey). The presenter never cuts it into rows (one step per bar,
// the rest dimmed to grey), never zooms one of its notes as a hero, and after the reveal the results area is a plain
// panel, not the dashed "results show here" placeholder. A deck made after the ask gets the bars on the step that
// shows the question. Run: node --test scripts/rooms-presented-poll.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { HOST, SHARE, applyPlanToJSON, normalizePlan, roomWithSeats, roomsWorld } from './rooms-test-world.mjs'
import { askCardPlan, askNoteIds, joinCardPlan, pollPart, resultsPlan, revealedAreaChanges, roomDrawingKey, shortKey } from '../web/app/imports/api/common/rooms/layout.mjs'
import { ACTIVITY_KINDS } from '../web/app/imports/api/common/rooms/activity.mjs'
import { groupNotes } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { contrastRatio } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { localDirection, composeDeck, pollLook } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { STYLE_IDS, resolveStyle } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { stepHolding } from '../web/app/server/rooms/steps.mjs'

const ASK = 'askQ1planAAAA'
const box = (op) => ({ x: op.x, y: op.y, width: op.width, height: op.height })
const layoutNote = (nodeId, b, description = '', childrenNodes = []) => ({ nodeId, description, metrics: { rotation: 0, bbox: b }, childrenNodes })

/** The shot's slate: a small mind map, and beside it a revealed poll (card, results area, bars) and a join card. */
function pollSlate() {
  const card = askCardPlan({ askId: ASK, kind: 'poll', publicPart: { question: 'What should we ship first in Q1?', options: ['Mobile app beta', 'Faster search', 'Referral program'] }, at: { x: 900, y: 0 } })
  const areaOp = card.operations[2]
  const def = ACTIVITY_KINDS.get('poll')
  const part = def.validatePublic({ question: 'What should we ship first in Q1?', options: ['Mobile app beta', 'Faster search', 'Referral program'] }).value
  const answers = [0, 0, 0, 0, 1, 1, 2].map((c) => ({ choices: [c] }))
  const results = resultsPlan({ activity: { id: ASK, kind: 'poll', publicPart: part }, results: def.resultRows(def.recount(answers, part), part), area: box(areaOp) })
  const join = joinCardPlan({ roomId: 'roomQ1AAAAAA', code: 'RWG-R2X', shortLink: 'https://app.slatebox.com/j/RWGR2X', qr: { url: 'https://x/qr.png', width: 320, height: 320 }, at: { x: 1700, y: 0 } })
  const drawing = [...card.operations, ...results.operations, ...join.operations].map((op) => layoutNote(op.ids[0], { x: op.x, y: op.y, width: op.width ?? 320, height: op.height ?? 320 }, op.text || ''))
  const kid = (id, x, y) => layoutNote(id, { x, y, width: 160, height: 60 }, id)
  const map = layoutNote('root', { x: 300, y: 200, width: 160, height: 80 }, 'Q1 planning', [
    layoutNote('ship', { x: 520, y: 80, width: 140, height: 60 }, 'Ship', [kid('Mobile app beta', 700, 40), kid('Faster search', 700, 120)]),
    layoutNote('grow', { x: 520, y: 300, width: 140, height: 60 }, 'Grow', [kid('Launch week', 700, 260), kid('Referral program', 700, 340)]),
    layoutNote('team', { x: 60, y: 200, width: 140, height: 60 }, 'Team', [kid('Hire two engineers', -140, 160), kid('Offsite in March', -140, 240)]),
  ])
  const pollIds = [...card.noteIds, ...results.noteIds]
  return { layout: { presentationWidth: 2600, presentationHeight: 700, nodes: [map, ...drawing] }, pollIds, joinIds: join.noteIds, plans: [card, results, join] }
}

test('roomDrawingKey: an ask card, its results area and its bars share one key; a join card and a questions list have their own; other notes none', () => {
  const ids = askNoteIds(ASK)
  const key = roomDrawingKey(ids.card)
  assert.equal(key, `ask:${shortKey(ASK)}`)
  assert.equal(roomDrawingKey(ids.results), key)
  assert.equal(roomDrawingKey(`rr${shortKey(ASK)}-b0`), key, 'the reveal of an ask is the same drawing')
  assert.equal(roomDrawingKey(`rj${shortKey('room')}-qr`), `join:${shortKey('room')}`)
  assert.equal(roomDrawingKey(`rq${shortKey('room')}-q0`), `questions:${shortKey('room')}`)
  for (const other of ['root', 'ranking-1', 'rabbit', 'Mobile app beta', '', null, undefined]) assert.equal(roomDrawingKey(other), null, String(other))
})

test('the revealed results area is a plain panel: no dashed edge, no placeholder words, a fill', () => {
  const changes = revealedAreaChanges()
  assert.equal(changes.text, '')
  assert.equal(changes.borderStyle, 'solid')
  assert.ok(changes.borderWidth <= 1)
  assert.notEqual(changes.backgroundColor, 'transparent')
  // The placeholder it replaces is the dashed one.
  const placeholder = askCardPlan({ askId: ASK, kind: 'pulse', publicPart: {}, at: { x: 0, y: 0 } }).operations[2].style
  assert.equal(placeholder.borderStyle, 'dashed')
})

test('grouping keeps a revealed poll whole: its card, area and every bar in one group, never cut into rows', () => {
  const { layout, pollIds, joinIds } = pollSlate()
  assert.ok(pollIds.length > 6, 'more notes than one segment usually takes')
  for (const max of [6, 3, 2]) {
    const groups = groupNotes(layout, { max })
    const holding = groups.filter((g) => g.some((id) => pollIds.includes(id)))
    assert.equal(holding.length, 1, `max ${max}: the poll is in one group`)
    for (const id of pollIds) assert.ok(holding[0].includes(id), `max ${max}: ${id} is with the poll`)
    const joins = groups.filter((g) => g.some((id) => joinIds.includes(id)))
    assert.equal(joins.length, 1, `max ${max}: the join card is whole too`)
    assert.equal(new Set(groups.flat()).size, groups.flat().length, 'no note in two groups')
  }
  // Read as a page: the question card comes first.
  const holding = groupNotes(layout).find((g) => g.includes(askNoteIds(ASK).card))
  assert.equal(holding.filter((id) => pollIds.includes(id))[0], askNoteIds(ASK).card)
})

test('a composed deck shows the poll in one plain group step: question and every bar lit together', () => {
  const { layout, pollIds } = pollSlate()
  for (const style of [null, ...STYLE_IDS]) {
    const direction = localDirection(layout, { name: 'Q1 planning', style })
    // Steps of their own (not a wide shot of the whole slate, which shows everything lit).
    const whole = direction.steps[0].nodeIds.length
    const middle = direction.steps.filter((s) => s.layout !== 'overview' && s.nodeIds.length < whole)
    const holding = middle.filter((s) => s.nodeIds.some((id) => pollIds.includes(id)))
    assert.equal(holding.length, 1, `${style}: one step of its own shows the poll`)
    assert.equal(holding[0].layout, 'group', `${style}: never a hero, big number or sweep`)
    for (const id of pollIds) assert.ok(holding[0].nodeIds.includes(id), `${style}: ${id} is on the poll step`)
    const deck = composeDeck(layout, direction)
    const played = deck.steps.filter((p) => !['overview', 'title', 'finale', 'cover'].includes(p.layout) && (p.nodeIds || []).some((id) => pollIds.includes(id)))
    assert.ok(played.length >= 1, `${style}: the deck plays it`)
    for (const p of played) {
      for (const id of pollIds) {
        assert.ok(p.nodeIds.includes(id), `${style}: a step with the poll shows all of it (${id})`)
        assert.ok(p.lit === 'all' || (p.lit || p.nodeIds).includes(id), `${style}: ${id} is lit, not dimmed`)
      }
    }
  }
})

test('stepHolding: the segment that shows the question, not an overview of everything; the asked step on a tie or without a deck', () => {
  const deck = { viewpoints: [{ nodeIds: ['a', 'b', 'q', 'r'] }, { nodeIds: ['a'] }, { nodeIds: ['q', 'r'] }, { nodeIds: ['a', 'b', 'q', 'r'] }] }
  assert.equal(stepHolding(deck, ['q', 'r'], 0), 2)
  assert.equal(stepHolding(deck, ['q'], 1), 2)
  assert.equal(stepHolding({ viewpoints: [{ nodeIds: ['q'] }, { nodeIds: ['q'] }] }, ['q'], 1), 1)
  assert.equal(stepHolding(deck, ['zz'], 1), 1)
  assert.equal(stepHolding(null, ['q'], 3), 3)
})

test('reveal: the results area turns into a panel and a deck made after the ask gets the bars on the step showing the question', async () => {
  const w = roomsWorld()
  const ask = await w.run('rooms.ask', { shareId: SHARE, stepIndex: 0, kind: 'poll', publicPart: { question: 'Which first?', options: ['Red', 'Blue'] } })
  const ids = askNoteIds(ask.askId)
  // The presenter makes a new deck afterwards: an overview of everything, then segments; the question is the last.
  const all = w.nodeIds()
  w.deck.viewpoints = [{ nodeIds: all, narrative: '' }, { nodeIds: ['title', 'agenda'], narrative: '' }, { nodeIds: ['plan'], narrative: '' }, { nodeIds: [ids.card, ids.results], narrative: '' }]
  const room = await roomWithSeats(w, 2)
  const act = await w.run('rooms.openActivity', { roomId: room.roomId, askId: ask.askId })
  await w.rooms.respond(room.roomId, room.tokens[0], { activityId: act.activity.id, response: { choices: [0] } })
  await w.rooms.respond(room.roomId, room.tokens[1], { activityId: act.activity.id, response: { choices: [1] } })
  const out = await w.run('rooms.reveal', { roomId: room.roomId })
  assert.equal(out.drawn, true)
  const area = w.current().nodes.find((n) => n.options.id === ids.results).options
  assert.equal(area.text, '')
  assert.equal(area.borderStyle, 'solid', 'no dashed placeholder edge after the reveal')
  assert.notEqual(area.backgroundColor, 'transparent')
  assert.ok(out.noteIds.every((id) => w.deck.viewpoints[3].nodeIds.includes(id)), 'the bars join the step showing the question')
  assert.ok(!out.noteIds.some((id) => w.deck.viewpoints[1].nodeIds.includes(id)), 'not the asked step index of an older deck')
  assert.equal(w.saves.at(-1).actor.userId, HOST)
})

const luminance = (hex) => {
  const n = parseInt(String(hex).replace('#', '').slice(0, 6), 16)
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)
}

test('pollPart names each note of a poll; a join card and other notes are none', () => {
  const k = shortKey(ASK)
  assert.deepEqual([`ra${k}-p`, `ra${k}-q`, `ra${k}-r`, `rr${k}-h`, `rr${k}-l2`, `rr${k}-b0`, `rr${k}-c1`].map(pollPart), ['panel', 'card', 'area', 'heading', 'label', 'bar', 'count'])
  for (const other of [`rj${k}-qr`, `rq${k}-q0`, 'root', null]) assert.equal(pollPart(other), null)
})

test('a question asked twice: in every style the first round is a quiet fill in an outline and the round now the accent', () => {
  const k = shortKey(ASK)
  for (const id of STYLE_IDS) {
    const style = resolveStyle(id)
    const [now, before] = [`rr${k}-b0`, `rr${k}-b10`].map((one) => pollLook(one, style))
    // sketch's first color is a pale pink on cream: its strong accent instead, or the round before would stand out more
    assert.equal(now.backgroundColor, id === 'sketch' ? style.chrome.accent : style.palette[0], id)
    assert.ok((contrastRatio(now.backgroundColor, style.bg) ?? 9) > 2, `${id}: ${now.backgroundColor} on ${style.bg}`)
    const [ground, fill, ink] = [style.bg, before.backgroundColor, before.borderColor].map(luminance)
    const share = (fill - ground) / (ink - ground)
    assert.ok(before.borderWidth > 0 && before.backgroundColor !== now.backgroundColor && share > 0.2 && share < 0.3, `${id}: ${before.backgroundColor}, ${share} of the way to the ink`)
    assert.ok(Math.abs(luminance(before.borderColor) - luminance(style.bg)) > 100, `${id}: ${before.borderColor} on ${style.bg}`)
  }
  assert.equal(pollLook(`rr${k}-b9`, resolveStyle(STYLE_IDS[0])).backgroundColor, resolveStyle(STYLE_IDS[0]).palette[0], 'the tenth option of one round is no earlier round')
})

test('a style worn by the slate keeps a poll a chart in the style: same boxes, words readable on its ground, bars in its accent, no dashed edge', () => {
  const { plans, pollIds } = pollSlate()
  const operations = plans.flatMap((plan) => plan.operations)
  const { plan } = normalizePlan({ message: 'poll', operations })
  // The slate as it is after the reveal: the results area already a panel.
  const area = askNoteIds(ASK).results
  const drawn = applyPlanToJSON({ options: { name: 'Q1 planning' }, nodes: [] }, plan, { requireMatches: false }).slate
  const before = new Map(drawn.nodes.map((n) => [n.options.id, n.options]))
  for (const id of STYLE_IDS) {
    const style = resolveStyle(id)
    const { slate } = wearStyle(drawn, { id }, { name: 'Q1 planning' })
    const after = new Map(slate.nodes.map((n) => [n.options.id, n.options]))
    for (const nid of pollIds) {
      const o = after.get(nid)
      const was = before.get(nid)
      assert.ok(o, `${id}: ${nid} is still on the slate`)
      for (const k of ['xPos', 'yPos', 'width', 'height']) assert.ok(Math.abs(Number(o[k]) - Number(was[k])) < 1, `${id}: ${nid} keeps its ${k}`)
      assert.ok(!o.rotate?.rotationAngle, `${id}: ${nid} is not turned`)
      assert.notEqual(o.shapeHint, 'custom', `${id}: ${nid} keeps its plain outline`)
      const part = pollPart(nid)
      if (part === 'bar') assert.equal(o.backgroundColor, id === 'sketch' ? style.chrome.accent : style.palette[0], `${id}: bars in the accent`)
      else if (part === 'area') assert.notEqual(o.borderStyle, 'dashed', `${id}: no dashed edge`)
      else if (o.text) {
        const contrast = Math.abs(luminance(o.fontColor ?? o.foregroundColor) - luminance(style.bg))
        assert.ok(contrast > 100, `${id}: ${nid} reads on the style's ground (${o.fontColor} on ${style.bg})`)
        assert.equal(o.backgroundColor, 'transparent', `${id}: ${nid} words straight on the ground`)
      }
    }
    assert.ok(after.get(area), `${id}: the results area stays`)
    // The join card keeps its own white card and dark words: its QR needs the light ground.
    for (const nid of plans[2].noteIds) {
      const o = after.get(nid)
      const was = before.get(nid)
      for (const k of ['backgroundColor', 'fontColor', 'xPos', 'yPos', 'width', 'height']) assert.equal(o[k], was[k], `${id}: join card ${nid} keeps its ${k}`)
    }
  }
})
