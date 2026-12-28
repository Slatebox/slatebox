// Before and After: what a change that waits for Keep does to what is there, in one or two plain lines and on the canvas.
import assert from 'node:assert/strict'
import test from 'node:test'
import { changedNotes, groundChanged, slateChanged, whatChanged } from '../web/app/imports/api/common/what-changed.mjs'
import { previewArtwork, previewShownLine } from '../web/app/imports/api/common/conversation-preview.mjs'
import { keptReply } from '../web/app/imports/api/common/chat-words.mjs'
import { besideWhat, hasBefore } from '../web/app/imports/ui/common/beforeAfter.mjs'
import { canvasOfWrites, lineWordsOf, partMissed, whatOfWrites, whatSince } from '../web/app/server/exec/conversation.mjs'
import { paintGround, shownGround } from '../web/app/imports/ui/common/previewGround.mjs'
import { slateWith } from '../web/app/imports/ui/components/presentations/previewPlay.mjs'
import { partNames } from '../web/app/imports/api/common/part-names.mjs'
import { nativeDrawingContext } from '../web/app/imports/api/common/native-graph-draft.mjs'
import { pageFacts, readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { applyNewPlan } from '../web/app/server/common/apply-plan.mjs'
import { cone, pop } from './fixtures/pops.mjs'

const note = (id, more = {}, links = []) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60, backgroundColor: '#ffffff', ...more }, relationships: { associations: links } })
const next = (nodes, changes) => nodes.map((node) => ({ ...node, options: { ...node.options, ...changes[node.options.id] } }))

test('one or two lines say what changes, in the slate’s own words', () => {
  const nodes = [note('a', { text: 'Back on the menu', partName: 'Title' }), note('b', { text: 'Doors at 7' }), note('c'), note('d', { text: '', artwork: pop(40) })]
  assert.deepEqual(whatChanged(nodes, nodes), [])
  assert.deepEqual(whatChanged(nodes, [...nodes, note('new')]), [], 'what is added is listed by the card')
  assert.deepEqual(whatChanged(nodes, next(nodes, { a: { text: 'Back in July' } })), ['The title says “Back in July” instead of “Back on the menu”.'])
  assert.deepEqual(whatChanged(nodes, next(nodes, { b: { text: 'Doors at 8' } })), ['It says “Doors at 8” instead of “Doors at 7”.'])
  assert.deepEqual(whatChanged([note('a', { text: 'It is\nback.' })], [note('a', { text: 'Soon.' })]), ['It says “Soon” instead of “It is back”.'], 'one period, not two')
  const pink = { backgroundColor: '#ffccdd' }
  assert.deepEqual(whatChanged(nodes, next(nodes, { a: pink, b: pink, c: pink })), ['3 notes are pale red now.'])
  assert.deepEqual(whatChanged(nodes, next(nodes, { d: { artwork: cone } })), ['The pistachio ice cream bar becomes a double scoop cone.'])
  assert.deepEqual(whatChanged(nodes, nodes.slice(2)), ['2 notes are taken out.'])
  assert.deepEqual(whatChanged(nodes, next(nodes, { a: { text: 'July' }, b: pink })), ['The title says “July” instead of “Back on the menu”.', '“Doors at 7” is pale red now.'])
  assert.deepEqual(whatChanged(nodes, next(nodes, { a: { text: 'July' }, b: pink, c: { fontSize: 40 }, d: { xPos: 40 } })), ['The title says “July” instead of “Back on the menu”.', '3 other notes change too.'], 'never more than two')
  assert.equal(changedNotes(nodes, nodes.slice(1))[0].now, null)
})

const writes = (operations, report = {}) => [{ n: 1, method: 'slates.applyOperations', input: { shareId: 's' }, body: { operations, report } }]
const update = (ids, changes) => ({ kind: 'update_nodes', target: { ids }, changes })

