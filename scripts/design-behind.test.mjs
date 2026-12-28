// New colors keep words readable on what is really behind them: what a drawing paints at a spot, and every ready-made design in every palette.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { loadContent } from 'slateboxjs/design'
import { UNKNOWN, cutTo, paintsAt, shapesOf } from '../web/app/imports/api/common/design/behind.mjs'
import { matrixOf, pathRings } from '../web/app/imports/api/common/design/svg-points.mjs'
import { act } from '../web/app/imports/api/common/design/act.mjs'
import { SIZES, pageChange } from '../web/app/imports/api/common/design/sizes.mjs'
import { PALETTES, repaint } from '../web/app/imports/api/common/design/palettes.mjs'
import { boxOf, kindOf, readPages, optionsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { contrast } from '../web/app/imports/api/common/note-style.mjs'
import { inkOf as lettersOf } from '../web/app/imports/api/common/design/room.mjs'
import { MAKE } from '../web/app/imports/api/common/make/list.mjs'
import { loadStarter, pagedPlans, starterNames } from '../web/app/imports/api/common/make/starters.mjs'

await loadContent()
const square = { width: 100, height: 100 }
const svg = (marks, view = '0 0 100 100') => ({ svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}"><title>One</title>${marks}</svg>` })

test('what a drawing paints at a spot: the shape on top, moved and nested, with its holes and its own colors', () => {
  const art = svg('<g transform="translate(10 0)"><path d="M0 0H50V100H0Z" fill="var(--main, #112233)"/><circle cx="20" cy="50" r="10" fill="#ff0000" data-sb-token-fill="loud"/></g><path fill-rule="evenodd" d="M70 0h30v30h-30zM80 10h10v10h-10z" fill="#00ff00"/>')
  const at = (x, y) => paintsAt(art, square, [[x / 100, y / 100]])[0]
  assert.deepEqual(at(15, 10), { name: 'main', hex: '#112233' })
  assert.deepEqual(at(30, 50), { name: 'loud', hex: '#ff0000' })
  assert.equal(at(65, 50), null)
  assert.deepEqual(at(75, 5), { hex: '#00ff00' })
  assert.equal(at(85, 15), null, 'a hole shows what is behind')
  // half as wide as it is tall: it stands in the middle of its box, and covers it when it is cut
  const tall = svg('<path d="M0 0H50V100H0Z" fill="#123456"/>', '0 0 50 100')
  assert.deepEqual(paintsAt({ ...tall, fit: 'meet' }, square, [[0.1, 0.5], [0.5, 0.5]]), [null, { hex: '#123456' }])
  assert.deepEqual(paintsAt({ ...tall, fit: 'cover' }, square, [[0.1, 0.5]]), [{ hex: '#123456' }])
})
test('what cannot be told is said to be unknown, never guessed', () => {
  assert.deepEqual(paintsAt(svg('<path d="M0 0H100V100H0Z" fill="url(#shine)"/>'), square, [[0.5, 0.5]]), [UNKNOWN])
  assert.deepEqual(paintsAt(svg('<g clip-path="url(#cut)"><path d="M0 0H100V100H0Z" fill="#ffffff"/></g>'), square, [[0.5, 0.5]]), [UNKNOWN])
  assert.equal(paintsAt(svg('<path d="M0 0 nonsense" fill="#ffffff"/>'), square, [[0.5, 0.5]]), null)
  assert.equal(paintsAt({ svg: 'no drawing' }, square, [[0.5, 0.5]]), null)
})

// the page the owner's film showed: names on a hill, dark blue asked for, then Rose
const hill = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 672"><path d="M0 420H480V672H0Z" fill="#d99a4a" data-sb-token-fill="accent"/><path d="M0 0H480V300H0Z" fill="#4f7a45" data-sb-token-fill="main"/></svg>'
const orchard = () => [{ id: 'p', text: '', sbRole: 'background', xPos: 0, yPos: 0, width: 480, height: 672, backgroundColor: '#f3d9b8', page: { v: 1, unit: 'in', w: 5, h: 7 }, pageName: 'Invitation' },
  { id: 'art', text: '', pageId: 'p', xPos: 0, yPos: 0, width: 480, height: 672, backgroundColor: 'transparent', svgContent: hill, artwork: { svg: hill, fit: 'meet', tokens: { accent: '#d99a4a', main: '#4f7a45' } } },
  { id: 'names', text: 'Wren and Otis', pageId: 'p', xPos: 10, yPos: 447, width: 460, height: 94, backgroundColor: 'transparent', foregroundColor: '#3b2417', fontSize: 58 }].map((options) => ({ options }))
const inkOf = (nodes, id) => { const o = optionsOf(nodes).find((one) => one.id === id); return o.foregroundColor ?? o.fontColor }
const after = (nodes, ops) => applyPlanToJSON({ options: {}, nodes }, { message: 'Colors', operations: ops }).slate.nodes

test('words on a hill keep their color when only the page behind the hill changes, and stay readable in the next palette', () => {
  const nodes = orchard(), run = (id, input, now) => act(id, input, { slate: { nodes: now }, target: { page: 'p' } })
  const blue = after(nodes, run('background', { color: '#14264a' }, nodes).ops)
  assert.equal(inkOf(blue, 'names'), '#3b2417')
  const rose = after(blue, run('colors', { palette: 'rose' }, blue).ops)
  const art = optionsOf(rose).find(({ id }) => id === 'art')
  assert.ok(contrast(inkOf(rose, 'names'), art.artwork.tokens.accent) >= 4.5, `${inkOf(rose, 'names')} on ${art.artwork.tokens.accent}`)
})

/** Every ready-made design once, by name: the drawn ones, and the looks made of somebody's own words as each kind has them. */
async function everyDesign() {
  const all = new Map()
  for (const { id } of MAKE) for (const name of starterNames(id)) { const one = await loadStarter(name); all.set(one.plain ? `${name}, ${id}` : name, one.plain ? one.example(id) : one) }
  assert.ok(all.size > 20)
  return all
}
test('every ready-made design in every palette: no words are harder to read than they were, or they reach 3 to 1', async () => {
  const poor = []
  let looked = 0
  for (const [name, starter] of await everyDesign()) {
    const { plans } = pagedPlans(starter)
    let slate = { options: {}, nodes: [] }
    for (const plan of plans) slate = applyPlanToJSON(slate, plan).slate
    for (const page of readPages(slate.nodes)) for (const to of PALETTES) {
      const now = readPages(after(slate.nodes, repaint(page, to))).find(({ id }) => id === page.id)
      page.parts.forEach((o, i) => {
        if (kindOf(o) !== 'words' || o.backgroundColor && !['transparent', 'none'].includes(o.backgroundColor)) return
        const was = under(page, i), is = under(now, now.parts.findIndex(({ id }) => id === o.id))
        if (!was?.length || !is?.length) return
        looked += 1
        const ink = (p, id) => { const one = p.parts.find((q) => q.id === id); return one.foregroundColor ?? one.fontColor }
        const least = (hex, on) => Math.min(...on.map((one) => contrast(hex, one)))
        const before = least(ink(page, o.id), was), then = least(ink(now, o.id), is)
        if (then < Math.min(3, before) - 0.05) poor.push(`${name} ${page.id} ${o.id} ${to.id}: ${before.toFixed(1)} → ${then.toFixed(1)}`)
      })
    }
  }
  console.log(`${looked} words looked at, ${poor.length} harder to read`)
  assert.deepEqual(poor.slice(0, 60), [])
})

// a tree, the hill it stands on and two chairs, each a drawing of its own; the words are on the hill
const drawn = (id, view, box, d, fill) => { const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view.join(' ')}"><path d="${d}" fill="${fill}" data-sb-token-fill="main"/></svg>`; return { id, text: '', pageId: 'p', xPos: box[0], yPos: box[1], width: box[2], height: box[3], backgroundColor: 'transparent', svgContent: svg, artwork: { fit: 'meet', align: 'xMidYMid', tokens: { main: fill } } } }
const field = () => ({ options: {}, nodes: [{ id: 'p', text: '', sbRole: 'background', xPos: 0, yPos: 0, width: 480, height: 672, backgroundColor: '#17305c', page: { v: 1, unit: 'in', w: 5, h: 7 }, pageName: 'Invitation' },
  drawn('hill', [0, 423, 480, 249], [0, 423, 480, 249], 'M0 423H480V672H0Z', '#d99a4a'), drawn('tree', [0, 0, 480, 438], [0, 0, 480, 438], 'M0 0H480V240H270V438H210V240H0Z', '#4f7a45'), drawn('chairs', [90, 380, 300, 80], [90, 380, 300, 80], 'M90 380H140V460H90ZM340 380H390V460H340Z', '#3b2417'),
  { id: 'names', text: 'Wren and Otis', pageId: 'p', xPos: 10, yPos: 500, width: 460, height: 94, backgroundColor: 'transparent', foregroundColor: '#3b2417', fontSize: 58 }].map((options) => ({ options })) })
const sized = (slate, id, page) => { let n = 0; const size = SIZES.find((one) => one.id === id); const { ops } = act('sizes', { sizes: [{ name: `${size.name} again`, page: pageChange(size) }] }, { slate, target: { page }, newId: () => `${id}${n++}` }); return ops && readPages(applyPlanToJSON(slate, { message: 'Sizes', operations: ops }).slate.nodes).filter((one) => one.id === `${id}0`).map(withoutPanel)[0] }
// (a panel may be put behind the picture: the parts are the ones the page had, in their order)
const withoutPanel = (page) => ({ ...page, panel: page.parts.find((o) => o.partName === 'Panel') ?? null, parts: page.parts.filter((o) => o.partName !== 'Panel') })

test('in another shape a tree stays on its hill, nothing hangs off the page, and the words are read where they stand', () => {
  for (const { id } of SIZES) {
    const page = sized(field(), id, 'p'), [hill, tree, chairs, names] = page.parts.map((o) => ({ o, box: boxOf(o) }))
    for (const { box } of [hill, tree, chairs, names]) assert.ok(box.x >= page.box.x - 1 && box.y >= page.box.y - 1 && box.x + box.width <= page.box.x + page.box.width + 1 && box.y + box.height <= page.box.y + page.box.height + 1, `${id}: inside its page`)
    assert.ok(tree.box.y + tree.box.height > hill.box.y && chairs.box.y + chairs.box.height > hill.box.y && chairs.box.y < hill.box.y, `${id}: they stand on the hill`)
    const on = under(page, 3)
    assert.ok(on && on.every((hex) => contrast(names.o.foregroundColor ?? names.o.fontColor, hex) >= 3), `${id}: ${names.o.foregroundColor} on ${on}`)
  }
})
test('a drawing cut to a part of its box shows the same thing there', () => {
  const art = { svg: svg('<path d="M0 0H50V100H0Z" fill="#111111"/><path d="M50 0H100V100H50Z" fill="#eeeeee"/>').svg, fit: 'meet' }, half = cutTo(art, { width: 200, height: 200 }, [0.25, 0, 0.75, 1])
  assert.match(half, /viewBox="25 0 75 100"/)
  assert.deepEqual(paintsAt({ svg: half }, { width: 150, height: 200 }, [[0.3, 0.5], [0.4, 0.5]]), [{ hex: '#111111' }, { hex: '#eeeeee' }])
  assert.equal(cutTo({ svg: 'no drawing' }, square, [0, 0, 1, 1]), null)
})
test('every ready-made design as a story, a square, a wide picture, a poster and a postcard: its words are read where they stand', async () => {
  const poor = []
  for (const [name, starter] of await everyDesign()) {
    let slate = { options: {}, nodes: [] }
    for (const plan of pagedPlans(starter).plans) slate = applyPlanToJSON(slate, plan).slate
    for (const page of readPages(slate.nodes)) for (const id of ['story', 'square', 'wide', 'poster-18x24', 'postcard']) {
      const now = sized(slate, id, page.id)
      if (!now) continue // more parts than one step takes
      page.parts.forEach((o, i) => {
        if (kindOf(o) !== 'words' || o.backgroundColor && !['transparent', 'none'].includes(o.backgroundColor)) return
        const was = under(page, i), is = under(now, i), read = (p, on) => on.filter((hex) => contrast(p.parts[i].foregroundColor ?? p.parts[i].fontColor, hex) >= 3).length
        // (on a flower of many colors no one color reads on every petal: two of the three spots looked at)
        if (was?.length && is?.length && read(page, was) === was.length && read(now, is) < 2) poor.push(`${name} ${page.id} ${o.id} ${id}`)
      })
    }
  }
  assert.deepEqual(poor, [])
})
/** The colors in the middle of a line of words, read off the page itself. */
function under(page, at) {
  const box = boxOf(page.parts[at]), spots = [0.3, 0.5, 0.7].map((x) => [box.x + box.width * x, box.y + box.height * 0.5]), out = []
  for (const [x, y] of spots) {
    let color = null
    for (const o of page.parts.slice(0, at).reverse()) {
      const b = boxOf(o), here = [(x - b.x) / b.width, (y - b.y) / b.height]
      if (here.some((v) => v < 0 || v > 1)) continue
      if (o.image || o.photo) return null
      if (o.svgContent) {
        const paint = paintsAt({ ...o.artwork, svg: o.svgContent }, b, [here])?.[0]
        if (paint === UNKNOWN || paint === undefined) return null
        if (paint) { color = o.artwork.tokens?.[paint.name] ?? paint.hex; break }
      } else if (/^#[0-9a-f]{6}$/i.test(o.backgroundColor ?? '')) { color = o.backgroundColor; break }
    }
    out.push(color ?? page.options.backgroundColor)
  }
  return out.every((hex) => /^#[0-9a-f]{6}$/i.test(hex)) ? out : null
}

test('a drawing that ends in a straight line inside a page of another shape ends there with a panel of its own shade', async () => {
  const bare = [], shades = new Set()
  let panels = 0
  for (const [name, starter] of await everyDesign()) {
    let slate = { options: {}, nodes: [] }
    for (const plan of pagedPlans(starter).plans) slate = applyPlanToJSON(slate, plan).slate
    for (const page of readPages(slate.nodes)) for (const id of ['square', 'wide', 'postcard']) {
      const now = sized(slate, id, page.id)
      if (!now) continue
      const panel = now.panel && boxOf(now.panel)
      if (panel) {
        panels += 1; shades.add(`${now.panel.backgroundColor} ${page.options.backgroundColor}`)
        const card = now.parts.every((o) => boxOf(o).x >= panel.x - 1 && boxOf(o).x + boxOf(o).width <= panel.x + panel.width + 1)
        // (the whole page on its panel, as a card, or the picture on it and the words beside it; a badge on the picture stays there)
        if (!card) for (const [i, o] of now.parts.entries()) if (!/^#/.test(o.backgroundColor ?? '') && kindOf(o) === 'words' && !kindOf(page.parts[i]).startsWith('d')) assert.ok(lettersOf(o).x >= panel.x + panel.width - 1, `${name} ${o.id} ${id}: the words are beside it`)
      }
      page.parts.forEach((o, i) => {
        if (kindOf(o) !== 'drawing') return
        const was = boxOf(o), is = boxOf(now.parts[i]), drawn = (paintsAt({ ...o.artwork, svg: o.svgContent }, was, [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].map((y) => [0.998, y]))?.some(Boolean) ?? true), ranOff = drawn && was.x + was.width >= page.box.x + page.box.width - 1, ends = is.x + is.width
        if (ranOff && ends < now.box.x + now.box.width - 1 && !(panel && Math.abs(panel.x + panel.width - ends) < now.box.width * 0.02)) bare.push(`${name} ${page.id} ${o.id} ${id}`)
      })
    }
  }
  assert.deepEqual(bare, [])
  assert.ok(panels > 5)
  for (const pair of shades) { const [panel, paper] = pair.split(' '); assert.ok(panel !== paper && contrast(panel, paper) < 1.6, pair) }
})
test('a page in another shape again and again has one panel at most, at the edge the picture ends at, and none where it reaches both sides', async () => {
  let slate = { options: {}, nodes: [] }
  for (const plan of pagedPlans(await loadStarter('reef-knot')).plans) slate = applyPlanToJSON(slate, plan).slate
  let n = 0
  const seen = []
  for (const id of ['square', 'wide', 'story', 'square', 'wide', 'letter']) {
    const size = SIZES.find((one) => one.id === id), { ops } = act('size', { page: pageChange(size) }, { slate, target: { page: 'invitation_page' }, newId: () => `new-${n += 1}` })
    slate = applyPlanToJSON(slate, { message: 'Size', operations: ops }).slate
    const page = readPages(slate.nodes).find((one) => one.id === 'invitation_page'), panels = page.parts.filter((o) => o.partName === 'Panel'), rope = boxOf(page.parts.find((o) => kindOf(o) === 'drawing'))
    seen.push(panels.length)
    if (!panels.length) { assert.ok(rope.x <= page.box.x + 1 && rope.x + rope.width >= page.box.x + page.box.width - 1, `${id}: from side to side`); continue }
    assert.equal(panels.length, 1, id)
    assert.equal(page.parts[0].id, panels[0].id, 'under everything on the page')
    const panel = boxOf(panels[0])
    assert.ok(Math.abs(panel.x + panel.width - rope.x - rope.width) < page.box.width * 0.02 && panel.y === page.box.y && Math.abs(panel.height - page.box.height) < 1, id)
  }
  assert.ok(seen.includes(1) && seen.includes(0), seen.join())
})
test('an arc written close together goes where the same arc written apart goes, in a short drawing and a long one', () => {
  for (const [close, apart] of [
    ['M1 2a5 5 0 0110 10', 'M1 2a5 5 0 0 1 10 10'], ['M1 2a1 1 0 01.5.5', 'M1 2a1 1 0 0 1 .5 .5'], ['M1 2a.4.4 0 0 1-.29.12H8', 'M1 2a.4 .4 0 0 1 -.29 .12 H8'],
    ['M1 2A5,5,0,1,0,9,9,3-4 30 1115 1z', 'M1 2A5 5 0 1 0 9 9 A3 -4 30 1 1 15 1 z'], ['M0 0A1e1 5 0 0 1 9 9 , ', 'M0 0A10 5 0 0 1 9 9'],
  ]) assert.deepEqual(pathRings(close), pathRings(apart), close)
  for (const broken of ['M0 0A5 5 0 0 1 9', 'M0 0A5 5 0 2 1 9 9', 'M0 0A5 5 0 0 1 9 9 4', 'M0 0A.']) assert.throws(() => pathRings(broken), /cannot be read/, broken)
  assert.deepEqual(matrixOf('translate(3 4) scale (2)'), [2, 0, 0, 2, 3, 4])
  const drawn = (attrs) => `<svg viewBox="0 0 9 9"><path ${attrs}/></svg>`
  assert.equal(shapesOf(drawn('d="M0 0L9 0L9 9z" style="fill : #112233;opacity:1"')).shapes[0].paint.hex, '#112233')
  for (const fill of ['var(--sb-ink,#112233)', 'var( --sb-ink , #112233 )']) assert.deepEqual(shapesOf(drawn(`d="M0 0L9 0L9 9z" fill="${fill}"`)).shapes[0].paint, shapesOf(drawn('d="M0 0L9 0L9 9z" fill="var(--sb-ink, #112233)"')).shapes[0].paint, fill)
  const quick = (name, read) => { const from = performance.now(); read(); assert.ok(performance.now() - from < 1000, `${name}: ${Math.round(performance.now() - from)} ms`) }
  for (const long of [1500, 60000, 400000]) {
    for (const sign of ['.', '1', '1.', '.1', '-', '+', 'e', '1e', ' ', ',', '0 ', '1,', '5 5 0 0 1 9 9 ', '1 1 0 01']) for (const [before, behind] of [['M0 0A', ''], ['M0 0A5 5 0 0 1 ', 'x'], ['M0 0L', ' z'], ['M0 0C', '']]) quick(`${before}${sign} ${long}`, () => shapesOf(drawn(`d="${before}${sign.repeat(long / sign.length)}${behind}"`)))
    for (const sign of ['a', 'a ', 'a(', '(', ')', 'a:', ':', '-', ';', ' ', 'rotate(', 'scale(1)']) for (const key of ['style', 'transform', 'fill', 'viewBox', 'points']) quick(`${key} ${sign} ${long}`, () => shapesOf(`<svg viewBox="0 0 9 9"><${key === 'points' ? 'polygon' : 'path'} d="M0 0L1 1" ${key}="${sign.repeat(long / sign.length)}"/></svg>`))
    for (const sign of [' ', '\n', ' ,', 'a', '#']) quick(`a named color ${sign} ${long}`, () => shapesOf(drawn(`d="M0 0L9 0L9 9z" fill="var(--sb-ink,${sign.repeat(long)}rgb(1,2,3))"`)))
  }
})

test('the lines the words of a note take are the same in a short note and a long one, and soon told', () => {
  const note = (text, more) => ({ id: 'a', xPos: 0, yPos: 0, width: 200, height: 100, fontSize: 20, textXAlign: 'left', textYAlign: 'top', text, ...more }), high = (rows) => (rows - 1) * 26 + 20 * 0.94
  for (const [text, rows, more] of [['River day', 1], ['River day at the old mill', 2], ['River\nday', 2], ['', 1], ['  River  day', 1], ['Donaudampfschifffahrtsgesellschaft', 1], ['a Donaudampfschifffahrtsgesellschaft b', 3], ['River day at the mill', 2, { textTransform: 'uppercase' }], ['River day at the mill', 1], ['River day at the', 2, { letterSpacing: 0.2 }], ['River day at the', 1]]) assert.equal(Math.round(lettersOf(note(text, more)).height * 100), Math.round(high(rows) * 100), text)
  const words = note('River day at the old mill'), first = lettersOf(words)
  assert.notDeepEqual(lettersOf({ ...words, width: 90 }), first)
  assert.deepEqual(lettersOf(words), first)
  for (const long of [3000, 60000]) for (const sign of ['Aa ', ', ', 'a', '1 A ', '\n', ' ', 'at 5 pm ']) {
    const from = performance.now()
    lettersOf(note(`a${sign.repeat(long / sign.length)}b`, { width: 200000 }))
    assert.ok(performance.now() - from < 1000, `${JSON.stringify(sign)} ${long}: ${Math.round(performance.now() - from)} ms`)
  }
})
