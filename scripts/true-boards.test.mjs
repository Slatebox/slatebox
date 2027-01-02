// A board as every picture and file of it shows it (server/actions/slate-view.mjs drawnSlate): PNG, SVG, PDF, a deck, show_slate, an agent's
// own look, a link's picture. A plan, a tree, a budget or a timeline is drawn as its canvas draws it, not as a list of its columns.
//   1. what is in the picture beyond the board's cards is what the canvas paints for everybody: its name and question, its line, days and sums
//   2. what a board keeps back is in none of them: a note that waits, a line to it, what a style wrote out of it, a quiz's explanation
//   3. a quiz behind a shared link lies untried
//   4. every board of the catalog is drawn whole, alone, beside notes, beside another board, empty and full
// Run: node --import ./scripts/one-engine.mjs --test scripts/true-boards.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catalog } from 'slateboxjs/catalog'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { kitFor } from 'slateboxjs/boards'
import { drawnSlate, slateForFile } from '../web/app/server/actions/slate-view.mjs'
import { diagramFile, makeSlateFile } from '../web/app/server/actions/slate-export.mjs'
import { drawnDocument } from '../web/app/server/common/drawn-document.mjs'
import { layoutOf } from '../web/app/server/common/slate-export-svg.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { builtinContent } from '../web/app/server/library/builtins.mjs'
import { slateOfContent } from '../web/app/server/library/slate-og.mjs'
import { createSlateSight } from '../web/app/server/mcp/slate-sight.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'
import { versionContent } from '../web/app/server/shared-links/versions.mjs'
import { componentSet } from '../web/app/imports/api/common/component-add.mjs'
import { boardsStyle } from '../web/app/imports/api/common/workshop-look.mjs'
import { slateBoards } from '../web/app/imports/api/common/slate-boards.mjs'
import { slatePreview } from '../web/app/imports/api/common/slate-preview.mjs'
import { KIT_BOARD_KINDS } from '../web/app/imports/api/common/workshop-phone-view.mjs'

const slateOf = (workshop, nodes = []) => ({ options: { name: 'Plan', workshopOrigin: { x: 0, y: 0 } }, nodes, shareId: 'abc', ...componentSet(workshop, { x: 0, y: 0 }) })
const boards = catalog.map((entry) => ({ id: entry.id, workshop: builtinContent(entry).workshop })).filter(({ workshop }) => workshop)
const withKit = boards.filter(({ workshop }) => KIT_BOARD_KINDS.includes(workshop.kind))
const leaves = (value, path = []) => (value && typeof value === 'object' ? Object.entries(value).flatMap(([key, one]) => leaves(one, [...path, key])) : [[path, value]])
const put = (board, path, value) => { const next = structuredClone(board); let at = next; for (const key of path.slice(0, -1)) at = at[key]; at[path.at(-1)] = value; return next }
const words = ({ nodes }) => JSON.stringify(nodes)

// What a kit paints for everybody on the canvas, that columns and cards do not say.
const PAINTED = ['title', 'launch.name', 'hiring.currency', 'callout.text', 'callout.kicker', 'axis.labels.*', 'axis.anchors.*.label']

test('beyond its cards a picture says only what the canvas paints for everybody', () => {
  const beyond = new Set(), tried = new Set()
  for (const { workshop } of boards) {
    const board = structuredClone(workshop)
    for (const rule of board.behaviour?.rules ?? []) rule.set = { by: 'Ada', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }
    for (const [path, value] of leaves(board)) {
      if (typeof value !== 'string') continue
      const next = put(board, path, 'zqxxxk')
      try { validateWorkshop(next) } catch { continue }
      const field = path.map((key) => (/^\d+$/.test(key) ? '*' : key)).join('.')
      tried.add(field)
      if (words(drawnSlate(slateOf(next))).includes('zqxxxk') && !words(slatePreview(slateOf(next))).includes('zqxxxk')) beyond.add(field)
    }
  }
  assert.ok(tried.has('behaviour.rules.*.set.by') && tried.has('cards.*.label'), [...tried].join(' '))
  assert.deepEqual([...beyond].filter((field) => !PAINTED.includes(field)), [])
})

