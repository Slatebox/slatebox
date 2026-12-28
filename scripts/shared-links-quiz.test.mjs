// A quiz behind a link anyone can open is presented one question at a time, in the player and in the PowerPoint file, and
// nothing there shows which answer is right. The drawing and a copy have the quiz's own board, with no answer on it wherever
// its author left the chips. (server/shared-links/versions.mjs, unanswered.mjs)
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-links-quiz.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { applyPlacements, applyWorkshopEdits, moveWorkshopCard, validateWorkshop } from 'slateboxjs/workshops/model'
import { rankBoard } from 'slateboxjs/workshops/rules'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { askedBoards, boardNotes } from '../web/app/imports/api/common/learn/asked-boards.mjs'
import { presentedSlateLayout } from '../web/app/imports/api/common/slate-layout.mjs'
import buildFallbackPresentation from '../web/app/imports/ui/components/presentations/buildFallbackPresentation.mjs'
import { workshopDeck } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { workshopScenes } from '../web/app/imports/ui/components/presentations/workshopScenes.mjs'
import { applyResponse } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { STATION_BUILDERS } from '../web/app/imports/api/common/learn/course-stations.mjs'
import links from '../web/app/server/actions/links.mjs'
import { drawnSlate } from '../web/app/server/actions/slate-view.mjs'
import { answerKeysOf } from '../web/app/server/learn/split.mjs'
import { createDrawLate } from '../web/app/server/shared-links/draw.mjs'
import { quizNotDrawn, unansweredSlate } from '../web/app/server/shared-links/unanswered.mjs'
import { QUIZ_NOT_DRAWN, playerRow, versionContent } from '../web/app/server/shared-links/versions.mjs'
import { PHOTO, makeDeck, makeLinksWorld, makeSlate, note, person } from './shared-links-world.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')

const PROMPTS = ['Which came first?', 'Who painted it?']
const { workshop: open } = buildQuizBoard({ title: 'Mill Street quiz', mode: 'graded', questions: [
  { type: 'single', prompt: PROMPTS[0], choices: ['Bread oven', 'Blue door'], answer: 'Blue door' },
  { type: 'single', prompt: PROMPTS[1], choices: ['Baker', 'Miller'], answer: 'Baker' },
] })
// the author tried the first question and left the chip where it was dropped
const [first] = open.quiz.questions
const workshop = applyPlacements(open, [{ cardId: first.cards[0], laneId: first.lanes[0], index: 0 }])
const slate = makeSlate({ nodes: [], options: { name: 'Mill Street quiz', workshopOrigin: { x: 40, y: 40 } }, creative: { revision: 1, model: { kind: 'workshop', workshop } } })
const scenes = workshopScenes(workshop), laid = presentedSlateLayout(slate)
const row = makeDeck({ viewpoints: workshopDeck(buildFallbackPresentation(laid, 'Mill Street quiz', { scenes }).viewpoints, laid, { name: 'Mill Street quiz', scenes }).viewpoints })
const asked = askedBoards(workshop)

test('the player gets each question on a board of its own, and a copy the quiz itself', async () => {
  assert.notDeepEqual(workshop.cards, open.cards, 'THE SETUP IS WRONG: the author left a chip on an answer')
  const content = await versionContent({ slate, row }), played = playerRow(content)
  const there = new Map(JSON.parse(played.slateJSON).nodes.map((node) => [node.options.id, node.options]))
  for (const one of asked) {
    assert.equal(there.get(one.nodeIds[0])?.text, one.prompt)
    assert.ok(one.nodeIds.every((id) => there.has(id)), one.label)
    const tray = there.get(`${one.scope}:lane-${workshop.quiz.tray}`)
    assert.ok(tray, 'THE SETUP IS WRONG: the tray has another name')
    for (const card of one.board.cards) assert.equal(card.laneId, workshop.quiz.tray)
  }
  const own = boardNotes(workshop).filter((id) => /^(lane|card)-/.test(id))
  assert.ok(!own.some((id) => there.has(id)), 'the board with the chips of all questions is not in the presentation')
  const copied = new Set(JSON.parse(content.slate).nodes.map((node) => node.options.id))
  assert.ok(own.some((id) => copied.has(id)) && !asked.some((one) => copied.has(one.nodeIds[0])), 'a copy has the quiz\'s own board')
})

