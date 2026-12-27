// Your own photos on a slate (2026-12-21): paste, drop, a button and a phone's button, all through one helper
// (imports/api/client/uploadPhoto.js), several at once, laid out tidily; Replace, which keeps the frame; words for a
// photo; and the same for an agent (slates.addPhoto's url, noteId and alt). Behind settings.design.on, off by default.
// Photos through a link have their own file (scripts/photo-links.test.mjs).
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { layOutPhotos, pageUnder, photoFileKind, photosPlan, pictureNoteAt, placePhotos, PHOTO_RULES, PHOTO_WORDS, progressLine, replacePackages, sortFiles } from '../web/app/imports/api/common/photos/photos.mjs'
import { noteBoxes } from '../web/app/imports/api/common/free-spot.mjs'
import { altOf, altPackage, takesPicture } from '../web/app/imports/api/common/photos/photo-note.mjs'
import { designOn, photoLinksOn } from '../web/app/imports/api/common/photos/flag.mjs'
import { matchOwnPhotos, matchPhotoLink } from '../web/app/imports/api/common/chat-intents/photos.mjs'
import '../web/app/imports/api/common/chat-intents/studio-rows.mjs'
import { matchChatIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { matchPictures } from '../web/app/imports/api/common/chat-intents/pictures.mjs'
import { createPasteOrder } from '../web/app/imports/ui/components/photos/pasteOrder.mjs'
import { photoUpload } from '../web/app/server/photos/upload.mjs'
import { cleanPhoto } from '../web/app/server/common/photo-clean.mjs'
import { FetchRefused } from '../web/app/server/common/safe-fetch.mjs'
import { uploadKey } from '../web/app/server/common/upload-keys.mjs'
import { validatePlan } from 'slateboxjs/operations'
import { STEP_KEYS } from '../web/app/server/actions/note-write.mjs'
import { describeClient } from '../web/app/server/actions/client-render.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const sharp = appRequire('sharp')
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
// uploadHeaders reads the login token from Meteor's accounts
registerHooks({ resolve: (specifier, context, next) => (specifier === 'meteor/accounts-base' ? { url: 'data:text/javascript,export const Accounts={_storedLoginToken:()=>"token"}', shortCircuit: true } : next(specifier, context)) })
const { uploadPhotos, PhotoProblem } = await import('../web/app/imports/api/client/uploadPhoto.js')
const file = (name, type = 'image/jpeg', size = 1000) => ({ name, type, size })
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test('the studio\'s setting is off until an operator turns it on, and photo links need both', () => {
  assert.deepEqual([designOn({}, {}), photoLinksOn({}, {})], [false, false])
  assert.deepEqual([designOn({}, { design: { on: true } }), photoLinksOn({}, { design: { on: true } })], [true, false])
  assert.equal(photoLinksOn({}, { design: { photoLinks: { on: true } } }), false, 'never without the studio')
  assert.equal(photoLinksOn({ SLATEBOX_DESIGN: '1', SLATEBOX_PHOTO_LINKS: '1' }, {}), true)
})

test('files are sorted into photos and plain refusals; more than one go takes is said', () => {
  assert.deepEqual([photoFileKind(file('a.HEIC', '')), photoFileKind(file('a.jpg')), photoFileKind(file('a.svg', 'image/svg+xml')), photoFileKind(file('a.pdf', 'application/pdf')), photoFileKind(file('a.png', 'application/octet-stream'))], ['heic', 'jpeg', null, null, 'png'])
  const out = sortFiles([file('one.jpg'), file('plan.pdf', 'application/pdf'), file('vast.png', 'image/png', PHOTO_RULES.maxOpenBytes + 1)])
  assert.deepEqual(out.photos.map((one) => one.name), ['one.jpg'])
  assert.deepEqual(out.refused.map((one) => one.why), [PHOTO_WORDS.notPhoto('plan.pdf'), PHOTO_WORDS.tooLarge('vast.png')])
  assert.equal(sortFiles(Array.from({ length: PHOTO_RULES.atOnce + 4 }, (_, i) => file(`${i}.jpg`))).over, 4)
  assert.equal(progressLine({ done: 2, total: 8 }), 'Adding 3 of 8 photos…')
})

test('photos land in tidy rows: even gaps, straight edges, their own proportions, clear of the notes', () => {
  const photos = [[1600, 900], [900, 1600], [1000, 1000], [4000, 500], [800, 600], [600, 800], [1200, 800]].map(([width, height], i) => ({ url: `https://x.test/${i}.jpg`, width, height }))
  const taken = [{ x: 0, y: 0, width: 300, height: 300 }]
  const boxes = layOutPhotos(photos, { x: 150, y: 150 }, taken)
  assert.equal(boxes.length, 7)
  for (const [i, box] of boxes.entries()) {
    assert.ok(Object.values(box).every(Number.isFinite))
    assert.equal(overlap(box, taken[0]), false, 'never over a note')
    for (const other of boxes.slice(i + 1)) assert.equal(overlap(box, other), false)
    const shape = Math.min(3, Math.max(1 / 3, photos[i].width / photos[i].height))
    assert.ok(Math.abs(box.width / box.height - shape) < 0.03, `photo ${i} keeps its proportions`)
  }
  const rows = Map.groupBy(boxes, (box) => box.y)
  const full = [...rows.values()].filter((row) => row.length === 3)
  assert.equal(full.length, 2)
  for (const row of full) {
    assert.equal(new Set(row.map((box) => box.height)).size, 1)
    assert.equal(row.at(-1).x + row.at(-1).width, full[0].at(-1).x + full[0].at(-1).width, 'rows end on one edge')
    assert.equal(row[1].x - (row[0].x + row[0].width), 24)
  }
  assert.deepEqual([layOutPhotos(photos.slice(0, 1), { x: 5000, y: 5000 })[0].width, layOutPhotos(photos.slice(1, 2), { x: 0, y: 0 })[0].height], [320, 320])
  // all of them are one plan, so one Undo
  const plan = photosPlan(photos, { boxes })
  assert.equal(plan.operations.length, 7)
  assert.equal(validatePlan(plan).valid, true, JSON.stringify(validatePlan(plan).errors))
})

// A note on an open canvas keeps its place in x and y; a stored one, in xPos and yPos.
const FORMS = [['on an open canvas', 'x', 'y'], ['stored', 'xPos', 'yPos']]

for (const [form, X, Y] of FORMS) test(`over a page of a design the photos are part of it: its empty places first, the rest wholly on the page (${form})`, () => {
  const page = { id: 'p1', page: { v: 1, unit: 'px', w: 1080, h: 1350 }, [X]: 1000, [Y]: 500, width: 1080, height: 1350 }
  const place = (id, x, y, more) => ({ id, pageId: 'p1', slot: 'picture', [X]: x, [Y]: y, width: 200, height: 200, ...more })
  const notes = [page, place('low', 1100, 1500), place('high', 1100, 600), place('full', 1100, 900, { image: 'https://x.test/a.jpg' }), place('kept', 1100, 1200, { isLocked: true })]
  const photos = [[900, 600], [600, 900], [800, 800]].map(([width, height], i) => ({ url: `https://x.test/${i}.jpg`, width, height }))
  assert.equal(pageUnder(notes, { x: 1500, y: 900 }), page)
  const places = placePhotos(photos, { x: 1010, y: 510 }, notes)
  assert.deepEqual([places.into, places.page, places.boxes.length], [['high', 'low'], 'p1', 1])
  const [box] = places.boxes
  assert.ok(box.x >= 1000 && box.y >= 500 && box.x + box.width <= 2080 && box.y + box.height <= 1850, 'wholly on the page')
  assert.equal(Math.max(box.width, box.height), 648)
  const plan = photosPlan(photos, places)
  assert.deepEqual(plan.operations.map((one) => one.kind), ['update_nodes', 'update_nodes', 'add_nodes'])
  assert.deepEqual([plan.operations[0].changes, plan.operations[2].style], [{ photo: photos[0] }, { borderWidth: 0, design: { page: 'p1' } }])
  const pointed = placePhotos(photos.slice(0, 1), { x: 1500, y: 1000 }, notes, { pointed: true })
  assert.deepEqual([pointed.into, pointed.boxes[0].x + pointed.boxes[0].width / 2], [[], 1500], 'one photo goes where it was dropped')
  const away = placePhotos(photos, { x: 1000, y: 100 }, notes)
  assert.deepEqual([away.page, away.into], [null, []])
  for (const one of away.boxes) assert.equal(overlap(one, { x: 1000, y: 500, width: 1080, height: 1350 }), false, 'beside a page, never half on it')
  assert.equal(pictureNoteAt([{ options: { ...page, image: 'https://x.test/back.jpg' } }], { x: 1500, y: 900 }), null, 'a page\'s background is not what was dropped on')
})

test('Replace sends the picture alone: the frame, the words and the place are never named', () => {
  const [one, ...rest] = replacePackages({ url: 'https://x.test/b.jpg', width: 40, height: 20 }, { text: 'Hello', width: 200 })
  assert.deepEqual(one, { type: 'onNodeImageChanged', data: { img: 'https://x.test/b.jpg', w: 40, h: 20, alt: '' } })
  assert.equal(rest.length, 0)
  assert.equal(replacePackages({ url: 'https://x.test/b.jpg', width: 40, height: 20 }, { artwork: {} })[0].type, 'onNodeArtworkChanged', 'a drawing would hide the photo')
})

for (const [form, X, Y] of FORMS) test(`new photos and pasted videos keep clear of the notes that are there (${form})`, () => {
  const notes = [{ [X]: 0, [Y]: 0, width: 320, height: 213 }, { [X]: 344, [Y]: 0, width: 160, height: 213 }]
  assert.deepEqual(noteBoxes({ nodes: { allNodes: [...notes.map((options) => ({ options })), { options: { id: 'nowhere' } }] } }), [{ x: 0, y: 0, width: 320, height: 213 }, { x: 344, y: 0, width: 160, height: 213 }])
  for (const many of [1, 2, 5]) {
    for (const box of placePhotos(Array.from({ length: many }, () => ({ width: 800, height: 800 })), { x: 252, y: 106 }, notes).boxes)
      for (const note of notes) assert.equal(overlap(box, { x: note[X], y: note[Y], width: note.width, height: note.height }), false, `${many} photos`)
  }
})

for (const [form, X, Y] of FORMS) test(`a drop finds the picture under it, through to nothing else (${form})`, () => {
  const at = (options) => ({ options: { [X]: 0, [Y]: 0, width: 100, height: 100, ...options } })
  const picture = at({ image: 'https://x.test/a.jpg' })
  assert.equal(pictureNoteAt([picture], { x: 50, y: 50 }), picture)
  assert.equal(pictureNoteAt([picture], { x: 150, y: 50 }), null)
  assert.equal(pictureNoteAt([picture, at({ text: 'over it' })], { x: 50, y: 50 }), null, 'a note over it is what was dropped on')
  assert.equal(pictureNoteAt([picture, at({ text: 'words', opacity: 0 })], { x: 50, y: 50 }), picture)
  assert.deepEqual([takesPicture({ slot: 'picture' }), takesPicture({}), takesPicture({ image: 'x', media: {} })], [true, false, false])
  assert.equal(altOf({ image: 'b', photo: { url: 'a', alt: 'the old one' } }), '', 'an earlier picture\'s words are not this one\'s')
  assert.equal(altPackage({ image: 'b', imageOrigWidth: 1, imageOrigHeight: 2 }, '  two   dogs ').data.alt, 'two dogs')
})

test('several photos: three at a time, in the order given, one failure never stops the rest, Cancel stops', async () => {
  let running = 0
  let most = 0
  const heard = []
  const files = Array.from({ length: 8 }, (_, i) => file(`${i}.jpg`))
  const upload = async (one) => {
    running += 1
    most = Math.max(most, running)
    await new Promise((resolve) => setTimeout(resolve, one.name === '0.jpg' ? 20 : 2))
    running -= 1
    if (one.name === '3.jpg') throw new PhotoProblem('3.jpg could not be opened.')
    if (one.name === '4.jpg') throw new TypeError('fetch failed')
    return { url: `https://x.test/${one.name}`, width: 10, height: 10 }
  }
  const out = await uploadPhotos(files, { upload, onProgress: (now) => heard.push(now.done) })
  assert.equal(most, 3)
  assert.deepEqual(out.sent.map((one) => one.file.name), ['0.jpg', '1.jpg', '2.jpg', '5.jpg', '6.jpg', '7.jpg'])
  assert.deepEqual(out.refused, ['3.jpg could not be opened.', PHOTO_WORDS.failed('4.jpg')], 'never an error\'s own text')
  assert.deepEqual([heard[0], heard.at(-1)], [0, 8])
  const control = new AbortController()
  let asked = 0
  await uploadPhotos(files, { signal: control.signal, upload: async () => { asked += 1; control.abort(); throw Object.assign(new Error('stop'), { name: 'AbortError' }) } })
  assert.ok(asked <= 3)
})

// ---- paste: the photo on the clipboard, or the notes copied here --------------------------------

function pasteWorld() {
  const { window } = new JSDOM('<!doctype html><body><div id="slate" tabindex="0"></div><input id="box"></body>', { pretendToBeVisual: true })
  const { document } = window
  let clipboard = []
  let selected = []
  const pasted = []
  // the engine's own keys (slateboxjs Keyboard.ts): its copies live in memory, and it takes Ctrl+V while it holds some
  document.addEventListener('keydown', (event) => {
    if (!event.ctrlKey || event.target.tagName === 'INPUT') return
    if (event.key === 'c' && selected.length) { clipboard = [...selected]; event.preventDefault() }
    if (event.key === 'v' && clipboard.length) { pasted.push('notes'); event.preventDefault() }
  })
  const order = createPasteOrder({ target: document, slate: { element: document.getElementById('slate'), nodes: { allNodes: [] }, getSelectedNodes: () => selected } })
  document.addEventListener('paste', (event) => {
    if (event.defaultPrevented || !order.ours(event.target)) return
    if (!event.files.length || !order.photoWins(event.files)) { order.pasteNotes(event); return }
    event.preventDefault()
    pasted.push(event.files[0].name)
  }, true)
  const key = (letter, target = document.body) => { const event = new window.KeyboardEvent('keydown', { key: letter, ctrlKey: true, bubbles: true, cancelable: true }); target.dispatchEvent(event); return event }
  return {
    pasted, order, window,
    copyNotes() { selected = ['note']; key('c') },
    leave() { window.dispatchEvent(new window.Event('blur')) },
    // what a browser does on Ctrl+V: the key, then its paste event unless the key was used
    paste(files = [], target = document.body) {
      if (key('v', target).defaultPrevented) return
      const event = new window.Event('paste', { bubbles: true, cancelable: true })
      event.files = files
      target.dispatchEvent(event)
    },
  }
}
const photo = (name, size = 10) => ({ name, type: 'image/png', size })

test('paste: the later of a photo and notes copied here wins, and typing is left alone', () => {
  const w = pasteWorld()
  w.paste([photo('a.png')])
  assert.deepEqual(w.pasted, ['a.png'], 'a photo, with no notes copied')
  w.copyNotes()
  w.paste([photo('a.png')])
  assert.deepEqual(w.pasted, ['a.png', 'notes'], 'notes copied since')
  w.leave()
  w.paste([photo('a.png')])
  assert.deepEqual(w.pasted.at(-1), 'notes', 'back from another window with nothing new: still the notes')
  w.paste([photo('b.png', 99)])
  assert.deepEqual(w.pasted.at(-1), 'b.png', 'a new photo from another window')
  w.paste([])
  assert.deepEqual(w.pasted.at(-1), 'notes', 'no photo on the clipboard: the notes')
  const count = w.pasted.length
  w.paste([photo('c.png', 5)], w.window.document.getElementById('box'))
  assert.equal(w.pasted.length, count, 'a paste into a text box is the box\'s')
  w.order.stop()
})

// ---- the one address photos are sent to -----------------------------------------------------------

test('POST /sbupload/photo: signed in, 60 an hour, cleaned, its size answered, plain words for the rest', async () => {
  const jpeg = await sharp({ create: { width: 90, height: 60, channels: 3, background: '#36c' } }).withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1' } }).jpeg().toBuffer()
  const kept = []
  let user = { _id: 'u1' }
  let room = true
  let on = false
  const handler = photoUpload({
    on: () => on,
    signedInUser: async () => user,
    readFile: async (req) => { req.file = req.sent ? { buffer: req.sent } : undefined },
    photos: { limit: { take: () => room }, clean: (bytes) => cleanPhoto(bytes), store: async (one) => { kept.push(one); return { key: 'k', url: 'https://files.test/k.jpg' } } },
  })
  const send = async (sent) => {
    const res = { set() { return res }, status(code) { res.code = code; return res }, json(body) { res.body = body; return res } }
    await handler({ sent }, res)
    return res
  }
  assert.equal((await send(jpeg)).code, 404, 'off, as it ships')
  on = true
  const good = await send(jpeg)
  assert.deepEqual([good.code, good.body], [200, { url: 'https://files.test/k.jpg', width: 90, height: 60 }])
  assert.equal((await sharp(kept[0].bytes).metadata()).exif, undefined, 'its location is gone before it is stored')
  assert.equal((await send(Buffer.from('%PDF-1.4'))).code, 415)
  assert.equal((await send(null)).code, 400)
  room = false
  assert.equal((await send(jpeg)).code, 429)
  user = null
  const out = await send(jpeg)
  assert.deepEqual([out.code, out.body.message], [401, 'Sign in to add photos.'])
  assert.equal(kept.length, 1)
})

// ---- the same for an agent --------------------------------------------------------------------------

const FILES = 'https://files.slatebox.test'
async function world() {
  const w = makeExecWorld()
  let n = 0
  w.deps.photos = {
    clean: (bytes) => cleanPhoto(bytes),
    async store({ userId, ext }) { const key = uploadKey(userId, `R${String(++n).padStart(16, '0')}`, ext); return { key, url: `${FILES}/${key}` } },
    async remove() {},
    limit: { take: () => true },
  }
  w.deps.photoAllowed = (url) => typeof url === 'string' && url.startsWith(`${FILES}/`)
  w.deps.resolveSlateForUser = async (shareId, userId) => { const slate = w.slate(shareId); return slate ? { slate, canRead: true, canEdit: slate.userId === userId } : null }
  w.asked = []
  const bytes = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#c33' } }).png().toBuffer()
  w.deps.fetchPicture = async (url) => {
    w.asked.push(url)
    if (url.includes('inside')) throw new FetchRefused('That address is not public.')
    return { bytes, type: 'image/png' }
  }
  return w
}
// What the design studio adds for people and agents runs while it is on (server/actions/studio-gate.mjs).
const studioOn = (t) => {
  const was = process.env.SLATEBOX_DESIGN
  process.env.SLATEBOX_DESIGN = '1'
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was })
}
const person = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }
const noteOf = (w, id) => { const { nodes } = w.slate('demo'); return (typeof nodes === 'string' ? JSON.parse(nodes) : nodes).find((node) => node.options.id === id).options }

