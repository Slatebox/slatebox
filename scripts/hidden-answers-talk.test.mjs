// A talk planned on the server (Present, presentations.create) from a slate whose boards still hide notes: neither the plan
// nor what the agent is sent has a word of them, whatever the page sent. A style worn by the slate copies none of them either.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/hidden-answers-talk.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { drawnWithout, forgetting, wordsOnTheirLines } from '../web/app/imports/ui/components/presentations/untold.mjs'
import { quotingArt, waitingNotes, withoutWaitingNotes } from '../web/app/imports/api/common/waiting-notes.mjs'
import { answersIn } from '../web/app/imports/api/common/answer-words.mjs'
import { STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { slateLayout, storedSlateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { deckRecord, wearDeckOnSlate } from '../web/app/server/methods/presentationDeck.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { decksWithoutHidden, stillShows } from '../web/app/server/methods/hidden-decks.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { courseSlateDoc } from '../web/app/server/learn/course-publish.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { createPresentationFor, decksAsHiddenNow } = await import('../web/app/server/methods/presentations.js')
const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')

const ANSWER = 'Quokka sales tripled after the merger'
const says = (value) => /quokka/i.test(JSON.stringify(value) ?? '')
const card = (id, laneId) => ({ id, label: id, laneId })
const board = (at) => ({
  version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [card('chip', at)],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] },
})
const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
const nodes = () => [note('intro', 'Your turn', 0, 0), note('two', 'Second', 300, 0), note('three', 'Third', 600, 0), note('answer', ANSWER, 300, 700)]
// the board that hides it: the slate's first, or a further one
const PLACES = { first: (at) => ({ creative: { revision: 1, model: { kind: 'workshop', workshop: board(at) } } }), further: (at) => ({ boards: { b2: { model: { kind: 'workshop', workshop: board(at) }, origin: { x: 0, y: 5000 } } } }) }

// a layout as the page's engine makes it: a style's captions are notes of their own in it
const caption = (id, text) => ({ options: { id, text } })
const withCaptions = (layout, added) => ({ ...layout, nodes: [...layout.nodes, ...added.map(({ options }) => ({ nodeId: options.id, description: options.text, metrics: { rotation: 0, bbox: { x: 0, y: 0, width: 100, height: 50 } }, childrenNodes: [] }))] })

const { db } = meteor
const store = async (slate) => { await db.slates.deleteMany({}); await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', options: { name: 'Plan', isPrivate: true }, nodes: nodes(), ...slate }) }
beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
})

for (const [which, held] of Object.entries(PLACES)) test(`a talk made on the server says nothing of a note its ${which} board still hides, and all of it once it is answered`, async () => {
  for (const [at, told] of [['tray', false], ['yes', true]]) {
    await store(held(at))
    const made = await createPresentationFor({ userId: 'own', shareId: 'planShare' })
    assert.ok(made.row.viewpoints.length > 1, JSON.stringify(made).slice(0, 300))
    assert.equal(says(made.row), told, `${at}: the deck`)
    assert.equal(says(await db.slatePresentations.find({}).toArray()), told, `${at}: as it is stored`)
    await db.slatePresentations.deleteMany({})
    // Present sends its own layout, from a page that may not know yet that the note is hidden
    const planned = await meteor.call('presentations.analyze', { userId: 'own' }, { slate: { shareId: 'planShare', name: 'Plan' }, presentationData: JSON.stringify(slateLayout({ options: {}, nodes: nodes() }).layout) })
    assert.ok(planned.viewpoints.length > 1)
    assert.equal(says(planned), told, `${at}: Present's plan`)
    assert.equal(says(await db.slatePresentations.find({}).toArray()), told, `${at}: Present's plan as it is stored`)
    await db.slatePresentations.deleteMany({})
    // (a style's caption in that layout says the note's words too, whether or not the slate still wears the style)
    const quoted = await meteor.call('presentations.analyze', { userId: 'own' }, { slate: { shareId: 'planShare', name: 'Plan' }, presentationData: JSON.stringify(withCaptions(slateLayout({ options: {}, nodes: nodes().filter(({ options }) => options.id !== 'answer') }).layout, [caption('sb-stage-3-quote', ANSWER)])) })
    if (!told) assert.deepEqual([says(quoted), says(await db.slatePresentations.find({}).toArray())], [false, false], 'a plan from a layout with a caption, and as it is stored')
    await db.slatePresentations.deleteMany({})
  }
})