test('every kind of change is drawn over what it changes, as it will be; what goes is out of sight', () => {
  const board = { nodes: [note('a'), note('b', { xPos: 200 }), note('c', { xPos: 400 })] }
  const shown = canvasOfWrites(board, writes([update(['a'], { text: 'Warmer' }), update(['b'], { backgroundColor: '#ffccdd' }), { kind: 'delete_nodes', target: { ids: ['c'] } }]), 's')
  assert.deepEqual(shown.changed.map(({ options, asIs }) => [options.id, asIs]), [['a', true], ['b', true]])
  assert.deepEqual(shown.gone, ['c'])
  assert.equal(hasBefore({ canvas: shown }), true)
  const art = previewArtwork(shown, board.nodes.map(({ options: o }) => ({ id: o.id, x: o.xPos, y: o.yPos, width: o.width, height: o.height })))
  assert.deepEqual([art.change, art.gone, art.notes.map(({ over }) => over)], [true, ['c'], ['a', 'b']])
  const [, b] = art.notes
  assert.deepEqual([b.options.backgroundColor, b.options.borderStyle], ['#ffccdd', undefined], 'its own look is what there is to judge')
  assert.ok(art.bounds.width >= 500, 'what goes is in view too')
  assert.deepEqual(whatOfWrites(board, writes([update(['a'], { text: 'Warmer' })]), 's'), ['It says “Warmer” instead of “a”.'])
  assert.equal(hasBefore({ canvas: canvasOfWrites(board, writes([{ kind: 'add_nodes', ids: ['n'], text: 'New' }], { created: ['n'] }), 's') }), false, 'only what is added has no before')
})

const placed = (board) => board.nodes.map(({ options: o }) => ({ id: o.id, x: o.xPos, y: o.yPos, width: o.width, height: o.height }))

test('a note that moves takes its lines along in the preview, and the lines that were there are out of sight', () => {
  // (a presentation's notes all have lines: a new layout of one could not be seen before it was kept)
  const board = { nodes: [note('a', {}, [{ id: 'l', childId: 'b', lineColor: '#123456' }, { id: 'still', childId: 'd' }]), note('b', { xPos: 200 }, [{ id: 'm', childId: 'c' }]), note('c', { xPos: 400 }), note('d', { yPos: 900 })] }
  const shown = canvasOfWrites(board, writes([update(['b', 'c'], { y: 300 })]), 's')
  assert.deepEqual(shown.changed.map(({ options }) => options.id), ['b', 'c'])
  assert.deepEqual(shown.lines.map(({ parentId, id, association }) => [parentId, id, association?.childId]), [['a', 'l', 'b'], ['b', 'm', 'c']], 'a line between two that stay is left alone')
  const art = previewArtwork(shown, placed(board))
  assert.deepEqual(art.unlined, [{ parentId: 'a', id: 'l', childId: 'b' }, { parentId: 'b', id: 'm', childId: 'c' }])
  assert.deepEqual(art.links.map(({ holderId, targetId, asIs }) => [holderId, targetId, asIs]), [['preview-over-a', 'preview-b', true], ['preview-b', 'preview-c', true]])
  assert.equal(art.links[0].association.lineColor, '#123456', 'a line that was there keeps its look')
  assert.equal(art.change, true)
  assert.deepEqual(whatOfWrites(board, writes([update(['b', 'c'], { y: 300 })]), 's'), ['“b” and “c” move.'])
})

test('the lines of a note that is taken out go with it, and a new line starts where the note will stand', () => {
  const board = { nodes: [note('a', {}, [{ id: 'l', childId: 'b' }]), note('b', { xPos: 200 }, [{ id: 'm', childId: 'c' }]), note('c', { xPos: 400 })] }
  const without = canvasOfWrites(board, writes([{ kind: 'delete_nodes', target: { ids: ['b'] } }]), 's')
  assert.deepEqual(previewArtwork(without, placed(board)).unlined.map(({ id }) => id), ['l', 'm'])
  assert.deepEqual(previewArtwork(without, placed(board)).links, [])
  const joined = canvasOfWrites(board, writes([update(['c'], { y: 500 }), { kind: 'connect_nodes', from: { ids: ['a'] }, to: { ids: ['c'] } }]), 's')
  const links = previewArtwork(joined, placed(board)).links
  assert.deepEqual(links.map(({ targetId, asIs }) => [targetId, Boolean(asIs)]).sort(), [['preview-c', false], ['preview-c', true]])
})