test('slates.addPhoto takes a public address, puts a photo in a note that is there, and changes its words alone', async (t) => {
  studioOn(t)
  const w = await world()
  const run = (input) => w.registry.run(person, 'slates.addPhoto', { shareId: 'demo', ...input })
  const added = await run({ url: 'https://pictures.test/dog.png', alt: 'A dog' })
  assert.equal(added.status, 201)
  assert.deepEqual(w.asked, ['https://pictures.test/dog.png'])
  const id = added.body.nodeId
  const was = structuredClone(noteOf(w, id))
  assert.deepEqual([was.photo.alt, was.image.startsWith(FILES)], ['A dog', true], 'the server keeps its own copy')
  // Replace: only the picture is another one
  const replaced = await run({ url: 'https://pictures.test/cat.png', noteId: id })
  assert.equal(replaced.status, 201)
  const now = noteOf(w, id)
  assert.notEqual(now.image, was.image)
  for (const key of ['xPos', 'yPos', 'width', 'height', 'shape', 'text']) assert.deepEqual(now[key], was[key], key)
  // its words alone
  await run({ noteId: id, alt: 'A cat asleep' })
  assert.deepEqual([noteOf(w, id).photo.alt, noteOf(w, id).image], ['A cat asleep', now.image])
  // refused in words
  await assert.rejects(run({ url: 'https://inside.test/a.png' }), (error) => error.status === 422 && /not public/.test(error.message))
  await assert.rejects(run({ url: 'https://pictures.test/a.png', noteId: 'nobody' }), { status: 404 })
  await assert.rejects(run({}), { status: 400 })
})