const rule = (id, kind, more) => ({ id, kind, on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, ...more })
const years = { version: 1, kind: 'axis', title: 'When was it?', callout: { kicker: 'Place it', text: 'Put each launch on its year.' }, axis: { scale: 'linear', min: 2008, max: 2018, unit: 'year', tick: 1, mode: 'place' },
  lanes: [{ id: 'line', label: 'Timeline' }, { id: 'tray', label: 'To place' }], cards: [{ id: 'a', label: 'First launch', laneId: 'tray' }, { id: 'b', label: 'Second launch', laneId: 'tray' }],
  behaviour: { version: 1, rev: 1, rules: [rule('q', 'answer', { questions: [{ qid: 'q1', type: 'place', keyRef: 'keyzebra', explain: 'The giraffe explains it' }] }), rule('r', 'reveal', { after: 'answer', notes: ['answer'] })] } }
const line = (id, childId, text) => ({ id, childId, label: text, text, lineColor: '#333', lineWidth: 2 })
const note = (id, text, xPos, yPos, more = {}, lines = []) => ({ options: { id, text, xPos, yPos, width: 200, height: 80, ...more }, relationships: { associations: lines.map((one) => ({ parentId: id, ...one })) } })
const beside = () => [note('intro', 'Your turn', 0, 900, {}, [line('l1', 'answer', 'zanzibar line')]), note('answer', 'Quokka sales tripled after the merger', 300, 900), note('cap', 'So sales tripled after the merger', 0, 1100, { styleRole: 'caption' })]
// (an SVG has its words as outlines: which of these notes are in it)
const inSvg = async (slate, ids) => { const svg = Buffer.from((await makeSlateFile(slate, { format: 'svg' })).bytes).toString('utf8'); return ids.filter((id) => svg.includes(`data-note="${id}"`)) }
const KEPT = /quokka|zanzibar|tripled|giraffe|keyzebra/i

test('a timeline that keeps a note back until it is answered keeps it back in every picture, file and link', async () => {
  validateWorkshop(years)
  const slate = slateOf(years, beside())
  assert.match(words(slate), KEPT, 'the slate itself has them')
  // (the drawing is a copy of the slate, its lines with it: what goes out is made of its notes, and of a line only between two of them)
  const notes = (drawn) => drawn.nodes.map(({ options }) => options), made = { drawn: notes(drawnSlate(slate)), file: notes(slateForFile(slate)), view: await slateViewModel(drawnSlate(slate), {}), link: await versionContent({ slate }) }
  for (const [what, one] of Object.entries(made)) { assert.doesNotMatch(JSON.stringify(one), KEPT, what); assert.match(JSON.stringify(one), /Put each launch on its year/, `${what}: the board as the canvas has it`) }
  assert.equal(drawnSlate(slate).waiting, 1)
  assert.deepEqual(await inSvg(slate, ['intro', 'answer', 'cap']), ['intro'])
  for (const format of ['drawio', 'excalidraw']) assert.doesNotMatch(Buffer.from(diagramFile(slate, format).bytes).toString('utf8'), KEPT, format)
})

test('words a style wrote are judged by the notes, not by the numbers on a board\'s line', async () => {
  for (const board of [years, ...['estimate', 'spectrum'].map((id) => boards.find((one) => one.id === id).workshop)]) {
    const workshop = { ...board, behaviour: { ...years.behaviour, rules: [...(board.behaviour?.rules ?? []).filter(({ kind }) => !['answer', 'reveal'].includes(kind)), ...(board.axis.mode === 'spectrum' ? [] : [rule('q', 'answer', { questions: [{ qid: 'q1', type: board.axis.mode, keyRef: 'k' }] })]), rule('r', 'reveal', { after: 'answer', notes: ['answer'] })] } }
    validateWorkshop(workshop)
    const numbers = drawnSlate(slateOf(workshop)).nodes.filter(({ options }) => options.id.startsWith('layer-text') && /^\d+\w?$/.test(options.text)).map(({ options }) => options.text), number = numbers.at(3)
    assert.ok(numbers.length > 4, board.kind)
    const slate = slateOf(workshop, [note('answer', `It was ${number}`, 300, 900), note('cap', `So ${number} it is`, 0, 1100, { styleRole: 'caption' }), note('plain', 'So far so good', 0, 1300, { styleRole: 'caption' }), note('own', 'Your turn', 300, 1300)])
    const made = { drawn: drawnSlate(slate).nodes, view: slateViewModel(drawnSlate(slate)).nodes, phone: drawnDocument(slate).nodes, ...Object.fromEntries(['drawio', 'excalidraw'].map((format) => [format, Buffer.from(diagramFile(slate, format).bytes).toString('utf8')])) }
    for (const [what, one] of Object.entries(made)) { const said = JSON.stringify(one); assert.doesNotMatch(said, /it is|It was/, what); assert.match(said, /Your turn/, what); if (typeof one !== 'string') assert.match(said, /So far so good/, what) }
    assert.deepEqual(await inSvg(slate, ['answer', 'cap', 'plain']), ['plain'])
  }
})

