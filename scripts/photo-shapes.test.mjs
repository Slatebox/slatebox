// The photo's bar: a photo in a shape, mirrored, straightened. Each sentence is read against a real page as it is stored, and what
// it does is applied by the engine's own code.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { validateShapePath } from 'slateboxjs/shapes'
import { cropIn, flip, turnTo, viewOf, cropOf } from 'slateboxjs/design/content'
import { matchDesignAction, runDesignAction, sentencesFor } from '../web/app/imports/api/common/design/actions.mjs'
import { boxOf, optionsOf, readPages, readSelected } from '../web/app/imports/api/common/design/pages.mjs'
import { smallPage } from '../web/app/imports/api/common/design/shown.mjs'
import * as shapes from '../web/app/imports/api/common/design/photo-shapes.mjs'
import { replacePackages } from '../web/app/imports/api/common/photos/photos.mjs'
import { picturePackages } from '../web/app/imports/api/common/note-style.mjs'
import { pictureChange } from '../web/app/server/actions/photos.mjs'
import { DESIGN_FONTS_HERE, invitation, story } from './fixtures/design-page.mjs'

const { shapeValue } = shapes

const applied = (nodes, operations) => applyPlanToJSON({ options: { id: 'slate' }, nodes: structuredClone(nodes) }, { message: 'Done.', operations }, { fonts: DESIGN_FONTS_HERE }).slate.nodes
const photoIn = (nodes) => optionsOf(nodes).find((o) => o.id === 'sto-photo')
const read = (text, nodes = story(), on = ['sto-photo']) => { const pages = readPages(nodes); return matchDesignAction(text, { pages, page: 'sto', selected: on && readSelected(nodes, on, pages) }) }
const ask = (text, nodes = story(), on = ['sto-photo']) => {
  const asked = read(text, nodes, on)
  assert.ok(asked, `nothing was read in "${text}"`)
  const out = runDesignAction(asked.id, asked.input, { slate: { nodes }, ...asked }), after = out?.ops ? applied(nodes, out.ops) : nodes
  return { asked, out, nodes: after, o: photoIn(after) }
}
const press = (id, input, nodes) => { const out = runDesignAction(id, input, { slate: { nodes }, target: { ids: ['sto-photo'], page: 'sto' } }); return { out, nodes: out.ops ? applied(nodes, out.ops) : nodes } }
const with_ = (more) => story().map((node) => (node.options.id === 'sto-photo' ? { options: { ...node.options, ...more } } : node))
const SIZE = { width: 1600, height: 1200 }
/** Nothing is squashed: the part that shows has the frame's proportions, and lies in the photo. */
function sound(o) {
  const box = boxOf(o), c = o.imageCrop
  assert.ok(Math.abs((c.w * SIZE.width) / (c.h * SIZE.height) / (box.width / box.height) - 1) < 0.005, `not squashed: ${JSON.stringify([c, box])}`)
  assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 1.000001 && c.y + c.h <= 1.000001)
}

test('"Crop this photo to a circle" ends in a circle', () => {
  const { o, out } = ask('Crop this photo to a circle')
  assert.equal(o.shape, 'circle')
  assert.equal(o.width, o.height)
  assert.equal(out.say, 'The photo is in a circle now.')
  sound(o)
})
test('"Mirror it" mirrors the photo in its frame', () => {
  const { o, nodes } = ask('Mirror it')
  assert.equal(o.imageCrop.flipX, true)
  sound(o)
  assert.ok(!photoIn(ask('mirror it', nodes).nodes).imageCrop.flipX, 'and back')
  assert.equal(ask('flip the photo top to bottom').o.imageCrop.flipY, true)
})
test('"Straighten it a little" turns the photo in its frame, and the frame stays', () => {
  const { o, out } = ask('Straighten it a little')
  assert.equal(o.imageCrop.rotate, 2)
  assert.equal(o.rotate?.rotationAngle ?? 0, 0)
  assert.deepEqual(boxOf(o), boxOf(photoIn(story())))
  assert.match(out.say, /^Turned the photo 2 degrees to the right inside its frame\. Move the slider/)
  sound(o)
  // what the slider writes is the same change with another amount
  const again = press('straighten', { [out.slider.key]: -7.5 }, story())
  assert.equal(photoIn(again.nodes).imageCrop.rotate, -7.5)
})