test('an agent with describe and exec alone: a sentence finds the method, and a script adds a photo and then swaps it', async (t) => {
  studioOn(t)
  const w = await world()
  t.after(() => w.close())
  const { methods } = describeClient(w.exec.manifest, { q: 'swap the picture on that card for my photo' })
  const found = methods.find((method) => method.name === 'slates.addPhoto')
  assert.ok(found, methods.map((method) => method.name).join(' '))
  const input = JSON.stringify(found)
  for (const word of ['noteId', 'alt', 'https']) assert.ok(input.includes(word), `describe says ${word}`)
  const principal = await w.principalFor()
  const out = await w.exec.service.run({ principal, intent: 'add the photo, then another in its frame', code: `
    const one = await slatebox.slates.addPhoto({ shareId: 'demo', url: 'https://pictures.test/dog.png', alt: 'A dog' })
    const two = await slatebox.slates.addPhoto({ shareId: 'demo', noteId: one.nodeId, url: 'https://pictures.test/cat.png', alt: 'A cat' })
    return [one.nodeId, two.nodeId, one.url !== two.url]` })
  assert.equal(out.status, 'completed', JSON.stringify(out))
  assert.deepEqual([out.result[0], out.result[2]], [out.result[1], true])
  assert.equal(noteOf(w, out.result[0]).photo.alt, 'A cat')
})