test('behind a shared link its chips lie as somebody finds them who comes to it', async () => {
  const placed = slateOf({ ...years, cards: years.cards.map((card, i) => ({ ...card, laneId: 'line', at: 2010 + i * 4 })) })
  const at = (nodes, id) => { const { xPos, yPos } = nodes.find((one) => one.options.id === id).options; return [xPos, yPos] }
  const untried = drawnSlate(slateOf(years)).nodes, { slate } = await versionContent({ slate: placed }), shared = JSON.parse(slate).nodes
  assert.notDeepEqual(at(drawnSlate(placed).nodes, 'card-a'), at(untried, 'card-a'))
  const apart = (nodes) => { const [a, b] = ['card-a', 'card-b'].map((id) => at(nodes, id)); return [b[0] - a[0], b[1] - a[1]] }
  assert.deepEqual(apart(shared), apart(untried))
})

test('every board of the catalog with a drawing of its own is drawn as its kit draws it, whatever is beside it', () => {
  assert.ok(withKit.length >= 14, String(withKit.length))
  const isCard = ({ options }) => options.id.replace(/^b2:/, '').startsWith('card-'), size = ({ options }) => [options.width, options.height]
  for (const { id, workshop } of withKit) {
    const { creative } = slateOf(workshop), other = { ...slateOf(boards[0].workshop), boards: { b2: { ...creative, origin: { x: 3000, y: 0 } } } }
    for (const [how, slate, board] of [['alone', slateOf(workshop), 'main'], ['beside a note', slateOf(workshop, [note('own', 'Beside it', -400, 0)]), 'main'], ['beside another board', other, 'b2']]) {
      const { nodes } = drawnSlate(slate), its = nodes.filter(({ options }) => options.id !== 'own' && options.id.startsWith('b2:') === (board === 'b2')), ids = nodes.map(({ options }) => options.id)
      const one = slateBoards(slate).find((found) => found.id === board), kits = kitFor(workshop.kind).notes(one.model.workshop, {}, { x: 0, y: 0 }, boardsStyle(slate.nodes, slate)(one))
      assert.equal(new Set(ids).size, ids.length, `${id} ${how}: no note twice`)
      assert.deepEqual(ids.filter((name) => /handle-/.test(name)), [], `${id} ${how}`)
      assert.deepEqual(its.filter(isCard).map(size), kits.filter(isCard).map(size), `${id} ${how}`)
      assert.ok(its.some(({ options }) => /layer-text-/.test(options.id)), `${id} ${how}: its name`)
      if (how === 'beside a note') assert.ok(ids.includes('own'), id)
    }
  }
})

test('what a board says over itself can be read: its light kicker lies on its label, and each text stands where the canvas has it', async () => {
  const { nodes } = drawnSlate(slateOf(years)), said = nodes.find(({ options }) => options.text === 'PLACE IT')?.options
  const inside = (box, one) => box.xPos <= one.xPos + one.width / 2 && box.xPos + box.width >= one.xPos + one.width / 2 && box.yPos <= one.yPos + one.height / 2 && box.yPos + box.height >= one.yPos + one.height / 2
  assert.equal(said.foregroundColor, '#ffffff')
  assert.ok(nodes.some(({ options }) => options.svgContent && inside(options, said) && /fill="#[0-9a-f]{6}"/.test(options.svgContent)), 'its label')
  // (a note too low for its words would grow downward and take them with it)
  for (const { workshop } of withKit) for (const drawn of (await slatePicture(slateForFile(slateOf(workshop)))).nodes.filter(({ id }) => id.startsWith('layer-text-'))) {
    assert.equal(layoutOf(drawn).height, Number(/V (\d+)/.exec(drawn.path)[1]), `${workshop.title}: ${drawn.text}`)
  }
})

