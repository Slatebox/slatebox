// No words of the slate lie half under something of ours while it is presented: the step's caption, the bar, the logo, the
// badge (presentationCamera.mjs clearOf; stageCovers.mjs measures them). The notes a step is about stay whole; what else
// lands under one of those comes into the frame, up to STAND_BACK further back, or steps aside on that step. The angle a
// person chose is never touched. First the rule in numbers, then the live stage in a real browser, flat and in 3D.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { cameraFor } from 'slateboxjs'
import { browserSkip } from './lib/test-skips.mjs'
import { missing, openHarness, reads } from './lib/lift-harness.mjs'
import { doc, note, plain } from './lift-fixtures.mjs'
import { STAND_BACK, clearFrame, clearOf, rectUnder, stepTarget } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { fitFrame } from '../web/app/imports/ui/components/presentations/presentationFraming.mjs'
import { highIn, rectIn } from '../web/app/imports/ui/components/presentations/liftMoves.mjs'
import { footOver } from '../web/app/imports/ui/components/presentations/stageCovers.mjs'
import { wordsIn } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'

const meet = (a, b) => a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2

// ── the slates people met it on ──
// (each opens on all of it)
const talk = (slate, points) => plain(slate, [{ nodeIds: slate.nodes.map(({ options }) => options.id) }, ...points])
const LANES = [['People', ['Ana', 'Ben', 'Caro']], ['Services', ['Accounts', 'Ledger', 'Orders']], ['Data', ['Users', 'Books', 'Stock']]]
const shop = () => talk(doc(LANES.flatMap(([lane, names], row) => [
  note(`lane${row}`, lane, 0, row * 200, 900, 170, { backgroundColor: '#eef2ff', textXAlign: 'start', textYAlign: 'top', fontSize: 18 }),
  ...names.map((name, k) => note(`n${row}${k}`, name, 150 + k * 250, row * 200 + 50, 200, 90)),
])), [{ nodeIds: ['n10', 'n11', 'n12'] }, { nodeIds: ['n00', 'n01'] }])
const plan = () => talk(doc([
  note('title', 'Q1 plan', 0, -140, 760, 80, { fontSize: 40 }),
  ...['January', 'February', 'March'].map((name, k) => note(`m${k}`, name, k * 260, 0, 240, 60)),
  ...[0, 1, 2, 3].flatMap((row) => [0, 1, 2].map((k) => note(`r${row}${k}`, `Task ${row * 3 + k + 1}`, k * 260, 90 + row * 120, 240, 100))),
]), [{ nodeIds: ['title', 'm0', 'm1', 'm2', 'r00', 'r01', 'r02'] }, { nodeIds: ['r30', 'r31'] }])
const harbor = () => talk(doc([
  note('title', 'Harbor plan', -330, -300, 660, 90, { fontSize: 44 }),
  ...['Dredge', 'Quay', 'Cranes'].map((name, k) => note(`h${k}`, name, -330 + k * 230, -130, 200, 110)),
  ...['Rail', 'Road', 'Gate'].map((name, k) => note(`g${k}`, name, -330 + k * 230, 60, 200, 110)),
]), [{ nodeIds: ['h0', 'h1', 'h2'] }, { nodeIds: ['g0', 'g1', 'g2'] }])
const rain = () => talk(doc([
  note('title', 'How rain is made', -330, -260, 660, 80, { fontSize: 40 }),
  note('sun', 'The sun warms the sea', -330, -120, 240, 130, { fontSize: 20 }),
  note('sea', 'Water rises as vapor', -560, 60, 240, 130, { fontSize: 20 }),
  note('cloud', 'It cools into clouds', 60, -120, 240, 130, { fontSize: 20 }),
  note('river', 'Rivers carry it home', 60, 60, 240, 130, { fontSize: 20 }),
]), [{ nodeIds: ['title', 'sun', 'sea'] }, { nodeIds: ['title', 'cloud'] }])
const TALKS = { shop: shop(), plan: plan(), harbor: harbor(), rain: rain() }
const boxOf = ({ xPos, yPos, width, height }) => ({ x: xPos, y: yPos, width, height })

