// Every design action, one table: a control, a sentence that leads to it, a call, and changes the canvas takes. Each sentence
// is read against a real page as it is stored, and what it does is applied by the engine's own code.
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { contrast } from '../web/app/imports/api/common/note-style.mjs'
import * as studio from 'slateboxjs/design'
import { DESIGN_ACTIONS, matchDesignAction, runDesignAction, sentencesFor, actionsFor, byHand } from '../web/app/imports/api/common/design/actions.mjs'
import { boxOf, optionsOf, readPages, readSelected, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { inkOf } from '../web/app/imports/api/common/design/room.mjs'
import { refit } from '../web/app/imports/api/common/design/refit.mjs'
import { DESIGN_FONTS_HERE, back, board, invitation, story } from './fixtures/design-page.mjs'

const slate = () => ({ options: { id: 'slate' }, nodes: [...invitation({ first: true }), ...back(), ...board(), ...story()] })
const plan = (operations) => ({ message: 'Done.', operations })
const applied = (nodes, operations) => applyPlanToJSON({ options: { id: 'slate' }, nodes }, plan(operations), { fonts: DESIGN_FONTS_HERE }).slate.nodes
const by = (nodes, id) => optionsOf(nodes).find((o) => o.id === id)
const does = (nodes, text, { on = null, page = 'inv', ...more } = {}) => {
  const pages = readPages(nodes)
  const asked = matchDesignAction(text, { pages, page, selected: on ? readSelected(nodes, on, pages) : null, ...more })
  assert.ok(asked, `nothing was read in "${text}"`)
  return { asked, out: runDesignAction(asked.id, asked.input, { slate: { nodes }, ...asked, ...more }) }
}
// what has to be selected, or waiting, for a row's sentence to mean anything
const SELECT = { rewrite: ['inv-line'], font: ['inv-line'], textSize: ['inv-line'], textStyle: ['inv-line'], color: ['inv-line'], swap: ['sto-photo'], crop: ['sto-photo'], photoShape: ['sto-photo'], mirror: ['sto-photo'], straighten: ['sto-photo'], fillPage: ['sto-photo'], cutOut: ['sto-photo'], fade: ['inv-bird'],
  redraw: ['inv-bird'], move: ['inv-bird'], resize: ['inv-bird'], turn: ['inv-bird'], order: ['inv-bird'], align: ['inv-line', 'inv-date', 'inv-place'], space: ['inv-line', 'inv-date', 'inv-place'], group: ['inv-line', 'inv-date', 'inv-place'], copyThing: ['inv-bird'] }
const CHOOSING = [{ name: 'Bird' }, { name: 'Quiet' }, { name: 'Meadow', also: ['green'] }]

test('every action has a control, a sentence, a call and a way it lands', () => {
  assert.equal(new Set(DESIGN_ACTIONS.map(({ id }) => id)).size, DESIGN_ACTIONS.length)
  for (const { id, hand, says, call, lands, tool } of DESIGN_ACTIONS) {
    assert.ok(hand && says.length && /^[a-zA-Z]+\.[a-zA-Z]+$/.test(call) && ['now', 'takes', 'keep', 'card'].includes(lands) && tool, id)
  }
})

test('each sentence leads to its row, and the row does something with it', () => {
  const nodes = slate().nodes
  for (const { id, says } of DESIGN_ACTIONS.filter((one) => one.id !== 'start')) for (const text of says) {
    const { asked, out } = does(nodes, text, { on: SELECT[id] ?? null, page: SELECT[id]?.[0].startsWith('sto') ? 'sto' : 'inv', choosing: ['pick', 'more'].includes(id) ? CHOOSING : null, kit: { hasKit: true, style: { background: '#fff8e7', heading: { backgroundColor: '#1b3a5c', foregroundColor: '#ffffff' }, note: { backgroundColor: '#ffd166', foregroundColor: '#141414' }, headingFont: 'Lora', noteFont: 'Inter' } }, can: { cutOut: true } })
    assert.equal(asked.id, id, `"${text}" was read as ${asked.id}`)
    assert.ok(out && (out.ops?.length || out.takes?.length || out.run || out.agent || out.card), `"${text}" did nothing: ${JSON.stringify(out)}`)
  }
})

test('what it does is what the canvas takes, and nothing else on the slate moves', () => {
  for (const real of [true, false]) {
    const nodes = [...invitation({ first: real, real }), ...back(), ...board(), ...story()]
    for (const { id, says } of DESIGN_ACTIONS.filter((one) => !['start', 'pick', 'more'].includes(one.id))) for (const text of says) {
      if (!real && ['removePage', 'pageOrder'].includes(id)) continue
      const { out } = does(nodes, text, { on: SELECT[id] ?? null, page: SELECT[id]?.[0].startsWith('sto') ? 'sto' : 'inv', kit: { hasKit: true, style: { background: '#fff8e7', heading: { backgroundColor: '#1b3a5c', foregroundColor: '#ffffff' }, note: { backgroundColor: '#ffd166', foregroundColor: '#141414' }, headingFont: 'Lora', noteFont: 'Inter' } } })
      for (const ops of [...(out.ops ? [out.ops] : []), ...(out.takes ?? []).map((take) => take.ops)]) {
        const after = applied(structuredClone(nodes), ops)
        for (const mine of ['n1', 'n2']) assert.deepEqual(by(after, mine), by(nodes, mine), `"${text}" touched a note of the board`)
        assert.notDeepEqual(after, nodes, `"${text}" changed nothing`)
      }
    }
  }
})

test('small words on a photo that fills the page read on a night sky and on snow, and where they may not, it says so', () => {
  const lies = (veil, photo) => `#${[1, 3, 5].map((i) => Math.round(parseInt(veil.backgroundColor.slice(i, i + 2), 16) * veil.opacity + parseInt(photo.slice(i, i + 2), 16) * (1 - veil.opacity)).toString(16).padStart(2, '0')).join('')}`
  // paper and ink, how dark or light a photo they hold out on, and what is said
  for (const [paper, title, when, least, sure] of [['#fff8e7', '#1f3d2b', '#1f3d2b', 4.5, true], ['#f2ede1', '#22312b', '#22312b', 4.5, true], ['#12343b', '#ffffff', '#ffffff', 4.5, true], ['#12343b', '#ffffff', '#f4a3b4', 3, false]]) {
    const from = slate().nodes; for (const [id, changes] of [['sto', { backgroundColor: paper }], ['sto-title', { foregroundColor: title }], ['sto-when', { foregroundColor: when }]]) Object.assign(by(from, id), changes)
    const { out } = does(from, 'fill the page with it', { on: ['sto-photo'], page: 'sto' }), nodes = applied(from, out.ops), veil = optionsOf(nodes).find((o) => o.partName === 'Color over the photo')
    assert.equal(/Check that/.test(out.say), !sure, `${paper} ${when}: ${out.say}`)
    for (const id of ['sto-title', 'sto-when']) for (const photo of ['#000000', '#808080', '#ffffff']) assert.ok(contrast(by(nodes, id).foregroundColor, lies(veil, photo)) >= least, `${id} on ${paper} over ${photo}: ${contrast(by(nodes, id).foregroundColor, lies(veil, photo))}`)
  }
})

test('a photo that fills the page leaves its words readable, whatever is in it', () => {
  const photo = { on: ['sto-photo'], page: 'sto' }, { out } = does(slate().nodes, 'fill the page with it', photo)
  const nodes = applied(slate().nodes, out.ops), page = by(nodes, 'sto'), veil = optionsOf(nodes).find((o) => o.partName === 'Color over the photo'), order = optionsOf(nodes).map(({ id }) => id)
  assert.deepEqual(boxOf(veil), boxOf(page))
  assert.deepEqual(boxOf(by(nodes, 'sto-photo')), boxOf(page))
  assert.ok(veil.opacity >= 0.4 && veil.opacity < 0.9 && veil.backgroundColor === page.backgroundColor, String(veil.opacity))
  assert.ok(order.indexOf('sto') < order.indexOf('sto-photo') && order.indexOf('sto-photo') < order.indexOf(veil.id) && order.indexOf(veil.id) < order.indexOf('sto-title'), 'page, photo, color, words')
  assert.match(out.say, /so the words read/)
  // once is enough, it goes with the page's color, and it covers a page of another size
  const again = applied(structuredClone(nodes), does(nodes, 'fill the page with it', photo).out.ops)
  assert.equal(optionsOf(again).filter((o) => o.partName === veil.partName).length, 1)
  assert.ok(optionsOf(again).findIndex((o) => o.id === 'sto-photo') < optionsOf(again).findIndex((o) => o.id === veil.id))
  const cream = applied(structuredClone(nodes), does(nodes, 'cream background', { page: 'sto' }).out.ops)
  assert.equal(by(cream, veil.id).backgroundColor, by(cream, 'sto').backgroundColor)
  const small = applied(structuredClone(nodes), does(nodes, 'make it A5', { page: 'sto' }).out.ops), of = boxOf(by(small, 'sto')), now = boxOf(by(small, veil.id))
  for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(of[key] - now[key]) < 2, `${key}: ${now[key]} of ${of[key]}`)
})