test('every way to say it leads to its shape', () => {
  for (const [text, shape] of Object.entries({
    'put the photo in a circle': 'circle', 'make it round': 'circle', 'put it in an arch': 'arch', 'cut the picture into a heart': 'heart', 'make this photo a heart': 'heart', 'give it rounded corners': 'rounded', 'round the corners': 'rounded',
    'give it torn edges': 'torn', 'tear the edges': 'torn', 'give the photo straight edges': 'plain',
  })) assert.deepEqual([read(text)?.id, read(text)?.input.shape], ['photoShape', shape], text)
  for (const [text, input] of Object.entries({ 'straighten the photo 3 degrees to the left': { by: -3 }, 'straighten it by 1.5 degrees': { by: 1.5 }, 'turn it 5 degrees in its frame': { by: 5 } })) assert.deepEqual([read(text)?.id, read(text)?.input], ['straighten', input], text)
})

test('what is not said of a photo is read as before', () => {
  assert.equal(read('tilt it a little').id, 'turn')
  assert.equal(read('crop it to a square').id, 'crop')
  assert.equal(read('turn it upside down').id, 'turn')
  // a drawing has no crop: the agent reads it
  const nodes = [...invitation(), ...story()], pages = readPages(nodes), bird = readSelected(nodes, ['inv-bird'], pages)
  for (const text of ['mirror it', 'put it in a circle', 'give it torn edges']) assert.equal(matchDesignAction(text, { pages, page: 'inv', selected: bird }), null, text)
  assert.equal(matchDesignAction('straighten it', { pages, page: 'inv', selected: bird })?.id, 'turn')
  for (const text of ['put the names in a circle', 'draw a heart', 'add a circle']) assert.notEqual(read(text)?.id, 'photoShape', text)
})

test('each shape is an outline the canvas takes, drawn for the box it is in', () => {
  for (const box of [{ width: 900, height: 900 }, { width: 1500, height: 300 }, { width: 200, height: 1400 }, { width: 24, height: 24 }]) for (const shape of ['arch', 'rounded', 'heart', 'torn']) {
    const nodes = with_(box), { nodes: after, out } = press('photoShape', { shape }, nodes), o = photoIn(after)
    const [{ changes }] = out.ops.slice(-1)
    assert.deepEqual(validateShapePath(changes.shape.d), { ok: true }, `${shape} at ${box.width} x ${box.height}`)
    assert.equal(o.shape, 'custom')
    assert.match(press('photoShape', { shape }, after).out.say, /already\.$/, 'the shape it wears is known')
    const was = boxOf(photoIn(nodes)), now = boxOf(o)
    assert.ok(now.x >= was.x - 0.1 && now.y >= was.y - 0.1 && now.x + now.width <= was.x + was.width + 0.1 && now.y + now.height <= was.y + was.height + 0.1, 'never larger than it was')
    sound(o)
  }
})

test('one shape after another, from the box the crop was opened with, never gets smaller and smaller', () => {
  const from = boxOf(photoIn(story()))
  let nodes = story()
  for (const shape of ['circle', 'arch', 'heart', 'arch', 'circle', 'plain']) ({ nodes } = press('photoShape', { shape, from }, nodes))
  const { x, y, width, height } = boxOf(photoIn(nodes))
  assert.deepEqual({ x, y, width, height }, { x: from.x, y: from.y, width: from.width, height: from.height })
  assert.equal(photoIn(nodes).shape, 'rectangle')
})

