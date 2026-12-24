// Words that used to come out wrong whatever the model answered: names too long for a small page, a title of three lines, twenty
// dishes, capitals with accents, pieces put in one place. Each is set by the real layout and measured (server/design/measure.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { paint, setWords, smallest } from '../web/app/server/design/layout.mjs'
import { clearOf } from '../web/app/server/design/measure.mjs'
import { onDrawing, readOn } from '../web/app/server/design/look.mjs'
import { rgbOf, contrast } from '../web/app/server/design/color.mjs'
import { readDrawing } from '../web/app/server/design/drawing.mjs'
import { composeDesign } from '../web/app/server/design/page.mjs'
import { PAIRS } from '../web/app/server/design/pairs.mjs'

const NOW = new Date('2026-12-21T12:00:00Z')
const of = (text) => designContext(kindIn(text), text, null, NOW)
const words = (...list) => list.map(([level, text], i) => ({ n: i + 1, text, by: 'them', level }))
const place = (n, left, top, width, height, align = 'left', on = 'page') => [n, { left, top, width, height, align, on }]
const idea = (more = {}) => ({ move: 'type', pair: 'poster', places: new Map(), art: { left: 0, top: 0, width: 100, height: 100, off: [] }, ...more })
const flat = (text) => text.replace(/\s+/g, '')
/** Every piece on the page, whole, inside its margins, clear of the others and large enough. */
function holds(set, list, design) {
  assert.ok(set, 'there is a design')
  assert.equal(set.items.length, list.length)
  const { least } = smallest(design)
  for (const [i, item] of set.items.entries()) {
    assert.equal(flat(item.lines.join('')), flat(list[i].text), 'not a letter is lost')
    assert.ok(item.size >= least - 0.1, `${item.text}: ${item.size}`)
    assert.ok(item.ink.x >= set.safe.x - 1 && item.ink.x + item.ink.w <= set.safe.r + 1 && item.ink.y >= set.safe.y - 1 && item.ink.y + item.ink.h <= set.safe.b + 1, item.text)
    for (const other of set.items.slice(0, i)) assert.ok(item.ink.x >= other.ink.x + other.ink.w || other.ink.x >= item.ink.x + item.ink.w || item.ink.y >= other.ink.y + other.ink.h || other.ink.y >= item.ink.y + item.ink.h, `${item.text} clear of ${other.text}`)
  }
}

test('two long names on a small card, a long word on a bookmark and a long address are a design, not a failure', () => {
  for (const [ask, list] of [
    ['An invitation for Maximiliana Wolfeschlegelsteinhausen and Bartholomäus Quetzalcoatlson-Vandenbroucke, June 19 at 4 pm, Glen Arbor Lighthouse', words(['headline', 'Maximiliana Wolfeschlegelsteinhausen and Bartholomäus Quetzalcoatlson-Vandenbroucke'], ['second', 'June 19 at 4 pm'], ['small', 'Glen Arbor Lighthouse'])],
    ['A bookmark for the Wolfeschlegelstein Library, open Monday to Saturday, 10 to 6', words(['headline', 'Wolfeschlegelstein Library'], ['small', 'Open Monday to Saturday'], ['small', '10 to 6'])],
    ['A bookmark for the library, readers@wolfeschlegelsteinlibrary.example', words(['headline', 'The library'], ['small', 'readers@wolfeschlegelsteinlibrary.example'])],
  ]) for (const { id } of PAIRS) for (const move of ['type', 'close']) {
    const design = of(ask), set = setWords(idea({ pair: id, move }), list, design)
    holds(set, list, design)
    const [head, ...rest] = set.items
    assert.ok(rest.every((item) => item.size < head.size), `${id}: the headline is still the largest`)
  }
})