test('several pieces of text made bigger get wider with it, and only as far as the page has room', () => {
  const menu = () => [...story().slice(0, 1), ...Array.from({ length: 24 }, (_, i) => ({ options: { ...story()[2].options, id: `d${i}`, text: `Dish number ${i} with bread`, xPos: 860 + Math.floor(i / 12) * 470, yPos: 500 + (i % 12) * 90, width: 420, height: 60, fontSize: 32, textXAlign: 'left', textYAlign: 'bottom' } }))]
  const nodes = applied(menu(), does(menu(), 'make the text bigger', { page: 'sto' }).out.ops), one = by(nodes, 'd0'), two = by(nodes, 'd12'), was = by(menu(), 'd0')
  assert.ok(one.fontSize > was.fontSize && one.width / was.width >= one.fontSize / was.fontSize - 0.02, `${one.width} at ${one.fontSize}`)
  assert.ok(one.xPos + one.width * 0.94 <= two.xPos + two.width * 0.06 + 1, 'the columns stay apart')
  assert.equal(one.xPos, was.xPos)
  for (const o of optionsOf(nodes).filter(({ id }) => id !== 'sto')) assert.ok(o.xPos >= 799 && o.xPos + o.width <= 1881, `${o.id} is on the page`)
  // one piece alone grows by what was asked
  const single = story(), out = applied(single, does(story(), 'make it bigger', { on: ['sto-when'], page: 'sto' }).out.ops)
  assert.ok(by(out, 'sto-when').fontSize >= 56 && by(out, 'sto-when').width > 900)
})