test('a square has corners: a circle gives way to it, rounded corners stay', () => {
  assert.equal(ask('crop it to a square', ask('put it in a circle').nodes).o.shape, 'rectangle')
  const round = ask('crop it to a portrait', ask('give it rounded corners').nodes).o
  assert.equal(round.shapeRef.name, 'Rounded corners')
  sound(round)
})

test('mirrored and turned stay so when it is cropped, put in a shape, or fills the page', () => {
  const nodes = ask('straighten it 4 degrees to the left', ask('mirror it').nodes).nodes
  assert.deepEqual([photoIn(nodes).imageCrop.flipX, photoIn(nodes).imageCrop.rotate], [true, -4])
  for (const text of ['crop it closer', 'put it in a heart', 'crop it to a square', 'fill the page with it']) {
    const { o } = ask(text, nodes)
    assert.deepEqual([o.imageCrop.flipX, o.imageCrop.rotate], [true, -4], text)
    sound(o)
  }
  assert.equal(ask('fill the page with it', ask('put it in a circle').nodes).o.shape, 'rectangle', 'a photo over the whole page has straight edges')
})

test('the part that shows is the one the engine would show: no empty corner', () => {
  for (const box of [{ width: 900, height: 900 }, { width: 900, height: 300 }, { width: 300, height: 900 }]) for (const to of [-45, -7.5, 0.5, 12, 45]) {
    const o = photoIn(press('straighten', { to }, with_(box)).nodes), c = o.imageCrop, frame = boxOf(o)
    const engine = cropOf(turnTo(viewOf({ ...c, rotate: 0 }, SIZE, frame), SIZE, frame, to), SIZE, frame)
    // (written by us, then held by the engine: nothing has to move)
    const held = cropOf(viewOf(c, SIZE, frame), SIZE, frame)
    for (const key of ['x', 'y', 'w', 'h']) { assert.ok(Math.abs(held[key] - c[key]) < 2e-4, `${key} ${held[key]} ${c[key]}`); assert.ok(engine.w + 2e-4 >= c.w) }
    assert.deepEqual(cropIn(c, SIZE, frame), c)
  }
  const crop = { x: 0.2, y: 0.1, w: 0.5, h: 0.6667, rotate: 5 }, frame = { width: 900, height: 900 }, engine = cropOf(flip(viewOf(crop, SIZE, frame), true), SIZE, frame)
  const ours = photoIn(press('mirror', {}, with_({ imageCrop: crop })).nodes).imageCrop
  assert.deepEqual([ours.rotate, ours.flipX], [engine.rotate, engine.flipX])
})

test('a frame that is tilted is put straight first; a locked photo and an empty place say why not', () => {
  const { o } = ask('straighten it', with_({ rotate: { rotationAngle: 8 } }))
  assert.equal(Number(o.rotate?.rotationAngle ?? o.rotationAngle ?? 0), 0)
  assert.ok(!o.imageCrop?.rotate)
  for (const text of ['put it in a circle', 'mirror it', 'straighten it a little']) assert.match(ask(text, with_({ isLocked: true })).out.say, /locked/, text)
  for (const text of ['mirror it', 'straighten it a little']) assert.match(ask(text, with_({ image: undefined })).out.say, /no photo in that place yet/, text)
  assert.equal(ask('put it in a circle', with_({ image: undefined })).o.shape, 'circle', 'an empty place may have its shape before its photo')
})

test('another size of the page keeps a circle round and draws an arch for its new box', () => {
  for (const text of ['make it square', 'make it A5']) {
    for (const said of ['put it in a circle', 'put it in a heart']) { const o = photoIn(ask(text, ask(said).nodes, ['sto']).nodes); assert.ok(Math.abs(o.width / o.height - 1) < 0.01, `${said}, ${text}: ${o.width} x ${o.height}`) }
    const o = photoIn(ask(text, ask('give it rounded corners').nodes, ['sto']).nodes)
    assert.equal(o.shapeRef.name, 'Rounded corners')
    assert.ok(o.image && o.imageCrop)
  }
})