test('a new layout of a large slate is drawn too; past that the card says it is not', () => {
  const many = (n) => ({ nodes: Array.from({ length: n }, (_, i) => note(`n${i}`, { xPos: i * 120 }, i + 1 < n ? [{ id: `l${i}`, childId: `n${i + 1}` }] : [])) })
  const all = (board) => writes([update(board.nodes.map(({ options }) => options.id), { y: 400 })])
  const deck = many(140), huge = many(420)
  assert.equal(canvasOfWrites(deck, all(deck), 's').changed.length, 140)
  const canvas = canvasOfWrites(huge, all(huge), 's')
  assert.deepEqual([canvas.changed, canvas.unseen], [undefined, 420])
  assert.match(previewShownLine({ canvas, what: ['420 notes move.'] }), /can’t show/)
  assert.match(previewShownLine({ canvas: null, changes: [{ id: 'a', before: 'x', after: 'y' }] }), /can’t show/)
  assert.doesNotMatch(previewShownLine({ canvas: canvasOfWrites(deck, all(deck), 's') }), /can’t show/)
})

test('the card says it once', () => {
  const draft = { labels: ['Moves or restyles 3 notes'], changes: [{ id: 'a', before: 'one', after: 'two' }], what: ['x'], canvas: { nodes: [], changed: [{}] } }
  assert.deepEqual(besideWhat(draft), { labels: [], changes: [], lineWords: [] })
  assert.equal(besideWhat({ ...draft, changes: [{ id: 'a', before: 'long '.repeat(30), after: 'two' }] }).changes.length, 1)
  assert.deepEqual(besideWhat({ labels: draft.labels, changes: draft.changes }).labels, draft.labels)
  assert.equal(previewShownLine(draft), 'It is on the slate to look at. Keep it, or tell me what to change.')
  assert.equal(keptReply({ ...draft, what: ['3 notes get other colors.'] }), 'Done. 3 notes get other colors.', 'and so does the talk, once it is kept')
})

// ---- a certificate changed on TEST, 2026-12-27: what it said it changed was wrong or empty, and it changed the wrong thing ----
const certificate = () => [
  note('p', { text: '', page: { unit: 'in', w: 11, h: 8.5 }, width: 1056, height: 816, backgroundColor: '#fffdf6', borderWidth: 0 }),
  note('edge', { text: '', xPos: 30, yPos: 30, width: 996, height: 756, backgroundColor: 'transparent', borderColor: '#2f6b3a', borderWidth: 8, shape: 'rectangle', pageId: 'p' }),
  note('oval', { text: '', xPos: 200, yPos: 120, width: 600, height: 200, backgroundColor: '#2f6b3a', borderWidth: 0, shape: 'ellipse', pageId: 'p' }),
  note('big', { text: 'Certificate', xPos: 300, yPos: 160, width: 446, height: 120, fontSize: 90, backgroundColor: 'transparent', pageId: 'p' }),
  note('who', { text: 'Awarded to Daniel', xPos: 300, yPos: 400, width: 446, height: 60, fontSize: 40, backgroundColor: 'transparent', pageId: 'p' }),
]

