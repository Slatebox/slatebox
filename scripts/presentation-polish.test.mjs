// Presentation polish for the public "Slatebox vs Miro" deck (2026-12-02):
// 1. A step's dimming never takes the contrast its lit words are read with: the dark backdrop a lit
//    row sits on stays lit (the rest fades toward it), and the row's label stays lit.
// 2. A kept deck plays its own steps, in its own order, in its own style, whether or not the slate
//    has boards; the boards' lanes open only the automatic sequence.
// 3. The install offer never covers a presentation.
// 4. presentations.update renames a presentation for its owner.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { contrastRatio, layoutBoxes, litWithGround, slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { emphasis, stageSurface } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { reconcileViewpoints } from '../web/app/imports/ui/components/presentations/buildFallbackPresentation.mjs'
import { artImage } from '../web/app/imports/ui/components/presentations/presentationArt.mjs'
import { STYLES } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { BAKED_DECK_VERSION, playsLook, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { presentingPage } from '../web/app/imports/api/common/presenting.mjs'
import { presentationName } from '../web/app/server/methods/presentationDeck.mjs'
import { missingNotes, stageCopy } from '../web/app/imports/ui/components/presentations/stageCopy.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const read = (path) => readFileSync(join(app, path), 'utf8')

// The comparison chart as the owner's deck draws it: a dark backdrop, a row label (no fill, light
// words), a Slatebox cell and a Miro cell per row, on a white slate.
const note = (id, x, y, width, height, extra = {}) => ({ options: { id, xPos: x, yPos: y, width, height, opacity: 1, backgroundColor: '#fbcc88', foregroundColor: '#1b3027', ...extra } })
const ROWS = ['source', 'host', 'price']
const chart = () => [
  note('backdrop', -160, -620, 2780, 2320, { backgroundColor: '#1d3329' }),
  note('title', 0, -400, 2460, 240, { opacity: 0, backgroundColor: '#ffffff', foregroundColor: '#fbf6ea' }),
  ...ROWS.flatMap((row, i) => [
    note(`l-${row}`, 0, 70 + i * 192, 620, 170, { opacity: 0, backgroundColor: '#ffffff', foregroundColor: '#fbf6ea' }),
    note(`s-${row}`, 660, 70 + i * 192, 880, 170),
    note(`m-${row}`, 1580, 70 + i * 192, 880, 170, { backgroundColor: '#2f4b40', foregroundColor: '#e6eee8' }),
  ]),
  note('idea1', 2820, -238, 353, 76, { backgroundColor: '#2f4b40' }),
]

// Colour sums for the contrast check: a note at opacity `a` over what is under it, and WCAG contrast.
const rgb = (hex) => [0, 2, 4].map((k) => parseInt(hex.replace('#', '').slice(k, k + 2), 16))
const over = (top, a, under) => top.map((c, k) => c * a + under[k] * (1 - a))
const lum = (c) => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

test('a lit row keeps its dark backdrop and its label lit; the other rows dim toward the backdrop', () => {
  const { boxes, labels } = slateNoteBoxes(chart())
  assert.deepEqual([...labels].sort(), ['l-host', 'l-price', 'l-source', 'title'])
  const lit = litWithGround(['s-source', 'm-source'], boxes, { labels })
  assert.deepEqual([...lit].sort(), ['backdrop', 'l-source', 'm-source', 's-source'])
  // Another row's label, the title and a note off the backdrop stay dimmed.
  for (const id of ['l-host', 's-host', 'title', 'idea1']) assert.equal(lit.has(id), false, id)
  // Nothing is added to a step that lights nothing, and boxes are optional.
  assert.deepEqual([...litWithGround(['s-source'], null)], ['s-source'])
})

test('a label on the panel of the lane beside it stays with that lane: a budget\'s sums, one lane at a time', () => {
  const box = (x, y, width, height) => ({ x, y, width, height })
  const boxes = new Map([
    ['column-product', box(40, 88, 318, 292)], ['lane-product', box(46, 94, 308, 32)], ['sum-product', box(46, 128, 308, 40)],
    ['column-sales', box(361, 88, 318, 292)], ['lane-sales', box(366, 94, 308, 32)], ['sum-sales', box(366, 128, 308, 40)],
  ]), labels = new Set(['sum-product', 'sum-sales'])
  assert.deepEqual([...litWithGround(['lane-product', 'sum-product'], boxes, { labels })].sort(), ['column-product', 'lane-product', 'sum-product'])
  // a column of row names, in a color of its own, is no lane: the name of the lit row is lit with it
  const table = new Map([['names', box(0, 0, 220, 330)], ['ours', box(230, 0, 260, 330)], ...['price', 'hosting'].flatMap((row, i) => [[row, box(10, 15 + i * 105, 200, 90)], [`${row}-ours`, box(240, 15 + i * 105, 240, 90)]])])
  assert.deepEqual([...litWithGround(['hosting-ours'], table, { labels: new Set(['price', 'hosting']) })].sort(), ['hosting', 'hosting-ours', 'names', 'ours'])
  // on one ground, or on the bare slate, the label at a note's side is lit with it as before
  const bare = new Map([['note', box(0, 0, 100, 40)], ['beside', box(110, 0, 60, 40)]])
  assert.ok(litWithGround(['note'], bare, { labels: new Set(['beside']) }).has('beside'))
  assert.ok(litWithGround(['note'], new Map([...bare, ['ground', box(-10, -10, 300, 100)]]), { labels: new Set(['beside']) }).has('beside'))
})

test('the focused row stays readable: its words keep their contrast on the dimmed slate (pixel sums)', () => {
  const nodes = chart()
  const ids = nodes.map((n) => n.options.id)
  const deck = { version: BAKED_DECK_VERSION, steps: [{ lit: ['s-source', 'm-source', 'l-source'] }], decor: [] }
  const levels = emphasis(deck, 0, ids, slateNoteBoxes(nodes))
  const white = rgb('#ffffff')
  const ground = over(rgb('#1d3329'), levels.get('backdrop'), white)
  // The row label: light words, no fill, straight on the backdrop.
  const labelInk = over(rgb('#fbf6ea'), levels.get('l-source'), ground)
  assert.ok(contrast(labelInk, ground) >= 7, `label contrast ${contrast(labelInk, ground).toFixed(2)}`)
  // The Miro cell: light words on a dark green fill.
  const cell = over(rgb('#2f4b40'), levels.get('m-source'), ground)
  assert.ok(contrast(over(rgb('#e6eee8'), levels.get('m-source'), cell), cell) >= 4.5)
  // A dimmed row fades toward the dark backdrop, never toward white: its fill ends darker than the cell.
  const dimmed = over(rgb('#fbcc88'), levels.get('s-host'), ground)
  assert.ok(levels.get('s-host') < 1 && lum(dimmed) < lum(rgb('#fbcc88')))
  // Before: the backdrop dimmed with the rest turned the label's light words unreadable on white.
  const before = emphasis(deck, 0, ids)
  const washed = over(rgb('#1d3329'), before.get('backdrop'), white)
  assert.ok(contrast(over(rgb('#fbf6ea'), 1, washed), washed) < 2)
})

test('the SVG player keeps the same ground: boxes from the presentation layout, labels from the slate', () => {
  const layout = { nodes: chart().map((n) => ({ nodeId: n.options.id, metrics: { rotation: 0, bbox: { x: n.options.xPos + 160, y: n.options.yPos + 620, width: n.options.width, height: n.options.height } }, childrenNodes: [] })) }
  const boxes = layoutBoxes(layout)
  assert.equal(boxes.size, chart().length)
  const lit = litWithGround(['s-price', 'm-price', 'l-price'], boxes, { labels: slateNoteBoxes(chart()).labels })
  assert.deepEqual([...lit].sort(), ['backdrop', 'l-price', 'm-price', 's-price'])
  const player = read('imports/ui/components/presentations/BasePresent.jsx')
  // (restated 12-11: on a phone the player first drops the notes the screen cuts, fix/phone-present-1211)
  assert.match(player, /const boxes = layoutBoxes\(curPresentation\.presentationData\)/)
  assert.match(player, /litWithGround\(litIds, boxes, \{ labels, off: cut \}\)/)
})

// A slate with two boards: lanes a, b (board main) and c (board b2), each with a card.
const boardLayout = () => ({ nodes: ['x', 'y', 'lane-a', 'card-a1', 'lane-b', 'card-b1', 'b2:lane-c', 'b2:card-c1'].map((nodeId, i) => ({ nodeId, metrics: { rotation: 0, bbox: { x: i * 300, y: 0, width: 200, height: 100 } }, childrenNodes: [] })) })
const scenes = [
  { nodeIds: ['lane-a', 'card-a1'], narrative: 'A' },
  { nodeIds: ['lane-b', 'card-b1'], narrative: 'B' },
  { nodeIds: ['b2:lane-c', 'b2:card-c1'], narrative: 'C' },
]

test('a kept deck plays its own steps in its own order on a slate with boards; the lanes open only the automatic one', () => {
  const kept = [
    { nodeIds: ['x'], narrative: 'one' },
    { nodeIds: ['y'], narrative: 'two' },
    { nodeIds: ['lane-a', 'lane-b', 'card-a1'], narrative: 'both boards' },
    { nodeIds: ['b2:lane-c'], narrative: 'the matrix' },
  ]
  const played = reconcileViewpoints(kept, boardLayout(), scenes, { inOrder: true })
  assert.deepEqual(played.map((v) => v.narrative), ['one', 'two', 'both boards', 'the matrix'])
  // The lanes' cards are brought up to date in place.
  assert.deepEqual(played[3].nodeIds, ['b2:lane-c', 'b2:card-c1'])
  // The automatic sequence still opens with every lane, in order.
  const auto = reconcileViewpoints([{ nodeIds: ['x'], narrative: 'one' }], boardLayout(), scenes)
  assert.deepEqual(auto.map((v) => v.narrative), ['A', 'B', 'C', 'one'])
  // Every kept deck (saved, edited, refined, published) is played in order in the presenter.
  const presenter = read('imports/ui/components/PresentSlate.jsx')
  assert.match(presenter, /const playDeck = \(viewpoints, layout, scenes\) => completeDeck\(reconcileViewpoints\(viewpoints, layout, scenes, \{ inOrder: true \}\), layout\)/)
})

test('a kept deck in a worn style plays in that style whether or not the slate has boards', () => {
  const stage = { deck: { version: BAKED_DECK_VERSION, style: { id: 'stage', overrides: { bg: '#12211b' } }, steps: [] } }
  assert.equal(playsLook(stage, { boards: true }), true)
  assert.equal(playsLook(stage, { boards: false }), true)
  assert.equal(playsLook(stage, { boards: true, trivial: true }), false)
  // Slatebox's own styled sequence (a direction, not a worn deck) stays off slates with boards.
  assert.equal(playsLook({ direction: { steps: [] } }, { boards: true }), false)
  assert.equal(playsLook({ direction: { steps: [] } }, { boards: false }), true)
  const presenter = read('imports/ui/components/PresentSlate.jsx')
  assert.match(presenter, /playsLook\(saved, \{ boards: scenes\.length > 0/)
  // The live canvas gets its copy of the slate when a kept look arrives on a slate with boards.
  assert.match(presenter, /deckLook: deck\.look, slateJSON: prev\.slateJSON \?\? stageCopy\(slate\)/)
})

test('a kept stage deck plays on its saved dark background, not the slate\'s white one', () => {
  const slate = { options: { containerStyle: { backgroundColor: '#ffffff' } } }
  assert.equal(stageSurface({ style: { id: 'stage', overrides: { bg: '#12211b' } } }, slate), '#12211b')
  assert.equal(stageSurface({ style: { id: 'stage' } }, slate), '#ffffff')
  assert.equal(stageSurface({ style: { id: 'stage', overrides: { bg: 'url(x)' } } }, slate), '#ffffff')
  assert.equal(stageSurface({}, {}), '#ffffff')
  // The engine's canvas is painted in the same color as the host around it.
  const player = read('imports/ui/components/presentations/livePresenter.mjs')
  assert.match(player, /containerStyle: \{ \.\.\.\(presented\.options\?\.containerStyle \|\| \{\}\), backgroundColor: surface \}/)
})

test('boards arriving while the presenter is open never reshuffle a kept deck', () => {
  const presenter = read('imports/ui/components/PresentSlate.jsx')
  const effect = presenter.slice(presenter.indexOf('const workshopKey = workshopScenesKey(workshop)'), presenter.indexOf('}, [workshopKey])'))
  // A worn deck (camera boxes) is left as it is; any other kept deck is reconciled in its own order.
  assert.match(effect, /prev\.deckLook\?\.deck\) return prev/)
  assert.match(effect, /\{ inOrder: keptDeck\.current \}/)
  // Every kept arrival says so (one opened, one planned, one found when a talk with no copy is saved); the automatic one
  // (Slatebox's own pictures) does not.
  assert.equal((presenter.match(/kept: true \}/g) || []).length, 3)
  assert.match(presenter, /keptDeck\.current = Boolean\(deck\.kept\)/)
})

test('the live stage plays the notes a board draws: a kept deck\'s board steps are never empty', () => {
  // An engine that leaves a board's notes out of the saved document (isDerivedNode), as slateboxjs does.
  const engine = {
    options: { name: 'S' },
    nodes: { allNodes: [{ id: 'title' }, { id: 'lane-product', derived: true }, { id: 'card-design', derived: true }] },
    isDerivedNode(node) { return Boolean(node.derived) },
    exportJSON(nodes) { return JSON.stringify({ nodes: (nodes || this.nodes.allNodes).filter((n) => !this.isDerivedNode(n)).map((n) => n.id) }) },
  }
  const facade = { v2: engine, exportJSON: () => engine.exportJSON() }
  assert.deepEqual(JSON.parse(facade.exportJSON()).nodes, ['title'])
  assert.deepEqual(JSON.parse(stageCopy(facade)).nodes, ['title', 'lane-product', 'card-design'])
  // The engine itself is untouched: what is saved still leaves the board's notes out.
  assert.deepEqual(JSON.parse(facade.exportJSON()).nodes, ['title'])
  // The presenter and a follower play that copy; saving (wear a style, revert) keeps slateCopy.
  const presenter = read('imports/ui/components/PresentSlate.jsx')
  // The opening copy, a kept look's arrival, the boards drawn after Present opened, and a style picked or taken back while a board hides a note; what a room draws while it is
  // presented (a reveal's bars: rooms-presented-live.test.mjs) and a board's answer take theirs in retakeStage.
  // The sixth: a slate of one or two notes, with 3D on (small-talk-3d.test.mjs). The seventh: another version opened that
  // has a look, where the one before had none (playedAs).
  assert.equal((presenter.match(/stageCopy\(slate\)/g) || []).length, 7)
  assert.equal((read('imports/ui/components/presentations/prepareSlateSurface.js').match(/stageCopy\(slate\)/g) || []).length, 1)
  assert.match(presenter, /const current = slateCopy\(slate\)/)
  assert.match(read('imports/ui/components/presentations/FollowPresentation.jsx'), /copy = looks \? stageCopy\(slate\) : null/)
})

test('a slate opened straight into Present takes its boards onto the stage once they are drawn', () => {
  const copy = JSON.stringify({ nodes: [{ options: { id: 'title' } }] })
  assert.equal(missingNotes(copy, ['lane-product']), true)
  assert.equal(missingNotes(JSON.stringify({ nodes: [{ options: { id: 'lane-product' } }] }), ['lane-product']), false)
  assert.equal(missingNotes('not json', ['lane-product']), false)
  const presenter = read('imports/ui/components/PresentSlate.jsx')
  const effect = presenter.slice(presenter.indexOf('const workshopKey = workshopScenesKey(workshop)'), presenter.indexOf('}, [workshopKey])'))
  assert.match(effect, /prev\.slateJSON && missingNotes\(prev\.slateJSON, lanes\) \? \{ \.\.\.prev, slateJSON: stageCopy\(slate\) \} : prev/)
  assert.match(effect, /return \(\) => \{ gone = true \}/)
})

test('the app\'s own notes never show over a presentation', () => {
  assert.equal(presentingPage({ presenters: 1 }), true)
  assert.equal(presentingPage({ pathname: '/present/f0c2f4c713' }), true)
  assert.equal(presentingPage({ pathname: '/canvas/f0c2f4c713', search: '?present=1' }), true)
  assert.equal(presentingPage({ pathname: '/canvas/f0c2f4c713', search: '' }), false)
  assert.equal(presentingPage({ pathname: '/presentations' }), false)
  // Every presenter frame (a deck, a live one, a walkthrough) counts itself while open.
  assert.match(read('imports/ui/components/presentations/PresenterFrame.jsx'), /setPresenters\(\(count\) => count \+ 1\)/)
  assert.match(read('imports/ui/components/billing/pay/ProNudge.jsx'), /presentingPage\(\{ presenters, pathname, search \}\)/)
})

test('Exit shows a ring when the keys are on it, as the bar\'s buttons do', () => {
  const frame = read('imports/ui/components/presentations/PresenterFrame.jsx')
  const exit = frame.slice(frame.indexOf('aria-label={exitLabel}'), frame.indexOf('{exitLabel}</Box>'))
  assert.match(exit, /'&:focus-visible': \{ outline: '2px solid currentColor'/)
})

test('the words of every note a style dresses read on its fill, 4.5 to 1, the center and the branches too; Stage\'s, thin and small on black, far more', () => {
  for (const [id, style] of Object.entries(STYLES)) for (const role of ['root', 'branch', 'leaf']) for (let branch = 0; branch < style.palette.length; branch += 1) {
    const skin = style.skin(role, branch, style.palette, 'a'), fill = skin.backgroundColor === 'transparent' ? style.bg : skin.backgroundColor
    if (skin.image) continue // on a picture of its own (Voyage's center): the next test
    for (const color of String(fill).split('-')) assert.ok(contrastRatio(skin.fontColor, color) >= 4.5, `${id}, ${role} ${branch}: ${skin.fontColor} on ${color}`)
  }
  assert.ok(contrastRatio(STYLES.stage.skin('leaf', 0, STYLES.stage.palette).fontColor, STYLES.stage.bg) >= 12)
})

test('Voyage\'s center: its words read on every color of its picture, whatever the note says; a picture without words keeps its colors', () => {
  const looks = new Set()
  for (const text of ['Launch plan', 'Help the bees', 'Our school garden', 'The year ahead', 'Bees', 'Sea trip', 'The new shop']) {
    const around = [[100, 100], [1400, 100], [100, 900], [1400, 900]].map(([xPos, yPos], i) => ({ options: { id: `n${i}`, text: `Note ${i}`, xPos, yPos, width: 200, height: 100 } }))
    const root = { options: { id: 'root', text, xPos: 720, yPos: 460, width: 260, height: 150 }, relationships: { associations: around.map(({ options: { id } }) => ({ id: `r-${id}`, parentId: 'root', childId: id })) } }
    const worn = wearStyle(JSON.stringify({ options: { id: 's', name: text }, nodes: [root, ...around] }), 'voyage', { name: text }).slate
    const { image, fontColor } = (typeof worn === 'string' ? JSON.parse(worn) : worn).nodes.find((node) => node.options.id === 'root').options
    const colors = [...new Set(decodeURIComponent(image).match(/#[0-9a-f]{6}/g))]
    assert.ok(colors.length >= 5, `${text}: a picture of several colors`); looks.add(colors.join())
    for (const color of colors) assert.ok(contrastRatio(fontColor, color) >= 4.5, `${text}: ${fontColor} on ${color}`)
  }
  assert.ok(looks.size >= 4, 'each its own')
  const bare = decodeURIComponent(artImage({ kind: 'planet', palette: STYLES.voyage.palette, bg: STYLES.voyage.bg, seedText: 'Bees' }))
  assert.ok(STYLES.voyage.palette.filter((color) => bare.includes(color)).length >= 4)
})

test('presentations.update renames a presentation for its owner', () => {
  assert.equal(presentationName('  Slatebox vs Miro:\n the open-source alternative '), 'Slatebox vs Miro: the open-source alternative')
  assert.equal(presentationName(''), null)
  assert.equal(presentationName('   '), null)
  assert.equal(presentationName('x'.repeat(201)), null)
  const server = read('server/methods/presentations.js')
  const update = server.slice(server.indexOf('method[CONSTANTS.methods.presentations.update]'))
  assert.match(update, /check\(name, Match\.Maybe\(String\)\)/)
  // The kept deck Present opens carries its name, so the bar shows the name its owner gave it.
  const load = server.slice(server.indexOf('async function loadPresentation'), server.indexOf('method[CONSTANTS.methods.presentations.load]'))
  assert.match(load, /name: existingPresentation\.name \|\| null/)
  // Only the owner's row is found (userId: user._id) before the name is set.
  assert.ok(update.indexOf('userId: user._id') < update.indexOf('updateFields.name = newName'))
})