// the publish dialog's yes: every line it asked about, left empty
const leftEmpty = async (send) => { try { return await send(null) } catch (error) { if (error?.error !== 'lines-left-out') throw error; return send(error.details.lines.map(({ line }) => ({ line, text: '' }))) } }
test('a style worn by a slate writes a hidden note on none of the notes it adds, and leaves the note itself as it was', () => {
  for (const [which, held] of Object.entries(PLACES)) for (const [at, told] of [['tray', false], ['yes', true]]) {
    const slate = { shareId: 'planShare', options: { name: 'Plan' }, nodes: nodes(), ...held(at) }, layout = storedSlateLayout(slate)
    const row = { name: 'Plan', presentationData: layout, ...deckRecord({ layout, name: 'Plan', style: { id: 'editorial' } }) }
    const worn = wearDeckOnSlate(slate, row, { id: 'editorial' }), own = worn.slate.nodes.find(({ options }) => options.id === 'answer')
    const added = worn.slate.nodes.filter(({ options }) => options.styleRole && options.text)
    assert.ok(added.length > 1, 'the style adds words of its own')
    assert.equal(says(added), told, `${which} ${at}: on the slate`)
    assert.equal(says([worn.deck, worn.direction, worn.change]), told, `${which} ${at}: in the deck`)
    assert.equal(own.options.text, ANSWER)
  }
  // Present, in the browser: with the notes the page knows to be hidden
  const plain = { options: { name: 'Plan' }, nodes: nodes() }, others = ({ slate }) => slate.nodes.filter(({ options }) => options.id !== 'answer')
  assert.equal(says(others(wearStyle(plain, 'editorial', { name: 'Plan' }))), true)
  assert.equal(says(others(wearStyle(plain, 'editorial', { name: 'Plan', hidden: new Set(['answer']) }))), false)
})

test('every library course whose boards hide notes: their places are planned, never their words', () => {
  let seen = 0
  for (const entry of LIBRARY_COURSES) for (const part of compiledCourse(entry).slates) {
    const slate = courseSlateDoc(part, { ids: { slateId: 'c', shareId: 'c' }, itemId: 'i', version: 1, now: 0, applyPlan: applyPlanToJSON }), hidden = waitingNotes(slate)
    if (!hidden.size) continue
    seen += 1
    for (const { options } of slate.nodes) if (hidden.has(options.id)) options.text = ANSWER
    assert.ok(says(slateLayout(slate).layout), `${entry.slug}: the slate has them`)
    const layout = storedSlateLayout(slate), ids = new Set(), go = (list) => { for (const node of list) { ids.add(node.nodeId); go(node.childrenNodes) } }
    go(layout.nodes)
    assert.ok(!says(layout), entry.slug)
    assert.ok([...hidden].filter((id) => slate.nodes.some(({ options }) => options.id === id)).every((id) => ids.has(id)), `${entry.slug}: places`)
  }
  assert.ok(seen >= 18, `${seen} slates`)
})

