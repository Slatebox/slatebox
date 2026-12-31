// The pages code lays out (web/app/server/design/compose.mjs): named compositions with a place for everything, lists with a column of
// prices, words that read on what is behind them, and one graphic of ours on a page of type. Held over forty things people asked for.
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON, validatePlan } from 'slateboxjs/operations'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { matchDesignAction, runDesignAction } from '../web/app/imports/api/common/design/actions.mjs'
import { LINES, PATTERN, optionsOf, readPages, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { LAYOUTS, arranged, pageColors, pagesFor } from '../web/app/server/design/compose.mjs'
import { contrast, hslOf, quarrels } from '../web/app/server/design/color.mjs'
import { setWords } from '../web/app/server/design/layout.mjs'
import { least, faultsOf } from '../web/app/server/design/measure.mjs'
import { composeDesign } from '../web/app/server/design/page.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { writesFor } from '../web/app/server/design/runs.mjs'
import { PAGE_REQUESTS } from './fixtures/design-pages.mjs'

const NOW = new Date('2026-12-26T12:00:00Z')
const request = (id) => PAGE_REQUESTS.find((one) => one.id === id)
const designFor = ({ kind, ask }) => designContext(designOf(kind), ask, null, NOW)
const typeIdea = (one, more = {}) => ({ move: 'type', idea: 'x', picture: '', touch: '', empty: '', pair: one.pair, colors: one.colors, art: { left: 0, top: 0, width: 100, height: 100, off: [] }, places: new Map(), ...more })
const drawnIdea = (one, move) => ({ ...typeIdea(one), move, picture: 'p' })
const three = (one, design = designFor(one)) => pagesFor([typeIdea(one), drawnIdea(one, 'close'), drawnIdea(one, 'many')], design, one.words)
const inLayout = (one, layout, design = designFor(one)) => { const made = composeDesign({ idea: typeIdea(one, { layout }), words: one.words, design, drawing: null }); return made?.set.layout === layout ? made : null }
const kept = (one, made, design = designFor(one)) => {
  const writes = writesFor({ label: design.label, message: one.ask, design }, made.notes, { nodes: [] }, 's1', { pages: true })
  return { writes, slate: writes.reduce((slate, { input }) => applyPlanToJSON(slate, structuredClone(input.plan)).slate, { options: {}, nodes: [] }) }
}
const said = (text) => text.replace(/\s+/g, ' ').trim()
const boxOfWords = ({ ink }) => ({ x1: ink.x, y1: ink.y, x2: ink.x + ink.w, y2: ink.y + ink.h })

test('the three pages of a request are three named pages, never the same one twice', () => {
  for (const one of PAGE_REQUESTS) {
    // (a column beside a picture is another page where the picture stands elsewhere)
    const ideas = three(one), pages = ideas.map(({ layout, spot = '' }) => `${layout} ${spot}`)
    assert.equal(new Set(pages).size, 3, `${one.id}: ${pages}`)
    assert.ok(ideas.every(({ layout }) => LAYOUTS.includes(layout)), `${one.id}: ${pages}`)
  }
})

test('an upright, a square, a wide and a thin page each have at least six ways to be laid out', () => {
  const one = request('s07'), few = { ...request('s09'), words: request('s09').words.slice(0, 5) }
  for (const [name, width, height, words] of [['upright', 816, 1056, one], ['square', 1080, 1080, one], ['wide', 1920, 1080, one], ['thin', 1920, 480, few]]) {
    const design = { ...designFor(words) }, on = { ...design, page: { ...design.page, width, height } }
    const fits = LAYOUTS.filter((layout) => inLayout(words, layout, on))
    assert.ok(fits.length >= 6, `${name}: ${fits}`)
  }
})

test('every page of the forty: all their words, nothing cut, met or too small, and each reads on what is really behind it', async () => {
  const uses = new Set()
  for (const one of PAGE_REQUESTS) {
    const design = designFor(one), [idea] = three(one, design), made = composeDesign({ idea, words: one.words, design, drawing: null })
    assert.equal(made.set.layout, idea.layout, `${one.id} was laid out as chosen`)
    uses.add(idea.layout)
    const put = made.set.items.map(({ text }) => text.replace(/\s+/g, '')).join(' ')
    for (const { text } of one.words) for (const piece of said(text).split(' ')) assert.ok(put.includes(piece), `${one.id}: ${piece} of "${text}" is not on the page`)
    const words = made.notes.filter((note) => note.shape?.name === 'words').map(({ ids }) => ids[0])
    const bare = await pixelsOf(await (await pictureOf(made.notes, design.page))({ width: 300, hide: words }))
    assert.deepEqual(faultsOf(made, { idea, words: one.words, design, bare }).filter(({ id }) => id !== 'facts').map(({ id, part }) => `${id}:${part}`), [], one.id)
    // nothing but flat color is no design: a band, a pattern, a frame or a rule of ours is on each
    assert.ok(made.set.marks.length > 0, `${one.id} has one graphic of ours`)
    // the space is planned: no strip as high as a third of the page with nothing in it
    const filled = [...made.set.items.map(boxOfWords), ...made.set.marks.map(({ box }) => ({ y1: box.y, y2: box.y + box.h }))].sort((a, b) => a.y1 - b.y1)
    let end = 0, hole = 0
    for (const { y1, y2 } of filled) { hole = Math.max(hole, y1 - end); end = Math.max(end, y2) }
    hole = Math.max(hole, design.page.height - end)
    assert.ok(hole < design.page.height / 3, `${one.id} ${idea.layout}: ${Math.round((hole / design.page.height) * 100)}% of the page is empty in one strip`)
  }
  assert.ok(uses.size >= 6, `first pages used: ${[...uses]}`)
})

test('an item is never cut by a band of color or a block', () => {
  for (const one of PAGE_REQUESTS) for (const layout of LAYOUTS.filter((name) => !['column', 'between'].includes(name))) {
    const made = inLayout(one, layout)
    for (const item of made?.set.items ?? []) for (const { box, slot, thin } of made.set.marks) {
      if (!slot || thin) continue
      const { x1, y1, x2, y2 } = boxOfWords(item), wide = Math.min(x2, box.x + box.w) - Math.max(x1, box.x), high = Math.min(y2, box.y + box.h) - Math.max(y1, box.y)
      if (wide < 2 || high < 2) continue
      assert.ok(wide > (x2 - x1) * 0.97 && high > (y2 - y1) * 0.9, `${one.id} ${layout}: an edge runs through "${said(item.text)}"`)
    }
  }
})

test('prices stand in a column: one right edge, on the line of their dish, both of one size, under the heading of their group', () => {
  const one = request('s05'), dishes = one.words.filter(({ kind, price }) => kind === 'item' && price)
  for (const layout of ['calm', 'banner', 'table', 'side']) {
    const { set } = inLayout(one, layout), prices = set.items.filter(({ part }) => part === 'price'), names = set.items.filter(({ part }) => part === 'item')
    assert.equal(prices.length, dishes.length, layout)
    assert.ok(new Set(prices.map(({ ink }) => Math.round(ink.x + ink.w))).size <= 2, `${layout}: a column has one right edge (two when the list stands in two)`)
    for (const [i, price] of prices.entries()) {
      const name = names.find(({ n }) => n === Math.floor(price.n))
      assert.equal(said(price.text), dishes[i].price)
      assert.equal(said(name.text), dishes[i].item, 'the name alone, without its price')
      assert.equal(price.size, name.size)
      assert.ok(Math.abs(price.ink.y - name.ink.y) < 1, `${layout}: ${dishes[i].price} stands on the line of ${dishes[i].item}`)
    }
    const at = (text) => set.items.find((item) => said(item.text) === text)
    assert.ok(at('Tacos').ink.y < at('Al pastor').ink.y && at('Drinks').ink.y < at('Horchata').ink.y)
    assert.ok(Math.abs(at('Tacos').ink.x - at('Al pastor').ink.x) < 1 && Math.abs(at('Drinks').ink.x - at('Horchata').ink.x) < 1)
  }
  // a line that is no dish stays one note, a price in it too
  const plain = one.words.map((word) => (word.kind === 'item' ? { ...word, kind: 'about' } : word))
  assert.equal(composeDesign({ idea: typeIdea(one, { layout: 'calm' }), words: plain, design: designFor(one), drawing: null }).set.items.filter(({ part }) => part === 'price').length, 0)
})

test('a long list is one save all the same, and loses no price', () => {
  const dishes = Array.from({ length: 27 }, (_, i) => ({ text: `Dish ${i + 1} $${i + 3}`, kind: 'item', group: '', item: `Dish ${i + 1}`, price: `$${i + 3}` }))
  const one = { kind: 'menu', ask: `menu for the Corner Room: ${dishes.map(({ text }) => text).join(', ')}`, pair: request('s05').pair, colors: request('s05').colors, words: [{ text: 'The Corner Room', kind: 'headline', level: 'headline' }, ...dishes].map((word, i) => ({ n: i + 1, by: 'them', level: 'small', ...word })) }
  let fits = 0
  for (const layout of LAYOUTS) {
    const made = inLayout(one, layout)
    if (!made) continue
    fits += 1
    assert.ok(made.notes.length <= 50, `${layout}: ${made.notes.length} notes`)
    const put = made.set.items.map(({ text }) => said(text)).join(' ')
    for (const { price } of dishes) assert.ok(put.includes(price), `${layout}: ${price}`)
  }
  assert.ok(fits >= 3, `${fits} pages hold it`)
})

test('a price list in the smallest type has the dots of its rows too', () => {
  const groups = { Cuts: ['Long hair $65', 'Short hair $45', 'Kids under 10 $25', 'Bang trim $12'], Color: ['Root touch-up $80', 'Full color $120', 'Balayage $210', 'Gloss $45'], Care: ['Deep conditioning $35', 'Blowout $40'] }
  const rows = Object.entries(groups).flatMap(([group, list]) => [{ text: group, kind: 'heading', group }, ...list.map((text) => { const [, item, price] = /^(.*) (\$\d+)$/.exec(text); return { text, kind: 'item', group, item, price } })])
  const one = { kind: 'menu', ask: 'price list for Juniper Hair', pair: 'soft-serif', colors: request('s05').colors, words: [{ text: 'Juniper Hair', kind: 'headline', level: 'headline' }, ...rows, { text: 'Book at 555-0142', kind: 'fact', answer: true }].map((word, i) => ({ n: i + 1, by: 'them', level: 'small', ...word })) }
  const small = LAYOUTS.map((layout) => inLayout(one, layout)).filter((made) => made && Math.min(...made.set.items.map(({ size }) => size)) < 22)
  assert.ok(small.length > 0)
  assert.ok(small.some(({ set }) => set.marks.some(({ thin, svg }) => thin && svg)))
})

test('the leading fact is large: the figure of a sale, the day of an event; a page without one has none', () => {
  const sale = request('o07'), figure = inLayout(sale, 'figure')?.set.items ?? [], big = Math.max(...figure.map(({ size }) => size))
  assert.match(figure.find(({ size }) => size === big).text, /\d/)
  assert.equal(inLayout({ ...request('s09'), words: [{ n: 1, text: 'Soil and water', kind: 'headline', level: 'headline', by: 'them' }, { n: 2, text: 'Ana Ruiz', kind: 'from', level: 'small', by: 'them' }] }, 'figure'), null)
})

test('a ticket has a stub, and a number on it only when they gave one', () => {
  const one = request('s20'), [idea] = three(one)
  assert.equal(idea.layout, 'ticket')
  const { set } = composeDesign({ idea, words: one.words, design: designFor(one), drawing: null })
  assert.ok(set.marks.some(({ box, svg }) => svg && box.w === designFor(one).page.width), 'the line it is torn along')
  assert.ok(!set.items.some(({ text }) => /(?:No\.?|#|number)\s*\d*\s*$/i.test(text)), 'no number of ours')
  assert.notEqual(three(request('o02'))[0].layout, 'ticket', 'a flyer is no ticket')
})

const PAPER = { kind: 'certificate', ask: 'certificate of completion for Maya Okonkwo, beginner welding, 40 hours, June 12 2027, instructor Luis Ferrer', pair: 'soft-serif', colors: request('s07').colors, words: [['Certificate of Completion', 'headline'], ['Maya Okonkwo', 'about'], ['Beginner welding, 40 hours', 'fact'], ['June 12, 2027', 'fact', { tells: 'date' }], ['Luis Ferrer, instructor', 'from']].map(([text, kind, more], i) => ({ n: i + 1, text, kind, level: kind === 'headline' ? 'headline' : 'small', by: 'them', ...more })) }
test('a certificate is about whose it is, and a little word is no line of its own', () => {
  const sizeOf = (made, text) => made.set.items.find((item) => said(item.text) === text).size
  const framed = inLayout(PAPER, 'framed')
  assert.ok(sizeOf(framed, 'Maya Okonkwo') > sizeOf(framed, 'June 12, 2027') * 1.3)
  // the same words on a poster lead with the day
  const poster = inLayout({ ...PAPER, kind: 'poster', ask: 'welding day with Maya Okonkwo, June 12 2027' }, 'banner')
  assert.ok(sizeOf(poster, 'June 12, 2027') > sizeOf(poster, 'Maya Okonkwo'))
  for (const layout of LAYOUTS) for (const { lines } of inLayout(PAPER, layout)?.set.items ?? []) assert.ok(!lines.includes('of'), `${layout}: ${lines}`)
})

test('lines they asked for to write on are there, and only those', () => {
  const words = [['25 meters', 'headline'], ['Swim certificate', 'about'], ['Otter Swim Club', 'from'], ['Name', 'fact'], ['Date', 'fact'], ['Coach', 'fact']].map(([text, kind], i) => ({ n: i + 1, text, kind, level: kind === 'headline' ? 'headline' : 'small', by: 'them' }))
  const one = { ...PAPER, words, ask: 'swim certificate for kids who made it 25 meters. Otter Swim Club. leave lines for the name and the date and the coach' }, ideas = three(one)
  for (const { layout } of [ideas[0], { layout: 'framed' }, { layout: 'banner' }]) {
    const { set } = inLayout(one, layout), lines = set.marks.filter(({ thin, slot }) => thin && slot)
    assert.equal(lines.length, 3, layout)
    for (const [i, name] of ['Name', 'Date', 'Coach'].entries()) { const { ink } = set.items.find(({ text }) => text === name); assert.ok(lines[i].box.x > ink.x + ink.w && lines[i].box.y > ink.y && lines[i].box.y < ink.y + ink.h && lines[i].box.w > 200, `${layout}: ${name}`) }
  }
  assert.equal(inLayout({ ...one, ask: 'swim certificate, 25 meters, name of the coach and the date' }, 'framed').set.marks.filter(({ thin, slot }) => thin && slot).length, 0)
})

test('on a ticket the words keep off its frame', () => {
  const one = { ...request('s20'), words: [...request('s20').words.slice(0, 4), { n: 5, text: 'Oakes auditorium', kind: 'fact', level: 'small', by: 'them' }, { n: 6, text: 'No. 0142', kind: 'fact', level: 'small', by: 'them' }].map((word, i) => ({ ...word, n: i + 1 })) }
  const made = inLayout(one, 'ticket'), { height } = designFor(one).page
  assert.ok(made.set.items.every(({ ink }) => ink.y > height * 0.12 && ink.y + ink.h < height * 0.88))
})

test('no pair of colors that shimmers or sinks, and none that is fine is refused', () => {
  for (const [ink, back] of [['#c9a7eb', '#1f7a7a'], ['#c98f5a', '#5a3215'], ['#e8413a', '#2f7d4f']]) assert.ok(quarrels(ink, back), `${ink} on ${back}`)
  for (const [ink, back] of [['#ffffff', '#1f7a7a'], ['#1b1a1f', '#efb23c'], ['#fdf0d5', '#14264a'], ['#40261a', '#f4e8d2'], ['#ffd34d', '#14264a']]) assert.ok(!quarrels(ink, back), `${ink} on ${back}`)
})

test('words that shimmer on the color behind them are a fault even where the numbers pass', async () => {
  const one = request('s07'), design = designFor(one), lilac = '#d9b8ff', teal = '#0f6b6b'
  assert.ok(contrast(lilac, teal) > 3)
  const at = (page, words) => {
    const made = composeDesign({ idea: typeIdea(one, { colors: { ...one.colors, page, words } }), words: one.words, design, drawing: null })
    return { ...made, set: { ...made.set, items: made.set.items.map((item) => ({ ...item, color: words })) } }
  }
  const found = async (made) => { const words = made.notes.filter((note) => note.shape?.name === 'words').map(({ ids }) => ids[0]); return faultsOf(made, { idea: { move: 'type' }, words: one.words, design, bare: await pixelsOf(await (await pictureOf(made.notes, design.page))({ width: 300, hide: words })) }).filter(({ id }) => id === 'contrast').length }
  assert.ok(await found(at(teal, lilac)) > 0)
  assert.equal(await found(at(teal, '#ffffff')), 0)
})

test('a page for a warm occasion is no alarm red and no page is mud; a color they asked for stays', () => {
  const red = { page: '#d62828', words: '#ffffff', main: '#7d1f1a', second: '#eda31d', loud: '#ffd34d' }, birthday = { words: 'birthday party for Mia', page: { width: 480, height: 672 } }, sale = { words: 'sale, 40% off', page: { width: 480, height: 672 } }
  assert.ok(hslOf(pageColors({ colors: red }, birthday).page).l < 0.3)
  assert.equal(pageColors({ colors: red }, sale).page, '#d62828')
  assert.equal(pageColors({ colors: red, fixed: new Set(['page']) }, birthday).page, '#d62828')
  const mud = { ...red, page: '#8a6a10' }
  assert.ok(hslOf(pageColors({ colors: mud }, sale).page).l > 0.8)
  assert.equal(pageColors({ colors: { ...red, page: '#14264a' } }, sale).page, '#14264a')
  // a page in between, on which neither light nor dark words read well, goes darker until they do
  for (const page of ['#c0605a', '#7d7f86', '#4f8a7a']) { const colors = pageColors({ colors: { ...red, page } }, sale); assert.ok(contrast(colors.words, colors.page) >= 4.5, `${page}: ${contrast(colors.words, colors.page)}`) }
})

test('a page with a picture keeps the words and the picture apart', () => {
  let many = 0
  for (const one of PAGE_REQUESTS) {
    const design = designFor(one), { width: W, height: H } = design.page
    for (const idea of three(one, design)) {
      if (!idea.room || idea.photo) continue
      many += 1
      const set = setWords(idea, one.words, design), at = { x1: (idea.room.left / 100) * W, y1: (idea.room.top / 100) * H }
      const room = { ...at, x2: at.x1 + (idea.room.width / 100) * W, y2: at.y1 + (idea.room.height / 100) * H }
      assert.ok(idea.room.width * idea.room.height > 1400, `${one.id} ${idea.layout}: the picture has ${Math.round(idea.room.width * idea.room.height / 100)}% of the page`)
      for (const item of set.items) { const b = boxOfWords(item); assert.ok(b.x2 <= room.x1 + 2 || b.x1 >= room.x2 - 2 || b.y2 <= room.y1 + 2 || b.y1 >= room.y2 - 2, `${one.id} ${idea.layout}: "${said(item.text)}" stands in the picture's room`) }
    }
  }
  assert.ok(many > 60, `${many} pages with a picture`)
})

test('the foot of a story, which words must stay off, is a picture or a field of pattern, never empty', () => {
  const one = request('o16'), design = designFor(one), { height } = design.page
  for (const idea of three(one, design)) {
    const set = setWords(idea, one.words, design)
    assert.ok(set.items.every(({ ink }) => ink.y + ink.h < height * 0.85))
    assert.ok(idea.spot === 'under' || set.marks.some(({ box }) => box.y + box.h > height - 2 && box.h > height * 0.1), `${idea.layout} ${idea.spot ?? ''}`)
  }
})

test('a page made for a table is not given two facts and a lot of room between them', () => {
  const words = (texts) => texts.map((text, i) => ({ n: i + 1, text, level: i ? 'small' : 'headline', kind: i ? 'about' : 'headline', group: i ? 'about' : 'headline' })), on = (one, its) => arranged({ move: 'type', layout: 'table', pair: one.pair, colors: one.colors, places: new Map() }, its, designFor(one), {}, 20)
  const sale = request('s08')
  assert.equal(on(sale, words(['Everything with a yellow pot is half price', 'This weekend only, January 16-17', 'Fern & Fable, 31 Tolliver Lane'])), null)
  // a list of prices, and four facts that fill the page, stay a table
  assert.ok(on(request('o04'), request('o04').words))
  assert.ok(on(request('s12'), request('s12').words))
})

test('a page nobody named is laid out as before', () => {
  const one = request('s07'), design = designFor(one), set = setWords(typeIdea(one), one.words, design)
  assert.equal(set.layout, undefined)
  assert.equal(set.marks, undefined)
  assert.equal(arranged(typeIdea(one, { layout: 'nothing of the kind' }), one.words, design, {}, least(set.items[0], design)), null)
})

test('kept, a dish and its price are changed by saying so, and what is behind the words is called what it is', () => {
  const one = request('s05'), { writes, slate } = kept(one, inLayout(one, 'table'))
  assert.equal(writes.length, 1)
  assert.deepEqual(validatePlan(writes[0].input.plan).errors, [])
  const notes = optionsOf(slate.nodes), burrito = notes.find((o) => wordsOf(o) === 'Burrito'), price = notes.find((o) => wordsOf(o) === '$11')
  const run = (text) => { const pages = readPages(slate.nodes), asked = matchDesignAction(text, { pages, page: pages[0].id, selected: null }); return runDesignAction(asked.id, asked.input, { slate, ...asked }) }
  assert.deepEqual(run('the burrito is 12 now').ops.map(({ target, changes }) => [target.ids, changes.text]), [[[price.id], '$12']])
  assert.deepEqual(run('remove the burrito').ops.map(({ kind, target }) => [kind, target.ids]), [['delete_nodes', [burrito.id, price.id]]])
  const parts = readPages(slate.nodes)[0].parts.map(({ partName }) => partName)
  assert.ok(parts.includes(PATTERN) && parts.includes(LINES))
})
