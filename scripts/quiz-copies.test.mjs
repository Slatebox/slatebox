// A presentation made while somebody had answered the quiz on its slate: the library's page and a copy show the quiz as everybody
// starts it, and the presentation beside it tells no more of the answers than the slate does. All names here are made up.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/quiz-copies.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { applyWorkshopEdits } from 'slateboxjs/workshops/model'
import { applyResponse } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { STATION_BUILDERS } from '../web/app/imports/api/common/learn/course-stations.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { startingBoard } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { askedSlate } from '../web/app/imports/api/common/learn/asked-boards.mjs'
import { presentedSlateLayout } from '../web/app/imports/api/common/slate-layout.mjs'
import { slatePreview } from '../web/app/imports/api/common/slate-preview.mjs'
import { numbersIn, withDigits } from '../web/app/imports/api/common/number-words.mjs'
import buildFallbackPresentation from '../web/app/imports/ui/components/presentations/buildFallbackPresentation.mjs'
import { libraryPlayRow } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { viewpointFrame } from '../web/app/imports/ui/components/presentations/presentationFraming.mjs'
import { workshopDeck } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { workshopScenes } from '../web/app/imports/ui/components/presentations/workshopScenes.mjs'
import { drawnSlate } from '../web/app/server/actions/slate-view.mjs'
import { contentForCopy } from '../web/app/server/common/copy-for-reader.mjs'
import { telling } from '../web/app/server/common/unanswered.mjs'
import { headingOf } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { contentForReader } from '../web/app/server/library/content-for-reader.mjs'
import { snapshotDeck, snapshotSlate } from '../web/app/server/library/snapshot.mjs'
import { deckForReader } from '../web/app/server/methods/hidden-decks.mjs'
import { playerSlateCopy } from '../web/app/server/methods/presentationDeck.mjs'

const ITEMS = ['Sow', 'Reap', 'Mill', 'Bake', 'Sell']
const note = (id, text, xPos, yPos) => ({ options: { id, text, xPos, yPos, width: 200, height: 80 }, relationships: { associations: [] } })
const BESIDE = [note('p', 'The mill', 40, 2000), note('r', 'The river', 400, 2000)]
const onSlate = (workshop, extra = {}) => ({ _id: 's', shareId: 'mill', options: { name: 'Mill Street', workshopOrigin: { x: 40, y: 40 } }, nodes: BESIDE, creative: { revision: 1, model: { kind: 'workshop', workshop } }, ...extra })
const move = (board, id, lane) => { const made = applyWorkshopEdits(board, [{ kind: 'move_card', card: { id }, lane: { id: lane } }]); assert.ok(made.workshop, JSON.stringify(made.refused)); return made.workshop }
/** A graded ranking, untouched and as its author solved it. */
const ranking = (top) => {
  const { model, keys } = STATION_BUILDERS.rank({ prompt: 'x', title: 'What comes first?', kind: 'rank', items: ITEMS, answer: ITEMS, ...(top && { top }) })
  return { untouched: model, right: keys.rank.order.reduce((board, id) => move(board, id, 'ranked'), model) }
}
const QUIZ = buildQuizBoard({ title: 'Mill Street', mode: 'graded', questions: [{ type: 'match', prompt: 'Who did what?', targets: ['Baked', 'Milled'], pairs: [{ item: 'Ada', target: 'Milled' }, { item: 'Ben', target: 'Baked' }, { item: 'Cy', target: 'Milled' }] }, { type: 'order', prompt: 'In what order?', items: ITEMS.slice(0, 3) }] }).workshop
const solved = QUIZ.quiz.questions.reduce((board, question) => question.cards.reduce((now, id, i) => move(now, id, question.lanes[i % question.lanes.length]), board), QUIZ)
// (planned: with the quiz's own rules, as Present plans it, or without them, as before a quiz was shown one question at a time)
const plan = (slate, before) => {
  const { behaviour: _rules, ...board } = slate.creative.model.workshop, seen = before ? onSlate(board) : slate, workshop = seen.creative.model.workshop
  const scenes = workshopScenes(workshop), laid = presentedSlateLayout(seen)
  return { viewpoints: workshopDeck(buildFallbackPresentation(laid, 'Mill Street', { scenes }).viewpoints, laid, { name: 'Mill Street', scenes }).viewpoints, presentationData: laid }
}
/** The slate as Present draws it: each note a group that names it, placed where it lies, its words in the lines they were set in. */
const drawing = (slate) => {
  const { nodes } = slatePreview(slate), esc = (text) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9000 9000">${(askedSlate(slate, nodes) ?? nodes).map(({ options }) => `<g data-node-id="${options.id}" transform="translate(${options.xPos} ${options.yPos})"><rect width="${options.width}" height="${options.height}"/><text>${esc(options.text).split(' ').map((word) => `<tspan x="0" dy="1.2em">${word}</tspan>`).join('')}</text></g>`).join('')}</svg>`
}
const presented = (board, before = false) => {
  const slate = onSlate(board)
  return { slate, row: { _id: 'd', slateShareId: 'mill', name: 'Mill Street', description: '', showNarrative: true, isPublished: true, ...plan(slate, before), slateJSON: playerSlateCopy(drawnSlate(slate)), svg: drawing(slate) } }
}
const started = (slate) => ({ ...slate, creative: { ...slate.creative, model: { ...slate.creative.model, workshop: startingBoard(slate.creative.model.workshop) } } })
const kept = ({ slate, row }) => ({ kind: 'presentation', slate: snapshotSlate(slate), deck: snapshotDeck(row) })
/** What each of the three is given: the library's page, a student's copy, a reader's copy. */
const given = (made) => [contentForReader(kept(made)).deck, contentForCopy(kept(made)).deck, deckForReader(made.row, started(made.slate))]
const PLACES = /\b[1-5]\. (?:Sow|Reap|Mill|Bake|Sell)/

