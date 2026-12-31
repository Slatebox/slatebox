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

// Two pages as the agent drew them on 2026-12-31: a sign-up sheet and a feedback form.
const PAGES = JSON.parse(readFileSync(new URL('./fixtures/drawn-pages.json', import.meta.url), 'utf8'))
const asDrawn = (rows) => rows.map(({ id, text = '', x, y, width, height, shape, ...style }) => add(id, text, x, y, width, height, style, shape))
/** How far a circle's edge is from a line's letters: below 0 it lies over them. */
const clear = (circle, o) => {
  const { top, foot, middle, w } = ink(o), r = circle.width / 2, cx = circle.x + r, cy = circle.y + circle.height / 2
  return Math.hypot(cx - Math.min(middle + w / 2, Math.max(middle - w / 2, cx)), cy - Math.min(foot, Math.max(top, cy))) - r
}
/** A note's first line by the layout every file draws it with, and how high its capitals are. */
function capitals(o) {
  const font = (node, weight) => noteFont({ family: node.fontFamily, weight: weight ?? 400 })
  const { lines: [line], height } = layoutNote({ text: o.text, w: o.width, h: o.height, shape: 'rectangle', fontFamily: o.fontFamily, weight: o.fontWeight, fontSize: o.fontSize, alignX: o.textXAlign, alignY: o.textYAlign }, font)
  // (relative steps, straight and curved: only where each ends counts)
  let y = 0, top = 0, start = 0
  for (const [, kind, numbers] of line.font.draw('H', 0, 0, 100, 0).d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const n = (numbers.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number), pairs = { m: 2, l: 2, q: 4, c: 6, v: 1 }[kind.toLowerCase()]
    if (/z/i.test(kind)) y = start // (closed: the next begins from there)
    if (!pairs) continue
    for (let at = pairs - 1; at < n.length; at += pairs) { y = kind === kind.toLowerCase() ? y + n[at] : n[at]; top = Math.min(top, y) }
    if (/m/i.test(kind)) start = y
  }
  return { o, line, height, capital: (-top / 100) * o.fontSize }
}
const ruled = (all) => Object.values(all).filter((o) => /^line-/.test(o.id)).sort((a, b) => a.y - b.y)

test('lines to write on end above the words under them, all of them, as far apart as each other', () => {
  const all = kept('sign', asDrawn(PAGES.signUp), 'a sign-up sheet for the bake sale'), lines = ruled(all), gaps = lines.slice(1).map((o, i) => o.y - lines[i].y)
  assert.equal(lines.length, 8)
  assert.ok(lines.at(-1).y + lines.at(-1).height + 6 <= ink(all.footer).top, `${lines.at(-1).y} ${ink(all.footer).top}`)
  assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 2, gaps.join(' '))
  assert.ok(Math.min(...gaps) > 34, 'room to write')
  // (a number that stands on each line stays with it; a line under a heading, and three lines nobody stands on, stay)
  const rows = [0, 1, 2, 3].flatMap((i) => [add(`n${i}`, `${i + 1}.`, 60, 300 + i * 60, 60, 40, { fontSize: 24 }), add(`line-${i}`, '', 60, 336 + i * 60, 500, 4, { backgroundColor: '#999999' })])
  const list = [page(816, 1056), add('t', 'Snacks', 60, 60, 600, 120, { fontSize: 80 }), add('line-t', '', 60, 190, 600, 4, { backgroundColor: '#999999' }), ...rows], same = kept('sign', list)
  for (const { ids: [id], y } of list.filter((op) => /^(?:n|line-)/.test(op.ids[0]))) assert.ok(Math.abs(same[id].y - y) <= 1, id)
})

test('a circle for looks lies over the end of no line; one behind the words stays', () => {
  const all = kept('page', asDrawn(PAGES.feedback), 'a feedback form'), circle = all['form-circle']
  for (const id of ['form-title', 'form-sub']) assert.ok(clear(circle, all[id]) >= 4, `${id} ${clear(circle, all[id])}`)
  const rule = all['form-divider']
  assert.ok(circle.x >= rule.x + rule.width || circle.y >= rule.y + rule.height || circle.y + circle.height <= rule.y, 'nor over the end of a rule')
  assert.ok(circle.width >= 65 && Math.abs(circle.width - circle.height) <= 1)
  assert.ok(circle.x + circle.width <= 5301 + 816)
  // (a large one behind a large headline is a picture, over its end too)
  const moon = kept('post', [page(1080, 1350), add('moon', '', 700, 210, 300, 300, { backgroundColor: '#f2c77c' }, 'circle'), add('t', 'Winter\nReading\nClub', 80, 300, 920, 440, { fontFamily: 'Fraunces', fontWeight: 800, fontSize: 116 }), add('d', 'Starts January 9', 80, 860, 920, 90, { fontSize: 64 })]).moon
  assert.deepEqual([moon.x, moon.y, moon.width, moon.height], [700, 210, 300, 300])
  const sun = kept('post', [page(1080, 1350), add('sun', '', 340, 200, 400, 400, { backgroundColor: '#f4c95d' }, 'ellipse'), add('t', 'Summer fair', 90, 330, 900, 140, { fontSize: 110 })]).sun
  assert.deepEqual([sun.x, sun.y, sun.width, sun.height], [340, 200, 400, 400])
})

