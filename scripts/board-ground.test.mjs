// The words a board writes beside its columns (its name and question, a plan's dates and sums) can be read on whatever
// background a slate has: on the canvas and in every picture, file and app that draws the board (imports/ui/common/boardGround.mjs).
//   1. on any plain color they reach 4.5 to 1; on a gradient against all of it, or on a card of white; on a photo with a card
//   2. each way of drawing asks for the background it shows itself
//   3. words on a column, and a designed board's own colors, stay as they are
//   4. the canvas sets it again when the background changes, and puts it back
//   5. a board that is presented stands on its presentation's ground, whatever the slate's is
//   6. a file made in the browser has them in a color for the background that file shows
// Run: node --import ./scripts/one-engine.mjs --test scripts/board-ground.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { catalog } from 'slateboxjs/catalog'
import { slateForDiagram, slateForFile, slateForView } from '../web/app/server/actions/slate-view.mjs'
import { drawnDocument } from '../web/app/server/common/drawn-document.mjs'
import { canvasShellBoard } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { builtinContent } from '../web/app/server/library/builtins.mjs'
import { componentSet } from '../web/app/imports/api/common/component-add.mjs'
import { KIT_BOARD_KINDS } from '../web/app/imports/api/common/workshop-phone-view.mjs'
import { groundOf, inkBoardWords, inkOnGround, inkedForExport, plainInk } from '../web/app/imports/ui/common/boardGround.mjs'
import { boardDress } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { boardWordsOn } from '../web/app/imports/ui/common/boardWordsOn.mjs'
import { contrast } from '../web/app/imports/ui/common/canvasTheme.mjs'

const INKS = ['#1f3d33', '#34433f', '#1f7a5c', '#c2410c', '#7b3fa0']
const DARK = { backgroundColor: '#1b2a41' }, NIGHT = { backgroundColor: '#ffffff', backgroundColorAsGradient: true, backgroundGradientColors: ['#0f2027', '#2c5364'] }
const DAWN = { ...NIGHT, backgroundGradientColors: ['#0f2027', '#ffffff'] }, PHOTO = { backgroundColor: '#ffffff', backgroundImage: 'https://a.example/p.jpg' }
const boards = catalog.map((entry) => ({ id: entry.id, workshop: builtinContent(entry).workshop })).filter(({ workshop }) => KIT_BOARD_KINDS.includes(workshop?.kind))
const slateOf = (workshop, containerStyle) => ({ options: { name: 'Plan', workshopOrigin: { x: 0, y: 0 }, containerStyle }, nodes: [], shareId: 'abc', ...componentSet(workshop, { x: 0, y: 0 }) })
const painted = ({ nodes }) => nodes.filter(({ options }) => options.id.includes('layer-text-')).map(({ options }) => options)
// (a column without a fill, a number line's, shows the slate through it)
const columnsOf = ({ nodes }) => nodes.filter(({ options }) => options.id.startsWith('column-') && options.backgroundColor !== 'transparent').map(({ options }) => options)
// a board made before boards had the studio look: some of its columns have no fill
const older = (slate) => { const { look, ...workshop } = slate.creative.model.workshop; assert.ok(look); return { ...slate, creative: { ...slate.creative, model: { ...slate.creative.model, workshop } } } }
const onColumn = (word, columns) => { const x = word.xPos + word.width / 2, y = word.yPos + word.height / 2; return columns.some((c) => x > c.xPos && x < c.xPos + c.width && y > c.yPos && y < c.yPos + c.height) }
// (its kicker is light on a dark label of its own)
const onLabel = (word) => word.foregroundColor === '#ffffff'

test('on every plain color each of a board\'s inks can be read', () => {
  for (let r = 0; r <= 255; r += 17) for (let g = 0; g <= 255; g += 17) for (let b = 0; b <= 255; b += 17) {
    const backgroundColor = `#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}`, ground = groundOf({ backgroundColor })
    for (const ink of INKS) {
      const look = inkOnGround(ink, ground)
      assert.ok(!look?.behind && contrast(look?.ink ?? ink, backgroundColor) >= 4.5, `${ink} on ${backgroundColor}: ${JSON.stringify(look)}`)
    }
  }
})

test('a white slate, and a color its words read on, change nothing', () => {
  for (const style of [undefined, null, {}, '#ffffff', { backgroundColor: '#fff' }]) assert.equal(groundOf(style), null)
  for (const ink of INKS) assert.equal(inkOnGround(ink, groundOf({ backgroundColor: '#fdf9f0' })), null)
})