test('a title of ten words takes the lines it needs to be a headline', () => {
  const list = words(['headline', 'The Eleventh Annual Lower Valley Heirloom Tomato and Pickle Exchange'], ['second', 'Saturday, August 14'], ['small', 'Grange Hall'])
  const design = of(`A flyer: ${list.map(({ text }) => text).join(', ')}`), set = setWords(idea(), list, design)
  holds(set, list, design)
  assert.ok(set.items[0].lines.length > 3)
  assert.ok(set.items[0].size > design.page.width * 0.11, String(set.items[0].size))
  // a short one is not cut into a ladder
  const short = words(['headline', 'Free croissants for all'], ['small', 'Saturday'])
  assert.ok(setWords(idea(), short, of('A flyer: Free croissants for all, Saturday')).items[0].lines.length <= 3)
})

test('the marks over capitals keep to the margin as the capitals do', () => {
  const list = words(['headline', 'Žižkov Ångström'], ['small', 'April 17']), design = of('A poster: Žižkov Ångström, April 17')
  for (const { id, head } of PAIRS) {
    const set = setWords(idea({ pair: id }), list, design), [item] = set.items
    holds(set, list, design)
    const first = item.lines[0], plain = setWords(idea({ pair: id }), words(['headline', 'Zizkov Angstrom'], ['small', 'April 17']), design).items[0]
    assert.ok(item.rise > 0.08, `${id}: ${first} stands ${item.rise} em over ${head.family}'s capitals`)
    assert.equal(plain.rise, 0)
  }
})

const SALE = words(['headline', 'Yard sale'], ['second', 'Feb 6 and 7'], ['small', '8 am to 2 pm'], ['small', '77 Quail Run Rd, Bend'], ['small', 'Cash only'])
const SALE_ASK = 'A flyer: Yard sale, Feb 6 and 7, 8 am to 2 pm, 77 Quail Run Rd, Bend. Cash only'
test('a short fact in a narrow place stays on one line, on the side it was put', () => {
  const design = of(SALE_ASK)
  for (const align of ['right', 'center', 'left']) {
    const left = { right: 80, center: 42, left: 6 }[align]
    const places = new Map([place(1, 6, 6, 88, 30, align), ...[2, 3, 4, 5].map((n) => place(n, left, 50 + n * 7, 14, 5, align))])
    const set = setWords(idea({ places, move: 'close' }), SALE, design)
    holds(set, SALE, design)
    for (const item of set.items.slice(1)) {
      assert.deepEqual(item.lines, [item.text], align)
      const side = { right: item.ink.x + item.ink.w - (0.94 * design.page.width), center: item.ink.x + item.ink.w / 2 - 0.49 * design.page.width, left: item.ink.x - 0.06 * design.page.width }[align]
      assert.ok(Math.abs(side) < design.page.width * 0.04, `${item.text}, ${align}: ${side}`)
    }
  }
  // beside another column it keeps to its own
  const columns = new Map([place(1, 6, 6, 88, 30), place(2, 6, 60, 16, 5), place(3, 26, 60, 60, 5), place(4, 6, 80, 40, 5), place(5, 6, 86, 40, 5)])
  const set = setWords(idea({ places: columns, move: 'close' }), SALE, design)
  assert.ok(set.items[1].lines.length > 1)
})

test('pieces put in one place are read in their order, and those with no place stand together at the foot', () => {
  const design = of(SALE_ASK)
  for (const align of ['left', 'center', 'right']) for (const move of ['type', 'close']) {
    const set = setWords(idea({ move, places: new Map([1, 2, 3, 4, 5].map((n) => place(n, 10, 40, 40, 10, align))) }), SALE, design)
    holds(set, SALE, design)
    const order = [...set.items].sort((a, b) => a.ink.y - b.ink.y).map(({ n }) => n)
    assert.deepEqual(order, [1, 2, 3, 4, 5], `${move}, ${align}`)
  }
  const set = setWords(idea(), SALE, design), small = set.items.filter(({ level }) => level === 'small').sort((a, b) => a.ink.y - b.ink.y)
  holds(set, SALE, design)
  small.slice(1).forEach((item, i) => assert.ok(item.ink.y - small[i].ink.y < item.size * 2.6, `${item.text} is near the one above it`))
})