test('a wide band with nothing on it takes the headline, in a color that reads there, and what is under it moves up', () => {
  for (const [rows, kind, band, title, next] of [[PAGES.signUp, 'sign', 'band', 'headline', 'subtitle'], [PAGES.feedback, 'page', 'form-band', 'form-title', 'form-sub']]) {
    const drew = asDrawn(rows), all = kept(kind, drew, 'open house'), was = new Map(rows.map((o) => [o.id, o])), letters = ink(all[title]), b = all[band]
    assert.ok(letters.top >= b.y && letters.foot <= b.y + b.height, title)
    // (its capitals as they are drawn stand in the middle, and its note is as high as its letters need: one too low grows downward in a file)
    const { o, line, height, capital } = capitals(all[title])
    assert.equal(height, o.height, title)
    assert.ok(Math.abs(o.y + line.y - capital / 2 - b.y - b.height / 2) <= o.fontSize * 0.03, `${title} ${o.y + line.y - capital / 2 - b.y - b.height / 2}`)
    assert.notEqual(all[title].foregroundColor, was.get(title).foregroundColor)
    assert.ok(all[next].y < was.get(next).y - 40, next)
    assert.equal(Object.keys(all).length, rows.length)
    // (nothing changes places, and nothing comes closer to the next than it was)
    const order = rows.filter((o) => ![band, title, 'form-circle', 'design-page'].includes(o.id)).map((o) => o.id)
    for (const [i, id] of order.slice(1).entries()) if (was.get(id).y > was.get(order[i]).y && !/^(?:line-|footer)/.test(id)) assert.ok(all[id].y - all[order[i]].y >= was.get(id).y - was.get(order[i]).y - 2, `${order[i]} ${id}`)
  }
  // a band that carries something, a thin one, one lower down, and one kept free for a picture stay as they are
  const stays = (operations, words) => { const all = kept('flyer', operations, words); return Object.fromEntries(operations.map(({ ids: [id], y }) => [id, Math.abs(all[id].y - y) <= 1])) }
  const under = [add('t', 'Open house', 60, 260, 696, 100, { fontSize: 70 }), add('d', 'Friday at six', 60, 420, 696, 60, { fontSize: 36 }), add('w', 'Room 12', 60, 560, 696, 60, { fontSize: 36 })], blue = { backgroundColor: '#1d4ed8' }
  for (const [first, words] of [[[add('band', '', 0, 0, 816, 150, blue), add('star', '', 380, 40, 60, 60, { backgroundColor: '#ffffff' }, 'star')]], [[add('band', '', 0, 0, 816, 40, blue)]], [[add('band', '', 0, 0, 816, 150, blue)], 'open house, leave room at the top for our photo']]) assert.ok(stays([page(816, 1056), ...first, ...under], words).t, words ?? first.length)
})