test('what is around a step comes into the frame, or steps aside; the step itself never does', () => {
  // a line of notes 100 high, 120 apart; the camera holds `held` and fits them by their height between 100 and 700
  const box = (k) => ({ x: 0, y: k * 120, width: 100, height: 100 })
  const fitTo = (held) => (taken) => {
    const all = [...held.map(box), ...taken.map((one) => one.box)], top = Math.min(...all.map((b) => b.y)), tall = Math.max(...all.map((b) => b.y + b.height)) - top, k = 600 / tall
    return { far: tall, at: ({ box: b }) => ({ left: 0, right: 100, top: 100 + (b.y - top) * k, bottom: 100 + (b.y + b.height - top) * k }) }
  }
  const others = (ids, more = {}) => ids.map((k) => ({ id: `n${k}`, box: box(k), ...more })), CAPTION = { left: 0, right: 100, top: 0, bottom: 90 }
  const run = (held, ids, covers = [CAPTION], more = {}, rest = {}) => clearOf({ others: others(ids, more), covers, fit: fitTo(held), ...rest })
  const four = run([1, 2, 3, 4], [0])
  assert.deepEqual([four.taken.map(({ id }) => id), four.aside], [['n0'], []], 'one more row, 1.26 times further back')
  assert.ok(four.fit.far / (4 * 120 - 20) <= STAND_BACK)
  assert.deepEqual([run([1, 2], [0]).taken, run([1, 2], [0]).aside], [[], ['n0']], '1.55 times further back is too far: it steps aside, and the step is as large as it was')
  assert.deepEqual(run([1, 2], [0], [CAPTION], { stays: true }).aside, [], 'a plate the step stands on never goes')
  assert.deepEqual([run([1, 2, 3, 4], [0], [CAPTION], {}, { grows: false }).taken, run([1, 2, 3, 4], [0], [CAPTION], {}, { grows: false }).aside], [[], ['n0']], 'on a phone the reading size decides')
  assert.deepEqual([run([1, 2, 3, 4], [0], []).taken, run([1, 2, 3, 4], [0], []).aside], [[], []], 'nothing over the stage: nothing moves')
  // the foot of the screen cuts what is dimmed, and nothing in full light
  const FOOT = { left: 0, right: 100, top: 750, bottom: Infinity, edge: true }
  assert.deepEqual(run([1, 2, 3], [4], [FOOT]).aside, [])
  assert.deepEqual(run([1, 2, 3], [4], [FOOT], { lit: true }).aside, ['n4'])
})

test('over the slate\'s drawing too: a note under the caption comes into the frame', () => {
  const boxes = new Map([0, 1, 2, 3, 4].map((k) => [`n${k}`, { x: 0, y: k * 120, width: 700, height: 100 }])), room = { width: 1440, height: 900, top: 90, bottom: 68 }
  const frame = { centerX: 350, centerY: 350, width: 700, height: 460, rotation: 0 }, covers = [{ left: 270, right: 1170, top: 8, bottom: 84 }]
  const at = (f, { y }) => { const fit = fitFrame(f, room); return fit.y + (y - f.centerY) * fit.scale }
  const given = { boxes, said: new Set(boxes.keys()), about: ['n1', 'n2', 'n3', 'n4'], covers }
  assert.ok(at(frame, boxes.get('n0')) < 84, 'it lay there')
  const grown = clearFrame(frame, room, given)
  assert.ok(at(grown, boxes.get('n0')) >= 84 && grown.height / frame.height <= STAND_BACK)
  assert.equal(clearFrame(frame, room, { ...given, said: new Set() }), frame, 'a note without words is no matter')
  assert.equal(clearFrame(frame, { ...room, width: 390, height: 844 }, given), frame, 'a phone keeps its reading size')
})

test('a lane\'s name is looked for where it stands, not in all of its lane', () => {
  const at = wordsIn({ text: 'Services', fontSize: 18, textXAlign: 'start', textYAlign: 'top' }, { x: 0, y: 200, width: 900, height: 170 })
  assert.ok(at.x === 0 && at.y === 200 && at.width < 160 && at.height < 80, JSON.stringify(at))
  const middle = wordsIn({ text: 'Go', fontSize: 20 }, { x: 0, y: 0, width: 200, height: 100 })
  assert.ok(Math.abs(middle.x + middle.width / 2 - 100) < 1 && Math.abs(middle.y + middle.height / 2 - 50) < 1)
})