const DISHES = ['Grilled leeks, romesco 9', 'Tomato toast 7', 'Anchovies on butter 8', 'Whipped feta, honey 9', 'Fried artichokes 11', 'Mussels, cider 16', 'Hake, white beans 24', 'Lamb shoulder, mint 27', 'Pork chop, plums 25', 'Mushroom rice 19', 'Eggplant, tahini 17', 'Green salad 6', 'Potatoes, aioli 6', 'Bread and oil 4', 'Lemon tart 9', 'Chocolate mousse 9', 'Cheese, quince 12', 'House red, glass 8', 'House white, glass 8', 'Cider, bottle 7']
test('twenty dishes are a list a guest can read: two columns, each part under its own heading', () => {
  const small = (some) => some.map((text) => ['small', text])
  const list = words(['headline', 'Tolliver'], ['second', 'Small'], ...small(DISHES.slice(0, 8)), ['second', 'Large'], ...small(DISHES.slice(8, 14)), ['second', 'After'], ...small(DISHES.slice(14)))
  for (const kind of ['menu', 'instagram post', 'menu, 5.5 x 8.5 inches']) {
    const design = of(`A ${kind}: ${list.map(({ text }) => text).join(', ')}`)
    const one = new Map([place(1, 6, 5, 88, 15), ...list.slice(1).map(({ n }) => place(n, 6, 20 + n * 3, 50, 3))])
    for (const places of [new Map(), one]) {
      const set = setWords(idea({ places, move: 'close' }), list, design)
      holds(set, list, design)
      if (places.size && !set.plain) continue
      const [, first, ...rest] = set.items, columns = new Set(set.items.slice(1).map((item) => Math.round(item.ink.x)))
      assert.equal(columns.size, 2, kind)
      assert.ok(first.ink.y > set.items[0].ink.y + set.items[0].ink.h)
      // in the order of the menu, down one column and then the other, and none cut from its heading
      let last = first
      for (const item of rest) { assert.ok(item.ink.x > last.ink.x + 5 ? item.level === 'second' || item.ink.y <= first.ink.y + item.size * 3 : item.ink.y > last.ink.y, item.text); last = item }
      for (const [i, item] of set.items.entries()) if (item.level === 'second' && set.items[i - 1].level === 'small' && Math.abs(set.items[i - 1].ink.x - item.ink.x) < 5) {
        const above = item.ink.y - set.items[i - 1].ink.y - set.items[i - 1].ink.h, below = set.items[i + 1].ink.y - item.ink.y - item.ink.h
        assert.ok(above > below, `${item.text}: ${above} above, ${below} below`)
      }
    }
  }
})

const COLORS = { page: '#14264a', words: '#f7efdc', main: '#eda31d', second: '#2b62b8', loud: '#f0745c' }
/** A picture 360 wide of one filled box on the page's color. */
function picture(design, [x1, y1, x2, y2], on = COLORS.main, page = COLORS.page) {
  const width = 360, k = width / design.page.width, height = Math.round(design.page.height * k), data = new Uint8Array(width * height * 3)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set(rgbOf(x >= x1 * k && x < x2 * k && y >= y1 * k && y < y2 * k ? on : page), (y * width + x) * 3)
  return { data, width, height }
}
const crossing = (item, [x1, y1, x2, y2]) => { const { x, y, w, h } = item.ink, over = Math.max(0, Math.min(x2, x + w) - Math.max(x1, x)) * Math.max(0, Math.min(y2, y + h) - Math.max(y1, y)) / (w * h); return over > 0.03 && over < 0.97 }