test('lines to fill in and boxes to tick, one under the other, begin at one left edge', () => {
  const all = kept('page', asDrawn(PAGES.feedback), 'a feedback form'), group = ['form-name', 'form-stylist', 'form-date', 'form-rating-label', 'form-q1', 'form-q2', 'form-q3', 'form-q4', 'form-comments-label'].map((id) => all[id])
  // (where the boxes of the form begin, which stand there already)
  for (const o of group) { assert.equal(o.textXAlign, 'left', o.id); assert.ok(Math.abs(o.x + 5 - all['form-comments'].x) <= 2, `${o.id} ${o.x + 5}`) }
  assert.deepEqual([all['form-title'].textXAlign, all['form-sub'].textXAlign, all['form-star-1'].textXAlign], ['middle', 'middle', 'middle'])
  // with no box beside them they stand in the middle of the page together, as wide as the longest of them
  const words = ['\u2610 Joyfully accepts', '\u2610 Regretfully declines with love', '\u2610 Needs a ride'], reply = kept('card', [page(480, 672), add('t', 'Kindly reply', 40, 60, 400, 80, { fontSize: 40 }), ...words.map((text, i) => add(`r${i}`, text, 40, 300 + i * 60, 400, 40, { fontSize: 20 }))])
  assert.equal(reply.r0.x, reply.r1.x)
  const long = ink(reply.r1).w
  assert.ok(Math.abs(reply.r1.x + 5 + long / 2 - 240) <= 4, `${reply.r1.x + 5 + long / 2}`)
  assert.equal(reply.t.textXAlign, 'middle')
  // one line alone, two beside each other, and words set to a side by whoever drew them stay
  const alone = kept('card', [page(480, 672), add('t', 'Raffle', 40, 60, 400, 80, { fontSize: 40 }), add('n', 'Name ________', 40, 300, 400, 40, { fontSize: 20 }), add('d', 'Good luck', 40, 380, 400, 40, { fontSize: 20 })])
  assert.deepEqual([alone.n.x, alone.n.textXAlign], [40, 'middle'])
  const pair = kept('card', [page(480, 672), add('t', 'Raffle', 40, 60, 400, 80, { fontSize: 40 }), add('n', 'Name ______', 20, 300, 210, 40, { fontSize: 20 }), add('d', 'Phone ______', 250, 300, 210, 40, { fontSize: 20 })])
  assert.deepEqual([pair.n.x, pair.d.x], [20, 250])
})

// The three cures above are for pages like the two they were made for: on any other the page stays as it was drawn.
const NAVY = '#1d3a5f', blue = { backgroundColor: NAVY }, sheetOf = page(816, 1056), top = (height = 150) => add('band', '', 0, 0, 816, height, blue), head = (words, y = 190) => add('t', words, 60, y, 696, 100, { fontSize: 70 })
const line = (id, text, y, fontSize = 36) => add(id, text, 60, y, 696, 60, { fontSize }), rule = (id, y, x = 60, width = 696) => add(id, '', x, y, width, 3, blue), box = (id, x, y, width, height, style) => add(id, '', x, y, width, height, { backgroundColor: '#c1561f', ...style })
const five = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], asks = ['Name', 'Email', 'Phone', 'Grade'], blanks = '_'.repeat(20)
const whole = (operations, kind = 'flyer', words) => {
  const all = kept(kind, operations, words)
  for (const { ids: [id], x, y, width, height, style } of operations) {
    const o = all[id]
    assert.deepEqual([o.x, o.y, o.width, o.height, o.textXAlign ?? 'middle', o.foregroundColor].map((v) => (typeof v === 'number' ? Math.round(v) : v)), [x, y, width, height, style.textXAlign ?? 'middle', style.foregroundColor], id)
  }
}