test('one color asked for is the color of the page, dark or light, and the words read on it', () => {
  for (const [said, dark] of [['make it dark green', true], ['make it navy', true], ['make it yellow', false]]) {
    const nodes = applied(slate().nodes, does(slate().nodes, said).out.ops), page = by(nodes, 'inv').backgroundColor, light = [1, 3, 5].reduce((sum, i) => sum + parseInt(page.slice(i, i + 2), 16), 0) / 765
    assert.ok(dark ? light < 0.35 : light > 0.45, `${said}: ${page}`)
    assert.ok(contrast(by(nodes, 'inv-names').foregroundColor, page) >= 4.5, `${said}: ${by(nodes, 'inv-names').foregroundColor} on ${page}`)
  }
})

test('what is right and what is wrong, said in one breath, is changed there and nowhere else', () => {
  const nodes = slate().nodes
  for (const [said, id, text] of [['the date is June 19, not June 12', 'inv-date', 'Saturday, June 19 at 2 pm'], ['the time is 3, not 2', 'inv-date', 'Saturday, June 12 at 3 pm'], ["it's in the garden, not in the orchard", 'inv-place', 'in the garden'], ['it should say Robin instead of Wren', 'inv-names', 'Robin & Otis']]) {
    const { asked, out } = does(nodes, said)
    assert.equal(asked.id, 'words', said)
    assert.equal(by(applied(structuredClone(nodes), out.ops), id).text, text)
  }
  // twice there, or not there: the agent reads it
  const pages = readPages(nodes)
  for (const said of ['the number is 5, not 8', 'the background is red, not blue', 'the time is 4, not 9']) assert.equal(matchDesignAction(said, { pages, page: 'inv', selected: null }), null, said)
})

test('"bigger" with nothing chosen asks what, and "the same as a story" makes one', () => {
  const nodes = slate().nodes, pages = readPages(nodes)
  for (const selected of [null, readSelected(nodes, ['inv'], pages)]) {
    const asked = matchDesignAction('bigger', { pages, page: 'inv', selected }), out = runDesignAction(asked.id, asked.input, { slate: { nodes }, ...asked })
    assert.match(out.ask, /What should be bigger/); assert.equal(out.choices.length, 2)
    for (const choice of out.choices) assert.ok(does(nodes, choice).out.ops?.length, choice)
  }
  for (const said of ['the same as an Instagram story', 'and the same for an Instagram story please', 'same as a poster']) assert.ok(does(nodes, said).out.ops?.length, said)
})