// (from a page that does not know yet that the board was cleared: with the note, and its picture)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 40"><defs><pattern id="p1" width="1" height="1"><image xlink:href="https://example.com/quokka.png" width="1" height="1"/></pattern><pattern id="p2" width="1" height="1"><image xlink:href="https://example.com/seen.png" width="1" height="1"/></pattern></defs><g data-node-id="answer"><g><rect width="9" height="9" fill="url(#p1)"/></g><text>${ANSWER}</text></g><g data-node-id="two"><rect width="100" height="40" fill="url(#p2)"/><text>Second</text></g></svg>`
const layoutAt = (held) => JSON.parse(JSON.stringify(storedSlateLayout({ options: {}, nodes: nodes(), ...held })))
const tells = (value) => /quokka|tripled|merger/i.test(JSON.stringify(value) ?? '')
for (const [which, held] of Object.entries(PLACES)) test(`a talk made while its ${which} board was answered, and kept: once the board is cleared, neither who opens it nor who visits it is told`, async () => {
  const byHand = { automatic: false, viewpointsManuallyChanged: { deleted: [], updated: [{ nodeIds: ['answer'], duration: 4000, narrative: ANSWER }] } }
  for (const [made, change] of [['by an agent', { automatic: false }], ['changed by hand', byHand]]) for (const [at, told] of [['tray', false], ['yes', true]]) {
    const label = `${made}, ${at}`
    await store(held('yes'))
    await createPresentationFor({ userId: 'own', shareId: 'planShare' })
    const row = await db.slatePresentations.findOne({})
    // (an overview in the planner's own words, a name after the note, and a line that is nobody's secret)
    const viewpoints = row.viewpoints.map((one, i) => (i === 0 ? { ...one, nodeIds: ['intro', 'two', 'answer'], layout: 'overview', narrative: 'It tripled!' } : one)).concat({ nodeIds: ['two'], narrative: 'Second, in our own words', duration: 3000 })
    await db.slatePresentations.updateMany({}, { $set: { ...change, viewpoints, name: ANSWER, description: `About ${ANSWER}`, slateJSON: JSON.stringify({ nodes: nodes() }) } })
    assert.ok(tells(await db.slatePresentations.findOne({})))
    await store(held(at))
    const sent = { slate: { shareId: 'planShare', name: 'Plan' } }
    const loaded = await meteor.call('presentations.load', { userId: 'own' }, sent)
    assert.equal(tells(loaded), told, `${label}: as it is opened: ${JSON.stringify(loaded).slice(0, 400)}`)
    assert.match(JSON.stringify(loaded.viewpoints), /Second, in our own words/, label)
    assert.deepEqual(loaded.viewpoints.map((one) => one.nodeIds), viewpoints.map((one) => one.nodeIds), `${label}: the same steps`)
    const list = await meteor.call('presentations.forPlayer', { userId: 'own' }, { slateShareId: 'planShare' })
    assert.equal(tells(list), told, `${label}: the list of versions: ${JSON.stringify(list).match(/.{80}(?:quokka|tripled|merger).{40}/i)?.[0]}`)
    assert.equal(tells(await meteor.call('presentations.forPlayer', { userId: 'own' }, { slateShareId: 'planShare', asPublished: true, forPlayback: true })), told, `${label}: played before it is published`)
    assert.equal(tells(await decksAsHiddenNow([await db.slatePresentations.findOne({}), null])), told, `${label}: as an agent reads it`)
    // published by a page that still has what it was planned with
    await leftEmpty((leftOut) => meteor.call('presentations.publish', { userId: 'own' }, { slateShareId: 'planShare', version: row.version, svg, rawSVG: '', presentationData: layoutAt(held('yes')), viewpoints, direction: row.direction, style: row.style,
      manualViewpointChanges: change.viewpointsManuallyChanged, leftOut }))
    const out = await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })
    assert.ok(out.presentation?.isPublished, label)
    assert.equal(tells(out), told, `${label}: as it is published: ${JSON.stringify(out).match(/.{80}(?:quokka|tripled|merger).{40}/i)?.[0]}`)
    assert.match(JSON.stringify(out.presentation.viewpoints), /Second, in our own words/, label)
    if (told) assert.equal(out.presentation.name, ANSWER)
    assert.match(out.presentation.svg, /data-node-id="two"[\s\S]*Second/, `${label}: the other notes are drawn`)
    assert.match(out.presentation.svg, /seen\.png/, `${label}: with their pictures`)
    await db.slatePresentations.deleteMany({})
  }
})