test('a replaced picture is part of what Undo and Discard put back', () => {
  assert.ok(STEP_KEYS.includes('photo'), 'the engine takes changes.photo')
})

// ---- by conversation --------------------------------------------------------------------------------

test('Ask Slatebox reads "add my photos" and "let guests add photos", only where they are turned on', () => {
  const own = ['add my photos', 'Upload a photo', 'can I upload some photos to this slate?', 'use my own picture', 'add some of my photos from my phone', 'How do I upload pictures?']
  const link = ['let guests add photos', 'collect photos from everyone', 'make a link for photos', 'can you let people upload their photos?', 'create a photo link']
  const neither = ['add a photo of a mountain', 'find a picture of a lighthouse', 'draw my photo as a cartoon', 'upload a photo and put it behind the title', 'let guests vote', 'make a link', 'add my notes']
  for (const said of own) assert.deepEqual([matchOwnPhotos(said), matchPhotoLink(said), matchPictures(said)], [true, false, null], said)
  for (const said of link) assert.deepEqual([matchOwnPhotos(said), matchPhotoLink(said)], [false, true], said)
  for (const said of neither) assert.deepEqual([matchOwnPhotos(said), matchPhotoLink(said)], [false, false], said)
  const before = globalThis.Meteor
  try {
    globalThis.Meteor = { settings: { public: {} } }
    assert.equal(matchChatIntent('add my photos', { shareId: 's1' }), null, 'off by default')
    globalThis.Meteor = { settings: { public: { design: { on: true } } } }
    assert.equal(matchChatIntent('add my photos', { shareId: 's1' }).card, 'photos')
    assert.equal(matchChatIntent('let guests add photos', { shareId: 's1' }), null, 'photo links have their own switch')
    globalThis.Meteor = { settings: { public: { design: { on: true, photoLinks: true } } } }
    assert.equal(matchChatIntent('let guests add photos', { shareId: 's1' }).actionId, 'photoLinks.start')
  } finally { globalThis.Meteor = before }
})