test('the PowerPoint file has a slide for each question, with its own words and its own answers', async () => {
  const content = await versionContent({ slate, row }), pages = []
  const render = async (svg, { jpeg }) => {
    pages.push(String(svg))
    const picture = sharp({ create: { width: 160, height: 90, channels: 3, background: '#ffffff' } })
    return { png: await (jpeg ? picture.jpeg() : picture.png()).toBuffer(), width: 160, height: 90 }
  }
  const draw = createDrawLate({ lane: { run: (_key, make) => make(Date.now() + 60_000) }, render })
  const made = await draw({ _id: 'link:1', madeAt: new Date(), ...content }, 'pptx')
  assert.ok(made.bytes.length > 0)
  assert.ok(content.slides.steps.every((step) => step.camera?.box || step.camera?.fill), 'each slide knows what it frames')
  const steps = row.viewpoints.map((step) => asked.findIndex((one) => step.nodeIds?.includes(one.nodeIds[0]) && step.nodeIds.length === one.nodeIds.length))
  assert.deepEqual(steps.filter((i) => i >= 0), [0, 1], 'THE SETUP IS WRONG: a step for each question')
  const drawn = JSON.parse(content.slides.picture).nodes
  for (const { prompt } of asked) assert.ok(drawn.some((node) => String(node.text).includes(prompt)), prompt)
  assert.ok(pages.length > 0)
  // (words are drawn as letters' outlines, so the slides are compared with those of the quiz's own board)
  const { picture: _asked, ...slides } = content.slides, those = pages.splice(0)
  await draw({ _id: 'link:1', madeAt: new Date(), ...content, slides }, 'pptx')
  assert.notDeepEqual(those, pages, 'the slides are drawn from it, not from the board with every chip')
})

test('a copy of the quiz comes without that presentation: its steps would name notes the copy does not have', async () => {
  const copy = async (version) => {
    const decks = [], rows = []
    const deps = { loadUser: async (_id) => ({ _id }), generateShareId: async () => 'copied', newId: () => 'new', saveCore: { create: async ({ row: made }) => { rows.push(made); return { revision: 1 } } }, copyPresentation: async (deck) => { decks.push(deck) } }
    await links.find((action) => action.id === 'links.copy').handler({ kind: 'person', userId: 'reader' }, {}, { deps, now: Date.now, resource: { link: { slateId: slate._id, forms: ['view', 'present'] }, version } })
    const there = new Set(rows[0].nodes.map((node) => node.options.id))
    assert.ok(decks.every((deck) => deck.viewpoints.every((step) => (step.nodeIds || []).every((id) => there.has(id)))), 'every step names notes that are there')
    return decks.length
  }
  assert.equal(await copy(await versionContent({ slate, row })), 0)
  assert.equal(await copy(await versionContent({ slate: makeSlate(), row: makeDeck() })), 1, 'any other comes along')
})

test('any other presentation is kept once, as before', async () => {
  const content = await versionContent({ slate: makeSlate(), row: makeDeck() })
  assert.equal(content.deck.slate, undefined)
  assert.equal(content.slides.picture, undefined)
  assert.equal(playerRow(content).slateJSON, content.slate)
})

// ---- where the author left the chips says nothing on a link ------------------------------------------------------------