test('what changed is named as it is: the border is gold, the title is bigger, a note is a cloud', () => {
  const nodes = certificate(), says = (changes) => whatChanged(nodes, next(nodes, changes))
  assert.deepEqual(says({ edge: { borderColor: '#d4af37' }, big: { fontSize: 118, width: 520 } }), ['The border is gold now and the title is bigger.'])
  assert.deepEqual(says({ p: { borderWidth: 12, borderColor: '#d4af37' } }), ['The page has a gold border now.'], 'another border than the one people see is said as what it is')
  assert.deepEqual(says({ oval: { backgroundColor: '#1a237e' } }), ['The oval behind the title is dark blue now.'])
  const band = [note('x', { text: 'Book the band', shape: 'roundedrectangle' }), note('y', { text: 'Pay' })]
  assert.deepEqual(whatChanged(band, next(band, { x: { shape: 'cloud', vectorPath: 'cloud' } })), ['“Book the band” is a cloud now.'])
  assert.deepEqual(whatChanged(band, next(band, { x: { borderWidth: 0, fontWeight: 'bold', foregroundColor: '#1a237e' } })), ['“Book the band” has dark blue words and is bold now.'])
  for (const line of [...says({ edge: { borderWidth: 20 } }), ...says({ big: { fontFamily: 'Lora' } }), ...says({ who: { textXAlign: 'start' } })]) assert.doesNotMatch(line, /other colors|other lettering|looks a little different/)
})

test('the parts of a design have the names people use, for the agent too', () => {
  assert.deepEqual([...partNames(certificate().map(({ options }) => options))], [['big', 'title'], ['edge', 'border'], ['oval', 'oval behind the title'], ['p', 'page']])
  const { parts } = nativeDrawingContext({ nodes: certificate() }, 'make the border gold')
  assert.deepEqual(parts.list.find(({ id }) => id === 'edge'), { id: 'edge', called: 'border', shape: 'rectangle', edge: 'green' })
  assert.deepEqual(pageFacts(readPages(certificate())[0]).parts.map(({ part }) => part), ['border', 'oval behind the title', 'title', undefined])
  // a border made of two sheets of color, one inside the other
  const sheets = [certificate()[0], note('green', { text: '', width: 1056, height: 816, backgroundColor: '#2f6b3a', borderWidth: 0, pageId: 'p' }), note('cream', { text: '', xPos: 40, yPos: 40, width: 976, height: 736, backgroundColor: '#fffdf6', borderWidth: 0, pageId: 'p' })]
  assert.equal(partNames(sheets.map(({ options }) => options)).get('green'), 'border')
  assert.equal(nativeDrawingContext({ nodes: [note('a'), note('b')] }, 'x').parts, undefined, 'notes alike have none')
})

test('a border asked for and left as it is is sent back once; one that is changed, or to be left alone, is not', () => {
  const nodes = certificate(), other = next(nodes, { p: { borderWidth: 12, borderColor: '#d4af37' } }), right = next(nodes, { edge: { borderColor: '#d4af37' } })
  assert.match(partMissed(nodes, other, 'Make the border gold and the title bigger'), /border they see is the note with the id "edge"/)
  assert.equal(partMissed(nodes, right, 'Make the border gold'), null)
  assert.match(partMissed(nodes, right, 'Make the border gold and the title bigger'), /title/)
  assert.equal(partMissed(nodes, other, 'Give the page a gold line and leave the border as it is'), null)
  assert.equal(partMissed(nodes, other, 'Make it warmer'), null)
})

test('a change to a preview that waits is said against that preview, not against the empty slate', () => {
  const add = (o) => ({ kind: 'add_nodes', count: 1, ids: [o.id], shape: 'rectangle', text: o.text, x: o.x, y: o.y, width: 200, height: 100, style: { backgroundColor: o.fill } })
  const one = [add({ id: 'a', text: 'Start', x: 0, y: 0, fill: '#ffffff' }), add({ id: 'b', text: 'End', x: 300, y: 0, fill: '#ffffff' })]
  const two = [one[0], { ...one[1], style: { backgroundColor: '#d4af37' } }], input = (operations) => ({ shareId: 's', plan: { message: 'x', operations } })
  const was = [{ n: 1, method: 'slates.applyOperations', input: input([{ kind: 'as the model wrote it' }]), drawn: { message: 'x', operations: one } }], now = [{ n: 1, method: 'slates.applyOperations', input: input(two), body: { operations: two } }]
  assert.deepEqual(whatOfWrites({ nodes: [] }, now, 's'), [])
  assert.deepEqual(whatSince({ nodes: [] }, was, now, 's'), ['“End” is gold now.'])
  const anew = two.map((op) => ({ ...op, ids: [`${op.ids[0]}2`] }))
  assert.deepEqual(whatSince({ nodes: [] }, was, [{ ...now[0], input: input(anew), body: { operations: anew } }], 's'), [], 'drawn anew under other ids it is no list of notes taken out')
})

