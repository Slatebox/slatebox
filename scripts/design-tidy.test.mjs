// What the agent draws as a design in one go, put right by measuring (server/exec/design-tidy.mjs): thirty requests on 2026-12-26, and
// what kept most of the others from being used as they came was small. Each case is one of those pictures; beside it, what must stay.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { designOf, sizeAsked } from '../web/app/imports/api/common/design/request.mjs'
import { oldPageEdge } from '../web/app/imports/api/common/design/page-edge.mjs'
import { designContext as contextOf, fitDesignPlan } from '../web/app/server/exec/design-draft.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'
import { noteFont } from '../web/app/server/common/note-fonts.mjs'
import { layoutNote } from '../web/app/server/common/note-words.mjs'

const NOW = new Date('2026-12-26T12:00:00Z')
const add = (id, text, x, y, width, height, style = {}, shape = 'rectangle') => ({ kind: 'add_nodes', count: 1, shape, ids: [id], ...(text && { text }), x, y, width, height, style: { backgroundColor: 'transparent', borderWidth: 0, foregroundColor: '#1b1b1b', fontFamily: 'Inter', fontSize: 32, ...style } })
const page = (width, height, color = '#fff9f0') => add('design-page', '', 0, 0, width, height, { backgroundColor: color })
const drawn = (operations) => applyPlanToJSON({ options: {}, nodes: [] }, { message: 'm', operations }, { requireMatches: false }).slate.nodes
/** The notes as they are kept, by id. */
function kept(kind, operations, words = 'open late') {
  const design = contextOf(designOf(kind), `Draw a ${kind}: ${words}`, null, NOW)
  const fixed = fitDesignPlan(operations, operations.map((op) => (op.kind === 'add_nodes' ? op.ids : [])), drawn(operations), design)
  return Object.fromEntries(drawn(fixed ?? operations).map(({ options: o }) => [o.id, { ...o, x: o.xPos ?? o.x, y: o.yPos ?? o.y }]))
}
/** Where a note's letters stand, by the layout every file draws them with. */
function ink(o) {
  const { lines } = layoutNote({ text: o.text, w: o.width, h: o.height, shape: 'rectangle', fontFamily: o.fontFamily, weight: o.fontWeight, fontSize: o.fontSize, lineHeight: o.lineHeight, alignX: o.textXAlign, alignY: o.textYAlign }, (node, weight) => noteFont({ family: node.fontFamily, weight: weight ?? node.weight }))
  const h = lines.length * o.fontSize * 1.2, w = Math.max(...lines.map(({ width }) => width))
  return { top: o.y + (o.height - h) / 2, foot: o.y + (o.height + h) / 2, middle: o.x + o.width / 2, w }
}
/** Its letters from the top to the foot, set against the side of the note they are aligned to. */
function stand(o) {
  const { top, foot } = ink(o), h = foot - top, y = o.textYAlign === 'top' ? o.y + 5 : o.textYAlign === 'bottom' ? o.y + o.height - 5 - h : top
  return { top: y, foot: y + h }
}