test('a page takes another size with everything on it, in proportion', () => {
  const nodes = slate().nodes
  const { out } = does(nodes, 'make it A5')
  const after = applied(structuredClone(nodes), out.ops), page = by(after, 'inv')
  assert.deepEqual([page.page.unit, page.page.w, page.page.h], ['mm', 148, 210])
  assert.ok(Math.abs(page.width - 559.4) < 1 && Math.abs(page.height - 793.7) < 1, `${page.width} x ${page.height}`)
  assert.equal(out.lands, 'now')
  assert.ok(by(after, 'inv-names').fontSize > 44)
  const square = does(nodes, 'make it square').out
  assert.equal(square.lands, 'keep', 'words that had to move wait for Keep')
  const made = applied(structuredClone(nodes), square.ops), box = boxOf(by(made, 'inv'))
  for (const o of optionsOf(made).filter((one) => one.pageId === 'inv')) {
    const b = boxOf(o)
    assert.ok(b.x >= box.x - 1 && b.y >= box.y - 1 && b.x + b.width <= box.x + box.width + 1 && b.y + b.height <= box.y + box.height + 1, `${o.id} is off the page`)
  }
  // a page that no longer has room where it is stands clear of the notes beside it
  for (const o of optionsOf(made).filter((one) => one.pageId !== 'inv' && one.id !== 'inv')) {
    const b = boxOf(o)
    assert.ok(!(b.x < box.x + box.width && box.x < b.x + b.width && b.y < box.y + box.height && box.y < b.y + b.height), `the page lies over ${o.id}`)
  }
})

test('three sizes of one page are three pages of its set, clear of everything', () => {
  const nodes = slate().nodes
  const { out } = does(nodes, 'a post, a story and a poster of this')
  assert.equal(out.lands, 'keep')
  const after = applied(structuredClone(nodes), out.ops), pages = readPages(after)
  assert.deepEqual(out.pages.map((id) => pages.find((page) => page.id === id).name), ['Post', 'Story', 'Poster'])
  assert.ok(out.pages.every((id) => pages.find((page) => page.id === id).parts.length === 6 && pages.find((page) => page.id === id).set === 'inv'))
  const boxes = pages.map(({ box }) => box)
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(!(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height))
})

test('small words', () => {
  const nodes = slate().nodes
  const text = (said, on, id) => { const { out } = does(nodes, said, { on }); return by(applied(structuredClone(nodes), out.ops), id) }
  assert.equal(text('it starts at four', null, 'inv-date').text, 'Saturday, June 12 at 4 pm')
  assert.equal(text('it starts at half past six pm', null, 'inv-date').text, 'Saturday, June 12 at 6:30 pm')
  assert.equal(text('change "in the orchard" to "at the farm"', null, 'inv-place').text, 'at the farm')
  assert.equal(text('make this 24 pt', ['inv-line'], 'inv-line').fontSize, 24)
  assert.equal(text('match the names', ['inv-line'], 'inv-line').fontFamily, 'Lora')
  assert.equal(text('set the names in Gloock', null, 'inv-names').fontFamily, 'Gloock')
  assert.equal(text('all capitals', ['inv-line'], 'inv-line').textTransform, 'uppercase')
  const added = does(nodes, 'add "Dinner to follow" under the date').out
  // (the lines after it move down to make room, and the reply says so: it is the page as it is then that nothing may lie over)
  const now = applied(structuredClone(nodes), added.ops), note = by(now, added.notes[0])
  assert.match(added.say, /I moved the other lines a little to make room\.$/)
  assert.equal(note.pageId, 'inv')
  assert.ok(boxOf(note).y > boxOf(by(nodes, 'inv-date')).y)
  assert.ok(!optionsOf(now).filter((o) => o.pageId === 'inv' && o.id !== note.id).some((o) => { const a = boxOf(o), b = boxOf(note); return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height }), 'it lies over something')
})

test('dark paper keeps every line readable, and says what it changed', () => {
  const nodes = slate().nodes
  const { out } = does(nodes, 'put it on dark green')
  const after = applied(structuredClone(nodes), out.ops)
  assert.equal(by(after, 'inv').backgroundColor, '#1f3d2b')
  assert.ok(optionsOf(after).filter((o) => o.pageId === 'inv' && wordsOf(o)).every((o) => o.foregroundColor === '#ffffff'))
  assert.match(out.say, /changed the color of 5 lines so they stay readable/)
})

test('three colors: each changes the page, its words and its drawing, and all three differ', () => {
  const nodes = slate().nodes
  const { out } = does(nodes, 'make it warmer')
  assert.equal(out.takes.length, 3)
  const papers = out.takes.map(({ ops }) => { const after = applied(structuredClone(nodes), ops); assert.notEqual(by(after, 'inv-bird').artwork.tokens.main, '#c8372d'); return by(after, 'inv').backgroundColor })
  assert.equal(new Set(papers).size, 3)
})