test('a change of the slate itself is said: its background, its name, its grid', () => {
  const slate = (options) => ({ options, nodes: [] })
  const ground = (backgroundColor, more) => slate({ containerStyle: { backgroundColor, ...more } })
  assert.deepEqual(slateChanged(slate({}), ground('#12305a')), ['The background is dark blue now.'])
  assert.deepEqual(slateChanged(ground('#ffffff'), ground('#ffffff', { backgroundColorAsGradient: true, backgroundGradientColors: ['#ffffff', '#12305a'] })), ['The background has a color gradient now.'])
  assert.deepEqual(slateChanged(slate({}), ground('#FFFFFF')), [], 'white was white')
  assert.deepEqual(slateChanged(slate({ name: 'A' }), slate({ name: 'Summer plans' })), ['The slate is called “Summer plans” now.'])
  assert.deepEqual(slateChanged(slate({ viewPort: { showGrid: false } }), slate({ viewPort: { showGrid: true } })), ['The grid shows now.'])
  assert.deepEqual(slateChanged(ground('#12305a'), ground('#12305a')), [])
  assert.equal(groundChanged(slate({}), ground('#12305a')), true)
})

test('the waiting background is painted on the canvas and taken off again, with nothing of the slate touched', () => {
  const engine = (containerStyle) => ({
    options: { containerStyle }, canvas: {}, element: { style: { backgroundColor: containerStyle?.backgroundColor ?? '', backgroundImage: '' } },
    // (what Slate.applyContainerStyle does with what it is given)
    applyContainerStyle() { const cs = this.options.containerStyle; if (!cs) return; this.element.style.backgroundImage = cs.backgroundImage ?? 'none'; if (cs.backgroundColor) this.element.style.backgroundColor = cs.backgroundColor; this.canvas.glows = cs.backgroundGlows },
  })
  const next = { backgroundColor: '#12305a', backgroundImage: 'url(a.png)', backgroundGlows: [1] }
  for (const own of [undefined, { backgroundColor: '#fff7e6' }]) {
    const slate = engine(own), before = structuredClone(slate.options)
    paintGround(slate, next)
    assert.deepEqual([slate.element.style.backgroundColor, slate.element.style.backgroundImage, slate.canvas.glows], ['#12305a', 'url(a.png)', [1]])
    assert.equal(shownGround(slate), next)
    assert.deepEqual(slate.options, before)
    // "Before", then "After", then Discard
    paintGround(slate, null)
    assert.deepEqual([slate.element.style.backgroundColor, slate.element.style.backgroundImage, slate.canvas.glows], [own?.backgroundColor ?? '', 'none', undefined])
    paintGround(slate, next); paintGround(slate, null)
    assert.equal(slate.element.style.backgroundColor, own?.backgroundColor ?? '')
    assert.equal(shownGround(slate), own)
  }
})

test('a presentation played while a new background waits has it', () => {
  const played = slateWith({ options: { containerStyle: { backgroundColor: '#ffffff' } }, nodes: [] }, { nodes: [], links: [], background: { backgroundColor: '#12305a' } })
  assert.equal(played.options.containerStyle.backgroundColor, '#12305a')
})