test('the page drawn small shows the same shape, turn and mirror', () => {
  const small = (nodes) => smallPage(nodes, readPages(nodes)[0]).notes.find((note) => note.photo).photo
  assert.equal(small(story()).clip, undefined)
  assert.equal(small(ask('put it in a circle').nodes).clip, 'circle(450px)')
  assert.match(small(ask('give it torn edges').nodes).clip, /^path\("M[\d .L-]+Z"\)$/)
  assert.equal(small(ask('mirror it').nodes).crop.flipX, true)
  const page = readFileSync(new URL('../web/app/imports/ui/components/make/StarterPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /loadsNothing\(clip\) \? clip/)
  assert.match(page, /rotate\(\$\{Number\(part\.rotate\) \|\| 0\}deg\) scale/)
})

test('a circle is one of the sentences to press, and there are never more than four', () => {
  const nodes = story(), pages = readPages(nodes), says = sentencesFor(readSelected(nodes, ['sto-photo'], pages), { pages })
  assert.ok(says.length <= 4)
  assert.ok(says.some(({ ask: text }) => read(text)?.id === 'photoShape'))
  const round = ask('put it in a circle').nodes, then = sentencesFor(readSelected(round, ['sto-photo'], readPages(round)), { pages: readPages(round) })
  assert.ok(!then.some(({ ask: text }) => /circle/.test(text)) && then.some(({ ask: text }) => read(text)?.id === 'mirror'), 'not once it is in one')
})

test('the example in the docs is what the canvas takes', () => {
  const docs = readFileSync(new URL('../docs/designs-for-agents.md', import.meta.url), 'utf8'), part = docs.slice(docs.indexOf('## A photo in a shape'))
  const [, shape, crop] = /changes: \{ (shape: 'circle', width: 400, height: 400), design: \{ (crop: \{[^}]*\}) \} \}/.exec(part)
  assert.equal(shape, "shape: 'circle', width: 400, height: 400")
  const values = JSON.parse(crop.replace(/^crop: /, '').replace(/(\w+):/g, '"$1":'))
  const o = photoIn(applied(story(), [{ kind: 'update_nodes', target: { ids: ['sto-photo'] }, changes: { shape: 'circle', width: 400, height: 400, design: { crop: values } } }]))
  assert.deepEqual(o.imageCrop, values)
  sound(o)
  assert.ok(part.includes(shapeValue('arch', { width: 400, height: 500 }).d))
})

test('a bar that comes back while a photo is being cropped goes on with that crop', () => {
  // (a phone's view moves as its sheet closes, and the bar is taken down for as long: the walk on a phone found no Mirror there)
  const bar = readFileSync(new URL('../web/app/imports/ui/components/design/ThingBar.jsx', import.meta.url), 'utf8')
  assert.match(bar, /if \(!gone && !told\) follow\(cropSession\(v2\)\)/)
  assert.match(bar, /const crops = new WeakMap\(\)/)
})

// ---- another photo in the same note: the mirror is the design's and stays; the angle and the part shown were the old photo's

const OTHER = { url: 'https://slatebox.com/files/other.jpg', width: 900, height: 1500 }
const worn = () => press('straighten', { to: 3 }, press('mirror', {}, ask('put it in a circle').nodes).nodes).nodes
/** The part of another photo that shows: centered, as much as fills the frame, mirrored, level. */
function mirroredOnly(crop, o) {
  assert.deepEqual([crop.flipX, crop.flipY, crop.rotate], [true, undefined, undefined])
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`)
  near(crop.x * 2 + crop.w, 1); near(crop.y * 2 + crop.h, 1); near(Math.max(crop.w, crop.h), 1)
  near((crop.w * OTHER.width) / (crop.h * OTHER.height), o.width / o.height)
}

test('a photo swapped by hand stays mirrored, is level, and fills the same frame', () => {
  const o = photoIn(worn())
  assert.ok(o.imageCrop.flipX && o.imageCrop.rotate)
  const [picture, more, ...rest] = replacePackages(OTHER, o)
  assert.deepEqual([picture.type, picture.data.img, more?.type, rest.length], ['onNodeImageChanged', OTHER.url, 'onNodeOptionsChanged', 0])
  assert.deepEqual(Object.keys(more.data.options), ['imageCrop'], 'the frame, the shape and the place are never named')
  mirroredOnly(more.data.options.imageCrop, o)
  const found = picturePackages({ link: OTHER.url, image: { width: 90, height: 150 } }, o)
  mirroredOnly(found.at(-1).data.options.imageCrop, o)
  // one that is not mirrored takes the new photo as it always did, and no picture at all is mirrored
  assert.equal(replacePackages(OTHER, photoIn(ask('straighten it a little').nodes)).length, 1)
  assert.equal(picturePackages(null, o).length, 1)
  // of a size nobody knows: the whole of it, mirrored; the canvas fits it to the frame
  assert.deepEqual(replacePackages({ url: OTHER.url }, o)[1].data.options.imageCrop, { x: 0, y: 0, w: 1, h: 1, flipX: true })
})

test('a mirrored photo with a credit: the credit goes with its picture, in the same change', () => {
  const o = { ...photoIn(worn()), cite: { picture: { url: 'x' } } }, all = replacePackages(OTHER, o)
  assert.ok(all.filter(({ type }) => type === 'onNodeOptionsChanged').length <= 2)
  mirroredOnly(Object.assign({}, ...all.filter(({ type }) => type === 'onNodeOptionsChanged').map(({ data }) => data.options)).imageCrop, o)
})

test('a photo swapped by an agent: the same note, its shape, its place and its mirror', () => {
  const nodes = worn(), was = photoIn(nodes), o = photoIn(applied(nodes, [pictureChange(was, OTHER)]))
  assert.equal(o.image, OTHER.url)
  for (const key of ['id', 'width', 'height', 'x', 'y', 'xPos', 'yPos', 'shape', 'vectorPath', 'pageId', 'rotate']) assert.deepEqual(o[key], was[key], key)
  mirroredOnly(o.imageCrop, o)
  assert.equal(photoIn(applied(story(), [pictureChange(photoIn(story()), OTHER)])).imageCrop, undefined)
})

// ---- found by a second reader

test('a shape, a mirror or a turn an agent aims at the page, a drawing or words changes none of them', () => {
  const nodes = [...invitation(), ...story()], words = optionsOf(nodes).find((o) => o.pageId === 'inv' && o.text)
  const aimed = (id, ids) => runDesignAction(id, { shape: 'circle' }, { slate: { nodes }, target: { ids, page: ids[0].slice(0, 3) } })
  for (const id of ['photoShape', 'mirror', 'straighten']) {
    for (const one of ['sto', 'inv', 'inv-bird', words.id]) { const out = aimed(id, [one]); assert.equal(out.ops, undefined, `${id} on ${one}`); assert.match(out.say, /Choose a photo first/) }
    // the page named beside its photo: the photo is what is meant
    assert.deepEqual(aimed(id, ['sto', 'sto-photo']).ops.map(({ target }) => target.ids), [['sto-photo']], id)
  }
})

test('one shape after another from a phone\'s sheet, where no crop is open, is as large as the photo was', () => {
  const first = boxOf(photoIn(story()))
  let nodes = story(), last = null
  const pick = (shape) => {
    const box = boxOf(photoIn(nodes)), from = shapes.shapedFrom(last, 'sto-photo', box), { out, nodes: after } = press('photoShape', { shape, from }, nodes)
    nodes = after
    if (out.ops) last = { id: 'sto-photo', from, now: boxOf(out.ops[0].changes) }
    return boxOf(photoIn(nodes))
  }
  for (const shape of ['circle', 'arch', 'heart', 'arch', 'circle', 'torn']) pick(shape)
  assert.deepEqual(pick('plain'), first)
  // moved, or made another size, by hand meanwhile: the box it has now counts; and so for another photo
  pick('arch')
  const box = boxOf(photoIn(nodes))
  for (const by of [{ x: box.x + 40 }, { width: box.width / 2 }]) assert.deepEqual(shapes.shapedFrom(last, 'sto-photo', { ...box, ...by }), { ...box, ...by })
  assert.equal(shapes.shapedFrom(last, 'another', box), box)
  const bar = readFileSync(new URL('../web/app/imports/ui/components/design/ThingBar.jsx', import.meta.url), 'utf8')
  assert.match(bar, /<ShapeRow named [^\n]*carry\(shaped\(what, input, stored\)\)/, 'the sheet goes this way')
})

test('Cancel and Escape take back only what the shapes chosen in the crop changed, never what anybody changed meanwhile', () => {
  const was = photoIn(ask('give it straight edges', ask('put it in an arch').nodes).nodes)
  const gave = photoIn(ask('crop this photo to a circle', [...ask('give it straight edges', ask('put it in an arch').nodes).nodes]).nodes)
  const box = (o) => ({ x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height })
  assert.notEqual(gave.shape, was.shape, 'the circle is on')
  // no shape chosen in this crop: nothing, however the photo was moved meanwhile
  assert.equal(shapes.shapeTakenBack(was, null, { ...was, xPos: (was.xPos ?? was.x) + 90 }), null)
  // a shape chosen and nothing else: all of it back
  const all = shapes.shapeTakenBack(was, gave, structuredClone(gave))
  assert.deepEqual(all.shape, shapes.shapeAgain(was))
  if (JSON.stringify(box(gave)) !== JSON.stringify(box(was))) assert.deepEqual({ x: all.x, y: all.y, width: all.width, height: all.height }, box(was))
  // the turn kept with the shape goes back with it
  const turned = { ...gave, imageCrop: { ...(gave.imageCrop ?? {}), rotate: 5 } }
  assert.deepEqual(shapes.shapeTakenBack(was, turned, structuredClone(turned)).design, { crop: was.imageCrop ?? null })
  // a teammate or an agent moved it, or made it larger, meanwhile: the shape goes back, their box stays
  for (const by of [{ xPos: (gave.xPos ?? gave.x) + 90, x: (gave.x ?? gave.xPos) + 90 }, { width: gave.width * 2 }]) {
    const back = shapes.shapeTakenBack(was, gave, { ...gave, ...by })
    assert.deepEqual(back.shape, shapes.shapeAgain(was))
    for (const key of ['x', 'y', 'width', 'height']) assert.equal(key in back, false, `${key} is theirs`)
  }
  // they put another shape on meanwhile: theirs stays
  assert.equal('shape' in (shapes.shapeTakenBack(was, gave, { ...gave, shape: 'roundedrectangle', vectorPath: null }) ?? {}), false)
})

test('a teammate\'s move before the shape, or between two shapes, is theirs: Cancel and Escape keep it', () => {
  const was = photoIn(ask('give it straight edges', ask('put it in an arch').nodes).nodes)
  const at = (o, dx) => ({ ...o, x: (o.x ?? o.xPos) + dx, xPos: (o.xPos ?? o.x) + dx })
  const circle = (o) => ({ ...o, shape: 'circle', vectorPath: null, shapeRef: undefined, width: o.width * 0.8, height: o.width * 0.8 })
  const place = (o) => [o.x ?? o.xPos, o.y ?? o.yPos, o.width, o.height]
  // opened, a teammate moves it, then a circle, then Cancel
  const moved = at(was, 90), kept = shapes.theirsKept(was, was, moved), gave = circle(moved)
  const back = shapes.shapeTakenBack(kept, gave, structuredClone(gave))
  assert.deepEqual(back.shape, shapes.shapeAgain(was), 'the old shape is back')
  assert.deepEqual([back.x, back.y, back.width, back.height], place(moved), 'in the place the teammate gave it')
  // a circle, a teammate moves it, another shape, then Cancel
  const first = circle(was), movedAgain = at(first, -60), keptAgain = shapes.theirsKept(was, first, movedAgain)
  const second = { ...movedAgain, shape: 'roundedrectangle' }
  const backAgain = shapes.shapeTakenBack(keptAgain, second, structuredClone(second))
  assert.deepEqual(backAgain.shape, shapes.shapeAgain(was))
  for (const key of ['x', 'y', 'width', 'height']) assert.equal(key in backAgain, false, `${key}: their place is already there, nothing to put back`)
  // nobody else changed anything: was stays as it was
  assert.deepEqual(shapes.theirsKept(was, first, structuredClone(first)), was)
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/design/ThingBar.jsx', import.meta.url), 'utf8'), /if \(held\.was\) held\.was = theirsKept\(held\.was, held\.gave \?\? held\.was, standing\(v2\.getNode\(id\)\)\)\n\s+const nodes = /, 'before the shape is put on')
})

test('Escape in a crop reaches the bar: it listens from before the engine, which lets no later listener have the key', async () => {
  const window = new EventTarget(), heard = []
  const engine = (event) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); held.was = null } }
  const press = (key) => { const event = new Event('keydown', { cancelable: true }); Object.defineProperty(event, 'key', { value: key }); window.dispatchEvent(event) }
  const was = { id: 'p', shape: 'rectangle' }, gave = { id: 'p', shape: 'circle' }
  const held = { was, gave }
  const stop = shapes.escapeTakesBack(window, { held: () => held, closed: () => !held.was, putBack: (...args) => heard.push(args), later: (fn) => queueMicrotask(fn) })
  window.addEventListener('keydown', engine, { capture: true }) // the crop opens after the bar came
  press('Enter'); press('Escape')
  await new Promise((done) => setTimeout(done))
  assert.deepEqual(heard, [[was, gave]])
  // the key went to one of the bar's own buttons: the engine kept the crop, so nothing is put back
  Object.assign(held, { was, gave }); heard.length = 0
  window.removeEventListener('keydown', engine, { capture: true })
  press('Escape')
  await new Promise((done) => setTimeout(done))
  assert.deepEqual(heard, [])
  // no shape chosen: nothing to put back
  held.gave = null; window.addEventListener('keydown', engine, { capture: true }); press('Escape')
  await new Promise((done) => setTimeout(done))
  assert.deepEqual(heard, [])
  stop(); window.removeEventListener('keydown', engine, { capture: true })
  const bar = readFileSync(new URL('../web/app/imports/ui/components/design/ThingBar.jsx', import.meta.url), 'utf8')
  const effect = bar.match(/React\.useEffect\(\(\) => \{\n\s+if \(!v2\) return undefined\n\s+const held = cropOf\(v2\)\n\s+return escapeTakesBack\(window,[^\n]*\n\s+\}, \[v2\]\)/)
  assert.ok(effect, 'the bar listens as it comes, not when a crop opens')
  assert.ok(bar.indexOf(effect[0]) < bar.indexOf('if (!fits) return fallback'), 'and before it may return early')
  assert.match(bar, /function cancelCrop\(\) \{\n\s+const \{ was, gave \} = cropOf\(v2\)\n\s+crop\.cancel\(\)\n\s+putBack\(was, gave\)/, 'Cancel goes the same way')
})

test('"remove the circle" is about the photo only while the photo is in one', () => {
  for (const text of ['remove the circle', 'take the circle off', 'remove the heart', 'remove the shape', 'remove the rounded corners']) for (const on of [['sto-photo'], ['sto'], null]) assert.notEqual(read(text, story(), on)?.id, 'photoShape', `${text}, ${on}`)
  const round = ask('crop to a circle').nodes
  assert.equal(photoIn(round).shape, 'circle')
  for (const on of [['sto-photo'], ['sto'], null]) for (const text of ['remove the circle', 'remove the shape']) assert.deepEqual([read(text, round, on)?.id, read(text, round, on)?.input], ['photoShape', { shape: 'plain' }], text)
  assert.notEqual(read('remove the heart', round)?.id, 'photoShape')
})