const { workshop: check, keys } = buildQuizBoard({ title: 'Mill Street', mode: 'graded', questions: [
  { type: 'single', prompt: 'Which came first?', choices: ['Bread oven', 'Blue door'], answer: 'Blue door' },
  { type: 'match', prompt: 'Who did what?', targets: ['Baked', 'Milled'], pairs: [{ item: 'Ada', target: 'Milled' }, { item: 'Ben', target: 'Baked' }] },
  { type: 'order', prompt: 'In what order?', items: ['Sow', 'Reap', 'Mill'] },
] })
/** The board with every chip where its key says. */
const answered = Object.values(keys).flatMap(({ lane, pairs, order }) => (lane ? [['q1-answer', lane]] : pairs ? Object.entries(pairs) : order.map((id, i) => [id, `c${i + 1}`])))
  .reduce((board, [cardId, laneId]) => moveWorkshopCard(board, cardId, laneId), check)
const onSlate = (workshop, extra = {}) => makeSlate({ nodes: [], options: { name: 'Mill Street', workshopOrigin: { x: 40, y: 40 } }, creative: { revision: 1, model: { kind: 'workshop', workshop } }, ...extra })
const step = { prompt: 'Well?', title: 'Well?' }
const ORDER = ['First', 'Second', 'Third']
const kinds = {
  'a course check': [check, answered],
  // (as the canvas keeps a drop: applyPlacements is the view of somebody who takes the quiz, and is never what is stored)
  'one answered by hand, from its last chip to its first': [check, [...answered.cards].reverse().reduce((board, { id, laneId }) => moveWorkshopCard(board, id, laneId), check)],
}
const built = (kind, fields, response) => { const { model, keys: its } = STATION_BUILDERS[kind]({ ...step, kind, ...fields }); return [model, applyResponse(model, response(model, Object.values(its ?? {})[0]))] }
kinds['a timeline'] = built('timeline', { range: [1900, 2000], chips: [{ id: 'a', label: 'Radio', at: 1920 }, { id: 'b', label: 'Web', at: 1990 }] }, (_model, key) => ({ t: 'values', at: key.at }))
kinds['an estimate'] = built('estimate', { range: [0, 100], answer: 40 }, (_model, key) => ({ t: 'values', at: { guess: key.value } }))
kinds['a graded ranking'] = built('rank', { items: ORDER, answer: ORDER }, (_model, key) => ({ t: 'order', order: key.order }))
kinds['a tree'] = built('tree', { root: 'Food', parents: [{ id: 'p1', label: 'Fruit' }, { id: 'p2', label: 'Bread' }], cards: [{ label: 'Apple', under: 'p1' }, { label: 'Rye', under: 'p2' }, { label: 'Pear', under: 'p1' }] }, (_model, key) => ({ t: 'parents', parent: key.parent }))
kinds['a flow'] = built('pipeline', { slots: [{ id: 's1' }, { id: 's2' }], pieces: [{ id: 'x', label: 'Sow', slot: 's1' }, { id: 'y', label: 'Reap', slot: 's2' }] }, (model, key) => ({ t: 'placements', placements: Object.entries(key.slot).map(([laneId, cardId]) => ({ cardId, laneId, index: 0 })) }))
const shown = ({ picture, slate: copy, page, noteIds }) => ({ picture: JSON.parse(picture), slate: JSON.parse(copy), page, noteIds })

for (const [what, [untouched, tried]] of Object.entries(kinds))
  test(`${what}: a link shows the same, whether its author has answered it or not`, async () => {
    assert.notDeepEqual(tried.cards, untouched.cards, 'THE SETUP IS WRONG: nothing is answered')
    const [before, after] = [await versionContent({ slate: onSlate(untouched) }), await versionContent({ slate: onSlate(tried) })]
    for (const { id } of untouched.cards) assert.ok(before.noteIds.includes(`card-${id}`), 'THE SETUP IS WRONG: the board is not drawn')
    assert.deepEqual(shown(after), shown(before))
    assert.deepEqual([before.cleared, after.cleared], [false, true])
    // a further board of a slate as its first
    const second = (workshop) => onSlate(check, { boards: { b2: { revision: 1, model: { kind: 'workshop', workshop }, origin: { x: 40, y: 3000 } } } })
    assert.deepEqual(shown(await versionContent({ slate: second(tried) })), shown(await versionContent({ slate: second(untouched) })))
  })