const arrow = (from, to, more = {}) => ({ id: `${from}-${to}`, childId: to, lineColor: '#333333', showChildArrow: true, ...more })
const services = () => ({ nodes: [note('proxy', {}, [arrow('proxy', 'web', { label: 'depends_on' }), arrow('proxy', 'api', { label: 'depends_on' })]), note('web', { xPos: 200 }, [arrow('web', 'api', { label: 'api:4000' })]), note('api', { xPos: 400 }, [arrow('api', 'db')]), note('db', { xPos: 600 })] })
const relabel = (from, to, changes) => ({ kind: 'update_connections', from: { ids: [from] }, to: { ids: [to] }, changes })

test('words that change on arrows are said, listed and drawn before Keep, also where notes change too', () => {
  const board = services(), said = (operations) => whatOfWrites(board, writes(operations), 's')
  const both = [update(['web'], { text: 'Shop' }), relabel('proxy', 'web', { label: 'visits' }), relabel('web', 'api', { label: 'orders' })]
  assert.deepEqual(said(both), ['It says “Shop” instead of “web”.', 'The words on 2 arrows change.'])
  assert.deepEqual(lineWordsOf(board, writes(both), 's').map(({ on, before, after }) => [on, before, after]), [['proxy → web', 'depends_on', 'visits'], ['web → api', 'api:4000', 'orders']])
  assert.deepEqual(canvasOfWrites(board, writes(both), 's').lines.map(({ association }) => association.label), ['visits', 'orders'], 'and the slate shows them')
  assert.deepEqual(said([relabel('api', 'db', { label: 'billing data' })]), ['The arrow from “api” to “db” says “billing data” now.'])
  assert.deepEqual(said([relabel('proxy', 'web', { label: '' }), relabel('proxy', 'api', { label: '' }), relabel('web', 'api', { label: '' })]), ['The words come off 3 arrows.'])
  assert.deepEqual(said([relabel('proxy', 'web', { label: 'visits' }), relabel('web', 'api', { lineColor: '#ff0000' })]), ['The arrow from “proxy” to “web” says “visits” now and the arrow from “web” to “api” looks different.'])
  assert.deepEqual(said([relabel('api', 'db', { label: '' })]), [], 'no words taken off an arrow that has none')
  assert.equal(canvasOfWrites(board, writes([relabel('api', 'db', { label: '' })]), 's'), null)
  assert.deepEqual(said([update(['db'], { y: 90 })]), ['“db” moves.'], 'a line that only goes along with its note is not spoken of')
})

test('what is said of the lines is what Keep does, whatever the plan', () => {
  const pairs = [['proxy', 'web'], ['proxy', 'api'], ['web', 'api'], ['api', 'db']], label = (nodes, [from, to]) => nodes.find((node) => node.options.id === from).relationships.associations.find((line) => line.childId === to)?.label ?? ''
  for (let plan = 1; plan < 81; plan += 1) {
    const board = services(), how = pairs.map((_, i) => Math.floor(plan / 3 ** i) % 3)
    const operations = pairs.flatMap(([from, to], i) => (how[i] ? [relabel(from, to, { label: how[i] === 1 ? `word ${i}` : '' })] : []))
    const kept = applyNewPlan(structuredClone(board), { message: 'Keep', operations }, { requireMatches: false }).slate.nodes
    const changes = pairs.filter((pair) => label(kept, pair) !== label(board.nodes, pair)), what = whatOfWrites(board, writes(operations), 's').join(' ')
    const listed = lineWordsOf(board, writes(operations), 's')
    assert.deepEqual(listed.map(({ on, after }) => [on, after]), changes.map((pair) => [pair.join(' → '), label(kept, pair)]), JSON.stringify(how))
    if (!changes.length) assert.equal(what, '')
    else if (changes.length === 1) assert.ok(what.includes(`from “${changes[0][0]}” to “${changes[0][1]}”`), what)
    else assert.ok(what.includes(`${changes.length} arrows`), what)
  }
})