test('shown in a conversation a board has its branches, bars and arrows, as lines and boxes of plain numbers and colors', () => {
  for (const { id, workshop } of withKit) {
    const drawn = drawnSlate(slateOf(workshop)), shown = slateViewModel(drawn)
    const painted = drawn.nodes.flatMap(({ options }) => options.svgContent?.match(/<(?:path|line|rect) /g) ?? []).length
    assert.equal(shown.nodes.flatMap((one) => one.painted?.marks ?? []).length, painted, id)
    for (const one of shown.nodes) assert.equal(Boolean(one.painted), one.id.startsWith('layer-'), `${id} ${one.id}`)
  }
  // somebody's own note of that name can bring nothing else in
  const forged = (inside) => slateViewModel({ nodes: [{ options: { id: 'layer-art-1', xPos: 5, yPos: 6, width: 10, height: 10, artwork: { viewBox: [0, 0, 10, 10] }, svgContent: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inside}</svg>` } }] }).nodes[0].painted
  for (const bad of ['<rect x="1" onclick="alert(1)"/>', '<rect fill="url(https://a.example/x)"/>', '<path d="M 0 0 url(x)"/>', '<image href="https://a.example/p.png"/>', '<circle r="4"/>']) assert.equal(forged(bad), true, bad)
  assert.deepEqual(forged('<rect x="1" y="2" width="3" height="4" fill="#fff"/><path d="M 0 0 L 5 5" stroke="#123456" transform="matrix(1 0 0 1 0 0)"/>'),
    { at: [5, 6], marks: [{ is: 'rect', fill: '#fff', stroke: 'none', x: 1, y: 2, width: 3, height: 4 }, { is: 'path', fill: 'none', stroke: '#123456', d: 'M 0 0 L 5 5' }] })
})

test('in a file of another diagram tool a tree\'s branches and a plan\'s arrows are lines between its cards', () => {
  for (const { id, workshop } of withKit) {
    const cards = new Set(workshop.cards.map((card) => card.id)), links = workshop.cards.flatMap((card) => (workshop.kind === 'nest' ? [card.parentId] : /plan$/.test(workshop.kind) ? card.dependsOn ?? [] : [])).filter((one) => cards.has(one)).length
    for (const format of ['drawio', 'excalidraw']) assert.equal(diagramFile(slateOf(workshop), format).lines, links, `${id} ${format}`)
  }
  const [first, second] = [withKit.find(({ id }) => id === 'reorg-sandbox'), withKit.find(({ id }) => id === 'launch-plan')]
  assert.ok(diagramFile(slateOf(first.workshop), 'drawio').lines >= 9 && diagramFile(slateOf(second.workshop), 'drawio').lines >= 3)
})

test('a slate whose first board is gone still has its others in its files', () => {
  const slate = { options: { name: 'Two' }, nodes: [note('own', 'Beside it', -400, 0)], boards: { b2: { ...slateOf(withKit[0].workshop).creative, origin: { x: 0, y: 0 } } } }
  assert.ok(drawnSlate(slate).nodes.some(({ options }) => options.id.startsWith('b2:card-')))
  // (and the slate from before its style stays out, as it does of a slate with no board)
  const styled = { ...slate, options: { ...slate.options, styleOriginal: { nodes: [] } } }
  for (const one of [styled, { ...styled, boards: {} }, { ...styled, ...slateOf(withKit[0].workshop), options: styled.options }]) assert.equal(drawnSlate(one).options.styleOriginal, undefined)
})

test('a board is drawn without counts of answers, whoever kept them on it', () => {
  const board = { ...years, behaviour: { ...years.behaviour, rules: [...years.behaviour.rules, rule('t', 'tally', { show: 'host', as: 'distribution' })] } }, counts = { as: 'distribution', viewer: 'host', bins: [1, 7, 3, 2, 1, 0, 0, 0, 0, 0], n: 14, median: 2012 }
  assert.deepEqual(drawnSlate(slateOf({ ...board, tally: counts })).nodes, drawnSlate(slateOf(board)).nodes)
})

test('what a board paints stands on the lines it was given, in any writing', async () => {
  const names = ['新しいウェブサイトの公開', '发布新闻稿和宣传材料', '웹사이트 이전 계획', 'ПЕРЕЕЗД СКЛАДА В НОВОЕ ЗДАНИЕ', 'WAREHOUSE MANAGEMENT MOVE', 'نقل المستودع إلى المبنى الجديد', '2027 @ 100% & MORE 20,000', 'Moving the warehouse, step by step 🚚']
  let seen = 0
  for (const { id, workshop } of withKit) for (const name of names) {
    const board = structuredClone(workshop)
    board.title = name
    for (const one of [...board.lanes, ...board.cards]) one.label = name
    if (board.callout) board.callout.text = name
    try { validateWorkshop(board) } catch { continue }
    const drawn = drawnSlate(slateOf(board)), picture = await slatePicture(drawn), given = new Map(drawn.nodes.map(({ options }) => [options.id, options.text]))
    for (const node of picture.nodes.filter((one) => one.id.startsWith('layer-text-'))) {
      seen += 1
      assert.equal(layoutOf(node).lines.length, given.get(node.id).split('\n').length, `${id} ${node.id}: ${given.get(node.id)}`)
    }
  }
  assert.ok(seen > 600, String(seen))
})

test('an agent is told nothing of what a board lays out by itself, and of its own note over the board it is', async () => {
  const asked = { status: 'completed', result: { shareId: 'abc' }, calls: [{ n: 0, method: 'slates.view', mode: null, ok: true, status: 200 }], usage: { notesCreated: 0 }, context: { writes: [] } }
  const told = (slate) => createSlateSight({ read: async () => slate, log: (error) => assert.fail(error) })(asked, { principal: { userId: 'u', tokenId: 't' }, client: 'openai-mcp' })
  // (five notes above the board, wide apart)
  const beside = (more = {}) => [0, 1, 2, 3, 4].map((i) => note(`own${i}`, `Own ${i}`, i * 240, -900 - (i % 2) * 90)).map((one, i) => (i ? one : { ...one, options: { ...one.options, ...more } }))
  for (const { id, workshop } of withKit) assert.doesNotMatch((await told({ ...slateOf(workshop), nodes: beside() }))?.sight ?? '', /layer-|card-|lane-|the board|Words hardly/, id)
  const { workshop } = withKit.find(({ id }) => id === 'launch-plan'), slate = slateOf(workshop), chip = drawnSlate(slate).nodes.find(({ options }) => options.id.startsWith('card-')).options
  assert.match((await told({ ...slate, nodes: beside({ xPos: chip.xPos + 8, yPos: chip.yPos + 4 }) })).sight, new RegExp(`Words are hidden under another note: "(own0|${chip.id})"|lie over each other: .*"own0"`))
})

test('a board with nothing on it, a full one and many on one slate are drawn, and a file of them is made', async () => {
  const tree = boards.find(({ id }) => id === 'discovery-tree').workshop, bare = { ...tree, cards: [] }
  validateWorkshop(bare)
  const full = { ...tree, cards: Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, label: `Finding number ${i}`, laneId: tree.lanes[1].id })) }
  validateWorkshop(full)
  const many = { ...slateOf(tree), boards: Object.fromEntries(withKit.map(({ workshop }, i) => [`b${i + 2}`, { ...slateOf(workshop).creative, origin: { x: 2000 * (i + 1), y: 0 } }])) }
  for (const [what, slate, notes] of [['bare', slateOf(bare), 4], ['full', slateOf(full), 40], ['many', many, 250]]) {
    assert.ok(drawnSlate(slate).nodes.length >= notes, `${what}: ${drawnSlate(slate).nodes.length}`)
    assert.ok((await makeSlateFile(slate, { format: 'svg' })).bytes.length > 1000, what)
  }
})
