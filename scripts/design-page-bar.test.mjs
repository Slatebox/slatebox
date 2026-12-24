// A page's bar (ui/components/design/PageBar.jsx) by its sums: an empty page of an exact size, the size it is drawn at, the
// paper of its PDF, its file's name; and the page's own actions give a slate that is still a page.
import { besideControls, offPage } from '../web/app/imports/api/common/design/bar-place.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { loadContent } from 'slateboxjs/design'
import { SIZES, boxOf, sizeOf, typedSize } from '../web/app/imports/api/common/design/sizes.mjs'
import { newPageOps } from '../web/app/imports/api/common/design/new-page.mjs'
import { MOST, fileNameOf, fileWords, pagePixels, pagePoints, pageScale, pixelsPerUnit } from '../web/app/imports/api/common/design/page-file.mjs'
import { readPages, stampPage } from '../web/app/imports/api/common/design/pages.mjs'
import { act, colorWord } from '../web/app/imports/api/common/design/act.mjs'
import { contrast } from '../web/app/imports/api/common/note-style.mjs'
import { PALETTES, colorsOf, repaint } from '../web/app/imports/api/common/design/palettes.mjs'

await loadContent()
const empty = () => ({ options: { name: 'Test', description: '' }, nodes: [] })
const put = (slate, operations) => applyPlanToJSON(slate, { message: 'Changed the page', operations }, { userMessage: 'Changed the page', requireMatches: true }).slate
const pageOf = (size, more) => { const { id, operations } = newPageOps(size, { x: 10, y: 20 }, more); const slate = put(empty(), operations); return { slate, page: readPages(slate.nodes).find((one) => one.id === id) } }

test('every size makes a page of exactly that size, and files of exactly that size', () => {
  for (const size of SIZES) {
    const { page } = pageOf(size)
    assert.ok(page, size.id)
    assert.deepEqual([page.size.w, page.size.h, page.size.unit], [size.w, size.h, size.unit], size.id)
    const box = boxOf(size)
    assert.ok(Math.abs(page.box.width - box.width) < 0.01 && Math.abs(page.box.height - box.height) < 0.01, size.id)
    const px = pagePixels(page)
    if (size.unit === 'px') assert.deepEqual(px, { width: size.w, height: size.h })
    else assert.ok(Math.abs(px.width - page.box.width * pixelsPerUnit(page.size)) <= 1, size.id)
  }
})
test('a sheet too large for one picture is drawn as finely as one can be, and the words say that size', () => {
  const { page: poster } = pageOf(sizeOf('poster-18x24'))
  assert.deepEqual(pagePixels(poster), { width: 5400, height: 7200 })
  for (const size of [{ w: 24, h: 36, unit: 'in' }, { w: 50, h: 50, unit: 'in' }]) {
    const { page } = pageOf({ id: 'own', name: 'Window', ...size }), { width, height } = pagePixels(page)
    assert.ok(width * height <= MOST.pixels && width * height > MOST.pixels * 0.99, `${width} x ${height}`)
    assert.ok(pageScale(page) * 96 >= 150, 'still 150 to an inch or more')
    assert.ok(fileWords(page, 'png').includes(`${width} x ${height} pixels`))
  }
  assert.ok(fileWords(pageOf({ id: 'own', name: 'Window', w: 24, h: 36, unit: 'in' }).page, 'pdf').includes('24 x 36 in'))
})
test('paper is drawn at 300 to an inch and bound at its real size', () => {
  const { page: invitation } = pageOf(sizeOf('invitation-5x7'))
  assert.deepEqual(pagePixels(invitation), { width: 1500, height: 2100 })
  assert.deepEqual(pagePoints(invitation), [360, 504])
  const { page: a4 } = pageOf(sizeOf('a4'))
  assert.deepEqual(pagePixels(a4), { width: 2480, height: 3508 })
  assert.deepEqual(pagePoints(a4).map((n) => Math.round(n * 100) / 100), [595.28, 841.89])
  const { page: post } = pageOf(sizeOf('post'))
  assert.deepEqual(pagePixels(post, true), { width: 2160, height: 2700 })
  assert.match(fileWords(post, 'png'), /1080 x 1350 pixels/)
  assert.match(fileWords(invitation, 'png'), /1500 x 2100 pixels, sharp enough to print/)
  assert.equal(fileNameOf('Año nuevo / party!', { name: 'Page 1' }, 'png'), 'Ano-nuevo-party-Page-1.png')
  assert.equal(fileNameOf('', { name: '???' }, 'pdf'), 'Slatebox-page.pdf')
  assert.equal(fileNameOf('Menu', { name: 'Front' }, 'pdf', true), 'Menu.pdf')
})
test('typed sizes, a name, another page, a turn and a palette each leave real pages', () => {
  const { size } = typedSize({ w: '24', h: '36,5', unit: 'in' })
  let { slate, page } = pageOf(size)
  const run = (id, input) => { const out = act(id, input, { slate, target: { page: page.id, ids: [page.id] }, pages: readPages(slate.nodes) }); assert.ok(out.ops?.length, `${id}: ${out.say}`); slate = put(slate, out.ops); page = readPages(slate.nodes).find((one) => one.id === page.id); return out }
  assert.deepEqual([page.size.w, page.size.h], [24, 36.5])
  slate = put(slate, [...stampPage(page), { kind: 'update_nodes', target: { ids: [page.id] }, changes: { page: { name: 'Window' } } }])
  assert.equal(readPages(slate.nodes)[0].name, 'Window')
  page = readPages(slate.nodes)[0]
  run('size', { turn: 'wide' })
  assert.deepEqual([page.size.w, page.size.h, page.name], [36.5, 24, 'Window'])
  run('size', { page: { unit: 'px', w: 1080, h: 1080 } })
  assert.deepEqual([page.size.w, page.size.h, page.size.unit], [1080, 1080, 'px'])
  const wanted = PALETTES.find(({ paper }) => paper !== colorsOf(page).paper)
  run('colors', { palette: wanted.id })
  assert.equal(colorsOf(page).paper, wanted.paper)
  run('addPage')
  const [first, second] = readPages(slate.nodes)
  assert.equal(readPages(slate.nodes).length, 2)
  assert.deepEqual([second.size.w, second.size.h, second.set === first.set], [1080, 1080, true])
  assert.ok(second.box.x >= first.box.x + first.box.width)
  run('removePage')
  assert.equal(readPages(slate.nodes).length, 1)
})