test('a page has no border of its own, in a design of one page and of several, and a white card on it keeps its line', () => {
  const one = kept('flyer', [page(816, 1056, '#ffffff'), add('card', '', 100, 100, 600, 300, { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#d5d9de' }), add('t', 'Open late', 120, 150, 560, 160, { fontSize: 80 })])
  assert.equal(Number(one['design-page'].borderWidth), 0)
  assert.ok(Number(one.card.borderWidth) >= 1 && one.card.borderColor === '#d5d9de')
  const two = ['1', '2'].flatMap((n, i) => [{ ...page(384, 288, '#fffdf8'), ids: [`design-page-${n}`], x: i * 424 }, add(`n${n}`, 'Maya', 60 + i * 424, 80, 260, 120, { fontSize: 60 })])
  const badges = kept('badge', two, 'name badges for Maya and Tom')
  assert.deepEqual([1, 2].map((n) => Number(badges[`design-page-${n}`].borderWidth)), [0, 0])
  // words that came with no page get one, without a line too
  assert.equal(Number(kept('flyer', [add('t', 'Open late', 0, 0, 500, 160)])['design-page'].borderWidth), 0)
})

test('the gray line round a page kept before is not drawn; a border somebody chose is', () => {
  const old = { id: 'design-page', page: { v: 1 }, borderWidth: 1, borderColor: '#d5d9de', backgroundColor: '#ffffff', xPos: 0, yPos: 0, width: 816, height: 1056, text: '' }
  const strokeOf = (options) => slateViewModel({ options: {}, nodes: [{ options }] }).nodes[0].strokeWidth
  assert.equal(strokeOf(old), 0)
  assert.equal(strokeOf({ ...old, borderColor: '#1b3a5c' }), 1)
  assert.equal(strokeOf({ ...old, borderWidth: 4 }), 4)
  assert.equal(strokeOf({ ...old, id: 'card', page: undefined }), 1)
  assert.deepEqual([oldPageEdge(old), oldPageEdge({ ...old, borderWidth: 0 }), oldPageEdge(null)], [true, false, false])
  assert.match(readFileSync(new URL('../web/app/imports/ui/common/main.css', import.meta.url), 'utf8'), /\[stroke="#d5d9de"\]\[stroke-width="1"\]\{stroke:none\}/)
})

test('a frame is as thick at the top as at the sides, where it was; a button keeps its border', () => {
  const nodes = kept('menu', [page(816, 1056, '#1f2a24'), add('frame', '', 48, 48, 720, 960, { borderWidth: 3, borderColor: '#f4ede0' }), add('t', 'Second Cup Sunday', 100, 200, 616, 120, { fontSize: 56, foregroundColor: '#ffffff' }), add('b', 'Order here', 308, 700, 200, 90, { borderWidth: 2, borderColor: '#f4ede0', foregroundColor: '#ffffff', fontSize: 24 })])
  const { frame, b } = nodes, thick = Number(frame.borderWidth)
  // a rounded rectangle's border is drawn whole and as wide as it says, half on each side of its box
  assert.equal(frame.shapeHint ?? frame.shape, 'roundedrectangle')
  assert.ok(Math.abs(thick - 10.8) < 0.2, `${thick}`)
  assert.ok(Math.abs(frame.x - thick / 2 - 48) <= 1 && Math.abs(frame.y - thick / 2 - 48) <= 1 && Math.abs(frame.width + thick - 720) <= 2 && Math.abs(frame.height + thick - 960) <= 2)
  assert.deepEqual([b.shapeHint ?? b.shape, Number(b.borderWidth)], ['rectangle', 2])
})

test('a cover or a title slide for a presentation is as wide as a screen; other covers and flyers are not', () => {
  for (const text of ['cover for my presentation: Slow Software', 'a title slide for Slow Software', 'I need the cover of our pitch deck', 'presentation cover, dark', 'cover for my presentation about menus', 'cover for our presentation: posters of the thirties']) assert.deepEqual([sizeAsked(text)?.width, sizeAsked(text)?.height], [1920, 1080], text)
  for (const text of ['album cover for Moth Season', 'a flyer for my presentation on Friday', 'book cover', 'cover for our cook book', 'poster: slides and swings',
    'a flyer for Friday, $10 cover for the rooftop deck', 'Friday night, $10 cover for the talk', 'no cover for the first deck party', 'our first slide show on a poster', 'a poster, not a cover for my presentation', 'a title slide on a card', 'our first slide show', 'an invitation: cover for the deck']) assert.equal(sizeAsked(text), null, text)
  assert.equal(sizeAsked('square cover for my presentation')?.width, 1080)
  assert.equal(sizeAsked('A4 cover for my presentation')?.said, 'A4')
})

test('no words are ever left out, however often they stand there: coupons, a refrain, tickets, prices, lines to fill in, a doubled line', () => {
  const sheets = {
    coupons: Array(4).fill('One free hug from Dad'), refrain: ['Row, row, row your boat', 'Merrily, merrily, merrily', 'Row, row, row your boat', 'Row, row, row your boat', 'Life is but a dream'],
    tickets: Array(6).fill('Admit one'), prices: ['Coffee', '$3', 'Tea', '$3', 'Cake', '$3'], head: ['Item Price', 'Item Price'], form: ['Name: ____', 'Name: ____', 'Name: ____'],
    doubled: ['Pizza + childcare provided', 'Pizza + childcare provided'], free: ['Free lessons at the community center', 'Free', 'Room 4'],
  }
  for (const [name, lines] of Object.entries(sheets)) for (const gap of [70, 140]) {
    const nodes = kept('flyer', [page(816, 1056), add('t', 'Phone Help', 60, 30, 696, 120, { fontSize: 60 }), ...lines.map((text, i) => add(`l${i}`, text, 60, 180 + i * gap, 696, 60))], lines.join(', '))
    assert.deepEqual(lines.map((_, i) => nodes[`l${i}`]?.text), lines, `${name} ${gap}`)
  }
  // side by side too, and one on a band
  const pair = kept('ticket', [page(816, 1056), ...[0, 1].map((i) => add(`a${i}`, 'Good for one ride', 40 + i * 380, 200, 340, 80)), add('band', '', 0, 980, 816, 76, { backgroundColor: '#f4a95c' }), add('b', 'Good for one ride', 100, 988, 616, 60, { fontSize: 24 })])
  assert.deepEqual(['a0', 'a1', 'b'].map((id) => pair[id]?.text), Array(3).fill('Good for one ride'))
  assert.equal(pair.b.y, 988, 'in the middle of its band')
})

test('words in an oval stand on its middle; words set beside it on purpose stay', () => {
  const nodes = kept('poster', [page(816, 1056), add('oval', '', 100, 210, 616, 560, { backgroundColor: '#e8b48c' }, 'ellipse'), add('t', 'Center first, then open', 176, 330, 510, 320, { fontSize: 84 }), add('d', '1', 610, 460, 60, 60, { fontSize: 20 })])
  assert.ok(Math.abs(ink(nodes.t).middle - 408) < 1.5, `${ink(nodes.t).middle}`)
  assert.equal(nodes.d.x, 610)
})

test('a line on the rim of a circle goes off it; a name across the whole of it stays', () => {
  const nodes = kept('post', [page(1080, 1350, '#17172b'), add('moon', '', 240, 200, 600, 600, { backgroundColor: '#e8a95c' }, 'circle'), add('n', 'New album out Friday!!', 240, 145, 600, 70, { fontSize: 44, foregroundColor: '#e8a95c' }), add('t', 'Paper Lanterns', 300, 380, 480, 240, { fontSize: 88 })])
  assert.ok(ink(nodes.n).foot <= nodes.moon.y - 44 * 0.3, `${ink(nodes.n).foot} ${nodes.moon.y}`)
  assert.deepEqual([nodes.t.x, nodes.t.y, nodes.moon.height], [300, 380, 600])
  const across = kept('menu', [page(816, 1056), add('sun', '', 268, 20, 280, 200, { backgroundColor: '#fbe58a' }, 'ellipse'), add('t', 'Taqueria La Güera', 60, 80, 696, 80, { fontSize: 58, foregroundColor: '#155c33' }), add('i', 'Al pastor $4', 60, 400, 696, 50)])
  assert.deepEqual([across.t.y, across.sun.height], [80, 200])
})

/** The contrast of a line with what is behind the middle of its letters. */
function contrastOf(nodes, id) {
  const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const line = nodes[id], { top, foot, middle } = ink(line), y = (top + foot) / 2; let ground = '#ffffff'
  for (const o of Object.values(nodes)) {
    if (o.id === id) break
    const u = (middle - o.x) / o.width - 0.5, v = (y - o.y) / o.height - 0.5
    if (/^#/.test(o.backgroundColor) && (/circle|ellipse/.test(o.shapeHint ?? o.shape?.name ?? o.shape) ? u * u + v * v <= 0.25 : Math.max(Math.abs(u), Math.abs(v)) <= 0.5)) ground = o.backgroundColor
  }
  const [x, z] = [lum(line.foregroundColor), lum(ground)].sort((a, b) => b - a)
  return (x + 0.05) / (z + 0.05)
}

test('a line on a rim goes nowhere it can\'t be read: white words on a dark oval stay on it, on a white page', () => {
  const white = { foregroundColor: '#ffffff' }
  const cut = kept('poster', [page(816, 1056, '#ffffff'), add('s', '', 154, 289, 326, 440, { backgroundColor: '#1b3a5c' }, 'ellipse'), add('t', 'Open late', 182, 666, 420, 91, { fontSize: 57, ...white })])
  assert.ok(contrastOf(cut, 't') >= 2.6, `${contrastOf(cut, 't')} at ${cut.t.y}`)
  // at every height over the oval, on a light and on a white page: what could be read where it was drawn can be read where it stands
  for (const ground of ['#ffffff', '#fff9f0']) for (const dark of ['#1b3a5c', '#c1121f']) for (const size of [28, 44]) for (let y = 120; y <= 620; y += 10) {
    const drawn = [page(816, 1056, ground), add('s', '', 158, 160, 500, 460, { backgroundColor: dark }, 'ellipse'), add('n', 'Night Market', 208, 350, 400, 80, { fontSize: 50, ...white }), add('t', '$5', 308, y, 200, 60, { fontSize: size, ...white })]
    const nodes = kept('poster', drawn)
    assert.ok(contrastOf(nodes, 't') >= 2.6, `${ground} ${dark} ${size} from ${y} to ${nodes.t.y}: ${contrastOf(nodes, 't')}`)
    assert.ok(contrastOf(nodes, 'n') >= 2.6, `the name, ${ground} ${dark} ${size} ${y}`)
  }
})

test('the last line does not stand on the foot: the lines over it share what it needs, in their order', () => {
  const lines = ['Dee + Marcus finally own a couch.', 'Friday Jan 22, 7ish', '2210 Corliss Ave N, unit B', 'Bring a plant or nothing']
  const nodes = kept('invitation', [page(480, 672), add('top', '', 0, 0, 480, 90, { backgroundColor: '#e07a5f' }), add('foot', '', 0, 600, 480, 72, { backgroundColor: '#e07a5f' }), add('t', 'Housewarming!!', 30, 140, 420, 90, { fontSize: 46 }), ...lines.map((text, i) => add(`l${i}`, text, 40, 280 + i * 91, 400, 44, { fontSize: 20 }))])
  assert.ok(600 - ink(nodes.l3).foot >= 18, `${600 - ink(nodes.l3).foot}`)
  for (let i = 1; i < 4; i += 1) assert.ok(ink(nodes[`l${i}`]).top - ink(nodes[`l${i - 1}`]).foot > 9)
  assert.equal(nodes.t.y, 140)
})

test('no drawing is ever left out: an arrow up, a house, a pot with a leaf, shapes made in one go', () => {
  const red = { backgroundColor: '#c1121f' }, title = add('t', 'GARAGE SALE', 60, 60, 696, 140, { fontSize: 80 }), end = add('d', 'Saturday, 9 to noon', 60, 900, 696, 80, { fontSize: 40 })
  const drawings = {
    arrow: [add('head', '', 300, 420, 180, 120, red, 'triangle'), add('bar', '', 360, 538, 60, 200, red)],
    house: [add('roof', '', 280, 400, 260, 120, red, 'triangle'), add('wall', '', 300, 520, 220, 180, { backgroundColor: '#ffb703' })],
    pot: [add('leaf', '', 300, 500, 90, 40, { backgroundColor: '#1e4d2b' }, 'ellipse'), add('pot', '', 310, 530, 80, 60, { backgroundColor: '#f2c230' }, 'trapezium')],
    pair: [{ ...add('one', '', 300, 500, 90, 60, red, 'triangle'), count: 2, ids: ['one', 'two'] }, add('foot', '', 300, 550, 90, 50, red)],
  }
  for (const words of ['garage sale with a big red arrow', 'open late', 'una venta con una flecha roja']) for (const [name, shapes] of Object.entries(drawings)) {
    const nodes = kept('flyer', [page(816, 1056), title, ...shapes, end], words)
    assert.deepEqual(shapes.flatMap(({ ids }) => ids).filter((id) => !nodes[id]), [], `${name}: ${words}`)
  }
})

test('words set against a side of their note are measured where they stand: off a rim without leaving the page, and off nothing they do not touch', () => {
  const sun = add('sun', '', 300, 100, 460, 460, { backgroundColor: '#fbe58a' }, 'circle')
  for (const textXAlign of ['left', 'middle', 'right']) for (const textYAlign of ['top', 'middle', 'bottom']) for (const y of [20, 80, 460]) {
    const nodes = kept('poster', [page(816, 1056), sun, add('a', 'Yard party', 60, y, 700, 200, { fontSize: 60, textXAlign, textYAlign }), add('b', 'Saturday at noon', 60, 800, 700, 60)])
    const { top, foot } = stand(nodes.a)
    assert.ok(top >= 0 && foot <= 1056, `${textXAlign} ${textYAlign} ${y}: ${top} to ${foot}`)
  }
  // at the top of its note, far over the circle: it stays
  const far = kept('poster', [page(816, 1056), add('sun', '', 300, 200, 460, 460, { backgroundColor: '#fbe58a' }, 'circle'), add('a', 'Yard party', 280, 60, 500, 300, { fontSize: 60, textYAlign: 'top' }), add('b', 'Saturday at noon', 60, 800, 700, 60)])
  assert.deepEqual([far.a.y, far.sun.y, far.sun.height], [60, 200, 460])
  // the last line at the foot of its own note, right on the page's edge: the lines over it make room for it too
  const last = kept('invitation', [page(480, 672), add('t', 'Housewarming!!', 30, 60, 420, 90, { fontSize: 46 }), ...[0, 1, 2].map((i) => add(`l${i}`, `Line number ${i}`, 40, 250 + i * 130, 400, 150, { fontSize: 20, textYAlign: 'bottom' }))])
  assert.ok(672 - stand(last.l2).foot >= 20, `${672 - stand(last.l2).foot}`)
})

test('a badge, a ribbon and hills stay, whole', () => {
  const words = [add('t', 'HALF PRICE PLANTS', 60, 60, 960, 200, { fontSize: 100 }), add('d', 'Saturday, 9 to noon at the greenhouse', 60, 1100, 960, 80, { fontSize: 40 })], light = { fontSize: 40, foregroundColor: '#ffffff' }
  const badge = [add('rim', '', 600, 500, 260, 260, { backgroundColor: '#7a1f1f' }, 'hexagon'), add('fill', '', 620, 520, 220, 220, { backgroundColor: '#c1361f' }, 'hexagon'), add('off', '50% OFF', 640, 590, 180, 80, light)]
  const ribbon = [add('band', '', 100, 500, 320, 90, { backgroundColor: '#1e4d2b' }, 'parallelogram'), add('tail', '', 400, 500, 80, 90, { backgroundColor: '#163a20' }, 'triangle'), add('new', 'New', 130, 510, 240, 70, light)]
  const all = kept('post', [page(1080, 1350), ...words, ...badge, ...ribbon])
  assert.deepEqual(['rim', 'fill', 'off', 'band', 'tail', 'new'].filter((id) => !all[id]), [])
  // the words written into the badge itself: its rim and its tail are part of it
  const own = kept('post', [page(1080, 1350), ...words, add('seal', '50% OFF', 620, 520, 220, 220, { ...light, backgroundColor: '#c1361f' }, 'hexagon'), add('left', '', 600, 700, 90, 110, { backgroundColor: '#7a1f1f' }, 'triangle'), add('right', '', 680, 700, 90, 110, { backgroundColor: '#7a1f1f' }, 'triangle')])
  assert.deepEqual(['seal', 'left', 'right'].filter((id) => !own[id]), [])
  // hills across the page, each of them small; and a little house on a page with one short line
  const hills = kept('poster', [page(1080, 1350), ...words, ...[0, 1, 2, 3, 4].map((i) => add(`hill${i}`, '', i * 210, 700, 260, 260, { backgroundColor: '#4f7a45' }, 'triangle'))])
  assert.equal(Object.keys(hills).filter((id) => id.startsWith('hill')).length, 5)
  const house = kept('card', [page(1080, 1350), add('t', 'New home', 440, 1000, 200, 60, { fontSize: 36 }), add('wall', '', 400, 500, 280, 220, { backgroundColor: '#c1561f' }), add('roof', '', 380, 360, 320, 150, { backgroundColor: '#7a1f1f' }, 'triangle')])
  assert.deepEqual([Boolean(house.wall), Boolean(house.roof)], [true, true])
})