test('a photo: closer, wider, square and all over the page, and never squashed', () => {
  const nodes = slate().nodes
  const crop = (said) => { const { out } = does(nodes, said, { on: ['sto-photo'], page: 'sto' }); return { out, o: by(applied(structuredClone(nodes), out.ops), 'sto-photo') } }
  const even = (o) => { const b = boxOf(o), c = o.imageCrop; return Math.abs((c.w * 1600) / (c.h * 1200) - b.width / b.height) < 0.01 }
  const closer = crop('crop it closer')
  assert.ok(closer.o.imageCrop.w < 0.75 && even(closer.o))
  assert.deepEqual([closer.out.slider.from, closer.out.slider.to], [1, 4])
  // the slider writes the same change: its value goes back in under `key`
  const again = runDesignAction('crop', { closer: closer.out.slider.value }, { slate: { nodes }, target: { ids: ['sto-photo'] } })
  assert.deepEqual(again.ops, closer.out.ops)
  const full = crop('fill the page with it')
  assert.ok(even(full.o) && full.o.width === 1080 && full.o.height === 1920)
  const order = optionsOf(applied(structuredClone(nodes), full.out.ops)).map((o) => o.id)
  assert.ok(order.indexOf('sto') < order.indexOf('sto-photo') && order.indexOf('sto-photo') < order.indexOf('sto-title'))
})

test('a locked thing stays, and one named and not pointed at waits before it goes', () => {
  const nodes = slate().nodes
  assert.equal(does(nodes, 'take out the bird').out.lands, 'keep')
  assert.equal(does(nodes, 'take it out', { on: ['inv-bird'] }).out.lands, 'now')
  by(nodes, 'inv-bird').isLocked = true
  assert.match(does(nodes, 'make it bigger', { on: ['inv-bird'] }).out.say, /locked/)
})

test('a page alone has no back: another design on the slate is not one', () => {
  const nodes = [...invitation(), ...story()], pages = readPages(nodes)
  assert.equal(matchDesignAction('delete the back', { pages, page: 'inv' }), null)
})

test('no brand yet: it is asked for, never guessed', () => {
  const nodes = slate().nodes
  assert.equal(does(nodes, 'use our brand').out.need, 'brand')
  assert.match(does(nodes, 'use our brand', { kit: { hasKit: false } }).out.ask, /do not have your brand yet/)
})

test('at most four sentences to press, each one read by rule', () => {
  const nodes = slate().nodes, pages = readPages(nodes)
  for (const ids of [['inv'], ['sto'], ['sto-photo'], ['inv-names'], ['inv-line'], ['inv-bird'], ['inv-line', 'inv-date', 'inv-place']]) {
    const selected = readSelected(nodes, ids, pages), list = sentencesFor(selected, { pages })
    assert.ok(list.length >= 2 && list.length <= 4, ids.join())
    for (const { ask } of list) assert.ok(matchDesignAction(ask, { pages, page: selected.page.id, selected }), `"${ask}" is offered and not understood`)
    assert.ok(actionsFor(selected).length > 5)
    assert.match(byHand(selected), /^By hand: /)
  }
})

test('the page check of the engine reads these pages', () => {
  assert.equal(typeof studio.checkPage, 'function')
})

test('in another shape, words beside a drawing that runs from edge to edge do not end up on it', () => {
  const page = { x: 0, y: 0, width: 480, height: 672 }
  const parts = [
    { id: 'rope', box: { x: 0, y: 140, width: 480, height: 260 } },
    { id: 'one', box: { x: 36, y: 16, width: 420, height: 122 } },
    { id: 'two', box: { x: 36, y: 404, width: 420, height: 110 } },
    { id: 'day', box: { x: 36, y: 530, width: 420, height: 30 } },
  ]
  for (const to of [{ width: 1080, height: 1350 }, { width: 1080, height: 1920 }, { width: 1728, height: 2304 }]) {
    const { boxes } = refit(page, to, parts), [rope, one, two, day] = boxes
    assert.ok(one.y >= 0 && one.y + one.height <= rope.y, `${to.width} x ${to.height}: above it`)
    assert.ok(two.y >= rope.y + rope.height && day.y >= two.y + two.height && day.y + day.height <= to.height, `${to.width} x ${to.height}: below it`)
    assert.deepEqual(Object.keys(one), ['id', 'x', 'y', 'width', 'height', 'scale'])
  }
})