test('on a gradient words read against all of it, or have white behind them; on a photo they have it too', () => {
  for (const ink of INKS) {
    const { ink: light, behind } = inkOnGround(ink, groundOf(NIGHT))
    assert.equal(behind, undefined)
    for (const stop of NIGHT.backgroundGradientColors) assert.ok(contrast(light, stop) >= 4.5, `${light} on ${stop}`)
    for (const style of [DAWN, PHOTO]) assert.deepEqual(inkOnGround(ink, groundOf(style)), { ink, behind: '#ffffff' })
    assert.ok(contrast(ink, '#ffffff') >= 4.5)
  }
  assert.deepEqual(groundOf({ ...DARK, backgroundGradientStops: [{ offset: 0, color: '#000' }, { offset: 1, color: '#111' }], backgroundColorAsGradient: true, backgroundGradientColors: ['#fff', '#eee'] }).colors.length, 2, 'its placed stops go first')
  // a stop you can see through lies over the slate's color
  const veil = (color, backgroundColor, ...parts) => ({ backgroundColor, backgroundColorAsGradient: true, backgroundGradientStops: parts.map((opacity, offset) => ({ offset, color, opacity })) })
  assert.equal(inkOnGround('#1f3d33', groundOf(veil('#000000', '#ffffff', 0.05, 0.2))), null, 'a faint gradient over white is light')
  assert.ok(contrast(inkOnGround('#1f3d33', groundOf(veil('#ffffff', '#14201b', 0, 0.1))).ink, '#2c3732') >= 4.5, 'and over a dark color it is dark')
  for (const unread of [{ backgroundColor: 'navy' }, { ...NIGHT, backgroundGradientColors: ['navy', '#ffffff'] }, { ...NIGHT, backgroundGradientColors: ['hsl(200, 50%, 10%)', '#000000'] }]) assert.deepEqual(groundOf(unread), { photo: true }, 'a color this does not read is judged as a photo is')
  assert.ok(groundOf({ ...DARK, backgroundGlows: [{ color: '#ffffff', opacity: 0.8 }] }).colors.length === 2, 'a glow is part of it')
})