test('the words begin over the controls, and over what else stands in the lower half where they would: the badge on a phone, not a logo at the top or beside them', () => {
  const phone = { w: 390, h: 844 }, desk = { w: 1440, h: 826 }, bar = { left: 0, right: 390, top: 784, bottom: 844 }, badge = { left: 190, right: 382, top: 716, bottom: 760 }
  assert.equal(footOver([], phone, 60), 60)
  assert.equal(footOver([bar, badge], phone, 60), 844 - 716)
  assert.equal(footOver([{ left: 12, right: 60, top: 12, bottom: 40 }, bar], phone, 60), 60, 'a logo at the top')
  assert.equal(footOver([{ left: 1290, right: 1430, top: 770, bottom: 814 }], desk, 64), 64, 'a badge beside them')
  const step = { box: { x: 0, y: 0, width: 400, height: 200 }, camera: {} }
  assert.deepEqual([stepTarget(step, { inset: 60 }).bottom, stepTarget(step, { inset: 60, foot: 40 }).bottom, stepTarget(step, { inset: 60, foot: 150 }).bottom, stepTarget(step, { inset: 60, foot: 150 }).top], [130, 130, 210, 64], 'the step ends above them')
})

// ── the live stage ──
const skip = browserSkip(missing)
let harness = null
before(async () => { if (!skip) harness = await openHarness({ talks: TALKS }) }, { timeout: 180000 })
after(async () => { await harness?.close() })
const optionsIn = (name) => new Map(TALKS[name].slate.nodes.map(({ options }) => [options.id, options]))
/** The rectangles the page measures on a screen: the caption, the bar at the foot, the badge over it. foot: the caption stands over the bar (and over the badge), as the page has it; else at the top. */
const coversOn = ({ width, height }, { caption = 80, bar = 68, captionWide = 900, foot = false } = {}) => {
  const phone = width < 600, wide = Math.min(captionWide, width - (phone ? 24 : 184)), wideBar = Math.min(phone ? width : 460, width)
  return { all: [{ left: (width - wideBar) / 2, right: (width + wideBar) / 2, top: height - bar, bottom: height }, ...(phone ? [{ left: width - 200, right: width - 8, top: height - 128, bottom: height - 84 }] : [])], words: { left: (width - wide) / 2, right: (width + wide) / 2, ...(foot ? { top: height - footOf(width, { bar, caption }) + 8, bottom: height - (phone ? 128 : bar) - 12 } : { top: 8, bottom: caption }) } }
}
/** How far up from the screen's foot the caption comes, with the air over it. */
const footOf = (width, { bar = 68, caption = 80 } = {}) => (width < 600 ? 128 : bar) + 12 + (caption - 8) + 8
const play = (tab, name, lifts, covers, { caption = 80, bar = 68, step = 1, foot = false } = {}) => tab.evaluate(async ([name, lifts, covers, caption, bar, step, foot]) => {
  await window.play(name)
  const words = lifts.map(() => covers.words)
  window.player.setInset(bar); window.player.setWords(words.map(() => foot || caption + 8), { foot: Boolean(foot) }); window.player.setCovers({ all: covers.all, steps: words })
  window.player.setLifts(lifts)
  await window.player.goTo(step, { instant: !lifts[step] })
  return true
}, [name, lifts, covers, caption, bar, step, foot && footOf(tab.viewportSize().width, { bar, caption }) - bar])
/** The notes on screen as they are drawn flat: id → { at, level }. */
const flatNotes = (tab) => tab.evaluate(() => Object.fromEntries([...document.querySelectorAll('.sbp-host g[data-node-id]')].map((el) => {
  const { left, top, right, bottom } = (el.querySelector('path, rect') || el).getBoundingClientRect()
  return [el.getAttribute('data-node-id'), { at: { left, top, right, bottom }, level: Number(getComputedStyle(el).opacity) }]
})))