test('a board without a right answer is on a link as it lies: it is a team\'s own', async () => {
  const [open3, ranked] = built('rank', { items: ORDER }, (model) => ({ t: 'order', order: [...model.quiz.questions[0].cards].reverse() }))
  const content = await versionContent({ slate: onSlate(ranked) })
  assert.notDeepEqual(shown(content), shown(await versionContent({ slate: onSlate(open3) })))
  assert.equal(content.cleared, false)
})

test('a presentation over the board itself, an overview or a step for each column, says nothing of the answers', async () => {
  const card = (id) => `card-${id}`, all = check.cards.map(({ id }) => card(id)), lanes = check.lanes.map(({ id }) => `lane-${id}`)
  const inLane = (lane) => answered.cards.filter(({ laneId }) => laneId === lane).map(({ id }) => card(id))
  const views = [
    { nodeIds: [...lanes, ...all], lit: ['lane-c2', ...inLane('c2')], layout: 'overview', narrative: 'All of it' },
    ...['c1', 'c2'].map((lane) => ({ nodeIds: [`lane-${lane}`, ...inLane(lane)], lit: inLane(lane), hide: all.filter((id) => !inLane(lane).includes(id)), lift: {}, layout: 'group', narrative: lane })),
    { nodeIds: inLane('c2'), layout: 'group', narrative: 'These' },
  ]
  assert.ok(inLane('c1').length && inLane('c2').length > 1, 'THE SETUP IS WRONG: no chip lies in the columns')
  const whole = ['lane-answers', ...all, 'lane-c1', 'lane-c2', 'lane-c3']
  // (planned while it was answered: shared so, and shared with the chips back in the tray)
  for (const board of [answered, check]) {
    const deck = makeDeck({ viewpoints: views, speakerNotes: undefined }), content = await versionContent({ slate: onSlate(board), row: deck }), played = playerRow(content)
    assert.deepEqual(JSON.parse(played.slateJSON), JSON.parse((await versionContent({ slate: onSlate(check) })).slate))
    for (const steps of [played.deck.steps, played.viewpoints, content.slides.steps]) {
      // (a step for each column that holds a chip says how many do: they are one step over all of the quiz)
      assert.deepEqual(steps.map(({ nodeIds }) => nodeIds), [whole, whole])
      assert.deepEqual(steps.map((one) => one.narrative ?? one.caption), ['', 'Mill Street'])
      for (const { lit = [], own = [], hide = [] } of steps) assert.ok([0, all.length].includes([lit].flat().filter((id) => all.includes(id)).length) && ![...own, ...hide].some((id) => all.includes(id)))
    }
    assert.deepEqual(deck.viewpoints, views, 'the presentation itself is not changed')
  }
})

// ---- what was made while a quiz was answered comes out as if it had been made before -----------------------------------