test('in a file, a view, an app and a diagram the words stand on the background that is shown there', () => {
  let seen = 0
  for (const { id, workshop } of boards) {
    const plain = painted(slateForFile(slateOf(workshop, { backgroundColor: '#ffffff' })))
    const look = (draw, style) => { const drawn = draw(slateOf(workshop, style)), columns = columnsOf(drawn); return painted(drawn).map((word, i) => ({ word, was: plain[i], on: onColumn(word, columns) })) }
    for (const [draw, style, grounds] of [[slateForFile, DARK, ['#1b2a41']], [slateForView, DARK, ['#1b2a41']], [drawnDocument, DARK, ['#1b2a41']], [slateForFile, NIGHT, NIGHT.backgroundGradientColors]]) {
      for (const { word, was, on } of look(draw, style)) {
        assert.equal(word.text, was.text, id)
        if (on || onLabel(was)) continue
        seen += 1
        for (const ground of grounds) assert.ok(contrast(word.foregroundColor, ground) >= 4.5, `${id}: "${word.text}" ${word.foregroundColor} on ${ground}`)
      }
    }
    // (a view shows no gradient and a diagram file no background: there the slate is white; a file leaves the photo out)
    for (const [draw, style] of [[slateForView, NIGHT], [slateForFile, PHOTO], [slateForView, PHOTO], [slateForDiagram, DARK]]) for (const { word, was } of look(draw, style)) assert.deepEqual([word.foregroundColor, word.backgroundColor], [was.foregroundColor, was.backgroundColor], id)
    // (behind a word on a photo: a card of white, wide and high enough for it)
    const photo = drawnDocument(slateOf(workshop, PHOTO)), cards = photo.nodes.filter(({ options }) => options.id.includes('layer-art-')).flatMap(({ options }) => [...options.svgContent.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)" rx="4" fill="#ffffff"\/>/g)].map((found) => found.slice(1).map(Number)))
    for (const { word, was, on } of look(drawnDocument, PHOTO)) if (!on && !onLabel(was)) {
      assert.equal(word.foregroundColor, was.foregroundColor, id)
      const x = word.xPos + word.width / 2, y = word.yPos + word.height / 2
      assert.ok(cards.some(([left, top, width, height]) => x > left && x < left + width && y > top && y < top + height && width > word.width - 16 && height >= word.fontSize), `${id}: "${word.text}" has its card`)
    }
  }
  assert.ok(seen > 40, `${seen} words were looked at`)
})

test('the first view of a public slate on a phone has the board\'s name in a color that reads on it', () => {
  const lanes = catalog.map((entry) => builtinContent(entry).workshop).filter((workshop) => workshop && !KIT_BOARD_KINDS.includes(workshop.kind))
  let named = 0
  for (const workshop of lanes) for (const backgroundColor of ['#1b2a41', '#ffffff']) {
    const label = canvasShellBoard({ ...slateOf(workshop, { backgroundColor }), options: { name: 'Plan', isPublic: true, workshopOrigin: { x: 0, y: 0 }, containerStyle: { backgroundColor } } })?.phone?.title
    if (!label) continue
    named += 1
    assert.ok(contrast(label.color, backgroundColor) >= 4.5, `${workshop.title}: ${label.color} on ${backgroundColor}`)
  }
  assert.ok(named > 4, `${named} names`)
})

test('a note of the board\'s own without a box, as a pipeline\'s forecast, reads on the slate too, in a file and on the canvas', () => {
  let seen = 0
  for (const workshop of catalog.map((entry) => builtinContent(entry).workshop).filter(Boolean)) for (const draw of [slateForFile, slateForView, drawnDocument]) {
    const drawn = draw(slateOf(workshop, DARK)), was = draw(slateOf(workshop, { backgroundColor: '#ffffff' })), columns = columnsOf(drawn)
    drawn.nodes.forEach(({ options }, i) => {
      if (!/^(caption|gauge|lane)-/.test(options.id) || options.backgroundColor !== 'transparent' || !options.text?.trim()) return
      if (onColumn(options, columns)) { assert.equal(options.foregroundColor, was.nodes[i].options.foregroundColor, options.id); return }
      seen += 1
      assert.ok(contrast(options.foregroundColor, '#1b2a41') >= 4.5, `${workshop.title}: ${options.id} ${options.foregroundColor}`)
    })
  }
  assert.ok(seen >= 6, `${seen} notes: a pipeline\'s forecast and a page\'s paper, in a file, a view and an app`)
  const { window } = new JSDOM('<div id="canvas"><svg><g data-governed="decoration" data-node-id="b2:gauge-forecast"><text fill="#1d2b2a">Forecast</text></g><g data-node-id="caption-mine"><text fill="#1d2b2a">Mine</text></g></svg></div>', { pretendToBeVisual: true })
  const canvas = window.document.getElementById('canvas'), [board, mine] = window.document.querySelectorAll('text'), before = canvas.innerHTML
  inkBoardWords(canvas, groundOf(DARK))
  assert.ok(contrast(plainInk(board.style.getPropertyValue('fill')), DARK.backgroundColor) >= 4.5); assert.equal(mine.style.getPropertyValue('fill'), '', 'somebody\'s own note')
  inkBoardWords(canvas, null)
  assert.equal(canvas.innerHTML.replaceAll(' style=""', ''), before)
  window.close()
})

test('a board made before boards had a look: its words over a column without a fill stand on the slate, in every file, view and app', () => {
  let open = 0
  for (const { id, workshop } of boards) for (const draw of [slateForFile, slateForView, drawnDocument]) {
    const slate = older(slateOf(workshop, DARK)), drawn = draw(slate), columns = columnsOf(drawn), plain = painted(draw({ ...slate, options: { ...slate.options, containerStyle: { backgroundColor: '#ffffff' } } }))
    const bare = drawn.nodes.filter(({ options }) => options.id.startsWith('column-') && options.backgroundColor === 'transparent').map(({ options }) => options)
    painted(drawn).forEach((word, i) => {
      if (onColumn(word, columns) || onLabel(plain[i])) return
      if (onColumn(word, bare)) open += 1
      assert.ok(contrast(word.foregroundColor, DARK.backgroundColor) >= 4.5, `${id}: "${word.text}" ${word.foregroundColor}`)
    })
  }
  assert.ok(open > 20, `${open} words stand over such a column`)
})

test('words on a column keep their color', () => {
  let kept = 0
  for (const { id, workshop } of boards) {
    const plain = slateForFile(slateOf(workshop, { backgroundColor: '#ffffff' })), dark = painted(slateForFile(slateOf(workshop, DARK))), columns = columnsOf(plain)
    painted(plain).forEach((word, i) => {
      if (!onColumn(word, columns)) return
      kept += 1
      assert.equal(dark[i].foregroundColor, word.foregroundColor, `${id}: "${word.text}"`)
    })
  }
  assert.ok(kept > 10, `${kept} words stand on a column`)
})

test('on the canvas the words are set on their own, follow the background, and are put back', async () => {
  const { window } = new JSDOM(`<div id="canvas"><svg><g data-node-id="column-1"><path data-node-background-path="" fill="#e6efe9"/></g><g data-node-id="column-2" id="bare"><path data-node-background-path="" fill="transparent"/></g><g data-board-chrome="">
    <text id="name" fill="#1f3d33" style="fill: var(--slatebox-board-title, #1f3d33)">Plan</text></g><g data-board-layer="">
    <text id="inside" fill="#34433f" style="fill: var(--slatebox-board-canvas-ink, #34433f)">Mon</text>
    <text id="over" fill="#34433f" style="fill: var(--slatebox-board-canvas-ink, #34433f)">50</text>
    <text id="ringed" fill="#34433f" paint-order="stroke" style="fill: var(--slatebox-board-ink, #34433f)">Now</text>
    <text id="chosen" fill="#aa0055" style="fill: #aa0055">Designed</text></g></svg></div>`, { pretendToBeVisual: true })
  const at = (id) => window.document.getElementById(id), canvas = at('canvas'), box = (left, top) => () => ({ left, top, width: 10, height: 10, right: left + 10, bottom: top + 10 })
  window.document.querySelector('[data-node-id]').getBoundingClientRect = () => ({ left: 0, top: 50, width: 100, height: 100, right: 100, bottom: 150 })
  at('name').getBoundingClientRect = box(10, 10); at('inside').getBoundingClientRect = box(10, 70); at('chosen').getBoundingClientRect = box(40, 10); at('ringed').getBoundingClientRect = box(60, 10)
  // (a column without a fill: the word over it stands on the slate)
  at('bare').getBoundingClientRect = () => ({ left: 200, top: 50, width: 100, height: 100, right: 300, bottom: 150 }); at('over').getBoundingClientRect = box(210, 70)
  const before = canvas.innerHTML, ink = (id) => at(id).style.getPropertyValue('fill')
  let style = null, asked = 0
  const end = boardWordsOn(canvas, () => style, () => { asked += 1; return asked === 1 ? Promise.reject(new Error('offline')) : import('../web/app/imports/ui/common/boardGround.mjs') })
  assert.equal(canvas.innerHTML, before, 'a white slate: untouched'); assert.equal(asked, 0, 'and nothing is loaded for it')
  const shown = async (next) => { style = next; canvas.style.background = `rgb(${Math.round(Math.random() * 200)}, 1, 1)`; await new Promise((done) => { window.setTimeout(done, 60) }) }
  await shown(DARK)
  assert.equal(asked, 1); assert.match(ink('name'), /board-title/, 'offline: as it was')
  await shown(DARK)
  assert.ok(contrast(plainInk(ink('name')), DARK.backgroundColor) >= 4.5, ink('name'))
  assert.ok(contrast(plainInk(ink('over')), DARK.backgroundColor) >= 4.5, ink('over'))
  assert.match(ink('inside'), /canvas-ink/); assert.equal(ink('chosen'), '#aa0055', 'a color of its own stays'); assert.match(ink('ringed'), /board-ink/, 'and words with a ring of their own')
  // a board drawn anew comes in its own colors: they are set before the browser draws the next frame, not in it
  const name = at('name'), anew = name.cloneNode(true); anew.style.setProperty('fill', 'var(--slatebox-board-title, #1f3d33)'); anew.removeAttribute('data-sb-on-ground'); anew.getBoundingClientRect = name.getBoundingClientRect
  let frames = 0; window.requestAnimationFrame(() => { frames += 1 })
  name.replaceWith(anew); await Promise.resolve(); await Promise.resolve()
  assert.equal(frames, 0); assert.ok(contrast(plainInk(ink('name')), DARK.backgroundColor) >= 4.5, `at once: ${ink('name')}`)
  await shown(PHOTO)
  assert.match(ink('name'), /board-title/); assert.equal(at('name').getAttribute('paint-order'), 'stroke'); assert.equal(at('name').getAttribute('stroke'), '#ffffff')
  await shown(DARK)
  assert.equal(at('name').getAttribute('stroke'), null, 'no ring where a color is enough')
  assert.equal(asked, 2)
  end()
  assert.equal(ink('name'), 'var(--slatebox-board-title, #1f3d33)'); assert.equal(canvas.querySelector('[data-sb-on-ground]'), null)
  window.close()
})

test('presented in any style, a board\'s words read on the ground of that style, on a white slate and on a dark one, in light mode and in dark', async () => {
  const grounds = STYLE_IDS.map((id) => boardDress(id)?.ground).filter(Boolean)
  assert.ok(grounds.length > 6)
  for (const slate of [null, DARK]) {
    const { window } = new JSDOM(`<div id="stage"><div id="player"><svg><g data-board-chrome=""><text fill="#1f3d33" style="fill: var(--slatebox-board-title, #1f3d33)">Plan</text></g></svg></div></div>`, { pretendToBeVisual: true })
    const stage = window.document.getElementById('stage'), player = window.document.getElementById('player'), text = window.document.querySelector('text')
    const end = boardWordsOn(stage, () => slate), settled = () => new Promise((done) => { window.setTimeout(done, 40) })
    for (const ground of [...grounds, '#ffffff']) {
      player.setAttribute('data-board-ground', ground); await settled()
      assert.ok(contrast(plainInk(text.style.getPropertyValue('fill')), ground) >= 4.5 && !text.hasAttribute('stroke'), `${text.style.getPropertyValue('fill')} on ${ground}`)
    }
    player.removeAttribute('data-board-ground'); await settled()
    if (slate) assert.ok(contrast(plainInk(text.style.getPropertyValue('fill')), DARK.backgroundColor) >= 4.5); else assert.match(text.style.getPropertyValue('fill'), /board-title/)
    end(); window.close()
  }
})

test('a file made in the browser has the words in a color for the background it shows, the name drawn anew too, and leaves the canvas as it was', () => {
  const { window } = new JSDOM(`<svg id="root"><g data-board-chrome=""></g><g data-board-layer=""><text id="day" fill="#34433f" style="fill: var(--slatebox-board-canvas-ink, #34433f)">Jan 4</text></g></svg>`)
  const doc = window.document, root = doc.getElementById('root'), day = doc.getElementById('day')
  // (the engine empties the copy's group and draws the name in it again)
  const entry = { paintPlain(under) { under.innerHTML = '<text fill="#1f3d33" style="fill: var(--slatebox-board-title, #1f3d33)">Plan</text>' } }, paint = entry.paintPlain
  const file = (containerStyle, shown) => inkedForExport(() => {
    const copy = root.cloneNode(true), under = copy.querySelector('[data-board-chrome]')
    entry.paintPlain(under, null)
    return [...copy.querySelectorAll('text')].map((text) => ({ ink: /#[0-9a-f]{6}/.exec(text.style.getPropertyValue('fill'))[0], ring: text.getAttribute('stroke') }))
  }, { canvas: { node: root }, options: { containerStyle }, boardChromes: new Set([entry]) }, shown)
  const reads = (words, ground) => words.every(({ ink, ring }) => !ring && contrast(ink, ground) >= 4.5), before = root.outerHTML
  assert.ok(reads(file(DARK), '#1b2a41')); assert.ok(reads(file(DARK, { png: true }), '#1b2a41')); assert.ok(reads(file(DARK, { clear: true, png: true }), '#1b2a41'), 'a picture is filled with the color')
  assert.ok(reads(file(DARK, { clear: true }), '#ffffff'), 'nothing is behind it')
  assert.ok(reads(file(NIGHT), '#ffffff'), 'the engine draws no gradient over white')
  assert.ok(file(PHOTO).every(({ ring }) => ring === '#ffffff'))
  assert.equal(root.outerHTML, before); assert.equal(entry.paintPlain, paint)
  day.setAttribute('data-sb-on-ground', 'var(--slatebox-board-canvas-ink, #34433f)'); day.style.setProperty('fill', '#eef1e8')
  const shown = root.outerHTML
  assert.ok(reads(file(DARK, { clear: true }), '#ffffff'), 'also where the canvas has set them')
  assert.equal(root.outerHTML, shown)
  assert.throws(() => inkedForExport(() => { throw new Error('no') }, { canvas: { node: root }, options: { containerStyle: DARK }, boardChromes: new Set([entry]) }))
  assert.equal(root.outerHTML, shown); assert.equal(entry.paintPlain, paint)
  window.close()
})