const PLACES = [[true, 'the caption at the foot, as the page has it'], [false, 'the caption at the top']]
for (const [foot, place] of PLACES) test(`flat, ${place}: at 1440 and on a phone the caption, the bar and the badge cover no words, and the step's own notes are whole`, { skip, timeout: 120000 }, async () => {
  for (const [width, height] of [[1440, 900], [1024, 700], [844, 390], [390, 844]]) for (const name of ['shop', 'harbor', 'plan']) for (const step of [1, 2]) {
    const tab = await harness.page({ width, height }), covers = coversOn({ width, height }, { foot }), said = `${name}, step ${step}, ${width}x${height}, words at the ${foot ? 'foot' : 'top'}`
    await play(tab, name, TALKS[name].deck.steps.map(() => null), covers, { step, foot })
    await tab.waitForTimeout(900)
    const notes = await flatNotes(tab), options = optionsIn(name), about = TALKS[name].deck.steps[step].nodeIds
    for (const [id, { at, level }] of Object.entries(notes)) {
      const lane = id.startsWith('lane'), k = (at.right - at.left) / options.get(id).width, words = lane && wordsIn(options.get(id), { x: 0, y: 0, width: options.get(id).width, height: options.get(id).height })
      const seen = lane ? { left: at.left + words.x * k, top: at.top + words.y * k, right: at.left + (words.x + words.width) * k, bottom: at.top + (words.y + words.height) * k } : at
      // (a lane whose name can't be cleared stays: the step's notes stand on it)
      if (level > 0 && !(lane && width < 900)) for (const cover of [...covers.all, covers.words]) assert.ok(!meet(seen, cover), `${said}: ${id} at ${JSON.stringify(seen)} is under ${JSON.stringify(cover)}`)
      if (about.includes(id) && width > 600) assert.ok(level === 1 && at.left >= -1 && at.right <= width + 1 && (foot ? at.top >= 0 && at.bottom <= covers.words.top : at.top >= covers.words.bottom && at.bottom <= height - 68), `${said}: ${id} is whole, ${JSON.stringify(at)}`)
    }
    // no further back than the rule allows
    const { deck } = TALKS[name], usual = cameraFor(deck.steps[step].box, { w: width, h: height }, stepTarget(deck.steps[step], { inset: 68, ...(foot ? { foot: footOf(width) - 68 } : { over: 88 }) })), held = deck.steps[step].nodeIds[0]
    if (width > 600) assert.ok((notes[held].at.right - notes[held].at.left) * STAND_BACK >= (() => { const r = rectUnder(usual, { w: width, h: height }, boxOf(options.get(held))); return r.right - r.left })() - 2, `${said}: at most ${STAND_BACK} times further back`)
    await tab.context().close()
  }
})