test('a page\'s bar at the foot of the canvas never lies over the zoom, undo and add buttons', () => {
  const canvas = { left: 0, top: 65, right: 1096, bottom: 820 }
  const undo = { left: 16, top: 761, right: 152, bottom: 799 }, zoom = { left: 793, top: 765, right: 1020, bottom: 799 }, add = { left: 1032, top: 756, right: 1088, bottom: 812 }
  const controls = [undo, zoom, add], bar = { width: 595, height: 44 }
  const covers = (at) => controls.some((c) => at.left < c.right && at.left + bar.width > c.left && at.top < c.bottom && at.top + bar.height > c.top)
  // as it was drawn at 1440 with Ask Slatebox open: its Ask button was under the zoom
  const was = { left: 250, top: 768 }
  assert.equal(covers(was), true)
  const moved = { ...was, ...besideControls(was, bar, canvas, controls) }
  assert.equal(covers(moved), false)
  assert.equal(moved.top, 768, 'beside them, where there is room')
  // the longest it gets, a post's: still between them
  const post = { ...bar, width: 618 }, at = { left: 239, top: 768, ...besideControls({ left: 239, top: 768 }, post, canvas, controls) }
  assert.ok(at.top === 768 && at.left >= undo.right && at.left + post.width <= zoom.left, JSON.stringify(at))
  // a narrower canvas: no room between them, so above
  const small = [undo, { ...zoom, left: 393, right: 620 }, { ...add, left: 632, right: 688 }]
  const up = { ...was, left: 93, ...besideControls({ left: 93, top: 768 }, bar, { ...canvas, right: 696 }, small) }
  assert.ok(up.top + bar.height <= 756, String(up.top))
  // clear of them already: nothing moves
  assert.deepEqual(besideControls({ left: 250, top: 400 }, bar, canvas, controls), {})
})
test('the bar of something on a page stands off the page, above it, else below, and over it only when there is no room', () => {
  const canvas = { left: 0, top: 65, right: 1096, bottom: 820 }, bar = { width: 778, height: 44 }, over = { left: 159, top: 313 }
  const page = { left: 321, top: 125, right: 775, bottom: 759 }
  const at = { ...over, ...offPage(over, bar, canvas, page) }
  assert.ok(at.top >= canvas.top && at.top + bar.height < page.top, String(at.top))
  // the small map in the corner is there too: beside it
  const beside = besideControls(at, bar, canvas, [{ left: 886, top: 74, right: 1086, bottom: 224 }])
  assert.ok(beside.left + bar.width < 886 && beside.left >= 0, JSON.stringify(beside))
  const below = offPage(over, bar, canvas, { ...page, top: 80, bottom: 750 })
  assert.ok(below.top >= 750 && below.top + bar.height <= canvas.bottom)
  assert.deepEqual(offPage(over, bar, canvas, { ...page, top: 0, bottom: 1400 }), {})
  assert.deepEqual(offPage({ left: 800, top: 313 }, bar, canvas, page), {}, 'off it already')
})