/** Each step shows all of a quiz or none of it, and every chip waits in the tray. */
function untried(deck) {
  for (const { nodeIds } of deck.viewpoints) {
    const chips = [nodeIds ?? []].flat().map(String).filter((id) => /(?:^|:)card-/.test(id))
    if (chips.length) assert.ok(nodeIds.some((id) => /lane-(?:rank-tray|answers)$/.test(id)) && nodeIds.some((id) => /lane-(?:ranked|c\d)$/.test(id)), JSON.stringify(nodeIds))
  }
  const columns = new Map()
  for (const { options: { id, xPos } } of JSON.parse(deck.slateJSON).nodes) if (/(?:^|:)card-/.test(id)) { const quiz = id.split(':').length > 1 ? id.split(':')[0] : ''; columns.set(quiz, new Set([...(columns.get(quiz) ?? []), xPos])) }
  assert.ok(columns.size)
  for (const places of columns.values()) assert.equal(places.size, 1)
}
for (const top of [0, 3]) test(`a presentation made while a ranking${top ? ' of the top three' : ''} was answered: nobody reads who is first`, () => {
  const { right, untouched } = ranking(top), back = right.cards.filter(({ laneId }) => laneId === 'ranked').reduce((board, { id }) => move(board, id, 'rank-tray'), right)
  assert.match(JSON.stringify(presented(right).row), PLACES, 'the presentation as it was made says it')
  if (top) assert.match(JSON.stringify(presented(right).row.viewpoints), PLACES)
  for (const before of [true, false]) for (const deck of given(presented(right, before))) {
    assert.doesNotMatch(JSON.stringify(deck), PLACES)
    assert.equal(deck.svg, undefined, 'the drawing was made of the answers')
    untried(deck)
  }
  // nor is it the order they lie in below each other, also once they were dragged back by hand
  const listed = (deck) => JSON.parse(deck.slateJSON).nodes.filter(({ options }) => /(?:^|:)card-/.test(options.id)).sort((a, b) => a.options.yPos - b.options.yPos).map(({ options }) => options.text.trim())
  for (const board of [right, back]) for (const before of [true, false]) for (const deck of given(presented(board, before))) assert.deepEqual(listed(deck), untouched.cards.map(({ label }) => label))
})

test('a presentation over a quiz of several questions: which chip lies where is not in its steps', () => {
  for (const before of [true, false]) for (const deck of given(presented(solved, before))) untried(deck)
})

test('a presentation made of the untried quiz is given as it is, and one beside no quiz always is', () => {
  const made = presented(QUIZ), content = kept(made)
  assert.equal(contentForReader(content).deck, content.deck)
  assert.equal(contentForCopy(content).deck, content.deck)
  assert.equal(deckForReader(made.row, made.slate), made.row)
  // (a browser's measures are a little different from the server's)
  const laid = structuredClone(made.row.presentationData), go = (nodes) => nodes.forEach((node) => { node.metrics.bbox.y += 0.4; node.metrics.bbox.height -= 1; go(node.childrenNodes || []) })
  go(laid.nodes)
  const measured = { ...made.row, presentationData: laid }
  assert.equal(deckForReader(measured, made.slate), measured)
  const { behaviour: _rules, quiz: _quiz, ...team } = solved, plain = presented(team)
  assert.equal(deckForReader(plain.row, plain.slate), plain.row)
})

test('a style worn while it was answered goes, and the library still plays the presentation', () => {
  const { right } = ranking(3), made = presented(right, true), { slate: worn, deck } = wearStyle(JSON.stringify(drawnSlate(made.slate)), 'stage', { name: 'Mill Street' })
  const content = kept({ slate: made.slate, row: { ...made.row, deck, style: deck.style, direction: { steps: made.row.viewpoints }, slateJSON: JSON.stringify(worn) } })
  const shown = contentForReader(content), row = libraryPlayRow(shown)
  assert.doesNotMatch(JSON.stringify(shown), PLACES)
  assert.ok(row.deck.steps.length > 0)
  assert.doesNotMatch(JSON.stringify(row), PLACES)
})

test('the deck is read without its slate\'s name or place too', () => {
  const { right } = ranking(3), { slate, row } = presented(right, true), { options: _options, ...bare } = slate
  assert.doesNotMatch(JSON.stringify(deckForReader(row, started(bare))), PLACES)
  assert.equal(deckForReader(null, slate) ?? null, null)
})