const software = () => (/swiftshader|llvmpipe|software/i.test(harness.renderer) || !harness.renderer ? browserSkip(`this browser has no graphics chip (${harness.renderer || 'no WebGL2'})`) : false)
/** A step in 3D, once it stands: how it is seen, who is hidden and lit, and where the engine has each note on the screen. */
async function standing(tab, name, step, lift, covers, options) {
  await reads(tab)
  await play(tab, name, TALKS[name].deck.steps.map((_step, k) => (k === step ? lift : null)), covers, { ...options, step })
  assert.ok(await tab.evaluate(() => window.risen()), `${name} stands in 3D`)
  await tab.waitForTimeout(600)
  return tab.evaluate((ids) => {
    const { stage, camera, screen } = window.view, { hidden = [], lit = null, up = {} } = stage.cast.to, { project } = stage.kit
    const at = Object.fromEntries(ids.filter((id) => !hidden.includes(id)).map((id) => {
      const points = stage.corners(stage.cast, { rise: 1, spread: 0 }, new Set([id])).map((p) => project(camera, screen, p)), [x, y] = [points.map((p) => p.x), points.map((p) => p.y)]
      return [id, { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) }]
    }))
    return { at, hidden, lit, up, camera: { ...camera }, seen: window.player.scene.seen() }
  }, [...optionsIn(name).keys()])
}
const SCENES = [
  ['harbor', 1, { move: 'rise', turn: -32, tilt: 42, set: true }, [[1440, 826], [1024, 700], [844, 390]]],
  ['harbor', 2, { move: 'rise', turn: -32, tilt: 42, set: true }, [[1440, 826]]],
  ['plan', 1, { chosen: '3d' }, [[1440, 826]]],
  ['rain', 2, { chosen: '3d' }, [[1440, 826]]],
  ['rain', 1, { move: 'rise', turn: -123, tilt: 73.5, set: true }, [[390, 844]]],
  ['rain', 1, { move: 'rise', turn: -16, tilt: 68, set: true }, [[390, 844]]],
]
for (const [foot, place] of PLACES) test(`in 3D, ${place}: from any angle, on every screen, no words are half under the caption, the bar or the badge, and the angle is the one chosen`, { skip, timeout: 240000 }, async (t) => {
  if (software()) return t.skip(software())
  for (const [name, step, lift, screens] of SCENES) for (const [width, height] of screens) {
    const tab = await harness.page({ width, height }), phone = width < 600, bar = phone ? 60 : 64, caption = phone ? 60 : 76, covers = coversOn({ width, height }, { bar, caption, foot }), said = `${name}, step ${step}, ${JSON.stringify(lift)}, ${width}x${height}, words at the ${foot ? 'foot' : 'top'}`
    const { at: notes, hidden, lit, seen } = await standing(tab, name, step, lift, covers, { bar, caption, foot })
    if (lift.turn !== undefined) assert.ok(Math.abs(seen.turn - lift.turn) < 0.01 && Math.abs(seen.tilt - lift.tilt) < 0.01, `${said}: ${JSON.stringify(seen)}`)
    const about = TALKS[name].deck.steps[step].nodeIds
    // (an angle nobody chose is judged by what can be read, on a phone)
    for (const id of about) assert.ok(!hidden.includes(id), `${said}: ${id}, which the step is about, is there`)
    for (const [id, at] of Object.entries(notes)) {
      for (const cover of [...covers.all, covers.words]) assert.ok(!meet(at, cover), `${said}: ${id} at ${JSON.stringify(at)} is under ${JSON.stringify(cover)}`)
      if (!lit || lit.includes(id)) assert.ok(at.bottom <= height + 2 || at.top >= height, `${said}: ${id} is in full light and cut by the foot of the screen`)
      if (about.includes(id)) assert.ok(at.left >= -2 && at.right <= width + 2 && at.top >= 0 && at.bottom <= (foot ? covers.words.top : height - bar) + 2, `${said}: ${id} is whole, ${JSON.stringify(at)}`)
    }
    await tab.context().close()
  }
})

test('where the rule says a note is on the screen, the engine draws it', { skip, timeout: 90000 }, async (t) => {
  if (software()) return t.skip(software())
  for (const lift of [{ move: 'rise', turn: -32, tilt: 42, lens: 0.5, set: true }, { move: 'rise', turn: 130, tilt: 70, lens: 0, set: true }]) {
    const tab = await harness.page({ width: 1440, height: 826 }), { at, up, camera, seen } = await standing(tab, 'harbor', 1, lift, coversOn({ width: 1440, height: 826 }))
    const height = camera.half * 2, width = (height * 1440) / 826, shot = { frame: { x: camera.x - width / 2, y: -camera.y - height / 2, width, height, z: camera.z }, turn: seen.turn, tilt: seen.tilt, lens: camera.lens }
    for (const [id, drawn] of Object.entries(at)) {
      const box = boxOf(optionsIn('harbor').get(id)), ours = rectIn(shot, { w: 1440, h: 826 }, box, highIn({ up }, id, box)), said = `${id}: ${JSON.stringify(ours)}, drawn at ${JSON.stringify(drawn)}`
      // all of it, and never much more than there is
      assert.ok(ours.left <= drawn.left + 2 && ours.top <= drawn.top + 2 && ours.right >= drawn.right - 2 && ours.bottom >= drawn.bottom - 2, said)
      assert.ok(drawn.left - ours.left < 40 && ours.right - drawn.right < 40 && drawn.top - ours.top < 40 && ours.bottom - drawn.bottom < 40, said)
    }
    await tab.context().close()
  }
})