test('other colors: words that lie on a drawing stay readable on every color they were readable on', () => {
  const hill = { id: 'hill', text: '', pageId: 'p', xPos: 0, yPos: 300, width: 480, height: 372, backgroundColor: 'transparent', svgContent: '<svg/>', artwork: { fit: 'cover', tokens: { main: '#33604c', accent: '#1d3f31', loud: '#d9a441' } } }
  hill.artwork.svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 372"><path d="M0 0H480V372H0Z" fill="var(--main, #33604c)"/><path d="M0 200H480V372H0Z" fill="var(--accent, #1d3f31)"/><circle cx="60" cy="60" r="30" fill="var(--loud, #d9a441)"/></svg>'
  hill.svgContent = hill.artwork.svg
  const nodes = [{ id: 'p', text: '', sbRole: 'background', xPos: 0, yPos: 0, width: 480, height: 672, backgroundColor: '#f6ecd4', page: { v: 1, unit: 'in', w: 5, h: 7 }, pageName: 'Invitation' }, hill,
    { id: 'title', text: 'Wren and Otis', pageId: 'p', xPos: 40, yPos: 40, width: 400, height: 90, backgroundColor: 'transparent', foregroundColor: '#12291c', fontSize: 44 },
    { id: 'low', text: 'in the orchard', pageId: 'p', xPos: 90, yPos: 520, width: 300, height: 40, backgroundColor: 'transparent', foregroundColor: '#f6ecd4', fontSize: 18 }].map((options) => ({ options }))
  const [page] = readPages(nodes)
  for (const to of PALETTES) {
    const ink = {}, ops = repaint(page, to)
    for (const { target, changes } of ops) if (changes.foregroundColor) for (const id of target.ids) ink[id] = changes.foregroundColor
    const tokens = ops.find(({ target, changes }) => changes.artwork && target.ids[0] === 'hill')?.changes.artwork.tokens ?? hill.artwork.tokens
    assert.ok(contrast(ink.low ?? '#f6ecd4', tokens.main) >= 2.5, `${to.id}: ${ink.low} on ${tokens.main}`)
    assert.ok(contrast(ink.title ?? '#12291c', to.paper) >= 4.5, to.id)
  }
})

test('other colors: a list that lies half on a drawing keeps one ink, and a headline on a drawing can be read', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><circle cx="200" cy="200" r="200" fill="var(--main, #3f3f41)"/></svg>'
  const page = (art) => readPages([{ id: 'p', text: '', sbRole: 'background', xPos: 0, yPos: 0, width: 816, height: 1056, backgroundColor: '#14264a', page: { v: 1, unit: 'in', w: 8.5, h: 11 }, pageName: 'Menu' },
    { id: 'sun', text: '', pageId: 'p', xPos: 400, yPos: 300, width: 400, height: 400, backgroundColor: 'transparent', svgContent: svg, artwork: { svg, fit: 'cover', tokens: { main: art } } },
    { id: 'head', text: 'Tolliver', pageId: 'p', xPos: 300, yPos: 320, width: 400, height: 160, backgroundColor: 'transparent', foregroundColor: '#f7efdc', fontSize: 130 },
    ...[60, 380].map((x, i) => ({ id: `w${i}`, text: 'Green salad 6', pageId: 'p', xPos: x, yPos: 560, width: 300, height: 40, backgroundColor: 'transparent', foregroundColor: '#f7efdc', fontSize: 24 }))].map((options) => ({ options })))[0]
  for (const to of PALETTES) for (const art of ['#3f3f41', '#eda31d']) {
    const ops = repaint(page(art), to), ink = (id) => ops.filter(({ target, changes }) => changes.foregroundColor && target.ids.includes(id)).at(-1)?.changes.foregroundColor ?? '#f7efdc'
    const { main } = ops.find(({ changes }) => changes.artwork)?.changes.artwork.tokens ?? { main: art }
    assert.equal(ink('w0'), ink('w1'), `${to.id}: one list, one ink`)
    assert.ok(contrast(ink('head'), main) >= 2.9, `${to.id}: ${ink('head')} on ${main}`)
  }
})
test('other colors: a line of facts that runs from the page onto a drawing can be read on both, whichever is light now', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 372"><path d="M0 0H480V372H0Z" fill="var(--main, #0f3b40)"/><circle cx="60" cy="60" r="30" fill="var(--loud, #f2a33a)"/></svg>'
  const [page] = readPages([{ id: 'p', text: '', sbRole: 'background', xPos: 0, yPos: 0, width: 480, height: 672, backgroundColor: '#1f5f63', page: { v: 1, unit: 'in', w: 5, h: 7 }, pageName: 'Invitation' },
    { id: 'hill', text: '', pageId: 'p', xPos: 0, yPos: 500, width: 480, height: 172, backgroundColor: 'transparent', svgContent: svg, artwork: { svg, fit: 'cover', tokens: { main: '#0f3b40', loud: '#f2a33a' } } },
    ...['2 pm', '555-0177'].map((text, i) => ({ id: `w${i}`, text, pageId: 'p', xPos: 30, yPos: 440 + i * 80, width: 120, height: 30, backgroundColor: 'transparent', foregroundColor: '#fbeed2', fontSize: 14 }))].map((options) => ({ options })))
  for (const to of PALETTES) {
    const ops = repaint(page, to), ink = (id) => ops.filter(({ target, changes }) => changes.foregroundColor && target.ids.includes(id)).at(-1)?.changes.foregroundColor ?? '#fbeed2'
    const { main } = ops.find(({ changes }) => changes.artwork)?.changes.artwork.tokens ?? { main: '#0f3b40' }
    assert.ok(contrast(ink('w0'), to.paper) >= 4.5 && contrast(ink('w1'), main) >= 4.4, `${to.id}: ${ink('w1')} on ${main}`)
  }
})