const says = (workshop) => telling([{ id: 'main', model: { workshop } }])
test('a line goes only when it names an answer', () => {
  const tells = says(ranking(0).right), column = { ...ranking(0).right, lanes: [{ id: 'rank-tray', label: 'To rank' }, { id: 'ranked', label: 'Your answer' }] }
  for (const line of ['How we answer customers', 'What to rank next', 'The order of the day', '']) { assert.equal(tells(line), false, line); assert.equal(says(column)(line), false, line) }
  for (const line of ['Sow comes before the rest', 'We bake last: Bake']) assert.equal(tells(line), true, line)
  const quiz = (choices, answer) => says(buildQuizBoard({ title: 'T', mode: 'graded', questions: [{ type: 'single', prompt: 'Which?', choices, answer }] }).workshop)
  const yes = quiz(['Yes', 'No'], 'No')
  for (const line of ['There is no mill here', 'Yes and no words', 'My guess was wild', 'Your answer matters']) assert.equal(yes(line), false, line)
  for (const line of ['The answer is no.', 'No, it sank', 'It is yes']) assert.equal(yes(line), true, line)
  const forty = quiz(['Forty', 'Fifty'], 'Forty')
  for (const line of ['It is 40', 'It is forty', 'Forty it is']) assert.equal(forty(line), true, line)
  assert.equal(quiz(['40', '50'], '40')('It is forty'), true)
})

test('a step headed with the first clause of a long note keeps its words over a quiz, as one headed with all of it or with its beginning', () => {
  const long = 'Two hundred years of flour for every village along the river, and Ada carried the sacks herself until the great flood of the spring took the wheel away'
  const heading = headingOf(long), { slate, row } = presented(solved)
  assert.ok(heading && heading !== long && !heading.endsWith('…'), heading)
  const beside = { ...slate, nodes: [note('p', long, 40, 2000), BESIDE[1]] }, laid = presentedSlateLayout(beside)
  const [quiz] = row.viewpoints.filter(({ nodeIds }) => nodeIds.length > 3)
  for (const words of [heading, long, `${long.slice(0, 40).trimEnd()}…`, 'What we think of it']) {
    const deck = deckForReader({ ...row, presentationData: laid, slateJSON: playerSlateCopy(drawnSlate(beside)), viewpoints: [{ ...quiz, nodeIds: [...laid.nodes.map(({ nodeId }) => nodeId)], narrative: words }, ...row.viewpoints] }, started(beside))
    assert.equal(deck.viewpoints[0].narrative, words === 'What we think of it' ? 'Mill Street' : words, 'words no note says give way to the name of the slate')
  }
})

const line = (axis, title) => ({ version: 1, kind: 'axis', title, axis, lanes: [{ id: 'line', label: 'Your estimate' }, { id: 'tray', label: 'Your marker' }], cards: [{ id: 'm', label: 'Your marker', laneId: 'tray' }] })
test('beside an estimate a number goes only when it can be the answer, in digits or in words', () => {
  const eggs = says(line({ scale: 'linear', min: 0, max: 100, unit: 'number', tick: 10, mode: 'estimate' }, 'How many eggs are in the basket?'))
  for (const said of ['It is 40', 'It is forty', 'About forty-two, we think', 'The number 40', 'Forty eggs', '40 eggs in all', 'We counted 40 of them, or 41']) assert.equal(eggs(said), true, said)
  for (const said of ['3 mills on the river', 'Three mills on the river', 'Chapter 3', 'Open since 1920', 'On 4 May we start', 'Two of the millers', '4,000 visitors', 'One of us counts', 'Your estimate comes first', 'It is 140']) assert.equal(eggs(said), false, said)
  const share = says(line({ scale: 'linear', min: 0, max: 60, unit: 'percent', tick: 6, mode: 'estimate' }, 'What share is milled?'))
  for (const said of ['It is 40%', 'Forty percent', 'It is 40']) assert.equal(share(said), true, said)
  for (const said of ['12 mills', '80%']) assert.equal(share(said), false, said)
  const years = says({ ...line({ scale: 'linear', min: 1890, max: 1970, unit: 'year', tick: 10, mode: 'place' }, 'When?'), cards: [{ id: 'a', label: 'Radio', laneId: 'tray' }] })
  for (const said of ['Think of 1920', 'In nineteen sixty-nine', 'Radio came first']) assert.equal(years(said), true, said)
  for (const said of ['40 people', 'Founded in 2020', 'Chapter 3']) assert.equal(years(said), false, said)
  const large = says(line({ scale: 'log', min: 1e8, max: 1e13, unit: 'number', tick: 1, mode: 'estimate' }, 'How many words?'))
  for (const said of ['It is 1.5 billion', 'Two hundred million', '300,000,000']) assert.equal(large(said), true, said)
  assert.equal(large('It is 40'), false)
})