test('a drawing whose edge runs through an address stands beside it, still running off the page where it did', () => {
  const design = of(SALE_ASK), { width: W, height: H } = design.page, close = idea({ move: 'close', colors: COLORS })
  const set = setWords(close, SALE, design), items = paint(set, close).items, at = [W * 0.12, H * 0.4, W + 60, H * 0.95]
  const made = { set: { ...set, items }, colors: COLORS, parts: [{ group: 'main', full: at }] }
  assert.ok(items.slice(1).some((item) => crossing(item, at)))
  const { scale, x, y } = clearOf(made, picture(design, at), { idea: close, design })
  const to = [at[0] * scale + x, at[1] * scale + y, at[2] * scale + x, at[3] * scale + y]
  assert.deepEqual(items.slice(1).filter((item) => crossing(item, to)).map(({ text }) => text), [])
  assert.ok(to[2] > W && to[0] > 0 && to[1] > 0 && to[3] < H)
  assert.ok((Math.min(W, to[2]) - to[0]) * (to[3] - to[1]) > W * H * 0.06, 'it is still a picture')
  // one that stands clear, and a design of type alone, are left as they are
  const clear = [W * 0.6, H * 0.45, W * 0.9, H * 0.6]
  assert.equal(clearOf({ ...made, parts: [{ group: 'main', full: clear }] }, picture(design, clear), { idea: close, design }), null)
  assert.equal(clearOf(made, picture(design, at), { idea: idea(), design }), null)
})

test('a list on two colors is one color where one can be read on both, not one color for each line', () => {
  const design = of(SALE_ASK), { width: W, height: H } = design.page, close = idea({ move: 'close', colors: { ...COLORS, page: '#c8372d', words: '#c39a3a' } })
  const set = setWords(close, SALE, design), items = set.items.map((item) => ({ ...item, color: item.n === 4 ? '#f7efdc' : '#c39a3a' })), small = items.filter(({ level }) => level === 'small')
  const middle = small[1].ink.y - 4, bare = picture(design, [0, middle, W, H], '#e8dcc5', '#c98a80')
  const hexes = readOn({ set: { ...set, items }, colors: close.colors }, [{ id: 'contrast', part: '4' }], bare, design)
  assert.equal(new Set(small.map(({ n }) => hexes[n])).size, 1)
  for (const back of ['#e8dcc5', '#c98a80']) assert.ok(contrast(hexes[3], back) >= 4.5, `${hexes[3]} on ${back}`)
})

test('a drawing in nearly the page\'s own color is drawn in one that can be seen; theirs stay theirs', () => {
  const design = of(SALE_ASK), set = setWords(idea({ move: 'close' }), SALE, design)
  const colors = { page: '#7fae50', words: '#22301a', main: '#86b45a', second: '#86b058', loud: '#f7efdc' }
  assert.equal(paint(set, idea({ move: 'close', colors })).colors.main, '#f7efdc')
  assert.ok(contrast(paint(set, idea({ move: 'close', colors: { ...colors, loud: '#80ad52' } })).colors.main, colors.page) >= 1.8)
  const theirs = paint(set, idea({ move: 'close', colors, fixed: new Set(['main']) })).colors
  assert.equal(theirs.main, colors.main)
  assert.ok(contrast(theirs.page, theirs.main) >= 1.8 && contrast(theirs.words, theirs.page) >= 4.5)
})

test('a long list that runs over the drawing: how much of it does is counted, and the drawing can be made faint', () => {
  const design = of(SALE_ASK), { width: W, height: H } = design.page, close = idea({ move: 'close', colors: COLORS }), made = { set: setWords(close, SALE, design), colors: close.colors }
  assert.equal(onDrawing(made, picture(design, [0, 0, 1, 1], '#c8372d', COLORS.page), design), 0)
  assert.ok(onDrawing(made, picture(design, [0, 0, W, H], '#c8372d', COLORS.page), design) >= SALE.filter(({ level }) => level !== 'headline').length - 1)
  const drawing = readDrawing('<svg viewBox="0 0 816 1056"><title>x</title><g id="main"><circle cx="400" cy="600" r="300" fill="main"/></g></svg>', { width: W, height: H })
  const fill = (change) => { const { notes } = composeDesign({ idea: { ...close, places: new Map() }, words: SALE, design, drawing, change }); return notes.find(({ style }) => style.artwork).style.artwork.tokens.main }
  assert.equal(fill({}), COLORS.main)
  const faint = fill({ art: { faint: 0.2 } })
  assert.ok(contrast(faint, COLORS.page) < 1.6 && contrast(COLORS.words, faint) >= 4.5, faint)
})