const top3 = rankBoard({ title: 'Which risk is highest?', items: ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'], top: 3, graded: true })
const spare = buildQuizBoard({ title: 'Who did what', mode: 'graded', questions: [{ type: 'match', prompt: 'Who did what?', targets: ['Baked', 'Milled', 'Sown'], pairs: [{ item: 'Ada', target: 'Milled' }, { item: 'Ben', target: 'Baked' }, { item: 'Cy', target: 'Milled' }, { item: 'Di', target: 'Baked' }] }] })
const planned = { ...kinds,
  'a graded top three': [top3.board, validateWorkshop(applyResponse(top3.board, { t: 'order', order: ['Charlie', 'Echo', 'Alpha'].map((label) => top3.board.cards.find((one) => one.label === label).id) }))],
  'a match with a column nothing belongs in': [spare.workshop, Object.entries(spare.keys['k-q1'].pairs).reduce((board, [cardId, laneId]) => moveWorkshopCard(board, cardId, laneId), spare.workshop)],
}
/** The presentation Slatebox plans over a slate. before: as the versions without question steps planned it, over the board itself. */
const planOf = (workshop, extra, { before }) => {
  const seen = before ? { ...workshop, behaviour: { ...workshop.behaviour, rules: [] } } : workshop
  const scenes = workshopScenes(seen), slate = presentedSlateLayout(onSlate(seen, extra))
  return workshopDeck(buildFallbackPresentation(slate, 'Mill Street', { scenes }).viewpoints, slate, { name: 'Mill Street', scenes }).viewpoints
}
const BESIDE = [note('p', 'The mill', 40, 2000), note('r', 'The river', 400, 2000), note('s', 'A bakery', 40, 3200), note('t', 'Its oven', 400, 3200)]
const content = ({ picture, slate: copy, ...rest }) => ({ picture: JSON.parse(picture), slate: JSON.parse(copy), ...rest, cleared: null, untold: null })

for (const [what, [untouched, tried]] of Object.entries(planned))
  test(`${what}: a presentation planned while it was answered is the one planned before`, async () => {
    for (const before of [false, true]) for (const nodes of [[], BESIDE]) {
      // (a top three without its rules is no board: no version planned one)
      if (before && what === 'a graded top three') continue
      const made = async (seen, shared) => content(await versionContent({ slate: onSlate(shared, { nodes }), row: makeDeck({ viewpoints: planOf(seen, { nodes }, { before }), speakerNotes: undefined, showNarrative: true }) }))
      const open = await made(untouched, untouched)
      assert.ok(open.page.steps.length > 1 && open.deck.deck.steps.length === open.slides.steps.length, 'THE SETUP IS WRONG: no presentation')
      assert.deepEqual(await made(tried, tried), open, 'shared as it was answered')
      assert.deepEqual(await made(tried, untouched), open, 'shared with the chips put back')
    }
  })

for (const [what, [untouched, tried]] of Object.entries(planned))
  test(`${what}: a style worn while it was answered leaves nothing of it on the link`, async () => {
    for (const style of ['stage', 'editorial']) {
      const made = async (workshop) => {
        const { slate: worn, deck, direction } = wearStyle(JSON.stringify(drawnSlate(onSlate(workshop, { nodes: BESIDE }))), style, { name: 'Mill Street' }), nodes = worn.nodes.filter((one) => one.options.styleRole || BESIDE.some((own) => own.options.id === one.options.id))
        assert.ok(nodes.some((one) => one.options.styleRole && one.options.text), 'THE SETUP IS WRONG: the style wrote nothing')
        const slate = onSlate(workshop, { nodes, options: { ...worn.options, name: 'Mill Street', workshopOrigin: { x: 40, y: 40 } } })
        return { alone: await versionContent({ slate }), ...{ played: await versionContent({ slate, row: makeDeck({ viewpoints: deck.steps, deck, direction, style: deck.style, speakerNotes: undefined, showNarrative: true }) }) } }
      }
      const before = await made(untouched), after = await made(tried)
      // (the slate's own notes, the board as nobody tried it, and none of the style's)
      for (const [which, one] of Object.entries(after)) {
        assert.deepEqual(content(one).picture, content(before[which]).picture, `${style} ${which}: the drawing`)
        assert.deepEqual(one.page.words, before[which].page.words)
        assert.ok(!one.noteIds.some((id) => /^sb-(?:stage|deco)-/.test(id)) && BESIDE.every((own) => one.noteIds.includes(own.options.id)))
        assert.equal(one.untold, true)
      }
      const [first, ...rest] = after.played.deck.deck.steps
      assert.ok(first && rest.length)
      const chips = new Set(tried.cards.map(({ id }) => `card-${id}`)), quiz = (step) => step.nodeIds.filter((id) => chips.has(id)).length
      for (const step of after.played.deck.deck.steps) assert.ok([0, chips.size].includes(quiz(step)), 'all of its chips or none')
      const said = JSON.stringify([after.played.page.steps, after.played.slides.steps.map((step) => [step.kicker, step.caption])])
      for (const { label } of tried.cards) if (!'Mill Street'.includes(label)) assert.ok(!said.includes(label), `${style}: a step says ${label}`)
    }
  })

test('a presentation somebody wrote: a line that names an answer is left out, the others stay, and the question says so', async (t) => {
  const [open, tried] = kinds['a timeline']
  const viewpoints = [
    { nodeIds: ['p'], narrative: 'Where it all began', kicker: 'The mill' },
    { nodeIds: ['r'], narrative: 'Radio came long before this' },
    { nodeIds: ['s'], narrative: 'Think of 1920' },
    { nodeIds: ['lane-line', 'card-a', 't'], narrative: 'The first one is right' },
    { nodeIds: ['t'], narrative: 'Its oven' },
  ]
  for (const board of [open, tried]) {
    const row = makeDeck({ viewpoints, speakerNotes: undefined }), { page, deck, untold } = await versionContent({ slate: onSlate(board, { nodes: BESIDE }), row })
    assert.deepEqual(page.steps.map(({ kicker, caption }) => [kicker, caption]), [['The mill', 'Where it all began'], ['', ''], ['', ''], ['', 'Drag each moment to its year'], ['', ''], ['', 'Its oven']])
    assert.deepEqual(deck.deck.steps[4].nodeIds, ['t'], 'a step that shows something else too keeps that')
    assert.equal(untold, true)
  }
  const world = await makeLinksWorld(t, { slates: [onSlate(tried, { nodes: BESIDE })], decks: [makeDeck({ viewpoints, speakerNotes: undefined })] }), { links: core } = await world.server()
  assert.match((await core.ask(person('owner'), await world.slate())).say, / Steps, titles and captions made around a quiz on it that could give an answer away are left out\./)
  // a column called by one letter
  const letters = { ...check, lanes: check.lanes.map((lane, i) => (lane.id === 'answers' ? lane : { ...lane, label: 'ABC'[i - 1] })) }, lines = ['A house by a river', 'The answer is A.', 'Take B', 'We bake']
  const said = await versionContent({ slate: onSlate(letters, { nodes: BESIDE }), row: makeDeck({ viewpoints: lines.map((narrative, i) => ({ nodeIds: ['prst'[i]], narrative })), speakerNotes: undefined }) })
  assert.deepEqual(said.page.steps.map(({ caption }) => caption), [lines[0], '', '', lines[3]])
})

test('a slate without a quiz keeps its presentation, its style\'s titles and their place', async () => {
  const [, ranked] = built('rank', { items: ORDER }, (model) => ({ t: 'order', order: [...model.quiz.questions[0].cards].reverse() }))
  const { slate: worn, deck } = wearStyle(JSON.stringify(drawnSlate(onSlate(ranked, { nodes: BESIDE }))), 'stage', { name: 'Mill Street' }), nodes = worn.nodes.filter((one) => one.options.styleRole || BESIDE.some((own) => own.options.id === one.options.id))
  const slate = onSlate(ranked, { nodes, options: { ...worn.options, name: 'Mill Street', workshopOrigin: { x: 40, y: 40 } } }), shared = await versionContent({ slate, row: makeDeck({ viewpoints: deck.steps, deck, style: deck.style, speakerNotes: undefined }) })
  assert.equal(shared.deck.deck.steps.length, deck.steps.length)
  assert.deepEqual(shared.deck.deck.steps.map(({ box }) => box), deck.steps.map(({ box }) => box))
  assert.ok(shared.noteIds.some((id) => id.startsWith('sb-stage-')))
  assert.equal(shared.untold, false)
})

test('a card somebody put under an answer goes to the tray with it, and the tree is on the link', async () => {
  const [open, placed] = kinds['a tree'], apple = placed.cards.find(({ label }) => label === 'Apple')
  const own = [{ id: 'extra', label: 'Green one', laneId: 'tree', parentId: apple.id, order: 'V', role: apple.role }, { id: 'deeper', label: 'From the tree', laneId: 'tree', parentId: 'extra', order: 'V', role: apple.role }]
  for (const more of [own.slice(0, 1), own]) {
    const { page, cleared } = await versionContent({ slate: onSlate(validateWorkshop({ ...placed, cards: [...placed.cards, ...more] })) }), untried = await versionContent({ slate: onSlate(open) })
    assert.equal(cleared, true)
    for (const word of [...untried.page.words.filter((one) => !/\d/.test(one)), ...more.map(({ label }) => label)]) assert.ok(page.words.includes(word), word)
  }
  // which answer it lay under is not told by where it is now
  const under = (parentId) => validateWorkshop({ ...placed, cards: [...placed.cards, { ...own[0], parentId }] }), rye = placed.cards.find(({ label }) => label === 'Rye')
  assert.deepEqual(shown(await versionContent({ slate: onSlate(under(apple.id)) })), shown(await versionContent({ slate: onSlate(under(rye.id)) })))
})

test('a card in the tray that belongs to no question: which chips were taken from beside it is not told', async () => {
  const cards = [...check.cards]; cards.splice(1, 0, { id: 'extra', label: 'A hint', laneId: 'answers' })
  const [one, other] = [cards[0].id, cards[2].id].map((cardId) => moveWorkshopCard({ ...check, cards }, cardId, 'c1'))
  assert.deepEqual(shown(await versionContent({ slate: onSlate(one) })), shown(await versionContent({ slate: onSlate(other) })))
})

test('a quiz this server cannot draw without its answers: no link, and the words say why', async () => {
  const [, placed] = kinds['a tree'], apple = placed.cards.find(({ label }) => label === 'Apple')
  assert.equal(quizNotDrawn(onSlate(placed), unansweredSlate(onSlate(placed)), { nodes: [] }, () => drawnSlate(onSlate(placed))), true)
  assert.equal(quizNotDrawn(onSlate(placed), unansweredSlate(onSlate(placed)), { nodes: [] }, () => ({ nodes: [] })), false, 'one it could not draw before either')
  assert.ok(apple)
  assert.match(QUIZ_NOT_DRAWN, /cannot be shown without the answers/)
})

test('every file, a guest\'s copy and the question: as a quiz nobody has tried; a browser\'s own pictures are not taken', async (t) => {
  const bytesOf = async (workshop) => {
    const world = await makeLinksWorld(t, { slates: [onSlate(workshop, { nodes: [note('p', 'The mill', 40, 2000, { image: PHOTO })] })], decks: [] })
    const { links: core, get } = await world.server(), me = person('owner')
    const { say } = await core.ask(me, await world.slate()), link = await core.share(me, await world.slate(), { copy: true })
    const out = {}
    for (const part of ['/diagram.png', '/diagram.svg', '/card.png']) out[part] = Buffer.from(await (await get(`/s/${link._id}${part}`)).arrayBuffer()).toString('base64')
    await assert.rejects(core.mayPutPictures(me, link._id, 1, { drawnFrom: 'slate-1' }), { status: 409, code: 'board_notes' })
    const rows = [], deps = { sharedLinks: core, loadUser: async (_id) => ({ _id }), generateShareId: async () => 'copied', newId: () => 'new', saveCore: { create: async ({ row: made }) => { rows.push(made); return { revision: 1 } } } }
    const action = links.find(({ id }) => id === 'links.copy'), resource = await action.load(person('guest'), { linkId: link._id }, { deps })
    await action.handler({ kind: 'guest', userId: 'guest' }, {}, { deps, now: () => 1, resource })
    return { say, out, copy: rows[0].nodes }
  }
  const [before, after] = [await bytesOf(check), await bytesOf(answered)]
  assert.deepEqual(after.copy, before.copy)
  for (const [part, bytes] of Object.entries(before.out)) assert.ok(bytes.length > 500 && after.out[part] === bytes, part)
  assert.match(after.say, / A quiz on it is shown unanswered, whatever answers lie on it now\./)
  assert.doesNotMatch(before.say, /quiz/)
})

test('a browser\'s pictures of a slate whose board has no right answer are taken as before', async (t) => {
  const [, ranked] = built('rank', { items: ORDER }, (model) => ({ t: 'order', order: model.quiz.questions[0].cards }))
  const world = await makeLinksWorld(t, { slates: [onSlate(ranked)], decks: [] }), { links: core } = await world.server()
  const link = await core.share(person('owner'), await world.slate())
  assert.equal((await core.mayPutPictures(person('owner'), link._id, 1, { drawnFrom: 'slate-1' }))._id, link._id)
})

// (a board's answers are taken out of the edit and kept apart: learn/split.mjs)
const graded = (board, questions) => {
  const { edits } = answerKeysOf(board, [{ kind: 'add_rule', rule: { kind: 'answer', questions } }]), done = applyWorkshopEdits(board, edits, { actor: { by: 'owner', via: 'exec' } })
  assert.ok(!done.refused, `THE SETUP IS WRONG: ${JSON.stringify(done.refused)}`)
  return done.workshop
}
test('a board that became a quiz after it was shared: the link waits until it is brought up to date, and then stays open', async (t) => {
  const items = ['Sow', 'Reap', 'Mill', 'Bake'], quiz = STATION_BUILDERS.rank({ prompt: 'x', title: 'What comes first?', kind: 'rank', items, answer: items }).model
  const team = { ...quiz, behaviour: { ...quiz.behaviour, rules: quiz.behaviour.rules.filter(({ kind }) => kind !== 'answer') } }, idOf = (label) => team.cards.find((card) => card.label === label).id
  const ranked = items.reduce((board, label, at) => moveWorkshopCard(board, idOf(label), 'ranked', at), validateWorkshop(structuredClone(team)))
  const world = await makeLinksWorld(t, { slates: [makeSlate({ creative: { revision: 1, model: { kind: 'workshop', workshop: ranked } } })] }), { links: core, base } = await world.server()
  const put = (board) => world.db.collection('slates').updateOne({ shareId: 'plan' }, { $set: { 'creative.model.workshop': board }, $inc: { revision: 1 } })
  const link = await core.share(person('owner'), await world.slate()), state = async () => (await core.open(link._id)).state
  assert.equal(await state(), 'on')
  await put(moveWorkshopCard(ranked, idOf('Sow'), 'ranked', 2))
  assert.equal(await state(), 'on', 'a team\'s ranking that changed is no quiz')
  const asks = graded(ranked, [{ qid: 'rank', type: 'rank', key: { order: items.map(idOf) } }])
  await put(asks)
  assert.equal(await state(), 'paused')
  for (const part of ['', '/diagram.png', '/diagram.svg', '/diagram.pdf', '/card.png']) assert.equal((await fetch(`${base}/s/${link._id}${part}`)).status, 404, part)
  await core.share(person('owner'), await world.slate())
  assert.equal(await state(), 'on')
  assert.doesNotMatch(await (await fetch(`${base}/s/${link._id}`)).text(), /1\. Sow/)
  // tried again, or a quiz no more: the link shows it untried either way
  await put(moveWorkshopCard(asks, idOf('Sow'), 'ranked', 2)); assert.equal(await state(), 'on')
  await put(ranked); assert.equal(await state(), 'on')
})

test('a quiz that was one when it was shared stays open; a question asked since, about cards the link shows as they lay, shuts it', async (t) => {
  const world = await makeLinksWorld(t, { slates: [slate] }), { links: core } = await world.server(), link = await core.share(person('owner'), await world.slate())
  const state = async () => (await core.open(link._id)).state, put = (board) => world.db.collection('slates').updateOne({ shareId: slate.shareId }, { $set: { 'creative.model.workshop': board }, $inc: { revision: 1 } })
  await put(open); assert.equal(await state(), 'on')
  const loose = { ...workshop.cards[0], id: 'later', label: 'Mill Street 4', laneId: first.lanes[1] }, more = { ...workshop, cards: [...workshop.cards, loose] }
  await put(more); await core.share(person('owner'), await world.slate())
  assert.equal(await state(), 'on')
  await put({ ...more, quiz: { ...more.quiz, questions: [...more.quiz.questions, { ...first, qid: 'later', prompt: 'Where?', cards: ['later'] }] } })
  assert.equal(await state(), 'paused')
})