test('numbers written as words', () => {
  for (const [text, digits] of [['It is forty', 'It is 40'], ['nineteen sixty-nine', '1969'], ['a hundred and four people', '104 people'], ['one of us', 'one of us'], ['It is one.', 'It is 1.'], ['two hundred thousand', '200000'], ['someone tends it', 'someone tends it']]) assert.equal(withDigits(text), digits)
  for (const [text, values] of [['1.5 billion', [1.5e9]], ['1,500', [1500]], ['minus five', [-5]], ['40 m', [40]], ['40k', [40000]], ['1.500.000', [1.5e6]]]) assert.deepEqual(numbersIn(text).map(({ value }) => value), values, text)
})

test('a presentation published before the quiz was put on its slate keeps its drawing; one with a chip of the quiz in it does not', () => {
  const { right } = ranking(3), text = (id, words) => `<g${id ? ` data-node-id="${id}"` : ''}><text><tspan>${words}</tspan></text></g>`
  const row = { _id: 'd', slateShareId: 'mill', name: 'The river', description: '', isPublished: true, viewpoints: [{ nodeIds: ['p'], narrative: 'The mill', duration: 3000 }, { nodeIds: ['r'], narrative: 'Where it all began', duration: 3000 }], svg: `<svg>${text('p', 'The mill')}${text('r', 'The river')}</svg>` }
  const seen = (over) => deckForReader({ ...row, ...over }, started(onSlate(right)))
  assert.deepEqual(seen({}), row)
  assert.deepEqual(seen({ slateJSON: JSON.stringify({ nodes: BESIDE }) }).svg, row.svg)
  const chip = right.cards.find(({ label }) => label === 'Sow').id, bad = (extra) => row.svg.replace('</svg>', `${extra}</svg>`)
  for (const over of [
    { svg: bad(text(`card-${chip}`, '')) }, { svg: bad(text('q', 'Sow')) }, { svg: bad(`<g data-node-id='card-${chip}'/>`) }, { svg: '<svg><text>The mill</text></svg>' },
    { direction: { steps: [{ caption: 'It is Sow' }] } }, { deck: { steps: [], slateJSON: JSON.stringify({ nodes: [{ options: { id: `card-${chip}` } }] }) } }, { slateJSON: JSON.stringify({ nodes: [...BESIDE, note(`card-${chip}`, '', 0, 0)] }) },
  ]) assert.equal(seen(over).svg, undefined, JSON.stringify(over))
  assert.equal(seen({ speakerNotes: [{ text: 'Sow comes first' }] }).speakerNotes, undefined)
})

const onLine = (kind, over) => STATION_BUILDERS[kind]({ prompt: 'x', title: 'Mill Street', kind, ...over }).model
const LINES = {
  'a timeline': [onLine('timeline', { range: [1900, 2000], chips: [{ id: 'a', label: 'Radio', at: 1920 }, { id: 'b', label: 'Web', at: 1990 }] }), { t: 'values', at: { a: 1920, b: 1990 } }],
  'an estimate': [onLine('estimate', { range: [0, 100], answer: 40 }), { t: 'values', at: { guess: 40 } }],
}
const drawnAt = (svg) => [...(svg ?? '').matchAll(/data-node-id="(\S*?card-[^"]+)" transform="([^"]+)"/g)].map((one) => one.slice(1).join(' ')).sort()
for (const [name, open, tried] of [...Object.entries(LINES).map(([name, [open, response]]) => [name, open, applyResponse(open, response)]), ['a top three', ranking(3).untouched, ranking(3).right]]) for (const what of ['its steps beside it', 'its steps over the whole slate']) test(`${name}, ${what}: the drawing goes with the steps it was made with`, () => {
  const steps = what.endsWith('beside it') ? BESIDE.map(({ options }) => ({ nodeIds: [options.id], narrative: options.text, duration: 3000 })) : null
  const now = presented(tried), first = presented(open), viewpoints = steps ?? [first.row.viewpoints[0], first.row.viewpoints.at(-1)], picture = { imageUrl: 'https://files.slatebox.test/files/present_d.png', imageWidth: 800, imageHeight: 600 }
  const row = ({ svg, orientData = { left: 0, top: 0, width: 777, height: 888 } }) => { const { slateJSON: _copy, ...rest } = first.row; return { ...rest, viewpoints, svg, orientData, ...picture } }
  assert.notDeepEqual(drawnAt(now.row.svg), drawnAt(first.row.svg))
  // made anew over the slate as everybody finds it, its size too; and the untouched drawing stays, without a picture nobody can check
  const seen = deckForReader(row(now.row), started(now.slate)), whole = deckForReader(row(first.row), started(first.slate))
  assert.deepEqual([seen.svg, seen.imageUrl, typeof seen.slateJSON], [undefined, undefined, 'string'])
  assert.notEqual(seen.orientData.height, 888); assert.ok(seen.orientData.width > 0 && seen.orientData.height > 0)
  const { imageUrl: _url, imageWidth: _width, imageHeight: _height, ...kept } = row(first.row)
  assert.deepEqual(whole, kept)
  // one that cannot be read, or names a note and not its place, is taken for answered
  for (const svg of [first.row.svg.replaceAll(/ transform="[^"]*"/g, ''), first.row.svg.replace('</svg>', ''), first.row.svg.replace(/<g data-node-id="\S*?card-[^]*?<\/g>/, '')]) assert.equal(deckForReader(row({ svg }), started(first.slate)).svg, undefined)
})