test('a photo added to a page goes behind the words it would cover', () => {
  const page = { id: 'p1', page: { v: 1, unit: 'px', w: 1080, h: 1080 }, xPos: 0, yPos: 0, width: 1080, height: 1080 }
  const notes = [page, { id: 'names', text: 'Wren & Otis', pageId: 'p1', xPos: 200, yPos: 480, width: 680, height: 120 }, { id: 'corner', text: 'RSVP', pageId: 'p1', xPos: 20, yPos: 1040, width: 60, height: 20 }, { id: 'held', text: 'Locked', isLocked: true, pageId: 'p1', xPos: 200, yPos: 480, width: 100, height: 100 }]
  const photos = [{ url: '/files/a.jpg', width: 1600, height: 1067 }], places = placePhotos(photos, { x: 540, y: 540 }, notes)
  assert.deepEqual(places.words, ['names'])
  assert.deepEqual(photosPlan(photos, places).operations.at(-1), { kind: 'update_nodes', target: { ids: ['names'] }, changes: { order: 'front' } })
})

test('"swap it for another" said about a photo: the card\'s button asks for the picture of that photo, not for one more', async () => {
  const { default: PhotosCard } = await import('../web/app/imports/ui/components/chat-cards/PhotosCard.jsx')
  const { PHOTOS_EVENT } = await import('../web/app/imports/ui/components/photos/photoBus.js')
  const all = (one) => (Array.isArray(one) ? one.flatMap(all) : one?.props ? [one, ...all(one.props.children)] : one ? [one] : [])
  const asked = [], had = globalThis.window
  globalThis.window = { dispatchEvent: ({ type, detail }) => { if (type === PHOTOS_EVENT) asked.push(detail) } }
  try {
    const press = (args) => { const parts = all(PhotosCard({ intent: { intent: 'design.photos', card: 'photos', args } })); parts.find((one) => one.props && 'data-choose-photos' in one.props).props.onClick(); return parts.filter((one) => typeof one === 'string').join(' ') }
    const words = press({ note: 'n1' })
    assert.deepEqual(asked.pop(), { noteId: 'n1' })
    assert.match(words, /one photo/i); assert.doesNotMatch(words, /30 photos/)
    press({}); assert.deepEqual(asked.pop(), {}, 'photos to add, as ever')
    press({ logo: true, note: 'n2' }); assert.deepEqual(asked.pop(), { one: true, noteId: 'n2' })
    press({ logo: true, page: 'p1' }); assert.deepEqual(asked.pop(), { one: true, logoOn: 'p1' })
  } finally { globalThis.window = had }
})