test('what a deck forgets are lines that are read, never a color, a font or a size', () => {
  const stored = [note('two', 'Second', 0, 0), note('answer', '42 people display it', 0, 200)], hidden = new Set(['answer'])
  const deck = { font: 'Playfair Display, serif', fill: 'rgba(42, 0, 0, 1)', viewBox: '0 0 42 42', art: '<path d="M 42 0 L 1 1"/>', at: new Date(0),
    steps: [{ nodeIds: ['two'], caption: 'All 42 of them', number: '42', duration: 42 }, { nodeIds: ['answer'], detailLine: '42 people display it' }, { nodeIds: ['two'], caption: 'Second, as said' }, { nodeIds: ['answer'], caption: 'Now, what do you think?' }] }
  assert.deepEqual(forgetting(stored, hidden)(deck), { ...deck, steps: [{ nodeIds: ['two'], caption: '', number: '', duration: 42 }, { nodeIds: ['answer'], detailLine: '' }, deck.steps[2], deck.steps[3]] })
  // and its words as they were when it was planned
  assert.equal(forgetting(stored, hidden, [{ nodes: [{ nodeId: 'answer', description: 'Paris' }] }])({ caption: 'So: Paris!' }).caption, '')
  assert.equal(forgetting(stored, hidden).told('[{"text":"then: 42 people"}]'), true); assert.equal(forgetting(stored, hidden).told('[{"text":"Second, shorter please"}]'), false)
})

test('a line gives an answer away by the note\'s own words that nobody sees elsewhere, never by a word everybody uses', () => {
  const GIVES = [['It is Paris', 'So, then: Paris!'], ['It is Paris', 'PARIS'], ['Rome', 'All roads lead to Rome.'], ['Mia', 'Mia, of course'], ['Oslo', 'Oslo?'], ['Churn', 'Churn is what hurt'], ['It was a bug', 'A bug!'], ['Ответ: Париж', 'Это Париж'], ['答案是巴黎', '是巴黎！'], ['We won it', 'And we won it'],
    ['Churn fell to 5% in May', '5% now'], ['5%', 'Only 5 percent'], ['We lost 9 of our users', '9 gone'], ['$3.5M in new revenue', 'It made 3.5m'], ['Founded in 1871 by three brothers from the north of Sweden', 'Since 1871'], ['1,200 people', '1200 came'],
    ['Quokka sales tripled after the merger', 'Quokka sales tripled aft…'], ['Quokka sales tripled after the merger', 'What the merg… did'], ['People', 'The answer: people'], ['No', 'No!']]
  for (const [hidden, line] of GIVES) assert.equal(answersIn([hidden], ['Your turn', 'Second'])(line), true, `${hidden} | ${line}`)
  const LONG = 'Because people should always check the budget before Monday'
  const KEEPS = [[LONG, 'Where people start'], [LONG, 'Look here before we go on'], [LONG, 'This should feel familiar'], ['It is Paris', 'What is it?'], ['It is Paris', 'Parisian streets are another story'], ['Churn fell to 5% in May', '5 ways to begin'], ['Meet the 2 teams who ran the pilot last spring', 'The story of this slate, in 2 parts.'], ['答案是巴黎', '答案是什么？']]
  for (const [hidden, line] of KEEPS) assert.equal(answersIn([hidden], ['Your turn'])(line), false, `${hidden} | ${line}`)
  assert.equal(answersIn([LONG], [])('Mind the budget'), true)
  // said by a note in sight too: no secret
  assert.equal(answersIn(['It is Paris'], ['Paris or Rome?'])('So, then: Paris!'), false); assert.equal(answersIn(['5%'], ['From 5% to 9%'])('5% now'), false)
  assert.equal(answersIn([], ['x'])('anything'), false); assert.equal(answersIn(['  '], [])(''), false)
})

for (const [answer, gone] of [['Churn fell to 5% in May', /5%/], ['We lost 9 of our users', /^9\b/], ['$3.5M in new revenue', /3\.5/], ['Only 7 of the many people we asked last year said they would come back', /^7\b/]]) test(`every style's own words and numbers out of "${answer}" go with the note`, () => {
  let written = 0
  for (const id of STYLE_IDS) {
    const slate = { shareId: 's', options: { name: 'Plan' }, nodes: [note('intro', 'Your turn', 0, 0), note('two', 'Second', 300, 0), note('three', 'Third', 600, 0), note('answer', answer, 300, 700)], ...PLACES.first('yes') }, layout = storedSlateLayout(slate)
    const { slate: worn } = wearDeckOnSlate(slate, { name: 'Plan', presentationData: layout, ...deckRecord({ layout, name: 'Plan', style: { id } }) }, { id })
    const cleared = { ...worn, ...PLACES.first('tray') }, art = (nodes) => nodes.filter(({ options }) => options.styleRole && gone.test(String(options.text ?? '')))
    written += art(worn.nodes).length
    assert.deepEqual(art(withoutWaitingNotes(cleared, cleared).nodes).map(({ options }) => options.text), [], id)
    assert.ok(withoutWaitingNotes(cleared, cleared).nodes.some(({ options }) => options.styleRole) || !worn.nodes.some(({ options }) => options.styleRole), `${id}: the rest of the style stays`)
  }
  assert.ok(written, 'a style wrote it')
})