// (a browser draws a line's tray in rows under the line, the server beside it)
const inRows = (slate, { svg, presentationData }) => {
  const model = slate.creative.model.workshop, chips = [...model.cards].filter(({ laneId }) => laneId === 'tray'), at = new Map([['column-line', [40, 40]], ['lane-line', [48, 44]], ['caption-line', [1420, 44]], ['column-tray', [40, 268]], ['lane-tray', [52, 274]], ['caption-tray', [256, 274]]])
  chips.forEach(({ id }, i) => at.set(`card-${id}`, [52 + 200 * (i % 2), 306 + 40 * Math.floor(i / 2)]))
  model.cards.filter(({ laneId }) => laneId === 'line').forEach(({ id }, i) => at.set(`card-${id}`, [646.5 + i, 130]))
  const laid = structuredClone(presentationData), go = (nodes) => nodes.forEach((node) => { const to = at.get(node.nodeId); if (to) [node.metrics.bbox.x, node.metrics.bbox.y] = to; go(node.childrenNodes || []) })
  go(laid.nodes)
  return { presentationData: laid, svg: svg.replace(/(data-node-id="([^"]+)" transform=")[^"]*/g, (all, head, id) => (at.has(id) ? `${head}translate(${at.get(id).join(' ')})` : all)) }
}
const LINE_OF_FIVE = onLine('timeline', { range: [1900, 2000], chips: ['Radio', 'Web', 'Jazz', 'Lasers', 'Television'].map((label, i) => ({ id: `k${i}`, label, at: 1910 + 10 * i })) })
for (const [name, open, tries] of [['an estimate', LINES['an estimate'][0], [0, 40, 100].map((guess) => ({ guess }))], ['a timeline', LINE_OF_FIVE, [{ k0: 1910 }, { k4: 1905, k2: 1999 }]]]) test(`${name} as a browser draws it: its layout and its drawing stay only as everybody finds it`, () => {
  const steps = BESIDE.map(({ options }) => ({ nodeIds: [options.id], narrative: options.text, duration: 3000 })), first = presented(open), { slateJSON: _copy, ...rest } = first.row
  const row = (drawn) => ({ ...rest, viewpoints: steps, ...drawn }), seen = inRows(first.slate, first.row)
  assert.deepEqual(deckForReader(row(seen), started(first.slate)), row(seen))
  for (const at of tries) {
    const now = presented(applyResponse(open, { t: 'values', at })), drawn = inRows(now.slate, now.row), given = deckForReader(row(drawn), started(now.slate))
    assert.equal(given.svg, undefined); assert.notDeepEqual(given.presentationData, drawn.presentationData)
    // (its layout alone tells it too)
    const { svg: _svg, ...laid } = row(drawn)
    assert.notDeepEqual(deckForReader(laid, started(now.slate)).presentationData, drawn.presentationData)
  }
})

/** A presentation as Present stores it: planned over the layout a browser measures, with each column and how many cards are in it, and framed for its screen. */
const byPresent = (board, before = false, name = 'Mill Street') => {
  const slate = onSlate(board, { options: { name, workshopOrigin: { x: 40, y: 40 } } }), all = slatePreview(slate).nodes, nodes = (!before && askedSlate(slate, all)) || all
  const [left, top] = ['xPos', 'yPos'].map((key) => Math.min(...nodes.map(({ options }) => options[key])))
  const measured = { nodes: nodes.map(({ options: { id, text, xPos, yPos, width, height } }) => ({ nodeId: id, description: String(text ?? ''), metrics: { rotation: 0, bbox: { x: xPos - left + 10, y: yPos - top + 10, width, height } }, childrenNodes: [] })) }
  const drawn = `<svg xmlns="http://www.w3.org/2000/svg">${nodes.map(({ options: { id, text, xPos, yPos } }) => `<g data-node-id="${id}" transform="translate(${xPos} ${yPos})"><text><tspan>${String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</tspan></text></g>`).join('')}</svg>`
  const { presentationData, svg } = board.kind === 'axis' ? inRows(slate, { presentationData: measured, svg: drawn }) : { presentationData: measured, svg: drawn }
  const scenes = workshopScenes(before ? { ...board, behaviour: undefined } : board), { viewpoints } = workshopDeck(buildFallbackPresentation(presentationData, name, { scenes }).viewpoints, presentationData, { name, scenes })
  const framed = viewpoints.map((step) => { const { centerX, centerY, width, height } = viewpointFrame(step.nodeIds, presentationData); return { ...step, x: centerX, y: centerY, width, height, scale: Math.min(1494 / width, 852 / height) } })
  return { slate, row: { _id: 'd', slateShareId: 'mill', name: `${name} — automatic`, description: '', showNarrative: true, automatic: true, boardStyle: 'journey', isPublished: true, viewpoints: framed, presentationData, svg, viewpointsManuallyChanged: { updated: [], deleted: [] } } }
}
const KINDS = { 'a ranking': ranking(0).untouched, 'a top three': ranking(3).untouched, 'a timeline': LINE_OF_FIVE, 'an estimate': LINES['an estimate'][0], 'a quiz of several questions': QUIZ }
for (const [name, board] of Object.entries(KINDS)) for (const before of [false, true]) test(`${name}${before ? ', presented column by column' : ''}: its presentation keeps its drawing and its captions for visitors`, () => {
  const { slate, row } = byPresent(board, before), content = kept({ slate, row })
  assert.ok(row.viewpoints.length > 3 && row.viewpoints.some(({ narrative }) => narrative))
  assert.equal(deckForReader(row, slate), row)
  assert.equal(contentForReader(content).deck, content.deck)
  assert.equal(contentForCopy(content).deck, content.deck)
  // (made before the slate was given the name it has now)
  const earlier = byPresent(board, before, 'The harbor').row
  assert.equal(deckForReader(earlier, slate), earlier)
})

for (const [name, board] of Object.entries(KINDS)) test(`${name}: a presentation with steps of somebody's own keeps its drawing too, with steps over the whole quiz`, () => {
  const { slate, row } = byPresent(board, true), at = row.viewpoints.findIndex(({ layout, nodeIds }) => layout === 'group' && nodeIds.some((id) => /card-/.test(id)))
  const own = { ...row, viewpoints: row.viewpoints.map((step, i) => (i === at ? { ...step, narrative: 'Look at the second one' } : step)) }, shown = deckForReader(own, slate)
  assert.deepEqual([shown.svg, shown.presentationData, shown.boardStyle, shown.slateJSON], [row.svg, row.presentationData, 'journey', undefined])
  assert.ok(shown.viewpoints.length > 1 && !JSON.stringify(shown.viewpoints).includes('second one'))
  for (const { nodeIds, x, y, width, height } of shown.viewpoints) if (x !== undefined) { const frame = viewpointFrame(nodeIds, row.presentationData); assert.deepEqual([x, y, width, height], [frame.centerX, frame.centerY, frame.width, frame.height]) }
  // a camera that stands where these notes are not is put where they are
  const away = deckForReader({ ...row, viewpoints: row.viewpoints.map((step, i) => (i ? step : { ...step, height: step.height + 90 })) }, slate)
  assert.equal(away.svg, row.svg); assert.notEqual(away.viewpoints[0].height, row.viewpoints[0].height + 90)
})

test('what a presentation keeps beside its steps goes out with them, but for a field about the quiz itself', () => {
  for (const board of [ranking(0).untouched, ranking(3).untouched, LINE_OF_FIVE]) {
    const { slate, row } = byPresent(board), word = `1. ${board.cards[0].label}`, look = { direction: { idea: 'Calm and clear' }, quality: { items: ['Every step fits its screen'] } }
    const plain = { ...row, ...look }
    assert.equal(deckForReader(plain, slate), plain)
    for (const [key, value] of Object.entries({ direction: { idea: word }, quality: { items: [word] }, viewpointsManuallyChanged: { updated: [{ narrative: word }], deleted: [] } })) {
      const { [key]: _about, ...rest } = plain
      assert.deepEqual(deckForReader({ ...plain, [key]: value }, slate), rest, key)
    }
  }
})

test('once a card was moved the presentation is made anew, the same whichever card it was', () => {
  const solve = (order, open) => order.reduce((board, id) => move(board, id, 'ranked'), open), moved = (open) => [['sow', 'reap'], ['sell', 'mill'], ['bake', 'sow', 'sell']].map((order) => solve(order.map((label) => open.cards.find((card) => card.label.toLowerCase() === label).id), open))
  const lines = [{ k0: 1910 }, { k4: 1905, k2: 1999 }].map((at) => applyResponse(LINE_OF_FIVE, { t: 'values', at }))
  for (const [open, boards] of [[ranking(0).untouched, moved(ranking(0).untouched)], [ranking(3).untouched, moved(ranking(3).untouched)], [LINE_OF_FIVE, lines]]) {
    const first = byPresent(open, true).row, seen = boards.map((board) => { const { slate, row } = byPresent(board, true); return { slate, row, shown: deckForReader(row, started(slate)) } })
    for (const { slate, row, shown } of seen) {
      assert.equal(shown.svg, undefined)
      assert.deepEqual(shown, seen[0].shown)
      // (any one part of it beside the parts of an untouched one)
      for (const key of ['viewpoints', 'presentationData', 'svg']) assert.notDeepEqual(deckForReader({ ...first, [key]: row[key] }, started(slate))[key], row[key], key)
    }
  }
  // a note beside the quiz that had other words then, about it
  const { slate, row } = byPresent(ranking(3).untouched), told = { ...row, svg: row.svg.replace('The mill', 'Sow comes first') }
  assert.equal(deckForReader(told, slate).svg, undefined)
})

// (the slate once its quiz is taken off it, with a note that was beside it)
const without = (slate) => ({ ...slate, creative: null, nodes: [{ options: { id: 'n1', text: 'Notes from the mill', xPos: 0, yPos: 0, width: 200, height: 80 } }, { options: { id: 'n2', text: 'Bring flour', xPos: 300, yPos: 0, width: 200, height: 80 } }] })
test('a presentation made while a quiz stood on the slate plays the slate as it is now once the quiz is gone, whatever lay on it', () => {
  for (const [name, open] of Object.entries(KINDS)) {
    const first = open.cards.find((card) => card.laneId !== 'ranked'), boards = [open, ...(open.kind === 'axis' ? [applyResponse(open, { t: 'values', at: { [first.id]: open.axis.min ?? 0 } })] : [move(open, first.id, open.lanes.find(({ id }) => id !== first.laneId).id)])]
    const shown = boards.map((board) => { const { slate, row } = byPresent(board, true, 'The harbor'); return { slate, row, given: [undefined, ['main']].map((quizzes) => deckForReader({ ...row, ...(quizzes && { quizzes }) }, without(slate))) } })
    for (const { row, given } of shown) for (const one of given) {
      assert.deepEqual([one.svg, one.imageUrl, one.quizzes], [undefined, undefined, undefined], name)
      assert.ok(one.viewpoints.length && one.viewpoints.every(({ nodeIds }) => nodeIds.every((id) => /^n\d$/.test(id))), name)
      assert.deepEqual(one, shown[0].given[0], name)
      for (const { label } of open.cards) assert.ok(!JSON.stringify(one).includes(label), `${name}: ${label}`)
      assert.ok(row.svg)
    }
  }
})
// (what a presentation from before is kept with: planned on this server, its layout alone; in the library, with its copy of the slate)
test('so does one that kept only its layout, its drawing or its copy of the slate, also when other notes have a name of the quiz\'s by now', () => {
  for (const [name, open] of Object.entries(KINDS)) for (const before of [true, false]) {
    const { slate, row } = byPresent(open, before, 'The harbor'), { svg, presentationData, slateJSON = playerSlateCopy(drawnSlate(slate)), ...steps } = row, planned = plan(slate, before)
    const card = `card-${open.cards[0].id}`, bare = without(slate), named = { ...bare, nodes: [...bare.nodes, { options: { id: card, text: 'A note of its own', xPos: 600, yPos: 0, width: 200, height: 80 } }] }
    // (a top three without its rules is no board this server draws: that plan shows the notes beside it alone)
    const ofQuiz = /"(?:b\d+:)?card-/.test(JSON.stringify(planned.viewpoints))
    assert.equal(ofQuiz, !(before && name === 'a top three'), name)
    for (const [way, deck] of Object.entries({ layout: { ...steps, presentationData }, drawing: { ...steps, svg }, copy: { ...steps, slateJSON }, ...(ofQuiz && { planned: { ...steps, ...planned }, library: { ...steps, ...planned, slateJSON } }) })) for (const now of [bare, named]) {
      const shown = JSON.stringify(deckForReader(deck, now)).replaceAll('Mill Street', '') // (the slate's own name)
      for (const { label } of open.cards) assert.ok(!shown.includes(label), `${name}, ${before}, ${way}: ${label}`)
    }
    // a column or its caption alone says it too, whatever is laid on the slate under a lane's name since
    const lane = /"nodeId":"((?:b\d+:)?lane-[^"]+)"/.exec(JSON.stringify(presentationData))[1], relaid = { ...bare, nodes: [...bare.nodes, { options: { id: lane, text: 'A note of its own', xPos: 600, yPos: 0, width: 200, height: 80 } }] }
    for (const part of ['column', 'caption']) {
      const ofPart = new RegExp(`^(?:b\\d+:)?${part}-`), measured = { ...presentationData, nodes: presentationData.nodes.filter(({ nodeId }) => !ofPart.test(nodeId)) }, drawn = svg.replace(/<g data-node-id="([^"]*)"[^]*?<\/g>/g, (group, id) => (ofPart.test(id) ? '' : group))
      assert.notEqual(drawn, svg)
      for (const [way, deck] of Object.entries({ layout: { ...steps, presentationData: measured }, drawing: { ...steps, svg: drawn } })) {
        const shown = JSON.stringify(deckForReader(deck, relaid)).replaceAll('Mill Street', '')
        for (const { label } of open.cards) assert.ok(!shown.includes(label), `${name}, ${before}, ${way} without its ${part}s: ${label}`)
      }
    }
  }
})
test('a library copy whose steps name cards of a quiz that is gone by the names they have on the slate tells no answer', () => {
  // (its layout has each question on a board of its own, its copy of the slate the quiz on one)
  for (const [name, open] of Object.entries(KINDS)) {
    const { slate } = byPresent(open), [{ id, label }] = open.cards, steps = { _id: 'd', slateShareId: 'mill', name: 'The harbor', viewpoints: [{ nodeIds: [`card-${id}`], narrative: `${label} comes first` }] }, slateJSON = playerSlateCopy(drawnSlate(slate))
    for (const [way, deck] of Object.entries({ library: { ...steps, presentationData: presentedSlateLayout(slate), slateJSON }, copy: { ...steps, slateJSON } })) assert.ok(!JSON.stringify(deckForReader(deck, without(slate))).includes(label), `${name}, ${way}`)
  }
})
test('a presentation about the notes beside a team\'s board keeps its steps once that board is taken off', () => {
  const team = { version: 1, title: 'Retro', lanes: [{ id: 'good', label: 'Went well' }, { id: 'next', label: 'Next time' }], cards: [{ id: 'k1', label: 'Shipped it', laneId: 'good' }, { id: 'k2', label: 'Test sooner', laneId: 'next' }] }, slate = onSlate(team)
  const own = { _id: 'd', slateShareId: 'mill', name: 'The mill', viewpoints: [{ nodeIds: ['p'], narrative: 'Where it all began' }], slateJSON: playerSlateCopy(drawnSlate(slate)) }
  assert.match(own.slateJSON, /column-good/)
  assert.equal(deckForReader(own, { ...slate, creative: null }), own)
  // (and so does one about a note an agent called "card-1", taken off since along with another board than such a name speaks of)
  const copied = JSON.stringify({ options: {}, nodes: ['p', 'card-1', 'b2:column-good', 'b2:lane-good', 'b2:card-k1'].map((id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 200, height: 80 } })) })
  for (const [id, given] of [['p', true], ['card-1', true], ['b2:card-k1', false]]) {
    const about = { _id: 'd', slateShareId: 'mill', name: 'The mill', viewpoints: [{ nodeIds: [id], narrative: 'Where it all began' }], slateJSON: copied }
    assert.equal(deckForReader(about, { ...slate, creative: null }) === about, given, id)
  }
})
test('a presentation from before, of a quiz whose board another board took since: it plays the slate as it is now; any other board\'s stays', () => {
  const { slate, row } = byPresent(move(ranking(0).untouched, 'sow', 'ranked'), true, 'The harbor')
  const team = { version: 1, title: 'Retro', lanes: [{ id: 'good', label: 'Went well' }], cards: [{ id: 'k1', label: 'Shipped it', laneId: 'good' }] }
  const taken = (workshop) => ({ ...slate, creative: { ...slate.creative, model: { ...slate.creative.model, workshop } } })
  const shown = deckForReader(row, taken(team))
  assert.equal(shown.svg, undefined)
  for (const { label } of ranking(0).untouched.cards) assert.ok(!JSON.stringify(shown).includes(label), label)
  // and where one of its cards, or every one, lies on the slate as a note under the same name
  const cards = ranking(0).untouched.cards.map(({ id }, k) => note(`card-${id}`, 'A note', 60 + k * 220, 2600))
  for (const lying of [cards.slice(0, 1), cards]) {
    const now = taken(team), beside = { ...now, nodes: [...now.nodes, ...lying] }, one = deckForReader(row, beside)
    assert.equal(one.svg, undefined, `${lying.length} of its cards`)
    for (const { label } of ranking(0).untouched.cards) assert.ok(!JSON.stringify(one).includes(label), label)
  }
  assert.equal(deckForReader(row, { ...without(slate), nodes: [...without(slate).nodes, ...cards.slice(0, 1)] }).svg, undefined, 'the quiz is gone, one card is a note')
  // the quiz with one more question, or a card of it still there, is the same quiz: it is shown as everybody starts it
  assert.ok(JSON.stringify(deckForReader(row, started(slate))).includes('Sow'))
  // a retro whose every card was written anew keeps the presentation of last month's
  const retro = { _id: 'r', slateShareId: 'mill', name: 'Retro', viewpoints: [{ layout: 'group', nodeIds: ['lane-good', 'card-k1'], narrative: 'March' }], svg: '<svg><g data-node-id="lane-good"></g><g data-node-id="card-k1"></g></svg>' }
  const april = taken({ ...team, cards: [{ id: 'k9', label: 'New hire', laneId: 'good' }] })
  assert.equal(deckForReader(retro, april), retro)
})
test('a presentation of a board without a right answer stays as it was published when the board is taken off; so does one published after the quiz was gone', () => {
  const { slate, row } = byPresent(ranking(3).untouched, true)
  const team = { ...row, quizzes: [] }
  assert.equal(deckForReader(team, without(slate)), team)
  const plain = { ...row, viewpoints: [{ layout: 'group', nodeIds: ['n1'], narrative: 'Hello' }], svg: '<svg><g data-node-id="n1"></g></svg>', presentationData: undefined }
  assert.equal(deckForReader(plain, without(slate)), plain, 'one that never had a board')
  // nor had one whose own notes are only called as a board's are (the library's NIST CSF 2.0)
  const own = [note('card-gv', 'Govern', 60, 2600), note('lane-gv', 'The wheel', 400, 2600)], named = { ...plain, viewpoints: [{ layout: 'group', nodeIds: ['card-gv', 'lane-gv'], narrative: 'Govern' }], svg: '<svg><g data-node-id="card-gv"></g></svg>' }
  assert.equal(deckForReader(named, { ...without(slate), nodes: [...without(slate).nodes, ...own] }), named)
})