test('an empty band stays empty, and all under it where it was, when a drawing, a table, a card or a request speaks for it', () => {
  const day = [line('d', 'Saturday, June 6, 1 to 4 pm', 700), line('w', '14 Orchard Lane', 800)]
  const roof = add('roof', '', 278, 340, 260, 130, { backgroundColor: '#7a1f1f' }, 'triangle'), rows = [0, 1, 2, 3, 4, 5].map((i) => rule(`row${i}`, 400 + i * 90)), names = five.map((d, i) => add(`n${d}`, d, 70, 420 + i * 90, 130, 50, { fontSize: 26 }))
  const pages = {
    'a house of two shapes': [roof, box('wall', 308, 470, 200, 170), box('door', 383, 560, 50, 80, { backgroundColor: '#fff9f0' }), ...day],
    'a table with a line down it': [...rows, add('up', '', 220, 400, 3, 453, blue), ...names, line('f', 'Thank you', 920, 30)],
    'a table with a line down its side that touches none of the rows': [...rows, add('up', '', 40, 400, 3, 453, blue), ...names, line('f', 'Thank you', 920, 30)],
    'a table whose line runs through the names': [...rows, add('up', '', 104, 400, 3, 453, blue), ...names, line('f', 'Thank you', 920, 30)],
    'a card with words on it': [box('card', 108, 360, 600, 300), line('d', 'Saturday, June 6', 430), line('w', '14 Orchard Lane', 540), line('f', 'All welcome', 800)],
    'a tall photo box beside three lines': [box('photo', 60, 360, 300, 400), ...['Saturday', 'Noon', 'Room 12'].map((words, i) => add(`l${i}`, words, 400, 380 + i * 130, 356, 60, { fontSize: 36 })), line('f', 'All welcome', 860)],
    'boxes that touch': [...[0, 1, 2].map((i) => box(`b${i}`, 108 + i * 200, 420, 200, 160)), ...day],
    'one ring in another': [add('ring', '', 308, 380, 200, 200, { backgroundColor: '#c1361f' }, 'circle'), add('hole', '', 348, 420, 120, 120, { backgroundColor: '#fff9f0' }, 'circle'), ...day],
    'an arrow alone': [add('arrow', '', 358, 400, 100, 160, blue, 'rarrow'), ...day],
    'a frame with no color of its own': [add('frame', '', 108, 360, 600, 260, { borderWidth: 3, borderColor: NAVY }, 'roundedrectangle'), line('d', 'Saturday, June 6', 460), line('w', '14 Orchard Lane', 800)],
  }
  for (const [name, under] of Object.entries(pages)) try { whole([sheetOf, top(), head('Open house'), ...under]) } catch (error) { error.message = `${name}: ${error.message}`; throw error }
  // (what belongs to the headline is not torn off it, and a page set to one side has nothing in the middle)
  const left = { textXAlign: 'left' }, side = [{ ...head('Open house'), style: { ...head('').style, ...left } }, ...[line('d', 'Saturday at noon', 420), line('w', 'Room 12', 620)].map((op) => ({ ...op, style: { ...op.style, ...left } }))]
  const mine = { 'a headline in two notes': [add('t', 'Summer', 60, 180, 696, 90, { fontSize: 70 }), add('t2', 'Reading Club', 60, 265, 696, 90, { fontSize: 70 }), ...day], 'a second half a little smaller': [head('Summer', 170), add('t2', 'Reading Club', 60, 270, 696, 80, { fontSize: 50 }), ...day], 'a rule under the headline': [head('Open house'), rule('u', 296, 258, 300), ...day], 'a thicker rule, farther down': [head('Open house'), box('u', 258, 330, 300, 12), ...day], 'a page set left': side }
  for (const [name, under] of Object.entries(mine)) try { whole([sheetOf, top(), ...under]) } catch (error) { error.message = `${name}: ${error.message}`; throw error }
  const plain = [sheetOf, top(), head('Open house', 230), line('d', 'Friday at six', 420), line('w', 'Room 12', 560)]
  for (const words of ['open house, leave the top empty for our stamp', 'open house, the top blank please', 'open house with free space above', 'open house on our letterhead', 'puertas abiertas, arriba vacío para el sello', 'Tag der offenen Tür, oben frei für den Stempel', 'portes ouvertes, le haut vide pour le tampon', 'porte aperte, in alto uno spazio per il timbro', 'casa aberta, em cima um espaço para o carimbo']) whole(plain, 'flyer', words)
  // (the same page with no such word is the case it was made for, on a Friday too; and so is a table of boxes that stand apart)
  for (const words of ['open house', 'Freitag um sechs']) assert.ok(kept('flyer', plain, words).t.y < 60, words)
  const table = kept('sign', [sheetOf, top(), head('Snack duty'), line('s', 'One name per day', 300, 28), ...five.flatMap((d, i) => [add(`n${d}`, d, 60, 410 + i * 90, 130, 50, { fontSize: 26 }), add(`box${d}`, '', 210, 395 + i * 90, 546, 80, { borderWidth: 2, borderColor: NAVY })]), line('f', 'Thank you', 920, 30)])
  assert.ok(table.t.y < 60)
  for (const d of five) assert.ok(Math.abs(table[`n${d}`].y + 25 - table[`box${d}`].y - 40) <= 2, d)
})