test('the lines that end on such a note go out of a drawing with their words, and every other line stays', async () => {
  const { plainDeckDrawing } = await import('../web/app/server/common/plain-stored.mjs')
  // as the engine draws them (Connector.ts, svg.connectable.js): the path, one for the pointer, a plate and the words
  const words = (text) => `<rect width="34" height="19" fill="#ffffff" fill-opacity="0.85" pointer-events="none" rx="3" ry="3" x="2" y="4"/><text font-size="13" text-anchor="middle" pointer-events="none" x="2" y="5"><tspan dy="0" x="2">${text}</tspan></text>`
  const line = (from, to, text, hit = '') => `<path d="M0 0L9 9" fill="none" marker-end="url(#m)" data-connection-id="${from}-&gt;${to}" data-source-node-id="${from}" data-target-node-id="${to}"/>${hit}${text ? words(text) : ''}`
  const note = (id) => `<g data-node-id="${id}"><rect width="9" height="9"/><text>${id}</text></g>`
  const pointer = '<path d="M0 0L9 9" stroke="transparent"/>'
  const seen = [line('a', 'b', 'plain'), line('b', 'a', ''), line('a', 'c', 'yes')], shown = `${words('shared')}${note('a')}${note('b')}${note('c')}`
  const own = [line('a', 'h', 'out', pointer), line('h', 'b', 'back &amp; forth'), line('h', 'c', '')]
  // (words written after the line was drawn stand at the end, away from it)
  const late = words('written <tspan>later</tspan>')
  const draw = (lines, rest) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><g>${lines.join('')}${rest}</g></svg>`
  const whole = plainDeckDrawing(draw([seen[0], own[0], seen[1], own[1], own[2], seen[2]], late + shown + note('h')))
  const ends = (label, childId, parentId = 'a') => ({ label, parentId, childId })
  const nodes = [{ options: { id: 'a' }, relationships: { associations: [ends('plain', 'b'), ends('out', 'h'), ends('written later', 'h'), ends('shared', 'h'), ends('shared', 'c')] } }, { options: { id: 'h' }, relationships: { associations: [ends('back & forth', 'b', 'h')] } }]
  const hidden = new Set(['h']), said = wordsOnTheirLines(nodes, hidden)
  assert.deepEqual([...said].sort(), ['back & forth', 'out', 'written later'], 'words a line in sight says too are no secret')
  assert.equal(drawnWithout(whole, hidden, said), plainDeckDrawing(draw(seen, shown)))
  assert.equal(drawnWithout(whole, new Set(['z']), new Set()), whole)
})

test('a drawing without some notes keeps every other part as it was', () => {
  const drawn = `<svg><g data-node-id="a&amp;b"><g/><g><path d="M0 0"/></g></g><g data-node-id="c" title="x > y"><text>one</text></g><g data-node-id="a&amp;b"/><text>end</text></svg>`
  assert.equal(drawnWithout(drawn, new Set(['a&b'])), '<svg><g data-node-id="c" title="x > y"><text>one</text></g><text>end</text></svg>')
  assert.equal(drawnWithout(drawn, new Set(['z'])), drawn)
  assert.equal(drawnWithout(null, new Set(['z'])), null)
  // a picture whose id begins another's
  const two = '<svg><defs><pattern id="Pattern1002"><image href="hidden.png"/></pattern><pattern id="Pattern10021"><image href="seen.png"/></pattern></defs><g data-node-id="h"><rect fill="url(#Pattern1002)"/></g><g data-node-id="v"><rect fill="url(&quot;#Pattern10021&quot;)"/></g></svg>'
  const left = drawnWithout(two, new Set(['h'])); assert.doesNotMatch(left, /hidden\.png/); assert.match(left, /seen\.png/); assert.equal(drawnWithout(two, new Set(['z'])), two)
})

test('a style put on while the board was answered: what it wrote out of the note is in no copy or drawing once the board is cleared', async () => {
  for (const [which, held] of Object.entries(PLACES)) for (const [at, told] of [['tray', false], ['yes', true]]) {
    const label = `${which}, ${at}`
    await store(held('yes'))
    await createPresentationFor({ userId: 'own', shareId: 'planShare' })
    const layout = layoutAt({}) // (the notes as they are stored: a board's own columns come with the page's copy)
    await db.slatePresentations.updateMany({}, { $set: { name: 'Plan', presentationData: layout, ...deckRecord({ layout, name: 'Plan', style: { id: 'editorial' } }) } })
    const row = await db.slatePresentations.findOne({}), slate = await db.slates.findOne({})
    const worn = wearDeckOnSlate(slate, row, { id: 'editorial' }), added = worn.slate.nodes.filter(({ options }) => options.styleRole && says(options.text))
    assert.ok(added.length, 'the style wrote the note out')
    const cleared = { ...worn.slate, creative: undefined, boards: undefined, ...held(at) }
    const seen = withoutWaitingNotes(cleared, cleared)
    assert.equal(says(seen.nodes), told, `${label}: a copy`)
    if (!told) assert.equal(seen.waiting, 1, 'one note waits, whatever the style wrote')
    assert.ok(seen.nodes.some(({ options }) => options.styleRole), 'the rest of the style stays')
    await db.slatePresentations.updateMany({}, { $set: { deck: worn.deck, direction: worn.direction } })
    assert.ok(says([worn.deck, worn.direction]), 'and its steps say it')
    await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: worn.slate.nodes, options: worn.slate.options, ...held(at) } })
    const drawn = svg.replace('</svg>', `<g data-node-id="${added[0].options.id}"><text>${ANSWER}</text></g></svg>`)
    await leftEmpty((leftOut) => meteor.call('presentations.publish', { userId: 'own' }, { slateShareId: 'planShare', version: row.version, svg: drawn, rawSVG: '', presentationData: withCaptions(layout, added), viewpoints: row.viewpoints, direction: worn.direction, style: { id: 'editorial' }, leftOut }))
    const out = await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })
    assert.ok(out.presentation?.slateJSON, `${label}: the player has its copy`)
    if (worn.deck?.version === 5) assert.ok(out.presentation.deck, `${label}: and its deck`)
    assert.equal(tells(out), told, `${label}: ${JSON.stringify(out).match(/.{80}(?:quokka|tripled|merger).{40}/i)?.[0]}`)
    // published while it was answered, and the board cleared since, with the style taken off or its captions written anew: whoever
    // reads the deck gets none of it, and the notice says that the published one still shows it
    if (told) for (const more of [[], added.map(({ options }) => ({ options: { ...options, text: 'Something else' } }))]) {
      const stored = await db.slatePresentations.findOne({}), kept = { ...stored, presentationData: typeof stored.presentationData === 'string' ? JSON.parse(stored.presentationData) : stored.presentationData }, now = { ...held('tray'), nodes: [...nodes(), ...more] }
      assert.ok(tells(kept.presentationData))
      assert.equal(tells(decksWithoutHidden([kept], now)[0].presentationData), false, `${label}, cleared since`)
      const captions = { ...kept.presentationData, nodes: kept.presentationData.nodes.map((one) => (one.nodeId === 'answer' ? { ...one, description: '' } : one)) }
      assert.deepEqual([kept.presentationData, captions, { nodes: [] }].map((presentationData) => stillShows({ presentationData }, now)), [true, true, false], 'the notice')
    }
    await db.slatePresentations.deleteMany({})
  }
  const art = (id, text) => ({ options: { id, text, styleRole: 'caption' } }), hidden = new Set(['h'])
  const all = [{ options: { id: 'h', text: '<b>Sales</b> of the year grew 42%' } }, { options: { id: 'v', text: 'Plans of the year' } }, art('a', 'Our sales of the year'), art('b', 'Plans of the year'), art('c', '42%'), art('d', '01'), art('e', 'strong work')]
  assert.deepEqual([...quotingArt(all, hidden)], ['a', 'c'])
})