// a page as the design steps leave it: a two-line headline at the top edge, set a step off its place in its box, facts under
// each other on one edge (their boxes begin where their size puts them), and a drawing in two parts
const madePage = () => {
  const line = (id, text, x, y, width, height, fontSize, more = {}) => ({ options: { id, text, pageId: 'm', xPos: x, yPos: y, width, height, fontSize, backgroundColor: 'transparent', foregroundColor: '#f7efdc', textXAlign: 'left', textYAlign: 'bottom', lineHeight: 1.06, ...more } })
  const art = (id, x, y, width, height, svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="var(--main, #eda31d)"/></svg>') => ({ options: { id, text: '', pageId: 'm', xPos: x, yPos: y, width, height, backgroundColor: 'transparent', svgContent: svg, artwork: { svg, fit: 'meet', tokens: { main: '#eda31d' } } } })
  return [{ options: { id: 'm', text: '', sbRole: 'background', xPos: 0, yPos: 0, width: 816, height: 1056, backgroundColor: '#14264a', page: { v: 1, unit: 'in', w: 8.5, h: 11 }, pageName: 'Flyer' } },
    art('big', 436, 330, 380, 380), art('dot', 570, 460, 110, 110),
    line('head', 'Yard\nsale', 21.2, 0, 569, 761, 266.8, { textOffset: { x: 0, y: -160.7 }, sbRole: 'title', role: 'title' }), line('when', 'Feb 6 and 7', 27.9, 695, 402, 108, 62.8), line('hours', '8 am to 2 pm', 36.5, 813.9, 187, 55, 24.1), line('where', '77 Quail Run Rd, Bend', 32, 866.7, 298, 55, 24.1)]
}
test('in another shape the lines of a page still begin under each other, and a drawing in two parts stays one', () => {
  for (const said of ['make it square', 'make it landscape', 'make it an instagram story']) {
    const nodes = applied(madePage(), does(madePage(), said, { page: 'm' }).out.ops), now = (id) => boxOf(by(nodes, id)), k = by(nodes, 'head').fontSize / 266.8
    // (small lines are kept as large as can be read, so it is the letters that begin under each other, not the boxes)
    const left = (list, id) => inkOf(by(list, id)).x
    for (const id of ['head', 'when', 'where']) assert.ok(Math.abs((left(nodes, id) - left(nodes, 'hours')) - (left(madePage(), id) - left(madePage(), 'hours')) * k) < 1.5, `${said}: ${id}`)
    assert.ok(by(nodes, 'hours').fontSize >= 24.1 * k - 0.1, said)
    assert.ok(Math.abs(by(nodes, 'head').textOffset.y + 160.7 * k) < 1, `${said}: ${JSON.stringify(by(nodes, 'head').textOffset)}`)
    const by2 = now('big').width / 380
    assert.ok(Math.abs(now('dot').x - now('big').x - 134 * by2) < 1.5 && Math.abs(now('dot').y - now('big').y - 130 * by2) < 1.5, `${said}: the dot left its circle`)
  }
})
test('a headline of two lines, set from the middle of its box, grows and keeps clear of the top of its page', () => {
  const page = () => madePage().map((note) => (note.options.id === 'head' ? { options: { ...note.options, textYAlign: 'middle', textOffset: { x: 0, y: -70 } } } : note))
  // how high the first line's capitals reach: the face's middle, and nearly half of its size over it
  const top = (o) => boxOf(o).y + boxOf(o).height / 2 + o.textOffset.y - (o.lineHeight * o.fontSize) / 2 - 0.44 * o.fontSize
  for (const said of ['make the headline bigger', 'make all the text bigger']) {
    const nodes = applied(page(), does(page(), said, { page: 'm' }).out.ops), head = by(nodes, 'head')
    assert.ok(head.fontSize > 266.8 * 1.04, said)
    assert.ok(top(head) > 20, `${said}: ${top(head)}`)
  }
})
test('a headline asked to be bigger stays on its page and off the line under it', () => {
  const { out } = does(madePage(), 'make the headline bigger', { page: 'm' }), nodes = applied(madePage(), out.ops), head = by(nodes, 'head'), box = boxOf(head)
  assert.ok(head.fontSize > 266.8 * 1.1, String(head.fontSize))
  const foot = box.y + box.height * 0.96 - 8 + head.textOffset.y, top = foot - 2 * head.fontSize * 1.06 * 0.9
  assert.ok(top >= 0 && foot <= boxOf(by(nodes, 'when')).y + 60, `${top} to ${foot}`)
  // a list with no room between its lines: what stands under the line makes way
  const list = applied(madePage(), does(madePage(), 'make it bigger', { on: ['hours'], page: 'm' }).out.ops), gap = boxOf(by(list, 'where')).y - boxOf(by(list, 'hours')).y - boxOf(by(list, 'hours')).height
  assert.ok(by(list, 'hours').fontSize > 24.1 && gap > -boxOf(by(list, 'hours')).height * 0.2, String(gap)) // (a box keeps a fifth clear above and below its letters)
})
// how much of two boxes of one line each lies over the other, up and down, past the clear fifth a line's box keeps at its sides
const over = (a, b) => (a.x < b.x + b.width && b.x < a.x + a.width ? Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) - 0.2 * Math.min(a.height, b.height) : 0)
test('longer words in the place of short ones get a wider box, so they keep their size, and stay on their line\'s edge', () => {
  const box = { x: 0.04, y: 0.04, w: 0.92, h: 0.92 }, page = () => madePage().map((note) => (note.options.id === 'hours' ? { options: { ...note.options, text: 'Gym', xPos: 38, width: 74, textYAlign: 'middle', textBox: box } } : note))
  const say = (to) => { const nodes = page(); return by(applied(nodes, runDesignAction('words', { to, whole: true }, { slate: { nodes }, target: { ids: ['hours'], page: 'm' } }).ops), 'hours') }
  const o = say('In the cafeteria'), at = boxOf(o)
  assert.equal(o.text, 'In the cafeteria')
  assert.ok(at.width * 0.92 >= 'In the cafeteria'.length * 24.1 * 0.5, String(at.width))
  assert.ok(Math.abs(at.x + at.width * 0.04 - 38 - 74 * 0.04) < 0.6, 'the letters begin where they began')
  assert.ok(at.x + at.width <= 816)
  const same = boxOf(say('Den'))
  assert.deepEqual([same.x, same.width], [38, 74], 'as short as before: nothing moves')
})
test('a short name in the place of another stays on its line, and no words grow onto the picture under them', () => {
  // the invitation with the rope: a name set at the foot of its box, close over a drawing across the page
  const nodes = [{ options: { id: 'p', shape: 'rectangle', text: '', xPos: 0, yPos: 0, width: 480, height: 672, backgroundColor: '#f7c8c6', page: { w: 5, h: 7, unit: 'in', name: 'Invitation' } } },
    { options: { id: 'rope', pageId: 'p', text: '', xPos: 0, yPos: 134, width: 480, height: 272, backgroundColor: 'transparent', svgContent: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#a3243b"/></svg>', artwork: { v: 1 } } },
    { options: { id: 'name', pageId: 'p', text: 'Wrenna', xPos: 30, yPos: 17, width: 421, height: 125, fontSize: 84, lineHeight: 0.95, backgroundColor: 'transparent', foregroundColor: '#3c1420', textXAlign: 'left', textYAlign: 'bottom' } }]
  const say = (to) => { const o = by(applied(nodes, runDesignAction('words', { to, whole: true }, { slate: { nodes }, target: { ids: ['name'], page: 'p' } }).ops), 'name'); return { ...boxOf(o), size: o.fontSize, text: o.text } }
  for (const name of ['Ana & Bo', 'Still ours']) { const now = say(name); assert.deepEqual([now.y, now.height, now.size, now.text], [17, 125, 84, name]) }
  const long = say('Wrenna Alexandra Montgomery')
  assert.ok(long.y + long.height <= 142.5 && long.size < 84, JSON.stringify(long))
})
test('words added where the page ends make room for themselves: nothing over another line, nothing off the page', () => {
  const lines = ['when', 'hours', 'where', 'pay'], low = () => { const nodes = madePage().map((note) => ({ options: { ...note.options } })), down = 1040 - Math.max(...lines.map((id) => by(nodes, id)).filter(Boolean).map((o) => boxOf(o).y + boxOf(o).height)); for (const id of lines) { const o = by(nodes, id); if (o) o.yPos += down } return nodes }
  for (const text of ['$100 reward', 'Bring a chair, a blanket and a warm drink']) {
    const nodes = low(), out = runDesignAction('addWords', { text, side: 'under' }, { slate: { nodes }, target: { ids: ['m'], page: 'm' } }), now = applied(nodes, out.ops), added = boxOf(by(now, out.notes[0]))
    assert.ok(!/full/.test(out.say), out.say)
    assert.ok(added.y + added.height <= 1056 * 0.98 && added.x + added.width <= 816, JSON.stringify(added))
    assert.ok(added.width >= text.length * 24.1 * 0.5, `one line: ${added.width}`)
    for (const id of lines) if (by(now, id)) assert.ok(over(added, boxOf(by(now, id))) <= 0, `${text} lies over ${id}`)
    assert.deepEqual(boxOf(by(now, 'head')), boxOf(by(nodes, 'head')), 'the headline stays')
  }
})
test('a headline set from the left grows no further than its page does on the right, and one set from the right no further than on the left', () => {
  for (const [side, x] of [['left', 65], ['right', 66]]) for (const [text, size] of [['Good Dog Academy', 60], ['Alder Room', 72]]) {
    const nodes = [madePage()[0], { options: { id: 'h', pageId: 'm', text, xPos: x, yPos: 150, width: 685, height: 140, fontSize: size, backgroundColor: 'transparent', foregroundColor: '#f7efdc', textXAlign: side, textYAlign: 'middle', shape: 'rectangle' } }]
    const o = by(applied(nodes, runDesignAction('textSize', { by: 'bigger', much: 'lot' }, { slate: { nodes }, target: { ids: ['h'], page: 'm' } }).ops), 'h'), box = boxOf(o)
    assert.ok(o.fontSize > size * 1.04, `${text}: ${o.fontSize}`)
    assert.ok(box.x >= -0.5 && box.x + box.width <= 816.5, `${side}: ${JSON.stringify(box)}`)
    assert.ok(text.length * o.fontSize * 0.5 <= box.width, `${text} at ${o.fontSize} in ${box.width}`)
  }
})
test('a long headline in the place of a short one is set in a size that fits its page, clear of the line under it', () => {
  const nodes = madePage().map((note) => (note.options.id === 'head' ? { options: { ...note.options, textYAlign: 'middle', textOffset: { x: 0, y: -70 }, textBox: { x: 0.04, y: 0.04, w: 0.92, h: 0.92 } } } : note))
  const text = 'The great spring yard sale of Alder Street', o = by(applied(nodes, runDesignAction('words', { to: text, whole: true }, { slate: { nodes }, target: { ids: ['head'], page: 'm' } }).ops), 'head'), box = boxOf(o)
  assert.ok(o.fontSize > 90 && o.fontSize < 240, String(o.fontSize))
  // broken between words at a generous width for each letter, its lines are inside the page and over the date
  let rows = 1, at = 0
  for (const word of text.split(' ')) { const wide = word.length * o.fontSize * 0.5; if (at && at + wide > box.width * 0.92 - 10) { rows += 1; at = 0 } at += wide + o.fontSize * 0.3 }
  const middle = box.y + box.height / 2 + o.textOffset.y, half = (rows * o.fontSize * o.lineHeight) / 2
  assert.ok(middle - half > -0.1 * o.fontSize && middle + half < boxOf(by(nodes, 'when')).y + 30 && box.x + box.width <= 816.5, `${rows} lines, ${middle - half} to ${middle + half}`)
})
test('a page made from another is a group of its own: choosing or moving one never takes the other with it', () => {
  const grouped = () => madePage().map(({ options }) => ({ options: { ...options, groupId: 'design' } }))
  for (const said of ['the same as an instagram story', 'copy this page']) {
    const nodes = applied(grouped(), does(grouped(), said, { page: 'm' }).out.ops), [first, second] = readPages(nodes)
    assert.equal(readPages(nodes).length, 2, said)
    const groups = (page) => [...new Set([page.options, ...page.parts].map((o) => o.groupId))]
    assert.deepEqual(groups(first), ['design'], said)
    assert.equal(groups(second).length, 1, `${said}: ${groups(second)}`)
    assert.ok(groups(second)[0] && groups(second)[0] !== 'design', said)
    assert.equal(second.parts.length, first.parts.length)
  }
})
test('a font said of a whole page is every word\'s on it', () => {
  const { nodes } = slate(), { asked, out } = does(nodes, 'set it in Gloock', { on: ['inv'] })
  const words = readPages(nodes).find(({ id }) => id === 'inv').parts.filter((o) => wordsOf(o)).map(({ id }) => id)
  assert.equal(asked.id, 'font')
  const now = applied(nodes, out.ops)
  assert.ok(words.length > 1 && words.every((id) => by(now, id).fontFamily === 'Gloock'), out.say)
  assert.equal(out.say, 'Every word on the page, set in Gloock.')
})