test('lines to fill in keep their place on a card, beside dots to a price, over the name of who signs, and wherever one of them would stay behind', () => {
  const form = asks.map((ask, i) => add(ask, `${ask} ${blanks}`, 60, 300 + i * 100, 696, 50, { fontSize: 26 })), title = add('t', 'Volunteer form', 60, 60, 696, 90, { fontSize: 54 }), card = (x, y, width, height) => add('card', '', x, y, width, height, { backgroundColor: '#ffffff' })
  const pages = {
    'boxes to tick on a card': [page(480, 672, '#f3e9dc'), card(40, 40, 400, 592), add('t', 'Kindly reply', 40, 80, 400, 80, { fontSize: 40 }), ...['\u2610 Joyfully accepts', '\u2610 Regretfully declines', '\u2610 Needs a ride'].map((words, i) => add(`r${i}`, words, 40, 300 + i * 60, 400, 40, { fontSize: 20 })), add('by', 'by June 1', 40, 540, 400, 40, { fontSize: 18 })],
    'two boxes to tick': [page(480, 672), add('t', 'Kindly reply', 40, 80, 400, 80, { fontSize: 40 }), ...['\u2610 Joyfully accepts', '\u2610 Regretfully declines'].map((words, i) => add(`r${i}`, words, 40, 300 + i * 60, 400, 40, { fontSize: 20 }))],
    'a form on a card': [sheetOf, card(60, 60, 696, 936), { ...title, y: 110 }, ...form, line('f', 'Return to the front office', 860, 22)],
    'a form on a white sheet of its own': [page(816, 1056, '#e8eef7'), card(0, 160, 816, 896), { ...title, y: 40 }, ...form.map((op) => ({ ...op, x: 0, width: 816 }))],
    'a menu with dots to the prices': [sheetOf, title, ...['Espresso', 'Flat white', 'Lemon cake', 'Soup of the day'].flatMap((dish, i) => [add(`m${i}`, `${dish} ${'.'.repeat(24 - i * 3)} ${i + 2}.50`, 60, 260 + i * 150, 696, 50, { fontSize: 28 }), add(`d${i}`, 'made this morning', 60, 310 + i * 150, 696, 40, { fontSize: 20 })])],
    'lines to sign with a name under each': [page(1056, 816), add('t', 'Certificate of Merit', 60, 80, 936, 110, { fontSize: 70 }), ...['Principal', 'Coach', 'Date'].flatMap((who, i) => [add(`l${i}`, blanks, 60, 330 + i * 140, 936, 40, { fontSize: 24 }), add(`c${i}`, who, 60, 375 + i * 140, 936, 34, { fontSize: 20 })])],
    'two columns, rows apart': [sheetOf, title, ...[0, 1, 2].flatMap((i) => [add(`a${i}`, `Name ${i} ________`, 60, 260 + i * 120, 330, 40, { fontSize: 24 }), add(`b${i}`, `Phone ${i} ________`, 420, 310 + i * 120, 330, 40, { fontSize: 24 })])],
    'a small line of help under each': [sheetOf, title, ...form.flatMap((op, i) => [op, add(`h${i}`, 'as on your badge', 60, 350 + i * 100, 696, 34, { fontSize: 18 })])],
    'help under the last one only': [sheetOf, title, ...form, add('h', 'as on your badge', 60, 652, 696, 34, { fontSize: 18 })],
    'a heading between them': [sheetOf, title, ...form.map((op, i) => ({ ...op, y: i < 2 ? op.y : op.y + 100 })), line('part', 'About the child', 495, 40)],
    'a form that reads from the right': [sheetOf, title, ...['\u05e9\u05dd', '\u05d8\u05dc\u05e4\u05d5\u05df', '\u05db\u05ea\u05d5\u05d1\u05ea'].map((ask, i) => ({ ...form[i], text: `${ask} ${blanks}` }))],
    'a round picture beside them': [sheetOf, title, ...form, add('sun', '', 90, 380, 120, 120, { backgroundColor: '#f4c95d' }, 'circle')],
    'a box in the middle between them': [sheetOf, title, ...form.map((op, i) => ({ ...op, y: i < 2 ? op.y : op.y + 200 })), box('b', 258, 470, 300, 120)],
  }
  for (const [name, operations] of Object.entries(pages)) try { whole(operations, 'page') } catch (error) { error.message = `${name}: ${error.message}`; throw error }
  // (the same lines alone on the page do begin at one edge)
  const alone = kept('page', [sheetOf, title, ...form])
  assert.deepEqual(asks.map((ask) => [alone[ask].textXAlign, alone[ask].x === alone.Name.x]), asks.map(() => ['left', true]))
})

test('lines to write on that are part of a table, and a circle that is part of a drawing or one of several, stay whole', () => {
  const grid = [0, 1, 2, 3, 4, 5].map((i) => rule(`row${i}`, 400 + i * 80)), foot = line('f', 'Thank you', 755, 30)
  whole([sheetOf, head('Snack duty', 60), ...grid, add('up', '', 220, 400, 3, 403, blue), foot])
  const words = line('d', 'Saturday, June 6, from one to four', 300), round = (id, x, y, size, color = '#e8b4b8') => add(id, '', x, y, size, size, { backgroundColor: color }, 'circle')
  whole([sheetOf, head('Open house', 60), round('ring', 640, 260, 150), round('hole', 665, 285, 100, '#fff9f0'), words])
  whole([sheetOf, head('Open house', 60), ...[0, 1, 2].map((i) => round(`dot${i}`, 640, 260 + i * 200, 150)), words])
  whole([sheetOf, head('Open house', 60), round('flower', 640, 260, 150), box('stem', 710, 400, 8, 200), words])
})