test('"in green" on a dark page: the page and its shades turn, as dark as they were, the rest stays, and every word is read', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 372"><circle cx="300" cy="90" r="80" fill="var(--loud, #f2a33a)"/><path d="M0 200H480V372H0Z" fill="var(--main, #0f3b40)"/></svg>'
  const nodes = [{ id: 'p', text: '', sbRole: 'background', xPos: 0, yPos: 0, width: 480, height: 672, backgroundColor: '#1f5f63', page: { v: 1, unit: 'in', w: 5, h: 7 }, pageName: 'Invitation' },
    { id: 'hill', text: '', pageId: 'p', xPos: 0, yPos: 300, width: 480, height: 372, backgroundColor: 'transparent', svgContent: svg, artwork: { svg, fit: 'cover', tokens: { main: '#0f3b40', loud: '#f2a33a' } } },
    { id: 'low', text: 'On Saturday at 2', pageId: 'p', xPos: 40, yPos: 580, width: 300, height: 40, backgroundColor: 'transparent', foregroundColor: '#fbeed2', fontSize: 12 }].map((options) => ({ options }))
  const { ops } = act('colors', { colors: ['#2f7d4f'] }, { slate: { nodes }, target: { page: 'p' } })
  const of = (id) => Object.assign({}, ...ops.filter(({ target }) => target.ids.includes(id)).map(({ changes }) => changes))
  const paper = of('p').backgroundColor, { tokens } = of('hill').artwork
  assert.match(colorWord(paper), /green/i)
  assert.match(colorWord(tokens.main), /green/i)
  assert.equal(tokens.loud, '#f2a33a')
  const ink = of('low').foregroundColor ?? '#fbeed2'
  assert.ok(contrast(ink, paper) >= 4.5 && contrast(ink, tokens.main) >= 4.5, `${ink} on ${paper} and ${tokens.main}`)
})
